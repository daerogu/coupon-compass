# Coupon Compass

신경망 기반 동적 쿠폰 추천과 소비 성향 리포트 서비스
KAIST 디지털금융MBA 「인공지능과 추천시스템」 기말 프로젝트 · v6.6.1 (모델 v4.1)

- 웹: https://coupon-compass-kaist.vercel.app (서비스 소개 → 연구 인사이트 → 서비스 체험 순서로 보면 전체 흐름을 따라가기 쉽다)
- API: https://coupon-compass-api.onrender.com (`/health`)
- 기말보고서: 별도 제출본(Word). 아래 「보고서와 코드 대응」으로 보고서의 각 절이 어느 코드와 결과 파일에서 나왔는지 찾을 수 있다.

## 먼저 볼 코드 (모델 구현·평가)

보고서 4장(코드 1·2)과 5장의 결과는 `ml/`에서 나왔다. 웹·API·DB·시뮬레이터는 학습된 가중치로 추천을 계산하고 기록을 쌓는 서비스 코드다.

| 순서 | 파일 | 내용 |
|---|---|---|
| 1 | `ml/src/core.py` · `ml/src/expB.py` | 매일 12시 후보·24시간 구매 정답, 34개 피처, 시간순 분할, HR@5·NDCG@5 평가 |
| 2 | `ml/src/final_main.py` · `ml/src/tune_mlp.py` · `ml/src/negs.py` | Feature-MLP(메인): 음성 표본 1:10, log1p·표준화, (64,32), 5시드 앙상블 |
| 3 | `ml/src/models_jax.py` · `ml/src/models.py` · `ml/src/hybrid.py` | NCF(GMF·MLP·NeuMF)·GRU(JAX), DAE, BPR-MF, 인기·규칙·콘텐츠·Item-CF·User-CF·LightGBM·Hybrid. 실행은 `run_all_B.py` · `run_jax.py` · `run_usercf.py`, 신규 사용자 실험은 `run_C_mlp.py` |
| 4 | `ml/run_v4.sh` | 전체 실행 순서(데이터 준비 → 기준 모델 → 신경망 → 신규 사용자 → 추천 방식 → 운영 지표) |
| 5 | `ml/results/` | 보고서 표·그림의 원 결과 파일(`B_val.csv`·`B_test.csv`·`B_final_ci.csv`·`C2_*`·`E_*`·`F_ops_*` 등) |

- 원본 데이터(Kaggle 「Coupon Purchase Prediction」 CSV)는 용량·이용 조건 때문에 포함하지 않았다. 받는 방법과 실행 명령은 `docs/REPRODUCE.md`에 있다.
- 원본 없이 확인할 수 있는 것: `pytest`(28개), `node tests/parity.test.mjs`(Python·브라우저 계산 일치 20/20), `node tests/flow.test.mjs`(체험 흐름).
- 서비스 코드: `apps/web`(브라우저 추천·리포트), `apps/api`(FastAPI, 같은 계산·기록 적재), `supabase/`(DB 스키마), `sim/`(가상 사용자).

## 보고서와 코드 대응

모델 코드는 `ml/src/`, 결과 파일은 `ml/results/`에 있다. `ml/run_v4.sh`가 아래 순서대로 전부 실행한다(원본 데이터 필요).

| 보고서 | 내용 | 코드 | 결과 파일 |
|---|---|---|---|
| 3.1~3.4 | 데이터 준비, 시점별 후보·정답, 전처리, 학습·검증·테스트 분할 | `prepare_data.py` · `core.py` · `cctypes.py` · `expB.py` · `dist_compare.py` | `A_split_distribution.csv` |
| 4.2~4.3, 부록 A.1~A.7 | 모델 구현(Feature-MLP, NCF, DAE, GRU, BPR-MF, LightGBM, 기준 모델), 음성 표본 | `models.py` · `models_jax.py` · `negs.py` · `final_main.py` · `run_all_B.py` · `run_jax.py` · `run_usercf.py` | – |
| 4.5, 부록 A.9 | 전체 실행 순서 | `ml/run_v4.sh` | `RUN_MANIFEST.json` |
| 5.2 | 정량 비교(검증으로 선택, 테스트로 평가, 95% 구간) | `run_all_B.py` · `final_main.py` · `run_jax.py` · `run_usercf.py` | `B_val.csv` · `B_test.csv` · `B_final_ci.csv` · `B_jax.csv` · `B_usercf.csv` |
| 5.3.1 | 기법별 차이와 원인(피처 제거, 희소성) | `run_ablation_mlp.py` · `insights.py` · `lab_extra.py` | `D_mlp_ablation.csv` · `I_sparsity.json` · `I_paired_bootstrap.csv` |
| 5.3.2 | 신규 사용자 초기 추천, 첫 화면 결합, 관심 프로필 비중 | `run_C.py` · `run_C_mlp.py` · `expC2.py` · `c_seeds.py` · `profile_blend.py` | `C_*.csv` · `C2_*.csv` · `profile_blend.csv` |
| 5.3.3 | 정확도와 다양성(추천 4개+탐색 1개 선정) | `run_policy.py` · `run_web_policy.py` · `web_params.py` | `E_policy_*.csv` · `E_web_*` · `I_tradeoff.csv` |
| 5.3.4 | 성공·실패 사례(과거 로그) | `case_study.py` · `case_userday.py` | `CASE_*.json` · `I_cases.json` |
| 5.4 | 실사용자 테스트, 가상 사용자 비교, 온라인 추천 성능, 첫 추천 실패·개선 사례 | `sim/run.mjs` · `sim/personas.mjs` · `sim/replay_human.mjs` · `supabase/queries/human_check.sql` | `sim/out/` · `apps/web/data/users.js` |
| 5.6 | 운영 지표(계산 시간, 모델 크기, 메모리, 계산 일치) | `ops_metrics.py` · `tests/` | `F_ops_metrics.csv` · `F_ops_env.json` |
| 5.7, 부록 A.8 | 웹 추론(브라우저 순전파), 가중치 내보내기 | `export_web_model.py` · `build_web_model_js.py` · `apps/web/assets/js/engine.js` · `apps/api/scorer.py` | `apps/api/model_web.json` · `apps/web/data/model.js` |
| (웹) | 소비 성향 리포트의 유형 판정 규칙 | `apps/web/assets/js/report.js` · `persona.js` | – |

결과표 전체는 `docs/RESULTS.md`(자동 생성), 재현 절차는 `docs/REPRODUCE.md`에 있다.

## 구성

```
[학습·평가]  ml/  ──(가중치 내보내기)──▶  apps/web/data/model.js · apps/api/model_web.json
                                              │
[웹]  apps/web (Vercel) ── 추천·리포트를 브라우저에서 계산
        │  익명 기록 POST /human/batch
        ▼
[API]  apps/api (Render, FastAPI) ── 같은 엔진으로 추천 계산 · 기록 검증 후 적재
        ▼
[DB]  supabase/ (PostgreSQL) ── 세션·설문·노출·행동·결과·평가, 분석 뷰

[시뮬레이터]  sim/ ── 웹과 같은 엔진으로 가상 사용자 체험을 돌려 API로 적재
```

- 웹은 학습된 가중치로 브라우저 안에서 추천을 계산하므로 API 없이도 동작한다. API는 기록 적재와 시뮬레이션에 쓴다.
- 브라우저 엔진(`engine.js`)과 API 엔진(`scorer.py`)은 같은 입력에 같은 결과를 낸다(`tests/parity.test.mjs`).

## 폴더 구조

| 위치 | 역할 |
|---|---|
| `apps/web/` | 정적 웹. 서비스 소개(`index.html`), 서비스 체험(`experience.html`), 세상의 모든 쿠폰(`coupons.html`), 연구 인사이트, 실험실, 프로젝트 상세 |
| `apps/web/assets/js/` | `engine.js` 추론 엔진 · `recommender.js` 추천 요청·노출 기록 · `shop.js` 체험 화면 · `report.js`·`persona.js` 소비 성향 리포트 · `events.js` 상태·익명 기록 전송 · `benefits.js`·`coupons.js` 실제 혜택 카드 |
| `apps/web/data/` | `model.js` 학습된 가중치·카탈로그 · `results.js` 실험 결과 · `benefits.js` 실제 혜택 예시 · `segments.js` 고객군별 선호 |
| `apps/web/assets/img/brands/` | 브랜드 로고(파일 이름 규칙은 폴더 안 README) |
| `apps/api/` | FastAPI. `main.py` 엔드포인트·검증 · `scorer.py` 추론 엔진 · `model_web.json` 가중치 |
| `supabase/` | `schema_v2_1.sql` 스키마 · `seed_v2_1.sql` 모델 버전·카탈로그 · `migration_v6_0.sql` 실사용자 기록·분석 뷰 · `post_load_checks.sql` 적재 후 점검 |
| `ml/src/` | 모델 개발. 데이터 준비·분할, 기준 모델, 신경망(NCF·DAE·GRU·Feature-MLP) 학습, 평가, 추천 방식 선택, 가중치 내보내기 |
| `ml/notebooks/` | 단계별 결과 확인 노트북 00~07 |
| `ml/verify/` | 원본 데이터만으로 핵심 수치를 다시 계산하는 점검 코드 |
| `ml/results/` | 실험 결과 파일 |
| `sim/` | 가상 사용자 시뮬레이터(`run.mjs`), 설계 페르소나(`personas.mjs`), 실사용자 기록 재현 평가(`replay_human.mjs`), 개인화 실험(`exp1.mjs`), 결과 분석(`analyze.mjs`) |
| `tests/` | 단위·API 테스트, Python↔JS 일치, 서비스 흐름(jsdom), DB 스모크(`tests/sql`), 통합(`tests/integration`) |
| `docs/` | 배포 가이드(`DEPLOY.md`), DB 설계(`DB_DESIGN.md`·`DB_V2_1.md`), 재현 가이드(`REPRODUCE.md`), 설계 문서(`DESIGN.html`) |

## 기술 스택

- 모델: Python, scikit-learn(Feature-MLP·DAE), JAX(NCF·GRU), LightGBM(비교용), pandas
- 웹: HTML·CSS·JavaScript(프레임워크 없음), Vercel
- API: FastAPI, Render
- DB: Supabase(PostgreSQL, RLS)
- 테스트: pytest, Node(jsdom), GitHub Actions

## 로컬 실행

```bash
# 웹 (API 없이 동작)
cd apps/web && python -m http.server 8000      # http://localhost:8000

# API
pip install -r apps/api/requirements.txt
cd apps/api && uvicorn main:app --reload        # http://localhost:8000/health

# 테스트
pip install pytest && pytest -q tests/
python tests/make_cases.py && node tests/parity.test.mjs
npm install && node tests/flow.test.mjs

# 시뮬레이터 (전송 없이)
node sim/run.mjs --n 20 --dry-run

# 모델 학습·평가 전체 실행 (원본 데이터 필요, docs/REPRODUCE.md)
pip install -r ml/requirements.txt
CC_DATA=<Ponpare CSV 폴더> bash ml/run_v4.sh
```

원본 데이터(Kaggle Coupon Purchase Prediction)는 저장소에 포함하지 않는다.

## 배포

[docs/DEPLOY.md](docs/DEPLOY.md) 순서대로 Supabase(SQL 실행) → Render(API, `render.yaml`) → Vercel(Root Directory `apps/web`) → `apps/web/config.js`의 `apiUrl` 설정.

환경변수는 `.env.example` 참고. 비밀 키는 Render 환경변수에만 넣는다.

## 기록·DB

- 웹은 설문·추천 노출·행동·모의구매 결과·체험 평가를 익명으로 모아 `POST /human/batch`로 보낸다. 이름·연락처는 받지 않고, IP는 저장하지 않는다.
- API는 세션 형식과 배치 소속을 검증하고 `actor_type`(human·synthetic)을 서버에서 정한다. 같은 기록을 다시 보내도 중복 저장되지 않는다.
- 분석 뷰: `human_kpi`, `human_session_summary`, `persona_mix`, `feedback_by_persona`, `benefit_click_stats`, `human_reco_response`
- 실사용자 요약 한 번에 보기: `supabase/queries/human_check.sql`

연구 결과(모델 비교·평가·한계)는 웹의 프로젝트 상세와 실험실에서 볼 수 있다. 버전별 변경은 [CHANGELOG.md](CHANGELOG.md).
