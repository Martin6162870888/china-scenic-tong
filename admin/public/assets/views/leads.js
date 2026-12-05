import {
  $, $$, api, esc, fmt, icon, toast, drawer, confirmDialog, debounce,
  statusBadge, LEAD_STATUS, levelBadge,
} from '../core.js';

let mode = 'kanban';
let filter = { status: 'open', keyword: '' };
let cache = [];

const COLS = ['new', 'assigned', 'contacted', 'quoted', 'won'];

export default {
  async render(root) {
    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">需求池</h1>
        <p class="page-desc" id="leadCount">正在加载…</p>
      </div>
      <div class="page-actions">
        <div class="seg" id="modeSeg">
          <button data-mode="kanban" class="${mode === 'kanban' ? 'on' : ''}">看板</button>
          <button data-mode="list" class="${mode === 'list' ? 'on' : ''}">列表</button>
        </div>
      </div>
    </div>

    <section class="card">
      <div class="toolbar">
        <input class="filter-input" id="leadSearch" placeholder="搜索客户 / 公司 / 备注" style="width:220px">
        <select class="filter-input" id="leadStatus">
          <option value="open">进行中</option>
          <option value="all">全部</option>
          ${COLS.map((s) => `<option value="${s}">${LEAD_STATUS[s].label}</option>`).join('')}
        </select>
        <div class="grow"></div>
        <span class="card-sub" id="slaHint"></span>
      </div>
      <div id="leadBody" style="padding:14px"></div>
    </section>`;

    $$('#modeSeg button', root).forEach((b) => b.addEventListener('click', () => {
      mode = b.dataset.mode;
      $$('#modeSeg button', root).forEach((x) => x.classList.toggle('on', x === b));
      paint();
    }));
    $('#leadSearch', root).addEventListener('input', debounce((e) => { filter.keyword = e.target.value.trim(); loadLeads(); }, 300));
    $('#leadStatus', root).addEventListener('change', (e) => {
    filter.status = e.target.value;
    if (['lost', 'invalid'].includes(filter.status)) {
      mode = 'list';
      $$('#modeSeg button', root).forEach((x) => x.classList.toggle('on', x.dataset.mode === 'list'));
    }
    loadLeads();
  });
    await loadLeads();
  },
};

async function loadLeads() {
  const p = new URLSearchParams();
  if (filter.status) p.set('status', filter.status);
  if (filter.keyword) p.set('keyword', filter.keyword);
  const data = await api('/api/leads?' + p.toString());
  cache = data.rows;
  $('#leadCount').textContent = `共 ${data.total} 条需求 · 按提交时间倒序`;
  const overdue = cache.filter((l) => ['new', 'assigned'].includes(l.status) && Date.now() - Date.parse(l.created_at) > 2 * 3600 * 1000).length;
  $('#slaHint').innerHTML = overdue
    ? `<span class="delta down">${icon('alert', 11)}${overdue} 条超过 2 小时未联系</span>`
    : `<span class="delta up">${icon('check', 11)}首响全部达标</span>`;
  paint();
}

function leadCard(l) {
  const mins = Math.floor((Date.now() - Date.parse(l.created_at)) / 60000);
  const late = ['new', 'assigned'].includes(l.status) && mins > 120;
  return `<div class="kan-card" data-lead="${l.id}">
    <div class="t">${esc(l.contact_name)}
      ${l.people_count >= 500 ? '<span class="badge badge-soft">大团</span>' : ''}
      ${late ? '<span class="badge badge-danger" style="margin-left:auto">超时</span>' : ''}
    </div>
    <div class="m">
      <span>${esc(l.activity_type || '未填类型')}</span>
      <span>·</span>
      <span>${fmt.num(l.people_count)} 人</span>
      <span>·</span>
      <span>${esc(l.city_from || '—')}</span>
    </div>
    <div class="m" style="margin-top:4px">
      <span style="color:var(--muted-2)">${esc((l.note || '无备注').slice(0, 22))}</span>
    </div>
    <div class="m" style="margin-top:6px;justify-content:space-between">
      <span style="color:var(--muted-2)">${fmt.ago(l.created_at)}</span>
      <span>${l.owner ? esc(l.owner) : '<span style="color:var(--warn)">待分配</span>'}</span>
    </div>
  </div>`;
}

function paint() {
  const box = $('#leadBody');
  if (!box) return;

  if (mode === 'kanban') {
    box.innerHTML = `<div class="kanban">
      ${COLS.map((st) => {
        const items = cache.filter((l) => l.status === st);
        return `<div class="kan-col">
          <div class="kan-head">
            <span class="dot ${st === 'new' ? 'dot-warn' : st === 'won' ? 'dot-ok' : st === 'lost' ? 'dot-danger' : 'dot-muted'}"></span>
            ${LEAD_STATUS[st].label}
            <span class="kan-count">${items.length}</span>
          </div>
          <div class="kan-body">
            ${items.length ? items.map(leadCard).join('') : '<div style="padding:14px 8px;font-size:12px;color:var(--muted-2);text-align:center">暂无</div>'}
          </div>
        </div>`;
      }).join('')}
    </div>`;
  } else {
    box.innerHTML = `<div class="table-wrap">
      <table class="table">
        <thead><tr>
          <th>客户</th><th>活动</th><th class="right">人数</th><th>预算</th><th>出发地</th>
          <th>期望时间</th><th>状态</th><th>负责人</th><th class="right">提交</th>
        </tr></thead>
        <tbody>
          ${cache.length ? cache.map((l) => `
            <tr data-lead="${l.id}">
              <td><div class="cell-main">${esc(l.contact_name)}</div>
                <div class="cell-sub">${esc(l.company || l.contact_phone)}</div></td>
              <td>${esc(l.activity_type || '—')}</td>
              <td class="right num">${fmt.num(l.people_count)}</td>
              <td>${esc(l.budget || '—')}</td>
              <td>${esc(l.city_from || '—')}</td>
              <td>${esc(l.travel_month || '—')}</td>
              <td>${statusBadge(LEAD_STATUS, l.status)}</td>
              <td>${l.owner ? esc(l.owner) : '<span style="color:var(--warn)">待分配</span>'}</td>
              <td class="right" style="font-size:11.5px;color:var(--muted-2)">${fmt.ago(l.created_at)}</td>
            </tr>`).join('') : `<tr><td colspan="9"><div class="empty">
              <div class="empty-icon">${icon('inbox', 20)}</div>
              <div class="empty-title">没有符合条件的需求</div>
              <div class="empty-desc">客户在小程序提交需求后会实时进入这里。</div>
            </div></td></tr>`}
        </tbody>
      </table>
    </div>`;
  }

  $$('[data-lead]', box).forEach((el) => el.addEventListener('click', () => openLead(Number(el.dataset.lead))));
}

/* ───────────── 详情 ───────────── */

async function openLead(id) {
  const data = await api('/api/leads/' + id);
  const l = data.lead;
  const mins = Math.floor((Date.now() - Date.parse(l.created_at)) / 60000);
  const late = ['new', 'assigned'].includes(l.status) && mins > 120;

  const d = drawer({
    title: l.contact_name,
    sub: `${l.activity_type || '未填类型'} · ${fmt.num(l.people_count)} 人 · 提交于 ${fmt.datetime(l.created_at)}`,
    body: `
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">
        ${statusBadge(LEAD_STATUS, l.status)}
        <span style="font-size:12px;color:var(--muted)">负责人 ${esc(l.owner || '未分配')}</span>
        <span style="margin-left:auto;font-size:12px;color:${late ? 'var(--danger)' : 'var(--muted)'}">
          ${l.first_response_at ? `首响用时 ${fmt.duration(Date.parse(l.first_response_at) - Date.parse(l.created_at))}` : (late ? `已等待 ${fmt.duration(mins * 60000)}，超过承诺时限` : `已等待 ${fmt.duration(mins * 60000)}`)}
        </span>
      </div>

      <section class="card" style="margin-bottom:14px">
        <div class="card-head"><h3 class="card-title">需求要素</h3>
          <div class="right"><button class="btn btn-sm" id="revealPhone">${icon('phone', 13)}${l.phone_masked ? '查看完整号码' : '已显示'}</button></div>
        </div>
        <div class="card-pad" style="display:grid;grid-template-columns:1fr 1fr;gap:12px 20px">
          ${kv('联系电话', `<span id="phoneVal" class="num">${esc(l.contact_phone)}</span>`)}
          ${kv('公司', esc(l.company || '—'))}
          ${kv('人数 / 天数', `${fmt.num(l.people_count)} 人 · ${l.days || 1} 天`)}
          ${kv('预算', esc(l.budget || '—'))}
          ${kv('游玩城市', esc(l.city_from || '—'))}
          ${kv('期望时间', esc(l.travel_month || '—'))}
          ${kv('配套需求', [l.need_hotel && '住宿', l.need_meal && '餐饮', l.need_bus && '大巴', l.need_coach && '教练'].filter(Boolean).join(' / ') || '无')}
          ${kv('来源', esc(l.source_page || '首页快速提交'))}
        </div>
        ${l.note ? `<div class="card-pad" style="padding-top:0">
          <div style="padding:10px 12px;border-left:3px solid var(--sand-500);background:var(--sand-50);border-radius:0 8px 8px 0;font-size:12.5px;color:#6B4E2C">
            <b style="font-size:11.5px;letter-spacing:.04em">客户原话</b><br>${esc(l.note)}
          </div></div>` : ''}
      </section>

      <section class="card" style="margin-bottom:14px">
        <div class="card-head"><h3 class="card-title">系统匹配</h3><span class="card-sub">按人数与区域粗筛</span></div>
        <div class="row-list">
          ${data.match.length ? data.match.map((m) => `
            <div class="row-item">
              <div class="grow">
                <div class="t">${esc(m.name)} ${m.level && m.level.indexOf('5A') === 0 ? '<span class="badge badge-5a">5A</span>' : ''}</div>
                <div class="m">${esc(m.reason)}</div>
              </div>
              <span class="num" style="font-size:11.5px;color:var(--muted)">${m.completeness} 分</span>
            </div>`).join('') : '<div style="padding:16px;font-size:12.5px;color:var(--muted-2)">库内暂无满足人数与区域的候选</div>'}
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h3 class="card-title">跟进记录</h3><span class="card-sub">${data.followups.length} 条</span></div>
        <div class="card-pad">
          <div class="form-grid" style="margin-bottom:12px">
            <div><label class="form-label">方式</label>
              <select class="form-control" id="fuType">
                <option>电话</option><option>微信</option><option>邮件</option><option>面谈</option><option>内部备注</option>
              </select></div>
            <div><label class="form-label">客户意向</label>
              <select class="form-control" id="fuIntent">
                <option value="">未评估</option><option value="高">高</option><option value="中">中</option><option value="低">低</option>
              </select></div>
            <div class="span-2"><label class="form-label">跟进内容</label>
              <textarea class="form-control" id="fuContent" rows="2" placeholder="记录了什么时候联系、客户关心什么、下一步做什么"></textarea></div>
          </div>
          <button class="btn btn-primary btn-sm" id="btnFollow">${icon('plus', 13)}添加跟进</button>

          <div class="timeline" style="margin-top:18px">
            ${data.followups.length ? data.followups.map((f) => `
              <div class="tl-item hot">
                <div class="tl-time">${fmt.datetime(f.created_at)} · ${esc(f.operator)} · ${esc(f.type)}</div>
                <div class="tl-main">${esc(f.content)}</div>
                ${f.intent ? `<div class="tl-meta">意向 ${esc(f.intent)}${f.next_at ? ' · 下次跟进 ' + esc(f.next_at) : ''}</div>` : ''}
              </div>`).join('') : '<div style="font-size:12.5px;color:var(--muted-2)">还没有跟进记录，建议 2 小时内完成首次联系。</div>'}
          </div>
        </div>
      </section>`,
    foot: `<button class="btn btn-sm" id="btnClose">关闭</button>
      <div class="right">
        <button class="btn" id="btnStatus">更改状态</button>
        <button class="btn btn-primary" id="btnAssign">分配负责人</button>
      </div>`,
  });

  if (!l.phone_masked) {
    const b = $('#revealPhone', d.body);
    if (b) { b.disabled = true; b.style.opacity = '.6'; }
  }

  $('#revealPhone', d.body).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (btn.dataset.done) return;
    const ok = await confirmDialog({
      title: '查看完整手机号',
      desc: '客户手机号属于敏感信息，本次查看会记入操作日志，可在「操作日志」中追溯。',
      okText: '确认查看',
    });
    if (!ok) return;
    try {
      const r = await api(`/api/leads/${id}/reveal`, { body: {} });
      $('#phoneVal', d.body).textContent = r.phone;
      btn.dataset.done = '1';
      btn.style.opacity = '.6';
      btn.lastChild.textContent = '已显示';
      toast('已显示，本次查看已记录');
    } catch (err) { toast(err.message, 'err'); }
  });

  $('#btnFollow', d.body).addEventListener('click', async (e) => {
    const content = $('#fuContent', d.body).value.trim();
    if (content.length < 2) { toast('请填写跟进内容', 'warn'); return; }
    e.currentTarget.disabled = true;
    try {
      await api(`/api/leads/${id}/followup`, {
        body: { type: $('#fuType', d.body).value, content, intent: $('#fuIntent', d.body).value || null },
      });
      toast('跟进已记录');
      d.close();
      await loadLeads();
      openLead(id);
    } catch (err) {
      toast(err.message, 'err');
      e.currentTarget.disabled = false;
    }
  });

  $('#btnClose', d.el).addEventListener('click', d.close);

  $('#btnStatus', d.el).addEventListener('click', async () => {
    const map = { won: '标记成交', lost: '标记流失', quoted: '标记已出方案', contacted: '标记已联系', invalid: '标记无效' };
    const html = `<div style="display:flex;flex-direction:column;gap:8px">
      ${Object.entries(map).map(([k, v]) => `<button class="btn" data-set="${k}" style="justify-content:flex-start">${v}</button>`).join('')}
    </div>`;
    const m = await new Promise((resolve) => {
      const dd = drawer({ title: '更改状态', sub: '状态变更会写入跟进时间轴', body: html, foot: '<button class="btn" data-c>取消</button>' });
      dd.body.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => { dd.close(); resolve(b.dataset.set); }));
      dd.el.querySelector('[data-c]').addEventListener('click', () => { dd.close(); resolve(null); });
    });
    if (!m) return;
    let body = { status: m };
    if (m === 'lost') {
      const reason = await confirmDialog({
        title: '标记流失',
        desc: '流失原因会用于后续供给分析，请如实选择。',
        okText: '确认流失',
        danger: true,
        input: { label: '流失原因', placeholder: '价格过高 / 档期不合 / 选了竞品 / 需求取消 / 联系不上' },
      });
      if (!reason) return;
      body.lost_reason = reason;
    }
    try {
      await api('/api/leads/' + id, { method: 'PATCH', body });
      toast('状态已更新');
      d.close();
      await loadLeads();
    } catch (err) { toast(err.message, 'err'); }
  });

  $('#btnAssign', d.el).addEventListener('click', async () => {
    const { rows } = await api('/api/users');
    const html = `<div style="display:flex;flex-direction:column;gap:8px">
      ${rows.map((u) => `<button class="btn" data-owner="${esc(u.name)}" style="justify-content:space-between">
        <span>${esc(u.name)}</span><span style="font-size:11.5px;color:var(--muted)">${esc(u.role)}</span>
      </button>`).join('')}
    </div>`;
    const dd = drawer({ title: '分配负责人', body: html, foot: '<button class="btn" data-c>取消</button>' });
    dd.body.querySelectorAll('[data-owner]').forEach((b) => b.addEventListener('click', async () => {
      try {
        await api('/api/leads/' + id, { method: 'PATCH', body: { owner: b.dataset.owner, status: l.status === 'new' ? 'assigned' : l.status } });
        toast(`已分配给 ${b.dataset.owner}`);
        dd.close(); d.close(); loadLeads();
      } catch (err) { toast(err.message, 'err'); }
    }));
    dd.el.querySelector('[data-c]').addEventListener('click', dd.close);
  });
}

function kv(k, v) {
  return `<div><div style="font-size:11.5px;color:var(--muted-2);margin-bottom:2px">${esc(k)}</div>
    <div style="font-size:13px;color:var(--ink-2)">${v}</div></div>`;
}
