'use strict';
// Codex 会话采集：sessions 和 archived_sessions 下的 .jsonl / .jsonl.zst rollout 文件。
// 背景：2026-10-15 起 cc-switch 不再记录 Codex 请求（cc-switch.db 停更），用量直接落在
// ~/.codex/sessions；本采集器接续该时段。与 cc-switch 的新旧切换在 snapshot.js 做
// （以 cc-switch 末条时间为切换点过滤，避免重叠期双计）。
// 行级口径：event_msg/token_count 的 info.last_token_usage = 本次调用增量（实测 fork/续写
// 文件不重放父会话事件，跨文件无重复）；模型取最近一次 turn_context.model（每轮一个）；
// 项目取 turn_context.cwd（与 claudeCode 同策略：cwd 近似归因，basename 展示）。
// 会话文件无成本字段：GPT 系走订阅，等价成本由单价表核算——
// 缺单价即 noPrice（只计 token 不计钱），价格源补齐 GPT 单价后自动重估。
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const fsutil = require('../lib/fsutil');
const { historyCutoffMs } = require('../lib/store');
const { decompress } = require('../lib/zstd');

const CODEX_DIR = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
const ROOT = path.join(CODEX_DIR, 'sessions');
const ARCHIVED_ROOT = path.join(CODEX_DIR, 'archived_sessions');

// 进程内缓存（模块级；快照每 60s 重建一次）：与 claudecode.js 同策略。
//   statCache：path → { mtimeMs, size }，fsutil.listJsonlsCached 原位维护；
//   rowCache：path → { rows, parseErrors }，未变文件直接复用解析结果（rollout 文件 2~5MB，
//   全量重读每分钟数十 MB IO；行追加模型 ⇒ 未变 ⇒ 行集不变，复用不丢数据）。
const statCache = new Map();
const archiveStatCache = new Map();
const secondaryCaches = [new Map(), new Map()];
const rowCache = new Map();

const ROLLOUT_DATE_RE = /^rollout-(\d{4}-\d{2}-\d{2})T/;
const isCompressed = file => file.endsWith('.jsonl.zst');
const isRollout = file => file.endsWith('.jsonl') || isCompressed(file);

function parseText(text, afterMs) {
  const rows = [];
  let latestPlan = null;
  let parseErrors = 0;
  let model = 'unknown';
  let cwd = null;
  for (const line of text.split('\n')) {
    if (!line) continue;
    let d;
    try { d = JSON.parse(line); } catch { parseErrors++; continue; }
    const payload = d?.payload;
    if (!payload || typeof payload !== 'object') continue;
    // 模型/工作目录跟随：turn_context 每轮自带 model+cwd；session_meta 等带同名字段时一并跟随
    if (typeof payload.model === 'string' && payload.model) model = payload.model;
    if (typeof payload.cwd === 'string' && payload.cwd) cwd = payload.cwd;
    if (payload.type !== 'token_count') continue;
    const ts = Date.parse(d.timestamp || '');
    if (!Number.isFinite(ts) || ts < afterMs) continue; // 时间非法/历史下界外：跳过
    const limits = payload.rate_limits;
    const type = limits?.plan_type;
    if (typeof type === 'string' && type.trim() && (!latestPlan || ts >= latestPlan.ts)) {
      latestPlan = { type, ts };
      if (limits.limit_id === 'codex') {
        latestPlan.windows = [limits.primary, limits.secondary].filter(Boolean)
          .map(({ window_minutes, used_percent, resets_at }) => ({ window_minutes, used_percent, resets_at }));
      }
    }
    const u = payload.info && payload.info.last_token_usage;
    if (!u || typeof u !== 'object') continue;
    rows.push({
      tool: 'codex',
      ts,
      model,
      inputTokens: u.input_tokens || 0,
      // 行级归一：outputTokens = 普通输出 + 思考（OpenAI 语义 output_tokens 不含 reasoning，
      // 与 zcode/claudeCode 的「合并列」口径对齐，避免归档重估漂移）
      outputTokens: (u.output_tokens || 0) + (u.reasoning_output_tokens || 0),
      reasoningTokens: u.reasoning_output_tokens || 0,
      cacheReadTokens: u.cached_input_tokens || 0,
      cacheCreationTokens: u.cache_write_input_tokens || 0,
      costUsd: null,
      project: cwd || null,
      projectLabel: cwd ? path.basename(cwd) : null,
      dedupKey: null,
    });
  }
  return { rows, parseErrors, afterMs, latestPlan };
}

function readRollout(file) {
  try { return isCompressed(file) ? decompress(file) : fs.readFileSync(file, 'utf8'); }
  catch { return null; }
}

function collect(root = ROOT, afterMs = historyCutoffMs(), archiveRoot = root === ROOT ? ARCHIVED_ROOT : null, secondaryHome = null) {
  const files = fsutil.listJsonlsCached(root, statCache, isRollout);
  if (archiveRoot) files.push(...fsutil.listJsonlsCached(archiveRoot, archiveStatCache, isRollout));
  if (secondaryHome) {
    for (const [index, dir] of ['sessions', 'archived_sessions'].entries()) {
      for (const f of fsutil.listJsonlsCached(path.join(secondaryHome, dir), secondaryCaches[index], isRollout)) {
        files.push({ ...f, secondary: true });
      }
    }
  }
  const logicalFiles = new Map();
  for (const file of files) {
    const name = path.basename(file.path);
    const key = (ROLLOUT_DATE_RE.test(name) ? name : file.path).replace(/\.zst$/, '');
    const previous = logicalFiles.get(key);
    // 压缩或移动到归档时可能短暂共存。同一 rollout 只读一次，明文优先。
    if (!previous || (isCompressed(previous.path) && !isCompressed(file.path))) logicalFiles.set(key, file);
  }

  const rows = [];
  let parseErrors = 0;
  let filesScanned = 0;
  let latestPlan = null;
  let secondaryPlan = null;
  let readFailures = 0;
  const scannedPaths = new Set();
  const dayMs = 86400e3;
  for (const f of logicalFiles.values()) {
    const m = ROLLOUT_DATE_RE.exec(path.basename(f.path));
    // 老会话仍可继续写入。起始日和文件最后写入都早于窗口时，才能跳过整份文件。
    if (m && Date.parse(m[1] + 'T00:00:00Z') + dayMs < afterMs && f.mtimeMs < afterMs) continue;
    let parsed = f.changed ? null : rowCache.get(f.path);
    if (!parsed || parsed.afterMs > afterMs) {
      const text = readRollout(f.path);
      if (text == null) { readFailures++; continue; }
      parsed = parseText(text, afterMs);
      rowCache.set(f.path, parsed);
    }
    scannedPaths.add(f.path);
    filesScanned++;
    const plan = parsed.latestPlan;
    if (plan && plan.ts >= afterMs) {
      if (f.secondary) {
        if (!secondaryPlan || plan.ts > secondaryPlan.ts) secondaryPlan = plan;
      } else if (!latestPlan || plan.ts > latestPlan.ts) latestPlan = plan;
    }
    for (const row of parsed.rows) {
      if (row.ts >= afterMs) rows.push(row);
    }
    parseErrors += parsed.parseErrors;
  }
  for (const file of rowCache.keys()) if (!scannedPaths.has(file)) rowCache.delete(file);
  const out = { rows, error: null, source: root, filesScanned, latestPlan, secondaryPlan };
  if (readFailures) out.error = `${readFailures} 个 Codex 会话无法读取或解压，可检查文件权限和 zstd 支持`;
  if (parseErrors) out.parseErrors = parseErrors; // 坏行计数留痕（不丢数据不报错）
  return out;
}

module.exports = { collect, ROOT };
