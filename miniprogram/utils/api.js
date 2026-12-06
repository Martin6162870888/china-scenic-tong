const { cloud, unwrap } = require('./cloud');

const LIST_FIELDS = [
  'id', 'name', 'cluster', 'province', 'city', 'level', 'category', 'tags',
  'fit_min', 'fit_max', 'price_from', 'ticket_price', 'highlight', 'sort_weight', 'group_name',
  'ticket_min', 'ticket_max', 'ticket_note', 'price_min', 'price_max', 'price_basis',
].join(',');

const DETAIL_FIELDS = [
  'id', 'name', 'cluster', 'province', 'city', 'level', 'category', 'tags',
  'meeting_capacity', 'meeting_rooms', 'seats', 'beds', 'fit_min', 'fit_max',
  'price_from', 'ticket_price', 'outdoor', 'team_projects', 'lodging',
  'transport', 'capacity_note', 'intro', 'highlight', 'group_name',
  'address', 'open_time', 'parking', 'dining', 'facilities',
  'info_source', 'info_verified_at', 'info_note',
  'ticket_min', 'ticket_max', 'ticket_note', 'price_min', 'price_max', 'price_basis',
  'lng', 'lat',
  'is_wellness', 'wellness_tags', 'hospital_minutes', 'hospital_name', 'hospital_level',
  'rail_station', 'rail_minutes', 'airport_name', 'airport_minutes', 'transport_pickup', 'transport_flags',
  'accessibility_level', 'long_stay_support', 'monthly_price', 'soft_meal', 'clinic', 'wellness_review',
].join(',');

const PAGE_SIZE = 30;

// 景区列表：分页 + 城市群/关键词/人数过滤
// 返回 { rows, hasMore }；hasMore 由「是否取满一页」推断，不额外查 count
function fetchSpots(filter) {
  const f = filter || {};
  const limit = f.limit || PAGE_SIZE;
  const offset = f.offset || 0;

  let q = cloud.database.from('scenic_spots').select(LIST_FIELDS);
  if (f.cluster) q = q.eq('cluster', f.cluster);
  if (f.category) q = q.eq('category', f.category);
  if (f.minFitMax) q = q.gte('fit_max', f.minFitMax);
  if (f.keyword) {
    const k = f.keyword;
    q = q.or('name.ilike.%' + k + '%,city.ilike.%' + k + '%,province.ilike.%' + k + '%');
  }

  return q
    .order('sort_weight', { ascending: false })
    .order('id', { ascending: true })
    .range(offset, offset + limit - 1)
    .then((res) => {
      const rows = unwrap(res) || [];
      return { rows: rows, hasMore: rows.length >= limit };
    });
}

// 首页推荐位
function fetchHot(limit) {
  return cloud.database
    .from('scenic_spots')
    .select(LIST_FIELDS)
    .order('sort_weight', { ascending: false })
    .order('id', { ascending: true })
    .limit(limit || 4)
    .then(unwrap);
}

// 各城市群景区数量，用于首页入口角标
function fetchClusterStats() {
  return cloud.database
    .from('scenic_spots')
    .select('cluster')
    .limit(1200)
    .then((res) => {
      const rows = unwrap(res) || [];
      const map = {};
      rows.forEach(function (r) {
        map[r.cluster] = (map[r.cluster] || 0) + 1;
      });
      return map;
    });
}

// 景区详情
function fetchSpot(id) {
  return cloud.database
    .from('scenic_spots')
    .select(DETAIL_FIELDS)
    .eq('id', id)
    .maybeSingle()
    .then(unwrap);
}

// 提交需求线索。owner_id 由数据库默认值填，不在这里传。
function createLead(payload) {
  return cloud.database
    .from('leads')
    .insert(payload)
    .then(unwrap);
}

// 康养专区：在列表字段上追加适老化字段；老数据字段为空时按「未核实」处理
const WELLNESS_FIELDS = LIST_FIELDS.split(',').concat([
  'is_wellness', 'wellness_tags', 'hospital_minutes', 'hospital_name', 'hospital_level',
  'rail_station', 'rail_minutes', 'airport_name', 'airport_minutes', 'transport_pickup', 'transport_flags',
  'accessibility_level', 'long_stay_support', 'monthly_price', 'soft_meal', 'clinic',
  'wellness_review',
]).join(',');

// 康养景区列表：只取已认证行，标签/无障碍/车程/长住在客户端筛（数据量 1k 级，够用）
function fetchWellnessSpots(filter) {
  const f = filter || {};
  const limit = f.limit || PAGE_SIZE;
  const offset = f.offset || 0;

  let q = cloud.database.from('scenic_spots').select(WELLNESS_FIELDS);
  q = q.eq('is_wellness', true);
  if (f.cluster) q = q.eq('cluster', f.cluster);

  return q
    .order('sort_weight', { ascending: false })
    .order('id', { ascending: true })
    .range(offset, offset + limit - 1)
    .then((res) => {
      const rows = unwrap(res) || [];
      return { rows: rows, hasMore: rows.length >= limit };
    });
}

// 二级及以上的等级写法（与后台/文档口径一致）
// 「二级及以上」按等级实质判：三级/二级下的甲、乙等都属于二级以上，
// 漏掉「三级乙等」会把乌镇、西塘、美的鹭湖误判成「等级待核实」。
const LEVEL_OK = ['三级甲等', '三级乙等', '三级', '二级甲等', '二级乙等', '二级'];

// 按当前筛选条件过滤一行；条件为空表示不筛
function matchWellness(spot, f) {
  const c = f || {};
  if (c.tags && c.tags.length) {
    const own = spot.wellness_tags || [];
    let hit = false;
    for (let i = 0; i < c.tags.length; i++) {
      if (own.indexOf(c.tags[i]) >= 0) { hit = true; break; }
    }
    if (!hit) return false;
  }
  if (c.access && spot.accessibility_level !== c.access) return false;
  if (c.hospital) {
    // 与 SKILL v1.1 同口径：分钟数达标还不够，医院等级必须是二级及以上
    const okLevel = LEVEL_OK.indexOf(String(spot.hospital_level || '')) >= 0;
    if (!okLevel) return false;
    if (Number(spot.hospital_minutes || 9999) > Number(c.hospital)) return false;
  }
  if (c.longStay && !spot.long_stay_support) return false;
  // 大交通：高铁站到景区的车程（没有数据视为不满足，宁缺不放进结果）
  // 「不需包车」：排除必须统一安排用车的，避免客户选了才发现接不进去
  if (c.noCharter) {
    const fl = spot.transport_flags || [];
    if (fl.indexOf('需包车接送') >= 0) return false;
  }
  if (c.railMax) {
    const rm = Number(spot.rail_minutes || 9999);
    if (rm > Number(c.railMax)) return false;
  }
  return true;
}

// 按人数区间粗筛：前端用，避免把明显接不住的景区推给用户
function fitLabel(spot) {
  if (!spot) return '';
  const a = spot.fit_min || 0;
  const b = spot.fit_max || 0;
  if (!a && !b) return '人数待确认';
  return a + '-' + b + ' 人';
}

module.exports = {
  PAGE_SIZE: PAGE_SIZE,
  fetchSpots: fetchSpots,
  fetchHot: fetchHot,
  fetchClusterStats: fetchClusterStats,
  fetchSpot: fetchSpot,
  createLead: createLead,
  fitLabel: fitLabel,
  fetchWellnessSpots: fetchWellnessSpots,
  matchWellness: matchWellness,
  WELLNESS_FIELDS: WELLNESS_FIELDS,
};
