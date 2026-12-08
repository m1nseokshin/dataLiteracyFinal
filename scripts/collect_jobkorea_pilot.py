#!/usr/bin/env python3
"""
Supplementary collector for Jobkorea (잡코리아) entry-level postings.

Jobkorea is a React SSR site: search result cards expose title, company,
location, job category, career badge and posting URL in the HTML. Detail
pages expose structured 모집요강 fields (고용형태, 경력, 학력, 근무지, 마감일).

This complements the Work24 pilot (which is skewed toward small/medium
manufacturing employers) with a private-platform sample.

Outputs:
  - data/jobkorea/jobkorea_postings.csv
  - data/jobkorea/jobkorea_postings.json

Usage: python3 scripts/collect_jobkorea_pilot.py
"""

from __future__ import annotations

import csv
import html
import json
import re
import subprocess
import time
import urllib.parse
from datetime import datetime
from pathlib import Path

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "data" / "jobkorea"
OUT_DIR.mkdir(parents=True, exist_ok=True)

UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
)
SEARCH_BASE = "https://www.jobkorea.co.kr/Search/"
COLLECTED_DATE = datetime.now().strftime("%Y-%m-%d")

ROLES = {
    "디지털 콘텐츠 디자인": ["웹디자인", "콘텐츠 디자인", "상세페이지 디자인"],
    "반도체 공정기술": ["반도체 공정", "반도체 공정기술", "공정엔지니어"],
    "프론트엔드 개발": ["프론트엔드", "프론트엔드 개발자", "React 개발자"],
    "콘텐츠 마케팅": ["콘텐츠 마케팅", "SNS 마케팅", "디지털 마케팅"],
    "총무·사무지원": ["총무", "경영지원", "사무지원"],
}
TARGET_PER_ROLE = 20


def fetch(url: str, timeout: int = 25) -> str:
    proc = subprocess.run(
        ["curl", "-sL", "--max-time", str(timeout), "-A", UA, url],
        capture_output=True,
        text=True,
    )
    return proc.stdout


def clean(s: str | None) -> str:
    if not s:
        return ""
    s = html.unescape(s).replace("\xa0", " ")
    return re.sub(r"\s+", " ", s).strip()


def parse_search_page(keyword: str, page_no: int = 1) -> list[dict]:
    url = f"{SEARCH_BASE}?stext={urllib.parse.quote(keyword)}&Page_No={page_no}"
    soup = BeautifulSoup(fetch(url), "lxml")
    out: list[dict] = []
    for card in soup.select('[data-sentry-component="CardJob"]'):
        a = card.select_one('a[href*="/Recruit/GI_Read/"]')
        if not a:
            continue
        m = re.search(r"/Recruit/GI_Read/(\d+)", a["href"])
        if not m:
            continue
        title_el = card.select_one("span.font-semibold.text-typo-b1-18")
        comp_el = card.select_one("span.text-gray700.text-typo-b2-16")
        chips = [clean(c.get_text(" ", strip=True)) for c in card.select('[data-sentry-component="GrayChip"]')]
        badges = [clean(b.get_text(" ", strip=True)) for b in card.select('[data-sentry-component="BadgeItem"]')]
        career_labels = [
            clean(s.get_text(strip=True))
            for s in card.select("span")
            if re.search(r"(신입|경력|인턴)", clean(s.get_text(strip=True)))
            and "스크랩" not in clean(s.get_text(strip=True))
            and len(clean(s.get_text(strip=True))) <= 10
        ]
        out.append(
            {
                "platform": "잡코리아",
                "posting_id": m.group(1),
                "url": a["href"].split("?")[0],
                "title": clean(title_el.get_text(" ", strip=True)) if title_el else "",
                "company_name": clean(comp_el.get_text(" ", strip=True)) if comp_el else "",
                "location": chips[0] if chips else "",
                "job_category": chips[1] if len(chips) > 1 else "",
                "career_badge": " / ".join(dict.fromkeys(badges)),
                "career_label": " / ".join(dict.fromkeys(career_labels)),
                "search_query": keyword,
                "search_page": page_no,
                "collected_date": COLLECTED_DATE,
            }
        )
    return out


def parse_detail(posting_id: str) -> dict:
    url = f"https://www.jobkorea.co.kr/Recruit/GI_Read/{posting_id}"
    soup = BeautifulSoup(fetch(url), "lxml")
    text = soup.get_text("\n", strip=True)

    def between(start: str, end: str) -> str:
        m = re.search(re.escape(start) + r"\n(.+?)\n(?:" + "|".join(map(re.escape, end)) + ")", text, re.S)
        return clean(m.group(1)) if m else ""

    detail = {
        "detail_employment_type": between("고용형태", ["급여", "근무지주소"]),
        "detail_salary": between("급여", ["근무지주소", "지원자격"]),
        "detail_location": between("근무지주소", ["지도보기", "지원자격"]),
        "detail_career": between("지원자격\n경력", ["학력", "로그인"]),
        "detail_education": between("학력", ["로그인", "모집요강", "TOP"]),
    }
    m_deadline = re.search(r"마감일\s*\n\s*(\d{4}\.\d{2}\.\d{2}[^\n]*)", text)
    if not m_deadline:
        m_deadline = re.search(r"마감일\s*\n\s*(상시채용|채용\s*시\s*마감|[^\n]+)", text)
    detail["detail_deadline"] = clean(m_deadline.group(1)) if m_deadline else ""
    m_start = re.search(r"시작일\s*\n\s*(\d{4}\.\d{2}\.\d{2}[^\n]*)", text)
    detail["detail_start"] = clean(m_start.group(1)) if m_start else ""
    return detail


def main() -> None:
    records: list[dict] = []
    seen: set[str] = set()

    for role, keywords in ROLES.items():
        role_rows: list[dict] = []
        print(f"\n=== [{role}] target={TARGET_PER_ROLE} ===")
        for kw in keywords:
            if len(role_rows) >= TARGET_PER_ROLE:
                break
            for page in (1, 2):
                if len(role_rows) >= TARGET_PER_ROLE:
                    break
                cards = parse_search_page(kw, page)
                if not cards:
                    break
                for card in cards:
                    if len(role_rows) >= TARGET_PER_ROLE:
                        break
                    pid = card["posting_id"]
                    if pid in seen:
                        continue
                    seen.add(pid)
                    card["target_role"] = role
                    role_rows.append(card)
                    print(f"  [{len(role_rows):02d}] {pid} | {card['company_name'][:16]} | {card['title'][:36]} | {card['career_label']}")
                    time.sleep(0.15)

        # Enrich with detail fields
        print(f"  -> fetching detail for {len(role_rows)} postings")
        for card in role_rows:
            try:
                card.update(parse_detail(card["posting_id"]))
            except Exception as exc:  # noqa: BLE001
                card["detail_error"] = str(exc)
            time.sleep(0.15)
        records.extend(role_rows)

    # Save
    (OUT_DIR / "jobkorea_postings.json").write_text(
        json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    fields = [
        "platform", "posting_id", "target_role", "search_query", "search_page",
        "company_name", "title", "location", "job_category", "career_badge", "career_label",
        "detail_employment_type", "detail_career", "detail_education", "detail_location",
        "detail_salary", "detail_start", "detail_deadline", "collected_date", "url",
    ]
    with (OUT_DIR / "jobkorea_postings.csv").open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(records)
    print(f"\nDONE: {len(records)} postings -> {OUT_DIR}")


if __name__ == "__main__":
    main()
