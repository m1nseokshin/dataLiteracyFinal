"""한국노동패널(KLIPS) 1-27차 개인 자료에서 학력·전공·취업·소득 변수만 뽑아 긴 형태 CSV 한 개로 만든다.

변수(통합변수명 p__XXXX, 차수마다 p01XXXX ... p27XXXX):
  0101 성별, 0104 출생연도, 0107 만나이, 0110 최종학력(7 4년제, 8 석사, 9 박사), 0111 이수여부(1 졸업),
  0113 전공계열(1-2차, 11 인문 12 사회), 0201 취업자 여부(1 취업자), 0211 취업형태,
  1642 임금근로자 월평균임금(만원), 1672 비임금근로자 월평균소득(만원),
  학교 이력 블록(4차 이후): 대학교1~4의 학위과정(5250/5270/5290/5310: 2 4년제, 3 석사),
  전공(5252/5272/5292/5312: 1 인문 2 사회), 졸업연도(5248/5268/5288/5308)

사용: python3 -I scripts/klips_extract.py data/klips
"""
import glob
import re
import sys
from pathlib import Path

import pandas as pd

KEYS = ["0101", "0104", "0107", "0110", "0111", "0113", "0201", "0211", "1642", "1672",
        "5250", "5252", "5248", "5270", "5272", "5268", "5290", "5292", "5288", "5310", "5312", "5308",
        "5202", "5204"]


def main(root: Path) -> None:
    frames = []
    for f in sorted(glob.glob(str(root / "extracted" / "*" / "klips??p.dta"))):
        w = re.search(r"klips(\d\d)p", f).group(1)
        with pd.io.stata.StataReader(f) as r:
            have = set(r.variable_labels())
        cols = ["pid"] + [f"p{w}{k}" for k in KEYS if f"p{w}{k}" in have]
        df = pd.read_stata(f, columns=cols, convert_categoricals=False)
        df = df.rename(columns={f"p{w}{k}": "p" + k for k in KEYS})
        df["wave"] = int(w)
        frames.append(df)
        print(Path(f).name, df.shape, flush=True)
    out = pd.concat(frames, ignore_index=True)
    out["year"] = 1997 + out.wave
    dst = root / "klips_long.csv"
    out.to_csv(dst, index=False)
    print("saved", dst, out.shape)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
