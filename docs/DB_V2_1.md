# DB 설계 v2.1 확정 내용

> 구현: `supabase/schema_v2_1.sql`, `apps/api/main.py`, `sim/`. v6.0부터는 실제 방문자의 익명 기록도 받는다(`supabase/migration_v6_0.sql`, API `POST /human/batch`). 아래 표의 「수집 대상」·「체험 평가 3문항」은 v5.1 시점 결정이다.

## 확정 내용

| 항목 | 결정 |
|---|---|
| 수집 대상 | 가상 사용자 시뮬레이션만. 웹은 실제 방문자 로그를 보내지 않고(`collectHumanLogs:false`), API도 `SIM_API_KEY`가 없는 쓰기를 401로 거부 |
| actor_type | 클라이언트가 아니라 서버가 정함(시뮬레이터 → `synthetic`) |
| 체험 평가 3문항 | 리포트 30초 뒤 팝업만 띄우고 전송하지 않음. `feedback` 테이블은 향후용으로 남기고, 가상 세션 행은 트리거로 금지 |
| 시뮬레이션 테이블 | `sim_runs`(종류 smoke/main, 시뮬레이터·효용 함수 버전, 커밋, seed, 목표·완료 인원, 상태), `sim_agents`(숨은 성향 jsonb). `sim_agents`→`sessions` 복합 FK로 실행 ID 일치 강제 |
| 숨은 성향 | 장르 선호(취향 집중도로 생성), 가격·할인 민감도, 지역, 탐색량, 새 혜택 수용, 계획 성향. 8유형·리포트 규칙과 무관하게 무작위 부여. 추천·리포트 계산에는 넘기지 않고 분석 때만 조인 |
| 선택 규칙 | 숨은 효용 U1 = 2.0·장르(새 혜택 수용으로 보정) + 지역 − 1.2·가격 민감도·가격 위치 + 1.2·할인 민감도·할인 위치 + 개인별 고정 잡음. Top-5 카드에는 같은 주목 가산(0.3)을 주고 탐색 칸만 더 주지 않음 |
| 시뮬레이터 실행 | 웹의 `engine.js`·`recommender.js`·`report.js`를 Node vm에 그대로 올려 실행(코드 복사 없음) → 배포 API로 적재 |
| 반응률 분모 | `card_response_list`(추천 목록 기준, 가상 사용자) / `card_response_seen`(실제 화면 노출 기준, 사람 전용)로 분리 |
| 무결성 | 확률 배열 길이·범위, 노출 쿠폰 중복 금지, request_id·rank 짝, 결과 개수·금액, synthetic ↔ sim_run_id. 조인 정합성(순위·쿠폰 일치 등)은 트리거 대신 `post_load_checks.sql`로 점검 |
| 권한 | 모든 테이블 RLS on·정책 없음, 뷰는 `security_invoker`, anon·authenticated의 테이블·뷰·함수 권한 회수 |
| API | 기존 `/events`·`/exposures`를 v2.1 계약(멱등 키·배치)으로 바꾸고 `/sim_runs`(+`/finish`)·`/sessions`·`/surveys`·`/session_results` 추가, `/feedback`은 403. 순서: sim_runs → sessions(+sim_agents) → surveys → exposures → events → session_results |
| 실행 순서 | 1명 → 10명 스모크(별도 실행 ID, kind=smoke) → 점검 SQL → 300명 본 실험 → 분석 |
| 분석 | 실험 1 개인화(`sim/exp1.mjs`, 같은 사용자·후보·정답 고정, 행동 0·1·3·5·10건, 비교 기준 행동 0건·인기 추천), 실험 2 탐색 칸 반응·Coverage(기술통계), 실험 3 숨은 성향 ↔ 리포트 4축 Spearman·유형 분포·잠정 비율·대표 사례(`sim/analyze.mjs`). F1은 쓰지 않음 |
| 검증하지 않는 것 | 실제 만족도, 실제 자기 이해 개선, 실제 구매 전환 |

로컬 검증(2026-12-07): PostgreSQL 16에서 스키마·시드·스모크 SQL 통과, 시뮬레이터 → 실제 API 코드 → DB 제약까지 1·10·30명 적재 후 점검 SQL 전 항목 0, 같은 실행 재전송 시 행 수 변화 없음.

---

## 시뮬레이션 분석 계획 (수집 전 확정)


| 질문 | 지표 | 데이터 |
|---|---|---|
| 행동이 쌓이면 숨은 성향을 맞히나 | 행동 수별 Top-5 안 숨은 선호 장르 비율, 숨은 효용 기준 HR | exposures + events + sim_agents |
| 탐색 칸은 쓰이나 | 순위·탐색 칸별 조회·저장·모의구매율 | card_response |
| 리포트가 성향 차이를 구분하나 | 숨은 가격·할인 민감도별 리포트 4축 값과 유형 분포 | session_results + sim_agents |
| 파이프라인이 끝까지 도나 | 단계별 도달률, 결측·중복 | session_funnel |
