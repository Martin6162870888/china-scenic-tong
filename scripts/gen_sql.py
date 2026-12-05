#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 data-harvest/amap.jsonl 折成可直接执行的 UPDATE 语句。

每条语句一行（约 70 行数据），方便逐条贴进 db_exec_sql。
只补空字段：已有的人工核实值一律不覆盖。
"""
import json
import os
import re

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DH = os.path.join(BASE, 'data-harvest')
SPOTS = '/tmp/spots_all.json'
PER = 250

HMS = re.compile(r'(\d{1,2}[:：]\d{2})\s*[-—~至]\s*(\d{1,2}[:：]\d{2})')


def short_time(*srcs):
    for src in srcs:
        if not src:
            continue
        if '24小时' in src:
            return '24 小时开放'
        m = HMS.search(src)
        if m:
            return m.group(1).replace('：', ':') + '-' + m.group(2).replace('：', ':')
    return ''


def q(v):
    """PG 里双引号是标识符，字符串必须单引号；内部单引号翻倍转义。"""
    return "'" + str(v).replace("'", "''") + "'"


def write(name, rows, head, tail, fmt):
    path = os.path.join(DH, name)
    n = 0
    with open(path, 'w', encoding='utf-8') as f:
        for i in range(0, len(rows), PER):
            body = ','.join(fmt(x) for x in rows[i:i + PER])
            f.write(head + body + tail + '\n')
            n += 1
    print('%s: %d 行 -> %d 条语句' % (name, len(rows), n))


def main():
    spots = {s['id']: s for s in json.load(open(SPOTS, encoding='utf-8'))}
    coord, opt, tel, rate = [], [], [], []
    skip = 0
    for line in open(os.path.join(DH, 'amap.jsonl'), encoding='utf-8'):
        r = json.loads(line)
        if not r.get('hit'):
            continue
        s = spots.get(r['id']) or {}
        prov = (r.get('province') or '')[:2]
        if prov and prov not in (r.get('pname') or ''):
            skip += 1
            continue
        if r.get('lng') and r.get('lat'):
            lng, lat = round(float(r['lng']), 6), round(float(r['lat']), 6)
            # 只收中国境内坐标，防止境外同名 POI 混进来
            if 73 < lng < 136 and 3 < lat < 54:
                coord.append((r['id'], lng, lat))
        st = short_time(r.get('open_today'), r.get('open_week'))
        if st and not (s.get('open_time') or '').strip():
            opt.append((r['id'], st))
        if r.get('tel'):
            tel.append((r['id'], r['tel'][:60]))
        if r.get('rating'):
            try:
                rate.append((r['id'], float(r['rating'])))
            except Exception:
                pass

    write('sql_coord.sql', coord,
          'UPDATE scenic_spots s SET lng=v.a, lat=v.b FROM (VALUES ',
          ') AS v(id,a,b) WHERE s.id=v.id;',
          lambda x: '(%d,%s,%s)' % x)
    write('sql_open.sql', opt,
          'UPDATE scenic_spots s SET open_time=v.t FROM (VALUES ',
          ") AS v(id,t) WHERE s.id=v.id AND (s.open_time IS NULL OR s.open_time='');",
          lambda x: '(%d,%s)' % (x[0], q(x[1])))
    write('sql_tel.sql', tel,
          'UPDATE scenic_spots s SET tel=v.t FROM (VALUES ',
          ') AS v(id,t) WHERE s.id=v.id;',
          lambda x: '(%d,%s)' % (x[0], q(x[1])))
    write('sql_rate.sql', rate,
          'UPDATE scenic_spots s SET rating=v.r FROM (VALUES ',
          ') AS v(id,r) WHERE s.id=v.id;',
          lambda x: '(%d,%s)' % x)

    print('跨省剔除 %d 条' % skip)
    print('坐标样例', coord[:3])
    print('营业时间样例', opt[:6])
    print('电话样例', tel[:3])


if __name__ == '__main__':
    main()
