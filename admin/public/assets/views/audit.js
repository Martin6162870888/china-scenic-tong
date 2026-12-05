import { $, $$, api, esc, fmt, icon, debounce } from '../core.js';

let page = 1;
let keyword = '';
let action = '';

const ACTION_LABEL = {
  create: '新增', update: '编辑', bulk: '批量修改', import: '导入',
  dict_merge: '品类归并', feedback_fix: '反馈回写', lead_update: '需求变更',
  lead_followup: '跟进记录', feedback_handle: '反馈处理', reveal_phone: '查看手机号',
  user_create: '新建账号', user_update: '账号变更', user_reset: '重置密码', password_change: '修改密码',
};
const ACTION_CLS = {
  create: 'badge-green', update: 'badge-soft', bulk: 'badge-sand', import: 'badge-info',
  dict_merge: 'badge-warn', feedback_fix: 'badge-green', lead_update: 'badge-soft',
  lead_followup: 'badge-info', feedback_handle: 'badge-green', reveal_phone: 'badge-warn',
  user_create: 'badge-info', user_update: 'badge-soft', user_reset: 'badge-warn', password_change: 'badge-soft',
};

export default {
  async render(root) {
    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">操作日志</h1>
        <p class="page-desc">所有写操作与敏感读操作都会留痕，保留 12 个月</p>
      </div>
    </div>

    <section class="card">
      <div class="toolbar">
        <input class="filter-input" id="auSearch" placeholder="搜索操作人 / 对象" style="width:220px">
        <select class="filter-input" id="auAction">
          <option value="">全部操作</option>
          ${Object.entries(ACTION_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
        </select>
        <div class="grow"></div>
        <span class="card-sub" id="auTotal"></span>
      </div>
      <div id="auBody"></div>
      <div class="pager"><span id="auRange"></span><div class="right" id="auPager"></div></div>
    </section>`;

    $('#auSearch', root).addEventListener('input', debounce((e) => { keyword = e.target.value.trim(); page = 1; load(); }, 300));
    $('#auAction', root).addEventListener('change', (e) => { action = e.target.value; page = 1; load(); });
    await load();
  },
};

async function load() {
  const p = new URLSearchParams({ page: String(page) });
  if (keyword) p.set('keyword', keyword);
  if (action) p.set('action', action);
  const data = await api('/api/audit?' + p.toString());

  $('#auTotal').textContent = `共 ${fmt.num(data.total)} 条`;
  $('#auRange').textContent = `第 ${(data.page - 1) * 20 + 1}-${Math.min(data.page * 20, data.total)} 条`;

  const box = $('#auBody');
  if (!data.rows.length) {
    box.innerHTML = `<div class="empty"><div class="empty-icon">${icon('clock', 20)}</div>
      <div class="empty-title">没有匹配的日志</div></div>`;
    return;
  }

  box.innerHTML = `<div class="table-wrap">
    <table class="table">
      <thead><tr><th style="width:150px">时间</th><th style="width:96px">操作人</th><th style="width:110px">动作</th><th>对象</th><th>变更摘要</th></tr></thead>
      <tbody>
        ${data.rows.map((r) => `<tr style="cursor:default">
          <td class="cell-mono">${fmt.datetime(r.at || r.created_at)}</td>
          <td>${esc(r.operator)}</td>
          <td><span class="badge ${ACTION_CLS[r.action] || 'badge-soft'}">${esc(ACTION_LABEL[r.action] || r.action)}</span></td>
          <td>${esc(r.target_name || '—')}${r.target_type === 'scenic' && r.target_id ? `<span style="font-size:11px;color:var(--muted-2)"> #${r.target_id}</span>` : ''}</td>
          <td style="font-size:11.5px;color:var(--muted)">${esc(summary(r))}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>`;

  $('#auPager').innerHTML = `
    <button ${data.page <= 1 ? 'disabled' : ''} data-p="${data.page - 1}">${icon('chevronLeft', 13)}</button>
    <span style="padding:0 8px;font-size:12px">${data.page} / ${data.pages || 1}</span>
    <button ${data.page >= (data.pages || 1) ? 'disabled' : ''} data-p="${data.page + 1}">${icon('chevronRight', 13)}</button>`;
  $$('#auPager button').forEach((b) => b.addEventListener('click', () => { page = Number(b.dataset.p); load(); }));
}

function summary(r) {
  if (!r.diff) return '—';
  if (r.diff.changed !== undefined) return `影响 ${r.diff.changed} 家景区`;
  if (r.diff.before) {
    const keys = Object.keys(r.diff.after || {});
    return keys.length ? keys.map((k) => `${k} → ${fmtVal(r.diff.after[k])}`).join('，') : '无实际变更';
  }
  return Object.keys(r.diff).map((k) => {
    const d = r.diff[k];
    return `${k}: ${fmtVal(d && d.old)} → ${fmtVal(d && d.new)}`;
  }).join('，');
}

function fmtVal(v) {
  if (v === null || v === undefined) return '空';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v).slice(0, 20);
}
