import { $, $$, api, esc, fmt, icon, toast, confirmDialog } from '../core.js';

export default {
  async render(root) {
    const { dict, counts } = await api('/api/dict');
    const standard = dict.standard.map((s) => ({ name: s, count: counts[s] || 0, alias: [] }));
    const aliases = Object.entries(dict.aliases).map(([from, to]) => ({ from, to, count: counts[from] || 0 })).filter((a) => a.count > 0);
    const unknown = Object.keys(counts).filter((c) => !dict.standard.includes(c) && !(c in dict.aliases)).map((c) => ({ from: c, to: '', count: counts[c] }));

    const tailCount = aliases.reduce((a, x) => a + x.count, 0) + unknown.reduce((a, x) => a + x.count, 0);

    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">品类字典</h1>
        <p class="page-desc">当前 ${Object.keys(counts).length} 种写法，其中 ${aliases.length + unknown.length} 种属于需要归并的细分写法</p>
      </div>
    </div>

    ${tailCount ? `<div style="display:flex;gap:12px;align-items:center;padding:14px 18px;border-radius:12px;background:var(--warn-bg);border:1px solid #EEDDB4;margin-bottom:16px">
      <div style="width:30px;height:30px;border-radius:9px;background:#fff;display:grid;place-items:center;color:var(--warn)">${icon('alert', 16)}</div>
      <div style="font-size:12.8px;color:#7A5716;flex:1">
        <b>${aliases.length + unknown.length} 个非标准品类，共 ${tailCount} 家景区。</b>
        这些写法会直接出现在小程序的品类筛选里，客户面对几十个选项反而选不出来。归并后选项收敛，前端无需改代码。
      </div>
    </div>` : ''}

    <div class="grid grid-main">
      <section class="card">
        <div class="card-head"><h2 class="card-title">待归并写法</h2><span class="card-sub">按影响面排序</span></div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>现有写法</th><th class="right">景区数</th><th>建议归并到</th><th class="right">操作</th></tr></thead>
            <tbody>
              ${[...aliases, ...unknown].sort((a, b) => b.count - a.count).map((a) => `
                <tr style="cursor:default">
                  <td><div class="cell-main">${esc(a.from)}</div></td>
                  <td class="right num">${a.count}</td>
                  <td>${a.to ? `<span class="badge badge-green">${esc(a.to)}</span>` : '<span class="badge badge-soft">未映射</span>'}</td>
                  <td class="right">
                    ${a.to
                      ? `<button class="btn btn-sm" data-merge="${esc(a.from)}" data-to="${esc(a.to)}">归并</button>`
                      : `<button class="btn btn-sm" data-pick="${esc(a.from)}">指定</button>`}
                  </td>
                </tr>`).join('') || '<tr><td colspan="4"><div class="empty"><div class="empty-title">品类已全部归并到标准类</div></div></td></tr>'}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2 class="card-title">标准品类</h2><span class="card-sub">${standard.length} 类</span></div>
        <div class="card-pad" style="padding-top:8px;max-height:520px;overflow:auto">
          ${standard.sort((a, b) => b.count - a.count).map((s) => `
            <div style="display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid #F3F0E8">
              <span style="font-size:12.5px;color:var(--ink-2);flex:1">${esc(s.name)}</span>
              <span class="num" style="font-size:12px;color:var(--muted)">${s.count}</span>
            </div>`).join('')}
        </div>
      </section>
    </div>`;

    $$('[data-merge]', root).forEach((b) => b.addEventListener('click', () => merge(b.dataset.merge, b.dataset.to)));
    $$('[data-pick]', root).forEach((b) => b.addEventListener('click', async () => {
      const to = await confirmDialog({
        title: `把「${b.dataset.pick}」归并到`,
        desc: `请填写标准品类名称，可选：${dict.standard.slice(0, 8).join(' / ')} 等`,
        okText: '归并',
        input: { label: '目标品类', placeholder: '自然风景区' },
      });
      if (!to) return;
      merge(b.dataset.pick, to);
    }));
  },
};

async function merge(from, to) {
  const ok = await confirmDialog({
    title: '确认归并品类',
    desc: `将把「${from}」下的全部景区改为「${to}」。原写法会保留在 category_original 字段，可追溯。`,
    okText: '确认归并',
  });
  if (!ok) return;
  const r = await api('/api/dict/merge', { body: { from, to } });
  toast(`已归并 ${r.changed} 家景区`);
  const root = document.querySelector('#view');
  root.innerHTML = '';
  (await import('./dict.js')).default.render(root);
}
