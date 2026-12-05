import {
  $, $$, api, esc, fmt, icon, toast, drawer, confirmDialog, debounce,
  levelBadge, completenessBar, statusBadge,
} from '../core.js';

const CATEGORIES = ['自然风景区', '主题乐园', '水上乐园', '动物园', '海洋馆', '文物古迹', '古镇', '博物馆',
  '演出', '漂流', '游船', '温泉', '植物园', '滑雪场', '高空观光', '冰雪乐园', '影视基地', '度假区',
  '园林', '动物', '科技馆', '美术馆', '红色景区'];

const LEVELS = ['', '5A 级景区', '4A 级景区', '3A 级景区', '省级旅游度假区', '国家级旅游度假区', '国家级风景名胜区'];
const CLUSTERS = ['长三角', '京津冀', '珠三角', '成渝', '其他区域'];
const PROVINCES = ['北京', '天津', '河北', '山西', '内蒙古', '辽宁', '吉林', '黑龙江', '上海', '江苏', '浙江', '安徽',
  '福建', '江西', '山东', '河南', '湖北', '湖南', '广东', '广西', '海南', '重庆', '四川', '贵州', '云南', '西藏',
  '陕西', '甘肃', '青海', '宁夏', '新疆'];

const q = {
  keyword: '', cluster: '', category: '', level: '', completeness: '', verified: '',
  minFit: '', sort: 'weight', page: 1, size: 20, missing: '',
};

let selected = new Set();
let lastData = { rows: [], total: 0, pages: 1 };

export default {
  async render(root) {
    const pendingKeyword = sessionStorage.getItem('scenicKeyword');
    if (pendingKeyword) { q.keyword = pendingKeyword; q.page = 1; sessionStorage.removeItem('scenicKeyword'); }

    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">景区库</h1>
        <p class="page-desc" id="listCount">正在加载…</p>
      </div>
      <div class="page-actions">
        <button class="btn" id="btnImport">${icon('upload')}批量导入</button>
        <button class="btn btn-primary" id="btnNew">${icon('plus')}新增景区</button>
      </div>
    </div>

    <section class="card">
      <div class="toolbar">
        <input class="filter-input" id="fKeyword" placeholder="搜索名称 / 城市 / 集团" style="width:200px" value="${esc(q.keyword)}">
        <select class="filter-input" id="fCluster">
          <option value="">全部区域</option>
          ${CLUSTERS.map((c) => `<option value="${c}" ${q.cluster === c ? 'selected' : ''}>${c}</option>`).join('')}
        </select>
        <select class="filter-input" id="fCategory">
          <option value="">全部品类</option>
          ${CATEGORIES.map((c) => `<option value="${c}" ${q.category === c ? 'selected' : ''}>${c}</option>`).join('')}
        </select>
        <select class="filter-input" id="fLevel">
          <option value="">全部等级</option>
          <option value="5A 级景区" ${q.level === '5A 级景区' ? 'selected' : ''}>5A</option>
          <option value="4A 级景区" ${q.level === '4A 级景区' ? 'selected' : ''}>4A</option>
          <option value="none" ${q.level === 'none' ? 'selected' : ''}>未标注</option>
        </select>
        <select class="filter-input" id="fCompleteness">
          <option value="">全部完整度</option>
          <option value="full" ${q.completeness === 'full' ? 'selected' : ''}>完整 ≥80</option>
          <option value="partial" ${q.completeness === 'partial' ? 'selected' : ''}>部分 40-79</option>
          <option value="low" ${q.completeness === 'low' ? 'selected' : ''}>缺失 &lt;40</option>
        </select>
        <select class="filter-input" id="fVerified">
          <option value="">全部状态</option>
          <option value="已核实" ${q.verified === '已核实' ? 'selected' : ''}>已核实</option>
          <option value="待核实" ${q.verified === '待核实' ? 'selected' : ''}>待核实</option>
        </select>
        <select class="filter-input" id="fSort">
          <option value="weight" ${q.sort === 'weight' ? 'selected' : ''}>按权重</option>
          <option value="completeness" ${q.sort === 'completeness' ? 'selected' : ''}>按完整度</option>
          <option value="name" ${q.sort === 'name' ? 'selected' : ''}>按名称</option>
          <option value="updated" ${q.sort === 'updated' ? 'selected' : ''}>按更新时间</option>
        </select>
        <button class="btn btn-sm btn-ghost" id="btnReset">重置</button>
        <div class="grow"></div>
      </div>

      <div id="bulkBar" style="display:none;padding:10px 16px;background:var(--green-50);border-bottom:1px solid var(--green-100);align-items:center;gap:10px">
        <span style="font-size:12.5px;color:var(--green-700)"><b id="selCount">0</b> 项已选</span>
        <button class="btn btn-sm" data-bulk="category">改品类</button>
        <button class="btn btn-sm" data-bulk="level">改等级</button>
        <button class="btn btn-sm" data-bulk="weight">调权重</button>
        <button class="btn btn-sm" data-bulk="offline">下线</button>
        <button class="btn btn-sm" data-bulk="online">上线</button>
        <button class="btn btn-sm btn-ghost" id="clearSel" style="margin-left:auto">取消选择</button>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th style="width:36px"><span class="checkbox" id="checkAll">${icon('check', 10)}</span></th>
              <th>景区</th>
              <th>所在城市</th>
              <th>区域</th>
              <th>品类</th>
              <th style="width:118px">等级</th>
              <th class="right">建议人数</th>
              <th class="right">门票</th>
              <th style="width:132px">完整度</th>
              <th>数据状态</th>
              <th class="right" style="width:96px">更新</th>
            </tr>
          </thead>
          <tbody id="rows">
            <tr><td colspan="11"><div class="skeleton" style="height:260px"></div></td></tr>
          </tbody>
        </table>
      </div>

      <div class="pager">
        <span id="rangeText"></span>
        <span class="card-sub" id="pageInfo" style="margin-left:10px"></span>
        <div class="right" id="pagerBtns"></div>
      </div>
    </section>
    `;

    bindFilters(root);
    $('#btnNew', root).addEventListener('click', () => openCreate());
    $('#btnImport', root).addEventListener('click', () => { location.hash = '#/import'; });
    $('#checkAll', root).addEventListener('click', () => toggleAll());
    $('#clearSel', root).addEventListener('click', () => { selected.clear(); syncSelection(); });
    $$('[data-bulk]', root).forEach((b) => b.addEventListener('click', () => bulkAction(b.dataset.bulk)));

    if (sessionStorage.getItem('scenicNew')) { sessionStorage.removeItem('scenicNew'); openCreate(); }
    await load();
  },
};

/* ───────────── 列表 ───────────── */

function bindFilters(root) {
  const reload = () => { q.page = 1; load(); };

  $('#fKeyword', root).addEventListener('input', debounce((e) => { q.keyword = e.target.value.trim(); reload(); }, 320));
  [['fCluster', 'cluster'], ['fCategory', 'category'], ['fLevel', 'level'], ['fCompleteness', 'completeness'], ['fVerified', 'verified'], ['fSort', 'sort']]
    .forEach(([id, key]) => {
      const el = $('#' + id, root);
      if (el) el.addEventListener('change', (e) => { q[key] = e.target.value; reload(); });
    });
  $('#btnReset', root).addEventListener('click', () => {
    Object.assign(q, { keyword: '', cluster: '', category: '', level: '', completeness: '', verified: '', sort: 'weight', page: 1, missing: '' });
    document.querySelector('#view').__rerender = true;
    rerender(root);
  });
}

function rerender(root) {
  root.innerHTML = '';
  import('./scenics.js').then((m) => m.default.render(root));
}

async function load() {
  const root = document.querySelector('#view');
  const params = new URLSearchParams();
  Object.entries(q).forEach(([k, v]) => { if (v !== '' && v !== null && v !== undefined) params.set(k, v); });
  const data = await api('/api/scenics?' + params.toString());
  lastData = data;

  $('#listCount', root).textContent = `共 ${fmt.num(data.total)} 家景区 · 完整度越低的越值得优先补录`;
  $('#pageInfo', root).textContent = `第 ${data.page} / ${data.pages || 1} 页`;

  const tbody = $('#rows', root);
  if (!data.rows.length) {
    tbody.innerHTML = `<tr><td colspan="11"><div class="empty">
      <div class="empty-icon">${icon('search', 20)}</div>
      <div class="empty-title">没有符合条件的景区</div>
      <div class="empty-desc">换个筛选条件，或新建一条。</div>
      <button class="btn btn-sm" onclick="document.querySelector('#btnReset').click()">清空筛选</button>
    </div></td></tr>`;
  } else {
    tbody.innerHTML = data.rows.map((s) => `
      <tr data-id="${s.id}" class="${selected.has(s.id) ? 'selected' : ''}">
        <td><span class="checkbox ${selected.has(s.id) ? 'on' : ''}" data-check="${s.id}">${icon('check', 10)}</span></td>
        <td>
          <div class="cell-main">${esc(s.name)}</div>
          <div class="cell-sub">${esc(s.group_name || s.province)}${s.has_cover ? ' · 有封面' : ''}</div>
        </td>
        <td>${esc(s.city || '—')}</td>
        <td><span class="tag">${esc(s.cluster)}</span></td>
        <td>${esc(s.category)}</td>
        <td style="max-width:118px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis" title="${esc(s.level || '未标注')}">${levelBadge(s.level)}</td>
        <td class="right num">${s.fit_min}-${s.fit_max}</td>
        <td class="right num">${priceSpan(s.ticket_min, s.ticket_max) ? priceSpan(s.ticket_min, s.ticket_max) : '<span style="color:var(--muted-2)">待核实</span>'}</td>
        <td>${completenessBar(s.completeness)}</td>
        <td>${s.verified === '已核实' ? '<span class="badge badge-green">已核实</span>' : '<span class="badge badge-soft">待核实</span>'}</td>
        <td class="right" style="font-size:11.5px;color:var(--muted-2)">${fmt.ago(s.updated_at)}</td>
      </tr>`).join('');
  }

  $$('#rows tr[data-id]', root).forEach((tr) => {
    tr.addEventListener('click', (e) => {
      if (e.target.closest('[data-check]')) return;
      openEdit(Number(tr.dataset.id));
    });
  });
  $$('[data-check]', root).forEach((cb) => {
    cb.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = Number(cb.dataset.check);
      if (selected.has(id)) selected.delete(id); else selected.add(id);
      syncSelection();
    });
  });

  const from = (data.page - 1) * data.size + 1;
  const to = Math.min(data.page * data.size, data.total);
  $('#rangeText', root).textContent = data.total ? `第 ${from}-${to} 条，共 ${fmt.num(data.total)} 条` : '无数据';

  const pages = [];
  const total = data.pages || 1;
  const cur = data.page;
  for (let i = 1; i <= total; i += 1) {
    if (i === 1 || i === total || Math.abs(i - cur) <= 1) pages.push(i);
    else if (pages[pages.length - 1] !== '…') pages.push('…');
  }
  $('#pagerBtns', root).innerHTML = `
    <button ${cur === 1 ? 'disabled' : ''} data-page="${cur - 1}">${icon('chevronLeft', 13)}</button>
    ${pages.map((p) => (p === '…' ? '<span style="color:var(--muted-2);padding:0 2px">…</span>'
      : `<button class="${p === cur ? 'on' : ''}" data-page="${p}">${p}</button>`)).join('')}
    <button ${cur === total ? 'disabled' : ''} data-page="${cur + 1}">${icon('chevronRight', 13)}</button>`;
  $$('#pagerBtns button', root).forEach((b) => b.addEventListener('click', () => {
    q.page = Number(b.dataset.page);
    load();
    document.querySelector('.card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));

  syncSelection();
}

function syncSelection() {
  const bar = document.querySelector('#bulkBar');
  if (bar) bar.style.display = selected.size ? 'flex' : 'none';
  const c = document.querySelector('#selCount');
  if (c) c.textContent = selected.size;
  document.querySelectorAll('[data-check]').forEach((cb) => {
    cb.classList.toggle('on', selected.has(Number(cb.dataset.check)));
    const tr = cb.closest('tr');
    if (tr) tr.classList.toggle('selected', selected.has(Number(cb.dataset.check)));
  });
  const all = document.querySelector('#checkAll');
  if (all) {
    const ids = lastData.rows.map((r) => r.id);
    all.classList.toggle('on', ids.length > 0 && ids.every((id) => selected.has(id)));
  }
}

function toggleAll() {
  const ids = lastData.rows.map((r) => r.id);
  const allOn = ids.every((id) => selected.has(id));
  if (allOn) ids.forEach((id) => selected.delete(id));
  else ids.forEach((id) => selected.add(id));
  syncSelection();
}

/* ───────────── 批量操作 ───────────── */

async function bulkAction(kind) {
  const ids = [...selected];
  if (!ids.length) return;

  if (kind === 'category' || kind === 'level' || kind === 'weight') {
    const label = kind === 'category' ? '品类' : kind === 'level' ? '等级' : '排序权重';
    const options = kind === 'category' ? CATEGORIES : kind === 'level' ? LEVELS.filter(Boolean) : null;
    const val = await confirmDialog({
      title: `批量修改${label}`,
      desc: `将影响已选的 ${ids.length} 家景区，修改会写入操作日志，可追溯。`,
      okText: '确认修改',
      input: options ? { label, placeholder: options.join(' / ') } : { label: '输入权重数值（0-100）', placeholder: '80' },
    });
    if (!val) return;
    const patch = kind === 'category' ? { category: val } : kind === 'level' ? { level: val } : { sort_weight: Number(val) };
    const r = await api('/api/scenics/bulk', { body: { ids, patch } });
    toast(`已修改 ${r.changed} 家景区`);
    selected.clear();
    load();
    return;
  }

  const r = await api('/api/scenics/bulk', { body: { ids, action: kind } });
  toast(`${kind === 'online' ? '上线' : '下线'} ${r.changed} 家景区`);
  selected.clear();
  load();
}

/* ───────────── 表单 ───────────── */

/* 价格一律区间展示：平日/周末/节假日、淡季/旺季不一样，单点数字会被当成承诺 */
function priceSpan(a, b) {
  const lo = a === null || a === undefined || a === '' ? null : Number(a);
  const hi = b === null || b === undefined || b === '' ? null : Number(b);
  if (lo === null && hi === null) return '';
  if (lo === 0 && hi === 0) return '免费';
  if (lo === null) return '¥' + hi;
  if (hi === null || hi === lo) return '¥' + lo;
  return '¥' + lo + '-' + hi;
}

function field(label, name, value, opts = {}) {
  const id = 'f_' + name;
  if (opts.type === 'select') {
    return `<div class="${opts.span ? 'span-2' : ''}">
      <label class="form-label" for="${id}">${label}${opts.req ? '<span class="req">*</span>' : ''}</label>
      <select class="form-control" id="${id}" name="${name}">
        ${opts.options.map((o) => {
          const v = typeof o === 'string' ? o : o.value;
          const t = typeof o === 'string' ? o : o.label;
          return `<option value="${esc(v)}" ${String(value) === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
        }).join('')}
      </select>
      ${opts.help ? `<div class="form-help">${esc(opts.help)}</div>` : ''}
    </div>`;
  }
  if (opts.type === 'textarea') {
    return `<div class="${opts.span ? 'span-2' : ''}">
      <label class="form-label" for="${id}">${label}${opts.req ? '<span class="req">*</span>' : ''}</label>
      <textarea class="form-control" id="${id}" name="${name}" rows="${opts.rows || 3}" placeholder="${esc(opts.placeholder || '')}">${esc(value)}</textarea>
      ${opts.help ? `<div class="form-help">${esc(opts.help)}</div>` : ''}
    </div>`;
  }
  return `<div class="${opts.span ? 'span-2' : ''}">
    <label class="form-label" for="${id}">${label}${opts.req ? '<span class="req">*</span>' : ''}</label>
    <input class="form-control" id="${id}" name="${name}" type="${opts.type || 'text'}" value="${esc(value)}" placeholder="${esc(opts.placeholder || '')}" ${opts.readonly ? 'readonly' : ''}>
    ${opts.help ? `<div class="form-help">${esc(opts.help)}</div>` : ''}
  </div>`;
}

function withCurrent(list, current) {
  if (!current || list.includes(current)) return list;
  return [current].concat(list);
}

function formHtml(s) {
  const catOptions = withCurrent(CATEGORIES, s.category);
  const lvOptions = [{ value: '', label: '未标注' }].concat(
    withCurrent(LEVELS.filter(Boolean), s.level).map((x) => ({ value: x, label: x }))
  );
  return `
  <div class="form-section">
    <div class="form-section-head"><div class="form-section-title">基础信息</div></div>
    <div class="form-grid">
      ${field('景区名称', 'name', s.name || '', { req: true, span: true, placeholder: '使用官方全称，如「九寨沟风景名胜区」' })}
      ${field('品类', 'category', s.category, { type: 'select', options: catOptions, req: true })}
      ${field('景区等级', 'level', s.level, { type: 'select', options: lvOptions })}
      ${field('集团客户', 'group_name', s.group_name || '', { placeholder: '如 长隆集团，无则留空' })}
      ${field('排序权重', 'sort_weight', s.sort_weight, { type: 'number', help: '0-100，首页推荐位取每区域前 6' })}
    </div>
  </div>

  <div class="form-section">
    <div class="form-section-head">
      <div class="form-section-title">位置信息</div>
      <div class="form-section-hint">城市群由省份自动推导，不可手改</div>
    </div>
    <div class="form-grid">
      ${field('省份', 'province', s.province, { type: 'select', options: PROVINCES, req: true })}
      ${field('城市', 'city', s.city, { req: true, placeholder: '如 湖州 德清' })}
      <div><label class="form-label">城市群</label>
        <input class="form-control" value="${esc(s.cluster || '—')}" readonly>
        <div class="form-help">随省份自动变化</div>
      </div>
    </div>
  </div>

  <div class="form-section">
    <div class="form-section-head">
      <div class="form-section-title">到达与配套</div>
      <div class="form-section-hint">客户现场最常问的几项，能填就填</div>
    </div>
    <div class="form-grid">
      ${field('景区地址', 'address', s.address || '', { span: true, placeholder: '如 北京市密云区古北口镇司马台村' })}
      ${field('开放时间', 'open_time', s.open_time || '', { placeholder: '如 09:00-23:00' })}
      ${field('景区电话', 'tel', s.tel || '', { placeholder: '仅运营可见，不在小程序露出' })}
      ${field('停车', 'parking', s.parking || '', { placeholder: '有无停车场、是否需换乘' })}
      ${field('餐饮', 'dining', s.dining || '', { span: true, placeholder: '如 园区内 30 余家餐厅，团餐需预订' })}
      ${field('配套设施', 'facilities', (s.facilities || []).join('、'), { span: true, placeholder: '用顿号分隔，如：主题酒店7家、餐厅30余家、灯光秀' })}
      ${field('信息来源', 'info_source', s.info_source || '', { placeholder: '如 百度百科（2026-11 校准）/ 景区确认' })}
      ${field('核实日期', 'info_verified_at', (s.info_verified_at || '').slice(0, 10), { type: 'date' })}
      ${field('校准备注', 'info_note', s.info_note || '', { span: true, type: 'textarea', rows: 2, placeholder: '多源冲突时的说明，如门票口径不一致' })}
    </div>
  </div>

  <div class="form-section">
    <div class="form-section-head">
      <div class="form-section-title">接待能力</div>
      <div class="form-section-hint">决定客户按人数筛选时能否被筛出</div>
    </div>
    <div class="form-grid">
      ${field('是否具备会议条件', 'meeting_flag', s.meeting_flag || 'unknown', {
        type: 'select', req: true,
        options: [{ value: 'unknown', label: '待核实' }, { value: 'full', label: '具备（可承接正式会议）' }, { value: 'limited', label: '有限（小型会议）' }, { value: 'none', label: '不具备' }],
        help: '必填，不能跳过——这是客户筛选的核心字段',
      })}
      ${field('最大会议室容量', 'meeting_capacity', s.meeting_capacity ?? '', { type: 'number', placeholder: '剧院式人数' })}
      ${field('会议室数量', 'meeting_rooms', s.meeting_rooms ?? '', { type: 'number' })}
      ${field('餐位数量', 'seats', s.seats ?? '', { type: 'number', placeholder: '同时就餐人数' })}
      ${field('床位数', 'beds', s.beds ?? '', { type: 'number' })}
      ${field('建议人数下限', 'fit_min', s.fit_min, { type: 'number' })}
      ${field('建议人数上限', 'fit_max', s.fit_max, { type: 'number' })}
      ${field('户外可用场地', 'outdoor', s.outdoor || '', { span: true, placeholder: '草坪、广场、山地、水域' })}
      ${field('住宿情况', 'lodging', s.lodging || '', { span: true, type: 'textarea', rows: 2 })}
      ${field('接待能力备注', 'capacity_note', s.capacity_note || '', { span: true, type: 'textarea', rows: 3, help: '给客户看的通俗说明，不参与筛选' })}
    </div>
  </div>

  <div class="form-section">
    <div class="form-section-head"><div class="form-section-title">价格信息</div></div>
    <div class="form-grid">
      ${field('门票下限（元）', 'ticket_min', s.ticket_min ?? '', { type: 'number', help: '淡季/平日价；0=免费' })}
      ${field('门票上限（元）', 'ticket_max', s.ticket_max ?? '', { type: 'number', help: '旺季/节假日挂牌价' })}
      ${field('人均下限（元）', 'price_min', s.price_min ?? '', { type: 'number', help: '平日报价，含门票+餐+场地' })}
      ${field('人均上限（元）', 'price_max', s.price_max ?? '', { type: 'number', help: '节假日价，节假日通常上浮 30%-40%' })}
      ${field('区间口径说明', 'ticket_note', s.ticket_note || '', { span: true, help: '例如「淡季–旺季挂牌」「线上特惠–景区挂牌」，会显示在客户端的门票下方' })}
    </div>
  </div>

  <div class="form-section">
    <div class="form-section-head"><div class="form-section-title">内容与发布</div></div>
    <div class="form-grid">
      ${field('交通说明', 'transport', s.transport || '', { span: true, type: 'textarea', rows: 2 })}
      ${field('简介', 'intro', s.intro || '', { span: true, type: 'textarea', rows: 3 })}
      ${field('发布状态', 'status', s.status || 'online', {
        type: 'select', options: [{ value: 'online', label: '已上线' }, { value: 'reviewing', label: '待审核' }, { value: 'draft', label: '草稿' }, { value: 'offline', label: '已下线' }],
      })}
      ${field('数据状态', 'verified', s.verified || '待核实', {
        type: 'select', options: [{ value: '待核实', label: '待核实' }, { value: '已核实', label: '已核实' }],
      })}
    </div>
  </div>`;
}

function previewHtml(s) {
  return `<div style="background:#fff;border:1px solid var(--line);border-radius:12px;overflow:hidden">
    <div style="height:74px;background:linear-gradient(135deg,var(--green-600),var(--green-800));position:relative;display:grid;place-items:center">
      <span style="color:rgba(255,255,255,.9);font-size:11.5px;letter-spacing:.2em">客户看到的卡片</span>
      ${s.level && String(s.level).indexOf('5A') === 0 ? '<span class="badge badge-5a" style="position:absolute;right:8px;top:8px">5A</span>' : ''}
    </div>
    <div style="padding:10px 12px">
      <div style="font-size:13px;font-weight:600">${esc(s.name || '景区名称')}</div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:2px">${esc(s.city || '城市')} · ${esc(s.category || '品类')}</div>
      <div style="display:flex;gap:6px;margin-top:7px;flex-wrap:wrap">
        <span class="tag">${s.fit_min || 0}-${s.fit_max || 0} 人</span>
        <span class="tag">${priceSpan(s.ticket_min, s.ticket_max) || '门票待核实'}</span>
        <span class="tag">${s.meeting_flag === 'full' ? '有会议室' : s.meeting_flag === 'limited' ? '会议有限' : s.meeting_flag === 'none' ? '不适合会议' : '接待待核实'}</span>
      </div>
    </div>
  </div>`;
}

function collect(form) {
  const out = {};
  $$('[name]', form).forEach((el) => {
    out[el.name] = el.value === '' ? null : el.value;
  });
  ['fit_min', 'fit_max', 'sort_weight', 'ticket_price', 'price_from', 'meeting_capacity', 'meeting_rooms', 'seats', 'beds',
    'ticket_min', 'ticket_max', 'price_min', 'price_max']
    .forEach((k) => { if (out[k] !== null && out[k] !== undefined) out[k] = Number(out[k]); });
  return out;
}

async function openEdit(id) {
  const { scenic: s, logs } = await api('/api/scenics/' + id);
  const d = drawer({
    title: s.name,
    sub: `#${s.id} · ${s.cluster} · 完整度 ${s.completeness} 分 · 最近由 ${s.updated_by || '—'} 更新`,
    body: `
      <div id="editForm">${formHtml(s)}</div>
      <div id="editPreview" style="margin-top:6px">${previewHtml(s)}</div>
      <div class="form-section" style="margin-top:22px">
        <div class="form-section-head"><div class="form-section-title">变更历史</div><div class="form-section-hint">最近 ${logs.length} 条</div></div>
        ${logs.length ? `<div class="timeline">${logs.map((l) => `
          <div class="tl-item ${l.action === 'create' ? 'hot' : ''}">
            <div class="tl-time">${fmt.datetime(l.at)} · ${esc(l.operator)}</div>
            <div class="tl-main">${esc(actionText(l))}</div>
          </div>`).join('')}</div>` : '<div style="font-size:12.5px;color:var(--muted-2)">暂无变更记录</div>'}
      </div>`,
    foot: `<span style="font-size:12px;color:var(--muted-2)" id="dirtyHint">未修改</span>
      <div class="right">
        <button class="btn" data-cancel>取消</button>
        <button class="btn btn-primary" data-save>${icon('check')}保存</button>
      </div>`,
  });

  const scope = d.body;
  const clusterOf = (p) => ({ 上海: '长三角', 江苏: '长三角', 浙江: '长三角', 安徽: '长三角', 北京: '京津冀', 天津: '京津冀', 河北: '京津冀', 广东: '珠三角', 四川: '成渝', 重庆: '成渝' }[p] || '其他区域');

  const refresh = () => {
    const v = collect($('#editForm', scope));
    const ro = $('#editForm', scope).querySelector('input[readonly]');
    if (ro) ro.value = clusterOf(v.province);
    $('#editPreview', scope).innerHTML = previewHtml(v);
    const hint = $('#dirtyHint', d.el);
    if (hint) { hint.textContent = '有未保存的修改'; hint.style.color = 'var(--warn)'; }
  };
  scope.addEventListener('change', refresh);
  scope.addEventListener('input', refresh);

  d.el.querySelector('[data-cancel]').addEventListener('click', d.close);
  d.el.querySelector('[data-save]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = '保存中…';
    try {
      const patch = collect($('#editForm', scope));
      const r = await api('/api/scenics/' + id, { method: 'PATCH', body: patch });
      toast(r.changed.length ? `已保存 ${r.changed.length} 项修改` : '内容无变化');
      d.close();
      load();
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false;
      btn.innerHTML = `${icon('check')}保存`;
    }
  });
}

function actionText(l) {
  const map = { create: '新增记录', update: '编辑字段', bulk: '批量修改', import: '批量导入', feedback_fix: '反馈回写' };
  const base = map[l.action] || l.action;
  if (!l.diff) return base;
  if (l.diff.before) return `${base}：${Object.keys(l.diff.after || {}).join('、')}`;
  const keys = Object.keys(l.diff).filter((k) => !['before', 'after'].includes(k));
  if (!keys.length) return base;
  return `${base}：${keys.map((k) => `${k} → ${formatVal(l.diff[k].new)}`).join('，')}`;
}

function formatVal(v) {
  if (v === null || v === undefined) return '空';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v).slice(0, 18);
}

/* ───────────── 新增（含三级去重） ───────────── */

function openCreate() {
  const blank = { category: '自然风景区', meeting_flag: 'unknown', fit_min: 30, fit_max: 500, sort_weight: 60, status: 'online', verified: '待核实' };
  const d = drawer({
    title: '新增景区',
    sub: '保存前会自动做三级去重校验',
    body: `
      <div class="form-section">
        <div class="form-section-head">
          <div class="form-section-title">先去重，再录入</div>
          <div class="form-section-hint">同名 / 简称 / 相近写法都会被拦下</div>
        </div>
        <div class="form-grid">
          <div><label class="form-label">景区名称<span class="req">*</span></label>
            <input class="form-control" id="newName" placeholder="如 九寨沟风景名胜区"></div>
          <div><label class="form-label">省份<span class="req">*</span></label>
            <select class="form-control" id="newProvince">${PROVINCES.map((p) => `<option>${p}</option>`).join('')}</select></div>
        </div>
        <div id="dedupeBox" style="margin-top:10px"></div>
      </div>
      <div id="restForm" style="opacity:.45;pointer-events:none">${formHtml(blank)}</div>`,
    foot: `<label class="switch-row"><span class="switch" id="forceSwitch"></span>疑似重复时仍要创建</label>
      <div class="right">
        <button class="btn" data-cancel>取消</button>
        <button class="btn btn-primary" id="btnCreate" disabled>${icon('plus')}创建并进入编辑</button>
      </div>`,
  });

  // 名称与省份已在上方填写，下方表单去掉重复字段，避免两处值不一致
  [$('#restForm [name="name"]', d.body), $('#restForm [name="province"]', d.body)].forEach((el) => {
    if (!el) return;
    const wrap = el.closest('div.span-2') || el.parentElement;
    wrap.remove();
  });

  let force = false;
  let lastCheck = null;
  const box = $('#dedupeBox', d.body);
  const btn = $('#btnCreate', d.el);
  const rest = $('#restForm', d.body);

  const check = debounce(async () => {
    const name = $('#newName', d.body).value.trim();
    const province = $('#newProvince', d.body).value;
    if (name.length < 2) {
      box.innerHTML = '<div class="form-help">输入景区名称后自动查重</div>';
      btn.disabled = true;
      return;
    }
    lastCheck = await api('/api/scenics/check', { body: { name, province } });
    renderDedupe();
  }, 300);

  function renderDedupe() {
    const c = lastCheck;
    if (!c) return;
    if (c.level === 'block') {
      box.innerHTML = `<div style="padding:12px 14px;border-radius:10px;background:var(--danger-bg);border:1px solid #EFD3CE">
        <div style="font-size:12.5px;font-weight:600;color:var(--danger);display:flex;align-items:center;gap:6px">${icon('alert', 14)}已阻断：${esc(c.reason)}</div>
        <div style="margin-top:6px;font-size:12px;color:#8A3B32">${c.hits.map((h) => `#${h.id} ${esc(h.name)}（${esc(h.city)}）`).join('　')}</div>
        <div style="margin-top:6px;font-size:11.5px;color:var(--muted)">请直接编辑已有记录，不要重复创建。</div>
      </div>`;
      btn.disabled = true;
      rest.style.opacity = '.45';
      rest.style.pointerEvents = 'none';
      const sw = $('.switch-row', d.el);
      if (sw) { sw.style.opacity = '.35'; sw.style.pointerEvents = 'none'; }
      return;
    }
    if (c.level === 'warn') {
      box.innerHTML = `<div style="padding:12px 14px;border-radius:10px;background:var(--warn-bg);border:1px solid #EEDDB4">
        <div style="font-size:12.5px;font-weight:600;color:var(--warn);display:flex;align-items:center;gap:6px">${icon('alert', 14)}疑似重复，请确认</div>
        <div style="margin-top:6px;display:flex;flex-direction:column;gap:4px">
          ${c.hits.map((h) => `<div style="font-size:12px;color:#7A5716">#${h.id} ${esc(h.name)} · ${esc(h.city)} · 相似度 ${Math.round(h.score * 100)}%</div>`).join('')}
        </div>
        <div style="margin-top:6px;font-size:11.5px;color:var(--muted)">若确认是不同景区，打开右侧「仍要创建」开关。</div>
      </div>`;
      btn.disabled = !force;
      rest.style.opacity = force ? '1' : '.45';
      rest.style.pointerEvents = force ? 'auto' : 'none';
      return;
    }
    box.innerHTML = `<div style="padding:10px 14px;border-radius:10px;background:var(--ok-bg);border:1px solid #CFE7D8;font-size:12.5px;color:var(--ok);display:flex;align-items:center;gap:6px">
      ${icon('check', 14)}未发现重复，可以创建</div>`;
    btn.disabled = false;
    rest.style.opacity = '1';
    rest.style.pointerEvents = 'auto';
  }

  const CLUSTER_MAP = { 上海: '长三角', 江苏: '长三角', 浙江: '长三角', 安徽: '长三角', 北京: '京津冀', 天津: '京津冀', 河北: '京津冀', 广东: '珠三角', 四川: '成渝', 重庆: '成渝' };
  const syncCluster = () => {
    const ro = $('#restForm input[readonly]', d.body);
    if (ro) ro.value = CLUSTER_MAP[$('#newProvince', d.body).value] || '其他区域';
  };
  syncCluster();

  $('#newName', d.body).addEventListener('input', check);
  $('#newProvince', d.body).addEventListener('change', () => { syncCluster(); check(); });
  $('#forceSwitch', d.el).addEventListener('click', (e) => {
    force = !force;
    e.currentTarget.classList.toggle('on', force);
    renderDedupe();
  });
  d.el.querySelector('[data-cancel]').addEventListener('click', d.close);

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = '创建中…';
    try {
      const base = collect($('#restForm', d.body));
      const payload = Object.assign(base, {
        name: $('#newName', d.body).value.trim(),
        province: $('#newProvince', d.body).value,
        force,
      });
      if (!payload.city) payload.city = payload.province;
      const r = await api('/api/scenics', { body: payload });
      toast('已创建，请继续补全信息');
      d.close();
      await load();
      openEdit(r.scenic.id);
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false;
      btn.innerHTML = `${icon('plus')}创建并进入编辑`;
    }
  });
}
