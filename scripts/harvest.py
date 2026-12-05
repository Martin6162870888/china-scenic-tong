#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
景区信息采集：百度百科开放 API + 去哪儿门票列表接口
两个源都不需要密钥，输出到 data-harvest/<source>.jsonl，可断点续跑。

用法：
  python3 harvest.py baike  [limit]
  python3 harvest.py qunar  [limit]
  python3 harvest.py both   [limit]
"""
import json
import os
import re
import sys
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(BASE, 'data-harvest')
SPOTS = '/tmp/spots_all.json'
UA = ('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')

lock = threading.Lock()


def get(url, timeout=15, tries=2):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={
                'User-Agent': UA,
                'Accept': 'application/json,text/html;q=0.9',
                'Accept-Language': 'zh-CN,zh;q=0.9',
            })
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode('utf-8', 'ignore')
        except Exception:
            if i == tries - 1:
                return ''
            time.sleep(0.8)
    return ''


def load_done(path):
    done = set()
    if os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            for line in f:
                try:
                    done.add(json.loads(line)['id'])
                except Exception:
                    pass
    return done


# ───────────────────────── 百度百科 ─────────────────────────

TAG = re.compile(r'<[^>]+>')

# 景区名常见后缀，比对与变体查询时去掉
STRIP_SUFFIX = re.compile(r'(国家)?(风景名胜区|旅游景区|旅游度假区|度假区|景区|风景名胜|旅游区|'
                          r'风景区|主题公园|博物[馆院]|遗址公园|公园)$')


def clean(s):
    s = TAG.sub('', s or '')
    s = re.sub(r'\[\d+\]|\s+', ' ', s)
    return s.strip()


def card_map(card):
    m = {}
    for c in card or []:
        name = clean(c.get('name'))
        val = ' '.join(clean(v) for v in (c.get('value') or []))
        if name and val:
            m[name] = val
    return m


NUM = re.compile(r'(\d+(?:\.\d+)?)\s*元')
RANGE = re.compile(r'(\d+(?:\.\d+)?)\s*(?:~|～|-|－|—|至)\s*(\d+(?:\.\d+)?)\s*元')
KW_LOW = re.compile(r'淡季|平日|优惠|学生|儿童|优待|半价|老年|周中')
KW_HIGH = re.compile(r'旺季|节假日|周末|成人|全价|挂牌|特定日|高峰|法定|春节|暑期')


def parse_ticket(text):
    """返回 (min, max, 说明)。只认“元”前面的数，避免把日期/面积当票价。"""
    if not text:
        return None
    t = text.replace('，', ',').replace('；', ',')
    if re.search(r'免费|不收费|免门票', t) and not NUM.search(t):
        return (0, 0, '免费')
    lows, highs, others = [], [], []
    for seg in [s for s in re.split(r'[,;。、]', t) if s.strip()]:
        r = RANGE.search(seg)
        if r:
            a, b = float(r.group(1)), float(r.group(2))
            if 0 < a <= 3000 and 0 < b <= 3000:
                if KW_LOW.search(seg) and not KW_HIGH.search(seg):
                    lows += [a, b]
                elif KW_HIGH.search(seg) and not KW_LOW.search(seg):
                    highs += [a, b]
                else:
                    others += [a, b]
            continue
        m = NUM.search(seg)
        if not m:
            continue
        v = float(m.group(1))
        if v <= 0 or v > 3000:
            continue
        if KW_LOW.search(seg) and not KW_HIGH.search(seg):
            lows.append(v)
        elif KW_HIGH.search(seg) and not KW_LOW.search(seg):
            highs.append(v)
        else:
            others.append(v)
    pool = lows + highs + others
    if not pool:
        return None
    lo = min(lows) if lows else min(pool)
    hi = max(highs) if highs else max(pool)
    if lo > hi:
        lo, hi = hi, lo
    note = re.sub(r'\s+', '', text)[:40]
    return (lo, hi, note)


def name_variants(name):
    """百科里景区词条名常与库内简称不一致，多试几种写法。"""
    out = [name]
    base = re.sub(r'[（(][^）)]*[）)]', '', name).strip()
    if base and base != name:
        out.append(base)
    cut = STRIP_SUFFIX.sub('', base or name).strip()
    if cut and cut not in out and len(cut) >= 2:
        out.append(cut)
    if '·' in name:
        for part in name.split('·'):
            part = part.strip()
            if len(part) >= 2 and part not in out:
                out.append(part)
    return out[:4]


def fetch_card(kw):
    url = ('https://baike.baidu.com/api/openapi/BaikeLemmaCardApi?scope=103&format=json'
           '&appid=379020&bk_length=600&bk_key=' + urllib.parse.quote(kw))
    raw = get(url)
    if not raw or not raw.strip().startswith('{'):
        return None
    try:
        return json.loads(raw)
    except Exception:
        return None


def do_baike(spot):
    name = spot['name']
    d = None
    used = name
    for kw in name_variants(name):
        d = fetch_card(kw)
        if d and d.get('card'):
            used = kw
            break
    rec = {'id': spot['id'], 'name': name, 'province': spot['province'], 'src': 'baike', 'query': used}
    if not d:
        rec['hit'] = False
        return rec
    card = card_map(d.get('card'))
    rec['hit'] = bool(card)
    rec['title'] = d.get('title')
    rec['desc'] = clean(d.get('desc'))
    rec['location'] = card.get('地理位置') or card.get('地址')
    rec['open_time'] = card.get('开放时间')
    rec['ticket_text'] = card.get('门票价格')
    rec['level'] = card.get('景点级别')
    rec['area'] = card.get('占地面积')
    rec['climate'] = card.get('气候条件')
    tp = parse_ticket(rec['ticket_text'])
    if tp:
        rec['ticket_min'], rec['ticket_max'], rec['ticket_note'] = tp
    return rec


# ───────────────────────── 去哪儿 ─────────────────────────

STRIP = re.compile(r'(国家|级)?(风景名胜区|旅游景区|旅游度假区|度假区|景区|风景名胜|旅游区|公园|乐园|博物[馆院]|'
                   r'文化?旅游?区?|风景区|遗址|古城|古镇)$')


def norm(s):
    s = re.sub(r'[\s·・\-—（）()、,，.。\'"]', '', s or '')
    s = STRIP.sub('', s)
    s = STRIP_SUFFIX.sub('', s)
    return s


def do_qunar(spot):
    name = spot['name']
    kw = name.replace(' · ', ' ')
    url = ('https://piao.qunar.com/ticket/list.json?keyword=' + urllib.parse.quote(kw) +
           '&region=&from=mps_search_suggest')
    raw = get(url)
    rec = {'id': spot['id'], 'name': name, 'province': spot['province'],
           'city': spot['city'], 'src': 'qunar'}
    if not raw:
        rec['hit'] = False
        return rec
    try:
        d = json.loads(raw)
        lst = ((d.get('data') or {}).get('sightList') or [])
    except Exception:
        rec['hit'] = False
        return rec

    target = norm(name)
    prov = (spot.get('province') or '')[:2]
    best, best_score = None, 0
    for s in lst:
        n = norm(s.get('sightName') or '')
        score = 0
        if n == target:
            score = 3
        elif target and (target in n or n in target):
            score = 2
        elif target and target[:3] in n:
            score = 1
        if score == 0:
            continue
        districts = (s.get('districts') or '')
        if prov and prov in districts:
            score += 2
        if score > best_score:
            best, best_score = s, score
    if not best or best_score < 2:
        rec['hit'] = False
        return rec

    rec['hit'] = True
    rec['match'] = best.get('sightName')
    rec['score'] = best_score
    rec['address'] = best.get('address')
    rec['point'] = best.get('point')
    rec['districts'] = best.get('districts')
    rec['intro'] = best.get('intro')
    rec['sale_count'] = best.get('saleCount')
    rec['qunar_price'] = best.get('qunarPrice')
    rec['discount'] = best.get('discount')
    rec['sight_id'] = best.get('sightId')
    rec['free'] = best.get('free')
    pl = (((best.get('price') or {}).get('sightPrice') or {}).get('priceList') or [])
    rec['tickets'] = [{'name': t.get('typeName'), 'price': t.get('qunarPrice')} for t in pl][:8]
    try:
        qp = float(best.get('qunarPrice') or 0)
        dc = float(best.get('discount') or 0)
        if qp > 0 and 0 < dc < 10:
            rec['market_price'] = round(qp / (dc / 10.0), -1)
    except Exception:
        pass
    return rec


# ───────────────────────── 主流程 ─────────────────────────

def run(kind, limit=None, workers=6, delay=0.0):
    spots = json.load(open(SPOTS, encoding='utf-8'))
    out_path = os.path.join(OUT, kind + '.jsonl')
    done = load_done(out_path)
    todo = [s for s in spots if s['id'] not in done]
    if limit:
        todo = todo[:limit]
    fn = do_baike if kind == 'baike' else do_qunar
    t0 = time.time()
    hits = 0
    with open(out_path, 'a', encoding='utf-8') as f, ThreadPoolExecutor(workers) as ex:
        for i, rec in enumerate(ex.map(fn, todo), 1):
            with lock:
                f.write(json.dumps(rec, ensure_ascii=False) + '\n')
                if i % 50 == 0:
                    f.flush()
            hits += 1 if rec.get('hit') else 0
            if delay:
                time.sleep(delay)
            if i % 100 == 0:
                print(f'  {kind} {i}/{len(todo)} hit={hits} {time.time()-t0:.0f}s', flush=True)
    print(f'{kind}: {len(todo)} 条, 命中 {hits}, 耗时 {time.time()-t0:.0f}s -> {out_path}')


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'both'
    lim = int(sys.argv[2]) if len(sys.argv) > 2 else None
    if what in ('baike', 'both'):
        run('baike', lim, workers=8)
    if what in ('qunar', 'both'):
        run('qunar', lim, workers=4, delay=0.15)
