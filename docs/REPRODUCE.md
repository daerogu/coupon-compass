# 직접 재현하기 (Windows WSL 기준)

모델·가중치·웹 정책은 v4.1에서 동결했다. 재현은 **동결본을 건드리지 않는 별도 폴더**에서 돌리고, 결과를 동결본과 비교하는 방식으로 한다. 전체 파이프라인은 웹 가중치(`apps/api/model_web.json`, `apps/web/data/model.js`)를 다시 써서 덮어쓰기 때문이다.

## 0. 준비물과 시간
| 항목 | 기준 |
|---|---|
| OS | Windows 10/11 + WSL2 Ubuntu 22.04 이상 (macOS·Linux는 같은 명령) |
| CPU·메모리 | 2코어 이상, RAM 8GB 이상 권장(개발 환경: 2코어·7.8GB에서 전체 실행) |
| 디스크 | 약 3GB 여유 (원본 CSV 465MB, 캐시 230MB, 결과·중간 파일 1.1GB) |
| 시간 | 전체 약 1시간 30분(2코어 기준). 가장 오래 걸리는 단계는 고전 모델·LightGBM, MLP 5시드, NCF·GRU |
| Python | 3.13 (`ml/requirements.txt`의 고정 버전 기준) |
| Node | 20 이상 (웹 테스트용) |

## 1. 동결본 백업
```bash
# Windows 탐색기 기준 압축 파일을 풀어 둔 폴더를 그대로 보관하고, 재현은 복사본에서 한다
cp -r coupon-compass coupon-compass-frozen     # 동결본(비교 기준)
cp -r coupon-compass coupon-compass-repro      # 재현용
```

## 2. WSL 환경 만들기
```powershell
wsl --install -d Ubuntu        # PowerShell(관리자), 재부팅 후 Ubuntu 사용자 생성
```
```bash
sudo apt update && sudo apt install -y build-essential curl git
curl -LsSf https://astral.sh/uv/install.sh | sh && source ~/.bashrc     # Python 3.13 설치 도구
uv python install 3.13
cd /mnt/c/Users/<이름>/<폴더>/coupon-compass-repro                       # Windows 폴더는 /mnt/c 아래
uv venv -p 3.13 .venv && source .venv/bin/activate
uv pip install -r ml/requirements.txt -r apps/api/requirements.txt
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt install -y nodejs
```
`/mnt/c` 아래는 파일 접근이 느리다. 시간이 문제면 `~/coupon-compass-repro`처럼 WSL 홈으로 복사해서 돌린다.

## 3. 데이터
Kaggle 「Coupon Purchase Prediction」에서 CSV를 받아 한 폴더에 둔다(`coupon_list_train.csv`, `coupon_visit_train.csv`, `coupon_detail_train.csv`, `coupon_area_train.csv`, `user_list.csv` 필수).

## 4. 전체 실행
```bash
CC_DATA=/mnt/c/.../ponpare bash ml/run_v4.sh 2>&1 | tee run.log
```
| 단계 | 스크립트 | 만드는 것 (ml/results/) |
|---|---|---|
| 데이터 준비 | prepare_data.py | `ml/cache/*.pkl` (원본 CSV를 빠르게 읽는 캐시) |
| A 분포 | dist_compare.py | A_split_distribution.csv |
| B 고전·LightGBM | run_all_B.py | B_val.csv·B_test.csv, B_*_scores.pkl |
| B 메인 MLP | final_main.py | B_final_ci.csv, mlp_main_scores.pkl |
| B User-CF | run_usercf.py | B_usercf.csv, B_final_ci.csv에 행 추가 |
| B NCF·GRU | run_jax.py | B_jax.csv |
| C 신규 사용자 | run_C·run_C_mlp·discovery·c_seeds·profile_blend·expC2 | C_*.csv, C2_common_*.csv |
| D Ablation | run_ablation_mlp.py | D_mlp_ablation.csv |
| E 정책 | run_policy.py, run_web_policy.py | E_*.csv, E_web_selected.json |
| 사례 | case_study.py · case_userday.py | CASE_*.json |
| 웹 가중치 | export_web_model.py, build_web_model_js.py | apps/api/model_web.json, apps/web/data/model.js |
| F 운영 지표 | ops_metrics.py | F_ops_metrics.csv, F_ops_env.json |
| 사후 분석 | insights.py, lab_extra.py, usercf_zero.py | I_*.csv, I_userday_results.csv.gz |
| 기록·결과 | update_manifest.py → build_final_results.py | RUN_MANIFEST.json → apps/web/data/results.js, docs/RESULTS.md |

웹 정책 검증(run_web_policy.py)은 결합 설정을 `ml/src/web_params.py`에서 읽는다(행동 0건 결합은 C-val 결과 파일에서). 그래서 웹 가중치를 내보내기 전에도 실행된다.

## 5. 중간에 멈췄을 때
- 스크립트는 `ml/results`에서 실행된다. 멈춘 단계부터 그 줄만 다시 돌리면 된다. 예:
  ```bash
  cd ml/results && CC_DATA=... python ../src/run_jax.py
  ```
- 이미 있는 중간 pickle(`*_scores.pkl`, `cache_*.pkl`)은 다시 쓰므로, 처음부터 완전히 다시 하려면 `ml/cache`와 `ml/results/*.pkl`을 지우고 시작한다.
- 메모리 부족(Killed)이 나면 WSL 메모리 한도를 늘린다: `C:\Users\<이름>\.wslconfig`에 `[wsl2]` 다음 줄 `memory=8GB` → `wsl --shutdown`.

## 6. 동결본과 비교
```bash
python tools/compare_results.py ../coupon-compass-frozen/ml/results ml/results
python tests/make_cases.py && node tests/parity.test.mjs && pytest -q tests/
npm ci && node tests/flow.test.mjs
```
`compare_results.py`는 메인 성능표·신경망·신규 사용자·Ablation·웹 정책 표의 최대 차이를 보여 준다. 시드를 고정했으므로 scikit-learn·LightGBM은 대부분 같게 나오고, JAX(NCF·GRU)는 CPU에 따라 소수점 아래가 조금 다를 수 있다. HR 차이 0.5%p 이내면 같은 결과로 본다.

**메인 MLP의 계산 환경 민감도(v6.6 확인)**: 코드·데이터·라이브러리 버전이 같아도 수치 연산 라이브러리(OpenBLAS)가 CPU에 맞춰 고르는 계산 방식에 따라 MLP 학습 결과가 조금 달라진다. 같은 캐시로 계산 방식만 바꿔 다시 학습하면 메인 Feature-MLP는 검증 HR@5 0.413~0.419, 테스트 HR@5 0.413~0.418(보고 값 0.416·0.415)로 0.5%p 안에 들지만, 테스트 「당일 신규 쿠폰」 HR@5는 0.398~0.411(보고 값 0.432)로 더 크게 움직인다. 정답 분모(1,376건)는 같고, 신규 쿠폰과 기존 쿠폰 사이 순위가 바뀌는 사용자-일 수십 건에서 차이가 난다. 보고 수치는 `ml/results/I_userday_results.csv.gz`의 사용자-일 결과로 그대로 다시 집계된다(신규 595/1,376). 단일 시드 1차 MLP·LightGBM·기준 모델은 이 확인에서 소수점 넷째 자리까지 같았다.

## 7. 재학습 없이 숫자만 확인
`ml/results/I_userday_results.csv.gz`(사용자-일 × 12개 모델, 62,292행)로 HR@5·NDCG@5·부트스트랩·세그먼트를 다시 계산할 수 있다.
