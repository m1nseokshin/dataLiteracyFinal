#!/usr/bin/env python3
"""
Summaries for the supplementary sources collected outside Work24:
  - data/jobkorea/jobkorea_postings.csv  -> data/jobkorea/jobkorea_summary.json
  - data/public_stats/*.csv              -> data/public_stats/public_stats_summary.json
"""

from __future__ import annotations

import csv
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ROLES = (
    "디지털 콘텐츠 디자인", "반도체 공정기술", "프론트엔드 개발",
    "콘텐츠 마케팅", "총무·사무지원",
)


def is_entry_ok(label: str) -> bool:
    if not label:
        return False
    if "신입 지원 가능" in label or "경력무관" in label:
        return True
    if re.search(r"경력\s*\d", label):
        return False
    return "신입" in label


def summarize_jobkorea() -> dict:
    path = ROOT / "data/jobkorea/jobkorea_postings.csv"
    rows = list(csv.DictReader(path.open(encoding="utf-8-sig")))
    by_role = {}
    for role in ROLES:
        subset = [r for r in rows if r["target_role"] == role]
        known = [r for r in subset if r["career_label"]]
        entry = [r for r in known if is_entry_ok(r["career_label"])]
        by_role[role] = {
            "total": len(subset),
            "career_known": len(known),
            "entry_eligible": len(entry),
            "entry_rate": round(len(entry) / len(known) * 100, 1) if known else None,
            "employment_types": dict(Counter(r["detail_employment_type"] for r in subset if r["detail_employment_type"])),
            "career_labels": dict(Counter(r["career_label"] for r in subset)),
        }
    return {
        "source": "잡코리아 (jobkorea.co.kr)",
        "collected_date": rows[0]["collected_date"] if rows else None,
        "total": len(rows),
        "by_role": by_role,
    }


def summarize_public_stats() -> dict:
    out: dict = {}
    youth_path = ROOT / "data/public_stats/youth_employment_rate_monthly.csv"
    if youth_path.exists():
        rows = list(csv.DictReader(youth_path.open(encoding="utf-8-sig")))
        rates = [r for r in rows if r["item"] == "고용률"]
        latest = max(rates, key=lambda r: r["period"]) if rates else None
        out["youth_employment"] = {
            "series_rows": len(rows),
            "period_range": [min(r["period"] for r in rows), max(r["period"] for r in rows)],
            "latest": latest,
        }
    labor_path = ROOT / "data/public_stats/labor_by_occupation_semiannual.csv"
    if labor_path.exists():
        rows = list(csv.DictReader(labor_path.open(encoding="utf-8-sig")))
        out["labor_by_occupation"] = {
            "rows": len(rows),
            "periods": sorted({r["period"] for r in rows}),
            "roles": sorted({r["role"] for r in rows}),
        }
    return out


def main() -> None:
    jk = summarize_jobkorea()
    target = ROOT / "data/jobkorea/jobkorea_summary.json"
    target.write_text(json.dumps(jk, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {target.relative_to(ROOT)}")

    ps = summarize_public_stats()
    target2 = ROOT / "data/public_stats/public_stats_summary.json"
    target2.write_text(json.dumps(ps, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {target2.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
