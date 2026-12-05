import { $, $$, api, esc, fmt, icon } from '../core.js';

const MATRIX = [
  ['景区查看', '全部', '全部', '全部', '全部', '全部'],
  ['景区新增 / 编辑', '✓', '✓', '✓', '✗', '✗'],
  ['批量导入', '✓', '✓', '✓', '✗', '✗'],
  ['批量改标 / 下线', '✓', '✓', '✓', '✗', '✗'],
  ['品类字典维护', '✓', '✗', '✓', '✗', '✗'],
  ['查看完整手机号', '✓', '✗', '✓', '✗', '仅自己名下'],
  ['需求分配', '✓', '✗', '✓', '✗', '✗'],
  ['跟进与报价', '✓', '✗', '—', '✓', '✓'],
  ['反馈处理', '✓', '✓', '✓', '✗', '✓'],
  ['操作日志', '✓', '✗', '✓', '✗', '✓'],
];

export default {
  async render(root) {
    const { rows } = await api('/api/users');
    const o = await api('/api/overview');

    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">设置</h1>
        <p class="page-desc">账号、角色与数据来源说明</p>
      </div>
    </div>

    <div class="grid grid-main">
      <section class="card">
        <div class="card-head"><h2 class="card-title">账号</h2><span class="card-sub">${rows.length} 个</span>
          <div class="right"><span class="badge badge-soft">本期由管理员线下开通</span></div>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>姓名</th><th>账号</th><th>角色</th><th>状态</th></tr></thead>
            <tbody>
              ${rows.map((u) => `<tr style="cursor:default">
                <td><div class="cell-main"><span class="avatar" style="width:24px;height:24px;font-size:11px">${esc(u.name.slice(0, 1))}</span>${esc(u.name)}</div></td>
                <td class="cell-mono">${esc(u.username)}</td>
                <td><span class="badge badge-soft">${esc(u.role)}</span></td>
                <td>${u.active ? '<span class="badge badge-green">启用</span>' : '<span class="badge badge-soft">停用</span>'}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2 class="card-title">数据来源</h2></div>
        <div class="card-pad" style="font-size:12.8px;line-height:1.9;color:var(--ink-2)">
          <p style="margin:0 0 10px">本后台是独立库，与小程序线上库<b>同源不同库</b>：</p>
          <div class="kv" style="grid-template-columns:104px 1fr">
            <dt>景区数据</dt><dd>${fmt.num(o.scenics.total)} 家，由三批历史入库名单 + 36 条人工核实样本合并去重生成</dd>
            <dt>需求数据</dt><dd>${o.leads.total} 条，来自小程序真实提交</dd>
            <dt>差异说明</dt><dd>线上库 1202 家，此处 1205 家，差 3 家源于去重口径（本地包含判定阈值 3 字）</dd>
            <dt>同步方式</dt><dd>当前为一次性导入；后续接同步任务或由运营在后台维护</dd>
          </div>
        </div>
      </section>
    </div>

    <section class="card" style="margin-top:16px">
      <div class="card-head"><h2 class="card-title">角色权限</h2><span class="card-sub">按 PRD 第二章定义</span></div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>功能</th><th>超级管理员</th><th>数据运营</th><th>数据主管</th><th>销售主管</th><th>会务顾问</th></tr></thead>
          <tbody>
            ${MATRIX.map((r) => `<tr style="cursor:default">
              <td style="color:var(--ink-2)">${esc(r[0])}</td>
              ${r.slice(1).map((c) => `<td style="font-size:12px;color:${c === '✓' ? 'var(--ok)' : c === '✗' ? 'var(--muted-2)' : 'var(--muted)'}">${esc(c)}</td>`).join('')}
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card" style="margin-top:16px">
      <div class="card-head"><h2 class="card-title">关于</h2></div>
      <div class="card-pad" style="font-size:12.5px;color:var(--muted);line-height:1.9">
        China景区游玩通 · 运营后台 V1.0 · 对应 PRD 第十一章 P0 范围。<br>
        存储为服务端 JSON，接口层已按仓储模式隔离（load / save 两个函数），换 PostgreSQL 时只替换存储层，路由与业务规则不动。<br>
        密码使用 scrypt 加盐哈希，会话 8 小时过期，敏感字段查看与全部导出均记入操作日志。
      </div>
    </section>`;
  },
};
