"""지역별고용조사로 본 예술(디자인 포함) 계열 학사와 석사의 임금·취업률 차이. lfs_analysis.py와 같은 정의·같은 회귀를 쓴다.

본전 계산기에 '예술' 계열을 더하려고 만들었다. 문과 3계열(인문·사회과학·경영행정법)은 lfs_analysis.py가 그대로 맡는다.
전공 코드 2 = 예술(교육정도_전문대이상계열코드, 직업 분포로 확인: 문화·예술 직업 비중이 높다). 석사는 최종학력의 전공이라 대학원 전공일 가능성이 크다.
종교 관련 종사자(254) 제외·가중값 적용은 문과와 똑같이 맞춘다.

사용: python3 -I scripts/lfs_arts.py data/lfs-region outputs/yp-analysis
"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lfs_analysis import BANDS, RELIGION, effect, load  # noqa: E402

ARTS = 2
# 부산대 일반대학원 2024학년도 등록금 일람표(신입생, p.55) 예능계열(기타): 입학금 181,000 + 수업료Ⅰ 436,000 + 수업료Ⅱ 2,774,000(학기당)
# 출처: 2025학년도 전기 일반대학원 신입생 모집요강 https://go.pusan.ac.kr/down/mojib/RF(0)_25041113431.pdf
PNU_ARTS_2Y = round(((436000 + 2774000) * 4 + 181000) / 10000)  # 1,302만 원


def main(root: Path, out: Path) -> None:
    d = load(root)
    s = d[d["학력코드"].isin([5, 6]) & (d["교육정도_수학구분코드"] == 1) & (d["교육정도_전문대이상계열코드"] == ARTS) & d["만연령"].between(25, 64)].copy()
    s["ma"] = (s["학력코드"] == 6).astype(int)
    s["female"] = (s["성별코드"] == 2).astype(int)
    s["age"] = s["만연령"].astype(int)
    s["employed"] = (s["경제활동구분코드"] == 1).astype(int)
    s["occ3"] = s["3자리_8차직업소분류코드"].astype("Int64").astype(str).str.zfill(3)
    w = s[s["현직장종사상지위코드"].isin([1, 2, 3]) & s["최근3개월_월평균급여"].between(30, 3000)].copy()
    w["logw"] = np.log(w["최근3개월_월평균급여"])
    norel, s_norel = w[w.occ3 != RELIGION], s[s.occ3 != RELIGION]

    res = {"source": "국가데이터처 지역별고용조사 하반기 B형(공공용) 2021-2025, MDIS, DOI 10.23333/PN.50149389.V2.2 · 전공 코드 2(예술)",
           "obs": {"학사": int((w.ma == 0).sum()), "석사": int(w.ma.sum())},
           "obs_norel": {"학사": int((norel.ma == 0).sum()), "석사": int(norel.ma.sum())},
           "median_wage": {"학사": float(w[w.ma == 0]["최근3개월_월평균급여"].median()), "석사": float(w[w.ma == 1]["최근3개월_월평균급여"].median())},
           "religion_share_ma": round(float((w[w.ma == 1].occ3 == RELIGION).mean() * 100), 1),
           "premium": effect(w), "premium_weighted": effect(w, weighted=True),
           "premium_weighted_no_religion": effect(norel, weighted=True),
           "premium_by_age_no_religion_weighted": {f"{a}-{b}": effect(norel[norel.age.between(a, b)], fe=("year",), weighted=True) for a, b in BANDS},
           "employment_gap_adj_no_religion_weighted": effect(s_norel, weighted=True, y="employed"),
           "employment_by_age_no_religion_weighted": {}}
    for a, b in BANDS:
        g = s_norel[s_norel.age.between(a, b)]
        ba = g[g.ma == 0]
        res["employment_by_age_no_religion_weighted"][f"{a}-{b}"] = {
            **effect(g, fe=("year",), weighted=True, y="employed"), "ba_rate": round(float(np.average(ba.employed, weights=ba.wt)), 3)}
    # 본전 나이(lfs_analysis.py와 같은 식). 예술은 졸업 후 10년 덜 번 돈·학사 연소득 자료가 없다.
    # 덜 번 돈은 문과에서 가장 작은 값(사회계열 2,790만 원)이 석사에 가장 유리하고, 학사 연소득은 문과 값이 예술 학사보다 높아 석사에 유리하다.
    # 문과 전체 값(5,932만 원)은 석사에 불리한 쪽이라 민감도로만 둔다.
    kl = json.loads((out / "klips.json").read_text())
    deep = json.loads((out / "deep.json").read_text())
    annual = {a: kl["ba_profile_2024"][f"{lo}-{hi}"]["연소득"] for lo, hi in BANDS + [(60, 64)] for a in range(lo, hi + 1)}
    band, eband = res["premium_by_age_no_religion_weighted"], res["employment_by_age_no_religion_weighted"]
    key = lambda a: next(f"{lo}-{hi}" for lo, hi in BANDS if lo <= min(a, 59) <= hi)
    prem = {a: (1 + band[key(a)]["pct"] / 100) * (eband[key(a)]["ba_rate"] + eband[key(a)]["pct"] / 100) / eband[key(a)]["ba_rate"] - 1 for a in range(35, 61)}

    def recover(gap, tuition):
        cum, hit = -(gap + tuition), None
        for a in range(35, 61):
            cum += annual[a] * max(prem[a], -1)
            if cum >= 0 and hit is None:
                hit = a
        return {"age": hit, "left_at_60": round(cum)}

    gaps = {"문과 전체 값": deep["break_even"]["gap10_manwon"], "사회계열 값(가장 작은 값)": deep["split_break_even"]["사회"]["gap10_manwon"], "덜 번 돈 0": 0}
    res["break_even"] = {g: {f"등록금{t}": recover(v, t) for t in (0, PNU_ARTS_2Y)} for g, v in gaps.items()}
    res["tuition_pnu_arts_2y"] = PNU_ARTS_2Y
    (out / "lfs_arts.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
