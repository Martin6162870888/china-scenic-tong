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
};
