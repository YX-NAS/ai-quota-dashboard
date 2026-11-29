'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(os.homedir(), '.gemini', 'antigravity', 'conversations');

// 只解析生成计量字段，正文不进入查询或快照。
function protobuf(bytes) {
  const fields = new Map();
  if (!bytes) return fields;
  let offset = 0;
  function varint() {
    let value = 0n;
    for (let shift = 0n; shift < 70n && offset < bytes.length; shift += 7n) {
      const byte = bytes[offset++];
      value |= BigInt(byte & 127) << shift;
      if (byte < 128) return Number(value);
    }
    throw new Error('Invalid protobuf varint');
  }
  while (offset < bytes.length) {
    const tag = varint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (!field) throw new Error('Invalid protobuf field');
    if (wire === 0) fields.set(field, varint());
    else if (wire === 2) {
      const length = varint();
      if (length > bytes.length - offset) throw new Error('Invalid protobuf length');
      fields.set(field, bytes.subarray(offset, offset + length));
      offset += length;
    } else if (wire === 1 || wire === 5) offset += wire === 1 ? 8 : 4;
    else throw new Error('Unsupported protobuf wire type');
  }
  return fields;
}

function generationUsage(metadata, generation) {
  const step = protobuf(metadata);
  const tokens = protobuf(step.get(9));
  const input = tokens.get(2) ?? 0;
  const outputTokens = tokens.get(3) ?? 0;
  const cacheReadTokens = tokens.get(5) ?? 0;
  if (![input, outputTokens, cacheReadTokens].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
  if (!(input || outputTokens || cacheReadTokens)) return null;
  const seconds = protobuf(step.get(1)).get(1);
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds >= 253402300800) return null;
  const name = protobuf(protobuf(generation).get(1)).get(19);
  const model = name instanceof Uint8Array ? Buffer.from(name).toString('utf8') : '';
  return {
    day: new Date(seconds * 1000 + 8 * 3600e3).toISOString().slice(0, 10),
    model: /^(gemini|claude|gpt)[a-z0-9.-]{1,75}$/i.test(model) ? model.toLowerCase() : 'unknown',
    inputTokens: input + cacheReadTokens,
    outputTokens,
    cacheReadTokens,
  };
}

function summarize(rows, pricer) {
  const daily = {};
  for (const row of rows) {
    const models = daily[row.day] ??= {};
    const bucket = models[row.model] ??= { requests: 0, inputTokens: 0, outputTokens: 0, equivalentCny: null };
    bucket.requests++;
    bucket.inputTokens += row.inputTokens;
    bucket.outputTokens += row.outputTokens;
    const model = row.model.replace(/^(claude-(?:opus|sonnet)-\d+-\d+)-(?:low|medium|high|thinking)$/, '$1');
    const cost = pricer.price({ ...row, model }).cny;
    if (cost != null) bucket.equivalentCny = (bucket.equivalentCny ?? 0) + cost;
  }
  return daily;
}

// Antigravity 客户端共享此目录。
function collect(root = ROOT, pricer) {
  let files;
  try {
    files = fs.readdirSync(root, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return { usage: null, error: null };
    return { usage: null, error: '无法读取 Antigravity 会话目录' };
  }

  const usage = { conversations: 0, generations: 0 };
  const rows = [];
  let failed = 0;
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith('.db')) continue;
    try {
      const db = new DatabaseSync(path.join(root, file.name), { readOnly: true });
      try {
        const { count } = db.prepare('SELECT COUNT(*) AS count FROM gen_metadata').get();
        usage.conversations++;
        usage.generations += count;
        if (!pricer) continue;
        const query = db.prepare('SELECT steps.metadata, gen_metadata.data FROM steps JOIN gen_metadata USING (idx)');
        for (const record of query.iterate()) {
          try {
            const row = generationUsage(record.metadata, record.data);
            if (row) rows.push(row);
          } catch {
            // 未知 Protobuf 版本的记录仍计入生成记录数。
          }
        }
      } finally {
        db.close();
      }
    } catch {
      failed++;
    }
  }
  if (pricer) usage.daily = summarize(rows, pricer);
  return {
    usage: failed && !usage.conversations ? null : usage,
    error: failed ? `${failed} 个 Antigravity 会话库无法读取，统计可能不完整` : null,
  };
}

module.exports = { collect, generationUsage };
