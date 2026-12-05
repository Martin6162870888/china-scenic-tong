/* 基础设施：HTTP、格式化、UI 组件 */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok) {
    const err = new Error((data && data.error) || `请求失败 (${res.status})`);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

/* ───────────── 格式化 ───────────── */

export const fmt = {
  num(n) {
    if (n === null || n === undefined || n === '') return '—';
    return Number(n).toLocaleString('zh-CN');
  },
  pct(n, digits = 0) {
    if (n === null || n === undefined) return '—';
    return `${Number(n).toFixed(digits)}%`;
  },
  money(n) {
    if (n === null || n === undefined || n === '') return '—';
    return `¥${Number(n).toLocaleString('zh-CN')}`;
  },
  date(s) {
    if (!s) return '—';
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return String(s);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
  datetime(s) {
    if (!s) return '—';
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return String(s);
    return `${fmt.date(s)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  },
  ago(s) {
    if (!s) return '—';
    const diff = Date.now() - Date.parse(s);
    if (Number.isNaN(diff)) return '—';
    const m = Math.floor(diff / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return `${m} 分钟前`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} 小时前`;
    const d = Math.floor(h / 24);
    if (d < 30) return `${d} 天前`;
    return fmt.date(s);
  },
  duration(ms) {
    const m = Math.floor(ms / 60000);
    if (m < 60) return `${m} 分钟`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} 小时 ${m % 60} 分`;
    return `${Math.floor(h / 24)} 天 ${h % 24} 小时`;
  },
  phone(p) {
    return p || '—';
  },
};

/* ───────────── 图标 ───────────── */

const P = {
  grid: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z"/>',
  mountain: '<path d="M3 20l6-11 4 6 2-3 6 8H3z"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.45-6.89A2 2 0 0016.76 4H7.24a2 2 0 00-1.79 1.11z"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
  chat: '<path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  upload: '<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevronLeft: '<path d="M15 18l-6-6 6-6"/>',
  chevronRight: '<path d="M9 18l6-6-6-6"/>',
  logout: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1 14h6M9 8h6M17 16h6"/>',
  tag: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><circle cx="7" cy="7" r="1.2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  phone: '<path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6A19.79 19.79 0 012.12 4.18 2 2 0 014.11 2h3a2 2 0 012 1.72c.13.96.36 1.9.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0122 16.92z"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/>',
  users: '<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>',
  edit: '<path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  refresh: '<path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>',
  file: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  trend: '<path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>',
};

export function icon(name, size = 16) {
  const d = P[name] || '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
}

/* ───────────── Toast ───────────── */

let toastRoot = null;
export function toast(msg, type = 'ok', ms = 2600) {
  if (!toastRoot) {
    toastRoot = document.createElement('div');
    toastRoot.className = 'toasts';
    document.body.appendChild(toastRoot);
  }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<i></i><div>${esc(msg)}</div>`;
  toastRoot.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  }, ms);
}

/* ───────────── 抽屉 ───────────── */

export function drawer({ title, sub = '', body, foot = '', width }) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  const el = document.createElement('div');
  el.className = 'drawer';
  if (width) el.style.width = width;
  el.innerHTML = `
    <div class="drawer-head">
      <div style="flex:1">
        <h2 class="drawer-title">${esc(title)}</h2>
        ${sub ? `<div class="drawer-sub">${esc(sub)}</div>` : ''}
      </div>
      <button class="icon-btn" data-close>${icon('x', 16)}</button>
    </div>
    <div class="drawer-body"></div>
    ${foot ? `<div class="drawer-foot">${foot}</div>` : ''}
  `;
  const bodyEl = el.querySelector('.drawer-body');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body instanceof Node) bodyEl.appendChild(body);

  document.body.appendChild(overlay);
  document.body.appendChild(el);

  const close = () => {
    overlay.remove(); el.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', close);
  el.querySelector('[data-close]').addEventListener('click', close);

  return { el, body: bodyEl, close };
}

/* ───────────── 确认框 ───────────── */

export function confirmDialog({ title, desc = '', okText = '确认', cancelText = '取消', danger = false, input = null }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    const el = document.createElement('div');
    el.className = 'modal';
    el.innerHTML = `
      <div class="modal-head">
        <h3 class="modal-title">${esc(title)}</h3>
        ${desc ? `<p class="modal-desc">${esc(desc)}</p>` : ''}
      </div>
      ${input ? `<div class="modal-body"><label class="form-label">${esc(input.label || '')}</label>${input.type === 'textarea'
        ? `<textarea class="form-control" rows="2" placeholder="${esc(input.placeholder || '')}"></textarea>`
        : `<input class="form-control" placeholder="${esc(input.placeholder || '')}">`}</div>` : ''}
      <div class="modal-foot">
        <button class="btn" data-cancel>${esc(cancelText)}</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okText)}</button>
      </div>
    `;
    document.body.appendChild(overlay);
    document.body.appendChild(el);
    const done = (v) => { overlay.remove(); el.remove(); resolve(v); };
    el.querySelector('[data-cancel]').onclick = () => done(false);
    overlay.onclick = () => done(false);
    el.querySelector('[data-ok]').onclick = () => {
      if (!input) return done(true);
      const field = el.querySelector('.form-control');
      if (!field.value.trim()) { field.focus(); field.style.borderColor = 'var(--danger)'; return; }
      done(field.value.trim());
    };
    if (input) setTimeout(() => el.querySelector('.form-control').focus(), 60);
  });
}

/* ───────────── 迷你图 ───────────── */

export function sparkline(values, { width = 88, height = 30, color = 'var(--green-600)' } = {}) {
  if (!values.length) return '';
  const max = Math.max(...values, 1);
  const step = width / Math.max(values.length - 1, 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(height - (v / max) * (height - 4) - 2).toFixed(1)}`);
  const area = `0,${height} ${pts.join(' ')} ${width},${height}`;
  return `<svg class="chart-svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <polygon points="${area}" fill="${color}" opacity=".08"/>
    <polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

export function donut(percent, { size = 96, stroke = 9, color = 'var(--green-600)' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - percent / 100);
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#EDE9DF" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
      stroke-dasharray="${c}" stroke-dashoffset="${off}" stroke-linecap="round"
      transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="50%" text-anchor="middle" dominant-baseline="central"
      font-size="${size * 0.24}" font-weight="600" fill="var(--ink)">${percent}%</text>
  </svg>`;
}

export function barRows(items, { max, color = 'var(--green-600)' } = {}) {
  const m = max || Math.max(...items.map((i) => i.value), 1);
  return items.map((i) => `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:9px">
      <div style="width:88px;font-size:12px;color:var(--muted);flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(i.name)}</div>
      <div style="flex:1;height:7px;background:#EFEBE1;border-radius:6px;overflow:hidden">
        <div style="width:${Math.round((i.value / m) * 100)}%;height:100%;background:${color};border-radius:6px"></div>
      </div>
      <div class="num" style="width:34px;text-align:right;font-size:12px;color:var(--ink-2)">${i.value}</div>
    </div>`).join('');
}

/* ───────────── 状态字典 ───────────── */

export const LEAD_STATUS = {
  new: { label: '待分配', cls: 'badge-warn' },
  assigned: { label: '已分配', cls: 'badge-info' },
  contacted: { label: '已联系', cls: 'badge-soft' },
  quoted: { label: '已出方案', cls: 'badge-sand' },
  won: { label: '已成交', cls: 'badge-green' },
  lost: { label: '已流失', cls: 'badge-danger' },
  invalid: { label: '无效', cls: 'badge-soft' },
  test: { label: '测试', cls: 'badge-soft' },
};

export const FEEDBACK_STATUS = {
  new: { label: '待处理', cls: 'badge-warn' },
  processing: { label: '处理中', cls: 'badge-info' },
  handled: { label: '已处理', cls: 'badge-green' },
  closed: { label: '已关闭', cls: 'badge-soft' },
};

export const FEEDBACK_KIND = {
  info: '信息不准',
  ux: '体验问题',
  price: '价格疑问',
  feature: '想要的功能',
  service: '服务建议',
  other: '其他',
};

export function statusBadge(map, key) {
  const m = map[key] || { label: key || '—', cls: 'badge-soft' };
  return `<span class="badge ${m.cls}">${esc(m.label)}</span>`;
}

export function levelBadge(level) {
  if (!level) return '<span class="badge badge-soft">未标注</span>';
  if (String(level).indexOf('5A') === 0) return `<span class="badge badge-5a">5A</span>`;
  return `<span class="badge badge-soft">${esc(String(level).replace('级景区', ''))}</span>`;
}

export function completenessBar(score) {
  const cls = score >= 80 ? '' : score >= 40 ? 'warn' : 'bad';
  return `<div style="display:flex;align-items:center;gap:8px;min-width:104px">
    <div class="progress ${cls}" style="flex:1"><i style="width:${score}%"></i></div>
    <span class="num" style="font-size:11.5px;color:var(--muted);width:26px;text-align:right">${score}</span>
  </div>`;
}

export function debounce(fn, ms = 260) {
  let t = null;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
