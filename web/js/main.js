// 看板前端：渲染 /api/summary（入口模块：加载守卫、渲染调度、静态元素绑定、轮询）
import { toast } from './utils.js';
import { snap, setSnap } from './state.js';
import { safeGet, safeSet, ONBOARD_KEY } from './storage.js';
import { renderGoalBanner } from './goal.js';
import { renderTodaySummary } from './summary.js';
import { renderHealth } from './health.js';
import { renderCards, renderQuotaCards, renderBillingCards } from './render-cards.js';
import {
  renderKpis, renderModelRank, renderProjectStats, renderApiCosts,
  renderModelCosts, renderChart, renderDetail,
  exportApiCsv, exportDetailCsv, exportModelsCsv, exportJson,
} from './render-tables.js';
import { renderNetwork } from './render-network.js';
import { loadReport } from './report.js';
import { initSettings } from './settings.js';
import { renderPlanValue } from './plan-value.js';
import { renderSubscriptions, initSubscriptions } from './subscriptions.js';
import { initNotify, refreshNotify } from './notify.js';

let days = 30;
let everLoaded = false;
let loadSeq = 0; // 加载序号：days 切换 / 60s 轮询 / 手动刷新并发时，晚到的旧响应不得覆盖新快照

// 加载失败：顶部红色横幅 + 重试；首屏还没数据时先给加载骨架
function showError(message) {
  document.getElementById('errMessage').textContent = message;
  document.getElementById('errBanner').hidden = false;
}
function hideError() { document.getElementById('errBanner').hidden = true; }
function renderSkeleton() {
  document.getElementById('kpis').innerHTML = '<div class="skeleton-line">数据构建中…</div>';
  document.getElementById('cards').innerHTML = '<div class="skeleton-line">首次构建要扫描全部本地历史，可能需要几十秒…</div>';
}

// 返回本次加载是否成功（刷新按钮据此区分「已刷新」与「快照已重建但重载失败」）
async function load() {
  const seq = ++loadSeq;
  let message = '无法连接看板服务，数据可能已过期';
  try {
    const r = await fetch('/api/summary?days=' + Math.max(62, days), { signal: AbortSignal.timeout(30_000) });
    // v1.7 云端部署：会话过期/未登录 → 跳登录页（本地无鉴权模式永远不会走到这）
    if (r.status === 401) { location.replace('/login'); return false; }
    message = '读取看板数据失败（HTTP ' + r.status + '）';
    if (!r.ok) throw new Error(message);
    message = '看板返回的数据无法解析';
    const j = await r.json();
    if (seq !== loadSeq) return false; // 已有更新的加载在途/完成：过期响应静默丢弃（不覆盖 snap，不触发 everLoaded / 错误横幅）
    const reportChanged = everLoaded && snap?.builtAt !== j.builtAt;
    j.detailDays = days;
    j.coveredDays = Math.max(62, days);
    setSnap(j);
    message = '已读取数据，页面显示失败';
    render();
    everLoaded = true;
    hideError();
    if (reportChanged) loadReport({ background: true });
    return true;
  } catch (error) {
    if (seq !== loadSeq) return false; // 过期请求的失败同样静默，避免旧错误盖掉新状态
    if (!everLoaded) renderSkeleton();
    if (error.name === 'TimeoutError') message = '读取看板数据超时，稍后自动重试';
    showError(message);
    console.error('[看板]', message, error);
    return false;
  }
}

// ---------- 同步或后台采集延迟时保留上次数据并显示时间 ----------
function renderStaleBanner() {
  const el = document.getElementById('staleBanner');
  if (!el) return;
  const st = snap.syncStale;
  if (st && st.active) {
    el.hidden = false;
    const when = new Date(st.syncedAt).toLocaleString('zh-CN');
    el.innerHTML = `⚠️ 云端数据已 <b>${st.ageHours} 小时</b>未更新（最后一次成功同步：${when}）。`
      + '本页是主机的只读展示端——请检查采集主机是否开机在线、其定时云同步是否在运行（scripts/cloud-sync.sh）。';
  } else if (Date.now() - snap.builtAt > 150_000) {
    el.hidden = false;
    el.textContent = '快照更新延迟，正在显示 ' + new Date(snap.builtAt).toLocaleTimeString('zh-CN') + ' 的数据。';
  } else {
    el.hidden = true;
    el.innerHTML = '';
  }
}

function render() {
  document.getElementById('updatedAt').textContent = '更新于 ' + new Date(snap.builtAt).toLocaleTimeString('zh-CN');
  refreshBtn.title = snap.readonly ? '重新读取主机已同步的数据' : '立即重新采集本机数据';
  renderOnboard();
  renderStaleBanner();
  renderGoalBanner();
  renderTodaySummary();
  document.getElementById('instanceMode').textContent = snap.readonly ? '主端同步 · 只读' : '本机采集';
  renderKpis();
  renderSubscriptions();
  renderCards();
  renderPlanValue();
  renderQuotaCards();
  renderBillingCards();
  renderModelRank();
  renderProjectStats();
  renderApiCosts();
  renderModelCosts();
  renderChart();
  renderNetwork();
  renderDetail();
  renderHealth();
}

// ---------- 新用户引导横幅：所有采集器都没有数据时显示一次 ----------
function renderOnboard() {
  const box = document.getElementById('onboard');
  if (!box) return;
  const total = Object.values(snap.rowStats || {}).reduce((x, y) => x + y, 0);
  const dismissed = !!safeGet(ONBOARD_KEY); // 隐私模式等 localStorage 不可用：safeGet 返回 null 只影响「记住已读」
  if (total > 0 || dismissed) { box.innerHTML = ''; return; }
  box.innerHTML = `
    <div class="glass onboard">
      <div class="onboard-head">
        <b class="onboard-title">第一次使用</b>
        <span class="mut onboard-msg">看板读取的是本机工具的使用记录：ZCode · Claude Code · Claude Desktop · ChatGPT·Codex(cc-switch) · WorkBuddy · DeepSeek Harness。装好并用上任意一个，数据 1 分钟内自动出现；额度卡需要对应套餐的凭证（设置里可配）。</span>
        <button id="onboardOk" class="btn">知道了</button>
      </div>
    </div>`;
  document.getElementById('onboardOk').onclick = () => {
    safeSet(ONBOARD_KEY, '1'); // localStorage 不可用时 safeSet 静默跳过，仅本次收起
    box.innerHTML = '';
  };
}

document.getElementById('daySeg').addEventListener('click', e => {
  if (e.target.dataset.d) {
    days = Number(e.target.dataset.d);
    document.querySelectorAll('#daySeg button').forEach(b => b.classList.toggle('on', b === e.target));
    if (snap?.coveredDays >= days) {
      snap.detailDays = days;
      renderDetail();
    } else {
      load();
    }
  }
});

document.getElementById('exportDetailCsv').addEventListener('click', () => { if (snap) exportDetailCsv(); });
document.getElementById('exportModelsCsv').addEventListener('click', () => { if (snap) exportModelsCsv(); });
document.getElementById('exportApiCsv').addEventListener('click', () => { if (snap) exportApiCsv(); });
document.getElementById('exportJson').addEventListener('click', () => { if (snap) exportJson(); });
document.getElementById('retryBtn').addEventListener('click', () => load());

// ---------- 主动刷新：强制重建快照（/api/refresh = ensureFresh(true)）后重拉渲染，不等 60s 周期 ----------
const refreshBtn = document.getElementById('refreshBtn');
refreshBtn.addEventListener('click', async () => {
  if (refreshBtn.disabled) return;
  refreshBtn.disabled = true;
  const oldText = refreshBtn.textContent;
  refreshBtn.textContent = '⟳ 刷新中…';
  try {
    const r = await fetch('/api/refresh', { method: 'POST', signal: AbortSignal.timeout(45_000) });
    if (r.status === 401) { location.replace('/login'); return; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const ok = await load();
    refreshNotify();
    toast(ok ? (snap.readonly ? '已重新读取同步数据' : '已刷新') : '数据加载失败，稍后自动重试');
  } catch (e) {
    toast('刷新失败：' + e.message);
  } finally {
    refreshBtn.disabled = false;
    refreshBtn.textContent = oldText;
  }
});

// 设置面板保存 / 单价在线应用后通过 loadFn 重拉快照（见 settings.js）
const creditDlg = document.getElementById('creditDlg');
const creditForm = document.getElementById('creditForm');
const creditErr = document.getElementById('creditErr');
document.getElementById('quotaCards').addEventListener('click', e => {
  if (!e.target.closest('[data-edit-credit]')) return;
  creditErr.hidden = true;
  for (const input of creditForm.querySelectorAll('input')) input.value = snap.proApiCredit?.[input.name] ?? '';
  creditDlg.showModal();
});
document.getElementById('creditCancel').onclick = () => creditDlg.close();
creditForm.onsubmit = async e => {
  e.preventDefault();
  const btn = creditForm.querySelector('[type=submit]');
  btn.disabled = true;
  try {
    const r = await fetch('/api/pro-api-credit', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(creditForm))),
    });
    if (!r.ok) throw new Error((await r.json()).error || '保存失败');
    creditDlg.close();
    await load();
  } catch (error) {
    creditErr.textContent = error.message;
    creditErr.hidden = false;
  } finally { btn.disabled = false; }
};

initSettings(load);
initSubscriptions(load);

// 站内通知中心：铃铛/消息卡片面板（角标与列表随 60s 轮询同步）
initNotify();

load();
loadReport();
refreshNotify();
setInterval(() => {
  if (!refreshBtn.disabled) load();
  refreshNotify();
}, 30_000);
