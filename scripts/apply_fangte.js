#!/usr/bin/env node
/**
 * 把 fangte_final.json 推到云库。
 *  · 存量 32 家：文案/玩法/画像/标签直接写；地址/电话/营业时间/坐标/门票只补空
 *  · 新增 12 家：POST 插入（id 1211–1222）
 * 用法：node scripts/apply_fangte.js [--dry]
 */
const fs = require('fs');
const path = require('path');

const DH = path.join(__dirname, '..', 'data-harvest');
const BASE = 'https://mp-api.app.workbuddy.host/.cloud/database/rest/scenic_spots';
const KEY = 'wbpk_pginZrpciCGEaj7IwmxbEq_4y5H5kVFn6pssVM8YDukeheRjHw9ttK3';
const DRY = process.argv.includes('--dry');

const plan = JSON.parse(fs.readFileSync(path.join(DH, 'fangte_final.json'), 'utf8'));
const H = { 'x-wb-webapp-access-key': KEY, 'Content-Type': 'application/json' };

const isBlank = (v) => v === null || v === undefined || v === '';

async function loadCurrent() {
  const r = await fetch(`${BASE}?select=id,name,address,tel,open_time,lng,lat,ticket_min,ticket_max,price_min,price_max&or=(name.like.*%E6%96%B9%E7%89%B9*,name.like.*%E7%86%8A%E5%87%BA%E6%B2%A1*)&order=id.asc`, { headers: H });
  if (!r.ok) throw new Error('读取失败 ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return new Map((await r.json()).map((x) => [x.id, x]));
}

async function patch(id, body) {
  const r = await fetch(`${BASE}?id=eq.${id}`, {
    method: 'PATCH', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`PATCH ${id} 失败 ${r.status} ${(await r.text()).slice(0, 200)}`);
}

async function insert(rows) {
  const r = await fetch(BASE, {
    method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(rows),
  });
  if (!r.ok) throw new Error(`INSERT 失败 ${r.status} ${(await r.text()).slice(0, 300)}`);
}

(async () => {
  const cur = await loadCurrent();
  let touched = 0, filled = { address: 0, tel: 0, open_time: 0, geo: 0, ticket: 0 };

  for (const row of plan.update) {
    const now = cur.get(row.id);
    if (!now) { console.log('跳过（库内已无此记录）', row.id); continue; }

    const body = {
      intro: row.intro,
      highlight: row.highlight,
      capacity_note: row.capacity_note,
      facilities: row.facilities,
      team_projects: row.team_projects,
      tags: row.tags,
      price_min: row.price_min ?? now.price_min,
      price_max: row.price_max ?? now.price_max,
      price_basis: row.price_min == null ? null : 'est',
      price_source: row.price_min == null ? null : 'fangte',
      info_source: row.info_source,
      info_verified_at: row.info_verified_at,
    };
    if (isBlank(body.price_basis)) { delete body.price_basis; delete body.price_source; }

    if (isBlank(now.address) && !isBlank(row.address)) { body.address = row.address; filled.address++; }
    if (isBlank(now.tel) && !isBlank(row.tel)) { body.tel = row.tel; filled.tel++; }
    if (isBlank(now.open_time) && !isBlank(row.open_time)) { body.open_time = row.open_time; filled.open_time++; }
    if (isBlank(now.lng) && !isBlank(row.lng)) {
      body.lng = Number(row.lng); body.lat = Number(row.lat); filled.geo++;
    }
    if (isBlank(now.ticket_min) && !isBlank(row.ticket_min)) {
      body.ticket_min = row.ticket_min; body.ticket_max = row.ticket_max;
      body.ticket_note = row.ticket_note; filled.ticket++;
    }

    if (DRY) {
      console.log(`[dry] ${row.id} ${now.name} 补: ${Object.keys(body).filter((k) => !['intro','highlight','capacity_note','facilities','team_projects','tags','info_source','info_verified_at'].includes(k)).join(',') || '仅文案'}`);
    } else {
      await patch(row.id, body);
    }
    touched++;
  }

  if (DRY) {
    console.log(`\n将更新 ${touched} 条，新增 ${plan.insert.length} 条`);
    console.log('补空统计', filled);
    console.log('新增清单：', plan.insert.map((r) => `${r.id} ${r.name}`).join(' / '));
    return;
  }

  await insert(plan.insert);
  console.log(`更新 ${touched} 条，新增 ${plan.insert.length} 条；补空：`, filled);
})().catch((e) => { console.error('失败：', e.message); process.exit(1); });
