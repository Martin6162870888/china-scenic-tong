// 价格展示统一口径：一律给区间。
// 平日、周末、节假日、淡季旺季的价格都不一样，任何单点报价都会被客户当成承诺，
// 也会让顾问在出方案时反复解释。区间下限=平日/淡季，上限=节假日/旺季。
//
// 数据来源：景区挂牌价（百度百科）、去哪儿门票（线上价/门市价），
// 只有单边价时按平台公开的淡旺季常规折扣推算，并在页面上标注「参考」。

function comma(n) {
  const s = String(Math.round(n));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// 区间文本：120-140 / 1,100-1,450
function span(min, max) {
  const a = Number(min);
  const b = Number(max);
  if (!a && !b) return '';
  if (a > 0 && b > a) return comma(a) + '-' + comma(b);
  if (a > 0) return comma(a);
  return comma(b);
}

// 门票区间：0 视为免费
function ticketRange(spot) {
  if (!spot) return null;
  const lo = spot.ticket_min;
  const hi = spot.ticket_max;
  if (lo === 0 && hi === 0) return { text: '免费', note: '' };
  const t = span(lo, hi);
  if (!t) return null;
  return { text: t, note: spot.ticket_note || '' };
}

// 人均区间
function priceRange(spot) {
  if (!spot) return null;
  const t = span(spot.price_min, spot.price_max);
  if (!t) return null;
  return { text: t, note: spot.price_basis === 'est' ? '平日-节假日测算' : '' };
}

module.exports = {
  comma: comma,
  span: span,
  ticketRange: ticketRange,
  priceRange: priceRange,
};
