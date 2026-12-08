"""한국노동패널(KLIPS) 1998-2024로 본 인문·사회계열 학사와 석사의 생애 소득.

청년패널은 졸업 후 12년까지만 보여 준다. 여기서는 25~64세 전 연령의 학사·석사 졸업자를 비교해
(1) 나이대별 석사 임금 프리미엄, (2) 25~60세 생애 소득 차이를 실제 자료로 계산한다.

정의
- 대상: 최종학력이 4년제 대학 졸업(학사) 또는 대학원 석사 졸업인 사람. 박사는 뺀다.
  전공계열이 인문 또는 사회인 사람. 전공은 1-2차 최종학력 전공계열(11 인문, 12 사회)과
  4차 이후 학교 이력(학위과정 4년제·석사, 전공 1 인문 2 사회)에서 처음 확인된 값을 쓴다.
- 소득: 임금근로자는 월평균임금, 비임금근로자는 월평균소득(만원). 30만~3,000만 원 밖은 응답 오류로 보고 뺀다.
- 회귀: log 월소득 ~ 석사 + 여성 + 나이 고정효과 + 조사연도 고정효과, 사람 단위 군집 표준오차.
- 생애 소득: 나이대(5세)·학력별 취업률과 소득(소비자물가지수로 2024년 물가 기준)으로,
  학사는 25세부터, 석사는 27세부터(2년 재학) 60세까지 더한다. 등록금은 따로 표시한다.
선택 편향(석사에 가는 사람이 원래 다를 수 있음)은 통제하지 못한다.

사용: python3 -I scripts/klips_analysis.py data/klips outputs/yp-analysis
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from yp_analysis import ols_cluster  # noqa: E402
from cpi import TUITION_2Y, to_2024  # noqa: E402

FIELD = {1: "인문", 2: "사회"}
BANDS = [(25, 29), (30, 34), (35, 39), (40, 44), (45, 49), (50, 54), (55, 59), (60, 64)]


def field_of(d: pd.DataFrame) -> pd.Series:
    parts = []
    w12 = d[d.wave <= 2]
    old = w12[w12.p0110.isin([7, 8]) & w12.p0113.isin([11, 12])]
    parts.append(old.assign(f=old.p0113 - 10)[["pid", "wave", "f"]])
    for deg, maj in [("p5250", "p5252"), ("p5270", "p5272"), ("p5290", "p5292"), ("p5310", "p5312"), ("p5202", "p5204")]:
        if deg in d and maj in d:
            s = d[d[deg].isin([2, 3]) & d[maj].isin([1, 2])]
            parts.append(s.assign(f=s[maj])[["pid", "wave", "f"]])
    a = pd.concat(parts).sort_values("wave")
    return a.groupby("pid")["f"].first().map(FIELD)


def design(df, cols, fe):
    X = df[cols].astype(float)
    for f in fe:
        X = X.join(pd.get_dummies(df[f], prefix=f, drop_first=True, dtype=float))
    X.insert(0, "const", 1.0)
    return X.loc[:, (X.std() > 0) | (X.columns == "const")]


def effect(sub, y, cols=("ma", "female"), fe=("age", "year")):
    X = design(sub, list(cols), list(fe))
    b, se = ols_cluster(sub[y], X, sub.pid.values)
    k = list(X.columns).index("ma")
    n_ma = int(sub[sub.ma == 1].pid.nunique())
    if y == "logy":
        return {"pct": round(float(np.expm1(b[k]) * 100), 1),
                "ci": [round(float(np.expm1(b[k] - 1.96 * se[k]) * 100), 1), round(float(np.expm1(b[k] + 1.96 * se[k]) * 100), 1)],
                "n_people": int(sub.pid.nunique()), "n_ma_people": n_ma}
    return {"pp": round(float(b[k] * 100), 1), "ci": [round(float((b[k] - 1.96 * se[k]) * 100), 1), round(float((b[k] + 1.96 * se[k]) * 100), 1)],
            "n_people": int(sub.pid.nunique()), "n_ma_people": n_ma}


def main(root: Path, out: Path) -> None:
    d = pd.read_csv(root / "klips_long.csv", low_memory=False)
    for c in d.columns:
        if c not in ("pid",):
            d[c] = pd.to_numeric(d[c], errors="coerce")
            d.loc[d[c] < 0, c] = np.nan  # -1 모름/무응답
    raw = d.copy()
    fld = field_of(d)
    d = d.merge(fld.rename("field"), left_on="pid", right_index=True, how="inner")
    d["female"] = (d.groupby("pid").p0101.transform("first") == 2).astype(int)
    grad = d.p0111 == 1
    d = d[grad & d.p0110.isin([7, 8])].copy()
    d["ma"] = (d.p0110 == 8).astype(int)
    d["age"] = d.p0107
    d = d[(d.age >= 25) & (d.age <= 64)]
    d["employed"] = (d.p0201 == 1).astype(int)
    inc = d.p1642.where(d.p1642.notna(), d.p1672)
    d["inc"] = inc.where((inc >= 30) & (inc <= 3000))
    d["band"] = pd.cut(d.age, [b[0] - 1 for b in BANDS] + [64], labels=[f"{a}-{b}" for a, b in BANDS])

    # 학사·석사 시점: 학교 이력에서 4년제 졸업연도와 석사 졸업연도를 찾아, 3년 이내면 바로 진학, 4년 이상이면 일하다 진학으로 본다
    blocks = [("p5250", "p5248"), ("p5270", "p5268"), ("p5290", "p5288"), ("p5310", "p5308"), ("p5202", None)]
    hist = pd.concat([raw[raw[dg].isin([2, 3])][["pid", dg, gy]].rename(columns={dg: "deg", gy: "gy"}) for dg, gy in blocks if gy and dg in raw])
    hist = hist.dropna(subset=["gy"])
    gap_years = hist[hist.deg == 3].groupby("pid").gy.min() - hist[hist.deg == 2].groupby("pid").gy.min()
    timing = pd.cut(gap_years, [-10, 3, 99], labels=["바로 진학", "일하다 진학"])
    d["timing"] = d.pid.map(timing).astype(object).where(d.ma == 1, "학사")

    res = {"people": {"학사": int(d[d.ma == 0].pid.nunique()), "석사": int(d[d.ma == 1].pid.nunique()),
                      "석사_시점확인": {k: int(v) for k, v in timing.value_counts().items()},
                      "자기응답_계열(참고)": {f: int(d[d.field == f].pid.nunique()) for f in FIELD.values()}},
           "years": [int(d.year.min()), int(d.year.max())], "person_years": int(len(d))}
    w = d[d.inc.notna() & (d.employed == 1)].assign(logy=lambda z: np.log(z.inc))
    res["wage_premium"] = {"문과 전체": effect(w, "logy"),
                           **{f"{f}(자기응답, 참고)": effect(w[w.field == f], "logy") for f in FIELD.values()},
                           **{k: effect(w[(w.timing == "학사") | (w.timing == k)], "logy") for k in ("바로 진학", "일하다 진학")}}
    res["wage_premium_by_age"] = {f"{a}-{b}": effect(w[(w.age >= a) & (w.age <= b)], "logy", fe=("year",)) for a, b in BANDS[:-1]}
    res["employment_gap"] = effect(d, "employed")

    # 학사 졸업자의 실제 나이별 연소득(2024년 기준): 취업률 × 월소득 중앙값 × 12
    w["logy_2024"] = np.log(to_2024(w.inc, w.year))  # 소비자물가지수로 2024년 물가 기준
    ba = d[d.ma == 0]
    prof = pd.DataFrame({"emp": ba.groupby("band", observed=False).employed.mean(),
                         "inc": np.exp(w[w.ma == 0].groupby("band", observed=False).logy_2024.median())})
    prof["annual"] = prof.emp * prof.inc * 12
    res["ba_profile_2024"] = {str(k): {"취업률": round(float(r.emp), 3), "월소득": round(float(r.inc)), "연소득": round(float(r.annual))} for k, r in prof.iterrows()}
    by_age = {age: float(prof.loc[f"{a}-{b}", "annual"]) for a, b in BANDS for age in range(a, b + 1)}

    # 청년패널의 10년 차 누적 차이(초기 비용) + 노동패널의 35~60세 실제 소득 곡선(이후 기반)으로 필요한 프리미엄
    deep = json.loads((out / "deep.json").read_text())
    gaps = {"문과 전체": deep["break_even"]["gap10_manwon"], "인문": deep["split_break_even"]["인문"]["gap10_manwon"],
            "사회": deep["split_break_even"]["사회"]["gap10_manwon"]}
    ages = list(range(35, 61))
    need = {}
    for k, g in gaps.items():
        need[k] = {f"할인{int(r*100)}%_등록금{t}": round((g + t) / sum(by_age[a] / (1 + r) ** (a - 34) for a in ages) * 100, 1)
                   for r in (0.0, 0.03) for t in (0, *TUITION_2Y.values())}
    res["break_even_with_real_profile"] = {"ages": [35, 60], "gap10_from_youth_panel": gaps, "required_premium_pct": need}

    # 노동패널의 석사 프리미엄(점추정·신뢰구간 하한)이 35세부터 붙는다고 보고, 10년 차 손실을 다 메우는 나이
    prem = res["wage_premium"]["문과 전체"]
    cross = {}
    for label, pval in (("점추정", prem["pct"]), ("신뢰구간 하한", prem["ci"][0])):
        for t in (0, *TUITION_2Y.values()):
            for r in (0.0, 0.03):
                cum, hit = -(gaps["문과 전체"] + t), None
                for a in range(35, 61):
                    cum += by_age[a] * pval / 100 / (1 + r) ** (a - 34)
                    if cum >= 0 and hit is None:
                        hit = a
                cross[f"{label}{pval}%_등록금{t}_할인{int(r*100)}%"] = hit
    res["break_even_age"] = cross
    (out / "klips.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
