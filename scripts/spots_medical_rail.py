#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
景区 · 到院车程与最近高铁站（高德周边检索 + 驾车路径）

为什么不用直线距离：山区/绕湖景区直线 10 公里常常要开 40 分钟，报价与行程都会错。
本脚本对每个候选做一次真实驾车路径规划，取 duration。

用法：
    export AMAP_KEY=$(cat ~/.amap_key)
    python3 spots_medical_rail.py 输入.csv 输出.csv

输入列：id, 名称, lng, lat
输出列：追加 医院候选1..3（名称/等级未知/驾车分钟/直线米）、最近医院、到院分钟、车站候选1..3、最近车站、高铁分钟
"""

import csv
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

K = os.environ.get("AMAP_KEY", "")
AROUND = "https://restapi.amap.com/v3/place/around"
DRIVE = "https://restapi.amap.com/v3/direction/driving"
SLEEP = 0.32

# 公立/二级以上特征（强）
HOS_STRONG = re.compile(r"(人民医院|中心医院|市医院|区医院|县医院|总医院|第[一二三四五六七八九十]人民医院|"
                        r"大学.{0,10}(医院|附属)|医学院.{0,10}附属|附属.{0,10}医院|职工医院|铁路医院)")
# 弱特征（中医院、第X医院等，可能是民营小馆）
HOS_WEAK = re.compile(r"(中医院|中医医院|第[一二三四五六七八九十]医院|妇幼|保健院)")
# 明确排除：摊点、服务站、校医院、乡镇村一级、非医疗机构
HOS_EXCLUDE = re.compile(r"(茶摊|服务站|卫生服务|卫生所|卫生院|社区卫生|校医院|健康管理|体检|"
                         r"大药房|药店|药房|门诊|诊所|专科|康复|护理|养老|口腔|眼科|骨科|精神|"
                         r"传染|美容|采血|血站|疾控|防疫|牙科|动物|宠物|镇|乡|村|研究所)")
RAIL_EXCLUDE = re.compile(r"(地铁|轻轨|有轨|公交|客运|汽车)")


SUB = re.compile(r"(感染科|烧伤科|办公楼|住院楼|住院部|门诊部|急诊科|急诊|体检中心|"
                 r"停车场.*|出入口.*|\d+号楼|第[一二三四五六七八九十]住院部|发热门诊|"
                 r"传染病区|医技楼|综合楼|行政楼|感染性疾病科|放射科|内科大楼|外科大楼|"
                 r"急救部|急救中心|抢救室|手术室|检验科)")


def base_name(n):
    """把「蓟州区人民医院感染科」「天津市第五中心医院第二住院部」收敛到主实体名"""
    x = re.sub(r"[（(].*?[)）]", "", n)
    x = SUB.sub("", x)
    x = re.sub(r"(院区|分院)$", "", x)
    return x.strip() or n


def S(v):
    return v if isinstance(v, str) else ("" if not v else str(v))


def get(url, params):
    u = url + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(u, headers={"User-Agent": "spots-mr/1.0"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


def around(lng, lat, types, radius=50000, n=25):
    d = get(AROUND, {"key": K, "location": f"{lng},{lat}", "types": types,
                     "radius": radius, "offset": n, "page": 1, "extensions": "base"})
    out = []
    for p in (d.get("pois") or []):
        out.append({"name": S(p.get("name")), "loc": S(p.get("location")),
                    "dist": int(S(p.get("distance")) or 0), "adname": S(p.get("adname"))})
    out.sort(key=lambda x: x["dist"])
    return out


def drive_min(origin, dest):
    d = get(DRIVE, {"key": K, "origin": origin, "destination": dest, "extensions": "base"})
    try:
        p = d["route"]["paths"][0]
        return int(p["duration"]) // 60, int(p["distance"]) // 1000
    except Exception:  # noqa: BLE001
        return None, None


def main():
    if not K:
        print("缺 AMAP_KEY")
        sys.exit(2)
    src, dst = sys.argv[1], sys.argv[2]
    rows = list(csv.DictReader(open(src, encoding="utf-8-sig")))
    print(f"{len(rows)} 家\n")

    out = []
    hits = {"both": 0, "hos_only": 0, "rail_only": 0, "none": 0}
    for i, r in enumerate(rows, 1):
        lng, lat = r["lng"].strip(), r["lat"].strip()
        origin = f"{lng},{lat}"

        # 医院：先粗筛，再对前 3 个候选各算一次驾车
        all_h = around(lng, lat, "090100", 50000)
        hs = [h for h in all_h if not HOS_EXCLUDE.search(h["name"])]
        strong = [h for h in hs if HOS_STRONG.search(h["name"])]
        weak = [h for h in hs if HOS_WEAK.search(h["name"])]
        # 优先强特征；强特征一家都没有时才退到弱特征（并标注需核等级）
        picked, seen = [], set()
        for h in (strong if strong else weak):
            b = base_name(h["name"])
            if b in seen:
                continue
            seen.add(b)
            picked.append({"name": b, "loc": h["loc"], "dist": h["dist"], "adname": h["adname"]})
        hs = picked[:3]
        for h in hs:
            m, km = drive_min(origin, h["loc"])
            h["min"], h["km"] = m, km
            time.sleep(SLEEP)

        # 车站
        rs = [s for s in around(lng, lat, "150200", 60000)
              if not RAIL_EXCLUDE.search(s["name"])]
        rs = rs[:3]
        for s in rs:
            m, km = drive_min(origin, s["loc"])
            s["min"], s["km"] = m, km
            time.sleep(SLEEP)

        rec = dict(r)
        for j in range(3):
            h = hs[j] if j < len(hs) else None
            rec[f"医院{j+1}"] = h["name"] if h else ""
            rec[f"医院{j+1}直线米"] = h["dist"] if h else ""
            rec[f"医院{j+1}驾车分"] = (h["min"] if h and h["min"] is not None else "") if h else ""
        rec["最近医院"] = hs[0]["name"] if hs else ""
        rec["到院分钟"] = (hs[0]["min"] if hs and hs[0]["min"] is not None else "") if hs else ""
        for j in range(3):
            s = rs[j] if j < len(rs) else None
            rec[f"车站{j+1}"] = s["name"] if s else ""
            rec[f"车站{j+1}驾车分"] = (s["min"] if s and s["min"] is not None else "") if s else ""
        rec["最近车站"] = rs[0]["name"] if rs else ""
        rec["高铁分钟"] = (rs[0]["min"] if rs and rs[0]["min"] is not None else "") if rs else ""

        if hs and rs:
            hits["both"] += 1
        elif hs:
            hits["hos_only"] += 1
        elif rs:
            hits["rail_only"] += 1
        else:
            hits["none"] += 1
        out.append(rec)
        if i % 10 == 0:
            print(f"  进度 {i}/{len(rows)} {hits}")

    fields = list(rows[0].keys()) + [
        "医院1", "医院1直线米", "医院1驾车分", "医院2", "医院2直线米", "医院2驾车分",
        "医院3", "医院3直线米", "医院3驾车分", "最近医院", "到院分钟",
        "车站1", "车站1驾车分", "车站2", "车站2驾车分", "车站3", "车站3驾车分",
        "最近车站", "高铁分钟"]
    with open(dst, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(out)
    print(f"\n完成 {hits}\nCSV → {dst}")
    print("注意：医院等级不在高德字段里，output 的「最近医院」只是候选，等级需另行核实。")


if __name__ == "__main__":
    main()
