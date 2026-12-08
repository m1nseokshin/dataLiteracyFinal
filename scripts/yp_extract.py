"""청년패널 YP2007 원표본 1-14차 엑셀에서 분석에 쓸 열만 뽑아 CSV 한 개로 저장한다.

이 엑셀 파일들은 openpyxl이 모르는 시트 속성(synchVertical)을 갖고 있어 그대로는 읽히지 않는다.
읽기 전에 그 이름을 openpyxl이 쓰는 이름(syncVertical)으로 바꿔 넘긴다.

사용: python3 -I scripts/yp_extract.py data/youth-panel
"""
import re
import sys
from pathlib import Path

import pandas as pd
from openpyxl.worksheet.properties import WorksheetProperties

_orig_init = WorksheetProperties.__init__


def _patched_init(self, *args, synchVertical=None, synchHorizontal=None, **kwargs):
    kwargs.setdefault("syncVertical", synchVertical)
    kwargs.setdefault("syncHorizontal", synchHorizontal)
    _orig_init(self, *args, **kwargs)


WorksheetProperties.__init__ = _patched_init

# 연도와 상관없는 열
FIXED = ["sampid", "gender", "yob"]
# 연도마다 있는 열: w{nn}... 또는 y{nn}...
PER_WAVE = [
    "w{w}type",   # 응답자 유형 (학생/취업자/미취업자)
    "w{w}edu",    # 최종학력 (4 대졸, 5 석사 이상)
    "w{w}eduy",   # 최종학교 졸업 연도
    "y{w}a329",   # 1번째 대학 전공계열 (1 인문, 2 사회)
    "y{w}a343",   # 2번째 대학 전공계열
    "y{w}a348",   # 대학원 입학 여부
    "y{w}a349",   # 대학원 입학 연도
    "y{w}a351",   # 대학원 졸업 여부
    "y{w}a355",   # 대학원 졸업 연도
    "y{w}a032",   # (재학 중) 대학원 유형 (1 일반, 2 특수, 3 전문)
    "y{w}a033",   # (재학 중) 대학원 학위과정
    "y{w}a034",   # (재학 중) 전공계열
    "y{w}a065",   # 학점평균
    "y{w}a036",   # (재학 중) 전공세부학과 코드
    "y{w}a330",   # [1번째 대학] 전공학과 (1차 조사용 코드)
    "y{w}a333",   # [1번째 대학] 대학유형
    "y{w}a328",   # [1번째 대학] 대학 소재지(시군구)
    "y{w}a029",   # (재학 중) 학교 소재지(시군구)
    "y{w}a357",   # 대학원 소재지(시군구)
    "y{w}g008",   # 아버지 최종학력
    "y{w}g010",   # 어머니 최종학력
    "y{w}g702",   # 가구 총 근로소득 금액
    "y{w}b001",   # 지난 1개월간 주로 한 일
    "y{w}b224",   # 임금 단위 (1 연봉, 2 월평균 ...)
    "y{w}b225",   # 현직장 임금 (만원)
]


def main(root: Path) -> None:
    frames = []
    for path in sorted((root / "extracted" / "original").glob("ypdata_w*.xlsx")):
        w = re.search(r"w(\d\d)", path.name).group(1)
        want = FIXED + [c.format(w=w) for c in PER_WAVE]
        df = pd.read_excel(path, usecols=lambda c: c in want)
        df = df.rename(columns={c.format(w=w): re.sub(r"\{w\}", "", c) for c in PER_WAVE})
        df["wave"] = int(w)
        frames.append(df)
        print(path.name, df.shape, flush=True)
    out = pd.concat(frames, ignore_index=True)
    dst = root / "yp2007_long.csv"
    out.to_csv(dst, index=False)
    print("saved", dst, out.shape)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
