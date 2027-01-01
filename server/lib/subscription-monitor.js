'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { CONFIG_DIR } = require('./plans');
const file = path.join(CONFIG_DIR, 'subscription-state.json');
const names = { pro: 'ChatGPT Pro', plus: 'ChatGPT Plus', minimax: 'MiniMax', zhipu: '智谱 Coding Plan' };
const day = 86400_000;

function tier(q) {
  if (/^pro(?:[_-]?lite)?$/i.test(q?.planType)) return 'pro';
  return q?.planType === 'plus' ? 'plus' : null;
}

function priceOf(plans, id) {
  const namesMatch = { plus: /^chatgpt\s+plus\b/i, pro: /^chatgpt\s+pro\b/i, minimax: /^minimax\b/i, zhipu: /^智谱/ };
  const sub = plans.subscriptions?.find(s => namesMatch[id].test(s?.name?.trim()));
  if (sub?.payCnyPerMonth > 0) return '¥' + sub.payCnyPerMonth;
  if (sub?.usdPerMonth > 0) return '$' + sub.usdPerMonth;
  return null;
}

// 只保存核验时间、账号指纹、额度数字和绝对重置时间。不缓存登录材料或厂商原始响应。
function windows(q, now) {
  const result = [];
  for (const key of ['fiveHour', 'weekly']) {
    const w = q?.[key];
    if (!Number.isFinite(w?.usedPercent) || w.usedPercent < 0 || w.usedPercent > 100) continue;
    const end = typeof w.resetAt === 'string' ? Date.parse(w.resetAt) : w.resetAt;
    const resetAt = Number.isFinite(end) ? end : Number.isFinite(w.resetMsLeft) ? q.fetchedAt + w.resetMsLeft : null;
    if (resetAt != null && resetAt <= now) continue;
    result.push({ key, used: w.usedPercent, resetAt, hours: w.hours || null });
  }
  return result;
}

function check(snap, plans, previous = {}, now = Date.now()) {
  const tracked = plans.trackedPlans || [];
  const primary = snap.chatgptQuota, plus = snap.plusQuota;
  const duplicate = primary?.accountRef && primary.accountRef === plus?.accountRef;
  const state = {}, items = [], events = [];
  for (const id of tracked) {
    if (!Object.hasOwn(names, id)) continue;
    const chat = id === 'plus' || id === 'pro';
    const before = previous[id] || {};
    const record = state[id] = { ...before };
    const q = chat ? (plans.separatePlus && id === 'plus' ? plus : primary) : snap[id + 'Quota'];
    const same = !!q?.accountRef && before.ref === q.accountRef;
    const current = !chat || plans.separatePlus || same || tier(q) === id;
    const live = q?.available && !q.archived && (!chat || q.planSource === 'usage')
      && Number.isFinite(q.fetchedAt) && now - q.fetchedAt < 15 * 60_000 && q.fetchedAt <= now;
    const fresh = windows(q, now);
    let status, message = '', readings = [], sampledAt = null;
    if (id === 'plus' && duplicate) {
      status = 'duplicate';
      message = '两个目录登录了同一账号，请在 Plus 目录重新登录。';
    } else if (!current) {
      status = before.changed ? 'changed' : before.checkedAt ? 'previous' : 'pending';
      message = before.changed ? '上次实时核验发现套餐变更。' : '切换到此账号后刷新核验。';
    } else if (chat && live && tier(q) !== id) {
      status = same ? 'changed' : 'mismatch';
      message = (same ? '同一账号现为 ' : '目录当前识别为 ') + q.provider + '，请核对订阅。';
      if (same) record.changed = true;
    } else if (chat && before.ref && q?.accountRef && !same) {
      status = 'mismatch';
      message = '当前账号与已核验账号不同，请确认登录。';
    } else if (q?.notConfigured) {
      status = 'unlinked';
      message = chat ? '请完成该目录的 Codex 登录。' : '请检查该套餐的额度凭证。';
    } else if (live && fresh.length) {
      status = 'live';
      readings = fresh;
      sampledAt = q.fetchedAt;
      Object.assign(record, { checkedAt: sampledAt, readings, changed: false });
      if (q.accountRef) record.ref = q.accountRef;
    } else if (q?.archived && fresh.length && (!chat || tier(q) === id) && !before.changed) {
      status = 'sample';
      sampledAt = q.fetchedAt;
      readings = fresh;
      message = q.source === 'codex-session' ? '会话采样，实时接口待恢复。' : '主端同步，仅供参考。';
    } else {
      status = before.changed ? 'changed' : 'error';
      message = before.changed ? '上次实时核验发现套餐变更。' : q?.reason === '登录已失效，请重新登录' ? q.reason : '未能核验额度，请检查网络与登录。';
    }
    if (status === 'previous' || status === 'error') {
      if (before.checkedAt && now - before.checkedAt < day) {
        readings = (before.readings || []).filter(w => w.resetAt > now);
        if (readings.length) sampledAt = before.checkedAt;
      }
    }
    if (status === 'previous' && now - before.checkedAt >= day) status = 'stale';
    const issue = ['sample', 'error'].includes(status) ? 'unavailable' : status;
    record.issue = issue;
    record.count = before.issue === issue ? Math.min(3, before.count + 1) : 1;
    const alert = !['live', 'previous'].includes(status) && (issue !== 'unavailable' || record.count >= 3);
    if (alert && before.notified !== issue) {
      const reason = ({ changed: '套餐已变更', mismatch: '账号或套餐不匹配', duplicate: '重复登录',
        unlinked: '尚未连接', pending: '等待核验', stale: '已超过 24 小时未核验', unavailable: '连续三次未能实时核验' })[issue];
      events.push({ type: 'subscription', title: names[id] + ' · ' + reason, body: message });
      record.notified = issue;
    } else if (status === 'live') delete record.notified;
    items.push({ id, name: names[id], status, message, sampledAt, checkedAt: record.checkedAt || null,
      windows: readings, price: priceOf(plans, id), alert });
  }
  return { items, state, events };
}

function load() {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; }
  catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
}

function update(snap, plans, notify, grant, now = Date.now()) {
  if (snap.readonly || !Array.isArray(plans.trackedPlans)) return;
  const previous = load();
  const { state, items, events } = check(snap, plans, previous, now);
  snap.subscriptionStatus = items;
  for (const item of items) {
    if (!['duplicate', 'mismatch', 'changed'].includes(item.status)) continue;
    const key = item.id === 'plus' && plans.separatePlus ? 'plusQuota' : 'chatgptQuota';
    if (!plans.separatePlus && tier(snap[key]) !== item.id) continue;
    snap[key] = { available: false, reason: item.message };
  }
  // 未开启外部推送时，也应有本机额度预警。按账号和重置窗口去重。
  if (!plans.alerts?.enabled || !plans.alerts?.webhookUrl) {
    for (const item of items) {
      for (const name of ['fiveHour', 'weekly']) {
        const key = item.id + '-' + name;
        if (previous[key] && previous[key] > now) state[key] = previous[key];
      }
      if (item.status !== 'live') continue;
      for (const w of item.windows) {
        if (w.used < (plans.alerts?.thresholds?.[w.key] ?? 85)) continue;
        const key = item.id + '-' + w.key;
        // 仅返回剩余毫秒的接口每次换算都有时差，不能用严格相等判断。
        const period = w.resetAt || previous[key] || now + day;
        state[key] = period;
        if (!previous[key] || Math.abs(previous[key] - period) > 60_000) events.push({ type: 'quota-alert', title: item.name + ' · 额度预警',
          body: (w.key === 'weekly' ? '周窗口' : '短时窗口') + '已用 ' + w.used + '%' });
      }
    }
  }
  if (plans.trackedPlans.includes('pro') && grant && !grant.error) {
    const reason = grant.daysLeft < 0 ? '账期已结束' : grant.remainingUsd === 0 ? '本期已用完' :
      grant.daysLeft <= 3 ? '即将到期' : grant.usedPercent >= 90 ? '余额偏低' : grant.stale ? '读数超过 12 小时未更新' : '';
    if (reason) {
      state.credit = grant.expires + reason;
      if (state.credit !== previous.credit) events.push({ type: 'subscription', title: 'Pro API 赠金 · ' + reason,
        body: '请在官方账单核对本期余额和到期日。' });
    }
  }
  for (const event of events) notify.add(event);
  if (JSON.stringify(previous) !== JSON.stringify(state)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
  }
}

// 展示端不自行猜测订阅，也不把主端的读数标为本机实时结果。
function synced(tracked, snapshot, maxAge, now = Date.now()) {
  const age = now - snapshot?.generatedAt;
  return tracked.map(id => {
    const item = snapshot?.subscriptionStatus?.find(s => s.id === id);
    const expired = !item || !(age >= 0 && age <= maxAge) ||
      (item.sampledAt && now - item.sampledAt > maxAge);
    const status = expired ? 'stale' : item.status === 'live' ? 'sample' : item.status;
    return { id, name: names[id], status, price: item?.price, checkedAt: item?.checkedAt, sampledAt: item?.sampledAt,
      message: expired ? '等待主端重新同步核验结果。' : item.status === 'live' ? '主端同步' : item.message,
      windows: expired ? [] : item.windows.filter(w => !w.resetAt || w.resetAt > now) };
  });
}

module.exports = { check, update, tier, synced };
