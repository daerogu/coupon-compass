"""v4.2 공통 결과 관리 스크립트.

ml/results/*.csv·*.json(실험 산출물)을 읽어
  1) apps/web/data/results.js  (서비스 소개·프로젝트 상세 페이지가 쓰는 수치)
  2) docs/RESULTS.md           (보고서·검증용 표)
를 만든다. 웹·보고서의 숫자는 이 출력만 사용한다.
예외(원본 EDA 값, 01 노트북에서 계산): 사용자×쿠폰 밀도, 판매기간 중앙값. 데이터 규모는 RUN_MANIFEST.json에서 읽는다.
C-2 부트스트랩은 C2_common_rows.csv에서 다시 계산한다(사용자 단위 1,000회, seed 0).
모델 재학습·튜닝 없음. 실행: python ml/src/build_final_results.py
"""
import json, os
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
R = os.path.join(ROOT, "ml", "results")
rd = lambda f: pd.read_csv(os.path.join(R, f))
rj = lambda f: json.load(open(os.path.join(R, f), encoding="utf-8"))
r4 = lambda x: None if pd.isna(x) else round(float(x), 6)

# ---------- 데이터 규모 (원본 집계, RUN_MANIFEST와 동일) ----------
import re
import numpy as np
_man = rj("RUN_MANIFEST.json")["data"]
_num = lambda key: int(re.search(key + r" ([\d,]+)", _man).group(1).replace(",", ""))
DATA = {"users": _num("사용자"), "coupons": _num("쿠폰"), "visits": _num("방문"), "purchases": _num("구매"),
        "density_pct": 0.0358, "sale_period_median_days": 3,  # 원본 EDA 값(01_EDA_Data_Split)
        "web_catalog": 225}

# ---------- 실험 A: 분할 분포 ----------
A = rd("A_split_distribution.csv")
split_rows = [{"split": r["split"], "users": int(r["사용자수"]), "coupons_on_sale": int(r["판매중쿠폰수"]),
               "views": int(r["조회수"]), "purchases": int(r["구매수"]),
               "buy_share": r4(r["기록반응중_구매비중"]), "new_user_ratio": r4(r["신규사용자비율"]),
               "avg_rate": r4(r["구매_평균할인율"]), "user_days": None if pd.isna(r["평가_사용자일"]) else int(r["평가_사용자일"]),
               "cand_per_day": r4(r["일평균후보수"]), "pos_rate": r4(r["평가_positive비율"]),
               "new_coupon_buy_ratio": r4(r["구매쿠폰_신규쿠폰비율"]), "avg_disc_price": r4(r["구매_평균할인가"]),
               "median_actions": r4(r["사용자당행동수_중앙값"]),
               "genre_share": {c.replace("장르비중_", ""): r4(r[c]) for c in A.columns if c.startswith("장르비중_")}}
              for _, r in A.iterrows()]

# ---------- 실험 B: 성능 비교 (95% CI) ----------
B = rd("B_final_ci.csv")
J = rd("B_jax.csv")
ORDER = ["LightGBM", "Feature-MLP(메인)", "Feature-MLP(1차)", "ItemCF(ID)", "Content+지역", "Pop(타입)", "DAE(타입)",
         "ItemCF(ID,자기제외)", "UserCF(ID)", "UserCF(타입)", "Pop구매(ID)", "Pop가중(ID)", "Rule", "Content", "BPR-MF(타입)", "ItemCF(타입)", "Pop조회(ID)", "Random"]
FAMILY = {"LightGBM": "참고(수업 외 GBDT)", "Feature-MLP(메인)": "신경망·메인", "Feature-MLP(1차)": "신경망",
          "DAE(타입)": "신경망(AutoEncoder)", "BPR-MF(타입)": "행렬분해", "ItemCF(ID)": "협업필터링",
          "ItemCF(ID,자기제외)": "협업필터링", "ItemCF(타입)": "협업필터링", "UserCF(ID)": "협업필터링", "UserCF(타입)": "협업필터링", "Content+지역": "콘텐츠", "Content": "콘텐츠",
          "Rule": "규칙", "Pop(타입)": "인기", "Pop구매(ID)": "인기", "Pop가중(ID)": "인기", "Pop조회(ID)": "인기", "Random": "기준"}
bench = []
for split in ["val", "test"]:
    for m in ORDER:
        a = B[(B.split == split) & (B.model == m) & (B.metric == "전체")]
        d = B[(B.split == split) & (B.model == m) & (B.metric == "발견")]
        if a.empty: continue
        a, d = a.iloc[0], d.iloc[0]
        bench.append({"split": split, "model": m, "family": FAMILY.get(m, ""), "HR5": r4(a.HR5), "lo": r4(a.lo), "hi": r4(a.hi),
                      "NDCG5": r4(a.NDCG5), "HR5_new": r4(a.HR5_new), "Div5": r4(a.Div5), "discHR5": r4(d.HR5), "n": int(a.n)})
    for _, r in J[J.split == split].iterrows():
        fam = "순차(GRU)" if "GRU" in r.model else "신경망(NCF)"
        bench.append({"split": split, "model": r.model, "family": fam, "HR5": r4(r.HR5), "lo": None, "hi": None,
                      "NDCG5": r4(r.NDCG5), "HR5_new": r4(r.HR5_new), "Div5": r4(r.Div5), "discHR5": r4(r.disc_HR5), "n": int(r.n),
                      "note": "단일 시드"})

# ---------- 실험 C: 신규 사용자 ----------
CS = rd("C_seed_ci.csv")
coldC1 = []
for k in sorted(CS.k.unique()):
    h = CS[(CS.k == k) & (CS.metric == "hit")].iloc[0]; d = CS[(CS.k == k) & (CS.metric == "disc")].iloc[0]
    coldC1.append({"k": int(k), "HR5": r4(h["mean"]), "lo": r4(h.lo), "hi": r4(h.hi), "n": int(h.n),
                   "discHR5": r4(d["mean"]), "disc_lo": r4(d.lo), "disc_hi": r4(d.hi), "n_disc": int(d.n)})
CH = rd("C_hybrid_mlp.csv")
blend = [{"k": int(r.k), "w": r.w, "HR_blend": r4(r.test_HR_blend), "HR_mlp": r4(r.test_HR_mlp), "n": int(r.n)} for _, r in CH.iterrows()]
C2 = rd("C2_common_summary.csv")
coldC2 = [{"model": r.model, "k": int(r.k), "n": int(r.n), "HR5": r4(r.HR5), "lo": r4(r.HR5_lo), "hi": r4(r.HR5_hi),
           "n_disc": int(r.n_disc), "discHR5": r4(r.discHR5), "disc_lo": r4(r.disc_lo), "disc_hi": r4(r.disc_hi)} for _, r in C2.iterrows()]
def _c2_boot(col):
    m = rd("C2_common_rows.csv"); m = m[m.model == "Feature-MLP(메인)"]
    a = m.pivot(index="u", columns="k", values=col).dropna(subset=[0, 10]); d = (a[10] - a[0]).values
    rng = np.random.default_rng(0); bs = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(1000)]
    lo, hi = np.percentile(bs, [2.5, 97.5])
    return round(d.mean() * 100, 1), [round(lo * 100, 1), round(hi * 100, 1)], len(d)
_g, _ci, _n = _c2_boot("hit"); _dg, _dci, _dn = _c2_boot("disc_hit")
C2_BOOT = {"HR_gain_k0_to_k10_pp": _g, "ci": _ci, "n": _n, "disc_gain_pp": _dg, "disc_ci": _dci, "n_disc": _dn,
           "source": "C2_common_rows.csv 사용자 단위 부트스트랩 1,000회(seed 0)"}

# ---------- 실험 D: Context ablation ----------
D = rd("D_mlp_ablation.csv")
abl = [{"split": r.split, "variant": r.variant, "metric": r.metric, "HR5": r4(r.HR5), "dHR5": r4(r.dHR5_vs_full)} for _, r in D.iterrows()]

# ---------- 실험 E: 정책 ----------
EP = rd("E_policy_test.csv"); EW = rd("E_web_test.csv"); EG = rd("E_policy_grid_val.csv")
pol_test = [{"metric": r.metric, "policy": r.policy, "params": r.params, "HR5": r4(r.HR5), "NDCG5": r4(r.NDCG5), "Div5": r4(r.Div5),
             "Coverage": r4(r.Coverage), "LowRankShare": r4(r.LowRankShare), "n": int(r.n)} for _, r in EP.iterrows()]
web_test = [{"set": r.set, "policy": r.policy, "params": r.params, "HR5": r4(r.HR5), "NDCG5": r4(r.NDCG5), "Div5": r4(r.Div5),
             "Coverage": r4(r.Coverage), "n": int(r.n)} for _, r in EW.iterrows()]
pol_sel, web_sel = rj("E_policy_selected.json"), rj("E_web_selected.json")

# ---------- 다양성·관심 프로필 ----------
DV = rd("B_diversity.csv")
div = [{"split": r.split, "lam": r4(r.lam), "metric": r.metric, "HR5": r4(r.HR5), "Div5": r4(r.Div5)} for _, r in DV.iterrows()]
PB = rd("profile_blend.csv")
prof = [{"split": r.split, "alpha": r4(r.alpha), "HR5": r4(r.HR5), "discHR5": r4(r.disc_HR5)} for _, r in PB.iterrows()]

# ---------- 운영 지표 ----------
F = rd("F_ops_metrics.csv"); FE = rj("F_ops_env.json")
ops = {"latency_median_ms": [r4(F["중앙_ms"].min()), r4(F["중앙_ms"].max())], "latency_p95_ms": [r4(F["P95_ms"].min()), r4(F["P95_ms"].max())],
       "latency_max_ms": r4(F["최대_ms"].max()), "json_KB": FE["model_web_json_KB"], "load_ms": FE["엔진로드_ms"],
       "rss_increase_MB": FE["RSS_엔진증가_MB"], "rss_peak_MB": FE["RSS_측정중최대_MB"], "env": FE,
       "rows": [{"k": int(r["행동수"]), "survey": r["설문"], "mode": r["모드"], "median": r4(r["중앙_ms"]), "p95": r4(r["P95_ms"])} for _, r in F.iterrows()]}

CASE_F, CASE_S = rj("CASE_failure_coupon.json"), rj("CASE_success_example.json")
CASE_FU = rj("CASE_failure_userday.json") if os.path.exists(os.path.join(R, "CASE_failure_userday.json")) else None
if CASE_FU is not None and CASE_FU.get("found") is False: CASE_FU = None  # 사례 없음(case_userday.py) → 웹에 싣지 않음
V34 = rd("V3_V4_compare.csv")
v3v4 = [{"model": r.model, "metric": r.metric, "HR5_v3": r4(r.HR5_v3), "HR5_v4": r4(r.HR5_v4), "dHR5": r4(r.dHR5)} for _, r in V34.iterrows()]

# ---------- v4.3 사후 분석 (ml/src/insights.py 산출물) ----------
IB = rd("I_paired_bootstrap.csv"); IS = rd("I_segments.csv"); IT = rd("I_tradeoff.csv")
insights = {"paired": [{k: (r4(v) if isinstance(v, float) else v) for k, v in r.items()} for r in IB.to_dict("records")],
            "segments": [{k: (r4(v) if isinstance(v, float) else v) for k, v in r.items()} for r in IS.to_dict("records")],
            "tradeoff": [{k: (None if (isinstance(v, float) and pd.isna(v)) else (r4(v) if isinstance(v, float) else v)) for k, v in r.items()} for r in IT.to_dict("records")],
            "cases": rj("I_cases.json"), "genre": rj("I_genre_decomp.json"),
            "cluster": [{k: (r4(v) if isinstance(v, float) else v) for k, v in r.items()} for r in rd("I_cluster_bootstrap.csv").to_dict("records")],
            "new_answer": [{k: (r4(v) if isinstance(v, float) else v) for k, v in r.items()} for r in rd("I_new_answer.csv").to_dict("records")]}
# ---------- v4.5 실험실 (ml/src/lab_extra.py 산출물 + 기존 격자) ----------
_recs = lambda f: [{k: (None if (isinstance(v, float) and pd.isna(v)) else (r4(v) if isinstance(v, float) else v)) for k, v in r.items()} for r in rd(f).to_dict("records")]
lab = {"segments2": _recs("I_segments2.csv"), "types_regime": _recs("I_types_regime.csv"), "sparsity": rj("I_sparsity.json"),
       "outlier": _recs("I_outlier_excluded.csv"), "web_grid_val": _recs("E_web_grid_val.csv"),
       "policy_grid_val": _recs("E_policy_grid_val.csv"), "neg_collision": {**rj("neg_collision_run_all_B.json"), **rj("neg_collision_run_jax.json")},
       "profile_full": _recs("profile_blend.csv"), "ops_rows_full": _recs("F_ops_metrics.csv"),
       "manifest_raw": rj("RUN_MANIFEST.json").get("raw_data", []), "manifest_env": rj("RUN_MANIFEST.json").get("env", {}),
       "verify": {"raw_recount": "원본 CSV에서 다시 센 규모: 사용자 22,873 · 쿠폰 19,413 · 방문 2,833,180 · 구매 168,996 · 서로 다른 구매 쌍 158,933(중복 10,063) · 속성 없는 조회 315,974 · 판매기간 중앙값 3일 · 평가 사용자-일 2,296/2,895 · 평균 후보 226.4/264.0개",
                  "pop_independent": "인기순 기준 모델(구매 수 기준)을 프로젝트 코드와 별도로 짜서 돌려도 테스트 HR@5가 14.6%로 똑같이 나옵니다",
                  "integrity": "ID 중복·미등록 0건, 판매 시작 전 구매 0건, 판매 종료 후 구매 4건(모두 2011년이라 평가와 무관), 거주 지역 비어 있음 31.72%, 판매 시작·종료가 12시인 비율 99.90%·99.95%"}}
OUT = {"version": "v4.6 (모델·가중치 v4.1 동결)", "data": DATA, "split": split_rows, "bench": bench, "coldC1": coldC1, "blend": blend,
       "coldC2": coldC2, "C2_boot": C2_BOOT, "ablation": abl, "policy_test": pol_test, "policy_selected": pol_sel,
       "web_test": web_test, "web_selected": web_sel, "diversity": div, "profile": prof, "ops": ops,
       "case_failure": CASE_F, "case_failure_user": CASE_FU, "case_success": CASE_S, "v3v4": v3v4, "insights": insights, "lab": lab}
js = "/* 자동 생성: ml/src/build_final_results.py (ml/results/*.csv → 웹). 직접 수정 금지 */\nwindow.CC_RESULTS=" + \
     json.dumps(OUT, ensure_ascii=False, separators=(",", ":"), default=str).replace("(타입)", "(유형)").replace("오프라인 정책", "오프라인 추천 방식").replace("웹 정책", "웹 추천 방식").replace("(행동 0건)", "(행동 이력 없음)").replace("(행동 1건↑)", "(행동 이력 있음)").replace("정책 W4 탐색 1칸", "탐색 1칸").replace("사용자-일", "사용자·날짜").replace('"label":"W1(', '"label":"고정 Top-5(').replace('"label":"W4(', '"label":"추천 4개+탐색 1개(') + ";\n"   # 화면 표기: 타입 → 유형
open(os.path.join(ROOT, "apps", "web", "data", "results.js"), "w", encoding="utf-8").write(js)

# ---------- docs/RESULTS.md ----------
P = lambda x: "-" if x is None else f"{x:.3f}"
L = ["# 최종 결과 (v4.1 모델·수치 동결, 이 파일은 `ml/src/build_final_results.py`가 자동 생성)", "",
     "v3 결과는 `ml/results_v3/`에 보존. 테스트 결과는 v3 단계에서 이미 확인했으므로 v4에서 테스트 기반 재튜닝은 하지 않았다.", "",
     "## 데이터", f"사용자 {DATA['users']:,} · 쿠폰 {DATA['coupons']:,} · 방문 {DATA['visits']:,} · 구매 {DATA['purchases']:,} · 밀도 {DATA['density_pct']}% · 판매기간 중앙값 {DATA['sale_period_median_days']}일", "",
     "| 구간 | 사용자 | 판매중 쿠폰 | 조회 | 구매 | 평가 사용자-일 | 일평균 후보 | 정답 비율 |", "|---|---|---|---|---|---|---|---|"]
for s in split_rows:
    L.append(f"| {s['split']} | {s['users']:,} | {s['coupons_on_sale']:,} | {s['views']:,} | {s['purchases']:,} | {s['user_days'] or '-'} | {s['cand_per_day'] or '-'} | {s['pos_rate'] or '-'} |")
for split, nm in [("test", "테스트 06.17~22"), ("val", "검증 06.10~16")]:
    L += ["", f"## 실험 B — 성능 비교 ({nm}, 구매가 있던 사용자·날짜 단위)", "", "| 모델 | 계열 | HR@5 (95% CI) | NDCG@5 | 안 본 쿠폰 적중률 | 당일 신규 HR | Top-5 장르 수 | n |", "|---|---|---|---|---|---|---|---|"]
    for b in sorted([b for b in bench if b["split"] == split], key=lambda b: -b["HR5"]):
        ci = f" ({P(b['lo'])}~{P(b['hi'])})" if b["lo"] is not None else " (단일 시드)"
        L.append(f"| {b['model']} | {b['family']} | {P(b['HR5'])}{ci} | {P(b['NDCG5'])} | {P(b['discHR5'])} | {P(b['HR5_new'])} | {b['Div5']:.2f} | {b['n']} |")
L += ["", "## 실험 C-1 — 신규 사용자 (메인 MLP, 3 시드세트, k끼리 대상자 다름)", "", "| k | HR@5 (95% CI) | n | 안 본 쿠폰 적중률 (95% CI) | n |", "|---|---|---|---|---|"]
for c in coldC1:
    L.append(f"| {c['k']} | {P(c['HR5'])} ({P(c['lo'])}~{P(c['hi'])}) | {c['n']} | {P(c['discHR5'])} ({P(c['disc_lo'])}~{P(c['disc_hi'])}) | {c['n_disc']} |")
L += ["", "k=0 결합(MLP+유형인기+DAE, C-val로 선택): " + ", ".join(f"k={b['k']} {P(b['HR_blend'])} (MLP {P(b['HR_mlp'])})" for b in blend), "",
      "## 실험 C-2 — 동일 사용자 89명(안 본 쿠폰 정답 대상 31명)", "", "| 모델 | k=0 | 1 | 3 | 5 | 10 |", "|---|---|---|---|---|---|"]
for m in ["Feature-MLP(메인)", "DAE(타입)", "Pop(타입)"]:
    L.append(f"| {m} | " + " | ".join(P(c["HR5"]) for c in coldC2 if c["model"] == m) + " |")
L += ["", f"MLP k0→k10 전체 HR +{C2_BOOT['HR_gain_k0_to_k10_pp']/100:.3f} [{C2_BOOT['ci'][0]/100:.3f}, {C2_BOOT['ci'][1]/100:.3f}], 안 본 쿠폰 적중률 +{C2_BOOT['disc_gain_pp']/100:.3f} [{C2_BOOT['disc_ci'][0]/100:.3f}, {C2_BOOT['disc_ci'][1]/100:.3f}] (유의하지 않음)", "",
      "## 실험 D — Context Ablation (Feature-MLP 재학습, 판단은 검증 기준)", "", "| 제외 묶음 | 검증 ΔHR | 테스트 ΔHR |", "|---|---|---|"]
for v in [a["variant"] for a in abl if a["split"] == "val" and a["metric"] == "전체"][1:]:
    dv = [a for a in abl if a["variant"] == v and a["metric"] == "전체"]
    L.append(f"| {v} | {dv[0]['dHR5']:+.3f} | {dv[1]['dHR5']:+.3f} |")
L += ["", "테스트에서 유형 제거 +0.083은 쿠폰 1개(6d0a997acf, 90% 할인, 유형 인기 극단값) 때문이며 모델은 바꾸지 않았다(case_failure).", "",
      "## 실험 E — 확률 정책 (검증으로 선정 → 테스트 1회)", "", "오프라인(순수 MLP 점수):", "", "| 지표 | 정책 | 파라미터 | HR@5 | Coverage | Top-5 장르 수 |", "|---|---|---|---|---|---|"]
for p in pol_test:
    L.append(f"| {p['metric']} | {p['policy']} | {p['params']} | {P(p['HR5'])} | {P(p['Coverage'])} | {p['Div5']:.2f} |")
L += ["", "웹(실제 웹 점수, 이미 본 쿠폰 제외):", "", "| 모드 | 정책 | 파라미터 | HR@5 | Coverage | n |", "|---|---|---|---|---|---|"]
for w in web_test:
    L.append(f"| {w['set']} | {w['policy']} | {w['params']} | {P(w['HR5'])} | {P(w['Coverage'])} | {w['n']} |")
L += ["", "행동 이력이 있는 사용자의 테스트 HR −0.026은 허용치(0.02)를 넘었으나 재튜닝하지 않고 한계로 기록한다. 오프라인 P4와 웹 W4는 점수 체계가 다르므로 수치를 섞지 않는다.", "",
      "## 운영 지표 (웹 엔진 v4.1, 동일 조건 200회)", "",
      f"추천 1회 중앙 {ops['latency_median_ms'][0]}~{ops['latency_median_ms'][1]}ms · P95 {ops['latency_p95_ms'][0]}~{ops['latency_p95_ms'][1]}ms · 모델 JSON {ops['json_KB']}KB · 로드 {ops['load_ms']}ms · RSS 증가 {ops['rss_increase_MB']}MB(최대 {ops['rss_peak_MB']}MB)",
      f"환경: {FE['os']}, {FE['논리코어']}코어, {FE['메모리_GB']}GB, Python {FE['python']}, numpy {FE['numpy']}. 방법: {FE['방법']}", ""]
L += ["## 사후 분석 (재학습 없음, ml/src/insights.py)", "", "대응 부트스트랩 2,000회(사용자-일 단위): MLP − 비교 모델", "", "| 구간 | 비교 모델 | 지표 | 차이 | 95% CI | MLP가 앞선 비율 |", "|---|---|---|---|---|---|"]
for r in IB.to_dict("records"):
    if r["other"] in ("LightGBM", "ItemCF(ID)", "Pop(타입)", "NeuMF(유형)"):
        L.append(f"| {r['split']} | {r['other']} | {r['metric']} | {r['diff']:+.3f} | {r['lo']:+.3f} ~ {r['hi']:+.3f} | {r['mlp_ahead_share']*100:.1f}% |")
L += ["", "사용자 단위 클러스터 부트스트랩 2,000회(같은 사용자의 여러 날을 한 묶음으로 추출): MLP − 비교 모델", "", "| 구간 | 비교 모델 | 지표 | 차이 | 95% CI | MLP가 앞선 비율 | 사용자-일/사용자 |", "|---|---|---|---|---|---|---|"]
for r in rd("I_cluster_bootstrap.csv").to_dict("records"):
    L.append(f"| {r['split']} | {r['other']} | {r['metric']} | {r['diff']:+.3f} | {r['lo']:+.3f} ~ {r['hi']:+.3f} | {r['mlp_ahead_share']*100:.1f}% | {r['n_user_days']}/{r['n_users']} |")
L += ["", "앞선 비율은 재표본 가운데 MLP 차이가 양수였던 비율이며, 앞으로 MLP가 더 나을 확률이 아니다.", "",
      "신규 정답 적중률: 정답에 당일 신규 쿠폰이 있는 사용자-일에서 신규 정답 쿠폰 자체가 Top-5에 든 비율(괄호는 같은 사용자-일의 일반 HR)", "", "| 구간 | 모델 | n | 신규 정답 적중률 | 같은 집단 HR |", "|---|---|---|---|---|"]
for r in rd("I_new_answer.csv").to_dict("records"):
    L.append(f"| {r['split']} | {r['model']} | {r['n']} | {r['HR5_new_answer']*100:.1f}% | {r['HR5_segment']*100:.1f}% |")
L += ["", "v4.5 실험실 분석(재학습 없음, ml/src/lab_extra.py)", "", "학습 마감 시점별 유형 가격 경계와 유형 수:", "", "| 실험 | 마감 | 25% | 50% | 75% | 유형 수 |", "|---|---|---|---|---|---|"]
for r in rd("I_types_regime.csv").to_dict("records"):
    L.append(f"| {r['regime']} | {r['cutoff'][:16]} | {r['p25']:.0f} | {r['p50']:.0f} | {r['p75']:.0f} | {r['n_types']} |")
L += ["", "극단값 쿠폰(90% 할인) 정답 사용자-일 제외 시 테스트 HR@5(사후 설명용, 모델 변경 없음):", "", "| 모델 | 전체 | 제외 후 |", "|---|---|---|"]
for r in rd("I_outlier_excluded.csv").to_dict("records"):
    extra = f" (95% CI {r['lo']*100:+.1f}~{r['hi']*100:+.1f}%p)" if not pd.isna(r.get('lo')) else ""
    L.append(f"| {r['model']} | {r['HR5_all']*100:.1f}% | {r['HR5_excl']*100:.1f}%{extra} |")
L += ["", "세그먼트2(테스트 HR@5): 정답 장르·날짜·거주 지역 결측·후보 수. 전체 표는 I_segments2.csv, 사용자-일 결과는 I_userday_results.csv.gz"]
L += ["", "세그먼트별 테스트 HR@5", "", "| 구분 | 그룹 | n | MLP | LightGBM | ItemCF | 유형 인기 | NeuMF |", "|---|---|---|---|---|---|---|---|"]
for (sg, g), d in IS[IS.split == "test"].groupby(["segment", "group"]):
    v = {r.model: r.HR5 for r in d.itertuples()}
    L.append(f"| {sg} | {g} | {int(d.n.iloc[0])} | {v['Feature-MLP(메인)']:.3f} | {v['LightGBM']:.3f} | {v['ItemCF(ID)']:.3f} | {v['Pop(타입)']:.3f} | {v['NeuMF(유형)']:.3f} |")
L.append("")
open(os.path.join(ROOT, "docs", "RESULTS.md"), "w", encoding="utf-8").write("\n".join(L).replace("(타입)", "(유형)"))
print("results.js", len(js) // 1024, "KB / RESULTS.md", len(L), "lines")
