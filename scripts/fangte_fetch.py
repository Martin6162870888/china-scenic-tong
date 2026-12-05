#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""补齐方特系乐园的公开信息：高德 POI（地址/电话/坐标/营业时间）+ 百科（门票/简介）。

只处理 DB 里没有的 12 个乐园 + 5 个字段缺失的存量乐园。
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

DH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data-harvest')
KEY = os.environ.get('AMAP_KEY', '').strip()
if not KEY:
    sys.exit('缺少 AMAP_KEY')

V5 = 'https://restapi.amap.com/v5/place/text'
BAIKE = ('https://baike.baidu.com/api/openapi/BaikeLemmaCardApi'
         '?scope=103&format=json&appid=379020&bk_length=600&bk_key=')

# 待补采：DB 里没有的乐园（city 为高德检索用）
NEW = [
    ('宁波熊出没欢乐港湾', '宁波', '浙江'),
    ('济宁方特东方欲晓', '济宁', '山东'),
    ('鹰潭方特东方神画', '鹰潭', '江西'),
    ('宜春熊出没乐园', '宜春', '江西'),
    ('鹰潭方特水上乐园', '鹰潭', '江西'),
    ('临海熊出没探险乐园', '台州', '浙江'),
    ('天津方特水上乐园', '天津', '天津'),
    ('台州方特水上乐园', '台州', '浙江'),
    ('宜春方特水上乐园', '宜春', '江西'),
    ('临海熊出没水上乐园', '台州', '浙江'),
    ('徐州方特水上乐园', '徐州', '江苏'),
    ('资阳方特国色春秋', '资阳', '四川'),
]

# 存量但缺字段的（只补空，不覆盖）
GAP = [
    ('泰安方特欢乐世界', '泰安', '山东'),
    ('赣州方特东方欲晓', '赣州', '江西'),
    ('青岛方特梦幻王国', '青岛', '山东'),
    ('长沙方特东方神画', '长沙', '湖南'),
    ('邯郸方特国色春秋', '邯郸', '河北'),
    ('太原方特东方神画', '太原', '山西'),
    ('宁波方特东方神画', '宁波', '浙江'),
    ('嘉峪关方特丝路神画', '嘉峪关', '甘肃'),
]

FACILITY = re.compile(r'停车场|售票处|游客中心|服务中心|卫生间|出入口|检票口|酒店|宾馆|餐厅|商店|超市')


def get(url, timeout=15):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 scenic-mice'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode('utf-8', 'ignore')


def norm(s):
    return re.sub(r'[\s·・\-—（）()、,，.。\'"]', '', s or '')


def amap(name, city):
    q = {'key': KEY, 'keywords': name, 'region': city, 'city_limit': 'true',
         'page_size': 10, 'page_num': 1, 'show_fields': 'business'}
    try:
        d = json.loads(get(V5 + '?' + urllib.parse.urlencode(q)))
    except Exception as e:
        return {'error': str(e)}
    if d.get('status') != '1':
        return {'error': d.get('info'), 'code': d.get('infocode')}
    target = norm(name)
    best, score = None, 0
    for p in d.get('pois') or []:
        n = norm(p.get('name'))
        if not n or FACILITY.search(p.get('name') or ''):
            continue
        s = 0
        if n == target:
            s = 3
        elif target in n or n in target:
            s = 2 if min(len(n), len(target)) / max(len(n), len(target)) >= 0.7 else 1
        if s > score:
            best, score = p, s
    if not best:
        return {'error': 'no-match'}
    b = best.get('business') or {}
    lng, lat = (best.get('location') or ',').split(',')
    return {
        'poi_name': best.get('name'),
        'address': best.get('address'),
        'tel': b.get('tel'),
        'open_week': b.get('opentime_week'),
        'open_today': b.get('opentime_today'),
        'rating': b.get('rating'),
        'lng': lng, 'lat': lat,
        'poi_id': best.get('id'),
        'pname': best.get('pname'),
        'cityname': best.get('cityname'),
    }


TAG = re.compile(r'<[^>]+>')
NUM = re.compile(r'(\d+(?:\.\d+)?)\s*元')


def baike(name):
    try:
        raw = get(BAIKE + urllib.parse.quote(name))
        d = json.loads(raw)
    except Exception:
        return {}
    out = {}
    for c in d.get('card') or []:
        k = c.get('name') or ''
        v = TAG.sub('', ' '.join(c.get('value') or [])).strip()
        if not v:
            continue
        if '门票' in k or '票价' in k:
            out['ticket_text'] = v
            nums = [float(x) for x in NUM.findall(v) if 0 < float(x) <= 800]
            if nums:
                out['ticket_min'], out['ticket_max'] = int(min(nums)), int(max(nums))
        if '开放时间' in k or '营业时间' in k:
            out['open_text'] = v
        if '地址' in k:
            out['addr_text'] = v
    out['title'] = d.get('title')
    out['desc'] = TAG.sub('', d.get('abstract') or '')[:220]
    return out


def main():
    out = []
    for name, city, prov in NEW + GAP:
        rec = {'name': name, 'city': city, 'province': prov, 'is_new': (name, city, prov) in NEW}
        rec['amap'] = amap(name, city)
        time.sleep(0.5)
        rec['baike'] = baike(name)
        time.sleep(0.4)
        hit = 'OK' if rec['amap'].get('address') else 'MISS'
        print(f"{hit} {name} | {rec['amap'].get('address')} | 票 {rec['baike'].get('ticket_min')}-{rec['baike'].get('ticket_max')}")
        out.append(rec)
    os.makedirs(DH, exist_ok=True)
    with open(os.path.join(DH, 'fangte_fetch.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('saved', len(out))


if __name__ == '__main__':
    main()
