import {
  $, $$, api, esc, fmt, icon, toast, drawer, statusBadge, FEEDBACK_STATUS, FEEDBACK_KIND,
} from '../core.js';

let filter = { status: '', kind: '' };

export default {
  async render(root) {
    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">反馈中心</h1>
        <p class="page-desc" id="fbCount">小程序端三个入口的客户反馈都会汇总到这里</p>
      </div>
    </div>

    <section class="card">
      <div class="toolbar">
        <select class="filter-input" id="fbStatus">
          <option value="">全部状态</option>
          ${Object.entries(FEEDBACK_STATUS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}
        </select>
        <select class="filter-input" id="fbKind">
          <option value="">全部类型</option>
          ${Object.entries(FEEDBACK_KIND).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
        </select>
        <div class="grow"></div>
        <span class="card-sub" id="fbHint"></span>
      </div>
      <div id="fbBody" style="padding:0"></div>
    </section>`;

    $('#fbStatus', root).addEventListener('change', (e) => { filter.status = e.target.value; load(); });
    $('#fbKind', root).addEventListener('change', (e) => { filter.kind = e.target.value; load(); });
    await load();
  },
};

async function load() {
  const p = new URLSearchParams();
  if (filter.status) p.set('status', filter.status);
  if (filter.kind) p.set('kind', filter.kind);
  const data = await api('/api/feedback?' + p.toString());
  const box = $('#fbBody');
  $('#fbCount').textContent = `共 ${data.total} 条反馈 · 待处理 ${data.rows.filter((r) => r.status === 'new').length} 条`;
  $('#fbHint').textContent = '48 小时内应处理完毕';

  if (!data.rows.length) {
    box.innerHTML = `<div class="empty" style="padding:64px 24px">
      <div class="empty-icon">${icon('chat', 20)}</div>
      <div class="empty-title">暂无客户反馈</div>
      <div class="empty-desc">小程序已上线三个反馈入口：底部 tabBar、首页引导卡、景区详情页「信息有误」链接。客户提交后会实时出现在这里。</div>
    </div>`;
    return;
  }

  box.innerHTML = `<div class="table-wrap">
    <table class="table">
      <thead><tr><th style="width:96px">类型</th><th>内容</th><th>关联景区</th><th>反馈人</th><th>状态</th><th class="right">时间</th></tr></thead>
      <tbody>
        ${data.rows.map((f) => `
          <tr data-fb="${f.id}">
            <td><span class="badge ${f.kind === 'info' ? 'badge-warn' : 'badge-soft'}">${esc(FEEDBACK_KIND[f.kind] || f.kind)}</span></td>
            <td><div class="cell-main" style="font-weight:400">${esc((f.content || '').slice(0, 42))}${(f.content || '').length > 42 ? '…' : ''}</div>
              <div class="cell-sub">来自 ${esc(f.page_from || '小程序')}${f.is_sample ? ' · 示例数据' : ''}</div></td>
            <td>${esc(f.scenic_name || '—')}</td>
            <td>${esc(f.contact_name || '匿名')} <span style="color:var(--muted-2);font-size:11.5px">${esc(f.contact_phone || '')}</span></td>
            <td>${statusBadge(FEEDBACK_STATUS, f.status)}</td>
            <td class="right" style="font-size:11.5px;color:var(--muted-2)">${fmt.ago(f.created_at)}</td>
          </tr>`).join('')}
      </tbody>
    </table>
  </div>`;

  $$('[data-fb]', box).forEach((tr) => tr.addEventListener('click', () => openFeedback(Number(tr.dataset.fb), data.rows)));
}

function openFeedback(id, rows) {
  const f = rows.find((r) => r.id === id);
  const d = drawer({
    title: FEEDBACK_KIND[f.kind] || '客户反馈',
    sub: `${fmt.datetime(f.created_at)} · 来自${f.page_from || '小程序'}${f.is_sample ? ' · 示例数据' : ''}`,
    body: `
      <div class="card" style="padding:16px;margin-bottom:14px">
        <div style="font-size:13.5px;line-height:1.9;color:var(--ink-2);white-space:pre-wrap">${esc(f.content)}</div>
      </div>
      <div class="card" style="padding:14px 16px;margin-bottom:14px">
        <div class="kv">
          <dt>关联景区</dt><dd>${esc(f.scenic_name || '未关联')}</dd>
          <dt>反馈人</dt><dd>${esc(f.contact_name || '匿名')} ${esc(f.contact_phone || '')}</dd>
          <dt>当前状态</dt><dd>${statusBadge(FEEDBACK_STATUS, f.status)}</dd>
        </div>
      </div>
      ${f.kind === 'info' ? `<div style="padding:12px 14px;border-radius:10px;background:var(--green-50);border:1px solid var(--green-100);font-size:12.5px;color:var(--green-700)">
        <b>可转纠错任务</b><br>处理完成后会自动回写景区字段，并记入该景区的变更历史。
      </div>` : ''}`,
    foot: `<button class="btn" data-c>关闭</button>
      <div class="right">
        <button class="btn" id="btnClose2">无需处理</button>
        <button class="btn btn-primary" id="btnHandle">${f.kind === 'info' ? '转纠错并回写' : '标记已处理'}</button>
      </div>`,
  });

  d.el.querySelector('[data-c]').addEventListener('click', d.close);
  d.el.querySelector('#btnClose2').addEventListener('click', async () => {
    await api(`/api/feedback/${id}/handle`, { body: { action: 'close', note: '无需处理' } });
    toast('已关闭'); d.close(); load();
  });
  d.el.querySelector('#btnHandle').addEventListener('click', async () => {
    await api(`/api/feedback/${id}/handle`, { body: { action: 'handle', note: '已核实并处理' } });
    toast('已处理');
    d.close(); load();
    if (f.scenic_id) toast('可到景区库补充该条信息');
  });
}
