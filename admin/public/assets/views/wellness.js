import { $, $$, api, esc, fmt, icon, toast, confirmDialog } from '../core.js';

const STATUS_TONE = {
  '已通过': 'badge-green',
  '已驳回': 'badge-soft',
  '待核验': 'badge-soft',
  '核验中': 'badge-soft',
  '草稿': 'badge-soft',
  '已过期': 'badge-soft',
};

function fieldCell(v, pendingText = '待核实') {
  if (v === null || v === undefined || v === '' || v === false) {
    return `<span style="color:var(--muted-2)">${pendingText}</span>`;
  }
  return esc(String(v));
}

export default {
  async render(root) {
    const data = await api('/api/wellness/certs');
    const rows = data.rows || [];

    const table = rows.length
      ? `<div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>景区</th><th>状态</th><th>已填字段</th><th>待核项</th><th style="width:150px">操作</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r) => {
                const filled = [];
                if (r.hospital_minutes) filled.push('到院 ' + r.hospital_minutes + ' 分');
                if (r.accessibility_level) filled.push(r.accessibility_level);
                if (r.long_stay_support) filled.push('长住');
                if (r.soft_meal) filled.push('软食');
                if (r.clinic) filled.push('医务室');
                if ((r.tags || []).length) filled.push(r.tags.join(' / '));
                const pending = (r.review_items || []);
                const filledHtml = filled.length
                  ? esc(filled.join(' · '))
                  : '<span style="color:var(--muted-2)">仅有标签</span>';
                return `<tr style="cursor:default">
                  <td>
                    <div class="cell-main" style="font-weight:600">${esc(r.name || '')}</div>
                    <div style="font-size:11.5px;color:var(--muted)">${esc(r.region || '')}${r.push_pending ? ' · 结论待写入云端' : ''}</div>
                  </td>
                  <td><span class="badge ${STATUS_TONE[r.status] || 'badge-soft'}">${esc(r.status || '')}</span></td>
                  <td style="font-size:12px;color:var(--ink-2)">${filledHtml}</td>
                  <td style="font-size:12px">
                    ${pending.length
                      ? pending.map((p) => `<span class="badge badge-soft" style="margin:1px 2px">${esc(p)}</span>`).join('')
                      : '<span style="color:var(--ok)">六项齐</span>'}
                  </td>
                  <td>
                    <button class="btn btn-sm" data-approve="${r.cloud_id}">通过</button>
                    <button class="btn btn-sm" data-reject="${r.cloud_id}">驳回</button>
                  </td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`
      : `<div class="empty" style="padding:48px 0">
          <div class="empty-title">还没有认证记录</div>
          <div class="empty-desc">后台与小程序不同库，点右上「同步云库」把云端的认证书与康养字段拉过来。</div>
        </div>`;

    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">康养认证</h1>
        <p class="page-desc">核验六项硬指标，通过后景区进入康养专区；结论先落本地，再导出 SQL 写回云端</p>
      </div>
      <div class="right">
        <button class="btn" id="syncBtn">${icon('upload', 14)} 同步云库</button>
        <button class="btn" id="sqlBtn">导出 SQL${data.pending_push ? '（' + data.pending_push + '）' : ''}</button>
      </div>
    </div>

    <div class="grid" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:16px">
      <section class="card"><div class="card-pad">
        <div style="font-size:12px;color:var(--muted)">认证记录</div>
        <div style="font-size:24px;font-weight:600">${data.total}</div>
      </div></section>
      <section class="card"><div class="card-pad">
        <div style="font-size:12px;color:var(--muted)">已通过</div>
        <div style="font-size:24px;font-weight:600">${data.approved}</div>
      </div></section>
      <section class="card"><div class="card-pad">
        <div style="font-size:12px;color:var(--muted)">结论待写入云端</div>
        <div style="font-size:24px;font-weight:600">${data.pending_push}</div>
      </div></section>
    </div>

    <section class="card">
      <div class="card-head"><h2 class="card-title">核验清单</h2>
        <span class="card-sub">六项：到院车程 · 无障碍动线 · 长住 · 软食 · 医务室 · 紧急联系人</span>
      </div>
      ${table}
    </section>

    <section class="card" style="margin-top:16px" id="sqlWrap" hidden>
      <div class="card-head"><h2 class="card-title">待写入云端的 SQL</h2>
        <div class="right"><button class="btn btn-sm" id="copySql">复制</button></div>
      </div>
      <div class="card-pad">
        <textarea id="sqlBox" class="form-control" rows="10" style="font-family:ui-monospace,Menlo,monospace;font-size:12px"></textarea>
      </div>
    </section>

    <section class="card" style="margin-top:16px">
      <div class="card-head"><h2 class="card-title">口径说明</h2></div>
      <div class="card-pad" style="font-size:12.5px;line-height:1.9;color:var(--muted)">
        后台是独立库，只读云端认证书；审核结论记录在本地并标记「待写入云端」。<br>
        点「导出 SQL」拿到更新语句，由有云库写权限的一端执行后，再点「同步云库」刷新状态。<br>
        通过即置 <code>is_wellness=true</code> 并给 12 个月有效期；驳回则下架并从专区移除。
      </div>
    </section>`;

    $('#syncBtn').addEventListener('click', async () => {
      try {
        const r = await api('/api/wellness/sync', { method: 'POST', body: {} });
        toast(`已同步 ${r.count} 条认证记录`);
        await this.render(root);
      } catch (e) {
        toast(e.message, 'err');
      }
    });

    $('#sqlBtn').addEventListener('click', async () => {
      const r = await api('/api/wellness/push-sql');
      if (!r.count) return toast('没有待写入的结论', 'err');
      $('#sqlBox').value = r.sql;
      $('#sqlWrap').hidden = false;
      $('#sqlWrap').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('#copySql').addEventListener('click', async () => {
      const box = $('#sqlBox');
      box.select();
      try {
        await navigator.clipboard.writeText(box.value);
        toast('SQL 已复制');
      } catch (e) {
        document.execCommand('copy');
        toast('SQL 已复制');
      }
    });

    $$('[data-approve]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/wellness/certs/${btn.dataset.approve}/review`, {
          method: 'POST',
          body: { action: 'approve' },
        });
        toast('已通过，记得导出 SQL 写回云端');
        await this.render(root);
      });
    });

    $$('[data-reject]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const reason = await confirmDialog({
          title: '驳回认证',
          desc: '写清原因，会随结论一起写回云端并留痕。',
          okText: '确认驳回',
          danger: true,
          input: { placeholder: '例：无障碍动线不实 / 医务室无法提供' },
        });
        if (!reason) return;
        await api(`/api/wellness/certs/${btn.dataset.reject}/review`, {
          method: 'POST',
          body: { action: 'reject', reason: String(reason || '材料不足') },
        });
        toast('已驳回');
        await this.render(root);
      });
    });
  },
};
