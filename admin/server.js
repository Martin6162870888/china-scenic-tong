'use strict';

/**
 * China景区游玩通 · 运营管理后台
 * 零依赖 Node HTTP 服务：静态资源 + REST API + 会话鉴权 + JSON 存储
 *
 * 存储层集中在 store.js 语义内（load/save 两个函数），后续换 PostgreSQL
 * 只需替换这两个函数，路由与业务逻辑不动。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const url = require('url');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const SEED_FILE = path.join(DATA_DIR, 'seed.json');
const PORT = Number(process.env.PORT || 3000);
// 监听地址：部署到公网机器时必须设 HOST=127.0.0.1，只让本机/隧道访问。
// 本机开发不设也能用（默认 0.0.0.0）。
const HOST = process.env.HOST || '0.0.0.0';

/* ─────────────────────────── 存储层 ─────────────────────────── */

let DB = null;

function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(STORE_FILE)) {
    DB = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
  } else {
    DB = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
    DB.sessions = {};
    save();
  }
  if (!DB.sessions) DB.sessions = {};
  if (!DB.counters) DB.counters = {};
  seedUsers();
  migrateRoles();
  repairIds();
}

let saveTimer = null;
function save(immediate) {
  const write = () => {
    const tmp = STORE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(DB), 'utf8');
    fs.renameSync(tmp, STORE_FILE);
    saveTimer = null;
  };
  if (immediate) return write();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(write, 250);
}

// 主键自愈：种子数据没有 counters，新增记录会与既有 ID 撞车。
// 启动时把重复 ID 重新分配，并把计数器抬到当前最大值，保证后续 nextId 不冲突。
function repairIds() {
  const fix = (list, key) => {
    if (!Array.isArray(list) || !list.length) return;
    // 云端同步来的记录用 CLOUD_ID_BASE 偏移占位，不参与本地自增空间，
    // 否则计数器会被抬到 10 万级，后续本地新增必然与云端 id 撞车。
    const local = list.filter((x) => !x.cloud_id);
    if (!local.length) return;
    let max = 0;
    local.forEach((x) => { if (Number(x.id) > max) max = Number(x.id); });
    const seen = new Set();
    let repaired = 0;
    local.forEach((x) => {
      if (seen.has(Number(x.id))) { max += 1; x.id = max; repaired += 1; }
      seen.add(Number(x.id));
    });
    DB.counters[key] = Math.max(Number(DB.counters[key] || 0), max);
    if (repaired) console.log(`[repair] ${key}: 修复 ${repaired} 条重复主键`);
  };
  fix(DB.scenics, 'scenic');
  fix(DB.leads, 'lead');
  fix(DB.feedbacks, 'feedback');
  fix(DB.audit, 'audit');
  fix(DB.followups, 'followup');
  fix(DB.tasks, 'task');
  fix(DB.users, 'user');
}

function nextId(key) {
  DB.counters[key] = (DB.counters[key] || 0) + 1;
  return DB.counters[key];
}

/* ─────────────────────────── 账号与会话 ─────────────────────────── */

// 初始密码：优先读环境变量 DEFAULT_ADMIN_PASSWORD，未设置时回落到本地开发用默认值。
// 生产部署请务必设置该变量，并开启首登强制改密。
const DEFAULT_PASSWORD = process.env.DEFAULT_ADMIN_PASSWORD || 'admin888';

function hashPassword(pw, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(pw, s, 32).toString('hex');
  return s + ':' + h;
}

function verifyPassword(pw, stored) {
  if (!stored || stored.indexOf(':') < 0) return false;
  const [salt, h] = stored.split(':');
  const calc = crypto.scryptSync(pw, salt, 32).toString('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(calc, 'hex'));
  } catch (e) { return false; }
}

function seedUsers() {
  if (!Array.isArray(DB.users) || !DB.users.length) {
    DB.users = [
      { id: 1, username: 'admin', name: '李波', role: '管理员', active: true },
    ];
  }
  DB.users.forEach((u) => {
    if (!u.pwd) u.pwd = hashPassword(DEFAULT_PASSWORD);
    if (u.active === undefined) u.active = true;
    if (u.must_change_pwd === undefined) u.must_change_pwd = false;
  });
}

// 旧角色名迁移到三档；历史上启用的演示账号保持原状（由管理员决定去留）
function migrateRoles() {
  if (!Array.isArray(DB.users)) return;
  let changed = 0;
  DB.users.forEach((u) => {
    const next = normRole(u.role);
    if (u.role !== next) { u.role = next; changed += 1; }
  });
  if (changed) console.log(`[migrate] ${changed} 个账号角色已收敛到三档`);
}

// 角色收敛为三个：一个管人，一个管数据，一个管单子。
// 旧角色名保留在 ALIAS 里做迁移兼容，避免历史数据登录失败。
const ROLES = ['管理员', '运营', '顾问'];
const ROLE_ALIAS = {
  超级管理员: '管理员',
  数据主管: '运营',
  数据运营: '运营',
  销售主管: '顾问',
  会务顾问: '顾问',
};

const PERMS = {
  管理员: ['scenic.write', 'scenic.delete', 'import', 'dict', 'audit', 'lead.assign', 'lead.write', 'reveal', 'user.manage', 'feedback.handle', 'wellness.review'],
  运营: ['scenic.write', 'import', 'dict', 'audit', 'lead.assign', 'lead.write', 'reveal', 'feedback.handle', 'wellness.review'],
  // 顾问只能写自己跟的需求；看全号靠「本人是负责人」这条路，不给全局 reveal 权限
  顾问: ['lead.write'],
};

function normRole(r) {
  if (ROLE_ALIAS[r]) return ROLE_ALIAS[r];
  return ROLES.includes(r) ? r : '顾问';
}

function can(user, perm) {
  return !!user && (PERMS[normRole(user.role)] || []).includes(perm);
}

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  raw.split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function currentUser(req) {
  const sid = parseCookies(req).sid;
  if (!sid) return null;
  const s = DB.sessions[sid];
  if (!s || s.exp < Date.now()) return null;
  const u = DB.users.find((x) => x.id === s.uid && x.active);
  if (!u) return null;
  return { id: u.id, username: u.username, name: u.name, role: u.role };
}

/* ─────────────────────────── 业务规则 ─────────────────────────── */

const SUFFIX = /(景区|旅游区|风景名胜区|风景区|旅游景区|旅游度假区|度假区|文化旅游区|生态旅游区|国家公园|公园|旅游|古城|古镇|·|—|-|・|\s)/g;

function normName(s) {
  return String(s || '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(SUFFIX, '')
    .replace(/[，,。.、'"“”‘’《》]/g, '')
    .trim()
    .toLowerCase();
}

function clusterOf(province) {
  const m = {
    上海: '长三角', 江苏: '长三角', 浙江: '长三角', 安徽: '长三角',
    北京: '京津冀', 天津: '京津冀', 河北: '京津冀',
    广东: '珠三角',
    四川: '成渝', 重庆: '成渝',
  };
  return m[province] || '其他区域';
}

function completeness(s) {
  let score = 0;
  if (s.name && s.city && s.category) score += 40;
  if (s.level) score += 10;
  if (s.fit_min && s.fit_max) score += 15;
  if (s.ticket_price !== null && s.ticket_price !== undefined) score += 15;
  if (s.meeting_flag && s.meeting_flag !== 'unknown') score += 10;
  if (s.has_cover) score += 10;
  return score;
}

// 三级去重：精确 / 归一化 / 相似度
function dedupeCheck(name, province, excludeId) {
  const nm = normName(name);
  const pool = DB.scenics.filter((s) => !excludeId || s.id !== excludeId);
  const sameProv = pool.filter((s) => s.province === province);

  const exact = sameProv.filter((s) => s.name === name);
  if (exact.length) return { level: 'block', reason: '同名景区已存在', hits: exact.slice(0, 5) };

  const normalized = sameProv.filter((s) => normName(s.name) === nm || (nm.length >= 3 && normName(s.name).length >= 3 && (normName(s.name).includes(nm) || nm.includes(normName(s.name)))));
  if (normalized.length) return { level: 'block', reason: '归一化后与已有景区同名（简称与全称差异）', hits: normalized.slice(0, 5) };

  const similar = sameProv
    .map((s) => ({ s, r: similarity(nm, normName(s.name)) }))
    .filter((x) => x.r >= 0.55)
    .sort((a, b) => b.r - a.r)
    .slice(0, 5)
    .map((x) => Object.assign({}, x.s, { score: x.r }));
  if (similar.length) return { level: 'warn', reason: '疑似重复，请确认是否同一景区', hits: similar };

  return { level: 'ok', hits: [] };
}

function bigrams(s) {
  const out = new Set();
  for (let i = 0; i < s.length - 1; i += 1) out.add(s.slice(i, i + 2));
  return out;
}

function similarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a); const B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((x) => { if (B.has(x)) inter += 1; });
  return (2 * inter) / (A.size + B.size);
}

function logAudit(user, action, type, id, name, diff) {
  const rec = {
    id: nextId('audit'),
    at: new Date().toISOString(),
    operator: user ? user.name : '系统',
    operator_id: user ? user.id : null,
    action,
    target_type: type,
    target_id: id,
    target_name: name,
    diff: diff || null,
  };
  DB.audit.unshift(rec);
  if (DB.audit.length > 800) DB.audit.length = 800;
  return rec;
}

function FEEDBACK_LABEL(kind) {
  return ({ info: '信息不准', ux: '体验问题', price: '价格疑问', feature: '想要的功能', service: '服务建议', other: '其他' })[kind] || kind;
}

function maskPhone(p) {
  const s = String(p || '');
  if (s.length < 7) return s;
  return s.slice(0, 3) + '****' + s.slice(-4);
}

/* ─────────────────────────── HTTP 工具 ─────────────────────────── */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function json(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 12 * 1024 * 1024) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (e) { reject(new Error('请求体不是合法 JSON')); }
    });
    req.on('error', reject);
  });
}

/* ─────────────────────────── 统计 ─────────────────────────── */

function overview() {
  const total = DB.scenics.length;
  const verified = DB.scenics.filter((s) => s.verified === '已核实').length;
  const lv5 = DB.scenics.filter((s) => s.level && s.level.indexOf('5A') === 0).length;
  const full = DB.scenics.filter((s) => s.completeness >= 80).length;
  const avg = total ? Math.round(DB.scenics.reduce((a, s) => a + s.completeness, 0) / total) : 0;

  const clusters = {};
  DB.scenics.forEach((s) => { clusters[s.cluster] = (clusters[s.cluster] || 0) + 1; });

  const leads = DB.leads;
  const byStatus = {};
  leads.forEach((l) => { byStatus[l.status] = (byStatus[l.status] || 0) + 1; });

  const pending = leads.filter((l) => ['new', 'assigned', 'contacted', 'quoted'].includes(l.status)).length;
  const overdue = leads.filter((l) => {
    if (!['new', 'assigned'].includes(l.status)) return false;
    return Date.now() - Date.parse(l.created_at) > 2 * 3600 * 1000;
  }).length;

  const today = new Date().toISOString().slice(0, 10);
  const todayLeads = leads.filter((l) => String(l.created_at).slice(0, 10) === today).length;

  return {
    scenics: { total, verified, lv5, full, avg, clusters },
    leads: { total: leads.length, pending, overdue, today: todayLeads, byStatus },
    feedback: { total: DB.feedbacks.length, open: DB.feedbacks.filter((f) => f.status === 'new').length },
    tasks: { open: (DB.tasks || []).filter((t) => t.status !== 'done').length },
    recent: DB.audit.slice(0, 8),
    trend: buildTrend(),
  };
}

function buildTrend() {
  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    days.push({ date: d, leads: DB.leads.filter((l) => String(l.created_at).slice(0, 10) === d).length });
  }
  return days;
}

const HEALTH_FIELDS = [
  { key: 'level', label: '景区等级', weight: 10 },
  { key: 'category', label: '品类', weight: 10 },
  { key: 'city', label: '城市', weight: 10 },
  { key: 'fit', label: '人数区间', weight: 15 },
  { key: 'ticket', label: '门票价', weight: 15 },
  { key: 'capacity', label: '接待能力', weight: 10 },
  { key: 'cover', label: '封面图', weight: 10 },
  { key: 'intro', label: '简介', weight: 5 },
  { key: 'transport', label: '交通', weight: 5 },
];

function fieldFilled(s, key) {
  if (key === 'fit') return !!(s.fit_min && s.fit_max);
  if (key === 'ticket') return s.ticket_price !== null && s.ticket_price !== undefined;
  if (key === 'capacity') return !!(s.meeting_flag && s.meeting_flag !== 'unknown');
  if (key === 'cover') return !!s.has_cover;
  if (key === 'intro') return !!s.intro;
  if (key === 'transport') return !!s.transport;
  return !!s[key];
}

function health() {
  const total = DB.scenics.length;
  const fields = HEALTH_FIELDS.map((f) => ({
    key: f.key,
    label: f.label,
    filled: DB.scenics.filter((s) => fieldFilled(s, f.key)).length,
    total,
    weight: f.weight,
  }));

  const clusters = [...new Set(DB.scenics.map((s) => s.cluster))];
  const matrix = clusters.map((c) => {
    const list = DB.scenics.filter((s) => s.cluster === c);
    const row = { cluster: c, total: list.length, cells: {} };
    HEALTH_FIELDS.forEach((f) => {
      row.cells[f.key] = list.length ? Math.round((list.filter((s) => fieldFilled(s, f.key)).length / list.length) * 100) : 0;
    });
    return row;
  });

  const cats = {};
  DB.scenics.forEach((s) => { cats[s.category] = (cats[s.category] || 0) + 1; });
  const categoryList = Object.keys(cats).map((k) => ({ name: k, count: cats[k] })).sort((a, b) => b.count - a.count);

  return { total, fields, matrix, categories: categoryList, verified: DB.scenics.filter((s) => s.verified === '已核实').length };
}

function analytics() {
  const leads = DB.leads;
  const by = (fn) => {
    const m = {};
    leads.forEach((l) => { const k = fn(l) || '未填'; m[k] = (m[k] || 0) + 1; });
    return Object.keys(m).map((k) => ({ name: k, value: m[k] })).sort((a, b) => b.value - a.value);
  };

  const contacted = leads.filter((l) => ['contacted', 'quoted', 'won', 'lost'].includes(l.status)).length;
  const quoted = leads.filter((l) => ['quoted', 'won', 'lost'].includes(l.status)).length;
  const won = leads.filter((l) => l.status === 'won').length;

  const buckets = [[0, 10], [10, 30], [30, 50], [50, 100], [100, 200], [200, 500], [500, 99999]];
  const gap = buckets.map(([lo, hi]) => {
    const need = leads.filter((l) => l.people_count >= lo && l.people_count < hi).length;
    const supply = DB.scenics.filter((s) => s.fit_min <= hi && s.fit_max >= lo).length;
    const meetingSupply = DB.scenics.filter((s) => s.fit_min <= hi && s.fit_max >= lo && s.meeting_flag && s.meeting_flag !== 'unknown' && s.meeting_flag !== 'none').length;
    return { label: lo === 500 ? '500 人以上' : `${lo}-${hi} 人`, need, supply, meetingSupply };
  });

  const responseTimes = leads
    .filter((l) => l.first_response_at)
    .map((l) => (Date.parse(l.first_response_at) - Date.parse(l.created_at)) / 60000);
  const avgResponse = responseTimes.length ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length) : null;

  return {
    funnel: [
      { name: '提交需求', value: leads.length },
      { name: '已联系', value: contacted },
      { name: '已出方案', value: quoted },
      { name: '成交', value: won },
    ],
    byType: by((l) => l.activity_type),
    byBudget: by((l) => l.budget),
    byCluster: by((l) => clusterOf(l.city_from)),
    byMonth: by((l) => String(l.travel_month || '').slice(0, 7)),
    gap,
    avgResponse,
  };
}

/* ─────────────────────────── 路由 ─────────────────────────── */

const routes = [];
// 无需登录即可访问的接口（小程序侧调用）
const OPEN_PATHS = new Set(['/api/auth/login', '/api/content/check', '/api/content/status']);

function route(method, pattern, handler, perm) {
  routes.push({ method, pattern, handler, perm });
}

function match(pattern, pathname) {
  const ps = pattern.split('/');
  const xs = pathname.split('/');
  if (ps.length !== xs.length) return null;
  const params = {};
  for (let i = 0; i < ps.length; i += 1) {
    if (ps[i].startsWith(':')) params[ps[i].slice(1)] = decodeURIComponent(xs[i]);
    else if (ps[i] !== xs[i]) return null;
  }
  return params;
}

/* ---------- 会话 ---------- */

route('POST', '/api/auth/login', async (ctx) => {
  const { username, password } = ctx.body;
  const u = DB.users.find((x) => x.username === String(username || '').trim());
  if (!u || !u.active) return json(ctx.res, 401, { error: '账号不存在或已停用' });
  if (!verifyPassword(String(password || ''), u.pwd)) return json(ctx.res, 401, { error: '密码不正确' });
  const sid = crypto.randomBytes(24).toString('hex');
  DB.sessions[sid] = { uid: u.id, exp: Date.now() + 8 * 3600 * 1000 };
  u.last_login_at = new Date().toISOString();
  save();
  ctx.res.setHeader('Set-Cookie', `sid=${sid}; HttpOnly; Path=/; Max-Age=${8 * 3600}; SameSite=Lax`);
  json(ctx.res, 200, {
    user: { id: u.id, username: u.username, name: u.name, role: normRole(u.role) },
    must_change_pwd: !!u.must_change_pwd,
  });
});

route('POST', '/api/auth/logout', async (ctx) => {
  const sid = parseCookies(ctx.req).sid;
  if (sid) delete DB.sessions[sid];
  save();
  ctx.res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
  json(ctx.res, 200, { ok: true });
});

route('GET', '/api/me', async (ctx) => {
  const u = DB.users.find((x) => x.id === ctx.user.id) || ctx.user;
  json(ctx.res, 200, {
    user: { id: u.id, username: u.username, name: u.name, role: normRole(u.role) },
    must_change_pwd: !!u.must_change_pwd,
    perms: PERMS[normRole(u.role)] || [],
  });
});

/* ---------- 概览 ---------- */

route('GET', '/api/overview', async (ctx) => json(ctx.res, 200, overview()));

/* ---------- 景区 ---------- */

route('GET', '/api/scenics', async (ctx) => {
  const q = ctx.query;
  let list = DB.scenics.slice();

  if (q.keyword) {
    const k = q.keyword.toLowerCase();
    list = list.filter((s) => (s.name + ' ' + s.city + ' ' + s.province + ' ' + (s.group_name || '')).toLowerCase().includes(k));
  }
  if (q.cluster) list = list.filter((s) => s.cluster === q.cluster);
  if (q.province) list = list.filter((s) => s.province === q.province);
  if (q.category) list = list.filter((s) => s.category === q.category);
  if (q.level) list = list.filter((s) => (q.level === 'none' ? !s.level : s.level === q.level));
  if (q.status) list = list.filter((s) => s.status === q.status);
  if (q.verified) list = list.filter((s) => s.verified === q.verified);
  if (q.minFit) list = list.filter((s) => (s.fit_max || 0) >= Number(q.minFit));
  if (q.completeness) {
    const r = q.completeness;
    list = list.filter((s) => (r === 'full' ? s.completeness >= 80 : r === 'partial' ? s.completeness >= 40 && s.completeness < 80 : s.completeness < 40));
  }
  if (q.missing) list = list.filter((s) => !fieldFilled(s, q.missing));

  const sort = q.sort || 'weight';
  const dir = q.dir === 'asc' ? 1 : -1;
  const sorters = {
    weight: (a, b) => (a.sort_weight - b.sort_weight) * dir || a.id - b.id,
    completeness: (a, b) => (a.completeness - b.completeness) * dir || a.id - b.id,
    name: (a, b) => a.name.localeCompare(b.name, 'zh') * dir,
    updated: (a, b) => String(a.updated_at).localeCompare(String(b.updated_at)) * dir,
  };
  list.sort(sorters[sort] || sorters.weight);

  const page = Math.max(1, Number(q.page || 1));
  const size = Math.min(100, Math.max(10, Number(q.size || 20)));
  const total = list.length;
  const rows = list.slice((page - 1) * size, page * size).map(shrink);

  json(ctx.res, 200, { rows, total, page, size, pages: Math.ceil(total / size) });
});

function shrink(s) {
  return {
    id: s.id, name: s.name, cluster: s.cluster, province: s.province, city: s.city,
    category: s.category, level: s.level, group_name: s.group_name,
    fit_min: s.fit_min, fit_max: s.fit_max, price_from: s.price_from,
    ticket_price: s.ticket_price, ticket_min: s.ticket_min, ticket_max: s.ticket_max, ticket_note: s.ticket_note,
    price_min: s.price_min, price_max: s.price_max,
    meeting_flag: s.meeting_flag, meeting_capacity: s.meeting_capacity,
    completeness: s.completeness, status: s.status, verified: s.verified,
    sort_weight: s.sort_weight, has_cover: s.has_cover, updated_at: s.updated_at, updated_by: s.updated_by,
  };
}

route('GET', '/api/scenics/:id', async (ctx) => {
  const s = DB.scenics.find((x) => x.id === Number(ctx.params.id));
  if (!s) return json(ctx.res, 404, { error: '景区不存在' });
  const logs = DB.audit.filter((a) => a.target_type === 'scenic' && a.target_id === s.id).slice(0, 20);
  json(ctx.res, 200, { scenic: s, logs });
});

route('POST', '/api/scenics/check', async (ctx) => {
  const { name, province, excludeId } = ctx.body;
  json(ctx.res, 200, dedupeCheck(name, province, excludeId ? Number(excludeId) : null));
});

route('POST', '/api/scenics', async (ctx) => {
  if (!can(ctx.user, 'scenic.write')) return json(ctx.res, 403, { error: '当前角色无景区写入权限' });
  const b = ctx.body || {};
  if (!b.name || !b.province) return json(ctx.res, 400, { error: '景区名称与省份必填' });

  const check = dedupeCheck(b.name, b.province, null);
  if (check.level === 'block') return json(ctx.res, 409, { error: check.reason, dedupe: check });
  if (check.level === 'warn' && !b.force) return json(ctx.res, 409, { error: '疑似重复，需要确认后提交', dedupe: check });

  const row = normalizeScenic(b, ctx.user);
  row.id = nextId('scenic');
  row.created_at = row.updated_at;
  DB.scenics.unshift(row);
  logAudit(ctx.user, 'create', 'scenic', row.id, row.name, { created: { old: null, new: row.name } });
  save(true);
  json(ctx.res, 201, { scenic: row });
});

function normalizeScenic(b, user) {
  const pick = (k, d) => (b[k] === undefined || b[k] === '' ? d : b[k]);
  const s = {
    name: String(b.name || '').trim(),
    province: pick('province', ''),
    city: pick('city', b.province || ''),
    cluster: clusterOf(pick('province', '')),
    category: pick('category', '自然风景区'),
    level: pick('level', ''),
    group_name: pick('group_name', ''),
    fit_min: Number(pick('fit_min', 30)),
    fit_max: Number(pick('fit_max', 500)),
    price_from: b.price_from === '' || b.price_from === undefined ? null : Number(b.price_from),
    ticket_price: b.ticket_price === '' || b.ticket_price === undefined ? null : Number(b.ticket_price),
    ticket_min: b.ticket_min === '' || b.ticket_min === undefined ? null : Number(b.ticket_min),
    ticket_max: b.ticket_max === '' || b.ticket_max === undefined ? null : Number(b.ticket_max),
    ticket_note: pick('ticket_note', ''),
    price_min: b.price_min === '' || b.price_min === undefined ? null : Number(b.price_min),
    price_max: b.price_max === '' || b.price_max === undefined ? null : Number(b.price_max),
    meeting_flag: pick('meeting_flag', 'unknown'),
    meeting_capacity: b.meeting_capacity ? Number(b.meeting_capacity) : null,
    meeting_rooms: b.meeting_rooms === '' || b.meeting_rooms === undefined ? null : Number(b.meeting_rooms),
    seats: b.seats === '' || b.seats === undefined ? null : Number(b.seats),
    beds: b.beds === '' || b.beds === undefined ? null : Number(b.beds),
    outdoor: pick('outdoor', ''),
    lodging: pick('lodging', ''),
    capacity_note: pick('capacity_note', ''),
    transport: pick('transport', ''),
    address: pick('address', ''),
    open_time: pick('open_time', ''),
    parking: pick('parking', ''),
    dining: pick('dining', ''),
    facilities: Array.isArray(b.facilities) ? b.facilities : (b.facilities ? String(b.facilities).split(/[、,，\s]+/).filter(Boolean) : []),
    tel: pick('tel', ''),
    info_source: pick('info_source', ''),
    info_verified_at: pick('info_verified_at', null),
    info_note: pick('info_note', ''),
    intro: pick('intro', ''),
    highlight: pick('highlight', ''),
    tags: Array.isArray(b.tags) ? b.tags : [],
    has_cover: !!b.has_cover,
    sort_weight: Number(pick('sort_weight', 60)),
    status: pick('status', 'online'),
    verified: pick('verified', '待核实'),
    verified_at: pick('verified_at', null),
    verified_by: pick('verified_by', null),
    data_source: pick('data_source', 'manual'),
    updated_at: new Date().toISOString(),
    updated_by: user ? user.name : '系统',
  };
  s.completeness = completeness(s);
  return s;
}

route('PATCH', '/api/scenics/:id', async (ctx) => {
  if (!can(ctx.user, 'scenic.write')) return json(ctx.res, 403, { error: '当前角色无景区写入权限' });
  const s = DB.scenics.find((x) => x.id === Number(ctx.params.id));
  if (!s) return json(ctx.res, 404, { error: '景区不存在' });

  const b = ctx.body || {};
  const diff = {};
  const watch = ['name', 'province', 'city', 'category', 'level', 'group_name', 'fit_min', 'fit_max',
    'price_from', 'ticket_price', 'ticket_min', 'ticket_max', 'price_min', 'price_max', 'ticket_note',
    'meeting_flag', 'meeting_capacity', 'meeting_rooms', 'seats', 'beds',
    'outdoor', 'lodging', 'capacity_note', 'transport', 'intro', 'highlight', 'sort_weight', 'status', 'has_cover',
    'address', 'open_time', 'parking', 'dining', 'tel', 'info_source', 'info_note'];

  if (b.name && b.name !== s.name) {
    const check = dedupeCheck(b.name, b.province || s.province, s.id);
    if (check.level === 'block') return json(ctx.res, 409, { error: check.reason, dedupe: check });
  }

  watch.forEach((k) => {
    if (b[k] === undefined) return;
    let v = b[k];
    if (['fit_min', 'fit_max', 'price_from', 'ticket_price', 'ticket_min', 'ticket_max', 'price_min', 'price_max', 'meeting_capacity', 'meeting_rooms', 'seats', 'beds', 'sort_weight'].includes(k)) {
      v = v === '' || v === null ? (['fit_min', 'fit_max', 'sort_weight'].includes(k) ? Number(s[k] || 0) : null) : Number(v);
    }
    if (JSON.stringify(s[k]) !== JSON.stringify(v)) {
      diff[k] = { old: s[k], new: v };
      s[k] = v;
    }
  });

  if (diff.province) s.cluster = clusterOf(s.province);
  if (Object.keys(diff).length) {
    s.updated_at = new Date().toISOString();
    s.updated_by = ctx.user.name;
    if (s.verified !== '待核实' && b.verified === undefined) {
      s.verified_at = new Date().toISOString().slice(0, 10);
      s.verified_by = ctx.user.name;
    }
    s.completeness = completeness(s);
    logAudit(ctx.user, 'update', 'scenic', s.id, s.name, diff);
    save(true);
  }
  json(ctx.res, 200, { scenic: s, changed: Object.keys(diff) });
});

route('POST', '/api/scenics/bulk', async (ctx) => {
  if (!can(ctx.user, 'scenic.write')) return json(ctx.res, 403, { error: '当前角色无景区写入权限' });
  const { ids, patch, action } = ctx.body || {};
  const list = (ids || []).map(Number);
  if (!list.length) return json(ctx.res, 400, { error: '未选择景区' });

  const batchId = 'B' + Date.now();
  let changed = 0;
  list.forEach((id) => {
    const s = DB.scenics.find((x) => x.id === id);
    if (!s) return;
    const before = {};
    const after = {};
    if (action === 'offline' || action === 'online') {
      before.status = s.status;
      s.status = action === 'online' ? 'online' : 'offline';
      after.status = s.status;
    } else if (patch) {
      Object.keys(patch).forEach((k) => {
        if (s[k] === patch[k]) return;
        before[k] = s[k];
        s[k] = patch[k];
        after[k] = s[k];
      });
      if (patch.province) s.cluster = clusterOf(patch.province);
    }
    if (!Object.keys(after).length) return;
    s.updated_at = new Date().toISOString();
    s.updated_by = ctx.user.name;
    s.completeness = completeness(s);
    const rec = logAudit(ctx.user, 'bulk', 'scenic', s.id, s.name, { before, after });
    rec.batch_id = batchId;
    changed += 1;
  });
  save(true);
  json(ctx.res, 200, { changed, batchId });
});

/* ---------- 导入 ---------- */

route('POST', '/api/import/preview', async (ctx) => {
  if (!can(ctx.user, 'import')) return json(ctx.res, 403, { error: '当前角色无导入权限' });
  const rows = Array.isArray(ctx.body.rows) ? ctx.body.rows : [];
  if (!rows.length) return json(ctx.res, 400, { error: '没有可解析的数据行' });

  const report = { total: rows.length, ok: [], duplicate: [], suspect: [], invalid: [] };
  rows.forEach((r, i) => {
    const name = String(r.name || r['景区名称'] || '').trim();
    const province = String(r.province || r['省份'] || '').trim();
    if (!name || !province) { report.invalid.push({ line: i + 2, name, reason: '缺少景区名称或省份' }); return; }
    const check = dedupeCheck(name, province, null);
    const item = { line: i + 2, name, province, city: r.city || r['城市'] || province, category: r.category || r['品类'] || '自然风景区' };
    if (check.level === 'block') report.duplicate.push(Object.assign(item, { reason: check.reason, hits: check.hits.map((h) => h.name) }));
    else if (check.level === 'warn') report.suspect.push(Object.assign(item, { reason: check.reason, hits: check.hits.map((h) => h.name) }));
    else report.ok.push(item);
  });
  json(ctx.res, 200, report);
});

route('POST', '/api/import/commit', async (ctx) => {
  if (!can(ctx.user, 'import')) return json(ctx.res, 403, { error: '当前角色无导入权限' });
  const { rows, skipDuplicates = true, acceptSuspect = false, filename = '手动粘贴' } = ctx.body || {};
  if (!Array.isArray(rows) || !rows.length) return json(ctx.res, 400, { error: '没有可导入的数据行' });

  const batch = {
    id: 'IMP' + Date.now(),
    filename,
    at: new Date().toISOString(),
    operator: ctx.user.name,
    total: rows.length,
    created: 0,
    skipped: 0,
    rejected: 0,
    rows: [],
  };

  rows.forEach((r, i) => {
    const name = String(r.name || '').trim();
    const province = String(r.province || '').trim();
    if (!name || !province) { batch.rejected += 1; batch.rows.push({ line: i + 2, name, status: 'invalid', reason: '缺少必填字段' }); return; }
    const check = dedupeCheck(name, province, null);
    if ((check.level === 'block' && skipDuplicates) || (check.level === 'warn' && !acceptSuspect)) {
      batch.skipped += 1;
      batch.rows.push({ line: i + 2, name, status: 'skipped', reason: check.reason });
      return;
    }
    const row = normalizeScenic({
      name, province,
      city: r.city || province,
      category: r.category || '自然风景区',
      level: r.level || '',
      fit_min: r.fit_min, fit_max: r.fit_max,
      sort_weight: r.sort_weight,
      data_source: 'import',
    }, ctx.user);
    row.id = nextId('scenic');
    row.created_at = row.updated_at;
    DB.scenics.unshift(row);
    batch.created += 1;
    batch.rows.push({ line: i + 2, name, status: 'created', id: row.id });
  });

  DB.batches.unshift(batch);
  if (DB.batches.length > 50) DB.batches.length = 50;
  logAudit(ctx.user, 'import', 'batch', batch.id, filename, { total: batch.total, created: batch.created, skipped: batch.skipped });
  save(true);
  json(ctx.res, 200, { batch });
});

route('GET', '/api/import/batches', async (ctx) => json(ctx.res, 200, { rows: (DB.batches || []).slice(0, 20) }));

/* ---------- 数据健康 ---------- */

route('GET', '/api/health', async (ctx) => json(ctx.res, 200, health()));

route('POST', '/api/tasks', async (ctx) => {
  if (!can(ctx.user, 'scenic.write')) return json(ctx.res, 403, { error: '无权限' });
  const { field, cluster, count } = ctx.body || {};
  const t = {
    id: nextId('task'),
    field,
    cluster,
    count: Number(count || 0),
    owner: ctx.user.name,
    due: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    status: 'pending',
    created_at: new Date().toISOString(),
  };
  DB.tasks = DB.tasks || [];
  DB.tasks.unshift(t);
  save(true);
  json(ctx.res, 201, { task: t });
});

/* ---------- 需求 ---------- */

const LEAD_STATUS = ['new', 'assigned', 'contacted', 'quoted', 'won', 'lost', 'invalid', 'test'];

function leadView(l) {
  // 列表与详情一律脱敏，完整号码只能通过 /reveal 显式查看并写审计
  return Object.assign({}, l, {
    contact_phone: maskPhone(l.contact_phone),
    phone_masked: true,
  });
}

route('GET', '/api/leads', async (ctx) => {
  const q = ctx.query;
  let list = DB.leads.slice();
  if (q.status && q.status !== 'all') {
    if (q.status === 'open') list = list.filter((l) => ['new', 'assigned', 'contacted', 'quoted'].includes(l.status));
    else list = list.filter((l) => l.status === q.status);
  }
  if (q.owner) list = list.filter((l) => (q.owner === 'me' ? l.owner === ctx.user.name : l.owner === q.owner));
  if (q.keyword) {
    const k = q.keyword.toLowerCase();
    list = list.filter((l) => (l.contact_name + ' ' + (l.company || '') + ' ' + (l.note || '') + ' ' + (l.city_from || '')).toLowerCase().includes(k));
  }
  list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  json(ctx.res, 200, { rows: list.map((l) => leadView(l)), total: list.length });
});

route('GET', '/api/leads/:id', async (ctx) => {
  const l = DB.leads.find((x) => x.id === Number(ctx.params.id));
  if (!l) return json(ctx.res, 404, { error: '需求不存在' });
  const followups = DB.followups.filter((f) => f.lead_id === l.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  json(ctx.res, 200, {
    lead: leadView(l),
    followups,
    quotes: (DB.quotes || []).filter((q) => q.lead_id === l.id),
    match: matchScenics(l),
  });
});

function matchScenics(l) {
  const cluster = clusterOf(l.city_from);
  return DB.scenics
    .filter((s) => (l.people_count ? s.fit_max >= l.people_count && s.fit_min <= l.people_count : true))
    .filter((s) => s.cluster === cluster || cluster === '其他区域')
    .sort((a, b) => (b.completeness - a.completeness) || (b.sort_weight - a.sort_weight))
    .slice(0, 6)
    .map((s) => ({
      id: s.id, name: s.name, city: s.city, cluster: s.cluster, category: s.category,
      level: s.level, completeness: s.completeness,
      reason: [s.cluster, s.meeting_flag === 'full' ? '有会议室' : s.meeting_flag === 'limited' ? '会议有限' : null, s.level, s.fit_max ? `可容纳 ${s.fit_max} 人` : null].filter(Boolean).join(' · '),
    }));
}

route('PATCH', '/api/leads/:id', async (ctx) => {
  const l = DB.leads.find((x) => x.id === Number(ctx.params.id));
  if (!l) return json(ctx.res, 404, { error: '需求不存在' });
  const b = ctx.body || {};
  const isOwner = l.owner === ctx.user.name;
  if (!isOwner && !can(ctx.user, 'lead.assign') && normRole(ctx.user.role) !== '管理员') {
    return json(ctx.res, 403, { error: '只能操作自己名下的需求' });
  }
  const before = { status: l.status, owner: l.owner, intent: l.intent };
  if (b.status) {
    if (!LEAD_STATUS.includes(b.status)) return json(ctx.res, 400, { error: '状态不合法' });
    if (b.status === 'lost' && !b.lost_reason) return json(ctx.res, 400, { error: '标记流失必须选择原因' });
    l.status = b.status;
    if (b.status === 'lost') l.lost_reason = b.lost_reason;
    if (b.status === 'won') l.closed_at = new Date().toISOString();
  }
  if (b.owner !== undefined && can(ctx.user, 'lead.assign')) l.owner = b.owner || null;
  if (b.intent) l.intent = b.intent;
  logAudit(ctx.user, 'lead_update', 'lead', l.id, l.contact_name, { before, after: { status: l.status, owner: l.owner, intent: l.intent } });
  save(true);
  json(ctx.res, 200, { lead: leadView(l) });
});

route('POST', '/api/leads/:id/reveal', async (ctx) => {
  const l = DB.leads.find((x) => x.id === Number(ctx.params.id));
  if (!l) return json(ctx.res, 404, { error: '需求不存在' });
  const isOwner = l.owner === ctx.user.name;
  if (!can(ctx.user, 'reveal') && !isOwner) return json(ctx.res, 403, { error: '无权查看该客户手机号' });
  logAudit(ctx.user, 'reveal_phone', 'lead', l.id, l.contact_name, { scene: '查看完整手机号' });
  save();
  json(ctx.res, 200, { phone: l.contact_phone });
});

route('POST', '/api/leads/:id/followup', async (ctx) => {
  const l = DB.leads.find((x) => x.id === Number(ctx.params.id));
  if (!l) return json(ctx.res, 404, { error: '需求不存在' });
  const { type, content, intent, next_at } = ctx.body || {};
  if (!content || String(content).trim().length < 2) return json(ctx.res, 400, { error: '请填写跟进内容' });

  const f = {
    id: nextId('followup'),
    lead_id: l.id,
    operator: ctx.user.name,
    type: type || '电话',
    content: String(content).trim(),
    intent: intent || null,
    next_at: next_at || null,
    created_at: new Date().toISOString(),
  };
  DB.followups.push(f);
  logAudit(ctx.user, 'lead_followup', 'lead', l.id, l.contact_name, { type: f.type, intent: f.intent });
  if (!l.first_response_at) l.first_response_at = f.created_at;
  if (l.status === 'new' || l.status === 'assigned') l.status = 'contacted';
  if (intent) l.intent = intent;
  if (!l.owner) l.owner = ctx.user.name;
  save(true);
  json(ctx.res, 201, { followup: f, lead: leadView(l) });
});

/* ---------- 反馈 ---------- */

route('GET', '/api/feedback', async (ctx) => {
  let list = DB.feedbacks.slice();
  if (ctx.query.status) list = list.filter((f) => f.status === ctx.query.status);
  if (ctx.query.kind) list = list.filter((f) => f.kind === ctx.query.kind);
  list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const rows = list.map((f) => Object.assign({}, f, { contact_phone: maskPhone(f.contact_phone) }));
  json(ctx.res, 200, { rows, total: rows.length });
});

route('POST', '/api/feedback/:id/handle', async (ctx) => {
  if (!can(ctx.user, 'feedback.handle')) return json(ctx.res, 403, { error: '无反馈处理权限' });
  const f = DB.feedbacks.find((x) => x.id === Number(ctx.params.id));
  if (!f) return json(ctx.res, 404, { error: '反馈不存在' });
  const { action, note, scenic_patch } = ctx.body || {};
  f.status = action === 'close' ? 'closed' : 'handled';
  f.handled_by = ctx.user.name;
  f.handled_at = new Date().toISOString();
  f.handle_note = note || '';
  if (scenic_patch && f.scenic_id) {
    const s = DB.scenics.find((x) => x.id === f.scenic_id);
    if (s) {
      Object.keys(scenic_patch).forEach((k) => { s[k] = scenic_patch[k]; });
      s.completeness = completeness(s);
      s.updated_at = f.handled_at;
      s.updated_by = ctx.user.name;
      logAudit(ctx.user, 'feedback_fix', 'scenic', s.id, s.name, { feedback: f.id, patch: scenic_patch });
    }
  }
  logAudit(ctx.user, 'feedback_handle', 'feedback', f.id, FEEDBACK_LABEL(f.kind), { action: f.status, note: f.handle_note });
  save(true);
  json(ctx.res, 200, { feedback: f });
});

/* ---------- 字典 ---------- */

route('GET', '/api/dict', async (ctx) => {
  const counts = {};
  DB.scenics.forEach((s) => { counts[s.category] = (counts[s.category] || 0) + 1; });
  json(ctx.res, 200, { dict: DB.dict, counts });
});

route('POST', '/api/dict/merge', async (ctx) => {
  if (!can(ctx.user, 'dict')) return json(ctx.res, 403, { error: '无字典维护权限' });
  const { from, to } = ctx.body || {};
  if (!from || !to) return json(ctx.res, 400, { error: '缺少来源或目标品类' });
  let changed = 0;
  DB.scenics.forEach((s) => {
    if (s.category === from) { s.category = to; s.category_original = from; changed += 1; }
  });
  logAudit(ctx.user, 'dict_merge', 'dict', null, `${from} → ${to}`, { changed });
  save(true);
  json(ctx.res, 200, { changed });
});

/* ---------- 审计 ---------- */

/* ---------- 主库同步 ---------- */

// 以主库（小程序线上库）为准做一次全量对齐：
// 同省同归一化名视为同一条，覆盖业务字段；主库新增则插入；后台独有的保留并标记。
route('POST', '/api/sync', async (ctx) => {
  if (!can(ctx.user, 'import')) return json(ctx.res, 403, { error: '当前角色无同步权限' });
  const rows = Array.isArray(ctx.body.rows) ? ctx.body.rows : [];
  if (!rows.length) return json(ctx.res, 400, { error: '同步内容为空' });

  const FIELDS = ['name', 'province', 'city', 'category', 'level', 'group_name', 'fit_min', 'fit_max',
    'price_from', 'ticket_price', 'ticket_min', 'ticket_max', 'price_min', 'price_max', 'ticket_note',
    'meeting_capacity', 'meeting_rooms', 'seats', 'beds', 'outdoor',
    'lodging', 'capacity_note', 'transport', 'address', 'open_time', 'parking', 'dining', 'facilities',
    'info_source', 'info_verified_at', 'info_note', 'intro', 'highlight', 'sort_weight',
    'tel', 'lng', 'lat', 'rating'];

  const index = new Map();
  DB.scenics.forEach((s) => index.set(s.province + '||' + normName(s.name), s));

  let added = 0; let updated = 0; let unchanged = 0;
  const seen = new Set();

  rows.forEach((r) => {
    const name = String(r.name || '').trim();
    const province = String(r.province || '').trim();
    if (!name || !province) return;
    const key = province + '||' + normName(name);
    seen.add(key);
    const exist = index.get(key);

    if (!exist) {
      const row = normalizeScenic({
        name, province,
        city: r.city || province,
        category: r.category || '自然风景区',
        level: r.level || '',
        group_name: r.group_name || '',
        fit_min: r.fit_min, fit_max: r.fit_max,
        price_from: r.price_from, ticket_price: r.ticket_price,
        meeting_flag: r.meeting_capacity ? 'full' : 'unknown',
        meeting_capacity: r.meeting_capacity, meeting_rooms: r.meeting_rooms,
        seats: r.seats, beds: r.beds,
        outdoor: r.outdoor, lodging: r.lodging, capacity_note: r.capacity_note,
        transport: r.transport, intro: r.intro, highlight: r.highlight,
        sort_weight: r.sort_weight,
        ticket_min: r.ticket_min, ticket_max: r.ticket_max,
        price_min: r.price_min, price_max: r.price_max, ticket_note: r.ticket_note,
        tel: r.tel,
        data_source: 'sync',
      }, ctx.user);
      // normalizeScenic 不处理的字段，单独挂上去
      ['lng', 'lat', 'rating'].forEach((k) => { if (r[k] != null) row[k] = r[k]; });
      row.id = nextId('scenic');
      row.created_at = row.updated_at;
      DB.scenics.unshift(row);
      index.set(key, row);
      added += 1;
      return;
    }

    let changed = false;
    FIELDS.forEach((k) => {
      if (r[k] === undefined) return;
      const v = r[k] === '' ? null : r[k];
      // 主库为空、后台已有值时不清空：后台人工补录的信息比空值可信
      if ((v === null || v === '') && exist[k] !== null && exist[k] !== undefined && exist[k] !== '') return;
      if (JSON.stringify(exist[k]) === JSON.stringify(v)) return;
      exist[k] = v;
      changed = true;
    });
    if (r.meeting_capacity && (!exist.meeting_flag || exist.meeting_flag === 'unknown')) {
      exist.meeting_flag = 'full';
      changed = true;
    }
    if (changed) {
      exist.cluster = clusterOf(exist.province);
      exist.completeness = completeness(exist);
      exist.updated_at = new Date().toISOString();
      exist.updated_by = '主库同步';
      updated += 1;
    } else { unchanged += 1; }
  });

  const stale = DB.scenics.filter((s) => !seen.has(s.province + '||' + normName(s.name)));
  let pruned = 0;
  const prunedNames = [];
  if (ctx.body.prune) {
    const staleIds = new Set(stale.map((s) => s.id));
    prunedNames.push(...stale.map((s) => s.name));
    DB.scenics = DB.scenics.filter((s) => !staleIds.has(s.id));
    pruned = stale.length;
  }
  const missing = ctx.body.prune ? 0 : stale.length;
  logAudit(ctx.user, 'sync', 'dataset', null, '主库同步', {
    src_total: rows.length, added, updated, unchanged, missing, pruned,
  });
  save(true);
  json(ctx.res, 200, {
    src_total: rows.length,
    total_after: DB.scenics.length,
    added, updated, unchanged, missing_in_source: missing, pruned, pruned_names: prunedNames,
  });
});

/* ---------- 补录队列 ---------- */

// 按城市统计待补数量：同一座城市的景区连着补，回忆与查证成本最低
route('GET', '/api/fill/cities', async (ctx) => {
  const q = ctx.query;
  const field = q.field || 'capacity';
  const stat = new Map();
  DB.scenics.forEach((s) => {
    if (q.cluster && s.cluster !== q.cluster) return;
    const city = (s.city || '').trim() || '未标注城市';
    let it = stat.get(city);
    if (!it) {
      // 城市与省份同名 = 这条只精确到省；但直辖市本身就是城市，不能算进来
      const MUNICIPALITY = ['北京', '上海', '天津', '重庆'];
      it = {
        city, province: s.province, cluster: s.cluster, total: 0, pending: 0, top: 0,
        province_only: city === s.province && !MUNICIPALITY.includes(city),
      };
      stat.set(city, it);
    }
    it.total += 1;
    if (!fieldFilled(s, field)) {
      it.pending += 1;
      if (s.sort_weight > it.top) it.top = s.sort_weight;
    }
  });
  const rows = Array.from(stat.values())
    .filter((x) => x.pending > 0)
    .sort((a, b) => (Number(a.province_only) - Number(b.province_only))
      || (b.pending - a.pending) || (b.top - a.top) || a.city.localeCompare(b.city));
  json(ctx.res, 200, { rows, total: rows.length });
});

route('GET', '/api/fill/queue', async (ctx) => {
  const q = ctx.query;
  const field = q.field || 'capacity';
  let list = DB.scenics.filter((s) => !fieldFilled(s, field));
  if (q.cluster) list = list.filter((s) => s.cluster === q.cluster);
  if (q.city) list = list.filter((s) => ((s.city || '').trim() || '未标注城市') === q.city);
  list.sort((a, b) => (b.sort_weight - a.sort_weight) || (a.id - b.id));
  const total = list.length;
  const size = Math.min(200, Number(q.size || 60));
  json(ctx.res, 200, {
    total,
    rows: list.slice(0, size).map((s) => ({
      id: s.id, name: s.name, city: s.city, cluster: s.cluster, category: s.category,
      level: s.level, sort_weight: s.sort_weight, meeting_flag: s.meeting_flag,
      meeting_capacity: s.meeting_capacity, meeting_rooms: s.meeting_rooms,
      seats: s.seats, beds: s.beds, fit_min: s.fit_min, fit_max: s.fit_max,
      capacity_note: s.capacity_note, lodging: s.lodging, outdoor: s.outdoor,
    })),
  });
});

route('GET', '/api/audit', async (ctx) => {
  const q = ctx.query;
  let list = DB.audit.slice();
  if (q.action) list = list.filter((a) => a.action === q.action);
  if (q.target_type) list = list.filter((a) => a.target_type === q.target_type);
  if (q.keyword) {
    const k = q.keyword.toLowerCase();
    list = list.filter((a) => (a.operator + ' ' + (a.target_name || '')).toLowerCase().includes(k));
  }
  const page = Math.max(1, Number(q.page || 1));
  const size = 20;
  json(ctx.res, 200, { rows: list.slice((page - 1) * size, page * size), total: list.length, page, pages: Math.ceil(list.length / size) });
});

/* ---------- 分析 ---------- */

route('GET', '/api/analytics', async (ctx) => json(ctx.res, 200, analytics()));

/* ─────────────────────────── 账号管理 ─────────────────────────── */

function tempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const buf = crypto.randomBytes(12);
  let s = '';
  for (let i = 0; i < 12; i += 1) s += chars[buf[i] % chars.length];
  return s;
}

function roleGuardCount() {
  return DB.users.filter((u) => u.active && normRole(u.role) === '管理员').length;
}

route('GET', '/api/users', async (ctx) => {
  if (!can(ctx.user, 'user.manage')) return json(ctx.res, 403, { error: '无权限' });
  const rows = DB.users.map((u) => ({
    id: u.id,
    username: u.username,
    name: u.name,
    role: normRole(u.role),
    active: u.active !== false,
    must_change_pwd: !!u.must_change_pwd,
    last_login_at: u.last_login_at || null,
  }));
  json(ctx.res, 200, { rows, roles: ROLES });
});

// 开号走"邀请制"：管理员建号，系统发一次性初始密码，首次登录必须改。
// 不做自助注册——这是内部系统，谁能进来必须有人负责。
route('POST', '/api/users', async (ctx) => {
  if (!can(ctx.user, 'user.manage')) return json(ctx.res, 403, { error: '无权限' });
  const { username, name, role } = ctx.body || {};
  const un = String(username || '').trim().toLowerCase();
  const nm = String(name || '').trim();
  if (!/^[a-z0-9._-]{3,20}$/.test(un)) return json(ctx.res, 400, { error: '账号需 3-20 位字母、数字、点、下划线' });
  if (DB.users.some((u) => String(u.username).toLowerCase() === un)) return json(ctx.res, 400, { error: '账号已存在' });
  if (!nm) return json(ctx.res, 400, { error: '请填写姓名' });
  if (role && !ROLES.includes(role)) return json(ctx.res, 400, { error: '角色不存在' });

  const pwd = tempPassword();
  // 双重保险：计数器可能因历史数据落后，这里再排一次重号
  let newId = nextId('user');
  while (DB.users.some((x) => Number(x.id) === newId)) newId = nextId('user');
  const u = {
    id: newId,
    username: un,
    name: nm,
    role: normRole(role || '顾问'),
    active: true,
    pwd: hashPassword(pwd),
    must_change_pwd: true,
    created_at: new Date().toISOString(),
  };
  DB.users.push(u);
  logAudit(ctx.user, 'user_create', 'user', u.id, u.name, { role: u.role });
  save(true);
  json(ctx.res, 200, {
    user: { id: u.id, username: u.username, name: u.name, role: u.role, active: true, must_change_pwd: true },
    temp_password: pwd,
  });
});

route('PATCH', '/api/users/:id', async (ctx) => {
  if (!can(ctx.user, 'user.manage')) return json(ctx.res, 403, { error: '无权限' });
  const u = DB.users.find((x) => x.id === Number(ctx.params.id));
  if (!u) return json(ctx.res, 404, { error: '账号不存在' });
  const b = ctx.body || {};
  const before = { name: u.name, role: normRole(u.role), active: u.active !== false };

  if (b.name !== undefined && String(b.name).trim()) u.name = String(b.name).trim();
  if (b.role !== undefined) {
    if (!ROLES.includes(b.role)) return json(ctx.res, 400, { error: '角色不存在' });
    u.role = b.role;
  }
  if (b.active !== undefined) u.active = !!b.active;

  // 保护：不允许把最后一个可用的管理员降级或停用，否则后台会锁死
  const losingAdmin = before.role === '管理员' && (normRole(u.role) !== '管理员' || u.active === false);
  if (losingAdmin && roleGuardCount() === 0) {
    u.name = before.name; u.role = before.role; u.active = before.active;
    return json(ctx.res, 400, { error: '至少要保留一个启用状态的管理员' });
  }
  // 也不允许停用自己
  if (u.id === ctx.user.id && u.active === false) {
    u.active = true;
    return json(ctx.res, 400, { error: '不能停用自己的账号' });
  }

  logAudit(ctx.user, 'user_update', 'user', u.id, u.name, { before, after: { name: u.name, role: normRole(u.role), active: u.active !== false } });
  save(true);
  json(ctx.res, 200, { user: { id: u.id, username: u.username, name: u.name, role: normRole(u.role), active: u.active !== false } });
});

route('POST', '/api/users/:id/reset', async (ctx) => {
  if (!can(ctx.user, 'user.manage')) return json(ctx.res, 403, { error: '无权限' });
  const u = DB.users.find((x) => x.id === Number(ctx.params.id));
  if (!u) return json(ctx.res, 404, { error: '账号不存在' });
  const pwd = tempPassword();
  u.pwd = hashPassword(pwd);
  u.must_change_pwd = true;
  // 重置后踢掉该用户所有会话
  Object.keys(DB.sessions).forEach((sid) => {
    if (DB.sessions[sid] && DB.sessions[sid].uid === u.id) delete DB.sessions[sid];
  });
  logAudit(ctx.user, 'user_reset', 'user', u.id, u.name, { scene: '重置密码' });
  save(true);
  json(ctx.res, 200, { temp_password: pwd });
});

// 本人改密码：旧密码校验通过才生效，改完清掉强制改密标记
route('POST', '/api/auth/password', async (ctx) => {
  const { old_password, new_password } = ctx.body || {};
  const u = DB.users.find((x) => x.id === ctx.user.id);
  if (!u) return json(ctx.res, 404, { error: '账号不存在' });
  if (!verifyPassword(String(old_password || ''), u.pwd)) return json(ctx.res, 400, { error: '原密码不正确' });
  const np = String(new_password || '');
  if (np.length < 10) return json(ctx.res, 400, { error: '新密码至少 10 位' });
  if (np === String(old_password || '')) return json(ctx.res, 400, { error: '新密码不能与原密码相同' });
  u.pwd = hashPassword(np);
  u.must_change_pwd = false;
  logAudit(ctx.user, 'password_change', 'user', u.id, u.name, { scene: '修改本人密码' });
  save(true);
  json(ctx.res, 200, { ok: true });
});

/* ─────────────────────────── 静态资源 ─────────────────────────── */

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  const file = path.join(PUBLIC_DIR, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.readFile(file, (err, buf) => {
    if (err) {
      fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, htmlBuf) => {
        if (e2) { res.writeHead(404); res.end('Not Found'); return; }
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        res.end(htmlBuf);
      });
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const stat = fs.statSync(file);
    // 代码与样式必须每次回源校验：否则发版后浏览器仍在跑旧模块，
    // 会出现「代码已改、行为没变」的假故障。图片才适合短缓存。
    const isAsset = ['.jpg', '.jpeg', '.png', '.svg', '.webp', '.ico'].includes(ext);
    const etag = '"' + stat.size.toString(16) + '-' + Math.floor(stat.mtimeMs).toString(16) + '"';
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': isAsset ? 'public, max-age=86400' : 'no-cache' });
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': isAsset ? 'public, max-age=86400' : 'no-cache',
      ETag: etag,
    });
    res.end(buf);
  });
}

/* ─────────────────────────── 主循环 ─────────────────────────── */

load();

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = decodeURIComponent(parsed.pathname);

  if (!pathname.startsWith('/api/')) return serveStatic(req, res, pathname);

  const ctx = {
    req, res, user: currentUser(req), query: parsed.query, body: null, params: {},
  };

  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      ctx.body = await readBody(req);
    }
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const params = match(r.pattern, pathname);
      if (!params) continue;
      if (r.perm && !can(ctx.user, r.perm)) return json(res, 403, { error: '无权限' });
      ctx.params = params;
      if (!ctx.user && !OPEN_PATHS.has(pathname)) return json(res, 401, { error: '未登录或会话已过期' });
      return await r.handler(ctx);
    }
    json(res, 404, { error: '接口不存在' });
  } catch (e) {
    console.error('[api]', pathname, e.message);
    if (!res.headersSent) json(res, 500, { error: e.message || '服务器内部错误' });
  }
});


/* ─────────────────── 康养认证（银发模块 T14） ─────────────────── */

const CLOUD_ENDPOINT = process.env.CLOUD_ENDPOINT || 'https://mp-api.app.workbuddy.host';
const CLOUD_KEY = process.env.CLOUD_KEY || 'wbpk_pginZrpciCGEaj7IwmxbEq_4y5H5kVFn6pssVM8YDukeheRjHw9ttK3';

// 后台只读云库：认证书与景区康养字段的权威来源在云端（小程序的库），
// 这里拉一份镜像用于核验；审核结论先落本地，再导出 SQL 由有写权限的一端执行。
async function cloudRows(table, query) {
  const u = `${CLOUD_ENDPOINT}/.cloud/database/rest/${table}?${query}`;
  const res = await fetch(u, {
    headers: { 'x-wb-webapp-access-key': CLOUD_KEY, accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`${table} HTTP ${res.status}`);
  const data = await res.json();
  return Array.isArray(data) ? data : (data.rows || data.data || []);
}

const CLOUD_STATUS = { approved: '已通过', rejected: '已驳回', submitted: '待核验', reviewing: '核验中', draft: '草稿', expired: '已过期' };

route('GET', '/api/wellness/certs', async (ctx) => {
  const rows = (DB.wellnessCerts || []).slice().sort((a, b) => (a.scenic_id || 0) - (b.scenic_id || 0));
  json(ctx.res, 200, {
    rows,
    total: rows.length,
    pending_push: rows.filter((r) => r.push_pending).length,
    approved: rows.filter((r) => r.status === '已通过').length,
  });
});

route('POST', '/api/wellness/sync', async (ctx) => {
  if (!can(ctx.user, 'wellness.review')) return json(ctx.res, 403, { error: '无认证审核权限' });
  try {
    // 读视图而不是表：视图只暴露非敏感列，且由属主执行、不受 certs 表 RLS 限制
    const certs = await cloudRows('wellness_cert_board', 'select=*&order=id.desc&limit=500');
    const spots = await cloudRows(
      'scenic_spots',
      'select=id,name,province,city,wellness_tags,wellness_review,hospital_minutes,hospital_name,accessibility_level,long_stay_support,soft_meal,clinic&is_wellness=eq.true&limit=500',
    );
    const byId = {};
    spots.forEach((s) => { byId[s.id] = s; });
    const prevList = DB.wellnessCerts || [];
    DB.wellnessCerts = certs.map((c) => {
      const s = byId[c.scenic_id] || {};
      const prev = prevList.find((x) => x.cloud_id === c.id) || {};
      const localPending = !!prev.push_pending;
      return Object.assign({}, prev, {
        cloud_id: c.id,
        scenic_id: c.scenic_id,
        name: s.name || prev.name || ('景区 #' + c.scenic_id),
        region: [s.province, s.city].filter(Boolean).join(' '),
        cloud_status: c.status,
        status: localPending ? prev.status : (CLOUD_STATUS[c.status] || c.status),
        valid_until: c.valid_until || null,
        evidence: (c.items && c.items.prefill) ? c.items : (prev.evidence || {}),
        review_items: s.wellness_review || [],
        tags: s.wellness_tags || [],
        hospital_minutes: s.hospital_minutes || null,
        hospital_name: s.hospital_name || '',
        accessibility_level: s.accessibility_level || '',
        long_stay_support: !!s.long_stay_support,
        soft_meal: !!s.soft_meal,
        clinic: !!s.clinic,
        push_pending: localPending,
      });
    });
    save(true);
    logAudit(ctx.user, 'wellness_sync', 'wellness', 0, '康养认证', { count: DB.wellnessCerts.length });
    json(ctx.res, 200, { count: DB.wellnessCerts.length });
  } catch (e) {
    json(ctx.res, 502, { error: '云库读取失败：' + e.message });
  }
});

route('POST', '/api/wellness/certs/:id/review', async (ctx) => {
  if (!can(ctx.user, 'wellness.review')) return json(ctx.res, 403, { error: '无认证审核权限' });
  const row = (DB.wellnessCerts || []).find((x) => x.cloud_id === Number(ctx.params.id));
  if (!row) return json(ctx.res, 404, { error: '认证记录不存在，请先同步' });
  const action = String((ctx.body && ctx.body.action) || '');
  if (action !== 'approve' && action !== 'reject') return json(ctx.res, 400, { error: 'action 只能是 approve 或 reject' });
  row.status = action === 'approve' ? '已通过' : '已驳回';
  row.reject_reason = action === 'reject' ? String((ctx.body && ctx.body.reason) || '').slice(0, 200) : null;
  row.reviewed_by = ctx.user.name;
  row.reviewed_at = new Date().toISOString();
  row.push_pending = true;
  save(true);
  logAudit(ctx.user, 'wellness_review', 'wellness', row.cloud_id, row.name, { action, reason: row.reject_reason });
  json(ctx.res, 200, { row });
});

// 把本地结论导出成 SQL：由有写权限的一方（云库控制台 / 发布脚本）执行
route('GET', '/api/wellness/push-sql', async (ctx) => {
  const rows = (DB.wellnessCerts || []).filter((r) => r.push_pending);
  const lines = ['-- 康养认证审核结论（由运营后台导出）', '-- 执行端：云数据库管理员角色'];
  rows.forEach((r) => {
    if (r.status === '已通过') {
      lines.push(
        `UPDATE wellness_certs SET status='approved', reviewer='${r.reviewed_by || ''}', reviewed_at=now(), valid_until=(now() + interval '12 months')::date WHERE id=${r.cloud_id};`,
        `UPDATE scenic_spots SET is_wellness=true, wellness_cert_until=(now() + interval '12 months')::date WHERE id=${r.scenic_id};`,
      );
    } else {
      lines.push(
        `UPDATE wellness_certs SET status='rejected', reviewer='${r.reviewed_by || ''}', reviewed_at=now(), reject_reason='${String(r.reject_reason || '').replace(/'/g, "''")}' WHERE id=${r.cloud_id};`,
        `UPDATE scenic_spots SET is_wellness=false WHERE id=${r.scenic_id};`,
      );
    }
  });
  json(ctx.res, 200, { count: rows.length, sql: lines.join('\n') });
});


/* ─────────────────── 内容安全代理（小程序调用，无需登录） ─────────────────── */

const contentCheck = require('./contentcheck');

// 简易 IP 限流：每 IP 每分钟 30 次，够用且不引入依赖
const RL = new Map();
function allowIp(ip) {
  const now = Date.now();
  const win = Math.floor(now / 60000);
  const key = ip + '|' + win;
  const n = (RL.get(key) || 0) + 1;
  RL.set(key, n);
  if (RL.size > 5000) RL.clear();
  return n <= 30;
}

route('POST', '/api/content/check', async (ctx) => {
  const ip = (ctx.req.headers['x-forwarded-for'] || ctx.req.socket.remoteAddress || '').split(',')[0].trim();
  if (!allowIp(ip)) return json(ctx.res, 429, { ok: true, status: 'skipped', error: '请求过于频繁' });
  const content = String((ctx.body && ctx.body.content) || '').slice(0, 2500);
  const r = await contentCheck.checkText(content, String((ctx.body && ctx.body.openid) || ''));
  json(ctx.res, 200, Object.assign({ configured: contentCheck.configured() }, r));
});

route('GET', '/api/content/status', async (ctx) => {
  json(ctx.res, 200, { configured: contentCheck.configured(), need: ['WX_APPID', 'WX_SECRET'] });
});

server.listen(PORT, HOST, () => {
  console.log(`China景区游玩通 · 运营后台已启动 http://${HOST}:${PORT}`);
  console.log(`景区 ${DB.scenics.length} 家 · 需求 ${DB.leads.length} 条 · 默认密码 ${DEFAULT_PASSWORD}`);
  try {
    const { startCloudSync } = require('./cloudsync');
    startCloudSync({ getDB: () => DB, save: () => save(true) });
    console.log('[cloud-sync] 已启动，每 5 分钟拉取一次云端线索');
  } catch (e) {
    console.error('[cloud-sync] 未能启动：', e.message);
  }
});

process.on('SIGTERM', () => { save(true); process.exit(0); });
process.on('SIGINT', () => { save(true); process.exit(0); });
