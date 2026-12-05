import { $, $$, api, esc, fmt, icon, donut, sparkline, barRows, statusBadge, LEAD_STATUS, completenessBar } from '../core.js';

export default {
  async render(root) {
    const [o, h, a] = await Promise.all([api('/api/overview'), api('/api/health'), api('/api/analytics')]);
    const trend = o.trend.map((t) => t.leads);
    const clusterTotal = Object.values(o.scenics.clusters).reduce((x, y) => x + y, 0) || 1;
    const funnelMax = a.funnel[0].value || 1;

    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">工作台</h1>
        <p class="page-desc">${fmt.date(new Date())} · 今天有 ${o.leads.pending} 条需求待承接，${o.leads.overdue} 条已超首响时限</p>
      </div>
      <div class="page-actions">
        <button class="btn" data-go="health">${icon('shield')}数据健康度</button>
        <button class="btn btn-primary" data-new>${icon('plus')}新增景区</button>
      </div>
    </div>

    <div class="grid grid-4 fade-in" style="margin-bottom:16px">
      <div class="stat">
        <div class="stat-label">景区总数</div>
        <div class="stat-value num">${fmt.num(o.scenics.total)}<small>家</small></div>
        <div class="stat-foot">
          <span class="badge badge-green">5A ${o.scenics.lv5}</span>
          <span>覆盖 ${Object.keys(o.scenics.clusters).length} 个区域</span>
        </div>
      </div>
      <div class="stat">
        <div class="stat-label">平均数据完整度</div>
        <div class="stat-value num">${o.scenics.avg}<small>分</small></div>
        <div class="stat-foot">
          <div class="progress ${o.scenics.avg >= 60 ? '' : 'warn'}" style="flex:1"><i style="width:${o.scenics.avg}%"></i></div>
          <span>${o.scenics.full} 家完整</span>
        </div>
      </div>
      <div class="stat">
        <div class="stat-label">待承接需求</div>
        <div class="stat-value num">${o.leads.pending}<small>条</small></div>
        <div class="stat-foot">
          ${o.leads.overdue > 0
            ? `<span class="delta down">${icon('alert', 11)}${o.leads.overdue} 条超时</span>`
            : `<span class="delta up">${icon('check', 11)}无超时</span>`}
          <span>今日 ${o.leads.today} 条</span>
        </div>
      </div>
      <div class="stat">
        <div class="stat-label">需求近 7 日</div>
        <div class="stat-value num">${trend.reduce((x, y) => x + y, 0)}<small>条</small></div>
        <div class="stat-foot" style="padding-right:96px">提交趋势</div>
        <div class="stat-spark">${sparkline(trend, { width: 92, height: 34 })}</div>
      </div>
    </div>

    <div class="grid grid-main" style="margin-bottom:16px">
      <section class="card">
        <div class="card-head">
          <h2 class="card-title">需求转化漏斗</h2>
          <span class="card-sub">全量 ${o.leads.total} 条</span>
          <div class="right"><button class="btn btn-sm btn-ghost" data-go="leads">进入需求池${icon('chevronRight', 13)}</button></div>
        </div>
        <div class="card-pad">
          ${a.funnel.map((f, i) => {
            const w = Math.max(6, Math.round((f.value / funnelMax) * 100));
            const prev = i === 0 ? null : a.funnel[i - 1].value;
            const rate = prev ? Math.round((f.value / prev) * 100) : null;
            const colors = ['var(--green-700)', 'var(--green-500)', '#7FA894', 'var(--sand-500)'];
            return `<div style="margin-bottom:14px">
              <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:6px">
                <span style="font-size:12.5px;color:var(--ink-2);width:66px">${esc(f.name)}</span>
                <span class="num" style="font-size:17px;font-weight:600">${fmt.num(f.value)}</span>
                ${rate !== null ? `<span class="badge badge-soft" style="margin-left:auto">转化 ${rate}%</span>` : '<span class="badge badge-soft" style="margin-left:auto">基线</span>'}
              </div>
              <div style="height:9px;background:#EFEBE1;border-radius:6px;overflow:hidden">
                <div style="width:${w}%;height:100%;border-radius:6px;background:${colors[i]}"></div>
              </div>
            </div>`;
          }).join('')}
          <div style="display:flex;gap:18px;margin-top:6px;padding-top:12px;border-top:1px dashed var(--line)">
            <div><div style="font-size:11.5px;color:var(--muted-2)">平均首响</div>
              <div class="num" style="font-size:15px;font-weight:600">${a.avgResponse === null ? '—' : a.avgResponse + ' 分钟'}</div></div>
            <div><div style="font-size:11.5px;color:var(--muted-2)">承诺口径</div>
              <div style="font-size:15px;font-weight:600">2 小时</div></div>
            <div><div style="font-size:11.5px;color:var(--muted-2)">超时率</div>
              <div class="num" style="font-size:15px;font-weight:600;color:${o.leads.overdue ? 'var(--danger)' : 'var(--ok)'}">${o.leads.total ? Math.round((o.leads.overdue / Math.max(o.leads.pending, 1)) * 100) : 0}%</div></div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <h2 class="card-title">数据完整度</h2>
          <div class="right"><span class="card-sub">${o.scenics.total} 家</span></div>
        </div>
        <div class="card-pad" style="display:flex;gap:20px;align-items:center">
          <div style="flex:none">${donut(o.scenics.avg, { size: 104, color: o.scenics.avg >= 60 ? 'var(--green-600)' : 'var(--sand-600)' })}</div>
          <div style="flex:1;min-width:0">
            ${h.fields.slice(0, 5).map((f) => {
              const p = Math.round((f.filled / f.total) * 100);
              return `<div style="display:flex;align-items:center;gap:9px;margin-bottom:7px">
                <span style="font-size:12px;color:var(--muted);width:60px">${esc(f.label)}</span>
                <div class="progress ${p >= 70 ? '' : p >= 30 ? 'warn' : 'bad'}" style="flex:1"><i style="width:${p}%"></i></div>
                <span class="num" style="font-size:11.5px;color:var(--muted);width:34px;text-align:right">${p}%</span>
              </div>`;
            }).join('')}
            <button class="btn btn-sm btn-ghost" data-go="health" style="margin-top:4px;padding-left:0">查看全部字段${icon('chevronRight', 13)}</button>
          </div>
        </div>
      </section>
    </div>

    <div class="grid grid-main">
      <section class="card">
        <div class="card-head">
          <h2 class="card-title">待办</h2>
          <span class="card-sub">需要今天处理</span>
          <div class="right"><button class="btn btn-sm btn-ghost" data-go="leads">全部需求${icon('chevronRight', 13)}</button></div>
        </div>
        <div class="row-list" id="todoList">
          <div class="skeleton" style="height:52px;margin:12px 16px"></div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <h2 class="card-title">最近变更</h2>
          <div class="right"><button class="btn btn-sm btn-ghost" data-go="audit">操作日志${icon('chevronRight', 13)}</button></div>
        </div>
        <div class="row-list">
          ${o.recent.slice(0, 7).map((r) => `
            <div class="row-item">
              <div class="avatar" style="width:26px;height:26px;font-size:11px;background:linear-gradient(140deg,#C8A27A,#A9814F);color:#3A2810">${esc(String(r.operator || '系').slice(0, 1))}</div>
              <div class="grow">
                <div class="t">${esc(r.target_name || r.action)}</div>
                <div class="m">${esc(r.operator)} · ${esc(actionLabel(r.action))} · ${fmt.ago(r.at)}</div>
              </div>
            </div>`).join('')}
        </div>
      </section>
    </div>

    <div class="grid grid-2" style="margin-top:16px">
      <section class="card">
        <div class="card-head"><h2 class="card-title">区域分布</h2></div>
        <div class="card-pad">
          ${Object.entries(o.scenics.clusters).sort((x, y) => y[1] - x[1]).map(([k, v]) => `
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
              <span style="font-size:12.5px;color:var(--ink-2);width:64px">${esc(k)}</span>
              <div style="flex:1;height:8px;background:#EFEBE1;border-radius:6px;overflow:hidden">
                <div style="width:${Math.round((v / clusterTotal) * 100)}%;height:100%;background:linear-gradient(90deg,var(--green-500),var(--green-700));border-radius:6px"></div>
              </div>
              <span class="num" style="font-size:12px;color:var(--muted);width:46px;text-align:right">${fmt.num(v)}</span>
            </div>`).join('')}
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <h2 class="card-title">需求构成</h2>
          <span class="card-sub">按游玩类型</span>
        </div>
        <div class="card-pad">
          ${a.byType.length ? barRows(a.byType.slice(0, 6)) : '<div class="empty" style="padding:20px">暂无需求数据</div>'}
        </div>
      </section>
    </div>
    `;

    $$('[data-go]', root).forEach((b) => b.addEventListener('click', () => { location.hash = '#/' + b.dataset.go; }));
    $('[data-new]', root).addEventListener('click', () => { location.hash = '#/scenics'; sessionStorage.setItem('scenicNew', '1'); });

    // 待办：超时需求 + 待处理反馈
    const [leadRes, fbRes] = await Promise.all([api('/api/leads?status=open'), api('/api/feedback?status=new')]);
    const todos = [];
    leadRes.rows.filter((l) => l.status === 'new' || l.status === 'assigned').slice(0, 4).forEach((l) => {
      const mins = Math.floor((Date.now() - Date.parse(l.created_at)) / 60000);
      const late = mins > 120;
      todos.push({
        kind: 'lead',
        title: `${l.contact_name} · ${l.people_count} 人 · ${l.activity_type}`,
        meta: `${l.city_from || '未填'} · ${l.budget || '预算未填'} · 提交于 ${fmt.ago(l.created_at)}`,
        tag: late ? `<span class="delta down">超时 ${fmt.duration(mins * 60000)}</span>` : `<span class="delta flat">待联系</span>`,
        go: 'leads',
      });
    });
    fbRes.rows.slice(0, 2).forEach((f) => {
      todos.push({
        kind: 'feedback',
        title: `反馈：${(f.content || '').slice(0, 22)}`,
        meta: `${f.scenic_name || '未关联景区'} · ${fmt.ago(f.created_at)}`,
        tag: '<span class="badge badge-warn">待处理</span>',
        go: 'feedback',
      });
    });

    const tl = $('#todoList', root);
    if (!todos.length) {
      tl.innerHTML = `<div class="empty"><div class="empty-icon">${icon('check', 20)}</div>
        <div class="empty-title">今天没有待办</div><div class="empty-desc">需求都已承接，反馈也都处理完了。</div></div>`;
    } else {
      tl.innerHTML = todos.map((t) => `
        <div class="row-item" data-go="${t.go}">
          <div style="width:26px;height:26px;border-radius:8px;background:${t.kind === 'lead' ? 'var(--green-50)' : 'var(--sand-50)'};display:grid;place-items:center;color:${t.kind === 'lead' ? 'var(--green-700)' : 'var(--sand-600)'}">
            ${icon(t.kind === 'lead' ? 'inbox' : 'chat', 14)}
          </div>
          <div class="grow">
            <div class="t">${esc(t.title)}</div>
            <div class="m">${esc(t.meta)}</div>
          </div>
          ${t.tag}
        </div>`).join('');
      $$('[data-go]', tl).forEach((el) => el.addEventListener('click', () => { location.hash = '#/' + el.dataset.go; }));
    }
  },
};

function actionLabel(a) {
  return ({
    create: '新增', update: '编辑', bulk: '批量修改', import: '导入', dict_merge: '品类归并',
    feedback_fix: '反馈回写', lead_update: '需求状态变更',
  })[a] || a;
}
