'use strict';

/**
 * 云库 → 本地 store 的线索同步
 *
 * 背景：运营后台是本地 JSON 存储，而用户在小程序里提交的需求写的是云数据库。
 * 不同步的话，后台看到的永远是快照，新需求不会出现。
 *
 * 设计要点：
 * 1. 云线索的本地 id = CLOUD_ID_BASE + 云端 id，避开本地自增 id 空间，
 *    也避免云端 id=1 撞上本地种子数据的 id=1。
 * 2. 内容字段以云端为准（云端是提交源头），运营字段（owner/status/followups/intent）
 *    以本地为准，除非本地状态还停留在 new —— 那种情况跟随云端。
 * 3. 只读云库，不回写。运营动作仍然只落在本地 store。
 */

const CLOUD_ID_BASE = 100000;
const INTERVAL_MS = 5 * 60 * 1000;

const ENDPOINT = process.env.CLOUD_ENDPOINT || 'https://mp-api.app.workbuddy.host';
const KEY = process.env.CLOUD_KEY || 'wbpk_pginZrpciCGEaj7IwmxbEq_4y5H5kVFn6pssVM8YDukeheRjHw9ttK3';

const LEAD_FIELDS = [
  'id', 'contact_name', 'contact_phone', 'company', 'people_count', 'days',
  'budget', 'travel_month', 'activity_type', 'city_from', 'scenic_id',
  'scenic_name', 'need_hotel', 'need_meal', 'need_bus', 'need_coach',
  'note', 'status', 'created_at',
].join(',');

// 本地已经进入人工流程的状态，同步时不允许被云端覆盖
const LOCAL_OWNED = new Set(['assigned', 'contacted', 'quoted', 'won', 'lost', 'invalid']);

async function restGet(table, query) {
  const u = `${ENDPOINT}/.cloud/database/rest/${table}?${query}`;
  const res = await fetch(u, {
    headers: {
      'x-wb-webapp-access-key': KEY,
      accept: 'application/json',
    },
  });
  if (!res.ok) throw new Error(`云端 ${table} 读取失败 HTTP ${res.status}`);
  return res.json();
}

async function fetchAllLeads() {
  const out = [];
  const page = 500;
  for (let offset = 0; offset < 20000; offset += page) {
    const rows = await restGet(
      'leads',
      `select=${LEAD_FIELDS}&order=id.asc&limit=${page}&offset=${offset}`
    );
    if (!Array.isArray(rows) || !rows.length) break;
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out;
}

function mergeLeads(DB, rows) {
  let added = 0;
  let updated = 0;

  const key = (l) => String(l.contact_phone || '') + '|' + String(l.created_at || '').slice(0, 16);
  const cloudKeys = new Set(rows.map(key));

  rows.forEach((r) => {
    const cid = Number(r.id);
    if (!Number.isFinite(cid)) return;
    const lid = CLOUD_ID_BASE + cid;
    let cur = DB.leads.find((l) => Number(l.id) === lid);

    if (!cur) {
      cur = {
        id: lid,
        cloud_id: cid,
        origin: 'cloud',
        owner: null,
        intent: null,
        first_response_at: null,
        followups: [],
      };
      DB.leads.push(cur);
      added += 1;
    } else {
      updated += 1;
    }

    // 内容字段：云端为准（status 单独处理）
    Object.keys(r).forEach((k) => {
      if (k === 'id' || k === 'status') return;
      cur[k] = r[k];
    });

    const localStatus = cur.status;
    if (!LOCAL_OWNED.has(localStatus)) {
      cur.status = r.status || 'new';
    }
  });

  // 早期种子数据里有 7 条与云端同一条记录（同手机号同一分钟），
  // 保留会出现「同一个人两条需求」，这里按 手机号+分钟 去重，只留云端那条。
  const before = DB.leads.length;
  DB.leads = DB.leads.filter((l) => l.cloud_id || !cloudKeys.has(key(l)));
  const pruned = before - DB.leads.length;

  return { added, updated, pruned };
}

function startCloudSync(opts) {
  const getDB = opts.getDB;
  const save = opts.save || (() => {});
  let running = false;

  async function once(reason) {
    if (running) return { skipped: true };
    running = true;
    try {
      const DB = getDB();
      if (!DB) return { skipped: true };
      const rows = await fetchAllLeads();
      const { added, updated, pruned } = mergeLeads(DB, rows);
      if (added || updated || pruned) {
        save();
        console.log(`[cloud-sync] ${reason} 新增 ${added} · 更新 ${updated} · 去重 ${pruned} · 云端共 ${rows.length} 条`);
      }
      return { ok: true, added, updated, pruned, total: rows.length };
    } catch (e) {
      console.error('[cloud-sync] 失败：', e.message);
      return { ok: false, error: e.message };
    } finally {
      running = false;
    }
  }

  setTimeout(() => once('启动'), 3000);
  const timer = setInterval(() => once('定时'), INTERVAL_MS);
  if (timer.unref) timer.unref();

  return { once };
}

module.exports = { startCloudSync, CLOUD_ID_BASE };
