'use strict';

// API Platform 的组织赠金独立于当前 Codex 登录。单独存放，不随 plans 或额度快照上云。
const fs = require('node:fs');
const path = require('node:path');
const { CONFIG_DIR } = require('./plans');
const file = path.join(CONFIG_DIR, 'pro-api-credit.json');

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

function cents(value) {
  if (!['number', 'string'].includes(typeof value) || !/^\d{1,7}(?:\.\d{1,2})?$/.test(String(value))) return null;
  return Math.round(Number(value) * 100);
}

function normalize(input, sampledAt) {
  const { received, expires, totalUsd, remainingUsd } = input || {};
  const total = cents(totalUsd), remaining = cents(remainingUsd);
  if (!isDate(received) || !isDate(expires) || received >= expires ||
      !(total > 0) || remaining == null || remaining > total ||
      !Number.isSafeInteger(sampledAt) || sampledAt <= 0) return null;
  return { received, expires, totalUsd: total / 100, remainingUsd: remaining / 100, sampledAt };
}

function read(now = Date.now()) {
  let saved;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return e.code === 'ENOENT' ? null : { error: true }; }
  const grant = normalize(saved, saved?.sampledAt);
  if (!grant) return { error: true };
  const today = new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
  const daysLeft = (Date.parse(grant.expires) - Date.parse(today)) / 86400_000;
  const total = cents(grant.totalUsd), remaining = cents(grant.remainingUsd);
  return {
    ...grant, daysLeft, usedUsd: (total - remaining) / 100,
    usedPercent: (total - remaining) * 100 / total,
    stale: now - grant.sampledAt >= 12 * 3600_000,
  };
}

function save(input) {
  const now = Date.now();
  const grant = normalize(input, now);
  if (!grant || Date.parse(grant.received) > now + 8 * 3600_000) return false;
  const prev = read(now);
  if (prev && !prev.error && grant.received < prev.received) return false;
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(grant) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  return true;
}

module.exports = { read, save };
