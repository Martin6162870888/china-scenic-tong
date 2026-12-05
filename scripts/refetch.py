#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""对首轮未命中的景区做定向补采（换关键词变体、低并发，避免被限流）。"""
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harvest as H

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(BASE, 'data-harvest')


def load_merged(kind):
    d = {}
    for name in (f'{kind}.merged.jsonl', f'{kind}.jsonl'):
        p = os.path.join(OUT, name)
        if not os.path.exists(p):
            continue
        for line in open(p, encoding='utf-8'):
            try:
                r = json.loads(line)
            except Exception:
                continue
            if r.get('hit') or r['id'] not in d:
                d[r['id']] = r
    return d


def baike_variant(spot, kw):
    """用指定关键词再查一次百科，命中即返回。"""
    d = H.fetch_card(kw)
    if not d or not d.get('card'):
        return None
    card = H.card_map(d.get('card'))
    rec = {'id': spot['id'], 'name': spot['name'], 'province': spot['province'],
           'src': 'baike', 'query': kw, 'hit': bool(card), 'title': d.get('title')}
    rec['location'] = card.get('地理位置') or card.get('地址')
    rec['open_time'] = card.get('开放时间')
    rec['ticket_text'] = card.get('门票价格')
    rec['level'] = card.get('景点级别')
    rec['ticket_text'] = card.get('门票价格')
    tp = H.parse_ticket(rec['ticket_text'])
    if tp:
        rec['ticket_min'], rec['ticket_max'], rec['ticket_note'] = tp
    return rec


def run(kind, workers=3):
    merged = load_merged(kind)
    spots = [s for s in json.load(open(H.SPOTS, encoding='utf-8'))
             if not merged.get(s['id'], {}).get('hit')]
    print(f'{kind}: 待补 {len(spots)} 条', flush=True)
    path = os.path.join(OUT, f'{kind}.extra.jsonl')
    done = 0
    with open(path, 'a', encoding='utf-8') as f, ThreadPoolExecutor(workers) as ex:
        def work(s):
            if kind == 'baike':
                for kw in H.name_variants(s['name'])[1:]:
                    r = baike_variant(s, kw)
                    if r:
                        return r
                return None
            for kw in H.name_variants(s['name']):
                s2 = dict(s, name=kw)
                r = H.do_qunar(s2)
                if r.get('hit'):
                    r['id'] = s['id']
                    r['name'] = s['name']
                    return r
            return None

        for i, rec in enumerate(ex.map(work, spots), 1):
            done += 1
            if rec:
                f.write(json.dumps(rec, ensure_ascii=False) + '\n')
                f.flush()
            if i % 100 == 0:
                print(f'  {i}/{len(spots)}', flush=True)
    print(f'{kind} 补采完成 {done} 条')


if __name__ == '__main__':
    run(sys.argv[1] if len(sys.argv) > 1 else 'baike')
