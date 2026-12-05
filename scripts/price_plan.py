#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把两路采集结果折算成「区间价」等字段，输出待回写云库的 SQL 参数。

票价口径（写死在这里，便于复核）：
  门票下限 = 淡季/线上特惠价，上限 = 旺季/门市挂牌价
  人均下限 = 平日报价，上限 = 节假日（按 1.35 倍测算，四舍五入到 50）
只有单边价时，下限按淡季常规 25% 折扣反推，并在 note 里注明是测算，
前台会把测算值标成「参考」，不冒充景区公示价。
"""
import json
import os
import statistics

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DH = os.path.join(BASE, 'data-harvest')
SPOTS = '/tmp/spots_all.json'

HIGH_RATIO = 1.35
LOW_RATIO = 0.75
# 单日门票超过这个数，基本是套票/年卡/房券混进来了，不能当门票区间用
QUNAR_MAX = 800
# 高低价差超过 5 倍，说明不是同一类票，把下限收到 6 折
MAX_SPREAD = 5.0


def code_of(src, note):
    """1=百科淡旺季 2=百科单值测算 3=去哪儿线上/门市 4=百科+去哪儿 5=人工挂牌 6=免费"""
    if '免费' in (note or ''):
        return 6
    if src == 'baike':
        return 2 if '测算' in (note or '') else 1
    return {'baike+qunar': 4, 'qunar': 3, 'manual': 5}.get(src, 1)


def r5(v):
    return int(round(v / 5.0) * 5)


def r50(v):
    return int(round(v / 50.0) * 50)


def load(paths):
    d = {}
    for p in paths:
        if not os.path.exists(p):
            continue
        for line in open(p, encoding='utf-8'):
            try:
                r = json.loads(line)
            except Exception:
                continue
            i = r['id']
            cur = d.get(i)
            if cur is None or (r.get('hit') and not cur.get('hit')):
                d[i] = r
            elif r.get('hit') and cur.get('hit'):
                # 都有命中时，保留字段更全的一条
                if len([k for k in r if r[k]]) > len([k for k in cur if cur[k]]):
                    d[i] = r
    return d


def pick_ticket(spot, bk, qn):
    """返回 (lo, hi, note, src) 或 None"""
    b_lo = bk.get('ticket_min') if bk else None
    b_hi = bk.get('ticket_max') if bk else None
    qp = None
    if qn and qn.get('qunar_price'):
        try:
            qp = float(qn['qunar_price'])
        except Exception:
            qp = None
    mp = (qn or {}).get('market_price')
    free_flag = bool((qn or {}).get('free'))
    text = (bk or {}).get('ticket_text') or ''

    if b_lo == 0 and b_hi == 0:
        return (0, 0, '免费（内部项目另计）', 'baike')

    # 线上的天价通常是套票/年卡，直接不采信
    if qp and qp > QUNAR_MAX:
        qp = None
        mp = None

    if b_lo is not None and b_hi is not None and b_hi > 0:
        lo, hi = b_lo, b_hi
        note = text[:36].replace('/', '·') if text else ''
        if hi == lo:
            # 只有单边挂牌价：去哪儿的线上价必须与挂牌价同量级才认，
            # 否则多半是分景点/单项票，会把区间拉歪。
            if qp and hi * 0.6 <= qp <= hi * 1.05 and qp < hi:
                return (int(qp), int(hi), '线上特惠–景区挂牌', 'baike+qunar')
            lo = r5(hi * LOW_RATIO)
            return (lo, int(hi), '挂牌价，下限按淡季常规折扣测算', 'baike')
        return (r5(lo), r5(hi), note or '淡季–旺季', 'baike')

    if qp and qp > 0:
        lo = int(qp)
        if mp and mp > qp:
            return (lo, int(min(mp, QUNAR_MAX)), '线上价–门市价', 'qunar')
        return (lo, r5(qp * 1.25), '线上价，上限按门市常规折扣测算', 'qunar')

    if free_flag and not qp:
        return None

    try:
        p = float(spot.get('ticket_price') or 0)
    except Exception:
        p = 0
    if p > 0:
        return (r5(p * LOW_RATIO), int(p), '挂牌价，下限按淡季常规折扣测算', 'manual')

    return None


def pick_price(spot):
    try:
        p = float(spot.get('price_from') or 0)
    except Exception:
        p = 0
    if p <= 0:
        return None
    return (int(p), r50(p * HIGH_RATIO), 'est')


def main():
    spots = json.load(open(SPOTS, encoding='utf-8'))
    bk = load([os.path.join(DH, 'baike.merged.jsonl'), os.path.join(DH, 'baike.extra.jsonl'),
               os.path.join(DH, 'baike.jsonl')])
    qn = load([os.path.join(DH, 'qunar.jsonl'), os.path.join(DH, 'qunar.extra.jsonl')])

    rows, t_rows, p_rows, a_rows, o_rows = [], [], [], [], []
    stat = {'ticket': 0, 'price': 0, 'addr': 0, 'time': 0}
    for s in spots:
        b = bk.get(s['id']) or {}
        q = qn.get(s['id']) or {}
        tk = pick_ticket(s, b, q)
        if tk and tk[0] > 0 and tk[1] / tk[0] > MAX_SPREAD:
            tk = (r5(tk[1] * 0.6), tk[1], '挂牌价，下限按同类票常规折扣测算', tk[3])
        pv = pick_price(s)
        rec = {'id': s['id'], 'name': s['name'], 'province': s['province'], 'city': s['city']}
        if tk:
            rec['t_min'], rec['t_max'], rec['t_note'], rec['t_src'] = tk
            t_rows.append([s['id'], tk[0], tk[1], code_of(tk[3], tk[2]), tk[2]])
            stat['ticket'] += 1
        if pv:
            rec['p_min'], rec['p_max'] = pv[0], pv[1]
            p_rows.append([s['id'], pv[0], pv[1], pv[2]])
            stat['price'] += 1
        addr = (q.get('address') or '').strip()
        if addr and not (s.get('address') or '').strip():
            a_rows.append([s['id'], addr])
            stat['addr'] += 1
        ot = (b.get('open_time') or '').strip()
        if ot and not (s.get('open_time') or '').strip():
            o_rows.append([s['id'], ot[:120]])
            stat['time'] += 1
        rows.append(rec)

    json.dump({'t': t_rows, 'p': p_rows, 'a': a_rows, 'o': o_rows},
              open(os.path.join(DH, 'sync_params.json'), 'w', encoding='utf-8'),
              ensure_ascii=False)
    json.dump(rows, open(os.path.join(DH, 'price_plan.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=0)

    print('总景区', len(spots))
    print('门票区间', stat['ticket'], '人均区间', stat['price'],
          '补地址', stat['addr'], '补开放时间', stat['time'])
    multi = [r for r in t_rows if r[2] > r[1]]
    print('门票成区间(高低不同)', len(multi))
    vals = [r[2] for r in t_rows if r[2] > 0]
    if vals:
        print('门票上限分位 25/50/75:',
              int(statistics.quantiles(vals, n=4)[0]), int(statistics.median(vals)),
              int(statistics.quantiles(vals, n=4)[2]))
    cnt = {}
    for r in t_rows:
        cnt[r[3]] = cnt.get(r[3], 0) + 1
    print('口径分布(1百科淡旺/2百科测算/3去哪儿/4百科+去哪儿/5人工/6免费)', cnt)

    # 回写云库用的紧凑参数：按口径分组，语句里只写一次 note
    groups = {}
    for r in t_rows:
        groups.setdefault(r[3], []).append(r)
    for code, rows_g in sorted(groups.items()):
        with open(os.path.join(DH, 'sql_t%d.txt' % code), 'w', encoding='utf-8') as f:
            chs = [rows_g[i:i + 200] for i in range(0, len(rows_g), 200)]
            for ch in chs:
                f.write(','.join('(%d,%d,%d)' % (r[0], r[1], r[2]) for r in ch) + '\n')
        print('  口径%d: %d 行, %d 块' % (code, len(rows_g), (len(rows_g) + 199) // 200))
    with open(os.path.join(DH, 'sql_p.txt'), 'w', encoding='utf-8') as f:
        f.write(','.join('(%d,%d,%d)' % (r[0], r[1], r[2]) for r in p_rows) + '\n')
    with open(os.path.join(DH, 'sql_a.txt'), 'w', encoding='utf-8') as f:
        chs = [a_rows[i:i + 60] for i in range(0, len(a_rows), 60)]
        for ch in chs:
            f.write(','.join('(%d,%s)' % (r[0], json.dumps(r[1], ensure_ascii=False))
                             for r in ch) + '\n')
        print('  地址 %d 块' % len(chs))
    with open(os.path.join(DH, 'sql_o.txt'), 'w', encoding='utf-8') as f:
        chs = [o_rows[i:i + 60] for i in range(0, len(o_rows), 60)]
        for ch in chs:
            f.write(','.join('(%d,%s)' % (r[0], json.dumps(r[1], ensure_ascii=False))
                             for r in ch) + '\n')
    print('样例:')
    for r in t_rows[:8]:
        print('  ', r)


if __name__ == '__main__':
    main()
