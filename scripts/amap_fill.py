#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
高德 Web 服务补采：电话、营业时间、评分、人均、经纬度、标准地址。

用法：
  export AMAP_KEY=xxxx            # 或写进 data-harvest/amap.key
  python3 amap_fill.py --check    # 先用 1 个景区试通，打印原始返回
  python3 amap_fill.py            # 全量跑，断点续跑，写 data-harvest/amap.jsonl
  python3 amap_fill.py --plan     # 折算成回写用的 sql_*.txt

高德没有 key 会返回 {"status":"0","info":"INVALID_USER_KEY"}，
脚本会立刻停下并提示，不会把空结果写进库。
"""
import difflib
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DH = os.path.join(BASE, 'data-harvest')
SPOTS = '/tmp/spots_all.json'
OUT = os.path.join(DH, 'amap.jsonl')

V5 = 'https://restapi.amap.com/v5/place/text'
V3 = 'https://restapi.amap.com/v3/place/text'

STRIP = re.compile(r'(国家)?(风景名胜区|旅游景区|旅游度假区|度假区|景区|风景名胜|旅游区|风景区|'
                   r'主题公园|博物[馆院]|遗址公园|公园)$')


def key():
    k = (os.environ.get('AMAP_KEY') or '').strip()
    if k:
        return k
    p = os.path.join(DH, 'amap.key')
    if os.path.exists(p):
        return open(p).read().strip()
    return ''


def norm(s):
    s = re.sub(r'[（(][^）)]*[）)]', '', s or '')
    s = re.sub(r'[\s·・\-—、,，.。\'"]', '', s)
    return STRIP.sub('', s)


def get(url, params, timeout=12):
    q = urllib.parse.urlencode(params)
    req = urllib.request.Request(url + '?' + q, headers={'User-Agent': 'scenic-mice/1.0'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode('utf-8', 'ignore'))


AUTH_CODES = ('10001', '10002', '10003', '10005', '10006', '10007', '10008')


RETRY_CODES = ('10004', '10019', '10021', '10014')   # QPS/并发超限、请求过于频繁


def query(spot, k):
    """先打 v5（带 business 字段：电话/营业时间/评分/人均），失败退回 v3。

    region 只做召回加权，不加 city_limit——库里的 city 是「湖州 安吉」这种
    自定义写法，不是高德要的行政区名，硬限制会把结果全过滤掉。
    region 报参数错时，第二次就不带。
    """
    region = (spot.get('city') or spot.get('province') or '').split(' ')[0]
    base = {'key': k, 'keywords': spot['name'], 'page_size': 10, 'page_num': 1}
    variants = [dict(base, region=region), dict(base)] if region else [dict(base)]
    for p in variants:
        try:
            d = get(V5, dict(p, show_fields='business,photos'))
        except Exception:
            continue
        if d.get('status') == '1':
            return d.get('pois') or []
        if d.get('infocode') in AUTH_CODES:
            return d
        if d.get('infocode') in RETRY_CODES:
            time.sleep(1.5)
            try:
                d2 = get(V5, dict(p, show_fields='business,photos'))
                if d2.get('status') == '1':
                    return d2.get('pois') or []
            except Exception:
                pass
    try:
        d = get(V3, dict(base, region=region, offset=10, extensions='all'))
        if d.get('status') == '1':
            return d.get('pois') or []
        return d
    except Exception as e:
        return {'status': '0', 'info': str(e)}


# 高德会把停车场、售票处这类附属 POI 排在前面，它们不是景区本体
FACILITY = re.compile(r'停车场|停车区|售票处|售票厅|游客中心|服务中心|客运站|汽车站|公交站|'
                      r'卫生间|充电站|出入口|检票口|入口|出口|停车楼|车库|地铁站|码头$|'
                      r'民宿|酒店|宾馆|客栈|餐厅|饭店|农家乐|商店|超市|特产|纪念品|'
                      r'公寓|分店|门店|店$|站$')


def pick(pois, spot):
    """按名称相似度挑本体 POI。

    只看前 3 个字会误配（「长白山北景区」→「长白山西麓…漂流风景区」），
    所以改成：先剔除附属设施，再用「完全相同 > 包含且长度接近 > 编辑距离」判分。
    """
    prov = (spot.get('province') or '')[:2]
    target = norm(spot['name'])
    if not target:
        return None, 0
    best, best_score = None, 0.0
    for p in pois:
        raw = p.get('name') or ''
        if FACILITY.search(raw):
            continue
        n = norm(raw)
        if not n:
            continue
        if n == target:
            base = 4.0
        elif target in n or n in target:
            short, long_ = sorted((len(target), len(n)))
            base = 3.0 if short / max(long_, 1) >= 0.6 else 1.0
        else:
            # 「长白山北」vs「长白山南」编辑距离只差一个字，相似度 0.75，
            # 但完全是两个景区；所以只有 0.9 以上才认，宁可空着也不写错。
            r = difflib.SequenceMatcher(None, target, n).ratio()
            base = 2.5 if r >= 0.9 else 0.0
        if base == 0:
            continue
        if prov and prov in (p.get('pname') or ''):
            base += 1.0
        if base > best_score:
            best, best_score = p, base
    return (best, best_score) if best_score >= 2.5 else (None, best_score)


def run(limit=None, workers=1, delay=0.45):
    k = key()
    if not k:
        print('缺少 AMAP_KEY：请先 export AMAP_KEY=... 或写入 data-harvest/amap.key')
        return 2
    spots = json.load(open(SPOTS, encoding='utf-8'))
    done = set()
    if os.path.exists(OUT):
        for line in open(OUT, encoding='utf-8'):
            try:
                done.add(json.loads(line)['id'])
            except Exception:
                pass
    todo = [s for s in spots if s['id'] not in done]
    if limit:
        todo = todo[:limit]
    print(f'待采 {len(todo)} 条（已完成 {len(done)}）')

    t0 = time.time()
    hits = 0
    auth_fail = 0
    with open(OUT, 'a', encoding='utf-8') as f, ThreadPoolExecutor(workers) as ex:
        for i, (spot, res) in enumerate(zip(todo, ex.map(lambda s: query(s, k), todo)), 1):
            rec = {'id': spot['id'], 'name': spot['name'], 'province': spot['province']}
            if isinstance(res, dict) and res.get('status') == '0':
                auth_fail += 1
                rec['hit'] = False
                rec['error'] = res.get('info')
                if auth_fail >= 3:
                    f.write(json.dumps(rec, ensure_ascii=False) + '\n')
                    print('连续鉴权失败：', res.get('info'), '—— 请检查 key 是否完成实名认证/是否勾选 Web 服务')
                    break
            else:
                p, score = pick(res, spot)
                if p:
                    b = p.get('business') or {}
                    loc = (p.get('location') or '').split(',')
                    rec.update({
                        'hit': True, 'score': score, 'poi_id': p.get('id'), 'poi_name': p.get('name'),
                        'address': p.get('address'), 'pname': p.get('pname'), 'cityname': p.get('cityname'),
                        'adname': p.get('adname'), 'typecode': p.get('typecode'), 'type': p.get('type'),
                        'tel': b.get('tel') or p.get('tel'),
                        'open_today': b.get('opentime_today'),
                        'open_week': b.get('opentime_week'),
                        'rating': b.get('rating'), 'cost': b.get('cost'),
                        'tag': b.get('tag'),
                    })
                    if len(loc) == 2:
                        rec['lng'], rec['lat'] = loc[0], loc[1]
                    hits += 1
                else:
                    rec['hit'] = False
            f.write(json.dumps(rec, ensure_ascii=False) + '\n')
            if i % 50 == 0:
                f.flush()
                print(f'  {i}/{len(todo)} 命中 {hits} {time.time()-t0:.0f}s', flush=True)
            time.sleep(delay)
    print(f'完成：{len(todo)} 条，命中 {hits}，耗时 {time.time()-t0:.0f}s -> {OUT}')
    return 0


def check():
    k = key()
    if not k:
        print('没有 key。先 export AMAP_KEY=xxx')
        return 2
    for name, city in (('古北水镇', '北京'), ('千岛湖', '杭州'), ('长白山北景区', '白山')):
        try:
            r = get(V5, {'key': k, 'keywords': name, 'region': city, 'city_limit': 'true',
                         'show_fields': 'business,photos', 'page_size': 3, 'page_num': 1})
        except Exception as e:
            print(name, '请求失败', e)
            continue
        pois = r.get('pois') or []
        spot = {'name': name, 'province': city, 'city': city}
        chosen, sc = pick(pois, spot)
        print('——', name, r.get('status'), r.get('info'), '| 候选', len(pois), '| 选中得分', sc)
        for p in ([chosen] if chosen else []):
            b = p.get('business') or {}
            print('    ✓', p.get('name'), '|', p.get('address'), '|', p.get('location'),
                  '| tel', b.get('tel'), '| 今日', b.get('opentime_today'),
                  '| 全周', (b.get('opentime_week') or '')[:40], '| 评分', b.get('rating'))
        for p in pois[:3]:
            print('     候选:', p.get('name'), '|', p.get('pname'), p.get('cityname'))
    return 0


HMS = re.compile(r'(\d{1,2}[:：]\d{2})\s*[-—~至]\s*(\d{1,2}[:：]\d{2})')


def short_time(open_week, open_today):
    """百科的时间文本又长又脏，高德的结构化文本也长；
    前台只显示「09:00-22:30」这种一句话，全周细节留在后台。"""
    for src in (open_today, open_week):
        if not src:
            continue
        if '24小时' in src:
            return '24 小时开放'
        m = HMS.search(src)
        if m:
            return m.group(1).replace('：', ':') + '-' + m.group(2).replace('：', ':')
    return ''


def plan():
    """把采集结果折成回写参数：只补空字段，不覆盖已有的人工核实值。"""
    spots = {s['id']: s for s in json.load(open(SPOTS, encoding='utf-8'))}
    a, o, t, g, r = [], [], [], [], []
    n = skip = 0
    for line in open(OUT, encoding='utf-8'):
        rec = json.loads(line)
        if not rec.get('hit'):
            continue
        s = spots.get(rec['id']) or {}
        prov = (rec.get('province') or '')[:2]
        # 跨省命中一律丢掉，宁可空着
        if prov and prov not in (rec.get('pname') or ''):
            skip += 1
            continue
        n += 1
        addr = (rec.get('address') or '').strip()
        if addr and not (s.get('address') or '').strip():
            a.append((rec['id'], addr))
        st = short_time(rec.get('open_week'), rec.get('open_today'))
        if st and not (s.get('open_time') or '').strip():
            o.append((rec['id'], st))
        if rec.get('tel'):
            t.append((rec['id'], rec['tel'][:60]))
        if rec.get('lng'):
            g.append((rec['id'], rec['lng'], rec['lat'], rec.get('poi_id') or ''))
        if rec.get('rating'):
            try:
                r.append((rec['id'], float(rec['rating'])))
            except Exception:
                pass

    def dump(name, rows, fmt, per=60):
        with open(os.path.join(DH, name), 'w', encoding='utf-8') as f:
            for i in range(0, len(rows), per):
                f.write(','.join(fmt(x) for x in rows[i:i + per]) + '\n')

    dump('sql_amap_a.txt', a, lambda x: '(%d,%s)' % (x[0], json.dumps(x[1], ensure_ascii=False)))
    dump('sql_amap_o.txt', o, lambda x: '(%d,%s)' % (x[0], json.dumps(x[1], ensure_ascii=False)))
    dump('sql_amap_t.txt', t, lambda x: '(%d,%s)' % (x[0], json.dumps(x[1], ensure_ascii=False)))
    dump('sql_amap_g.txt', g, lambda x: '(%d,%s,%s,%s)' % (x[0], x[1], x[2], json.dumps(x[3])))
    dump('sql_amap_r.txt', r, lambda x: '(%d,%s)' % x)
    print(f'可用 {n} 条（跨省剔除 {skip}）：补地址 {len(a)}、补营业时间 {len(o)}、电话 {len(t)}、坐标 {len(g)}、评分 {len(r)}')


if __name__ == '__main__':
    if '--check' in sys.argv:
        sys.exit(check())
    if '--plan' in sys.argv:
        plan()
        sys.exit(0)
    n = None
    for a in sys.argv[1:]:
        if a.isdigit():
            n = int(a)
    sys.exit(run(n))
