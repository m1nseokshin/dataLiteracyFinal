#!/usr/bin/env python3
"""
Stage 2 Pilot Collector & Rule-Based Classifier for Work24 (고용24).

Collects pilot job postings (target: 12-15 per role across 5 target roles)
directly from Work24 public search & detail pages, records search metadata
and body-capture coverage, applies the Harness2-verified classification rules
from docs/01-research-plan.md, and exports:
  - data/pilot/work24_pilot_raw.json
  - data/pilot/work24_pilot_dataset.csv
  - data/pilot/work24_pilot_summary.json
  - data/pilot/inter_rater_sample.csv
"""

from __future__ import annotations

import csv
import json
import os
import re
import subprocess
import time
import urllib.parse
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "data" / "pilot"
OUT_DIR.mkdir(parents=True, exist_ok=True)

SEARCH_URL = "https://www.work24.go.kr/wk/a/b/1200/retriveDtlEmpSrchList.do"
DETAIL_BASE = "https://www.work24.go.kr/wk/a/b/1500/"
COLLECTED_DATE = datetime.now().strftime("%Y-%m-%d")

# 5 target roles from docs/01-research-plan.md
ROLE_CONFIGS: dict[str, dict[str, Any]] = {
    "디지털 콘텐츠 디자인": {
        "field": "디자인",
        "queries": ["웹디자인", "콘텐츠 디자인", "상세페이지 디자인", "그래픽 디자인", "SNS 디자인"],
        "include_any": [
            "웹디자인", "웹디자이너", "콘텐츠 디자인", "컨텐츠 디자인", "상세페이지",
            "배너", "카드뉴스", "SNS 콘텐츠", "SNS컨텐츠", "SNS 컨텐츠", "시각디자인",
            "그래픽 디자인", "그래픽디자이너", "디지털 콘텐츠", "영상편집", "포토샵",
            "일러스트", "디자인 제작", "홍보물 제작", "마케팅 디자인",
        ],
        "exclude_any": ["강사", "교사", "건축", "인테리어", "기계설계", "금형", "조경", "패션의류 패턴"],
        "target_n": 15,
    },
    "반도체 공정기술": {
        "field": "반도체",
        "queries": ["반도체 공정", "반도체 엔지니어", "반도체 수율", "반도체 기술", "웨이퍼 공정"],
        "include_any": [
            "반도체", "웨이퍼", "패키징", "후공정", "전공정", "공정기술", "공정개발",
            "공정엔지니어", "수율", "식각", "증착", "포토공정", "클린룸", "제조기술",
            "불량분석", "반도체 장비", "반도체 설비", "FAB", "프로세스 엔지니어",
        ],
        "exclude_any": ["요양", "경비", "청소", "조리", "운전", "배달", "영양사", "간호"],
        "target_n": 15,
    },
    "프론트엔드 개발": {
        "field": "개발",
        "queries": ["프론트엔드", "Frontend", "React", "웹 개발자", "웹 퍼블리셔"],
        "include_any": [
            "프론트엔드", "frontend", "front-end", "react", "vue", "next.js", "nextjs",
            "typescript", "javascript", "웹 퍼블리셔", "웹퍼블리셔", "ui 개발",
            "ui/ux 개발", "화면 개발", "웹화면", "웹 개발", "웹개발", "html", "css",
        ],
        "exclude_any": ["강사", "교수", "요양", "경비", "기계설계", "PLC", "임베디드 펌웨어만"],
        "target_n": 15,
    },
    "콘텐츠 마케팅": {
        "field": "마케팅",
        "queries": ["콘텐츠 마케팅", "SNS 마케팅", "디지털 마케팅", "퍼포먼스 마케팅", "브랜드 마케팅"],
        "include_any": [
            "콘텐츠 마케팅", "컨텐츠 마케팅", "콘텐츠 마케터", "컨텐츠 마케터",
            "sns 마케팅", "sns 운영", "sns 채널", "인스타그램", "유튜브", "블로그",
            "캠페인", "브랜드 마케팅", "디지털 마케팅", "퍼포먼스 마케팅", "마케터",
            "홍보 콘텐츠", "마케팅 기획", "광고 운영", "소셜미디어",
        ],
        "exclude_any": ["강사", "텔레마케터", "콜센터", "보험설계", "부동산 분양", "영선"],
        "target_n": 15,
    },
    "총무·사무지원": {
        "field": "경영지원",
        "queries": ["총무", "경영지원", "사무지원", "총무 사무"],
        "include_any": [
            "총무", "사무지원", "경영지원", "비품", "구매 관리", "시설 관리",
            "문서 관리", "사내 운영", "일반사무", "행정지원", "사무보조", "자산관리",
            "복리후생", "계약관리", "인사총무", "경영관리",
        ],
        "exclude_any": ["요양", "경비", "미화", "조리", "간호", "생산직", "운전원"],
        "target_n": 15,
    },
}


def curl_fetch(url: str, form_data: dict[str, str] | None = None, timeout: int = 18) -> str:
    cmd = ["curl", "-sL", "--max-time", str(timeout), "-A", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"]
    if form_data:
        cmd += ["-d", urllib.parse.urlencode(form_data)]
    cmd.append(url)
    proc = subprocess.run(cmd, capture_output=True, text=True)
    return proc.stdout


def clean_text(s: str | None) -> str:
    if not s:
        return ""
    s = s.replace("\xa0", " ")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n\s*\n+", "\n", s)
    return s.strip()


def search_work24(keyword: str, site_clcd: str = "WORK", page_index: int = 1, result_cnt: int = 30) -> list[dict[str, str]]:
    html = curl_fetch(
        SEARCH_URL,
        {
            "srcKeyword": keyword,
            "siteClcd": site_clcd,
            "resultCnt": str(result_cnt),
            "pageIndex": str(page_index),
            "currentPageNo": str(page_index),
            "sortField": "DATE",
            "sortOrderBy": "DESC",
        },
    )
    soup = BeautifulSoup(html, "lxml")
    results: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    for a in soup.select("a[href*='empDetailAuthView']"):
        href = a.get("href", "").strip()
        m_id = re.search(r"wantedAuthNo=([^&]+)", href)
        if not m_id:
            continue
        aid = m_id.group(1)
        if aid in seen_ids:
            continue
        seen_ids.add(aid)
        m_cd = re.search(r"infoTypeCd=([^&]+)", href)
        m_grp = re.search(r"infoTypeGroup=([^&]+)", href)
        full_url = href if href.startswith("http") else (
            "https://www.work24.go.kr" + href if href.startswith("/") else DETAIL_BASE + href.split("/")[-1]
        )
        results.append(
            {
                "posting_id": aid,
                "title_preview": clean_text(a.get_text(" ", strip=True)),
                "url": full_url,
                "info_type_cd": m_cd.group(1) if m_cd else "",
                "info_type_group": m_grp.group(1) if m_grp else "",
            }
        )
    return results


def parse_detail_page(url: str, posting_id: str, info_type_cd: str, info_type_group: str) -> dict[str, Any]:
    html = curl_fetch(url)
    soup = BeautifulSoup(html, "lxml")

    title_el = soup.select_one("div.emp_sumup_wrp div.tit_area strong.title")
    comp_el = soup.select_one("div.tit_area p.corp_info strong")

    title = clean_text(title_el.get_text(" ", strip=True)) if title_el else ""
    company = clean_text(comp_el.get_text(" ", strip=True)) if comp_el else ""

    # Parse all th -> td pairs from tables
    kv: dict[str, str] = {}
    for tr in soup.select("table tr"):
        cells = tr.find_all(["th", "td"], recursive=False)
        for i in range(0, len(cells) - 1):
            if cells[i].name == "th" and cells[i + 1].name == "td":
                k = clean_text(cells[i].get_text(" ", strip=True))
                # Strip inline tooltip help text from key
                k = re.sub(r"도움말.*닫기", "", k).strip()
                v = clean_text(cells[i + 1].get_text(" ", strip=True))
                v = re.sub(r"도움말.*?닫기\s*:?", "", v).strip()
                v = re.sub(r"지도 보기\s*길찾기", "", v).strip()
                if k and k not in kv:
                    kv[k] = v

    # Parse company info list (기업명, 업종, 기업규모, 설립연도, 연매출액, 근로자수)
    corp_info: dict[str, str] = {}
    for li in soup.select("ul.corp_info_grp li"):
        em = li.find(["em", "strong", "span", "dt"])
        full = clean_text(li.get_text(" ", strip=True))
        if em:
            k = clean_text(em.get_text(" ", strip=True))
            v = clean_text(full[len(k):]) if full.startswith(k) else full
            corp_info[k] = v

    # Extract 직무내용 block
    job_desc = ""
    for h in soup.find_all(["h3", "h4", "h5", "strong", "p", "div"]):
        txt = clean_text(h.get_text(" ", strip=True))
        if txt == "직무내용":
            # Look at next sibling or parent's next sibling
            nxt = h.find_next_sibling()
            if nxt:
                job_desc = clean_text(nxt.get_text("\n", strip=True))
            elif h.parent and h.parent.find_next_sibling():
                job_desc = clean_text(h.parent.find_next_sibling().get_text("\n", strip=True))
            if job_desc:
                break

    # Fallback: check for empDetailView-like pre/div inside 모집요강
    if not job_desc:
        for box in soup.select("div.box_border_type, div.careers_area, div.box_table_wrap"):
            bt = clean_text(box.get_text("\n", strip=True))
            if "직무내용" in bt and len(bt) > 30:
                idx = bt.find("직무내용")
                job_desc = bt[idx + len("직무내용"):].strip()
                # trim trailing table labels if captured
                for stop in ["모집 인원", "모집 직종", "근무조건"]:
                    si = job_desc.find(stop)
                    if si > 20:
                        job_desc = job_desc[:si].strip()
                break

    # Deadline, process, submission docs
    deadline_el = soup.select_one("div.emp_colbox_div div.left_area p.b1_sb.cl-red")
    deadline = clean_text(deadline_el.get_text(" ", strip=True)) if deadline_el else ""

    hiring_process = ""
    submission_docs = ""
    main_text = clean_text(soup.get_text("\n", strip=True))
    m_proc = re.search(r"전형방법\n(.*?)(?:\n접수 마감일|\n접수 방법|\n제출 서류)", main_text, re.S)
    if m_proc:
        hiring_process = clean_text(m_proc.group(1).replace("\n", " / "))
    m_sub = re.search(r"제출 서류\n([^\n]+)", main_text)
    if m_sub:
        submission_docs = clean_text(m_sub.group(1))
    if not deadline:
        m_dl = re.search(r"접수 마감일\n([^\n]+)", main_text)
        if m_dl:
            deadline = clean_text(m_dl.group(1))

    is_worknet_direct = info_type_group == "tb_workinfoworknet" or posting_id.startswith("K")
    source_type = "고용24 인증공고" if is_worknet_direct else f"민간연계({info_type_cd or 'ETC'})"
    body_captured = "확보" if len(job_desc) >= 25 else "미확보"

    preferred_parts = []
    for k in ["우대조건", "기타 우대사항", "컴퓨터 활용 능력", "외국어 능력", "자격 면허", "전공"]:
        val = kv.get(k, "")
        if val and val not in ("-", "관계없음", "무관"):
            preferred_parts.append(f"{k}: {val}")

    return {
        "platform": "고용24",
        "source_type": source_type,
        "posting_id": posting_id,
        "url": url,
        "department_title": title,
        "company_name": company or corp_info.get("기업명", ""),
        "industry": corp_info.get("업종", ""),
        "company_size": corp_info.get("기업규모", ""),
        "employee_count": corp_info.get("근로자수", ""),
        "occupation_label": kv.get("모집 직종", ""),
        "related_occupation": kv.get("관련 직종", ""),
        "occupation_keywords": kv.get("직종 키워드", ""),
        "posted_date": kv.get("채용공고 등록일시", ""),
        "deadline_date": deadline,
        "collected_date": COLLECTED_DATE,
        "work_location": kv.get("근무 예정지", ""),
        "employment_type": kv.get("고용 형태", ""),
        "platform_career_label": kv.get("경력", ""),
        "education_and_grad_cond": kv.get("학력", ""),
        "job_description_raw": job_desc,
        "preferred_cond": " | ".join(preferred_parts),
        "submission_docs": submission_docs,
        "hiring_process": hiring_process,
        "body_captured": body_captured,
    }


def classify_employment_group(emp_type: str, title: str) -> str:
    s = f"{emp_type} {title}"
    if "인턴" in s:
        return "인턴"
    if "기간의 정함이 없는" in emp_type or "정규직" in s:
        return "정규직"
    if "기간의 정함이 있는" in emp_type or "계약직" in s or "파견" in s:
        return "계약직/기간제"
    return "기타/미상"


def extract_grad_expected(edu: str, body: str) -> str:
    s = f"{edu}\n{body}"
    if re.search(r"졸업\s*\(?예정\)?|졸업예정자|예정자\s*가능", s):
        return "졸업예정자 가능 명시"
    if re.search(r"기졸업자|졸업자\s*한정|졸업\s*필수", s):
        return "기졸업자 한정"
    return "미명시"


def split_sections(body: str) -> dict[str, str]:
    """Heuristically split job_description_raw into sections for Harness2 rules."""
    sections = {"general": "", "duties": "", "required": "", "preferred": "", "company_intro": "", "process": ""}
    current = "general"
    for line in body.splitlines():
        l = line.strip()
        if not l:
            continue
        low = l.lower()
        if re.search(r"^(?:[\[\(■▣●•📋\-▶★]?\s*)?(?:회사\s*소개|기업\s*소개|서비스\s*소개|제품\s*소개|브랜드\s*소개)", l):
            current = "company_intro"
        elif re.search(r"^(?:[\[\(■▣●•📋\-▶★]?\s*)?(?:주요\s*업무|담당\s*업무|업무\s*내용|직무\s*내용|수행\s*업무|모집\s*부문)", l):
            current = "duties"
        elif re.search(r"^(?:[\[\(■▣●•📋\-▶★]?\s*)?(?:자격\s*요건|지원\s*자격|필수\s*요건|필수\s*조건|응시\s*자격)", l):
            current = "required"
        elif re.search(r"^(?:[\[\(■▣●•📋\-▶★]?\s*)?(?:우대\s*사항|우대\s*조건|이런\s*분.*환영|우대)", l):
            current = "preferred"
        elif re.search(r"^(?:[\[\(■▣●•📋\-▶★]?\s*)?(?:채용\s*절차|전형\s*절차|전형\s*방법|채용\s*전형|전형\s*안내)", l):
            current = "process"
        sections[current] += (l + "\n")
    return sections


def classify_career(rec: dict[str, Any]) -> tuple[str, str, bool]:
    """
    Apply Harness2-verified career rule:
    - Values: 신입만 | 무경력 지원 가능 | 경력 필수 | 판단 불가
    - Body explicit mandatory requirement overrides platform label on conflict.
    - If body not captured, return 판단 불가.
    """
    if rec["body_captured"] != "확보":
        return "판단 불가", "본문 미확보로 경력 필수 요건 확인 불가", False

    plat = rec["platform_career_label"]
    body = rec["job_description_raw"]
    title = rec["department_title"]
    secs = split_sections(body)
    req_block = secs["required"] or body

    # Check explicit body mandatory career requirement
    body_career_only = re.search(
        r"([^\n]*(?:경력\s*\d+\s*년\s*이상|실무\s*경력\s*\d+\s*년\s*이상|유관\s*경력\s*\d+\s*년\s*이상|경력직\s*(?:모집|채용)|경력자\s*필수|경력\s*필수)[^\n]*)",
        req_block,
    )
    # Exclude if that exact matched line says 우대 or 신입 가능/신입도 가능/신입.
    if body_career_only and re.search(r"우대|신입\s*도?\s*가능|신입\s*[\./·,]\s*경력|신입\s*및\s*경력|무관|신입\s*환영", body_career_only.group(1)):
        body_career_only = None

    body_entry_only = re.search(r"([^\n]*(?:신입\s*(?:사원\s*)?(?:만|한정|전용)|신입\s*공개\s*채용)[^\n]*)", f"{title}\n{req_block}")
    body_entry_open = re.search(
        r"([^\n]*(?:신입\s*도?\s*가능|신입\s*[\./·,]\s*경력|신입\s*및\s*경력|경력\s*무관|무경력\s*가능|신입\s*환영)[^\n]*)",
        f"{title}\n{body}",
    )

    # Platform interpretation
    plat_norm = "판단 불가"
    if "관계없음" in plat or ("신입" in plat and "경력" in plat):
        plat_norm = "무경력 지원 가능"
    elif "신입" in plat and "경력" not in plat:
        plat_norm = "신입만"
    elif "경력" in plat:
        if "우대" in plat and "필수" not in plat:
            plat_norm = "무경력 지원 가능"
        else:
            plat_norm = "경력 필수"

    # Reconcile body vs platform (body explicit mandatory wins!)
    if body_career_only:
        final = "경력 필수"
        ev = f"[본문] {body_career_only.group(1).strip()} (플랫폼 표기: {plat})"
        conflict = plat_norm in ("신입만", "무경력 지원 가능")
        return final, ev, conflict

    if body_entry_only and "경력" not in body_entry_only.group(1):
        final = "신입만"
        ev = f"[본문] {body_entry_only.group(1).strip()} (플랫폼 표기: {plat})"
        conflict = plat_norm == "경력 필수"
        return final, ev, conflict

    if body_entry_open:
        final = "무경력 지원 가능"
        ev = f"[본문] {body_entry_open.group(1).strip()} (플랫폼 표기: {plat})"
        conflict = plat_norm == "경력 필수"
        return final, ev, conflict

    return plat_norm, f"[플랫폼 표기] {plat}", False


AI_TERM_RE = re.compile(
    r"(?:생성형\s*AI|AI\s*(?:도구|툴|활용|기반|에이전트|모델|서비스|자동화|바이브|코[딩팅]|이미지|영상|콘텐츠|디자인|마케팅|프롬프트)|"
    r"ChatGPT|챗GPT|GPT|Claude|클로드|Gemini|제미나이|Midjourney|미드저니|Stable\s*Diffusion|"
    r"Copilot|코파일럿|Cursor|커서|Runway|Sora|LLM|프롬프트|인공지능|바이브\s*코[딩팅]|머신러닝|딥러닝|생성\s*AI)",
    re.I,
)

AI_COMPANY_ONLY_RE = re.compile(
    r"(?:AI\s*(?:기업|스타트업|솔루션\s*기업|플랫폼\s*기업|전문\s*기업|기반\s*서비스를\s*제공|회사)|"
    r"당사는.*AI|저희는.*AI|AI\s*기술을\s*바탕으로\s*성장)",
    re.I,
)

AI_TASK_MAP = [
    ("코드 작성·개발", re.compile(r"바이브\s*코[딩팅]|Cursor|Copilot|코드\s*(?:작성|생성|개발)|S/W|개발|모델\s*개발|비전검사|머신러닝|딥러닝|LLM", re.I)),
    ("이미지·영상 제작", re.compile(r"이미지|영상|Midjourney|미드저니|Runway|Sora|Stable\s*Diffusion|디자인|배너|콘텐츠\s*제작", re.I)),
    ("콘텐츠·문서 작성", re.compile(r"카피|글쓰기|문서|보고서|기획안|프롬프트|콘텐츠\s*기획|SNS|마케팅", re.I)),
    ("리서치·데이터 분석", re.compile(r"리서치|데이터\s*분석|트렌드|성과\s*분석|인사이트", re.I)),
    ("업무 자동화·생산성", re.compile(r"자동화|업무\s*효율|생산성|업무\s*도구|AI\s*툴|AI\s*도구|ChatGPT|GPT|Claude", re.I)),
]


def classify_ai(rec: dict[str, Any]) -> tuple[str, str, str, bool, str, str]:
    """
    Apply Harness2-verified AI rules:
    - Values: 필수 | 우대 | 주요업무만 | 미언급 | 판단 불가
    - Precedence: 필수 > 우대 > 주요업무만 (all evidence preserved)
    - Exclude company/product description-only AI mentions.
    - Also classify hiring_process_ai: 확인 | 공개 자료에 미기재 | 자료 미확보
    """
    if rec["body_captured"] != "확보":
        return "판단 불가", "본문 미확보", "", False, "자료 미확보", ""

    body = rec["job_description_raw"]
    pref_struct = rec["preferred_cond"]
    title = rec["department_title"]
    secs = split_sections(body)

    ev_req: list[str] = []
    ev_pref: list[str] = []
    ev_duty: list[str] = []
    ev_company_only: list[str] = []
    ev_proc: list[str] = []

    def scan_lines(text: str, bucket: str) -> None:
        for raw_line in text.splitlines():
            line = raw_line.strip()
            if not line or not AI_TERM_RE.search(line):
                continue
            if bucket == "company_intro" or (bucket == "general" and AI_COMPANY_ONLY_RE.search(line)):
                ev_company_only.append(line)
                continue
            if bucket == "process" or re.search(r"(?:면접|과제|테스트|전형|지원서).*(?:AI|ChatGPT|GPT|생성형)", line, re.I):
                ev_proc.append(line)
                continue
            # Line-level override cues
            if bucket == "preferred" or re.search(r"우대|환영|가산|경험자\s*우대", line):
                ev_pref.append(line)
            elif bucket == "required" or re.search(r"필수|가능자|활용\s*가능|능숙", line):
                ev_req.append(line)
            elif bucket == "duties":
                ev_duty.append(line)
            else:
                # General line mentioning AI (e.g., title or unstructured jobCont)
                if re.search(r"필수|가능자|활용가능", line):
                    ev_req.append(line)
                elif re.search(r"우대", line):
                    ev_pref.append(line)
                else:
                    ev_duty.append(line)

    scan_lines(title, "general")
    for b in ["company_intro", "duties", "required", "preferred", "process", "general"]:
        scan_lines(secs[b], b)
    if AI_TERM_RE.search(pref_struct):
        ev_pref.append(f"[구조화 우대항목] {pref_struct}")

    all_ev = []
    if ev_req:
        all_ev.append("필수: " + " / ".join(dict.fromkeys(ev_req)))
    if ev_pref:
        all_ev.append("우대: " + " / ".join(dict.fromkeys(ev_pref)))
    if ev_duty:
        all_ev.append("주요업무: " + " / ".join(dict.fromkeys(ev_duty)))

    company_only_flag = bool(ev_company_only) and not (ev_req or ev_pref or ev_duty)

    if ev_req:
        level = "필수"
    elif ev_pref:
        level = "우대"
    elif ev_duty:
        level = "주요업무만"
    else:
        level = "미언급"

    evidence_str = " || ".join(all_ev)
    if company_only_flag:
        evidence_str = "[회사/제품 소개만 AI 언급 - 제외] " + " / ".join(dict.fromkeys(ev_company_only))

    # Extract AI tasks
    tasks: list[str] = []
    if level in ("필수", "우대", "주요업무만"):
        joined = " ".join(ev_req + ev_pref + ev_duty)
        for tname, tre in AI_TASK_MAP:
            if tre.search(joined):
                tasks.append(tname)
        if not tasks:
            tasks.append("일반 AI 도구 활용(과업 미특정)")

    # Hiring process AI
    if ev_proc:
        proc_ai = "확인"
        proc_ev = " / ".join(dict.fromkeys(ev_proc))
    elif rec["hiring_process"]:
        proc_ai = "공개 자료에 미기재"
        proc_ev = ""
    else:
        proc_ai = "자료 미확보"
        proc_ev = ""

    return level, evidence_str, ", ".join(tasks), company_only_flag, proc_ai, proc_ev


def detect_composite_role(rec: dict[str, Any], primary_role: str) -> tuple[bool, str]:
    """Check if posting combines significant duties from 2+ target roles."""
    text = f"{rec['department_title']}\n{rec['job_description_raw']}".lower()
    role_hits: list[str] = []
    signals = {
        "디지털 콘텐츠 디자인": ["웹디자인", "상세페이지", "배너", "카드뉴스", "포토샵", "일러스트", "영상편집", "시각디자인"],
        "반도체 공정기술": ["반도체", "웨이퍼", "공정기술", "수율", "패키징", "후공정", "전공정"],
        "프론트엔드 개발": ["프론트엔드", "react", "vue", "typescript", "웹 퍼블리셔", "화면 개발", "ui 컴포넌트"],
        "콘텐츠 마케팅": ["콘텐츠 마케팅", "sns 마케팅", "sns 채널", "인스타그램", "캠페인", "퍼포먼스 마케팅", "마케터"],
        "총무·사무지원": ["총무", "비품", "문서 관리", "경영지원", "사무지원", "시설 관리", "자산관리"],
    }
    for r, kws in signals.items():
        hits = sum(1 for k in kws if k in text)
        if hits >= 2 or (r == primary_role and hits >= 1):
            role_hits.append(r)
    other_hits = [r for r in role_hits if r != primary_role]
    return bool(other_hits), ", ".join(other_hits)


def is_relevant_for_role(rec: dict[str, Any], role: str) -> tuple[bool, str]:
    cfg = ROLE_CONFIGS[role]
    text = f"{rec['department_title']} {rec['occupation_label']} {rec['occupation_keywords']} {rec['job_description_raw']}".lower()
    for ex in cfg["exclude_any"]:
        if ex.lower() in rec["department_title"].lower() or ex.lower() in rec["occupation_label"].lower():
            return False, f"제외 키워드({ex})"
    matched = [k for k in cfg["include_any"] if k.lower() in text]
    if not matched:
        return False, "핵심 직무 신호 미일치"
    # Extra precision checks for roles prone to OR-search noise
    if role == "반도체 공정기술":
        if "반도체" not in text and "웨이퍼" not in text:
            return False, "반도체 맥락 부재"
    if role == "프론트엔드 개발":
        if not any(k in text for k in ["프론트엔드", "frontend", "front-end", "react", "vue", "퍼블리셔", "웹 개발", "웹개발", "javascript", "typescript", "html", "ui"]):
            return False, "프론트엔드/웹 UI 신호 부재"
    if role == "디지털 콘텐츠 디자인":
        if not any(k in text for k in ["디자인", "디자이너", "포토샵", "일러스트", "상세페이지", "배너", "카드뉴스", "영상편집"]):
            return False, "디자인 직무 신호 부재"
    if role == "콘텐츠 마케팅":
        if not any(k in text for k in ["마케팅", "마케터", "sns", "콘텐츠 기획", "컨텐츠 기획", "캠페인", "홍보"]):
            return False, "마케팅 직무 신호 부재"
    if role == "총무·사무지원":
        if not any(k in text for k in ["총무", "경영지원", "사무지원", "일반사무", "비품", "행정지원", "사무보조"]):
            return False, "총무·사무지원 신호 부재"
    return True, ", ".join(matched[:4])


def main() -> None:
    all_records: list[dict[str, Any]] = []
    global_seen_ids: set[str] = set()
    collection_log: dict[str, Any] = {
        "collected_date": COLLECTED_DATE,
        "platform": "고용24 (work24.go.kr)",
        "primary_scope": "siteClcd=WORK (고용24 인증공고)",
        "roles": {},
        "private_link_diagnostic": {},
    }

    # 1. Collect pilot sample across the 5 roles (WORK = 고용24 인증공고 for full body text)
    for role, cfg in ROLE_CONFIGS.items():
        target_n = cfg["target_n"]
        role_records: list[dict[str, Any]] = []
        candidates_checked = 0
        excluded_noise = 0
        body_missing = 0
        queries_used: list[dict[str, Any]] = []

        print(f"\n=== Collecting [{role}] (target={target_n}) ===")
        for kw in cfg["queries"]:
            if len(role_records) >= target_n:
                break
            for page_idx in (1, 2):
                if len(role_records) >= target_n:
                    break
                items = search_work24(kw, site_clcd="WORK", page_index=page_idx, result_cnt=30)
                queries_used.append({"query": kw, "siteClcd": "WORK", "page": page_idx, "returned": len(items)})
                if not items:
                    break
                for it in items:
                    if len(role_records) >= target_n:
                        break
                    pid = it["posting_id"]
                    if pid in global_seen_ids:
                        continue
                    # Quick pre-filter on title for obviously unrelated noise to avoid useless detail fetches
                    candidates_checked += 1
                    detail = parse_detail_page(it["url"], pid, it["info_type_cd"], it["info_type_group"])
                    ok, reason = is_relevant_for_role(detail, role)
                    if not ok:
                        excluded_noise += 1
                        continue
                    global_seen_ids.add(pid)
                    if detail["body_captured"] != "확보":
                        body_missing += 1

                    # Classify
                    emp_group = classify_employment_group(detail["employment_type"], detail["department_title"])
                    grad_cond = extract_grad_expected(detail["education_and_grad_cond"], detail["job_description_raw"])
                    career_req, career_ev, career_conflict = classify_career(detail)
                    ai_req, ai_ev, ai_tasks, ai_comp_only, proc_ai, proc_ev = classify_ai(detail)
                    is_comp, comp_roles = detect_composite_role(detail, role)

                    detail.update(
                        {
                            "search_query": kw,
                            "field": cfg["field"],
                            "target_role": role,
                            "relevance_signals": reason,
                            "employment_group": emp_group,
                            "grad_expected_cond": grad_cond,
                            "is_composite_role": "예" if is_comp else "아니오",
                            "composite_other_roles": comp_roles,
                            "career_requirement": career_req,
                            "career_evidence": career_ev,
                            "career_conflict_flag": "예" if career_conflict else "아니오",
                            "ai_requirement": ai_req,
                            "ai_evidence": ai_ev,
                            "ai_tasks": ai_tasks,
                            "ai_company_product_only_flag": "예" if ai_comp_only else "아니오",
                            "hiring_process_ai": proc_ai,
                            "hiring_process_ai_evidence": proc_ev,
                        }
                    )
                    role_records.append(detail)
                    print(
                        f"  [{len(role_records):02d}] {pid} | {detail['company_name'][:18]} | "
                        f"{detail['department_title'][:32]} | 경력={career_req} | AI={ai_req} | 복합={detail['is_composite_role']}"
                    )
                    time.sleep(0.12)

        all_records.extend(role_records)
        collection_log["roles"][role] = {
            "collected_n": len(role_records),
            "candidates_checked": candidates_checked,
            "excluded_noise": excluded_noise,
            "body_missing": body_missing,
            "queries": queries_used,
        }

    # 2. Diagnostic check on private-linked postings (siteClcd=all, non-K IDs) to document body availability!
    print("\n=== Diagnostic: Private-linked postings (민간연계) body availability ===")
    diag_samples = []
    for role, kw in [
        ("디지털 콘텐츠 디자인", "웹디자인"),
        ("반도체 공정기술", "반도체 공정"),
        ("프론트엔드 개발", "프론트엔드"),
        ("콘텐츠 마케팅", "콘텐츠 마케팅"),
        ("총무·사무지원", "총무"),
    ]:
        items = search_work24(kw, site_clcd="all", page_index=1, result_cnt=20)
        non_k = [x for x in items if x["info_type_group"] != "tb_workinfoworknet"][:3]
        captured = 0
        for x in non_k:
            d = parse_detail_page(x["url"], x["posting_id"], x["info_type_cd"], x["info_type_group"])
            if d["body_captured"] == "확보":
                captured += 1
            diag_samples.append(
                {
                    "role": role,
                    "posting_id": x["posting_id"],
                    "source_type": d["source_type"],
                    "title": d["department_title"],
                    "body_len": len(d["job_description_raw"]),
                    "body_captured": d["body_captured"],
                    "url": x["url"],
                }
            )
            time.sleep(0.1)
        print(f"  [{role}] 민간연계 샘플 {len(non_k)}건 중 본문 확보(>=25자): {captured}건")
    collection_log["private_link_diagnostic"] = {
        "total_checked": len(diag_samples),
        "body_captured_n": sum(1 for x in diag_samples if x["body_captured"] == "확보"),
        "samples": diag_samples,
    }

    # 3. Compute pilot summary statistics
    summary_by_role: dict[str, Any] = {}
    for role in ROLE_CONFIGS:
        rows = [r for r in all_records if r["target_role"] == role]
        reg_rows = [r for r in rows if r["employment_group"] == "정규직"]

        def calc_metrics(subset: list[dict[str, Any]]) -> dict[str, Any]:
            n = len(subset)
            career_cnt = Counter(r["career_requirement"] for r in subset)
            ai_cnt = Counter(r["ai_requirement"] for r in subset)
            emp_cnt = Counter(r["employment_group"] for r in subset)
            career_known = [r for r in subset if r["career_requirement"] != "판단 불가"]
            entry_open = [r for r in career_known if r["career_requirement"] in ("신입만", "무경력 지원 가능")]
            entry_ai_known = [r for r in entry_open if r["ai_requirement"] != "판단 불가"]
            entry_ai_req_pref = [r for r in entry_ai_known if r["ai_requirement"] in ("필수", "우대")]
            entry_ai_any = [r for r in entry_ai_known if r["ai_requirement"] in ("필수", "우대", "주요업무만")]
            return {
                "total_n": n,
                "body_captured_n": sum(1 for r in subset if r["body_captured"] == "확보"),
                "employment_counts": dict(emp_cnt),
                "career_counts": dict(career_cnt),
                "career_known_denom": len(career_known),
                "entry_eligible_n": len(entry_open),
                "entry_eligible_rate": round(len(entry_open) / len(career_known) * 100, 1) if career_known else None,
                "ai_counts_all": dict(ai_cnt),
                "entry_ai_denom": len(entry_ai_known),
                "entry_ai_req_or_pref_n": len(entry_ai_req_pref),
                "entry_ai_req_or_pref_rate": round(len(entry_ai_req_pref) / len(entry_ai_known) * 100, 1) if entry_ai_known else None,
                "entry_ai_any_n": len(entry_ai_any),
                "composite_role_n": sum(1 for r in subset if r["is_composite_role"] == "예"),
                "career_conflict_n": sum(1 for r in subset if r["career_conflict_flag"] == "예"),
                "ai_company_only_n": sum(1 for r in subset if r["ai_company_product_only_flag"] == "예"),
            }

        summary_by_role[role] = {
            "all_collected": calc_metrics(rows),
            "regular_only": calc_metrics(reg_rows),
        }

    summary = {
        "meta": collection_log,
        "total_collected": len(all_records),
        "by_role": summary_by_role,
    }

    # 4. Save raw JSON, CSV dataset, summary JSON
    (OUT_DIR / "work24_pilot_raw.json").write_text(
        json.dumps(all_records, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (OUT_DIR / "work24_pilot_summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    csv_fields = [
        "posting_id", "platform", "source_type", "field", "target_role", "search_query",
        "is_composite_role", "composite_other_roles", "company_name", "industry",
        "company_size", "employee_count", "department_title", "occupation_label",
        "posted_date", "deadline_date", "collected_date", "work_location",
        "employment_type", "employment_group", "platform_career_label",
        "education_and_grad_cond", "grad_expected_cond", "body_captured",
        "career_requirement", "career_conflict_flag", "career_evidence",
        "ai_requirement", "ai_company_product_only_flag", "ai_tasks", "ai_evidence",
        "hiring_process", "hiring_process_ai", "hiring_process_ai_evidence",
        "submission_docs", "preferred_cond", "url", "job_description_raw",
    ]
    with (OUT_DIR / "work24_pilot_dataset.csv").open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=csv_fields, extrasaction="ignore")
        w.writeheader()
        for r in all_records:
            w.writerow(r)

    # 5. Build inter-rater reliability blind coding sheet (4 per role = 20 postings, prioritizing boundary cases)
    irr_rows: list[dict[str, Any]] = []
    for role in ROLE_CONFIGS:
        r_rows = [r for r in all_records if r["target_role"] == role]
        # Prioritize boundary cases (composite, conflict, AI mentioned, company-only AI)
        scored = sorted(
            r_rows,
            key=lambda x: (
                x["career_conflict_flag"] == "예",
                x["ai_requirement"] in ("필수", "우대", "주요업무만"),
                x["is_composite_role"] == "예",
                x["ai_company_product_only_flag"] == "예",
            ),
            reverse=True,
        )
        for r in scored[:4]:
            irr_rows.append(
                {
                    "posting_id": r["posting_id"],
                    "target_role": r["target_role"],
                    "company_name": r["company_name"],
                    "department_title": r["department_title"],
                    "employment_type": r["employment_type"],
                    "platform_career_label": r["platform_career_label"],
                    "education_and_grad_cond": r["education_and_grad_cond"],
                    "preferred_cond": r["preferred_cond"],
                    "job_description_raw": r["job_description_raw"],
                    "url": r["url"],
                    "coder1_career": "",
                    "coder1_ai_level": "",
                    "coder1_ai_tasks": "",
                    "coder1_composite": "",
                    "coder1_notes": "",
                    "coder2_career": "",
                    "coder2_ai_level": "",
                    "coder2_ai_tasks": "",
                    "coder2_composite": "",
                    "coder2_notes": "",
                    "agreed_career": "",
                    "agreed_ai_level": "",
                    "reconciliation_note": "",
                }
            )

    if irr_rows:
        with (OUT_DIR / "inter_rater_sample.csv").open("w", newline="", encoding="utf-8-sig") as f:
            w = csv.DictWriter(f, fieldnames=list(irr_rows[0].keys()))
            w.writeheader()
            w.writerows(irr_rows)

    print(f"\nDONE! Saved {len(all_records)} pilot postings to {OUT_DIR}")


if __name__ == "__main__":
    main()
