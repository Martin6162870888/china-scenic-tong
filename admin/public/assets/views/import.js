import { $, $$, api, esc, fmt, icon, toast } from '../core.js';

let parsed = [];
let report = null;

export default {
  async render(root) {
    const batches = await api('/api/import/batches');
    root.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">批量导入</h1>
        <p class="page-desc">支持 CSV / Excel 导出的文本，导入前会先跑一遍去重与校验，确认后才写库</p>
      </div>
      <div class="page-actions">
        <button class="btn" id="btnTemplate">${icon('file')}下载模板</button>
      </div>
    </div>

    <div class="grid grid-main" style="align-items:start">
      <section class="card">
        <div class="card-head"><h2 class="card-title">1 · 选择数据</h2>
          <div class="right"><span class="card-sub">列顺序：名称, 省份, 城市, 品类</span></div>
        </div>
        <div class="card-pad">
          <div id="dropzone" style="border:1.5px dashed var(--line-2);border-radius:12px;padding:26px;text-align:center;background:var(--paper-2);cursor:pointer;transition:border-color .15s,background .15s">
            <div style="width:40px;height:40px;margin:0 auto 10px;border-radius:12px;background:#fff;border:1px solid var(--line);display:grid;place-items:center;color:var(--muted)">${icon('upload', 18)}</div>
            <div style="font-size:13px;font-weight:500">拖入 CSV 文件，或点击选择</div>
            <div style="font-size:11.5px;color:var(--muted-2);margin-top:4px">单次上限 2000 行，首行可为表头</div>
            <input type="file" id="fileInput" accept=".csv,.txt" style="display:none">
          </div>

          <div style="display:flex;align-items:center;gap:10px;margin:16px 0 10px">
            <div style="flex:1;height:1px;background:var(--line)"></div><span style="font-size:11.5px;color:var(--muted-2)">或直接粘贴</span><div style="flex:1;height:1px;background:var(--line)"></div>
          </div>
          <textarea class="form-control" id="pasteArea" rows="6" placeholder="黄山,安徽,黄山,自然风景区&#10;西湖,浙江,杭州,自然风景区"></textarea>
          <div style="display:flex;gap:9px;margin-top:10px">
            <button class="btn btn-primary" id="btnPreview">${icon('search')}解析并预检</button>
            <button class="btn btn-ghost" id="btnClear">清空</button>
            <span style="margin-left:auto;font-size:12px;color:var(--muted-2)" id="parseHint"></span>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2 class="card-title">导入规则</h2></div>
        <div class="card-pad" style="font-size:12.5px;line-height:1.9;color:var(--ink-2)">
          <p style="margin:0 0 10px">写入前会做三级查重，与手工新增同一套规则：</p>
          <div style="display:flex;flex-direction:column;gap:8px">
            ${[
              ['精确同名', '同省已存在完全同名 → 自动跳过'],
              ['归一化同名', '去掉「景区／风景名胜区」等后缀后相同 → 自动跳过'],
              ['疑似重复', '名称相近（相似度 ≥55%）→ 默认跳过，可手动放开'],
            ].map(([t, d]) => `<div style="display:flex;gap:9px">
              <span class="badge badge-soft" style="flex:none">${t}</span>
              <span style="color:var(--muted);font-size:12px">${d}</span>
            </div>`).join('')}
          </div>
          <p style="margin:14px 0 0;padding-top:12px;border-top:1px dashed var(--line);color:var(--muted-2);font-size:12px">
            导入生成一个批次，可在下方「导入历史」查看每次结果；新增记录状态为「待核实」，不会自动上线。
          </p>
        </div>
      </section>
    </div>

    <div id="reportZone" style="margin-top:16px"></div>

    <section class="card" style="margin-top:16px">
      <div class="card-head"><h2 class="card-title">导入历史</h2><span class="card-sub">${batches.rows.length} 个批次</span></div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>批次</th><th>文件</th><th class="right">总行数</th><th class="right">新增</th><th class="right">跳过</th><th class="right">失败</th><th>操作人</th><th class="right">时间</th></tr></thead>
          <tbody>
            ${batches.rows.length ? batches.rows.map((b) => `
              <tr style="cursor:default">
                <td class="cell-mono">${esc(b.id)}</td>
                <td>${esc(b.filename)}</td>
                <td class="right num">${b.total}</td>
                <td class="right num"><b style="color:var(--ok)">${b.created}</b></td>
                <td class="right num" style="color:var(--muted)">${b.skipped}</td>
                <td class="right num" style="color:${b.rejected ? 'var(--danger)' : 'var(--muted)'}">${b.rejected}</td>
                <td>${esc(b.operator)}</td>
                <td class="right" style="font-size:11.5px;color:var(--muted-2)">${fmt.datetime(b.at)}</td>
              </tr>`).join('') : `<tr><td colspan="8"><div class="empty">
                <div class="empty-icon">${icon('file', 20)}</div>
                <div class="empty-title">还没有导入记录</div>
                <div class="empty-desc">上面粘一份名单试试，预检不会写库。</div>
              </div></td></tr>`}
          </tbody>
        </table>
      </div>
    </section>`;

    bind(root);
  },
};

function bind(root) {
  const fileInput = $('#fileInput', root);
  const dz = $('#dropzone', root);
  dz.addEventListener('click', () => fileInput.click());
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.style.borderColor = 'var(--green-600)'; dz.style.background = 'var(--green-50)'; });
  dz.addEventListener('dragleave', () => { dz.style.borderColor = 'var(--line-2)'; dz.style.background = 'var(--paper-2)'; });
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.style.borderColor = 'var(--line-2)';
    dz.style.background = 'var(--paper-2)';
    if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener('change', () => { if (fileInput.files[0]) readFile(fileInput.files[0]); });

  $('#btnTemplate', root).addEventListener('click', () => {
    const csv = '\ufeff景区名称,省份,城市,品类\n示例景区甲,浙江,杭州,自然风景区\n示例景区乙,江苏,苏州,主题乐园\n';
    const a = document.createElement('a');
    a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    a.download = '景区导入模板.csv';
    a.click();
  });

  $('#btnPreview', root).addEventListener('click', async (e) => {
    const text = $('#pasteArea', root).value.trim();
    if (!text) { toast('请先粘贴数据或选择文件', 'warn'); return; }
    parsed = parseCsv(text);
    if (!parsed.length) { toast('没有解析到有效行', 'warn'); return; }
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = '预检中…';
    try {
      report = await api('/api/import/preview', { body: { rows: parsed } });
      renderReport(root);
    } catch (err) { toast(err.message, 'err'); }
    e.currentTarget.disabled = false;
    e.currentTarget.innerHTML = `${icon('search')}解析并预检`;
  });

  $('#btnClear', root).addEventListener('click', () => {
    $('#pasteArea', root).value = '';
    parsed = []; report = null;
    $('#reportZone', root).innerHTML = '';
    $('#parseHint', root).textContent = '';
  });
}

function readFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    $('#pasteArea').value = String(reader.result).slice(0, 200000);
    $('#parseHint').textContent = `已读入 ${file.name}`;
    toast('文件已读入，点「解析并预检」继续');
  };
  reader.readAsText(file, 'utf-8');
}

function parseCsv(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return [];
  const delim = (lines[0].split('\t').length > lines[0].split(',').length) ? '\t' : ',';
  const rows = [];
  lines.forEach((line, i) => {
    const cells = line.split(delim).map((c) => c.trim().replace(/^"|"$/g, ''));
    // 只把真正的表头行当表头：名称里带「景区」二字的数据行不能被误判
    const HEADERS = ['景区名称', '名称', '景区', 'name', '景点名称', '景点'];
    if (i === 0 && HEADERS.includes((cells[0] || '').trim().toLowerCase())) return;
    // 名称缺失的行也要保留，交给预检报「格式错误」，不能在解析阶段静默丢弃
    rows.push({ name: cells[0] || '', province: cells[1] || '', city: cells[2] || cells[1] || '', category: cells[3] || '自然风景区' });
  });
  return rows;
}

function renderReport(root) {
  const r = report;
  const box = $('#reportZone', root);
  const ok = r.ok.length;
  const dup = r.duplicate.length;
  const sus = r.suspect.length;
  const bad = r.invalid.length;

  box.innerHTML = `
  <section class="card fade-in">
    <div class="card-head">
      <h2 class="card-title">2 · 预检报告</h2>
      <span class="card-sub">共 ${r.total} 行，尚未写入数据库</span>
      <div class="right">
        <label class="switch-row" style="font-size:12px"><span class="switch on" id="swSkip"></span>跳过重复</label>
        <label class="switch-row" style="font-size:12px;margin-left:8px"><span class="switch" id="swSuspect"></span>包含疑似重复</label>
        <button class="btn btn-primary" id="btnCommit" style="margin-left:6px">${icon('check')}确认导入 ${ok} 条</button>
      </div>
    </div>
    <div class="card-pad">
      <div class="grid grid-4" style="margin-bottom:14px">
        ${statChip('可新增', ok, 'ok')}
        ${statChip('完全重复', dup, dup ? 'muted' : 'ok')}
        ${statChip('疑似重复', sus, sus ? 'warn' : 'ok')}
        ${statChip('格式错误', bad, bad ? 'bad' : 'ok')}
      </div>

      <div class="table-wrap" style="border:1px solid var(--line);border-radius:10px;max-height:380px">
        <table class="table">
          <thead><tr><th style="width:56px">行号</th><th>景区</th><th>省份</th><th>城市</th><th>处理</th><th>说明</th></tr></thead>
          <tbody>
            ${[...r.ok.map((x) => ({ ...x, tag: 'ok' })),
               ...r.suspect.map((x) => ({ ...x, tag: 'suspect' })),
               ...r.duplicate.map((x) => ({ ...x, tag: 'duplicate' })),
               ...r.invalid.map((x) => ({ ...x, tag: 'invalid', province: '', city: '' }))]
              .sort((a, b) => a.line - b.line)
              .map((x) => `
                <tr style="cursor:default">
                  <td class="cell-mono">${x.line}</td>
                  <td><div class="cell-main">${esc(x.name || '—')}</div></td>
                  <td>${esc(x.province || '—')}</td>
                  <td>${esc(x.city || '—')}</td>
                  <td>${x.tag === 'ok' ? '<span class="badge badge-green">新增</span>'
                    : x.tag === 'suspect' ? '<span class="badge badge-warn">疑似重复</span>'
                    : x.tag === 'duplicate' ? '<span class="badge badge-soft">跳过</span>'
                    : '<span class="badge badge-danger">错误</span>'}</td>
                  <td style="font-size:11.5px;color:var(--muted)">${esc(x.reason || (x.hits && x.hits.length ? '库内已有：' + x.hits.join('、') : '字段完整'))}</td>
                </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  </section>`;

  let acceptSuspect = false;
  let skipDuplicates = true;

  $('#swSkip', box).addEventListener('click', (e) => {
    skipDuplicates = !skipDuplicates;
    e.currentTarget.classList.toggle('on', skipDuplicates);
  });
  $('#swSuspect', box).addEventListener('click', (e) => {
    acceptSuspect = !acceptSuspect;
    e.currentTarget.classList.toggle('on', acceptSuspect);
    $('#btnCommit', box).innerHTML = `${icon('check')}确认导入 ${ok + (acceptSuspect ? sus : 0)} 条`;
  });

  $('#btnCommit', box).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = '写入中…';
    try {
      const rows = [...r.ok, ...(acceptSuspect ? r.suspect : [])];
      const res = await api('/api/import/commit', {
        body: { rows, skipDuplicates, acceptSuspect, filename: '粘贴导入 ' + parsed.length + ' 行' },
      });
      toast(`导入完成：新增 ${res.batch.created} 条，跳过 ${res.batch.skipped} 条`);
      box.innerHTML = `<section class="card fade-in"><div class="card-pad" style="text-align:center;padding:36px">
        <div style="width:52px;height:52px;margin:0 auto 14px;border-radius:16px;background:var(--ok-bg);display:grid;place-items:center;color:var(--ok)">${icon('check', 24)}</div>
        <div style="font-size:16px;font-weight:600">导入完成</div>
        <div style="font-size:13px;color:var(--muted);margin-top:6px">批次 ${esc(res.batch.id)} · 新增 <b>${res.batch.created}</b> 条 · 跳过 ${res.batch.skipped} 条 · 失败 ${res.batch.rejected} 条</div>
        <div style="margin-top:16px;display:flex;gap:9px;justify-content:center">
          <button class="btn" id="again">再导一批</button>
          <button class="btn btn-primary" id="goList">去景区库查看</button>
        </div>
      </div></section>`;
      $('#again', box).addEventListener('click', () => { location.reload(); });
      $('#goList', box).addEventListener('click', () => { location.hash = '#/scenics'; });
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false;
      btn.innerHTML = `${icon('check')}确认导入`;
    }
  });
}

function statChip(label, value, tone) {
  const color = { ok: 'var(--ok)', muted: 'var(--muted)', warn: 'var(--warn)', bad: 'var(--danger)' }[tone];
  const bg = { ok: 'var(--ok-bg)', muted: 'var(--paper-2)', warn: 'var(--warn-bg)', bad: 'var(--danger-bg)' }[tone];
  return `<div style="padding:12px 14px;border-radius:11px;background:${bg};border:1px solid var(--line)">
    <div style="font-size:11.5px;color:var(--muted)">${label}</div>
    <div class="num" style="font-size:24px;font-weight:600;color:${color};line-height:1.2">${value}</div>
  </div>`;
}
