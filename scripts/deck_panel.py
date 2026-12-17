"""outputs/yp-analysis의 summary.json·deep.json에서 덱이 쓰는 숫자를 뽑아 content.js의 panel 줄을 바꾼다.

사용: python3 scripts/deck_panel.py outputs/yp-analysis outputs/graduate-deck-v3/content.js
"""
import json
import re
import sys
from pathlib import Path

src, target = Path(sys.argv[1]), Path(sys.argv[2])
s = json.loads((src / "summary.json").read_text())
deep = json.loads((src / "deep.json").read_text())
g = s["master_grad"]  # 일반대학원 석사과정 진학자 기준
w = g["log_wage_all_years"]["went_grad"]
traj = __import__("csv").DictReader(open(src / "trajectory_master_grad.csv"))
rows = [r for r in traj if int(float(r["t"])) <= 8]  # 9년 차부터는 석사 진학자가 40명 미만이라 그림에서 뺀다
rate = lambda grp: [round(float(r["employment_rate"]), 3) for r in sorted((r for r in rows if r["group"] == grp), key=lambda r: float(r["t"]))]
be = deep["break_even"]
need = [x["required_premium_pct"] for x in be["scenarios"]]
het = deep["heterogeneity"]
hum, soc = het["사회계열=아니오"]["wage"], het["사회계열=예"]["wage"]
imp = deep["prediction"]["logw"]["importance"]

panel = {
    "n": s["people"]["total"], "nGrad": s["people"]["master_grad"],
    "wage": {"moe": 57.7, "pct": w["pct_effect"], "ci": w["ci95_pct"],
             "late": g["log_wage_t7_12"]["went_grad"]["pct_effect"], "lateCi": g["log_wage_t7_12"]["went_grad"]["ci95_pct"]},  # 석사를 마쳤을 7~12년 차만
    "time": {"nongrad": rate("대학원 미진학"), "grad": rate("대학원 진학")},
    "gap": {"peak": g["cumulative_gap_manwon"]["10"], "cum": [g["cumulative_gap_manwon"][str(t)] for t in range(1, 11)]},  # 졸업 후 연차별 누적으로 덜 번 돈(만 원)
    "breakEven": {"lo": min(need), "hi": max(need), "ciHi": be["ci_upper_pct"], "years": round(be["years_to_recover_at_ci_upper"]),
                  "base": be["base_annual_manwon"], "retireYears": be["years_after_t10"]},
    "split": {"hum": {"pct": hum["pct"], "ci": hum["ci"], "n": hum["n_grad_people"], "need": deep["split_break_even"]["인문"]["required_premium_pct_optimistic"]},
              "soc": {"pct": soc["pct"], "ci": soc["ci"], "n": soc["n_grad_people"], "need": deep["split_break_even"]["사회"]["required_premium_pct_optimistic"]}},
    "effects": deep["effects"],
    "robust": [deep["robustness"][k].get("pct") for k in deep["robustness"]],
    "interaction": deep["interaction_humanities"], "selection": deep["selection"], "entry": deep["entry_timing"],
    "empGap": {k: g[k]["went_grad"]["coef_pp"] for k in ("employed_t1_3", "employed_t4_6", "employed_t7_12")},
}
kl = json.loads((src / "klips.json").read_text())
tim = kl["people"]["석사_시점확인"]
panel["klips"] = {
    "nBA": kl["people"]["학사"], "nMA": kl["people"]["석사"], "years": kl["years"],
    "prem": kl["wage_premium"]["문과 전체"]["pct"], "premCi": kl["wage_premium"]["문과 전체"]["ci"],
    "byAge": [[k, v["pct"], v["ci"][0], v["ci"][1]] for k, v in kl["wage_premium_by_age"].items()],
    "laterShare": round(100 * tim["일하다 진학"] / (tim["일하다 진학"] + tim["바로 진학"])), "timingN": tim["일하다 진학"] + tim["바로 진학"],
}
sys.path.insert(0, str(Path(__file__).resolve().parent))
from cpi import TUITION_2Y  # noqa: E402
pk = f"점추정{kl['wage_premium']['문과 전체']['pct']}%"
nat, pri = TUITION_2Y["국립(서울과기대)"], TUITION_2Y["사립(고려대)"]
panel["klips"].update(breakEvenAge=kl["break_even_age"][f"{pk}_등록금0_할인0%"],
                      breakEvenNational=kl["break_even_age"][f"{pk}_등록금{nat}_할인0%"],
                      breakEvenPrivate=kl["break_even_age"][f"{pk}_등록금{pri}_할인0%"],
                      breakEvenDiscNoTuition=kl["break_even_age"][f"{pk}_등록금0_할인3%"])
panel["tuition"] = {"national": nat, "private": pri}

# 지역별고용조사(전국 단면, 2021-2025 하반기): 전공별 석사 임금 차이(가중, 목회자 제외)와 전공별 본전 나이
lf = json.loads((src / "lfs.json").read_text())
wn, wa = lf["premium_weighted_no_religion"], lf["premium_weighted"]
age_w = lf["premium_by_age_no_religion_weighted"]
be_f = lambda k: [lf["break_even_by_field"][k]["ages"][f"등록금{t}_할인0%"] for t in (nat, pri)]
panel["lfs"] = {
    "years": [2021, 2025], "nMA": lf["obs"]["석사"], "nBA": lf["obs"]["학사"],
    "fields": [{"name": k, "pct": wn[k]["pct"], "ci": wn[k]["ci"], "n": wn[k]["n_ma_obs"]} for k in ("경영·행정·법", "사회과학", "인문")],
    "humAll": {"pct": wa["인문"]["pct"], "ci": wa["인문"]["ci"], "n": wa["인문"]["n_ma_obs"]},
    "hum3034": {"pct": age_w["인문"]["30-34"]["pct"], "ci": age_w["인문"]["30-34"]["ci"]},
    "clergyShare": lf["religion_share"]["인문"]["석사"], "clergyShareBA": lf["religion_share"]["인문"]["학사"], "all": wa["문과 전체"]["pct"],
    "be": {k: be_f(k) for k in ("경영·행정·법", "사회과학", "인문")},  # 월급 + 취업률 차이까지 넣은 본전 나이
    "beWageOnly": {k: [lf["break_even_by_field"][k]["ages_wage_only"][f"등록금{t}_할인0%"] for t in (nat, pri)] for k in ("경영·행정·법", "사회과학", "인문")},
    "empGap": {k: lf["employment_gap_adj_no_religion_weighted"][k]["pct"] for k in ("경영·행정·법", "사회과학", "인문")},
}
# 본전 계산기(calc.js)가 쓰는 입력. lfs_analysis.py의 본전 나이 계산과 같은 재료다.
#   annual: 노동패널 학사의 나이대별 연소득(만 원, 2024년 물가) / prem: 나이대별 석사 임금 차이(%, 종교인 제외·가중)
#   emp: 나이대별 석사 취업률 차이(%p)와 학사 취업률 / gap: 졸업 후 10년 동안 덜 번 돈(만 원, 청년패널)
BANDS = ["25-29", "30-34", "35-39", "40-44", "45-49", "50-54", "55-59"]
eb = lf["employment_by_age_no_religion_weighted"]
panel["calc"] = {
    "annual": {b: kl["ba_profile_2024"][b]["연소득"] for b in BANDS + ["60-64"]},
    "prem": {f: {b: age_w[f][b]["pct"] for b in BANDS} for f in ("경영·행정·법", "사회과학", "인문")},
    "emp": {f: {b: {"pct": eb[f][b]["pct"], "ba": eb[f][b]["ba_rate"]} for b in BANDS} for f in ("경영·행정·법", "사회과학", "인문")},
    "gap": {f: lf["break_even_by_field"][f]["gap10_manwon"] for f in ("경영·행정·법", "사회과학", "인문")},
}
# 예술(디자인 포함): lfs_arts.py가 같은 방식으로 따로 계산. 예술은 졸업 후 10년 덜 번 돈·학사 소득 자료가 없다.
# 덜 번 돈은 문과에서 가장 작은 값(사회계열)을, 학사 소득은 문과 값(예술 학사보다 높아 석사에 유리)을 대신 쓴다 = 석사에 유리한 쪽.
ART = "예술·디자인"
ar = json.loads((src / "lfs_arts.json").read_text())
panel["calc"]["prem"][ART] = {b: ar["premium_by_age_no_religion_weighted"][b]["pct"] for b in BANDS}
panel["calc"]["emp"][ART] = {b: {"pct": ar["employment_by_age_no_religion_weighted"][b]["pct"], "ba": ar["employment_by_age_no_religion_weighted"][b]["ba_rate"]} for b in BANDS}
panel["calc"]["gap"][ART] = lf["break_even_by_field"]["사회과학"]["gap10_manwon"]
panel["calc"]["substitute"] = [ART]
panel["calc"]["tiers"] = {"default": [["national", "국립", nat], ["private", "사립", pri]], ART: [["national", "국립", ar["tuition_pnu_arts_2y"]]]}
panel["lfsArts"] = {"nMA": ar["obs"]["석사"], "nBA": ar["obs"]["학사"], "pct": ar["premium_weighted_no_religion"]["pct"], "ci": ar["premium_weighted_no_religion"]["ci"]}
text = target.read_text()
new, n = re.subn(r"^    panel: .*$", "    panel: " + json.dumps(panel, ensure_ascii=False) + ",", text, flags=re.M)
assert n == 1, "panel line not found"
target.write_text(new)
print(json.dumps(panel, ensure_ascii=False))
