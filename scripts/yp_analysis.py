"""청년패널 YP2007로 본 인문·사회계열 4년제 졸업자의 대학원 진학과 그 뒤의 취업·임금.

입력: data/youth-panel/yp2007_long.csv (scripts/yp_extract.py가 만든 파일)
출력: outputs/yp-analysis/ 아래 CSV와 JSON

정의
- 대상: 4년제 대학을 졸업했고(최종학력 대졸 또는 석사 이상) 학부 전공계열이 인문(1)·사회(2)인 사람.
  학부 전공은 1차 조사의 '1번째 대학 전공계열'을 쓰고, 없으면 대학생으로 응답한 해의 전공계열 중 마지막 값을 쓴다.
- 학부 졸업 연도: 최종학력이 처음 '대졸'로 관측된 해의 최종학교 졸업연도.
- 대학원 진학: 한 번이라도 '석사 이상'이거나 '대학원생'으로 관측된 사람.
- 졸업 후 경과 연수 t = 조사 연도 - 학부 졸업 연도.
- 취업: 응답자 유형이 취업자(5).
- 월 임금(만원): 월평균으로 답했으면 그대로, 연봉으로 답했으면 12로 나눔. 주급·일급·시급 응답(약 2%)은 제외.
- 이상치: 월 30만원 미만 또는 2,000만원 초과는 응답 오류로 보고 제외.
임금은 소비자물가지수로 2024년 물가 기준으로 바꾼다(scripts/cpi.py). 회귀에는 조사 연도 고정효과도 넣는다.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cpi import to_2024  # noqa: E402


def load(path: Path) -> pd.DataFrame:
    d = pd.read_csv(path, low_memory=False)
    for c in ["wedu", "weduy", "wtype", "ya329", "ya034", "ya032", "yb224", "yb225"]:
        d[c] = d[c].where(d[c] < 9_000_000)
    d["year"] = 2006 + d["wave"]
    return d.sort_values(["sampid", "wave"])


def people(d: pd.DataFrame) -> pd.DataFrame:
    g = d.groupby("sampid")
    ba_year = d[d.wedu == 4].groupby("sampid")["weduy"].first().rename("ba_year")
    ma_year = d[d.wedu == 5].groupby("sampid")["weduy"].first().rename("ma_year")
    grad_waves = d[d.wtype == 4].groupby("sampid").size().rename("grad_student_waves")
    first_grad_year = d[(d.wtype == 4) | (d.wedu == 5)].groupby("sampid")["year"].first().rename("first_grad_seen")
    major = d[d.wave == 1].set_index("sampid")["ya329"].combine_first(
        d[(d.wtype == 3) & d.ya034.notna()].groupby("sampid")["ya034"].last()).rename("major")
    # 대학원생으로 응답한 해의 대학원 유형 중 가장 많이 나온 값 (1 일반, 2 특수, 3 전문)
    grad_type = (d[(d.wtype == 4) & d.ya032.isin([1, 2, 3])].groupby("sampid")["ya032"]
                 .agg(lambda s: s.mode().iloc[0]).rename("grad_type"))
    # 대학원생으로 응답한 해의 학위과정 중 가장 높은 값 (1 석사, 2 박사, 3 석박사 통합)
    program = d[(d.wtype == 4) & d.ya033.isin([1, 2, 3])].groupby("sampid")["ya033"].max().rename("program")
    p = pd.concat([ba_year, ma_year, grad_waves, first_grad_year, major, grad_type, program,
                   g["gender"].first(), g["yob"].first()], axis=1)
    p["went_grad"] = p.ma_year.notna() | p.grad_student_waves.notna()
    p = p[p.major.isin([1, 2]) & (p.ba_year.notna() | p.ma_year.notna())].copy()
    p["female"] = (p.gender == 2).astype(int)
    p["social"] = (p.major == 2).astype(int)
    return p


def panel(d: pd.DataFrame, p: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    x = d.merge(p[["ba_year", "went_grad", "female", "social", "ma_year"]], left_on="sampid", right_index=True)
    x = x[x.ba_year.notna() & x.wtype.notna()].copy()
    x["t"] = x.year - x.ba_year
    x = x[(x.t >= 1) & (x.t <= 12)]
    x["employed"] = (x.wtype == 5).astype(int)
    wage = np.where(x.yb224 == 2, x.yb225, np.where(x.yb224 == 1, x.yb225 / 12, np.nan))
    x["wage"] = wage
    raw = x.wage.notna().sum()
    outlier = x.wage.notna() & ((x.wage < 30) | (x.wage > 2000))
    x.loc[outlier, "wage"] = np.nan
    x["wage"] = to_2024(x.wage, x.year)  # 2024년 물가 기준(만원). 자르기는 명목 금액으로 한 뒤 바꾼다
    x["has_ma"] = (x.ma_year.notna() & (x.year >= x.ma_year)).astype(int)
    return x, {"wage_answers": int(raw), "outliers_removed": int(outlier.sum())}


def ols_cluster(y, X, cluster):
    """OLS with standard errors clustered by person."""
    X = np.asarray(X, float); y = np.asarray(y, float)
    XtX_inv = np.linalg.pinv(X.T @ X)
    b = XtX_inv @ X.T @ y
    e = y - X @ b
    meat = np.zeros((X.shape[1], X.shape[1]))
    for c in np.unique(cluster):
        idx = cluster == c
        s = X[idx].T @ e[idx]
        meat += np.outer(s, s)
    G, n, k = len(np.unique(cluster)), len(y), X.shape[1]
    V = XtX_inv @ meat @ XtX_inv * (G / (G - 1)) * ((n - 1) / (n - k))
    return b, np.sqrt(np.diag(V))


def design(df, cols, fe):
    X = df[cols].astype(float)
    for f in fe:
        X = X.join(pd.get_dummies(df[f], prefix=f, drop_first=True, dtype=float))
    X.insert(0, "const", 1.0)
    return X


def run(x: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    traj = (x.groupby(["went_grad", "t"])
             .agg(people=("sampid", "nunique"), employment_rate=("employed", "mean"),
                  wage_n=("wage", "count"), wage_median=("wage", "median"), wage_mean=("wage", "mean"))
             .reset_index())
    traj["group"] = np.where(traj.went_grad, "대학원 진학", "대학원 미진학")
    traj = traj.drop(columns="went_grad")

    results = {}
    # 임금: log(월 임금) ~ 대학원 진학 + 여성 + 사회계열 + 졸업 후 연수 고정효과 + 조사 연도 고정효과
    w = x[x.wage.notna() & (x.employed == 1)].copy()
    w["logw"] = np.log(w.wage)
    for name, sub in {"all_years": w, "t1_3": w[w.t <= 3], "t4_6": w[(w.t >= 4) & (w.t <= 6)], "t7_12": w[w.t >= 7]}.items():
        X = design(sub, ["went_grad", "female", "social"], ["t", "year"])
        b, se = ols_cluster(sub.logw, X, sub.sampid.values)
        coef = dict(zip(X.columns, zip(b, se)))
        results["log_wage_" + name] = {
            "n_obs": int(len(sub)), "n_people": int(sub.sampid.nunique()),
            **{k: {"coef": round(float(v[0]), 4), "se": round(float(v[1]), 4),
                   "pct_effect": round(float(np.expm1(v[0]) * 100), 1),
                   "ci95_pct": [round(float(np.expm1(v[0] - 1.96 * v[1]) * 100), 1),
                                round(float(np.expm1(v[0] + 1.96 * v[1]) * 100), 1)]}
               for k, v in coef.items() if k in ("went_grad", "female", "social")},
        }
    # 취업 여부(선형확률모형), 졸업 후 연수 구간별
    for name, sub in {"t1_3": x[x.t <= 3], "t4_6": x[(x.t >= 4) & (x.t <= 6)], "t7_12": x[x.t >= 7]}.items():
        X = design(sub, ["went_grad", "female", "social"], ["t", "year"])
        b, se = ols_cluster(sub.employed, X, sub.sampid.values)
        coef = dict(zip(X.columns, zip(b, se)))
        results["employed_" + name] = {
            "n_obs": int(len(sub)), "n_people": int(sub.sampid.nunique()),
            **{k: {"coef_pp": round(float(v[0]) * 100, 1), "se_pp": round(float(v[1]) * 100, 1)}
               for k, v in coef.items() if k in ("went_grad", "female", "social")},
        }
    # 누적 소득 근사: 해마다 (취업률 × 임금 중앙값 × 12)를 더한 값, 만원
    t10 = traj[traj.t <= 10].copy()
    t10["annual"] = t10.employment_rate * t10.wage_median * 12
    cum = t10.pivot(index="t", columns="group", values="annual").cumsum()
    gap = (cum["대학원 미진학"] - cum["대학원 진학"]).round(0)
    results["cumulative_gap_manwon"] = {int(k): int(v) for k, v in gap.items()}
    return traj, results


def main(root: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    d = load(root / "yp2007_long.csv")
    p = people(d)
    x, cleaning = panel(d, p)

    # 정의 A: 대학원에 간 적 있는 사람 전체 / B: 일반대학원 진학자 / C: 일반대학원 석사과정만(박사·통합과정 제외, 덱의 기준)
    general_ids = set(p.index[p.went_grad & (p.grad_type == 1)])
    excluded = set(p.index[p.went_grad]) - general_ids
    master_ids = set(p.index[p.went_grad & (p.grad_type == 1) & (p.program == 1)])
    excluded_m = set(p.index[p.went_grad]) - master_ids
    defs = {"all_grad": x, "general_grad": x[~x.sampid.isin(excluded)], "master_grad": x[~x.sampid.isin(excluded_m)]}
    summary = {
        "people": {"total": int(len(p)), "went_grad": int(p.went_grad.sum()), "has_ma": int(p.ma_year.notna().sum()),
                   "grad_type": {str(k): int(v) for k, v in p[p.went_grad].grad_type.value_counts(dropna=False).items()},
                   "general_grad": len(general_ids), "master_grad": len(master_ids),
                   "general_program": {str(k): int(v) for k, v in p.loc[list(general_ids)].program.value_counts(dropna=False).items()},
                   "humanities": int((p.major == 1).sum()), "social": int((p.major == 2).sum()),
                   "female": int(p.female.sum())},
        "person_years_t1_12": int(len(x)),
        "cleaning": cleaning,
    }
    for name, sub in defs.items():
        traj, res = run(sub)
        traj.to_csv(out / f"trajectory_{name}.csv", index=False)
        summary[name] = res
        print("==", name)
        print(traj.pivot(index="t", columns="group", values=["people", "employment_rate", "wage_median"]).round(2).to_string())
    (out / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2))
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
