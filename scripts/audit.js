#!/usr/bin/env node
/**
 * 上线前数据审计：模拟小程序端的渲染逻辑，统计每一条在页面上会显示成什么，
 * 并把"会显示成奇怪东西"的极端数据挑出来。只读，不改库。
 *
 * 用法：node scripts/audit.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const price = require(path.join(ROOT, 'scenic-mice/utils/price.js'));

const spots = JSON.parse(fs.readFileSync('/tmp/spots_check.json', 'utf8'));

const stat = {
    total: spots.length,
    ticket: { range: 0, free: 0, none: 0, single: 0 },
    person: { range: 0, none: 0 },
    nav: 0,
    addr: 0,
    open: 0,
    tel: 0,
};
const issues = { reversed: [], absurd: [], wide: [], badAddr: [], badCoord: [], badOpen: [], halfPair: [] };

for (const s of spots) {
    const tk = price.ticketRange(s);
    const pv = price.priceRange(s);

    if (tk) {
        if (tk.text === '免费') stat.ticket.free++;
        else if (String(tk.text).indexOf('-') > 0) stat.ticket.range++;
        else stat.ticket.single++;
    } else stat.ticket.none++;

    if (pv) stat.person.range++; else stat.person.none++;

    if (s.lng && s.lat) stat.nav++;
    if ((s.address || '').trim()) stat.addr++;
    if ((s.open_time || '').trim()) stat.open++;
    if ((s.tel || '').trim()) stat.tel++;

    // 区间倒挂
    if (s.ticket_min != null && s.ticket_max != null && s.ticket_max < s.ticket_min) {
        issues.reversed.push([s.id, s.name, s.ticket_min, s.ticket_max]);
    }
    // 天价门票（多半是套票/年卡混入）
    if (s.ticket_max != null && s.ticket_max > 600) {
        issues.absurd.push([s.id, s.name, s.ticket_min, s.ticket_max]);
    }
    // 区间过宽（上下限差 6 倍以上）
    if (s.ticket_min > 0 && s.ticket_max / s.ticket_min > 6) {
        issues.wide.push([s.id, s.name, s.ticket_min, s.ticket_max]);
    }
    // 只有一个端点
    if ((s.ticket_min == null) !== (s.ticket_max == null)) {
        issues.halfPair.push([s.id, s.name, s.ticket_min, s.ticket_max]);
    }
    // 地址不像地址
    const a = (s.address || '').trim();
    if (a && (a.length < 6 || !/省|市|区|县|镇|村|路|街|道/.test(a))) {
        issues.badAddr.push([s.id, s.name, a]);
    }
    // 坐标出界
    if (s.lng != null && s.lat != null) {
        const lng = Number(s.lng);
        const lat = Number(s.lat);
        if (!(lng > 73 && lng < 136 && lat > 3 && lat < 54)) {
            issues.badCoord.push([s.id, s.name, lng, lat]);
        }
    }
    // 开放时间格式可疑（没有冒号且不是「24 小时」）
    const ot = (s.open_time || '').trim();
    if (ot && ot.indexOf(':') < 0 && ot.indexOf('小时') < 0 && ot.indexOf('全天') < 0) {
        issues.badOpen.push([s.id, s.name, ot.slice(0, 30)]);
    }
}

const pct = (n, d) => ((n * 100) / d).toFixed(1) + '%';

console.log('==== 覆盖情况 ====');
console.log(`总数 ${stat.total}`);
console.log(`门票：区间 ${stat.ticket.range} / 单值 ${stat.ticket.single} / 免费 ${stat.ticket.free} / 无数据 ${stat.ticket.none}  → 有价 ${pct(stat.ticket.range + stat.ticket.single + stat.ticket.free, stat.total)}`);
console.log(`人均：区间 ${stat.person.range} / 无 ${stat.person.none}  → 覆盖率 ${pct(stat.person.range, stat.total)}`);
console.log(`地址 ${stat.addr} (${pct(stat.addr, stat.total)})  开放时间 ${stat.open} (${pct(stat.open, stat.total)})  电话 ${stat.tel} (${pct(stat.tel, stat.total)})  坐标 ${stat.nav} (${pct(stat.nav, stat.total)})`);

console.log('\n==== 异常数据 ====');
for (const k of Object.keys(issues)) {
    const arr = issues[k];
    console.log(`${k}: ${arr.length}`);
    arr.slice(0, 6).forEach((x) => console.log('   ', JSON.stringify(x)));
}

// 极端场景渲染模拟：客户随机点 5 家，看会不会出现空卡片/奇怪文案
console.log('\n==== 最差情况渲染模拟（无价无址无坐标）====');
const worst = spots.filter((s) => !s.ticket_min && !s.price_min && !s.address && !s.lng).slice(0, 3);
worst.forEach((s) => {
    const tk = price.ticketRange(s);
    const pv = price.priceRange(s);
    console.log(`  ${s.name}: 门票=${tk ? tk.text : '待核实'} 人均=${pv ? pv.text : '按需求核算'} 导航=${s.lng ? '有' : '不显示'}`);
});
console.log('  ↑ 这几种情况页面都不会报错，只会显示「待核实 / 按需求核算」，导航入口自动隐藏');
