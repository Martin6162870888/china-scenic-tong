#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
high德地图地址校准（批量）

用途：把 wellness_bases 的地址校准成坐标与行政区，减少「片区/城市级」地址带来的误差。
输出：① 填好坐标的 CSV；② 可直接执行的 UPDATE SQL。

用法：
    export AMAP_KEY=你的key
    python3 amap_calibrate.py 待校准清单.csv 输出.csv

前置：高德开放平台（lbs.amap.com）注册 → 创建应用 → 添加「Web服务」Key（免费，日配额足够）。
说明：无 Key 时脚本直接退出并提示，不做任何猜测填充。

策略（按优先级降级）：
    1) 地理编码 /v3/geocode/geo   —— 地址完整时最准
    2) POI 搜索 /v3/place/text    —— 地址只有片区/城市级时，用机构名反查
    3) 都失败 → 留空，标 needs_manual，绝不猜
"""

import csv
import json
import os
import sys
import time
import urllib.parse
import urllib.request

GEO = "https://restapi.amap.com/v3/geocode/geo"
POI = "https://restapi.amap.com/v3/place/text"
QPS_SLEEP = 0.36  # 个人开发者常见限速 3 次/秒


def call(url, params):
    q = urllib.parse.urlencode(params)
    req = urllib.request.Request(f"{url}?{q}", headers={"User-Agent": "wellness-calibrate/1.0"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def geocode(key, address, city):
    d = call(GEO, {"key": key, "address": address, "city": city or "", "output": "JSON"})
    if d.get("status") != "1" or not d.get("geocodes"):
        return None
    g = d["geocodes"][0]
    lng, lat = g["location"].split(",")
    return {
        "lng": lng, "lat": lat,
        "adcode": g.get("adcode", ""),
        "formatted": g.get("formatted_address", ""),
        "level": g.get("level", ""),
        "method": "geocode",
    }


def poi(key, name, city):
    d = call(POI, {"key": key, "keywords": name, "city": city or "", "citylimit": "false",
                   "offset": 5, "page": 1, "extensions": "base", "output": "JSON"})
    if d.get("status") != "1" or not d.get("pois"):
        return None
    p = d["pois"][0]
    lng, lat = p["location"].split(",")
    return {
        "lng": lng, "lat": lat,
        "adcode": p.get("adcode", ""),
        "formatted": p.get("name", ""),
        "level": "POI",
        "method": "poi",
    }


def sql_quote(s):
    return "'" + str(s).replace("'", "''") + "'"


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    key = os.environ.get("AMAP_KEY", "").strip()
    if not key:
        print("缺 AMAP_KEY。高德开放平台申请「Web服务」Key 后重跑：export AMAP_KEY=xxx")
        sys.exit(2)

    src, dst = sys.argv[1], sys.argv[2]
    with open(src, encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    print(f"共 {len(rows)} 家待校准")

    ok = fail = 0
    sql = ["-- 高德地图校准结果（由 amap_calibrate.py 生成）",
           "-- 执行前请人工过一遍；只更新坐标与行政区，不动业务字段", ""]
    for i, r in enumerate(rows, 1):
        name = r.get("名称", "").strip()
        addr = "".join([r.get("省", ""), r.get("市区县", ""), r.get("地址", "")]).strip()
        city = r.get("省", "").strip()
        got = None
        try:
            got = geocode(key, addr, city)
            time.sleep(QPS_SLEEP)
            if not got:
                got = poi(key, name, city)
                time.sleep(QPS_SLEEP)
        except Exception as e:  # noqa: BLE001
            print(f"  [{i}] {name} 请求异常：{e}")

        if got:
            r.update({"高德经度": got["lng"], "高德纬度": got["lat"],
                      "高德行政区": got["adcode"], "高德匹配名": got["formatted"],
                      "是否已校准": got["method"]})
            sql.append(
                "UPDATE wellness_bases SET lng = {lng}, lat = {lat}, "
                "amap_checked_at = current_date, amap_match = {m} "
                "WHERE name = {n};".format(
                    lng=got["lng"], lat=got["lat"], m=sql_quote(got["method"]), n=sql_quote(name))
            )
            ok += 1
        else:
            r["是否已校准"] = "needs_manual"
            fail += 1
        if i % 20 == 0:
            print(f"  进度 {i}/{len(rows)}，成功 {ok}，待人工 {fail}")

    with open(dst, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    with open(dst.replace(".csv", ".sql"), "w", encoding="utf-8") as f:
        f.write("\n".join(sql))

    print(f"完成：成功 {ok}，需人工核 {fail}")
    print(f"CSV → {dst}\nSQL → {dst.replace('.csv', '.sql')}")
    print("注意：POI 匹配命中同名机构时，需人工核对「高德匹配名」是否为目标机构。")


if __name__ == "__main__":
    main()
