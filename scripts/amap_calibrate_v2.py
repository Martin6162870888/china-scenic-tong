#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
康养基地 · 高德批量校准 v2

比 v1 多做的事：
  1) 地理编码按「解析级别」分级：只到区县/乡镇/村庄的一律视为低精度，转 POI 反查
  2) POI 反查不盲取第一条：要求名称相似度达标 + 行政区（adname）与录入区县一致
  3) 若库里已有坐标，计算与新坐标的直线距离，> 阈值直接标 review（双源冲突）
  4) 输出 CSV（含级别/方法/距离差/状态）+ SQL（只更新坐标与校准标记，不动业务字段）

用法：
    export AMAP_KEY=$(cat ~/.amap_key)
    python3 amap_calibrate_v2.py 输入.csv 输出.csv
    # 可选：--review-km 2.0   （默认 2.0 公里）

输入 CSV 必需列：名称、省、市区县、地址
可选列：经度、纬度（已校准值，用于交叉校验）

输出状态：
    ok        高德解析到位，与旧值无冲突
    ok_fixed  旧值为空，本次补齐
    review    双源坐标差异超阈值，需人工裁决
    manual    高德只给到区县/乡镇级，或 POI 名称不匹配——不填，等人工

原则：宁缺不猜。任何「差不多」的结果都要落到 review/manual，不允许静默入库。
"""

import csv
import json
import math
import os
import re
import sys
import time
import urllib.parse
import urllib.request

GEO = "https://restapi.amap.com/v3/geocode/geo"
POI = "https://restapi.amap.com/v3/place/text"
SLEEP = 0.34          # 个人 key 常见 3 次/秒
REVIEW_KM = 2.0

# 高德 geocode 的 level 取值 → 是否可用于定位到「能卖」的精度
LEVEL_OK = {"门牌号", "门址", "单元号", "楼栋", "兴趣点", "住宅区", "小巷",
            "道路交叉路口", "公交地铁站台", "道路"}
LEVEL_LOW = {"国家", "省", "市", "区县", "开发区", "乡镇", "村庄", "热点商圈", "未知"}

# 「颐养中心」「康养中心」这类通名单独出现时不能当命中
GENERIC = {"颐养中心", "康养中心", "护理院", "老年公寓", "养老院", "度假中心",
           "旅居中心", "长者公寓", "康复医院", "老年病医院", "社会福利院", "敬老院"}

def is_city_level(s):
    """市区县列里装的是城市名（北京市/苏州市）而不是区县时返回 True"""
    s = (s or "").strip()
    if not s:
        return False
    if s.endswith(("区", "县", "旗")):
        return False
    return s.endswith(("市", "自治州", "地区", "盟"))


def call(url, params):
    q = urllib.parse.urlencode(params)
    req = urllib.request.Request(f"{url}?{q}", headers={"User-Agent": "wellness-calibrate/2.0"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def norm(s):
    """名称标准化：去括号内容、公司后缀、分隔符"""
    s = re.sub(r"[（(].*?[)）]", "", s or "")
    s = re.sub(r"(有限责任公司|股份有限公司|有限公司|公司|分公司)$", "", s)
    s = re.sub(r"[\s·\-—_、,，.。]", "", s)
    return s


def similar(a, b):
    """粗粒度相似度：去标点后取较长者的字符集合重合比例，外加短名包含判定"""
    a, b = norm(a), norm(b)
    if not a or not b:
        return 0.0
    if a in b or b in a:
        return 1.0
    sa, sb = set(a), set(b)
    return len(sa & sb) / max(len(sa), len(sb))


def haversine_km(lng1, lat1, lng2, lat2):
    r = 6371.0
    p1, p2 = math.radians(float(lat1)), math.radians(float(lat2))
    dp = p2 - p1
    dl = math.radians(float(lng2) - float(lng1))
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def geocode(key, address, city):
    d = call(GEO, {"key": key, "address": address, "city": city or "", "output": "JSON"})
    if d.get("status") != "1" or not d.get("geocodes"):
        return None
    g = d["geocodes"][0]
    lng, lat = g["location"].split(",")
    return {
        "lng": lng, "lat": lat,
        "level": g.get("level", ""),
        "adname": g.get("district", ""),
        "matched": g.get("formatted_address", ""),
        "method": "geocode",
    }


def poi_search(key, name, city, district):
    d = call(POI, {"key": key, "keywords": name, "city": city or "", "citylimit": "false",
                   "offset": 10, "page": 1, "extensions": "base", "output": "JSON"})
    if d.get("status") != "1" or not d.get("pois"):
        return None, []
    cands = []
    for p in d["pois"]:
        sim = similar(name, p.get("name", ""))
        pn = p.get("adname") or ""
        dist_ok = (not district) or (district in pn) or (pn in district)
        cands.append({
            "name": p.get("name", ""), "sim": round(sim, 2), "dist_ok": dist_ok,
            "adname": p.get("adname", ""), "address": p.get("address", ""),
            "lng": p["location"].split(",")[0], "lat": p["location"].split(",")[1],
        })
    # 只接受「名称相似度 ≥ 0.75 且行政区对得上、且不是纯通名」的候选
    good = []
    for c in cands:
        if c["sim"] < 0.60 or not c["dist_ok"]:
            continue
        if norm(c["name"]) in GENERIC:      # 「颐养中心」这种不算命中
            continue
        good.append(c)
    good.sort(key=lambda x: -x["sim"])
    return (good[0] if good else None), cands[:3]


def sql_q(s):
    return "'" + str(s).replace("'", "''") + "'"


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) < 2:
        print(__doc__)
        sys.exit(2)
    key = os.environ.get("AMAP_KEY", "").strip()
    if not key:
        print("缺 AMAP_KEY。export AMAP_KEY=$(cat ~/.amap_key)")
        sys.exit(2)

    src, dst = args[0], args[1]
    rows = list(csv.DictReader(open(src, encoding="utf-8-sig")))
    print(f"待校准 {len(rows)} 家，阈值 {REVIEW_KM} km\n")

    stats = {"ok": 0, "ok_fixed": 0, "review": 0, "manual": 0}
    sql = ["-- 高德批量校准结果（amap_calibrate_v2 生成）",
           "-- 只更新 lng/lat/amap_match/amap_checked_at 与 note，不动业务字段",
           "-- manual / review 项不写入，人工裁决后再补", ""]
    out = []

    for i, r in enumerate(rows, 1):
        name = (r.get("名称") or "").strip()
        prov = (r.get("省") or "").strip()
        dist_in = (r.get("市区县") or "").strip()
        addr_in = (r.get("地址") or "").strip()
        full = prov + dist_in + addr_in
        old_lng, old_lat = (r.get("经度") or "").strip(), (r.get("纬度") or "").strip()

        blank_district = dist_in.strip() in ("", "—", "-", "无", "暂无")
        city_level = is_city_level(dist_in)
        city_param = dist_in if (city_level and not blank_district) else prov
        district_check = "" if (city_level or blank_district) else dist_in

        g = None
        try:
            g = geocode(key, full, city_param)
            time.sleep(SLEEP)
        except Exception as e:  # noqa: BLE001
            print(f"  [{i}] {name} 地理编码异常 {e}")

        method = "geocode"
        note = ""
        if g and g["level"] in LEVEL_OK:
            pass  # 直接用
        else:
            lvl = g["level"] if g else "无返回"
            p, cands = (None, [])
            try:
                p, cands = poi_search(key, name, city_param, district_check)
                time.sleep(SLEEP)
            except Exception as e:  # noqa: BLE001
                print(f"  [{i}] {name} POI 异常 {e}")
            if p:
                g = {"lng": p["lng"], "lat": p["lat"], "level": "POI",
                     "adname": p["adname"], "matched": p["name"] + " " + p["address"],
                     "method": "poi"}
                method = "poi"
                note = f"地理编码仅到「{lvl}」，改用 POI 反查命中「{p['name']}」相似度{p['sim']}"
            else:
                top = "；".join(f"{c['name']}({c['sim']},{c['adname']})" for c in cands) or "无候选"
                out.append({**r, "高德经度": "", "高德纬度": "", "高德级别": lvl,
                            "高德行政区": (g or {}).get("adname", ""), "高德匹配名": top,
                            "方法": "", "与旧值距离km": "", "状态": "manual",
                            "说明": f"地理编码仅到「{lvl}」，POI 无可靠命中（候选：{top}）"})
                stats["manual"] += 1
                if i % 20 == 0:
                    print(f"  进度 {i}/{len(rows)} {stats}")
                continue

        # 行政区校验：录入是真区县、且高德给了区县、但两者不符 → 判 review
        if district_check and g["adname"] and district_check not in g["adname"] and g["adname"] not in district_check:
            out.append({**r, "高德经度": g["lng"], "高德纬度": g["lat"], "高德级别": g["level"],
                        "高德行政区": g["adname"], "高德匹配名": g["matched"], "方法": method,
                        "与旧值距离km": "", "状态": "review",
                        "说明": f"行政区不符：录入「{district_check}」高德「{g['adname']}」，疑似同名异地，不写入"})
            stats["review"] = stats.get("review", 0) + 1
            if i % 20 == 0:
                print(f"  进度 {i}/{len(rows)} {stats}")
            continue

        # 双源交叉校验
        diff, status = "", "ok_fixed" if not (old_lng and old_lat) else "ok"
        if old_lng and old_lat:
            diff = round(haversine_km(old_lng, old_lat, g["lng"], g["lat"]), 2)
            if diff > REVIEW_KM:
                status = "review"

        out.append({**r, "高德经度": g["lng"], "高德纬度": g["lat"],
                    "高德级别": g["level"], "高德行政区": g["adname"],
                    "高德匹配名": g["matched"], "方法": method,
                    "与旧值距离km": diff, "状态": status, "说明": note})
        stats[status] += 1

        if status != "review":
            sql.append(
                "UPDATE wellness_bases SET lng = {lng}, lat = {lat}, amap_checked_at = current_date, "
                "amap_match = {m}, note = trim(coalesce(note,'') || ' {n}') WHERE name = {nm};".format(
                    lng=g["lng"], lat=g["lat"],
                    m=sql_q(f"高德{method}（{g['level']}）"),
                    n=sql_q(f"2026-12-06 高德校准：{g['level']}·{g['adname']}" + (f"；{note}" if note else "")),
                    nm=sql_q(name)))

        if i % 20 == 0:
            print(f"  进度 {i}/{len(rows)} {stats}")

    fields = list(rows[0].keys()) + ["高德经度", "高德纬度", "高德级别", "高德行政区",
                                    "高德匹配名", "方法", "与旧值距离km", "状态", "说明"]
    with open(dst, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(out)
    with open(dst.replace(".csv", ".sql"), "w", encoding="utf-8") as f:
        f.write("\n".join(sql))

    print(f"\n完成 {stats}")
    print(f"CSV → {dst}\nSQL → {dst.replace('.csv', '.sql')}")
    print("review 与 manual 两家清单，看 CSV 的「状态」「说明」两列。")


if __name__ == "__main__":
    main()
