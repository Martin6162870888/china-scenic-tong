#!/usr/bin/env node
/**
 * 把云库（小程序线上库）的景区数据同步进运营后台。
 *
 * 做两件事：
 *   1. 只读拉取云库 scenic_spots 全量；
 *   2. 带着登录态 POST 到后台 /api/sync，由后台按「省份 + 归一化名称」做 upsert。
 *
 * 后台不会用空值覆盖已有的人工补录，也不会删除后台独有的记录（prune 默认关）。
 *
 * 用法：node scripts/sync_admin.js [--prune]
 *   --prune  以云库为准，删掉后台里云库已经没有的景区（慎用）
 */
const BASE = process.env.ADMIN_BASE || 'https://scenic-mice.app.workbuddy.host';
const SHARE = process.env.ADMIN_SHARE || 'FYTVCCCN6R';
const CLOUD = 'https://mp-api.app.workbuddy.host/.cloud/database/rest/scenic_spots';
const KEY = process.env.CLOUD_KEY || 'wbpk_pginZrpciCGEaj7IwmxbEq_4y5H5kVFn6pssVM8YDukeheRjHw9ttK3';
const USER = process.env.ADMIN_USER || 'admin';
const PASS = process.env.ADMIN_PASS || 'admin888';

const FIELDS = [
    'name', 'province', 'city', 'category', 'level', 'group_name',
    'fit_min', 'fit_max', 'price_from', 'ticket_price',
    'ticket_min', 'ticket_max', 'price_min', 'price_max', 'ticket_note',
    'meeting_capacity', 'meeting_rooms', 'seats', 'beds', 'outdoor', 'lodging',
    'capacity_note', 'transport', 'address', 'open_time', 'parking', 'dining',
    'facilities', 'info_source', 'info_verified_at', 'info_note',
    'intro', 'highlight', 'sort_weight',
    'tel', 'lng', 'lat', 'rating',
];

// 网关会下发 __wb_rsc，登录会下发会话 cookie，两者都要留，不能互相覆盖
const jar = new Map();
const cookie = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');

function saveCookies(res) {
    const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    raw.forEach((c) => {
        const [pair] = c.split(';');
        const i = pair.indexOf('=');
        if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    });
}

async function getCloud(offset) {
    const q = `${CLOUD}?select=${FIELDS.join(',')}&order=id.asc`;
    const res = await fetch(q, {
        headers: {
            'x-wb-webapp-access-key': KEY,
            Range: `${offset}-${offset + 999}`,
        },
    });
    if (!res.ok) throw new Error(`云库读取失败 ${res.status}`);
    return res.json();
}

async function main() {
    const prune = process.argv.includes('--prune');

    // 1. 过分享码网关，拿会话 cookie
    const gate = await fetch(`${BASE}/?sharecode=${SHARE}`, { redirect: 'follow' });
    saveCookies(gate);
    console.log('网关', gate.status, jar.size ? '已取得 ' + jar.size + ' 个 cookie' : '无 cookie');

    // 2. 登录
    const login = await fetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie() },
        body: JSON.stringify({ username: USER, password: PASS }),
    });
    saveCookies(login);
    const who = await login.json();
    if (!who.user) throw new Error('登录失败：' + JSON.stringify(who));
    console.log('登录成功：', who.user.name, who.user.role, '| cookie', jar.size);

    // 3. 拉云库
    const pages = [await getCloud(0), await getCloud(1000)];
    const rows = pages.flat();
    console.log('云库记录', rows.length);

    // 4. 推送
    const res = await fetch(`${BASE}/api/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie() },
        body: JSON.stringify({ rows, prune }),
    });
    const out = await res.json();
    console.log('同步结果', res.status);
    console.log(JSON.stringify(out, null, 2));
    if (!res.ok) process.exit(1);
}

main().catch((e) => {
    console.error('失败：', e.message);
    process.exit(1);
});
