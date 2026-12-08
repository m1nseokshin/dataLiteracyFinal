"""지역별고용조사(국가데이터처, MDIS 공공용 하반기 B형 2021-2025)로 본 문과 학사와 석사의 임금 차이.

청년패널(진학자 대 미진학자, 졸업 후 12년 추적)과 노동패널(평생 석사 프리미엄)을 큰 표본으로 다시 확인한다.
한 시점 단면 자료이고 사람 번호가 없다(같은 가구가 여러 해 표본에 들어갈 수 있음). 그래서 연도별 추정을 먼저 보고,
다섯 해를 합친 값은 정밀한 참고값으로 쓴다. 인과가 아니라 같은 나이·성별·연도에서의 차이다.

정의
- 대상: 최종학력 4년제 대학(5) 또는 대학원 석사(6), 수학구분 졸업(1), 만 25~64세, 임금근로자(종사상지위 1~3).
- 전공: 교육정도_전문대이상계열코드 3 인문학, 4 사회과학·언론·정보학, 5 경영·행정·법학 (문과 = 3·4·5).
  석사는 최종학력의 전공이라 대학원 전공일 가능성이 크다.
- 석사에는 일반대학원과 특수·전문대학원(경영·행정대학원, 법학전문대학원)이 함께 들어 있다.
- 임금: 최근 3개월 월평균 급여(만원). 노동패널과 같게 30~3,000만 원 밖은 뺀다.
- 회귀: log 월급 ~ 석사 + 여성 + 만 나이(1세) 고정효과 + 조사연도 고정효과. 직업·산업은 학위가 임금으로 가는 길목이라 넣지 않는다.
  표준오차는 이분산 강건(HC1). 가중값은 시도 가중값(연도별 열 이름이 달라 맞췄다).

사용: python3 -I scripts/lfs_analysis.py data/lfs-region outputs/yp-analysis
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

FIELDS = {3: "인문", 4: "사회과학", 5: "경영·행정·법"}
BANDS = [(25, 29), (30, 34), (35, 39), (40, 44), (45, 49), (50, 54), (55, 59)]
LAW, RELIGION = "271", "254"  # 8차 한국표준직업분류 소분류: 271 법률 전문가, 254 종교 관련 종사자(MDIS 코드표)


def load(root: Path) -> pd.DataFrame:
    pkl = root / "lfs_h2_2021_2025.pkl"
    if pkl.exists():
        return pd.read_pickle(pkl)
    ds = []
    for y in range(2021, 2026):
        d = pd.read_csv(root / "x" / f"lfs_h2_{y}.csv", encoding="cp949", low_memory=False)
        d = d.rename(columns={"시도전국가중값": "wt", "시도가중값": "wt"})
        d["year"] = y
        ds.append(d)
    d = pd.concat(ds, ignore_index=True)
    d.to_pickle(pkl)
    return d


def ols_hc1(y, X, w=None):
    X = np.asarray(X, float); y = np.asarray(y, float)
    if w is not None:
        sw = np.sqrt(np.asarray(w, float) / np.mean(w))
        X, y = X * sw[:, None], y * sw
    XtX_inv = np.linalg.pinv(X.T @ X)
    b = XtX_inv @ X.T @ y
    e = y - X @ b
    meat = (X * (e ** 2)[:, None]).T @ X
    n, k = X.shape
    V = XtX_inv @ meat @ XtX_inv * n / (n - k)
    return b, np.sqrt(np.diag(V))


def effect(sub: pd.DataFrame, fe=("age", "year"), weighted=False, y="logw") -> dict:
    X = sub[["ma", "female"]].astype(float)
    for f in fe:
        X = X.join(pd.get_dummies(sub[f], prefix=f, drop_first=True, dtype=float))
    X.insert(0, "const", 1.0)
    X = X.loc[:, (X.std() > 0) | (X.columns == "const")]
    b, se = ols_hc1(sub[y], X, sub.wt if weighted else None)
    k = list(X.columns).index("ma")
    pct = (lambda v: round(float(v * 100), 1)) if y != "logw" else (lambda v: round(float(np.expm1(v) * 100), 1))  # 취업은 %p
    return {"pct": pct(b[k]), "ci": [pct(b[k] - 1.96 * se[k]), pct(b[k] + 1.96 * se[k])],
            "n_obs": int(len(sub)), "n_ma_obs": int(sub.ma.sum())}


def main(root: Path, out: Path) -> None:
    d = load(root)
    s = d[d["학력코드"].isin([5, 6]) & (d["교육정도_수학구분코드"] == 1)
          & d["교육정도_전문대이상계열코드"].isin(list(FIELDS)) & d["만연령"].between(25, 64)].copy()
    s["ma"] = (s["학력코드"] == 6).astype(int)
    s["female"] = (s["성별코드"] == 2).astype(int)
    s["age"] = s["만연령"].astype(int)
    s["field"] = s["교육정도_전문대이상계열코드"].astype(int).map(FIELDS)
    s["employed"] = (s["경제활동구분코드"] == 1).astype(int)
    s["occ3"] = s["3자리_8차직업소분류코드"].astype("Int64").astype(str).str.zfill(3)
    wage = s["최근3개월_월평균급여"]
    w = s[s["현직장종사상지위코드"].isin([1, 2, 3]) & wage.between(30, 3000)].copy()
    w["logw"] = np.log(w["최근3개월_월평균급여"])
    hours = w["조사대상주간_주업근무시간수"]
    w["occ3"] = w["3자리_8차직업소분류코드"].astype("Int64").astype(str).str.zfill(3)

    res = {"source": "국가데이터처 지역별고용조사 하반기 B형(공공용) 2021-2025, MDIS, DOI 10.23333/PN.50149389.V2.2",
           "obs": {"학사": int((w.ma == 0).sum()), "석사": int(w.ma.sum())},
           "obs_by_field": {f: {"학사": int(((w.field == f) & (w.ma == 0)).sum()), "석사": int(((w.field == f) & (w.ma == 1)).sum())} for f in FIELDS.values()},
           "median_wage": {f: {"학사": float(w[(w.field == f) & (w.ma == 0)]["최근3개월_월평균급여"].median()),
                               "석사": float(w[(w.field == f) & (w.ma == 1)]["최근3개월_월평균급여"].median())} for f in FIELDS.values()}}
    groups = {"문과 전체": w, **{f: w[w.field == f] for f in FIELDS.values()}}
    res["premium"] = {k: effect(g) for k, g in groups.items()}
    res["premium_weighted"] = {k: effect(g, weighted=True) for k, g in groups.items()}
    res["premium_by_year"] = {k: {int(y): effect(g[g.year == y], fe=("age",)) for y in sorted(g.year.unique())} for k, g in groups.items()}
    res["premium_by_age"] = {k: {f"{a}-{b}": effect(g[g.age.between(a, b)], fe=("year",)) for a, b in BANDS} for k, g in groups.items()}

    # 민감도: 전일제(주 36시간 이상), 시간당 임금, 법률 전문가 제외
    ft = w[hours >= 36]
    hw = w[hours.between(1, 98)].copy()
    hw["logw"] = np.log(hw["최근3개월_월평균급여"] / (hours[hw.index] * 52 / 12))
    nolaw = w[w.occ3 != LAW]
    norel = w[w.occ3 != RELIGION]
    neither = w[~w.occ3.isin([LAW, RELIGION])]
    res["sensitivity"] = {
        "전일제(주36시간+)": {k: effect(g[g.index.isin(ft.index)]) for k, g in groups.items()},
        "시간당 임금": {k: effect(hw[hw.index.isin(g.index)]) for k, g in groups.items()},
        "법률 전문가 제외": {k: effect(g[g.index.isin(nolaw.index)]) for k, g in groups.items()},
        "종교 관련 종사자 제외": {k: effect(g[g.index.isin(norel.index)]) for k, g in groups.items()},
        "법률·종교 제외": {k: effect(g[g.index.isin(neither.index)]) for k, g in groups.items()},
    }
    res["premium_by_age_no_religion"] = {k: {f"{a}-{b}": effect(g[g.age.between(a, b) & g.index.isin(norel.index)], fe=("year",)) for a, b in BANDS} for k, g in groups.items()}
    res["premium_by_year_no_religion"] = {k: {int(y): effect(g[(g.year == y) & g.index.isin(norel.index)], fe=("age",)) for y in sorted(g.year.unique())} for k, g in groups.items()}
    res["parttime_share"] = {f: {"학사": round(float((w[(w.field == f) & (w.ma == 0)]["조사대상주간_주업근무시간수"] < 36).mean() * 100), 1),
                                 "석사": round(float((w[(w.field == f) & (w.ma == 1)]["조사대상주간_주업근무시간수"] < 36).mean() * 100), 1)} for f in FIELDS.values()}
    res["law_share_ma"] = {f: round(float((w[(w.field == f) & (w.ma == 1)].occ3 == LAW).mean() * 100), 1) for f in FIELDS.values()}
    res["religion_share"] = {f: {"학사": round(float((w[(w.field == f) & (w.ma == 0)].occ3 == RELIGION).mean() * 100), 1),
                                 "석사": round(float((w[(w.field == f) & (w.ma == 1)].occ3 == RELIGION).mean() * 100), 1)} for f in FIELDS.values()}
    res["median_wage_no_religion"] = {f: {"학사": float(norel[(norel.field == f) & (norel.ma == 0)]["최근3개월_월평균급여"].median()),
                                          "석사": float(norel[(norel.field == f) & (norel.ma == 1)]["최근3개월_월평균급여"].median())} for f in FIELDS.values()}
    top = w[w.ma == 1].groupby("field").occ3.value_counts(normalize=True).groupby(level=0).head(5)
    res["top_occ_ma"] = {f: {o: round(float(v) * 100, 1) for (ff, o), v in top.items() if ff == f} for f in FIELDS.values()}
    # 취업률(임금근로 여부와 무관, 경제활동구분 1=취업)
    res["employment_gap_pp"] = {k: round(float((s[(s.field == k) | (k == "문과 전체")].groupby("ma").employed.mean().diff().iloc[-1]) * 100), 1) for k in groups}

    # 같은 나이·성별·연도끼리 본 취업률 차이(%p, 가중). 종교인 제외는 임금과 똑같이 맞춘다(취업자 중 종교 관련 종사자를 뺀다).
    s_norel = s[s.occ3 != RELIGION]
    sgroups = {"문과 전체": s_norel, **{f: s_norel[s_norel.field == f] for f in FIELDS.values()}}
    res["employment_gap_adj_no_religion_weighted"] = {k: effect(g, weighted=True, y="employed") for k, g in sgroups.items()}
    res["employment_gap_adj_weighted"] = {k: effect(g, weighted=True, y="employed") for k, g in
                                          {"문과 전체": s, **{f: s[s.field == f] for f in FIELDS.values()}}.items()}
    res["employment_by_age_no_religion_weighted"] = {k: {f"{a}-{b}": {**effect(g[g.age.between(a, b)], fe=("year",), weighted=True, y="employed"),
                                                                       "ba_rate": round(float(np.average(g[(g.ma == 0) & g.age.between(a, b)].employed, weights=g[(g.ma == 0) & g.age.between(a, b)].wt)), 3)}
                                                          for a, b in BANDS} for k, g in sgroups.items()}

    # 목회자(종교 관련 종사자) 제외는 결과(직업)로 거르는 것이라 본 분석이 아니라 민감도다. 신학 석사→목회는 별도 직업 경로라 따로 본다.
    res["premium_weighted_no_religion"] = {k: effect(g[g.index.isin(norel.index)], weighted=True) for k, g in groups.items()}
    res["premium_by_age_no_religion_weighted"] = {k: {f"{a}-{b}": effect(g[g.age.between(a, b) & g.index.isin(norel.index)], fe=("year",), weighted=True) for a, b in BANDS}
                                                  for k, g in groups.items()}

    # 본전 나이: 청년패널 10년 차 누적 손실(+등록금)을, 노동패널 학사의 나이별 실제 연소득 × 이 자료의 나이대별 석사 프리미엄으로 35세부터 메운다.
    # 나이대별 프리미엄은 목회자 제외·가중값 적용(가장 후한 쪽). 60~64세 구간은 55~59세 값을 쓴다. 60세 은퇴 가정.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from cpi import TUITION_2Y  # noqa: E402
    kl = json.loads((out / "klips.json").read_text())
    deep = json.loads((out / "deep.json").read_text())
    prof = kl["ba_profile_2024"]
    annual = {a: prof[f"{lo}-{hi}"]["연소득"] for lo, hi in BANDS + [(60, 64)] for a in range(lo, hi + 1)}
    gap = {"문과 전체": deep["break_even"]["gap10_manwon"], "인문": deep["split_break_even"]["인문"]["gap10_manwon"],
           "사회과학": deep["split_break_even"]["사회"]["gap10_manwon"], "경영·행정·법": deep["split_break_even"]["사회"]["gap10_manwon"]}
    # 석사의 나이별 연소득 = 학사 연소득 × (1 + 임금 차이) × (석사 취업률 / 학사 취업률). 취업률 차이까지 넣어야 석사에 유리한 쪽을 다 넣은 값이다.
    be = {}
    for k in groups:
        band = res["premium_by_age_no_religion_weighted"][k]
        eband = res["employment_by_age_no_religion_weighted"][k]
        key = lambda a: next(f"{lo}-{hi}" for lo, hi in BANDS if lo <= min(a, 59) <= hi)
        wage_only = {a: band[key(a)]["pct"] / 100 for a in range(35, 61)}
        with_emp = {a: (1 + band[key(a)]["pct"] / 100) * (eband[key(a)]["ba_rate"] + eband[key(a)]["pct"] / 100) / eband[key(a)]["ba_rate"] - 1 for a in range(35, 61)}
        out_k = {"gap10_manwon": gap[k]}
        for name, prem in (("ages", with_emp), ("ages_wage_only", wage_only)):
            cases = {}
            for tname, t in (("등록금0", 0), *((f"등록금{v}", v) for v in TUITION_2Y.values())):
                for r in (0.0, 0.03):
                    cum, hit = -(gap[k] + t), None
                    for a in range(35, 61):
                        cum += annual[a] * max(prem[a], -1) / (1 + r) ** (a - 34)
                        if cum >= 0 and hit is None:
                            hit = a
                    cases[f"{tname}_할인{int(r * 100)}%"] = hit
            out_k[name] = cases
        be[k] = out_k
    res["break_even_by_field"] = be

    (out / "lfs.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
