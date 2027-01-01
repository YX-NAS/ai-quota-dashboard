'use strict';
// ChatGPT 实时额度：~/.codex/auth.json 的 OAuth token → wham/usage
// token 来源：config/plans.json 的 quotaKeys.chatgpt.accessToken（设置面板配置，优先；手动 token 过期需手动更新），
//             否则读 auth.json（codex CLI 会自动刷新，一般留空即可）
// 尽力而为：任何失败都静默降级，返回 { available: false, reason }
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { getJson, withTimeout } = require('../lib/http-json');
const plansStore = require('../lib/plans');

const AUTH = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'auth.json');

function normalizeType(value) {
  const type = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return /^[a-z][a-z0-9_-]{0,31}$/.test(type) ? type : null;
}

function identifyPlan(liveType, session, loginMtime, now = Date.now()) {
  const live = normalizeType(liveType);
  // 切换登录后，旧会话不能代表新账号。手动配置时不混用本机记录。
  const recent = loginMtime != null && session?.ts >= loginMtime &&
    session.ts <= now && now - session.ts < 86400_000;
  const planType = live || (recent && normalizeType(session.type)) || null;
  const name = planType === 'plus' ? 'Plus' : /^pro(?:[_-]?lite)?$/.test(planType) ? 'Pro' : planType?.toUpperCase();
  return {
    planType,
    provider: name ? 'ChatGPT ' + name : 'ChatGPT',
    planSource: live ? 'usage' : planType ? 'session' : null,
  };
}

// 只调整快照中的展示副本，设置里保留各档月费，切回原账号时恢复。
function applyPlan(plans, quota) {
  const codex = plans.plans?.codex;
  if (!codex) return plans;
  const tier = name => /\bchatgpt\s+(plus|pro)(?:[_-]?lite)?\b/i.exec(name)?.[1].toLowerCase();
  const current = tier(quota?.provider);
  const configured = tier(codex.plan) || tier(codex.label);
  if (Array.isArray(plans.subscriptions)) {
    plans.subscriptions = plans.subscriptions.filter(s => !tier(s?.name) || tier(s.name) === current);
  }
  const sub = current && Array.isArray(plans.subscriptions) && plans.subscriptions.find(s => tier(s?.name) === current);
  if (configured && current !== configured) {
    codex.cnyPerMonth = codex.cnyPerDay = codex.usdPerMonth = codex.payCnyPerMonth = null;
  }
  if (sub && (sub.usdPerMonth > 0 || sub.payCnyPerMonth > 0)) {
    codex.usdPerMonth = sub.usdPerMonth || null;
    codex.payCnyPerMonth = sub.payCnyPerMonth || null;
  }
  codex.plan = quota?.provider && quota.provider !== 'ChatGPT' ? quota.provider : 'ChatGPT 订阅（套餐未识别）';
  codex.label = codex.plan + ' · Codex';
  return plans;
}

// 有些账号只有周窗口，primary 不一定是 5 小时。旧接口没给时长时才按位置兼容。
function quotaWindows(windows, sampled, now) {
  const out = { fiveHour: null, weekly: null };
  windows.forEach((w, i) => {
    if (!Number.isFinite(w?.used_percent) || w.used_percent < 0 || w.used_percent > 100) return;
    const minutes = sampled ? w.window_minutes :
      w.limit_window_seconds == null ? [300, 10080][i] : w.limit_window_seconds / 60;
    const key = minutes === 300 ? 'fiveHour' : minutes === 10080 ? 'weekly' : null;
    if (!key) return;
    const reset = w.reset_at ?? w.resets_at;
    const resetAt = Number.isFinite(reset) && reset < 1e12 ? reset * 1000 : reset;
    if (Number.isFinite(resetAt) ? resetAt <= now : sampled) return;
    out[key] = {
      hours: minutes / 60, usedPercent: w.used_percent, remainingPercent: 100 - w.used_percent, resetAt,
      resetMsLeft: Number.isFinite(w.reset_after_seconds) ? w.reset_after_seconds * 1000 :
        Number.isFinite(resetAt) ? Math.max(0, resetAt - now) : null,
    };
  });
  return out;
}

function sessionQuota(plan, session, now) {
  if (plan.planSource !== 'session' || now - session.ts > 15 * 60_000 || !session.windows) return null;
  const windows = quotaWindows(session.windows, true, now);
  if (!windows.fiveHour && !windows.weekly) return null;
  // 复用归档展示语义，快照读数不触发实时预警。
  return { ...plan, ...windows, available: true, archived: true, fetchedAt: session.ts, source: 'codex-session' };
}

// HTTP 实现移到 server/lib/http-json.js 的 getJson（[P1] 体超限先 resolve 再 destroy 修悬挂；
// 非 200 reason 带脱敏后的响应体片段）。对外契约不变：{ ok, data?, reason? }。
function fetchUsage(accessToken, accountId) {
  const headers = {
    'Authorization': 'Bearer ' + accessToken,
    'User-Agent': 'ai-quota-dashboard/1.0',
  };
  if (accountId) headers['ChatGPT-Account-Id'] = accountId; // accountId 为空时不发空串头
  return getJson('https://chatgpt.com/backend-api/wham/usage', { headers, timeoutMs: 8000 });
}

// 仅用于本机确认同一个账号的档位变化，不输出账号 ID 或邮箱。
function accountRef(id) {
  return typeof id === 'string' && id ? createHash('sha256').update(id).digest('hex') : null;
}

async function collect(session, secondaryHome) {
  const loginFile = secondaryHome ? path.join(secondaryHome, 'auth.json') : AUTH;
  let manualToken = null;
  let loginMtime = null;
  if (!secondaryHome) {
    manualToken = String(plansStore.load().quotaKeys?.chatgpt?.accessToken || '').trim() || null;
  }

  let accessToken = manualToken;
  let accountId = null;
  let source = 'plans.json quotaKeys.chatgpt';
  if (!accessToken) {
    let auth;
    try {
      loginMtime = fs.statSync(loginFile).mtimeMs;
      auth = JSON.parse(fs.readFileSync(loginFile, 'utf8'));
    }
    catch (e) {
      // 新机器没有 ~/.codex/auth.json 属「未配置」而非故障：结构化标记让前端隐藏该卡而非显示英文报错
      const notConfigured = e.code === 'ENOENT';
      return { available: false, notConfigured, reason: notConfigured ? '未找到 Codex 登录' : 'Codex 登录文件暂不可读', source: 'Codex' };
    }
    const tokens = auth.tokens || auth;
    accessToken = tokens.access_token;
    accountId = tokens.account_id || auth.account_id;
    source = 'Codex';
  }
  if (!accessToken) return { available: false, reason: '未登录 ChatGPT', source };

  const r = await withTimeout(fetchUsage(accessToken, accountId), 9000);
  if (loginMtime != null && fs.statSync(loginFile, { throwIfNoEntry: false })?.mtimeMs !== loginMtime) {
    return { available: false, reason: 'Codex 登录已更新，请刷新额度', source };
  }
  const plan = identifyPlan(r?.ok && r.data?.plan_type, session, loginMtime);
  if (!r?.ok) return { accountRef: accountRef(accountId), ...(sessionQuota(plan, session, Date.now()) ||
    { ...plan, available: false, reason: r?.status === 401 ? '登录已失效，请重新登录' : '额度接口暂不可用', source }) };

  const rl = (r.data && r.data.rate_limit) || {};
  return {
    available: true,
    ...plan,
    ...quotaWindows([rl.primary_window, rl.secondary_window], false, Date.now()),
    limitReached: !!rl.limit_reached,
    accountRef: accountRef(r.data?.account_id || accountId),
    fetchedAt: Date.now(),
    source: 'chatgpt.com/backend-api/wham/usage',
  };
}

module.exports = { collect, identifyPlan, applyPlan, quotaWindows, sessionQuota };
