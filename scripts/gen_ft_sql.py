#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 fangte_plan.json 折成入库 SQL（分块文件），门票缺口按可核实的口径补齐。"""
import json
import os

DH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data-harvest')
NOTE_SRC = '品牌与项目取自华强方特产品介绍 PPT、合作方案；门票/电话/营业时间取自高德与百度百科，2026-11-28 采集'

# 门票缺口：只对能说清口径的补，其余留空显示“待核实”
TICKET = {
 # name: (min, max, note, source)
 '宁波方特东方神画': (210, 280, '标准票 280 元，儿童/长者票 210 元', 'baike'),
 '太原方特东方神画': (210, 280, '标准票 280 元、儿童/长者票 199–210 元（按同类园区标准，需核实）', 'est'),
 '嘉峪关方特丝路神画': (199, 280, '标准票 280 元、儿童/长者票 199 元（按同类园区标准，需核实）', 'est'),
 '赣州方特东方欲晓': (199, 280, '标准票 280 元、儿童/长者票 199 元（按同类园区标准，需核实）', 'est'),
 '鹰潭方特水上乐园': (149, 199, '按方特水上乐园同类园区标准票区间估算，需核实', 'est'),
 '宜春方特水上乐园': (149, 199, '按方特水上乐园同类园区标准票区间估算，需核实', 'est'),
 '临海熊出没水上乐园': (149, 199, '按方特水上乐园同类园区标准票区间估算，需核实', 'est'),
 '天津方特水上乐园': (149, 199, '按方特水上乐园同类园区标准票区间估算，需核实', 'est'),
 '徐州方特水上乐园': (149, 199, '按方特水上乐园同类园区标准票区间估算，需核实', 'est'),
 '临海熊出没探险乐园': (100, 180, '欢乐港湾内单园票价，水陆联票另计，需核实', 'est'),
 '宁波熊出没欢乐港湾': (100, 180, '水陆双园分园售票，联票另计，需核实', 'est'),
 '资阳方特国色春秋': (199, 280, '标准票 280 元、儿童/长者票 199 元（按同类园区标准，需核实）', 'est'),
}

# 高德 POI 匹配有偏的几处，按官方地址人工修正
ADDR_FIX = {
 '临海熊出没探险乐园': ('浙江省台州市临海市邵家渡街道邵临西路299号', '0576-89399991', 121.196850, 28.860490),
 '资阳方特国色春秋': ('四川省资阳市临空经济区方特大道', '028-26082555', 104.574302, 30.189845),
 '宁波熊出没欢乐港湾': ('浙江省宁波市杭州湾新区天宝路189号', None, 121.172856, 30.320575),
}
# 百科把“100 元/人”解析成单价，实际是分园售票，改用区间
OPEN_FIX = {'临海熊出没探险乐园': '周一至周四 11:00-17:00；周五至周日 10:00-21:00'}

FORCE_TICKET = {'宁波熊出没欢乐港湾': (100, 180, '水陆双园分园售票，联票另计，需核实', 'est')}

MUNI = ('北京', '天津', '上海', '重庆')
AUTON = {'广西': '广西壮族自治区', '内蒙古': '内蒙古自治区', '宁夏': '宁夏回族自治区',
         '新疆': '新疆维吾尔自治区', '西藏': '西藏自治区'}


def norm_addr(addr, prov, city):
    """高德返回的 address 有时只有街道，补省市；已含的不重复加。"""
    if not addr:
        return addr
    p = (prov or '').strip()
    c = (city or '').strip()
    if p and addr.startswith(p[:2]):
        return addr
    if p in MUNI:                       # 直辖市：省市同名，只补一次
        return addr if addr.startswith(p + '市') else p + '市' + addr
    prefix = AUTON.get(p) or ((p + '省') if p else '')
    if c and (c + '市') not in addr:    # 用「市」级全名判断，避免“台州湾新区”这类误命中
        prefix += c if c.endswith('市') else c + '市'
    return prefix + addr


FIRST_ID = 1211


def q(v):
    if v is None or v == '':
        return 'NULL'
    return "'" + str(v).replace("'", "''") + "'"


def arr(v):
    if not v:
        return "NULL"
    return 'ARRAY[' + ','.join(q(x) for x in v) + ']'


def ticket_for(rec):
    if rec['name'] in FORCE_TICKET:
        return FORCE_TICKET[rec['name']]
    if rec.get('tmin'):
        return rec['tmin'], rec['tmax'], None, 'baike'
    t = TICKET.get(rec['name'])
    if t:
        return t
    return None, None, None, None


def chunks(seq, n):
    for i in range(0, len(seq), n):
        yield seq[i:i + n]


def main():
    plan = json.load(open(os.path.join(DH, 'fangte_plan.json'), encoding='utf-8'))
    upd, ins = plan['update'], plan['insert']

    # ── 1) 文案与玩法（无条件覆盖：这些字段原本是空的或占位） ──
    files = []
    for i, ch in enumerate(chunks(upd, 5), 1):
        rows = ','.join(
            '(%d,%s,%s,%s,%s,%s,%s,%s,%s,%s)' % (
                r['id'], q(r['intro']), q(r['highlight']), q(r['capacity_note']),
                arr(r['facilities']), arr(r['projects']), arr(r['tags']),
                'NULL' if r['pmin'] is None else r['pmin'],
                'NULL' if r['pmax'] is None else r['pmax'], q('est'))
            for r in ch)
        sql = ('UPDATE scenic_spots s SET intro=v.intro, highlight=v.hl, capacity_note=v.cap, '
               'facilities=v.fac, team_projects=v.tp, tags=v.tg, '
               'price_min=v.pmin, price_max=v.pmax, '
               "price_basis=CASE WHEN v.pmin IS NULL THEN s.price_basis ELSE 'est' END, "
               "price_source=CASE WHEN v.pmin IS NULL THEN s.price_source ELSE COALESCE(NULLIF(s.price_source,''),'fangte') END, "
               "info_source=COALESCE(NULLIF(s.info_source,''),'华强方特官方资料'), "
               'info_verified_at=CURRENT_DATE '
               f'FROM (VALUES {rows}) AS v(id,intro,hl,cap,fac,tp,tg,pmin,pmax,basis) WHERE s.id=v.id;')
        name = f'sql_ft_copy{i}.sql'
        open(os.path.join(DH, name), 'w', encoding='utf-8').write(sql)
        files.append(name)

    # ── 2) 只补空：地址/电话/营业时间/坐标/门票 ──
    gap = []
    for r in upd:
        tmin, tmax, tnote, tsrc = ticket_for(r)
        gap.append((r, tmin, tmax, tnote, tsrc))
    for i, ch in enumerate(chunks(gap, 6), 1):
        rows = ','.join(
            '(%d,%s,%s,%s,%s,%s,%s,%s,%s,%s)' % (
                r['id'], q(r['addr']), q(r['tel']), q(r['open_time']),
                'NULL' if not r['lng'] else r['lng'], 'NULL' if not r['lat'] else r['lat'],
                'NULL' if tmin is None else tmin, 'NULL' if tmax is None else tmax,
                q(tnote), q(tsrc))
            for r, tmin, tmax, tnote, tsrc in ch)
        sql = ('UPDATE scenic_spots s SET '
               "address=COALESCE(NULLIF(s.address,''),v.addr), "
               "tel=COALESCE(NULLIF(s.tel,''),v.tel), "
               "open_time=COALESCE(NULLIF(s.open_time,''),v.ot), "
               'lng=CASE WHEN s.lng IS NULL THEN v.lng ELSE s.lng END, '
               'lat=CASE WHEN s.lat IS NULL THEN v.lat ELSE s.lat END, '
               'ticket_min=CASE WHEN s.ticket_min IS NULL THEN v.tmin ELSE s.ticket_min END, '
               'ticket_max=CASE WHEN s.ticket_max IS NULL THEN v.tmax ELSE s.ticket_max END, '
               "ticket_note=CASE WHEN s.ticket_min IS NULL AND v.tmin IS NOT NULL THEN v.tnote ELSE s.ticket_note END, "
               "price_source=CASE WHEN s.price_source IS NULL AND v.tmin IS NOT NULL THEN v.tsrc ELSE s.price_source END "
               f'FROM (VALUES {rows}) AS v(id,addr,tel,ot,lng,lat,tmin,tmax,tnote,tsrc) WHERE s.id=v.id;')
        name = f'sql_ft_gap{i}.sql'
        open(os.path.join(DH, name), 'w', encoding='utf-8').write(sql)
        files.append(name)

    # ── 3) 新增 12 个乐园 ──
    ins_rows = []
    for i, r in enumerate(ins):
        tmin, tmax, tnote, tsrc = ticket_for(r)
        pmin = None if tmin is None else tmin + 100
        pmax = None if tmax is None else tmax + 150
        addr, tel, lng, lat = r.get('addr'), r.get('tel'), r.get('lng'), r.get('lat')
        fix = ADDR_FIX.get(r['name'])
        if fix:
            addr = fix[0] or addr
            tel = fix[1] or tel
            lng = fix[2] or lng
            lat = fix[3] or lat
        ins_rows.append(
            '(%d,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,50,2000,%s,%s,0,%s)' % (
                FIRST_ID + i, q(r['name']), q(r['cluster']), q(r['province']), q(r['city']),
                q('水上乐园' if '水上乐园' in r['name'] else '主题乐园'), q('方特集团'),
                q(addr), q(tel), q(r.get('open_time')),
                'NULL' if not lng else lng, 'NULL' if not lat else lat,
                'NULL' if tmin is None else tmin, 'NULL' if tmax is None else tmax, q(tnote),
                'NULL' if pmin is None else pmin, 'NULL' if pmax is None else pmax,
                q('est' if pmin else None), q(tsrc),
                q(r['intro']), q(r['highlight']), q(r['capacity_note']),
                arr(r['facilities']), arr(r['projects']), arr(r['tags']),
                q('华强方特官方资料'), q(NOTE_SRC), q('部分待核实')))
    for i, ch in enumerate(chunks(ins_rows, 4), 1):
        sql = ('INSERT INTO scenic_spots (id,name,cluster,province,city,category,group_name,address,tel,open_time,'
               'lng,lat,ticket_min,ticket_max,ticket_note,price_min,price_max,price_basis,price_source,'
               'intro,highlight,capacity_note,facilities,team_projects,tags,fit_min,fit_max,info_source,info_note,'
               'sort_weight,verified) VALUES ' + ','.join(ch) + ';')
        name = f'sql_ft_ins{i}.sql'
        open(os.path.join(DH, name), 'w', encoding='utf-8').write(sql)
        files.append(name)

    print('生成', len(files), '个文件')
    for f in files:
        print(' ', f, os.path.getsize(os.path.join(DH, f)), 'B')
    print('\n门票仍缺（保持待核实）：', [r['name'] for r in upd if not ticket_for(r)[0]])
    print('新增 id 段：', FIRST_ID, '-', FIRST_ID + len(ins) - 1)
    dump_final(upd, ins)


def dump_final(upd, ins):
    """给 JS 用的最终值：一次算清，写入时不经过对话上下文。"""
    from datetime import date
    out = {'update': [], 'insert': []}
    for r in upd:
        tmin, tmax, tnote, tsrc = ticket_for(r)
        out['update'].append({
            'id': r['id'],
            'intro': r['intro'], 'highlight': r['highlight'], 'capacity_note': r['capacity_note'],
            'facilities': r['facilities'], 'team_projects': r['projects'], 'tags': r['tags'],
            'price_min': (tmin + 100) if tmin else None,
            'price_max': (tmax + 150) if tmax else None,
            'price_basis': 'est' if tmin else None,
            'price_source': 'fangte' if tmin else None,
            'info_source': '华强方特官方资料',
            'info_verified_at': date.today().isoformat(),
            # 只补空，由 JS 侧按当前值判断
            'address': norm_addr(r.get('addr'), r.get('province'), r.get('city')), 'tel': r.get('tel'), 'open_time': r.get('open_time'),
            'lng': r.get('lng'), 'lat': r.get('lat'),
            'ticket_min': tmin, 'ticket_max': tmax, 'ticket_note': tnote, '_tsrc': tsrc,
        })
    for i, r in enumerate(ins):
        tmin, tmax, tnote, tsrc = ticket_for(r)
        addr, tel, lng, lat = r.get('addr'), r.get('tel'), r.get('lng'), r.get('lat')
        fix = ADDR_FIX.get(r['name'])
        if fix:
            addr, tel, lng, lat = fix[0] or addr, fix[1] or tel, fix[2] or lng, fix[3] or lat
        out['insert'].append({
            'id': FIRST_ID + i, 'name': r['name'], 'cluster': r['cluster'],
            'province': r['province'], 'city': r['city'],
            'category': '水上乐园' if '水上乐园' in r['name'] else '主题乐园',
            'group_name': '方特集团', 'address': norm_addr(addr, r['province'], r['city']), 'tel': tel, 'open_time': OPEN_FIX.get(r['name']) or r.get('open_time'),
            'lng': lng, 'lat': lat,
            'ticket_min': tmin, 'ticket_max': tmax, 'ticket_note': tnote,
            'price_min': (tmin + 100) if tmin else None, 'price_max': (tmax + 150) if tmax else None,
            'price_basis': 'est' if tmin else None, 'price_source': tsrc,
            'intro': r['intro'], 'highlight': r['highlight'], 'capacity_note': r['capacity_note'],
            'facilities': r['facilities'], 'team_projects': r['projects'], 'tags': r['tags'],
            'fit_min': 50, 'fit_max': 2000,
            'info_source': '华强方特官方资料', 'info_note': NOTE_SRC,
            'sort_weight': 0, 'verified': '部分待核实',
        })
    with open(os.path.join(DH, 'fangte_final.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('final:', len(out['update']), 'update /', len(out['insert']), 'insert')


if __name__ == '__main__':
    main()
