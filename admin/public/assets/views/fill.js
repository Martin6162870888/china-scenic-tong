import { $, $$, api, esc, fmt, icon, toast } from '../core.js';

const FIELDS = [
  { key: 'capacity', label: '接待能力', hint: '会议条件 / 容量 / 餐位 / 床位' },
  { key: 'ticket', label: '门票价', hint: '留空=未核实，0=免费' },
  { key: 'level', label: '景区等级', hint: '5A / 4A / 未标注' },
  { key: 'transport', label: '交通说明', hint: '自驾 / 高铁 / 接驳' },
];

let queue = [];
let idx = 0;
let total = 0;
let started = 0;
let doneCount = 0;
let field = 'capacity';
let cluster = '';
let city = '';
let cityRows = [];

export default {
  async render(root) {
    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">补录工作台</h1>
        <p class="page-desc">一次只处理一条，键盘操作，存完自动跳下一条</p>
      </div>
      <div class="page-actions">
        <select class="filter-input" id="fillField">
          ${FIELDS.map((f) => `<option value="${f.key}">补录：${f.label}</option>`).join('')}
        </select>
        <select class="filter-input" id="fillCluster">
          <option value="">全部区域</option>
          ${['长三角', '京津冀', '珠三角', '成渝', '其他区域'].map((c) => `<option>${c}</option>`).join('')}
        </select>
        <select class="filter-input" id="fillCity">
          <option value="">全部城市</option>
        </select>
      </div>
    </div>

    <div class="grid grid-main" style="align-items:start">
      <section class="card" id="focusCard"></section>
      <div style="display:flex;flex-direction:column;gap:16px">
        <section class="card">
          <div class="card-head"><h2 class="card-title">本次进度</h2></div>
          <div class="card-pad">
            <div style="display:flex;align-items:flex-end;gap:8px;margin-bottom:10px">
              <span class="num" style="font-size:32px;font-weight:600;line-height:1" id="doneNum">0</span>
              <span style="font-size:12.5px;color:var(--muted);padding-bottom:4px">/ <span id="queueTotal">0</span> 家</span>
              <span style="margin-left:auto;font-size:12px;color:var(--muted-2)" id="speed"></span>
            </div>
            <div class="progress"><i id="progBar" style="width:0%"></i></div>
            <div style="font-size:11.5px;color:var(--muted-2);margin-top:8px" id="fieldHint"></div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2 class="card-title">按城市推进</h2>
            <span class="card-sub" id="cityHint"></span>
          </div>
          <div class="row-list" id="cityList" style="max-height:268px;overflow:auto"></div>
        </section>

        <section class="card">
          <div class="card-head"><h2 class="card-title">队列</h2><span class="card-sub" id="queueHint"></span></div>
          <div class="row-list" id="queueList" style="max-height:260px;overflow:auto"></div>
        </section>

        <section class="card">
          <div class="card-head"><h2 class="card-title">快捷键</h2></div>
          <div class="card-pad" style="font-size:12.5px;color:var(--ink-2);line-height:2">
            <div><kbd class="kbd">1</kbd><kbd class="kbd">2</kbd><kbd class="kbd">3</kbd><kbd class="kbd">4</kbd> 选择会议条件</div>
            <div><kbd class="kbd">Tab</kbd> 在数字框之间切换</div>
            <div><kbd class="kbd">Enter</kbd> 保存并下一条</div>
            <div><kbd class="kbd">S</kbd> 跳过这一条</div>
            <div><kbd class="kbd">0</kbd> 无法确认，标记后跳过</div>
          </div>
        </section>
      </div>
    </div>`;

    const wantField = sessionStorage.getItem('fillField');
    const wantCluster = sessionStorage.getItem('fillCluster');
    if (wantField) { field = wantField; $('#fillField', root).value = wantField; sessionStorage.removeItem('fillField'); }
    if (wantCluster) { cluster = wantCluster; $('#fillCluster', root).value = wantCluster; sessionStorage.removeItem('fillCluster'); }

    $('#fillField', root).addEventListener('change', (e) => {
      field = e.target.value;
      city = '';
      loadCities().then(reset);
    });
    $('#fillCluster', root).addEventListener('change', (e) => {
      cluster = e.target.value;
      city = '';
      loadCities().then(reset);
    });
    $('#fillCity', root).addEventListener('change', (e) => { city = e.target.value; reset(); });
    document.addEventListener('keydown', onKey);
    loadCities().then(reset);
  },
};

function onKey(e) {
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  const typing = tag === 'TEXTAREA' || (tag === 'INPUT' && document.activeElement.type !== 'number');

  if (e.key === 'Enter' && !e.shiftKey) {
    if (tag === 'SELECT') return;
    e.preventDefault();
    save(true);
    return;
  }
  if (typing) return;
  if (e.key === 's' || e.key === 'S') { e.preventDefault(); next(); }
  if (e.key === '0') { e.preventDefault(); markUnknown(); }
  if (field === 'capacity' && ['1', '2', '3', '4'].includes(e.key)) {
    e.preventDefault();
    const el = document.querySelector(`[data-flag="${['full', 'limited', 'none', 'unknown'][Number(e.key) - 1]}"]`);
    if (el) el.click();
  }
}

async function loadCities() {
  const q = new URLSearchParams({ field });
  if (cluster) q.set('cluster', cluster);
  const data = await api('/api/fill/cities?' + q.toString());
  cityRows = data.rows;
  const sel = $('#fillCity');
  if (sel) {
    sel.innerHTML = '<option value="">全部城市</option>' + cityRows
      .map((c) => `<option value="${esc(c.city)}"${c.city === city ? ' selected' : ''}>${esc(c.city)}${c.province_only ? '（仅到省）' : ''} · ${c.pending}</option>`)
      .join('');
    sel.value = city;
  }
  paintCities();
}

function paintCities() {
  const list = $('#cityList');
  if (!list) return;
  const hint = $('#cityHint');
  if (hint) {
    hint.textContent = cityRows.length
      ? `${cityRows.length} 座城市 · 共 ${fmt.num(cityRows.reduce((a, c) => a + c.pending, 0))} 家待补`
      : '';
  }
  const shown = cityRows.slice(0, 46);
  const max = Math.max(1, ...cityRows.map((c) => c.pending));
  list.innerHTML = shown.map((c) => `
    <div data-city="${esc(c.city)}" style="padding:9px 14px;cursor:pointer;display:flex;align-items:center;gap:10px;border-bottom:1px solid var(--line);${c.city === city ? 'background:var(--green-50)' : ''}">
      <div class="grow" style="min-width:0">
        <div style="font-size:12.5px;font-weight:${c.city === city ? '600' : '500'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
          ${esc(c.city)}${c.city === city ? '<span class="badge badge-soft" style="margin-left:6px">当前</span>' : ''}${c.province_only ? '<span class="badge badge-warn" style="margin-left:6px">仅到省</span>' : ''}
        </div>
        <div style="height:3px;border-radius:2px;background:var(--line);margin-top:5px;overflow:hidden">
          <i style="display:block;height:100%;width:${Math.round((c.pending / max) * 100)}%;background:var(--green-600)"></i>
        </div>
      </div>
      <span class="num" style="font-size:12px;color:var(--muted)">${c.pending}</span>
    </div>`).join('') || '<div style="padding:14px;font-size:12px;color:var(--muted-2)">没有待补城市</div>';

  $$('[data-city]', list).forEach((el) => el.addEventListener('click', () => {
    city = el.dataset.city;
    const sel = $('#fillCity');
    if (sel) sel.value = city;
    reset();
  }));
}

async function reset() {
  const q = new URLSearchParams({ field, size: '80' });
  if (cluster) q.set('cluster', cluster);
  if (city) q.set('city', city);
  const data = await api('/api/fill/queue?' + q.toString());
  queue = data.rows;
  total = data.total;
  idx = 0;
  started = Date.now();
  doneCount = 0;
  $('#queueTotal').textContent = fmt.num(total);
  const f = FIELDS.find((x) => x.key === field);
  $('#fieldHint').textContent = f ? f.hint : '';
  paint();
}

function paint() {
  const card = $('#focusCard');
  const row = queue[idx];

  $('#doneNum').textContent = doneCount;
  $('#progBar').style.width = (total ? Math.round((doneCount / total) * 100) : 0) + '%';
  const mins = Math.max((Date.now() - started) / 60000, 0.4);
  $('#speed').textContent = doneCount ? `约 ${Math.round(doneCount / mins)} 条/分钟` : '';
  paintCities();

  if (!row) {
    // 当前批次处理完，直接给下一座城市，避免回列表手动挑选
    const rest = cityRows.filter((c) => c.pending > 0 && c.city !== city).slice(0, 3);
    card.innerHTML = `<div class="empty" style="padding:56px 24px">
      <div class="empty-icon">${icon('check', 22)}</div>
      <div class="empty-title">${doneCount ? '这一批处理完了' : '没有待补录的景区'}</div>
      <div class="empty-desc">${doneCount ? `本次已补 ${doneCount} 家${city ? '（' + esc(city) + '）' : ''}。` : '当前条件下所有字段都已填写完整。'}</div>
      ${rest.length ? `<div style="margin-top:22px;text-align:left;max-width:420px;margin-left:auto;margin-right:auto">
        <div style="font-size:11.5px;color:var(--muted-2);margin-bottom:8px">接着补这些城市</div>
        ${rest.map((c) => `<button class="btn btn-sm" data-nextcity="${esc(c.city)}" style="width:100%;justify-content:space-between;margin-bottom:7px">
          <span>${esc(c.city)}</span><span style="color:var(--muted)">${c.pending} 家</span></button>`).join('')}
      </div>` : ''}
      <div style="margin-top:18px;display:flex;gap:8px;justify-content:center">
        <button class="btn btn-sm" id="btnReload">重新加载</button>
        ${city ? '<button class="btn btn-sm" id="btnAllCity">看全部城市</button>' : ''}
      </div>
    </div>`;
    $$('[data-nextcity]', card).forEach((b) => b.addEventListener('click', () => {
      city = b.dataset.nextcity;
      const sel = $('#fillCity');
      if (sel) sel.value = city;
      reset();
    }));
    const rl = $('#btnReload', card); if (rl) rl.addEventListener('click', () => reset());
    const ac = $('#btnAllCity', card);
    if (ac) ac.addEventListener('click', () => { city = ''; const sel = $('#fillCity'); if (sel) sel.value = ''; reset(); });
    paintQueue();
    return;
  }

  const big = (k, v) => `<div><div style="font-size:11.5px;color:var(--muted-2)">${k}</div>
    <div style="font-size:13px;color:var(--ink-2)">${v}</div></div>`;

  card.innerHTML = `
    <div class="card-head">
      <h2 class="card-title" style="font-size:17px">${esc(row.name)}</h2>
      ${row.level && row.level.indexOf('5A') === 0 ? '<span class="badge badge-5a">5A</span>' : ''}
      <div class="right"><span class="card-sub">第 ${idx + 1} / ${queue.length} 条</span></div>
    </div>
    <div class="card-pad">
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:18px">
        ${big('城市', esc(row.city || '—'))}
        ${big('区域', esc(row.cluster))}
        ${big('品类', esc(row.category))}
        ${big('权重', row.sort_weight)}
      </div>

      ${field === 'capacity' ? capacityForm(row) : field === 'ticket' ? ticketForm(row) : field === 'level' ? levelForm(row) : transportForm(row)}

      <div style="display:flex;align-items:center;gap:9px;margin-top:20px;padding-top:16px;border-top:1px solid var(--line)">
        <button class="btn btn-primary" id="btnSave">${icon('check')}保存并下一条 <span style="opacity:.6;font-size:11.5px;margin-left:4px">Enter</span></button>
        <button class="btn" id="btnSkip">跳过 <span style="opacity:.5;font-size:11.5px">S</span></button>
        <button class="btn btn-ghost" id="btnUnknown">无法确认 <span style="opacity:.5;font-size:11.5px">0</span></button>
        <span style="margin-left:auto;font-size:11.5px;color:var(--muted-2)">来源：${esc(row.lodging ? '已有住宿信息' : '待人工核对')}</span>
      </div>
    </div>`;

  // 按钮文案是「保存并下一条」，行为必须一致；只有 Enter 与它同路径
  $('#btnSave', card).addEventListener('click', () => save(true));
  $('#btnSkip', card).addEventListener('click', () => next());
  $('#btnUnknown', card).addEventListener('click', () => markUnknown());
  $$('[data-flag]', card).forEach((b) => b.addEventListener('click', () => {
    $$('[data-flag]', card).forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
  }));
  const first = card.querySelector('input[type=number]');
  if (first) setTimeout(() => first.focus(), 50);
  paintQueue();
}

function capacityForm(row) {
  const flags = [
    ['full', '具备', '可承接正式会议'],
    ['limited', '有限', '仅小型会议'],
    ['none', '不具备', '以观光为主'],
    ['unknown', '待核实', '暂时无法判断'],
  ];
  const cur = row.meeting_flag && row.meeting_flag !== 'unknown' ? row.meeting_flag : '';
  return `
    <div style="margin-bottom:16px">
      <div style="font-size:12.5px;color:var(--muted);margin-bottom:8px">是否具备会议条件 <span style="color:var(--danger)">*</span></div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:9px" id="flagGroup">
        ${flags.map(([v, t, d], i) => `
          <button data-flag="${v}" class="flag-btn ${cur === v ? 'on' : ''}" style="text-align:left;padding:11px 13px;border-radius:11px;border:1px solid var(--line-2);background:#fff;cursor:pointer;transition:all .14s">
            <div style="display:flex;align-items:center;gap:6px">
              <span style="font-size:10.5px;color:var(--muted-2);border:1px solid var(--line);border-radius:4px;padding:0 4px">${i + 1}</span>
              <span style="font-size:13.5px;font-weight:600">${t}</span>
            </div>
            <div style="font-size:11px;color:var(--muted-2);margin-top:3px">${d}</div>
          </button>`).join('')}
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px">
      ${num('最大会议室容量', 'meeting_capacity', row.meeting_capacity, '剧院式人数')}
      ${num('会议室数量', 'meeting_rooms', row.meeting_rooms, '间')}
      ${num('餐位', 'seats', row.seats, '同时就餐')}
      ${num('床位', 'beds', row.beds, '可住宿')}
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px">
      ${num('建议人数下限', 'fit_min', row.fit_min, '')}
      ${num('建议人数上限', 'fit_max', row.fit_max, '')}
    </div>
    <div style="margin-top:12px">
      <label class="form-label">一句话说明（客户能看到）</label>
      <textarea class="form-control" id="f_capacity_note" rows="2" placeholder="如：度假酒店会议室齐全，可承接 500 人会议">${esc(row.capacity_note || '')}</textarea>
    </div>
    <div style="margin-top:12px">
      <label class="form-label">住宿情况</label>
      <input class="form-control" id="f_lodging" value="${esc(row.lodging || '')}" placeholder="如：景区自营酒店 2 家，床位 800">
    </div>`;
}

function ticketForm(row) {
  return `<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
      ${num('门票下限（元）', 'ticket_min', row.ticket_min, '淡季/平日，0=免费', true)}
      ${num('门票上限（元）', 'ticket_max', row.ticket_max, '旺季/节假日挂牌')}
      ${num('人均下限（元）', 'price_min', row.price_min, '平日报价')}
      ${num('人均上限（元）', 'price_max', row.price_max, '节假日价')}
    </div>
    <div style="margin-top:12px;font-size:12px;color:var(--muted-2);line-height:1.8">
      价格一律录区间：下限填平日/淡季，上限填周末节假日/旺季。只填一个数时两端相同，前台会显示单值。<br>
      留空表示「未核实」，前台显示「按需求核算」；两端都填 0 表示确实免费。
    </div>
    <div style="margin-top:12px">
      <label class="form-label">价格备注</label>
      <input class="form-control" id="f_capacity_note" value="${esc(row.capacity_note || '')}" placeholder="如：2026-11 核实，旺季另计">
    </div>`;
}

function levelForm(row) {
  const levels = ['5A 级景区', '4A 级景区', '3A 级景区', '国家级旅游度假区', '省级旅游度假区', '国家级风景名胜区', ''];
  return `<div>
    <div style="font-size:12.5px;color:var(--muted);margin-bottom:8px">景区等级</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:9px">
      ${levels.map((l) => `<button data-flag="${esc(l)}" class="flag-btn ${row.level === l ? 'on' : ''}" style="padding:12px;border-radius:11px;border:1px solid var(--line-2);background:#fff;cursor:pointer;font-size:13px">${esc(l || '无等级')}</button>`).join('')}
    </div>
    <input type="hidden" id="f_level" value="${esc(row.level || '')}">
  </div>`;
}

function transportForm(row) {
  return `<div>
    <label class="form-label">交通说明</label>
    <textarea class="form-control" id="f_transport" rows="4" placeholder="如：杭州自驾 1.5 小时；德清高铁站转 Y1 专线约 40 分钟">${esc(row.transport || '')}</textarea>
    <div style="margin-top:10px">
      <label class="form-label">简介</label>
      <textarea class="form-control" id="f_intro" rows="3" placeholder="详情页正文，2-3 句即可"></textarea>
    </div>
  </div>`;
}

function num(label, name, value, ph, raw) {
  const v = value === null || value === undefined || (value === 0 && !raw) ? '' : value;
  return `<div>
    <label class="form-label">${label}</label>
    <input class="form-control" type="number" id="f_${name}" name="${name}" value="${esc(v)}" placeholder="${esc(ph || '')}">
  </div>`;
}

async function save(advance) {
  const row = queue[idx];
  if (!row) return;
  const body = {};
  const read = (id, key) => {
    const el = $('#f_' + id);
    if (!el) return;
    const val = el.value;
    if (val === '') return;
    body[key || id] = el.type === 'number' ? Number(val) : val;
  };

  if (field === 'capacity') {
    const picked = document.querySelector('#flagGroup .flag-btn.on');
    if (!picked) { toast('先选一个会议条件（或按 0 标记无法确认）', 'warn'); return; }
    const flag = picked.dataset.flag;
    body.meeting_flag = flag;
    if (flag === 'unknown') { markUnknown(); return; }
    ['meeting_capacity', 'meeting_rooms', 'seats', 'beds', 'fit_min', 'fit_max', 'capacity_note', 'lodging'].forEach((k) => read(k));
    if (flag === 'full' && !body.meeting_capacity) {
      toast('具备会议条件时，最大会议室容量必须填', 'warn');
      $('#f_meeting_capacity').focus();
      return;
    }
  } else if (field === 'ticket') {
    ['ticket_min', 'ticket_max', 'price_min', 'price_max', 'capacity_note'].forEach((k) => read(k));
    // 区间缺失时用旧单价兜底，避免历史数据在表单里变空
    if (body.ticket_min == null && row.ticket_price != null) {
      body.ticket_min = row.ticket_price;
      body.ticket_max = row.ticket_price;
    }
  } else if (field === 'level') {
    const picked = document.querySelector('.flag-btn.on');
    body.level = picked ? picked.dataset.flag : '';
  } else if (field === 'transport') {
    body.transport = $('#f_transport').value;
    body.intro = $('#f_intro').value;
  }
  if (field === 'capacity') body.verified = '已核实';

  try {
    await api('/api/scenics/' + row.id, { method: 'PATCH', body });
    doneCount += 1;
    const c = cityRows.find((x) => x.city === ((row.city || '').trim() || '未标注城市'));
    if (c && c.pending > 0) c.pending -= 1;
    if (advance) next();
    else paint();
  } catch (e) {
    toast(e.message, 'err');
  }
}

async function markUnknown() {
  const row = queue[idx];
  if (!row) return;
  if (field === 'capacity') {
    await api('/api/scenics/' + row.id, { method: 'PATCH', body: { meeting_flag: 'unknown' } });
  }
  next();
}

function next() {
  idx += 1;
  paint();
}

function paintQueue() {
  const list = $('#queueList');
  if (!list) return;
  $('#queueHint').textContent = idx >= queue.length
    ? `本批已处理完 ${queue.length} 条`
    : `第 ${idx + 1} 条 · 本次载入 ${queue.length}`;
  list.innerHTML = queue.slice(Math.min(idx + 1, queue.length), idx + 9).map((r, i) => `
    <div class="row-item" data-jump="${idx + 1 + i}">
      <span class="num" style="font-size:11.5px;color:var(--muted-2);width:18px">${idx + 2 + i}</span>
      <div class="grow">
        <div class="t">${esc(r.name)}</div>
        <div class="m">${esc(r.city)} · ${esc(r.category)} · 权重 ${r.sort_weight}</div>
      </div>
    </div>`).join('') || '<div style="padding:14px;font-size:12px;color:var(--muted-2)">没有更多了</div>';

  $$('[data-jump]', list).forEach((el) => el.addEventListener('click', () => { idx = Number(el.dataset.jump); paint(); }));
}
