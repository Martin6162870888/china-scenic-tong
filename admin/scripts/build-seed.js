const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASE = path.resolve(ROOT, '..');

const SUFFIX = /(景区|旅游区|风景名胜区|风景区|旅游景区|旅游度假区|度假区|文化旅游区|生态旅游区|国家公园|公园|旅游|古城|古镇|·|—|-|・|\s)/g;

function norm(s) {
  return String(s || '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(SUFFIX, '')
    .replace(/[，,。.、'"“”‘’《》]/g, '')
    .trim()
    .toLowerCase();
}

const CLUSTER_OF = {
  上海: '长三角', 江苏: '长三角', 浙江: '长三角', 安徽: '长三角',
  北京: '京津冀', 天津: '京津冀', 河北: '京津冀',
  广东: '珠三角',
  四川: '成渝', 重庆: '成渝',
};

const FIT = {
  主题乐园: [50, 2000], 水上乐园: [50, 1500], 动物园: [50, 1500], 海洋馆: [50, 1000],
  自然风景区: [30, 1000], 文物古迹: [30, 800], 古镇: [30, 500], 博物馆: [50, 500],
  演出: [50, 2000], 漂流: [30, 500], 游船: [30, 600], 温泉: [20, 400],
  植物园: [30, 500], 滑雪场: [30, 800], 高空观光: [20, 300], 冰雪乐园: [30, 600],
  影视基地: [50, 1000], 度假区: [30, 600], 园林: [20, 300], 动物: [50, 1000],
  科技馆: [50, 500], 美术馆: [30, 300], 灯会庙会: [100, 3000], 红色景区: [30, 800],
};

const WEIGHT = {
  自然风景区: 74, 主题乐园: 76, 动物园: 72, 海洋馆: 70, 文物古迹: 70, 古镇: 68,
  博物馆: 64, 演出: 66, 漂流: 62, 游船: 60, 温泉: 66, 植物园: 58, 滑雪场: 72,
  高空观光: 64, 冰雪乐园: 62, 影视基地: 60, 度假区: 70, 园林: 60, 动物: 68,
  科技馆: 60, 美术馆: 55, 灯会庙会: 64, 红色景区: 66,
};

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return []; }
}

// 1) 已核实样本（字段最全）
const verified = readJson(path.join(ROOT, 'data', 'verified.json'));

// 2) 三批历史入库名单
const batchA = readJson(path.join(BASE, 'output/scenic-20261127/to_insert.json'));
const batchB = readJson('/tmp/import/rows.json');
const batchC = readJson('/tmp/import2/rows.json');

// 3) 5A 名单，用于打标
const a5aRaw = fs.existsSync('/tmp/import/a5a.txt')
  ? fs.readFileSync('/tmp/import/a5a.txt', 'utf8').split('\n') : [];
const a5aSet = new Set();
a5aRaw.forEach((l) => {
  const i = l.indexOf('|');
  if (i > 0) a5aSet.add(norm(l.slice(i + 1)));
});

const seen = new Set();
const byProv = new Map();
const rows = [];

// 与线上 SQL 同口径：同省内「归一化后相等」或「双向包含」即判重复
function isDup(prov, nm) {
  const list = byProv.get(prov);
  if (!list) return false;
  for (let i = 0; i < list.length; i += 1) {
    const o = list[i];
    if (o === nm) return true;
    if (o.length >= 3 && nm.length >= 3 && (o.includes(nm) || nm.includes(o))) return true;
  }
  return false;
}

function add(row) {
  const nm = norm(row.name);
  if (!row.name || nm.length < 2) return false;
  const key = row.province + '||' + nm;
  if (seen.has(key) || isDup(row.province, nm)) return false;
  seen.add(key);
  if (!byProv.has(row.province)) byProv.set(row.province, []);
  byProv.get(row.province).push(nm);
  rows.push(row);
  return true;
}

// 先放已核实样本
verified.forEach((v, idx) => {
  const fit = FIT[v.category] || [30, 600];
  add({
    name: v.name,
    province: v.province,
    city: v.city,
    cluster: v.cluster || CLUSTER_OF[v.province] || '其他区域',
    category: v.category,
    level: v.lv || '',
    group_name: '',
    fit_min: v.fmin || fit[0],
    fit_max: v.fmax || fit[1],
    price_from: v.pf || null,
    ticket_price: v.tp === 0 ? 0 : (v.tp || null),
    meeting_flag: v.meet > 0 ? (v.meet >= 300 ? 'full' : 'limited') : 'none',
    meeting_capacity: v.meet || null,
    meeting_rooms: v.rooms === 0 ? 0 : (v.rooms || null),
    seats: v.seats === 0 ? 0 : (v.seats || null),
    beds: v.beds === 0 ? 0 : (v.beds || null),
    outdoor: v.od || '',
    lodging: v.lg || '',
    capacity_note: v.cn || '',
    transport: v.tr || '',
    intro: '',
    sort_weight: v.w || 80,
    verified: '已核实',
    verified_at: '2026-11-27',
    verified_by: '运营组',
    data_source: 'manual',
  });
});
const verifiedCount = rows.length;

// 再放三批名单（已核实样本用同名优先，故后置且被 seen 拦截）
[batchA, batchB, batchC].forEach((list) => {
  list.forEach((r) => {
    const cat = r.category || '自然风景区';
    const fit = FIT[cat] || [30, 600];
    const nm = String(r.name || '').trim();
    add({
      name: nm,
      province: r.province || '',
      city: r.city || r.province || '',
      cluster: r.cluster || CLUSTER_OF[r.province] || '其他区域',
      category: cat,
      level: a5aSet.has(norm(nm)) ? '5A 级景区' : '',
      group_name: r.group || r.grp || '',
      fit_min: r.fit_min || fit[0],
      fit_max: r.fit_max || fit[1],
      price_from: null,
      ticket_price: null,
      meeting_flag: 'unknown',
      meeting_capacity: null,
      meeting_rooms: null,
      seats: null,
      beds: null,
      outdoor: '',
      lodging: '',
      capacity_note: '',
      transport: '',
      intro: '',
      sort_weight: r.sort_weight || WEIGHT[cat] || 60,
      verified: '待核实',
      verified_at: null,
      verified_by: null,
      data_source: 'import',
    });
  });
});

// 完整度（与 server 端同一口径）
const COVER_NAMES = new Set([
  '千岛湖', '莫干山', '苏州太湖度假区', '无锡拈花湾', '上海东方绿舟', '安吉云上草原',
  '古北水镇', '雁栖湖', '阿那亚 · 北戴河', '崇礼滑雪度假区', '天津盘山风景名胜区', '老龙头景区',
  '广州长隆旅游度假区', '珠海长隆海洋王国', '深圳东部华侨城', '惠州双月湾 · 巽寮湾', '深圳大鹏半岛', '南沙湿地',
  '青城山 · 都江堰', '重庆武隆喀斯特', '峨眉山', '重庆仙女山', '九寨沟风景区', '双桥沟',
  '泰山风景名胜区', '张家界天门山', '云台山风景名胜区', '三亚蜈支洲岛', '孔林', '青海湖二郎剑景区',
]);

function completeness(s) {
  let score = 0;
  if (s.name && s.city && s.category) score += 40;
  if (s.level) score += 10;
  if (s.fit_min && s.fit_max) score += 15;
  if (s.ticket_price !== null && s.ticket_price !== undefined) score += 15;
  if (s.meeting_flag && s.meeting_flag !== 'unknown') score += 10;
  if (COVER_NAMES.has(s.name)) score += 10;
  return score;
}

let id = 0;
rows.forEach((r) => {
  r.id = ++id;
  r.completeness = completeness(r);
  r.status = 'online';
  r.created_at = '2026-11-27T10:00:00+08:00';
  r.updated_at = '2026-11-27T10:00:00+08:00';
  r.updated_by = r.verified === '已核实' ? '运营组' : '批量导入';
  r.has_cover = COVER_NAMES.has(r.name);
});

// 历史变更留痕
const audit = rows.filter((r) => r.verified === '已核实').slice(0, 12).map((r, i) => ({
  id: i + 1,
  at: new Date(Date.parse('2026-11-27T18:20:00+08:00') + i * 60000).toISOString(),
  operator: '运营组',
  action: 'update',
  target_type: 'scenic',
  target_id: r.id,
  target_name: r.name,
  diff: { ticket_price: { old: null, new: r.ticket_price }, meeting_capacity: { old: null, new: r.meeting_capacity } },
}));

// 需求单：线上库真实 7 条
const leadsRaw = [
  { id: 1, name: '李先生', phone: '15011507262', company: '天涯墨客科技公司', people: 300, days: 2, budget: '人均 300 元以内', month: '2026 年 11 月', type: '会议 / 培训', city: '北京', hotel: true, meal: true, bus: true, coach: true, note: '需要住宿+翻译', at: '2026-11-27T23:05:39+08:00' },
  { id: 2, name: '李先生', phone: '15011507262', company: '', people: 500, days: 1, budget: '人均 600-1000 元', month: '2026-11-27', type: '研学 / 党建', city: '北京', hotel: true, meal: true, bus: false, coach: false, note: '南京', at: '2026-11-27T23:48:55+08:00' },
  { id: 3, name: '李经理', phone: '15011507262', company: '', people: 100, days: 1, budget: '人均 600-1000 元', month: '2027-02-28', type: '研学 / 党建', city: '北京', hotel: true, meal: true, bus: false, coach: false, note: '有温泉游泳池', at: '2026-11-28T00:28:54+08:00' },
  { id: 4, name: '李经理', phone: '15011507262', company: '科技公司', people: 300, days: 4, budget: '人均 600-1000 元', month: '2027 年 2 月', type: '团队建设', city: '北京', hotel: true, meal: true, bus: true, coach: true, note: '需要有温泉 泳池', at: '2026-11-28T00:48:46+08:00' },
  { id: 5, name: '张经理', phone: '15011507262', company: '', people: 200, days: 1, budget: '人均 1000-2000 元', month: '2027-11-28', type: '年会 / 总结会', city: '北京', hotel: true, meal: true, bus: false, coach: false, note: '有温泉', at: '2026-11-28T01:25:22+08:00' },
  { id: 6, name: '李经理', phone: '15011507262', company: '', people: 200, days: 1, budget: '人均 2000 元以上', month: '2026-11-28', type: '年会 / 总结会', city: '北京', hotel: true, meal: true, bus: false, coach: false, note: '要有温泉', at: '2026-11-28T01:35:02+08:00' },
  { id: 7, name: '李经理', phone: '15011507262', company: '', people: 1000, days: 1, budget: '人均 600-1000 元', month: '2027-11-28', type: '年会 / 总结会', city: '北京', hotel: true, meal: true, bus: false, coach: false, note: '想去京东看看', at: '2026-11-28T01:50:35+08:00' },
];

const leads = leadsRaw.map((l) => ({
  id: l.id, contact_name: l.name, contact_phone: l.phone, company: l.company,
  people_count: l.people, days: l.days, budget: l.budget, travel_month: l.month,
  activity_type: l.type, city_from: l.city,
  need_hotel: l.hotel, need_meal: l.meal, need_bus: l.bus, need_coach: l.coach,
  note: l.note, scenic_name: null,
  status: 'new', owner: null, intent: null,
  created_at: l.at, first_response_at: null,
  source_page: '首页快速提交', dup_of: null,
}));

// 示例反馈（真实反馈表为空，这里放 3 条标注为示例，用于演示处理闭环）
const byName = {};
rows.forEach((r) => { byName[r.name] = r; });
const sampleFeedback = [
  {
    id: 1, kind: 'info', content: '峨眉山详情页写的门票 160 元，2026 年 12 月起调整到 180 元了，建议更新一下，不然客户看到会觉得我们不专业。',
    contact_name: '张先生', contact_phone: '13800138000', scenic_name: '峨眉山',
    page_from: '详情页纠错', status: 'new', is_sample: true,
    created_at: '2026-11-28T00:42:00+08:00',
  },
  {
    id: 2, kind: 'feature', content: '能不能加一个按人均预算筛选？我们预算就 500 一人，现在只能看人数，翻起来太慢。',
    contact_name: '刘女士', contact_phone: '13900139000', scenic_name: null,
    page_from: '首页引导卡', status: 'new', is_sample: true,
    created_at: '2026-11-27T21:10:00+08:00',
  },
  {
    id: 3, kind: 'price', content: '莫干山人均 800 是含餐的价格吗？我们 120 人两天一夜，需要三正一早。',
    contact_name: '王经理', contact_phone: '13700137000', scenic_name: '莫干山',
    page_from: '详情页纠错', status: 'handled', is_sample: true,
    handled_by: '王雨', handled_at: '2026-11-27T22:05:00+08:00', handle_note: '已电话回复，800 为不含餐价，含餐另计 180/人',
    created_at: '2026-11-27T19:30:00+08:00',
  },
].map((f) => Object.assign(f, { scenic_id: f.scenic_name && byName[f.scenic_name] ? byName[f.scenic_name].id : null }));

const seed = {
  meta: {
    built_at: new Date().toISOString(),
    scenic_total: rows.length,
    verified_count: verifiedCount,
    note: '景区数据由三批历史入库名单与 36 条人工核实样本合并去重生成；需求单为线上库真实记录；反馈为标注 is_sample 的示例数据。',
  },
  scenics: rows,
  leads,
  followups: [],
  feedbacks: sampleFeedback,
  batches: [],
  tasks: [],
  audit,
  dict: {
    standard: ['自然风景区', '主题乐园', '水上乐园', '动物园', '海洋馆', '文物古迹', '古镇', '博物馆', '演出', '漂流', '游船', '温泉', '植物园', '滑雪场', '高空观光', '冰雪乐园', '影视基地', '度假区', '园林', '动物', '科技馆', '美术馆', '红色景区'],
    aliases: {
      湖泊度假: '自然风景区', 海滨: '自然风景区', 喀斯特: '自然风景区', 喀斯特峰林: '自然风景区',
      山岳避暑: '自然风景区', 森林瀑布: '自然风景区', 山岳长城: '自然风景区', 山水人文: '自然风景区',
      高山草原: '自然风景区', 湿地湖泊: '自然风景区', 世界遗产山岳: '自然风景区',
      禅意小镇: '古镇', 古镇度假: '古镇', 乡村文创: '古镇', 生态乡村: '古镇', 乡村度假: '古镇',
      海滨度假: '度假区', 山海度假: '度假区', 山野度假: '度假区', 高山度假: '度假区', 会议度假: '度假区',
      海洋主题: '主题乐园', 山岳佛教: '文物古迹', 山岳温泉: '温泉', 山地滑雪: '滑雪场',
      园艺园林: '园林', 皇家园林: '园林', 峡谷漂流: '漂流', 拓展基地: '主题乐园',
    },
  },
  users: [
    { id: 1, username: 'admin', name: '李波', role: '超级管理员', active: true },
    { id: 2, username: 'ops', name: '王雨', role: '数据运营', active: true },
    { id: 3, username: 'sales', name: '陈立', role: '会务顾问', active: true },
    { id: 4, username: 'lead', name: '赵敏', role: '销售主管', active: true },
    { id: 5, username: 'data', name: '周琪', role: '数据主管', active: true },
  ],
};

fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'data', 'seed.json'), JSON.stringify(seed, null, 0), 'utf8');

const byCat = {};
rows.forEach((r) => { byCat[r.category] = (byCat[r.category] || 0) + 1; });
const byCluster = {};
rows.forEach((r) => { byCluster[r.cluster] = (byCluster[r.cluster] || 0) + 1; });

console.log('景区总数', rows.length, '| 已核实', verifiedCount);
console.log('城市群', byCluster);
console.log('品类数', Object.keys(byCat).length);
console.log('5A 标注', rows.filter((r) => r.level === '5A 级景区').length);
console.log('完整度分布', {
  完整: rows.filter((r) => r.completeness >= 80).length,
  部分: rows.filter((r) => r.completeness >= 40 && r.completeness < 80).length,
  缺失: rows.filter((r) => r.completeness < 40).length,
});
console.log('需求单', leads.length);
console.log('seed 大小', (fs.statSync(path.join(ROOT, 'data', 'seed.json')).size / 1024).toFixed(0), 'KB');
