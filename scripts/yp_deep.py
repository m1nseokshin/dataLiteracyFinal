"""청년패널 YP2007 심화 분석: 손익분기, 누구에게 다른가, 강건성, 예측 모델.

yp_analysis.py의 정의(인문·사회계열 4년제 졸업자, 일반대학원 진학자 대 미진학자)를 그대로 쓰고,
그 위에 다음을 더한다.
1. 손익분기: 10년 차까지 벌어진 누적 소득 차이를 은퇴까지 메우려면 석사 임금이 매년 몇 % 높아야 하나.
2. 집단별 효과: 상경계열, 수도권 대학, 학점 A, 성별, 부모 학력에 따라 대학원 효과가 다른가.
3. 강건성: 임금 이상치 기준을 바꾸거나 중앙값 회귀를 써도 결론이 같은가.
4. 예측 모델: 졸업 4~6년 차 취업·임금을 예측할 때 어떤 변수가 가장 크게 작용하나(교차검증 + 순열 중요도).

사용: python3 -I scripts/yp_deep.py data/youth-panel outputs/yp-analysis
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from yp_analysis import design, load, ols_cluster, panel, people, run  # noqa: E402
from cpi import TUITION_2Y  # noqa: E402

CAPITAL = lambda c: ((c >= 101) & (c <= 125)) | ((c >= 401) & (c <= 410)) | ((c >= 801) & (c <= 831))
MAJOR = {"U0101": "어문", "U0102": "인문과학", "U0201": "경영·경제", "U0202": "법", "U0203": "사회과학"}


def background(d: pd.DataFrame, p: pd.DataFrame) -> pd.DataFrame:
    """사람마다 한 줄: 세부 전공, 대학 소재지, 학점, 부모 학력, 가구 근로소득."""
    for c in ["ya029", "ya328", "ya065", "yg008", "yg010", "yg702"]:
        if c in d:
            d[c] = pd.to_numeric(d[c], errors="coerce")
            d[c] = d[c].where(d[c] < 9_000_000)
    stu = d[d.wtype == 3]
    code = stu[stu.ya036.astype(str).str.match(r"U0[12]")].groupby("sampid")["ya036"].last().astype(str).str[:5]
    b = pd.DataFrame(index=p.index)
    b["major_grp"] = code.map(MAJOR)
    b["major_grp"] = b["major_grp"].fillna(p.major.map({1: "인문(세부 미상)", 2: "사회(세부 미상)"}))
    loc = stu.groupby("sampid")["ya029"].last() if "ya029" in d else pd.Series(dtype=float)
    loc = loc.combine_first(d[d.wave == 1].set_index("sampid")["ya328"])
    b["capital"] = CAPITAL(loc.reindex(p.index)).astype(float).where(loc.reindex(p.index).notna())
    gpa = stu.dropna(subset=["ya065"]).groupby("sampid")["ya065"].last()
    b["gpa_A"] = (gpa == 1).astype(float).reindex(p.index).where(gpa.reindex(p.index).notna())
    w1 = d[d.wave == 1].set_index("sampid")
    b["father_college"] = w1.yg008.isin([6, 7, 8]).astype(float).where(w1.yg008.notna()).reindex(p.index)
    b["mother_college"] = w1.yg010.isin([6, 7, 8]).astype(float).where(w1.yg010.notna()).reindex(p.index)
    inc = d.dropna(subset=["yg702"]).sort_values("wave").groupby("sampid")["yg702"].first()
    b["log_hh_income"] = np.log1p(inc.reindex(p.index))
    b["biz"] = (b.major_grp == "경영·경제").astype(float)
    return b


def grad_effect(sub: pd.DataFrame, y: str) -> dict:
    X = design(sub, ["went_grad", "female", "social"], ["t", "year"])
    X = X.loc[:, (X.std() > 0) | (X.columns == "const")]
    b, se = ols_cluster(sub[y], X, sub.sampid.values)
    k = list(X.columns).index("went_grad")
    out = {"n_people": int(sub.sampid.nunique()), "n_grad_people": int(sub[sub.went_grad == 1].sampid.nunique())}
    if y == "logw":
        out.update(pct=round(float(np.expm1(b[k]) * 100), 1),
                   ci=[round(float(np.expm1(b[k] - 1.96 * se[k]) * 100), 1), round(float(np.expm1(b[k] + 1.96 * se[k]) * 100), 1)])
    else:
        out.update(pp=round(float(b[k] * 100), 1), ci=[round(float((b[k] - 1.96 * se[k]) * 100), 1), round(float((b[k] + 1.96 * se[k]) * 100), 1)])
    return out


def break_even(traj: pd.DataFrame, gap10: float, ages: pd.Series, wage_ci_hi: float) -> dict:
    """10년 차 누적 차이(gap10, 만원)를 은퇴(60세)까지 메우는 데 필요한 연 임금 프리미엄."""
    ng = traj[(traj.group == "대학원 미진학") & (traj.t == 10)].iloc[0]
    base = float(ng.employment_rate * ng.wage_median * 12)  # 10년 차 미진학자 연 소득(만원)
    age10 = float(ages.median()) + 10
    years = int(round(60 - age10))
    rows = []
    for g in (0.0, 0.02):  # 11년 차 이후 실질 임금 상승률
        for r in (0.0, 0.03):  # 할인율
            s = sum(((1 + g) / (1 + r)) ** k for k in range(1, years + 1))
            for tuition in (0, *TUITION_2Y.values()):  # 석사 2년 수업료(국립·사립 예시) 포함 여부
                need = (gap10 + tuition) / (base * s)
                rows.append({"growth": g, "discount": r, "tuition": tuition, "required_premium_pct": round(need * 100, 1)})
    # 신뢰구간 상한 프리미엄으로 몇 년이 걸리나 (성장·할인 없음, 등록금 제외)
    yrs_at_hi = gap10 / (base * wage_ci_hi / 100) if wage_ci_hi > 0 else None
    return {"base_annual_manwon": round(base), "median_ba_age": float(ages.median()), "years_after_t10": years,
            "gap10_manwon": round(gap10), "scenarios": rows, "ci_upper_pct": wage_ci_hi,
            "years_to_recover_at_ci_upper": round(yrs_at_hi, 1) if yrs_at_hi else None}


def effects(w: pd.DataFrame) -> dict:
    """한 회귀에 여러 요인을 함께 넣어, 각 요인이 임금을 몇 % 바꾸는지 나란히 본다(졸업 연차·조사 연도 고정효과)."""
    cols = {"went_grad": "대학원 진학", "female": "여성", "capital": "수도권 대학", "biz": "경영·경제 전공",
            "social": "사회계열", "father_college": "아버지 대졸 이상"}
    sub = w.dropna(subset=list(cols)).copy()
    X = design(sub, list(cols), ["t", "year"])
    b, se = ols_cluster(sub.logw, X, sub.sampid.values)
    out = {"n_people": int(sub.sampid.nunique()), "n_grad_people": int(sub[sub.went_grad == 1].sampid.nunique()), "items": []}
    for c, lab in cols.items():
        k = list(X.columns).index(c)
        out["items"].append({"name": lab, "pct": round(float(np.expm1(b[k]) * 100), 1),
                             "ci": [round(float(np.expm1(b[k] - 1.96 * se[k]) * 100), 1), round(float(np.expm1(b[k] + 1.96 * se[k]) * 100), 1)]})
    out["items"].sort(key=lambda r: -abs(r["pct"]))
    return out


def interaction(w: pd.DataFrame) -> dict:
    """인문과 사회계열의 대학원 효과가 정말 다른지: 한 모델에 대학원 × 인문 상호작용을 넣어 차이 자체를 검정한다."""
    sub = w.assign(hum=(w.social == 0).astype(int))
    sub["grad_x_hum"] = sub.went_grad * sub.hum
    X = design(sub, ["went_grad", "hum", "grad_x_hum", "female"], ["t", "year"])
    b, se = ols_cluster(sub.logw, X, sub.sampid.values)
    k = list(X.columns).index("grad_x_hum")
    from math import erf, sqrt
    z = b[k] / se[k]
    pval = 2 * (1 - 0.5 * (1 + erf(abs(z) / sqrt(2))))
    return {"diff_pct_points": round(float(b[k] * 100), 1), "se": round(float(se[k] * 100), 1), "p_value": round(float(pval), 3),
            "note": "인문 석사 효과 − 사회 석사 효과(로그 차이 ×100). 6개 하위집단 비교 중 하나"}


def selection(p: pd.DataFrame, b: pd.DataFrame) -> dict:
    """진학자와 미진학자가 원래 어떻게 달랐나(학점 A 비율, 수도권 대학 비율, 아버지 대졸 비율)."""
    q = p.join(b[["gpa_A", "capital", "father_college"]])
    out = {}
    for c in ["gpa_A", "capital", "father_college"]:
        g = q.groupby("went_grad")[c].agg(["mean", "count"])
        out[c] = {("진학" if k else "미진학"): {"share": round(float(r["mean"]) * 100, 1), "n": int(r["count"])} for k, r in g.iterrows()}
    return out


def split_break_even(x: pd.DataFrame, years: int) -> dict:
    """인문·사회계열 따로: 10년 차 누적 차이와, 낙관적 가정(실질 임금 연 2% 상승, 할인·등록금 없음)에서 필요한 프리미엄."""
    out = {}
    for label, val in (("인문", 0), ("사회", 1)):
        traj, res = run(x[x.social == val])
        ng = traj[(traj.group == "대학원 미진학") & (traj.t == 10)].iloc[0]
        base = float(ng.employment_rate * ng.wage_median * 12)
        gap = res["cumulative_gap_manwon"][10]
        s = sum(1.02 ** k for k in range(1, years + 1))
        out[label] = {"gap10_manwon": gap, "base_annual_manwon": round(base), "required_premium_pct_optimistic": round(gap / (base * s) * 100, 1)}
    return out


def robustness(x: pd.DataFrame) -> dict:
    from sklearn.linear_model import QuantileRegressor
    raw = np.where(x.yb224 == 2, x.yb225, np.where(x.yb224 == 1, x.yb225 / 12, np.nan))
    base = x.assign(rawwage=raw)
    base = base[(base.employed == 1) & base.rawwage.notna() & (base.rawwage > 0)]
    out = {}
    for name, lo, hi in [("자르지 않음(0 초과)", 0, np.inf), ("30~2,000만 원(기본)", 30, 2000), ("50~1,500만 원", 50, 1500)]:
        s = base[(base.rawwage >= lo) & (base.rawwage <= hi)].assign(logw=lambda z: np.log(z.rawwage))
        out[name] = grad_effect(s, "logw")
    q1, q99 = base.rawwage.quantile([.01, .99])
    s = base.assign(logw=np.log(base.rawwage.clip(q1, q99)))
    out["상하위 1% 눌러 맞춤"] = grad_effect(s, "logw")
    s = base[(base.rawwage >= 30) & (base.rawwage <= 2000)].assign(logw=lambda z: np.log(z.rawwage))
    X = design(s, ["went_grad", "female", "social"], ["t", "year"])
    qr = QuantileRegressor(quantile=0.5, alpha=0, solver="highs", fit_intercept=False).fit(X.values, s.logw.values)
    out["중앙값 회귀(점추정만)"] = {"pct": round(float(np.expm1(qr.coef_[list(X.columns).index("went_grad")]) * 100), 1)}
    return out


def predict(x: pd.DataFrame, b: pd.DataFrame) -> dict:
    from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
    from sklearn.inspection import permutation_importance
    from sklearn.model_selection import KFold, StratifiedKFold
    from sklearn.metrics import roc_auc_score, r2_score

    mid = x[(x.t >= 4) & (x.t <= 6)]
    per = mid.groupby("sampid").agg(employed=("employed", "mean"), logw=("wage", lambda w: np.log(w).mean()),
                                    went_grad=("went_grad", "first"), female=("female", "first"), social=("social", "first"))
    per = per.join(b)
    per["yob"] = x.groupby("sampid")["yob"].first()
    feats = ["went_grad", "female", "biz", "social", "capital", "gpa_A", "father_college", "mother_college", "log_hh_income", "yob"]
    names = {"went_grad": "대학원 진학", "female": "여성", "biz": "경영·경제 전공", "social": "사회계열",
             "capital": "수도권 대학", "gpa_A": "학점 A", "father_college": "아버지 대졸 이상",
             "mother_college": "어머니 대졸 이상", "log_hh_income": "가구 근로소득", "yob": "출생연도"}
    res = {}
    for target in ("employed", "logw"):
        df = per.dropna(subset=[target]).copy()
        X = df[feats].astype(float).values
        if target == "employed":
            y = (df.employed >= 0.5).astype(int).values
            folds = StratifiedKFold(5, shuffle=True, random_state=7).split(X, y)
            model = lambda: HistGradientBoostingClassifier(max_depth=3, learning_rate=0.05, max_iter=300, random_state=7)
            score = lambda m, Xt, yt: roc_auc_score(yt, m.predict_proba(Xt)[:, 1])
            scoring = "roc_auc"
        else:
            y = df.logw.values
            folds = KFold(5, shuffle=True, random_state=7).split(X)
            model = lambda: HistGradientBoostingRegressor(max_depth=3, learning_rate=0.05, max_iter=300, random_state=7)
            score = lambda m, Xt, yt: r2_score(yt, m.predict(Xt))
            scoring = "r2"
        scores, imps = [], []
        for tr, te in folds:
            m = model().fit(X[tr], y[tr])
            scores.append(score(m, X[te], y[te]))
            pi = permutation_importance(m, X[te], y[te], scoring=scoring, n_repeats=20, random_state=7)
            imps.append(pi.importances_mean)
        imp = pd.Series(np.mean(imps, axis=0), index=[names[f] for f in feats]).sort_values(ascending=False)
        res[target] = {"n": int(len(df)), scoring: round(float(np.mean(scores)), 3),
                       "importance": {k: round(float(v), 4) for k, v in imp.items()}}
    return res


def main(root: Path, out: Path) -> None:
    d = load(root / "yp2007_long.csv")
    p = people(d)
    x, _ = panel(d, p)
    general = set(p.index[p.went_grad & (p.grad_type == 1) & (p.program == 1)])  # 일반대학원 석사과정만
    excluded = set(p.index[p.went_grad]) - general
    x = x[~x.sampid.isin(excluded)].copy()
    x["went_grad"] = x.went_grad.astype(int)
    p = p[~p.index.isin(excluded)]
    b = background(d, p)
    x = x.merge(b, left_on="sampid", right_index=True, how="left")

    traj = pd.read_csv(out / "trajectory_master_grad.csv")
    summ = json.loads((out / "summary.json").read_text())
    gap10 = summ["master_grad"]["cumulative_gap_manwon"]["10"]
    ci_hi = summ["master_grad"]["log_wage_all_years"]["went_grad"]["ci95_pct"][1]
    ages = (p.ba_year - p.yob).dropna()
    result = {"break_even": break_even(traj, gap10, ages, ci_hi)}
    result["split_break_even"] = split_break_even(x.assign(went_grad=x.went_grad.astype(bool)), result["break_even"]["years_after_t10"])

    w = x[x.wage.notna() & (x.employed == 1)].assign(logw=lambda z: np.log(z.wage))
    groups = {"경영·경제 전공": "biz", "수도권 대학": "capital", "학점 A": "gpa_A", "여성": "female",
              "아버지 대졸 이상": "father_college", "사회계열": "social"}
    het = {}
    for label, col in groups.items():
        for val, tag in ((1, "예"), (0, "아니오")):
            ws, es = w[w[col] == val], x[(x[col] == val) & (x.t >= 4) & (x.t <= 6)]
            if ws[ws.went_grad == 1].sampid.nunique() < 8:
                het[f"{label}={tag}"] = {"note": "대학원 진학자 8명 미만, 추정 안 함", "n_grad_people": int(ws[ws.went_grad == 1].sampid.nunique())}
                continue
            het[f"{label}={tag}"] = {"wage": grad_effect(ws, "logw"), "employed_t4_6": grad_effect(es, "employed")}
    result["heterogeneity"] = het
    result["effects"] = effects(w)
    result["interaction_humanities"] = interaction(w)
    result["selection"] = selection(p, b)
    gap = (p[p.went_grad].first_grad_seen - p[p.went_grad].ba_year)
    result["entry_timing"] = {"n": int(len(gap)), "within_2y": int((gap <= 2).sum()), "after_4y": int((gap >= 4).sum()), "unknown": int(gap.isna().sum())}
    result["coverage"] = {c: int(b[c].notna().sum()) for c in ["capital", "gpa_A", "father_college", "log_hh_income"]}
    result["major_groups"] = {k: int(v) for k, v in b.major_grp.value_counts().items()}
    result["grad_major_groups"] = None
    result["robustness"] = robustness(x)
    result["prediction"] = predict(x, b)
    (out / "deep.json").write_text(json.dumps(result, ensure_ascii=False, indent=1))
    print(json.dumps(result, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
