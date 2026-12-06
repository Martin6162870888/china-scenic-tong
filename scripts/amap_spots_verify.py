#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
景区地标校验 · 高德侧（批量）

与 base 版（amap_calibrate_v2.py）的差别：
  1) 景区的 city 列是「不带市字的城市名」（承德、福州、重庆），不能当区县比对
  2) 景点名比地址文本更可靠：优先用「名称 + 城市」做 POI 反查，地址只作兜底
  3) 强校验：POI 的省份、城市必须与录入一致，不一致直接 review
     —— 广东有两个赤坎、大理与太仓各有一个沙溪，这类只能靠省市校验挡

用法：
    export AMAP_KEY=$(cat ~/.amap_key)
    python3 amap_spots_verify.py 输入.csv 输出.csv

输入列：id、名称、省、市区县、地址
输出列：追加 高德经度/高德纬度/高德级别/高德省/高德市/高德区县/高德匹配名/方法/状态/说明
"""

import csv
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

GEO = "https://restapi.amap.com/v3/geocode/geo"
POI = "https://restapi.amap.com/v3/place/text"
SLEEP = 0.34

# "POI" 是脚本内部标记：名称反查命中即视为精确
LEVEL_OK = {"POI", "门牌号", "门址", "兴趣点", "单元号", "楼栋", "住宅区", "村庄", "乡镇",
            "道路交叉路口", "道路", "热点商圈"}
GENERIC = {"古镇", "古城", "古村", "景区", "旅游区", "温泉", "度假区", "乐园", "水镇"}

# 高德 typecode 黑名单：地名地址(19)、政府机构(13)、商务住宅(12)、公司企业(17)
# 不加这条，「赤坎古镇」会被匹配到「湛江市赤坎区」这种行政区 POI（同为湛江，省市校验挡不住）
TYPE_BLACK = ("19", "13", "12", "17")


def S(v):
    """高德空字段会返回 [] 而不是 ""，统一成字符串"""
    return v if isinstance(v, str) else ("" if not v else str(v))


def call(url, params):
    q = urllib.parse.urlencode(params)
    req = urllib.request.Request(f"{url}?{q}", headers={"User-Agent": "spot-verify/1.0"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def norm(s):
    s = re.sub(r"[（(].*?[)）]", "", s or "")
    s = re.sub(r"[\s·\-—_、,，.。]", "", s)
    return s


def bare(s):
    """去行政级别后缀，用于城市/省比对"""
    return re.sub(r"(省|市|地区|自治州|盟|特别行政区|自治区|壮族|回族|维吾尔|土家族|苗族|哈尼族|彝族|白族|傣族|侗族|瑶族|自治县|自治旗)", "", s or "")


def similar(a, b):
    a, b = norm(a), norm(b)
    if not a or not b:
        return 0.0
    if a in b or b in a:
        return 1.0
    sa, sb = set(a), set(b)
    return len(sa & sb) / max(len(sa), len(sb))


def geo(key, address, city):
    d = call(GEO, {"key": key, "address": address, "city": city or "", "output": "JSON"})
    if d.get("status") != "1" or not d.get("geocodes"):
        return None
    g = d["geocodes"][0]
    lng, lat = g["location"].split(",")
    return {"lng": lng, "lat": lat, "level": S(g.get("level")), "pname": S(g.get("province")),
            "cityname": S(g.get("city")), "adname": S(g.get("district")),
            "matched": S(g.get("formatted_address")), "method": "geocode"}


def poi(key, name, city):
    d = call(POI, {"key": key, "keywords": name, "city": city or "", "citylimit": "true",
                   "offset": 10, "page": 1, "extensions": "base", "output": "JSON"})
    pois = d.get("pois") or []
    cands = []
    for p in pois:
        cands.append({"name": S(p.get("name")), "sim": round(similar(name, S(p.get("name"))), 2),
                      "pname": S(p.get("pname")), "cityname": S(p.get("cityname")),
                      "adname": S(p.get("adname")), "address": S(p.get("address")),
                      "typecode": S(p.get("typecode")),
                      "lng": p["location"].split(",")[0], "lat": p["location"].split(",")[1]})
    good = [c for c in cands
            if c["sim"] >= 0.55
            and norm(c["name"]) not in GENERIC
            and not c["typecode"].startswith(TYPE_BLACK)]
    good.sort(key=lambda x: -x["sim"])
    return (good[0] if good else None), cands[:3]


def sql_q(s):
    return "'" + str(s).replace("'", "''") + "'"


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    key = os.environ.get("AMAP_KEY", "").strip()
    if not key:
        print("缺 AMAP_KEY")
        sys.exit(2)

    src, dst = sys.argv[1], sys.argv[2]
    rows = list(csv.DictReader(open(src, encoding="utf-8-sig")))
    print(f"待校验 {len(rows)} 家\n")

    out, stats = [], {}
    for i, r in enumerate(rows, 1):
        name = (r.get("名称") or "").strip()
        prov = (r.get("省") or "").strip()
        city = (r.get("市区县") or "").strip()
        addr = (r.get("地址") or "").strip()
        city_q = bare(city)

        g, method, note = None, "", ""
        p, cands = (None, [])
        try:
            p, cands = poi(key, name, city_q)
            time.sleep(SLEEP)
        except Exception as e:  # noqa: BLE001
            print(f"  [{i}] {name} POI 异常 {e}")

        if p:
            g = {"lng": p["lng"], "lat": p["lat"], "level": "POI", "pname": p["pname"],
                 "cityname": p["cityname"], "adname": p["adname"],
                 "matched": p["name"] + " " + p["address"], "method": "poi"}
            method = "poi"
        elif addr:
            try:
                g = geo(key, prov + city + addr, city_q)
                time.sleep(SLEEP)
            except Exception as e:  # noqa: BLE001
                print(f"  [{i}] {name} geocode 异常 {e}")
            method = "geocode"

        status, desc = "ok", ""
        if not g:
            status, desc = "manual", "POI 无匹配且地址地理编码失败"
        else:
            bad = []
            if prov and bare(g["pname"]) and bare(prov) not in bare(g["pname"]) and bare(g["pname"]) not in bare(prov):
                bad.append(f"省不符（录「{prov}」→ 高德「{g['pname']}」）")
            if city and bare(g["cityname"]) and bare(city) not in bare(g["cityname"]) and bare(g["cityname"]) not in bare(city):
                bad.append(f"市不符（录「{city}」→ 高德「{g['cityname']}」）")
            if bad:
                status, desc = "review", "；".join(bad) + "，疑似同名异地，不写入"
            elif g["level"] not in LEVEL_OK:
                status = "review"
                desc = (f"仅解析到「{g['level'] or '未知'}」级（POI 无匹配，地址兜底），"
                        f"不足以定位景区本身，不写入")

        if status == "ok":
            stats["ok"] = stats.get("ok", 0) + 1
        else:
            stats[status] = stats.get(status, 0) + 1

        top = "；".join(f"{c['name']}({c['sim']},{c['cityname']})" for c in cands) or "无候选"
        out.append({**r,
                    "高德经度": (g or {}).get("lng", ""), "高德纬度": (g or {}).get("lat", ""),
                    "高德级别": (g or {}).get("level", ""), "高德省": (g or {}).get("pname", ""),
                    "高德市": (g or {}).get("cityname", ""), "高德区县": (g or {}).get("adname", ""),
                    "高德匹配名": (g or {}).get("matched", top), "方法": method,
                    "状态": status, "说明": desc or note})
        if i % 20 == 0:
            print(f"  进度 {i}/{len(rows)} {stats}")

    fields = list(rows[0].keys()) + ["高德经度", "高德纬度", "高德级别", "高德省", "高德市",
                                     "高德区县", "高德匹配名", "方法", "状态", "说明"]
    with open(dst, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(out)
    print(f"\n完成 {stats}\nCSV → {dst}")


if __name__ == "__main__":
    main()
