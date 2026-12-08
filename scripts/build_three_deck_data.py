#!/usr/bin/env python3
"""Build outputs/three-deck/data.js from the saved samples.

Every number shown in the 3D deck comes from this file. Core totals are asserted
so a changed source file stops the build instead of silently changing the talk.
"""

import csv
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
ROLES = (
    "디지털 콘텐츠 디자인", "반도체 공정기술", "프론트엔드 개발",
    "콘텐츠 마케팅", "총무·사무지원",
)
ENTRY = {"신입만", "무경력 지원 가능"}
AI_LEVELS = ("필수", "우대", "주요업무만", "미언급", "판단 불가")


def read_coded(path):
    with ZipFile(path) as book:
        strings = ["".join(n.itertext()) for n in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        sheet = ET.fromstring(book.read("xl/worksheets/sheet2.xml"))
    headers, rows = {}, []
    for xml_row in sheet.findall(f"./{NS}sheetData/{NS}row"):
        cells = {}
        for cell in xml_row.findall(f"./{NS}c"):
            value = cell.findtext(f"{NS}v")
            if value is not None:
                col = re.sub(r"\d+", "", cell.attrib["r"])
                cells[col] = strings[int(value)] if cell.get("t") == "s" else value
        if "공고 ID" in cells.values() and "경력 판정" in cells.values():
            headers = cells
            continue
        named = {headers[c]: v for c, v in cells.items() if c in headers}
        if named.get("공고 ID"):
            rows.append({
                "id": named["공고 ID"],
                "role": named["직무"], "company": named["회사"],
                "career": named["경력 판정"], "ai": named["AI 직무 판정"],
            })
    return rows


def read_certified(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        return [
            {"role": r["target_role"], "company": r["company_name"],
             "career": r["career_requirement"], "ai": r["ai_requirement"]}
            for r in csv.DictReader(source)
        ]


def tally(rows):
    for r in rows:
        assert r["career"] in ENTRY | {"경력 필수", "판단 불가"}, r
        assert r["ai"] in AI_LEVELS, r
    entry = [r for r in rows if r["career"] in ENTRY]
    return {
        "total": len(rows),
        "unknown": sum(r["career"] == "판단 불가" for r in rows),
        "known": sum(r["career"] != "판단 불가" for r in rows),
        "entry": len(entry),
        "ai": [sum(r["ai"] == lv for r in entry) for lv in AI_LEVELS],
        "aiRequiredAll": sum(r["ai"] == "필수" for r in rows),
        "aiRequiredWithExperience": sum(r["career"] == "경력 필수" and r["ai"] == "필수" for r in rows),
    }


def summarize(rows):
    out = tally(rows)
    out["byRole"] = [{"role": role, **tally([r for r in rows if r["role"] == role])} for role in ROLES]
    groups = (("신입 지원 가능", ENTRY), ("경력 필수", {"경력 필수"}), ("경력 판단 불가", {"판단 불가"}))
    out["careerByAi"] = [
        {"label": label, "counts": [sum(r["career"] in career and r["ai"] == level for r in rows)
                                    for level in AI_LEVELS]}
        for label, career in groups
    ]
    out["entryBounds"] = [out["entry"], out["entry"] + out["unknown"]]
    assert sum(sum(group["counts"]) for group in out["careerByAi"]) == out["total"]
    return out


def summarize_tasks(rows, annotations):
    categories = annotations["categories"]
    labels = annotations["byPosting"]
    mentioned = [r for r in rows if r["ai"] in AI_LEVELS[:3]]
    assert len(mentioned) == len(labels) and {r["id"] for r in mentioned} == set(labels)
    for tags in labels.values():
        assert tags and len(tags) == len(set(tags)) and set(tags) <= categories.keys()
        assert "unspecified" not in tags or len(tags) == 1

    by_role = []
    for role in ROLES:
        sub = [r for r in mentioned if r["role"] == role]
        entry = [r for r in sub if r["career"] in ENTRY]
        by_role.append({
            "role": role,
            "mentioned": len(sub),
            "entryMentioned": len(entry),
            "entryWithTask": sum("unspecified" not in labels[r["id"]] for r in entry),
            "tasks": [sum(k in labels[r["id"]] for r in sub) for k in categories],
        })
    return {"categories": list(categories.values()), "byRole": by_role}


def tile(r):
    kind = "entry" if r["career"] in ENTRY else ("career" if r["career"] == "경력 필수" else "unknown")
    return {"role": ROLES.index(r["role"]), "company": r["company"], "k": kind, "ai": AI_LEVELS.index(r["ai"])}


def is_entry_label(label):
    if not label:
        return False
    if "신입 지원 가능" in label or "경력무관" in label:
        return True
    if re.search(r"경력\s*\d", label):
        return False
    return "신입" in label


def jobkorea():
    with (ROOT / "data/jobkorea/jobkorea_postings.csv").open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    by_role = []
    for role in ROLES:
        sub = [r for r in rows if r["target_role"] == role and r["career_label"]]
        by_role.append({"role": role, "total": len(sub), "entry": sum(is_entry_label(r["career_label"]) for r in sub)})
    return {
        "total": len(rows), "entry": sum(b["entry"] for b in by_role),
        "collected": rows[0]["collected_date"], "byRole": by_role,
    }


def youth():
    with (ROOT / "data/public_stats/youth_employment_rate_monthly.csv").open(encoding="utf-8-sig") as f:
        rows = [r for r in csv.DictReader(f) if r["item"] == "고용률"]
    rows.sort(key=lambda r: r["period"])
    return [{"p": r["period"], "v": float(r["value"])} for r in rows]


def main():
    coded_rows = read_coded(ROOT / "outputs/recruitment-pilot/02-job-posting-pilot.xlsx")
    task_source = ROOT / "outputs/three-deck/ai_task_annotations.json"
    tasks = summarize_tasks(coded_rows, json.loads(task_source.read_text(encoding="utf-8")))
    cert_rows = read_certified(ROOT / "data/pilot/work24_pilot_dataset.csv")
    coded, cert = summarize(coded_rows), summarize(cert_rows)
    coded["tiles"] = [tile(r) for r in coded_rows]
    cert["tiles"] = [tile(r) for r in cert_rows]
    jk, ym = jobkorea(), youth()
    month = {r["p"]: r["v"] for r in ym}

    assert (coded["total"], coded["unknown"], coded["known"], coded["entry"]) == (50, 5, 45, 23)
    assert coded["ai"] == [0, 3, 1, 19, 0] and coded["aiRequiredAll"] == 3
    assert coded["aiRequiredWithExperience"] == 3
    assert (cert["total"], cert["known"], cert["entry"]) == (75, 73, 52)
    assert cert["ai"][0] == 3
    assert (jk["total"], jk["entry"]) == (100, 48)
    assert (month["202410"], month["202510"], month["202610"]) == (45.6, 44.6, 42.9)
    assert len(ym) == 34

    data = {"coded": coded, "certified": cert, "jobkorea": jk, "youth": ym, "tasks": tasks,
            "roles": list(ROLES), "aiLevels": list(AI_LEVELS)}
    target = ROOT / "outputs/three-deck/data.js"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        "// Generated by scripts/build_three_deck_data.py. Do not edit by hand.\n"
        "window.DECK_DATA = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n",
        encoding="utf-8",
    )
    print("Wrote", target.relative_to(ROOT))
    print("coded", coded["total"], coded["entry"], coded["ai"], "| cert", cert["entry"], "/", cert["known"],
          "| jobkorea", jk["entry"], "/", jk["total"])
    for b in coded["byRole"]:
        print(" ", b["role"], f'{b["entry"]}/{b["known"]}', "unknown", b["unknown"])


if __name__ == "__main__":
    main()
