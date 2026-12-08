#!/usr/bin/env python3
"""
Collect public statistics from the KOSIS Open API for the 5-role study.

Produces tidy CSVs under data/public_stats/:
  - youth_employment_rate_monthly.csv
      15~29세 고용률/취업자/경제활동인구 월별 시계열 (경제활동인구조사, DT_1DA7002S)
  - labor_by_occupation_semiannual.csv
      직종별 현원/구인/채용/미충원/부족/채용계획 (직종별사업체노동력조사, DT_118N_DEN065)

Requires KOSIS_API_KEY in .env (or environment).
Usage: python3 scripts/collect_kosis_stats.py
"""

from __future__ import annotations

import csv
import json
import os
import subprocess
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "data" / "public_stats"
OUT_DIR.mkdir(parents=True, exist_ok=True)

# Study roles -> KECO2018 occupation codes (한국고용직업분류 2018)
ROLE_OCCUPATION = {
    "디지털 콘텐츠 디자인": [("keco2018_415", "디자이너")],
    "반도체 공정기술": [("keco2018_15", "제조 연구개발직 및 공학 기술직")],
    "프론트엔드 개발": [("keco2018_133", "소프트웨어 개발자")],
    "콘텐츠 마케팅": [("keco2018_024", "광고·조사·상품기획·행사기획 전문가")],
    "총무·사무지원": [("keco2018_026", "경영지원 사무원")],
}

REGION_NATIONAL = "15118REG2012_00"
SIZE_ALL = "13102110322SIZES.00"


def load_env() -> None:
    env_path = ROOT / ".env"
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())


def kosis_param(tbl_id: str, org_id: str, params: dict[str, str]) -> object:
    api_key = os.environ.get("KOSIS_API_KEY", "").strip()
    if not api_key:
        raise SystemExit("ERROR: KOSIS_API_KEY is not set. Add it to .env first.")
    q = {
        "apiKey": api_key,
        "format": "json",
        "jsonVD": "Y",
        "method": "getList",
        "orgId": org_id,
        "tblId": tbl_id,
        **params,
    }
    url = "https://kosis.kr/openapi/Param/statisticsParameterData.do?" + urllib.parse.urlencode(q)
    proc = subprocess.run(["curl", "-sL", "--max-time", "60", url], capture_output=True, text=True)
    data = json.loads(proc.stdout)
    if isinstance(data, dict) and "err" in data:
        raise RuntimeError(f"KOSIS error for {tbl_id}: {data}")
    return data


def collect_youth_employment(start: str = "202401", end: str = "202610") -> list[dict]:
    rows = kosis_param(
        "DT_1DA7002S",
        "101",
        {
            "prdSe": "M",
            "startPrdDe": start,
            "endPrdDe": end,
            "itmId": "ALL",
            "objL1": "ALL",
        },
    )
    keep_items = {"고용률", "취업자", "경제활동인구", "실업률"}
    out: list[dict] = []
    for r in rows:
        if r.get("C1_NM") != "15 - 29세" or r.get("ITM_NM") not in keep_items:
            continue
        out.append(
            {
                "period": r.get("PRD_DE"),
                "age_group": r.get("C1_NM"),
                "item": r.get("ITM_NM"),
                "value": r.get("DT"),
                "unit": r.get("UNIT_NM"),
                "table": r.get("TBL_NM"),
            }
        )
    return out


def collect_labor_by_occupation(start: str = "2024", end: str = "2025") -> list[dict]:
    out: list[dict] = []
    for role, codes in ROLE_OCCUPATION.items():
        for occ_code, occ_name in codes:
            rows = kosis_param(
                "DT_118N_DEN065",
                "118",
                {
                    "prdSe": "H",
                    "startPrdDe": start,
                    "endPrdDe": end,
                    "itmId": "ALL",
                    "objL1": REGION_NATIONAL,
                    "objL2": SIZE_ALL,
                    "objL3": occ_code,
                },
            )
            for r in rows:
                out.append(
                    {
                        "role": role,
                        "occupation_code": occ_code,
                        "occupation_name": occ_name,
                        "period": r.get("PRD_DE"),
                        "region": r.get("C1_NM"),
                        "size": r.get("C2_NM"),
                        "item": r.get("ITM_NM"),
                        "value": r.get("DT"),
                        "unit": r.get("UNIT_NM"),
                        "table": r.get("TBL_NM"),
                    }
                )
    return out


def write_csv(path: Path, rows: list[dict]) -> None:
    if not rows:
        print(f"  (skip, no rows) {path.name}")
        return
    with path.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    print(f"  saved {len(rows):>4} rows -> {path.relative_to(ROOT)}")


def main() -> None:
    load_env()

    print("[1/2] 청년(15~29세) 고용률 월별 시계열")
    youth = collect_youth_employment()
    write_csv(OUT_DIR / "youth_employment_rate_monthly.csv", youth)

    print("[2/2] 직종별사업체노동력조사 (5개 직무 대응 직종)")
    labor = collect_labor_by_occupation()
    write_csv(OUT_DIR / "labor_by_occupation_semiannual.csv", labor)

    # quick sanity print
    latest = [r for r in youth if r["item"] == "고용률" and r["period"] == "202610"]
    if latest:
        print(f"  check: 2026-10 15~29세 고용률 = {latest[0]['value']}{latest[0]['unit']}")


if __name__ == "__main__":
    main()
