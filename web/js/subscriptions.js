import { snap } from './state.js';
import { esc, toast } from './utils.js';
import { refreshNotify } from './notify.js';

const labels = {
  live: '实时', sample: '采样', previous: '上次记录', pending: '待核验', unlinked: '待连接',
  changed: '套餐变更', mismatch: '请核对账号', duplicate: '重复登录', error: '核验失败', stale: '记录过期',
};
const clock = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
});
const stamp = ms => clock.format(new Date(ms));

function windowLine(w) {
  const remaining = +(100 - w.used).toFixed(1);
  const label = w.key === 'weekly' ? '周窗口' : w.hours ? +w.hours.toFixed(1) + ' 小时' : '短时窗口';
  return `<div class="plan-window">
    <div><span>${label}</span><strong>剩余 ${remaining}%</strong></div>
    <meter min="0" max="100" value="${remaining}" aria-label="${label}剩余百分比"></meter>
    <small>${w.resetAt ? stamp(w.resetAt) + ' 重置' : '未提供重置时间'}</small>
  </div>`;
}

function card(item) {
  const last = item.status === 'sample' ? item.sampledAt : item.checkedAt;
  const label = item.status === 'sample' ? '采样' : item.status === 'live' ? '核验' : '上次成功';
  const login = !snap.readonly && item.id === 'plus' && snap.plans.separatePlus && ['unlinked', 'duplicate', 'mismatch'].includes(item.status);
  return `<article class="plan-panel" data-state="${item.status}">
    <header><h3>${esc(item.name)}</h3><span>${labels[item.status]}</span></header>
    <div class="plan-body">
      ${item.message ? `<p>${esc(item.message)}</p>` : ''}
      ${login ? '<details><summary>如何登录 Plus</summary><p>在终端运行以下命令，在浏览器中选择 Plus 账号。完成后点击看板的刷新按钮。</p><code>CODEX_HOME="$HOME/.codex-plus" codex login</code></details>' : ''}
      ${item.windows.map(windowLine).join('')}
    </div>
    <footer><span>${last ? label + ' ' + stamp(last) : '尚无核验记录'}</span>${item.price ? '<span>配置月费 ' + esc(item.price) + '</span>' : ''}</footer>
  </article>`;
}

let rendered;

export function renderSubscriptions() {
  const items = snap.subscriptionStatus;
  const section = document.getElementById('subscriptions');
  section.hidden = !Array.isArray(items) && !!snap.readonly;
  document.getElementById('planLink').hidden = section.hidden;
  if (section.hidden) return;
  if (!Array.isArray(items)) {
    document.getElementById('planCount').textContent = '自动发现 · 可选择要监控的套餐';
    return;
  }
  const live = items.filter(i => i.status === 'live').length;
  document.getElementById('planCount').textContent = items.length ? (snap.readonly ? '主端同步 · ' + items.length + ' 项' : `实时 ${live} / ${items.length}`) : '已暂停';
  const grid = document.getElementById('planGrid');
  const open = grid.querySelector('details[open]');
  const html = items.map(card).join('') || '<p class="mut">未监控套餐。可通过管理套餐重新开启。</p>';
  if (rendered !== html) {
    grid.innerHTML = html;
    rendered = html;
    if (open && grid.querySelector('details')) grid.querySelector('details').open = true;
  }
  document.getElementById('managePlans').hidden = !!snap.readonly;
}

export function initSubscriptions(load) {
  const dialog = document.getElementById('planDialog');
  const form = dialog.querySelector('form');
  document.getElementById('managePlans').onclick = () => {
    for (const box of form.querySelectorAll('[name=plan]')) box.checked = (snap.plans.trackedPlans || []).includes(box.value);
    form.elements.separatePlus.checked = !!snap.plans.separatePlus;
    dialog.showModal();
  };
  form.querySelector('[type=button]').onclick = () => dialog.close();
  form.onsubmit = async e => {
    e.preventDefault();
    const button = form.querySelector('[type=submit]');
    if (button.disabled) return;
    button.disabled = true;
    const body = { trackedPlans: new FormData(form).getAll('plan'), separatePlus: form.elements.separatePlus.checked };
    try {
      const result = await fetch('/api/plans', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!result.ok) throw new Error();
      dialog.close();
      if (await load()) toast('套餐监控已更新');
      refreshNotify();
    } catch {
      toast('无法保存监控设置，请刷新后核对');
    } finally {
      button.disabled = false;
    }
  };
}
