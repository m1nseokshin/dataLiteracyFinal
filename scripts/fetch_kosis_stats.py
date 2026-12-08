#!/usr/bin/env python3
"""
KOSIS Open API helper for Stage 3 public statistics comparison.

Loads KOSIS_API_KEY from .env (or environment) and queries KOSIS statistical
tables for:
  1. 경제활동인구조사 (15~29세 청년 고용률)
  2. 직종별사업체노동력조사 (직종별 구인·채용·부족인원)
  3. 고용행정통계 (직종별 월간 구인구직취업현황)

Usage:
  1. Copy .env.example to .env and set KOSIS_API_KEY=...
  2. Run: python3 scripts/fetch_kosis_stats.py --search "직종별사업체노동력조사"
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "data" / "public_stats"
OUT_DIR.mkdir(parents=True, exist_ok=True)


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


def kosis_get(endpoint: str, params: dict[str, str]) -> object:
    api_key = os.environ.get("KOSIS_API_KEY", "").strip()
    if not api_key:
        raise SystemExit("ERROR: KOSIS_API_KEY is not set. Add it to .env first.")
    q = {"apiKey": api_key, "format": "json", **params}
    url = f"https://kosis.kr/openapi/{endpoint}?{urllib.parse.urlencode(q)}"
    proc = subprocess.run(["curl", "-sL", "--max-time", "20", url], capture_output=True, text=True)
    return json.loads(proc.stdout)


def main() -> None:
    load_env()
    parser = argparse.ArgumentParser(description="KOSIS Open API query utility")
    parser.add_argument("--search", help="Search KOSIS statistics catalog by keyword")
    parser.add_argument("--org-id", help="KOSIS orgId (e.g. 118 for 고용노동부, 101 for 통계청)")
    parser.add_argument("--tbl-id", help="KOSIS tblId")
    parser.add_argument("--prd-se", default="M", help="Period unit: M(월), H(반기), Y(년)")
    parser.add_argument("--start-prd", default="202401", help="Start period (e.g. 202401)")
    parser.add_argument("--end-prd", default="202610", help="End period (e.g. 202610)")
    parser.add_argument("--out", help="Output JSON filename under data/public_stats/")
    args = parser.parse_args()

    if args.search:
        data = kosis_get(
            "statisticsSearch.do",
            {
                "method": "getList",
                "searchNm": args.search,
                "startCount": "1",
                "resultCount": "30",
                "jsonVD": "Y",
            },
        )
        print(json.dumps(data, ensure_ascii=False, indent=2)[:4000])
        if args.out:
            (OUT_DIR / args.out).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        return

    if args.org_id and args.tbl_id:
        data = kosis_get(
            "Param/statisticsParameterData.do",
            {
                "method": "getList",
                "orgId": args.org_id,
                "tblId": args.tbl_id,
                "itmId": "ALL",
                "objL1": "ALL",
                "prdSe": args.prd_se,
                "startPrdDe": args.start_prd,
                "endPrdDe": args.end_prd,
                "jsonVD": "Y",
            },
        )
        out_name = args.out or f"kosis_{args.org_id}_{args.tbl_id}.json"
        (OUT_DIR / out_name).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Saved {len(data) if isinstance(data, list) else 1} records to {OUT_DIR / out_name}")
        return

    parser.print_help()


if __name__ == "__main__":
    main()
