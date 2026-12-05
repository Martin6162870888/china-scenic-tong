import { $, $$, api, esc, fmt, icon, toast, drawer, donut } from '../core.js';

const FIELD_HINT = {
  level: '5A / 4A 等级，取文旅部名单',
  category: '标准品类，影响客户筛选',
  city: '城市，影响区域归属与搜索',
  fit: '建议接待人数区间',
  ticket: '门票价，留空与 0 含义不同',
  capacity: '是否具备会议条件，客户按人数筛的核心字段',
  cover: '封面图，影响列表首屏观感',
  intro: '简介，详情页正文',
  transport: '交通说明，顾问报价要用',
};

export default {
  async render(root) {
    const h = await api('/api/health');
    const avg = Math.round(h.fields.reduce((a, f) => a + (f.filled / f.total) * f.weight, 0) / 100 * (100 / 100));
    const weighted = Math.round(h.fields.reduce((a, f) => a + (f.filled / f.total) * f.weight, 0));
    const full = h.fields.filter((f) => f.filled / f.total >= 0.8).length;

    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">数据健康度</h1>
        <p class="page-desc">按字段与区域穿透，找出最该补的那一批景区</p>
      </div>
    </div>

    <div class="grid grid-4" style="margin-bottom:16px">
      <div class="stat">
        <div class="stat-label">景区总数</div>
        <div class="stat-value num">${fmt.num(h.total)}<small>家</small></div>
        <div class="stat-foot">其中 ${h.verified} 家完成人工核实</div>
      </div>
      <div class="stat">
        <div class="stat-label">字段覆盖得分</div>
        <div class="stat-value num">${weighted}<small>分</small></div>
        <div class="stat-foot">按各字段覆盖率加权，满分 100</div>
      </div>
      <div class="stat">
        <div class="stat-label">达标字段</div>
        <div class="stat-value num">${full}<small>/ ${h.fields.length}</small></div>
        <div class="stat-foot">覆盖率达 80% 的字段</div>
      </div>
      <div class="stat">
        <div class="stat-label">最缺的字段</div>
        <div class="stat-value" style="font-size:20px;line-height:1.6">${esc(weakest(h).label)}</div>
        <div class="stat-foot">仅 ${pct(weakest(h))} 有值</div>
      </div>
    </div>

    <section class="card" style="margin-bottom:16px">
      <div class="card-head">
        <h2 class="card-title">区域 × 字段 完整度矩阵</h2>
        <span class="card-sub">点击格子查看待补清单</span>
      </div>
      <div class="card-pad">
        <table class="heat">
          <thead>
            <tr><th class="row-h" style="text-align:left">区域</th>
              ${h.fields.map((f) => `<th>${esc(f.label)}</th>`).join('')}
              <th>景区数</th>
            </tr>
          </thead>
          <tbody>
            ${h.matrix.map((row) => `
              <tr>
                <th class="row-h">${esc(row.cluster)}</th>
                ${h.fields.map((f) => {
                  const v = row.cells[f.key];
                  return `<td data-cell="${esc(row.cluster)}|${f.key}" style="background:${heatColor(v)};color:${v >= 45 ? '#14402F' : '#5A4630'}">${v}%</td>`;
                }).join('')}
                <td style="background:transparent;color:var(--muted);cursor:default">${fmt.num(row.total)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
        <div class="legend" style="margin-top:12px">
          <span><i style="background:#DCE9E2"></i>≥80% 良好</span>
          <span><i style="background:#F3EAD3"></i>50-79% 一般</span>
          <span><i style="background:#F7E2CE"></i>20-49% 偏弱</span>
          <span><i style="background:#F3D6CF"></i>&lt;20% 缺失</span>
        </div>
      </div>
    </section>

    <div class="grid grid-main">
      <section class="card">
        <div class="card-head"><h2 class="card-title">字段明细</h2><span class="card-sub">按缺口排序</span></div>
        <div class="card-pad" style="padding-top:6px">
          ${h.fields.slice().sort((a, b) => (a.filled / a.total) - (b.filled / b.total)).map((f) => {
            const p = Math.round((f.filled / f.total) * 100);
            const miss = f.total - f.filled;
            return `<div style="display:flex;align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid #F2EFE7">
              <div style="width:96px;flex:none">
                <div style="font-size:12.5px;color:var(--ink-2)">${esc(f.label)}</div>
                <div style="font-size:11px;color:var(--muted-2)">权重 ${f.weight}</div>
              </div>
              <div style="flex:1">
                <div class="progress ${p >= 80 ? '' : p >= 50 ? 'warn' : 'bad'}"><i style="width:${p}%"></i></div>
                <div style="font-size:11px;color:var(--muted-2);margin-top:4px">${esc(FIELD_HINT[f.key] || '')}</div>
              </div>
              <div class="num" style="width:52px;text-align:right;font-size:12.5px">${p}%</div>
              <button class="btn btn-sm" data-miss="${f.key}" ${miss ? '' : 'disabled'}>缺 ${miss}</button>
            </div>`;
          }).join('')}
        </div>
      </section>

      <div style="display:flex;flex-direction:column;gap:16px">
        <section class="card">
          <div class="card-head"><h2 class="card-title">品类分布</h2>
            <div class="right"><button class="btn btn-sm btn-ghost" id="toDict">品类治理${icon('chevronRight', 13)}</button></div>
          </div>
          <div class="card-pad">
            ${(() => {
              const total = h.categories.reduce((a, c) => a + c.count, 0);
              const top = h.categories.slice(0, 6);
              const tail = h.categories.length - top.length;
              const tailCount = h.categories.slice(6).reduce((a, c) => a + c.count, 0);
              return `${top.map((c) => `
                <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
                  <span style="font-size:12px;color:var(--ink-2);width:78px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.name)}</span>
                  <div style="flex:1;height:7px;background:#EFEBE1;border-radius:6px;overflow:hidden">
                    <div style="width:${Math.round((c.count / total) * 100)}%;height:100%;background:var(--green-500);border-radius:6px"></div>
                  </div>
                  <span class="num" style="font-size:11.5px;color:var(--muted);width:36px;text-align:right">${c.count}</span>
                </div>`).join('')}
                <div style="margin-top:10px;padding:10px 12px;border-radius:9px;background:var(--warn-bg);font-size:12px;color:#7A5716">
                  另有 <b>${tail}</b> 个长尾品类，共 ${tailCount} 家景区。写法不统一会让客户筛选列表变长，建议归并到标准品类。
                </div>`;
            })()}
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2 class="card-title">补录建议</h2></div>
          <div class="card-pad" style="font-size:12.8px;line-height:1.85;color:var(--ink-2)">
            <p style="margin:0 0 8px">优先补 <b>接待能力</b>：它是客户按「200 人」「500 人」筛选时唯一能用的字段，目前 ${pct(weakest(h))} 有值。</p>
            <p style="margin:0 0 8px">其次补 <b>门票价</b>与<b>城市</b>：顾问报价和区域归属都依赖这两项。</p>
            <p style="margin:0">按每家 30 秒估算，一人一天可补 80 家。先把长三角与京津冀做完，这两个区域客户最集中。</p>
          </div>
        </section>
      </div>
    </div>`;

    $$('[data-cell]', root).forEach((td) => td.addEventListener('click', () => {
      const [cluster, field] = td.dataset.cell.split('|');
      openMissing(cluster, field);
    }));
    $$('[data-miss]', root).forEach((b) => b.addEventListener('click', () => openMissing('', b.dataset.miss)));
    $('#toDict', root).addEventListener('click', () => { location.hash = '#/dict'; });
  },
};

function weakest(h) {
  return h.fields.slice().sort((a, b) => (a.filled / a.total) - (b.filled / b.total))[0];
}
function pct(f) { return Math.round((f.filled / f.total) * 100); }

function heatColor(v) {
  if (v >= 80) return '#DCE9E2';
  if (v >= 50) return '#F3EAD3';
  if (v >= 20) return '#F7E2CE';
  return '#F3D6CF';
}

async function openMissing(cluster, field) {
  const label = { level: '景区等级', category: '品类', city: '城市', fit: '人数区间', ticket: '门票价', capacity: '接待能力', cover: '封面图', intro: '简介', transport: '交通' }[field] || field;
  const p = new URLSearchParams({ missing: field, page: 1, size: 20 });
  if (cluster) p.set('cluster', cluster);
  const data = await api('/api/scenics?' + p.toString());

  const d = drawer({
    title: `待补：${label}`,
    sub: `${cluster || '全部区域'} · 共 ${data.total} 家缺这一项`,
    body: `
      <div style="font-size:12.5px;color:var(--muted);margin-bottom:12px">点击任一条直接打开编辑，填完保存会自动跳到下一条建议。</div>
      <div class="row-list" style="background:#fff;border:1px solid var(--line);border-radius:12px">
        ${data.rows.map((s) => `
          <div class="row-item" data-open="${s.id}">
            <div class="grow">
              <div class="t">${esc(s.name)}</div>
              <div class="m">${esc(s.city)} · ${esc(s.category)} · 完整度 ${s.completeness}</div>
            </div>
            <span class="badge badge-soft">去补</span>
          </div>`).join('')}
      </div>`,
    foot: `<button class="btn" data-c>关闭</button>
      <div class="right"><button class="btn btn-primary" id="makeTask">${icon('plus')}生成补录任务</button></div>`,
  });

  d.body.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', () => {
    d.close();
    sessionStorage.setItem('fillField', field);
    sessionStorage.setItem('fillCluster', cluster || '');
    location.hash = '#/fill';
  }));
  d.el.querySelector('[data-c]').addEventListener('click', d.close);
  d.el.querySelector('#makeTask').addEventListener('click', async () => {
    await api('/api/tasks', { body: { field: label, cluster: cluster || '全部', count: data.total } });
    toast('已生成补录任务，可在工作台待办查看');
    d.close();
  });
}
