import { $, $$, api, esc, toast, confirmDialog, drawer } from '../core.js';

const ROLE_DESC = {
  管理员: '全部权限，含账号管理',
  运营: '景区库增改、导入、字典、反馈处理、看客户全号',
  顾问: '只看自己的需求、改状态、写跟进；看全号仅限本人负责的单',
};

function fmtTime(s) {
  if (!s) return '—';
  const d = new Date(s);
  if (isNaN(d.getTime())) return '—';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// 一次性密码只在生成的那一刻可见，这里用一个可复制的浮层提示，避免被 toast 一闪而过
function showSecret(title, pwd, tip) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="modal" style="width:440px">
      <div class="modal-head">
        <h3 class="modal-title">${esc(title)}</h3>
        <p class="modal-desc">${esc(tip || '这串密码只显示这一次，关掉就看不到了。')}</p>
      </div>
      <div style="padding:4px 20px 18px">
        <div id="secretBox" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--paper-2);border:1px solid var(--line);border-radius:10px;padding:14px 12px;font-size:18px;letter-spacing:1.5px;text-align:center;user-select:all">${esc(pwd)}</div>
        <div class="card-sub" style="margin-top:10px">对方首次登录后会被要求立即修改密码。</div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-ghost" data-close>关闭</button>
        <button class="btn btn-primary" id="copySecret">复制密码</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.hasAttribute('data-close')) close(); });
  $('#copySecret', overlay).addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(pwd);
      toast('已复制');
    } catch (e) {
      const r = document.createRange();
      r.selectNodeContents($('#secretBox', overlay));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      toast('已选中，按 Cmd+C 复制', 'warn');
    }
  });
}

export default {
  async render(root) {
    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">成员与权限</h1>
        <p class="page-desc">账号由管理员创建并发放一次性密码，不开放自助注册；首次登录强制改密</p>
      </div>
      <div class="right"><button class="btn btn-primary" id="btnAddMember">新增成员</button></div>
    </div>
    <section class="card">
      <div class="toolbar">
        <div class="grow"></div>
        <span class="card-sub" id="mbSummary"></span>
      </div>
      <div class="table-wrap"><table class="table" id="mbTable"></table></div>
    </section>
    <section class="card" style="margin-top:16px">
      <div class="card-head"><h3 class="card-title">角色说明</h3></div>
      <div class="table-wrap"><table class="table">
        <thead><tr><th style="width:120px">角色</th><th>能做什么</th></tr></thead>
        <tbody>
          ${Object.entries(ROLE_DESC).map(([r, d]) => `<tr><td><strong>${r}</strong></td><td class="muted">${d}</td></tr>`).join('')}
        </tbody>
      </table></div>
    </section>`;

    $('#btnAddMember', root).addEventListener('click', () => openCreate(load));
    await load();
  },
};

let cache = [];

async function load() {
  try {
    const res = await api('/api/users');
    cache = res.rows || [];
    renderTable(res.roles || []);
  } catch (e) {
    $('#mbTable').innerHTML = `<tbody><tr><td class="muted">${esc(e.message)}</td></tr></tbody>`;
  }
}

function renderTable(roles) {
  const activeCount = cache.filter((u) => u.active).length;
  $('#mbSummary').textContent = `共 ${cache.length} 个账号 · ${activeCount} 个启用`;

  const rows = cache.map((u) => `
    <tr>
      <td>
        <strong>${esc(u.name)}</strong>
        ${u.must_change_pwd ? '<span class="badge badge-warn" style="margin-left:6px">待改密</span>' : ''}
        ${u.active ? '' : '<span class="badge badge-soft" style="margin-left:6px">已停用</span>'}
      </td>
      <td class="muted">${esc(u.username)}</td>
      <td>
        <select class="filter-input" data-role="${u.id}" style="width:120px">
          ${roles.map((r) => `<option value="${r}"${r === u.role ? ' selected' : ''}>${r}</option>`).join('')}
        </select>
      </td>
      <td class="muted">${fmtTime(u.last_login_at)}</td>
      <td style="text-align:right;white-space:nowrap">
        <button class="btn btn-ghost btn-sm" data-reset="${u.id}" data-name="${esc(u.name)}">重置密码</button>
        <button class="btn btn-ghost btn-sm" data-toggle="${u.id}" data-active="${u.active ? '1' : '0'}">${u.active ? '停用' : '启用'}</button>
      </td>
    </tr>`).join('');

  $('#mbTable').innerHTML = `
    <thead><tr>
      <th>姓名</th><th>登录账号</th><th>角色</th><th>最近登录</th><th></th>
    </tr></thead>
    <tbody>${rows || '<tr><td colspan="5" class="muted">暂无成员</td></tr>'}</tbody>`;

  $$('[data-role]').forEach((sel) => {
    sel.addEventListener('change', async (e) => {
      const id = Number(e.target.dataset.role);
      const role = e.target.value;
      try {
        await api('/api/users/' + id, { method: 'PATCH', body: { role } });
        toast('角色已更新');
        await load();
      } catch (err) {
        toast(err.message, 'err');
        await load();
      }
    });
  });

  $$('[data-reset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.reset);
      const ok = await confirmDialog({
        title: '重置密码？',
        desc: `${btn.dataset.name} 当前的登录状态会立即失效，系统会生成一串新的初始密码。`,
        okText: '重置',
        danger: true,
      });
      if (!ok) return;
      try {
        const res = await api('/api/users/' + id + '/reset', { method: 'POST' });
        showSecret('新的初始密码', res.temp_password, '把下面这串发给对方，他登录后会被要求立即修改。');
        await load();
      } catch (err) {
        toast(err.message, 'err');
      }
    });
  });

  $$('[data-toggle]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.toggle);
      const active = btn.dataset.active === '1';
      if (active) {
        const ok = await confirmDialog({
          title: '停用这个账号？',
          desc: '停用后该账号无法登录，已有的登录状态会在会话到期后失效。',
          okText: '停用',
          danger: true,
        });
        if (!ok) return;
      }
      try {
        await api('/api/users/' + id, { method: 'PATCH', body: { active: !active } });
        toast(active ? '已停用' : '已启用');
        await load();
      } catch (err) {
        toast(err.message, 'err');
      }
    });
  });
}

function openCreate(onDone) {
  const d = drawer({
    title: '新增成员',
    sub: '创建后会生成一次性初始密码，请当面或私聊发给对方',
    width: '460px',
    body: `
      <div class="field">
        <label class="field-label">姓名</label>
        <input class="input" id="nuName" placeholder="如：王雨">
      </div>
      <div class="field">
        <label class="field-label">登录账号</label>
        <input class="input" id="nuUser" placeholder="3-20 位字母/数字，如：wangyu">
        <div class="field-hint">仅支持小写字母、数字、点、下划线</div>
      </div>
      <div class="field">
        <label class="field-label">角色</label>
        <select class="select" id="nuRole">
          <option value="顾问">顾问 · 只跟自己的单</option>
          <option value="运营">运营 · 管景区库与全量需求</option>
          <option value="管理员">管理员 · 全部权限</option>
        </select>
      </div>`,
    foot: '<button class="btn btn-ghost" data-close>取消</button><button class="btn btn-primary" id="nuSubmit">创建并生成密码</button>',
  });

  $('#nuSubmit', d.el).addEventListener('click', async () => {
    const name = $('#nuName', d.el).value.trim();
    const username = $('#nuUser', d.el).value.trim();
    const role = $('#nuRole', d.el).value;
    if (!name || !username) { toast('请填写姓名和账号', 'warn'); return; }
    try {
      const res = await api('/api/users', { method: 'POST', body: { name, username, role } });
      d.close();
      showSecret('成员已创建', res.temp_password, `把下面这串初始密码发给 ${name}，首次登录会强制改密。`);
      if (onDone) await onDone();
    } catch (e) {
      toast(e.message, 'err');
    }
  });
}
