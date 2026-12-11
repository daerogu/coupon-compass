# 배포 가이드 (v6.1 · 12/11)

> **v6.0에서 바뀐 것(이미 v5.1을 배포했다면 이것만 하면 된다)**
> 1. Supabase SQL Editor에서 `supabase/migration_v6_0.sql`을 한 번 실행한다(여러 번 실행해도 같음).
> 2. Render 환경변수에 `HUMAN_LOGS` = `true`를 추가하고 재배포한다. `/health`에서 `"human_logs": true`, `"api": "6.1"`을 확인한다.
> 3. `apps/web/config.js`의 `apiUrl`에 Render 주소를 넣는다(끝에 `/` 없이). `collectHumanLogs`는 이미 `true`다.
> 4. 새 Vercel 프로젝트를 만들어 새 주소로 올린다(4절). Render `ALLOWED_ORIGINS`에 새 주소를 추가한다(쉼표로 여러 개 가능).
> 5. 6절 「실사용자 기록 확인」으로 한 번 체험해 보고 `select * from human_kpi;`에 숫자가 오르는지 본다.
> 6. (선택) 브랜드 로고는 `apps/web/assets/img/brands/`에 README의 파일 이름으로 넣고 커밋하면 된다. 코드는 고치지 않는다.

구성: **GitHub(저장소) → Vercel(웹) · Render(API) · Supabase(DB)**

- 웹은 추천·리포트를 브라우저 안에서 계산하므로 API·DB 없이도 동작한다.
- v6.0부터 실제 방문자의 체험(설문·추천 노출·행동·모의구매 결과·체험 평가·실제 혜택 클릭)을 익명으로 `POST /human/batch`에 보낸다. 이름·연락처·IP는 받지 않고, 사이트 하단에 익명 기록 안내를 둔다.
- 가상 사용자 시뮬레이터(`sim/`)는 그대로 `SIM_API_KEY`가 맞는 요청만 적재한다. 두 기록은 `sessions.actor_type`(human·synthetic)으로 나뉜다.
- 주소에는 버전을 넣지 않는다. 예: `coupon-compass.vercel.app`, `coupon-compass-api.onrender.com`

준비물: GitHub 계정, Vercel·Render·Supabase 계정(모두 GitHub 로그인 가능), 로컬 Node 20 이상.

---

## 0. 배포 전 확인 (5분)

1. 로컬 테스트가 모두 통과하는지 확인한다.
   ```bash
   pip install -r apps/api/requirements.txt pytest && pytest -q tests/
   python tests/make_cases.py && node tests/parity.test.mjs
   npm install && node tests/flow.test.mjs
   node sim/run.mjs --n 20 --dry-run
   ```
2. **데이터 이용 확인**: 공개 웹에 올라가는 것은 2012-06-18 쿠폰 225개의 속성·집계(`apps/web/data/model.js`)와 학습된 가중치뿐이다. 원본 CSV는 올리지 않는다(.gitignore). Kaggle 대회 규칙의 데이터 이용 조건(비상업·연구 목적)을 한 번 더 읽고, 웹 푸터에 출처를 표기한 상태로 둔다.

## 1. GitHub

1. 새 저장소를 만든다(예: `coupon-compass`, Public 권장: 교수님이 코드를 볼 수 있게).
2. zip을 푼 폴더에서:
   ```bash
   git init && git add . && git commit -m "v6.0"
   git branch -M main && git remote add origin https://github.com/<아이디>/coupon-compass.git && git push -u origin main
   ```
3. Actions 탭에서 `ci`가 초록색인지 확인한다. 이 단계에서 DB 스키마와 시뮬레이터→API→DB 통합까지 검사한다.

## 2. Supabase (DB)

1. New project를 만든다. Region은 Northeast Asia(Seoul)를 고르고, DB 비밀번호는 따로 보관한다.
2. **SQL Editor**에서 아래 파일 내용을 차례로 붙여 넣고 Run.
   1. `supabase/schema_v2_1.sql`: 테이블·제약·뷰·권한
   2. `supabase/seed_v2_1.sql`: 모델 버전 1행 + 쿠폰 225행
   3. `supabase/migration_v6_0.sql`: 실사용자 익명 기록(행동 종류 추가, 분석 뷰 갱신, 실사용자 분석 뷰 6개)
3. 확인: `select count(*) from catalog_items;` 결과가 225여야 한다.
4. Project Settings → API에서 **Project URL**과 **service_role** 키를 복사한다. service_role 키는 Render에만 넣고 다른 곳(웹 코드·GitHub)에는 넣지 않는다.

## 3. Render (API)

1. New → **Blueprint** → GitHub 저장소를 선택한다(`render.yaml`을 자동으로 읽음).
2. 환경변수를 입력한다.
   | 키 | 값 |
   |---|---|
   | `SUPABASE_URL` | 2-4의 Project URL (`https://xxxx.supabase.co`. 끝에 `/rest/v1`이 붙어도 API가 잘라 냄) |
   | `SUPABASE_SERVICE_ROLE_KEY` | 2-4의 Secret key(`sb_secret_…`) 또는 예전 service_role 키. 새 키는 `apikey` 헤더로만 보낸다 |
   | `SIM_API_KEY` | 직접 만든 긴 임의 문자열(예: `openssl rand -hex 24`). 시뮬레이터 실행에도 쓰므로 메모해 둔다 |
   | `HUMAN_LOGS` | `true` (실사용자 익명 기록을 받음. 끄려면 비우거나 `false`) |
   | `HUMAN_RATE_PER_MIN` | (선택) 같은 IP에서 1분에 받는 기록 요청 수. 기본 `60` |
   | `ALLOWED_ORIGINS` | 4단계에서 정해지는 Vercel 주소(예: `https://coupon-compass.vercel.app`). 처음엔 비워 두고 나중에 넣어도 된다 |
   | `MODEL_VERSION` | `v4.1-web`(자동 입력됨) |
3. 배포가 끝나면 `https://<서비스명>.onrender.com/health`를 연다. 다음 세 값을 확인한다.
   - `"logging": true`
   - `"simulator_writes": true`
   - `"human_logs": true`
4. 무료 플랜은 15분 동안 요청이 없으면 잠들고, 첫 요청에 30~60초가 걸린다. 시뮬레이터가 시작할 때 `/health`로 깨우고 기다리므로 그대로 두면 된다.

## 4. Vercel (웹)

1. Add New → Project → GitHub 저장소를 선택한다.
2. 다음과 같이 설정하고 Deploy.
   - Root Directory: `apps/web`
   - Framework Preset: `Other`
   - Build Command: 비움
   - Output Directory: 비움
3. v6.0은 새 프로젝트로 올린다(기존 v5.1 주소는 그대로 둠). Project Settings → Domains에서 새 이름을 정한다. 예: `coupon-compass-kaist.vercel.app`, `every-coupon.vercel.app`. 보고서·발표에 적을 주소는 이 새 주소다.
4. Render의 `ALLOWED_ORIGINS`에 이 주소를 넣고 Render를 재배포(Manual Deploy)한다.
5. `apps/web/config.js`의 `apiUrl`에 Render 주소를 넣고 커밋한다(예: `https://coupon-compass-api.onrender.com`). 비워 두면 체험은 되지만 기록은 보내지 않는다.
6. 확인: 서비스 소개 → 서비스 체험 → 설문 → 추천 → 장바구니 → 리포트(아래 「나의 취향을 일상에서도」) → 30초 뒤 평가 팝업 → 세상의 모든 쿠폰까지 한 번 눌러 본다. 휴대폰에서도 한 번 본다.

## 5. 시뮬레이션 적재 (12/10~11)

로컬에서 실행한다. 키는 3-2에서 만든 `SIM_API_KEY`이다.
```bash
export SIM_API_KEY=<3-2의 값>
API=https://<서비스명>.onrender.com

node sim/run.mjs --kind smoke --n 1  --api $API      # ① 1명: 전 과정 적재 확인
node sim/run.mjs --kind smoke --n 10 --api $API      # ② 10명: 스모크
```
③ Supabase SQL Editor에서 `supabase/post_load_checks.sql`을 실행한다. 위쪽 표의 `problem`이 모두 0이어야 한다. 아래쪽 표에서는 실행별 세션·결과·노출·행동 수를 본다.

④ 지표와 효용 함수는 `docs/DB_V2_1.md` 「시뮬레이션 분석 계획」과 `sim/agents.mjs`의 U1로 확정한다. 본 실험 전에 바꾸지 않는다.
```bash
node sim/run.mjs --kind main --n 300 --seed 20261210 --api $API     # ⑤ 본 실험(로컬 계산 1~2분 + 전송 수 분)
node sim/analyze.mjs sim/out/main-300-<날짜>-s20261210.jsonl         # ⑥ 실험 2·3 분석 → sim/out/analysis_*.json
node sim/exp1.mjs --n 300 --seed 20261210                            # ⑦ 실험 1(개인화, DB 불필요) → sim/out/exp1_*.json
```
⑥ 결과는 DB 뷰로도 같은 숫자인지 확인한다: `select * from card_response_list;`, `select * from sim_agent_results limit 5;`

- 중간에 끊겨도 같은 명령을 다시 실행하면 된다. 같은 실행 ID·이벤트 ID는 한 번만 저장된다.
- 스모크 실행은 `kind=smoke`라 분석 뷰(`synthetic_sessions`)에 섞이지 않는다.
- 결과 사본(`sim/out/*.jsonl`)은 커밋하지 않고, `analysis_*.json`·`exp1_*.json`만 커밋한다.

## 5-1. 실사용자 기록 확인 (배포 직후 · 파일럿 기간)

1. 새 주소에서 체험을 한 번 끝까지 하고 평가를 보낸다. 리포트 아래 실제 혜택과 세상의 모든 쿠폰 카드, 「정식 오픈이 기대돼요」도 한 번씩 누른다.
2. Supabase SQL Editor:
   ```sql
   select * from human_kpi;                                  -- 세션·완료·평가 평균·실제 혜택 클릭·오픈 기대 (보고서 5.4 표로 옮길 한 줄)
   select * from human_session_summary order by started_at desc limit 20;
   select * from persona_mix order by actor_type, n desc;    -- 실사용자 vs 가상 사용자 유형 분포
   select * from benefit_click_stats order by n_clicks desc; -- 어떤 실제 혜택이 눌렸나(matched_persona = 내 유형에 맞는 혜택이었나)
   select * from human_reco_response;                        -- 고정 칸 vs 탐색 칸 반응
   ```
3. 본인 테스트 기록을 분석에서 빼려면: `update sessions set actor_type='test' where session_id in ('web-...');` (분석 뷰는 test를 제외한다)
4. 기록이 안 쌓이면: 브라우저 개발자 도구 Network에서 `human/batch` 요청이 202인지 본다. 403이면 Render `HUMAN_LOGS`, 429면 요청 제한(`HUMAN_RATE_PER_MIN`), CORS 오류면 `ALLOWED_ORIGINS`, 422면 응답 본문의 테이블·필드.

## 6. 문제가 생기면

| 증상 | 확인할 것 |
|---|---|
| 시뮬레이터 `401` | `SIM_API_KEY`가 Render 값과 같은지 |
| `/health`의 `logging: false` | Render의 `SUPABASE_URL`·`SUPABASE_SERVICE_ROLE_KEY` |
| `422 ... violates check constraint` | 오류 문구의 테이블·제약 이름. 스키마를 바꾸지 말고 알려 주면 시뮬레이터·API를 고친다 |
| 웹 화면이 깨짐 | Vercel Root Directory가 `apps/web`인지 |
| 첫 요청이 느림 | Render 무료 플랜이 깨어나는 중(최대 1분) |

## 보안 체크

- [ ] service_role 키는 Render 환경변수에만 있다(웹 코드·GitHub에 없음)
- [ ] `SIM_API_KEY`는 Render와 내 컴퓨터에만 있다
- [ ] Supabase Table Editor의 각 테이블에 RLS enabled 표시가 있다(정책 없음)
- [ ] `/health`가 `human_logs: true`, `api: 6.1`이다(실사용자 기록을 받는 경우)
- [ ] 사이트 하단에 익명 기록 안내 문구가 보인다
- [ ] 본인·팀 테스트 세션은 `actor_type='test'`로 바꿔 분석에서 뺐다
