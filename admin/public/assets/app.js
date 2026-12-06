import { $, $$, api, esc, icon, toast } from './core.js';
import dashboard from './views/dashboard.js';
import scenics from './views/scenics.js';
import leads from './views/leads.js';
import health from './views/health.js';
import imports from './views/import.js';
import fill from './views/fill.js';
import dictView from './views/dict.js';
import feedback from './views/feedback.js';
import audit from './views/audit.js';
import members from './views/members.js';
import settings from './views/settings.js';
import wellness from './views/wellness.js';

const ROUTES = {
  dashboard: { title: '工作台', group: '概览', icon: 'grid', view: dashboard, crumb: ['概览', '工作台'] },
  scenics: { title: '景区库', group: '景区运营', icon: 'mountain', view: scenics, crumb: ['景区库', '景区列表'] },
  health: { title: '数据健康度', group: '景区运营', icon: 'shield', view: health, crumb: ['景区库', '数据健康度'] },
  import: { title: '批量导入', group: '景区运营', icon: 'upload', view: imports, crumb: ['景区库', '批量导入'] },
  fill: { title: '补录工作台', group: '景区运营', icon: 'edit', view: fill, crumb: ['景区库', '补录工作台'] },
  dict: { title: '品类字典', group: '景区运营', icon: 'tag', view: dictView, crumb: ['景区库', '品类字典'] },
  wellness: { title: '康养认证', group: '景区运营', icon: 'shield', view: wellness, crumb: ['景区运营', '康养认证'] },
  leads: { title: '需求池', group: '需求承接', icon: 'inbox', view: leads, crumb: ['需求管理', '需求池'] },
  feedback: { title: '反馈中心', group: '客户声音', icon: 'chat', view: feedback, crumb: ['反馈中心'] },
  audit: { title: '操作日志', group: '系统', icon: 'clock', view: audit, crumb: ['系统设置', '操作日志'] },
  members: { title: '成员与权限', group: '系统', icon: 'users', view: members, crumb: ['系统设置', '成员与权限'] },
  settings: { title: '设置', group: '系统', icon: 'sliders', view: settings, crumb: ['系统设置', '账号与配置'] },
};

const GROUPS = ['概览', '景区运营', '需求承接', '客户声音', '系统'];

export const state = { user: null, badges: {}, app: null };

/* ───────────────── 登录页 ───────────────── */

function renderLogin(errMsg = '') {
  document.title = '登录 · China景区游玩通运营后台';
  $('#root').innerHTML = `
  <div class="login">
    <div class="login-brand">
      <div class="brand-row">
        <div class="brand-mark">景</div>
        <div>
          <div class="brand-name">China景区游玩通</div>
          <div class="brand-sub">OPERATIONS CONSOLE</div>
        </div>
      </div>
      <div>
        <h1 class="login-headline">把 1200 家景区<br>管成<em>可用的供给</em></h1>
        <p class="login-desc">景区资料维护、客户需求承接、数据质量治理，都在一个后台里完成。运营不再找开发改库，顾问不再靠表格接单。</p>
        <div class="login-points">
          <div class="login-point"><i>01</i><div>景区入库自带三级去重，简称与全称撞名当场拦下</div></div>
          <div class="login-point"><i>02</i><div>需求从提交到成交全程留痕，首响超时自动预警</div></div>
          <div class="login-point"><i>03</i><div>数据完整度按区域与字段穿透，一键生成补录任务</div></div>
        </div>
      </div>
      <div class="login-foot">内部系统 · 仅授权人员使用</div>
    </div>

    <div class="login-form-wrap">
      <form class="login-card" id="loginForm" autocomplete="on">
        <h2 class="login-title">登录运营后台</h2>
        <p class="login-sub">使用分配给你的账号进入</p>
        ${errMsg ? `<div class="form-error">${esc(errMsg)}</div>` : ''}
        <div class="field">
          <label class="field-label" for="username">账号</label>
          <input class="input" id="username" name="username" placeholder="请输入账号" autocomplete="username">
        </div>
        <div class="field">
          <label class="field-label" for="password">密码</label>
          <input class="input" id="password" name="password" type="password" placeholder="请输入密码" autocomplete="current-password">
        </div>
        <button class="btn btn-primary btn-block" type="submit" style="margin-top:8px">进入后台</button>
        <div class="login-hint">
          账号由管理员分配。首次登录会要求修改初始密码。
        </div>
      </form>
    </div>
  </div>`;

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = '正在验证…';
    try {
      const r = await api('/api/auth/login', {
        body: { username: $('#username').value, password: $('#password').value },
      });
      state.user = r.user;
      if (r.must_change_pwd) { renderForcePassword(); return; }
      await boot();
    } catch (err) {
      renderLogin(err.message);
    }
  });
}

/* ───────────────── 首次登录强制改密 ───────────────── */

function renderForcePassword() {
  document.title = '先改密码 · China景区游玩通';
  $('#root').innerHTML = `
  <div class="login">
    <div class="login-form-wrap" style="margin:0 auto">
      <form class="login-card" id="pwdForm">
        <h2 class="login-title">先改一个密码</h2>
        <p class="login-sub">你正在使用管理员发放的初始密码，修改后才能进入后台</p>
        <div class="form-error" id="pwdErr" style="display:none"></div>
        <div class="field">
          <label class="field-label" for="oldPwd">当前密码</label>
          <input class="input" id="oldPwd" type="password" autocomplete="current-password">
        </div>
        <div class="field">
          <label class="field-label" for="newPwd">新密码（至少 10 位）</label>
          <input class="input" id="newPwd" type="password" autocomplete="new-password">
        </div>
        <div class="field">
          <label class="field-label" for="newPwd2">再输一次</label>
          <input class="input" id="newPwd2" type="password" autocomplete="new-password">
        </div>
        <button class="btn btn-primary btn-block" type="submit" style="margin-top:8px">保存并进入后台</button>
      </form>
    </div>
  </div>`;

  $('#pwdForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('#pwdErr');
    const fail = (m) => { errBox.style.display = 'block'; errBox.textContent = m; };
    const oldPwd = $('#oldPwd').value;
    const np = $('#newPwd').value;
    if (np.length < 10) return fail('新密码至少 10 位');
    if (np !== $('#newPwd2').value) return fail('两次输入不一致');
    try {
      await api('/api/auth/password', { body: { old_password: oldPwd, new_password: np } });
      toast('密码已更新');
      await boot();
    } catch (err) {
      fail(err.message);
    }
  });
}

/* ───────────────── 应用骨架 ───────────────── */

function renderShell() {
  const navHtml = GROUPS.map((g) => {
    const items = Object.entries(ROUTES).filter(([, r]) => r.group === g);
    if (!items.length) return '';
    return `<div class="nav-group">
      <div class="nav-group-label">${g}</div>
      ${items.map(([key, r]) => `
        <div class="nav-item" data-route="${key}">
          ${icon(r.icon, 16)}<span>${r.title}</span>
          <span class="nav-badge" data-badge="${key}" style="display:none"></span>
        </div>`).join('')}
    </div>`;
  }).join('');

  const u = state.user;
  $('#root').innerHTML = `
  <div class="shell">
    <aside class="sidebar">
      <div class="sidebar-brand">
        <div class="brand-mark">景</div>
        <div class="brand-text">
          <div class="brand-name">China景区游玩通</div>
          <div class="brand-sub">运营后台</div>
        </div>
      </div>
      <nav class="nav">${navHtml}</nav>
      <div class="sidebar-foot">
        <div class="user-chip" id="userChip">
          <div class="avatar">${esc(u.name.slice(0, 1))}</div>
          <div style="min-width:0">
            <div class="user-chip-name">${esc(u.name)}</div>
            <div class="user-chip-role">${esc(u.role)}</div>
          </div>
          <span class="out" id="logoutBtn" title="退出登录">${icon('logout', 15)}</span>
        </div>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div class="crumb" id="crumb"></div>
        <div class="topbar-spacer"></div>
        <div class="searchbox">
          ${icon('search', 15)}
          <input id="globalSearch" placeholder="搜索景区、城市、集团…">
        </div>
        <div class="user-chip" style="padding:6px 8px" id="topUser">
          <div class="avatar" style="width:28px;height:28px;font-size:11px">${esc(u.name.slice(0, 1))}</div>
          <div class="user-chip-name" style="color:var(--ink)">${esc(u.name)}</div>
        </div>
      </header>
      <main class="page" id="view"></main>
    </div>
  </div>`;

  $$('.nav-item').forEach((el) => {
    el.addEventListener('click', () => { location.hash = '#/' + el.dataset.route; });
  });

  $('#logoutBtn').addEventListener('click', async (e) => {
    e.stopPropagation();
    await api('/api/auth/logout', { body: {} });
    state.user = null;
    renderLogin();
  });

  const gs = $('#globalSearch');
  gs.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const k = gs.value.trim();
    if (!k) return;
    sessionStorage.setItem('scenicKeyword', k);
    location.hash = '#/scenics';
    if (location.hash === '#/scenics') navigate();
  });

  location.hash = location.hash && ROUTES[location.hash.replace('#/', '')] ? location.hash : '#/dashboard';
  window.addEventListener('hashchange', navigate);
  navigate();
  refreshBadges();
}

function setActiveNav(route) {
  $$('.nav-item').forEach((el) => el.classList.toggle('active', el.dataset.route === route));
}

async function refreshBadges() {
  try {
    const o = await api('/api/overview');
    state.badges = { leads: o.leads.pending, feedback: o.feedback.open };
    const put = (key, val) => {
      const el = $(`[data-badge="${key}"]`);
      if (!el) return;
      if (val > 0) { el.style.display = 'grid'; el.textContent = val > 99 ? '99+' : val; }
      else el.style.display = 'none';
    };
    put('leads', o.leads.pending);
    put('feedback', o.feedback.open);
  } catch (e) { /* 静默 */ }
}

async function navigate() {
  const key = (location.hash || '#/dashboard').replace('#/', '') || 'dashboard';
  const route = ROUTES[key] || ROUTES.dashboard;
  const view = $('#view');
  if (!view) return;

  setActiveNav(key);
  document.title = `${route.title} · China景区游玩通运营后台`;
  $('#crumb').innerHTML = route.crumb
    .map((c, i) => (i === route.crumb.length - 1 ? `<b>${esc(c)}</b>` : `<span>${esc(c)}</span><span class="sep">/</span>`))
    .join('');

  view.innerHTML = `<div style="padding:40px 0;color:var(--muted);font-size:13px">加载中…</div>`;
  try {
    await route.view.render(view, { key });
  } catch (e) {
    if (e.status === 401) { state.user = null; renderLogin(); return; }
    view.innerHTML = `<div class="empty"><div class="empty-icon">${icon('alert', 20)}</div>
      <div class="empty-title">页面加载失败</div>
      <div class="empty-desc">${esc(e.message)}</div>
      <button class="btn btn-sm" onclick="location.reload()">重新加载</button></div>`;
  }
  refreshBadges();
}

/* ───────────────── 启动 ───────────────── */

async function boot() {
  if (!state.user) {
    try {
      const r = await api('/api/me');
      if (!r.user) { renderLogin(); return; }
      state.user = r.user;
      if (r.must_change_pwd) { renderForcePassword(); return; }
    } catch (e) {
      renderLogin();
      return;
    }
  }
  renderShell();
}

window.addEventListener('DOMContentLoaded', boot);
