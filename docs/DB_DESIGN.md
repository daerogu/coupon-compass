> v6.0: 실사용자 익명 기록은 `supabase/migration_v6_0.sql`(schema_v2_1 위에 적용)과 API `POST /human/batch`로 받는다. 사람 세션은 동의 체크 없이 분석 대상이며(사이트 하단 익명 기록 안내), 실사용자 분석 뷰는 human_kpi · human_session_summary · persona_mix · feedback_by_persona · benefit_click_stats · human_reco_response. 추가 행동 종류: page_view · hub_view · benefit_filter · benefit_click(실제 혜택 클릭, coupon_id에 혜택 ID) · open_interest(「정식 오픈이 기대돼요」, 쿠폰 없음).

> v5.1 배포에서는 `supabase/schema_v2_1.sql`을 쓴다. 바뀐 결정은 `docs/DB_V2_1.md` 「확정 내용」에 있다(실제 방문자 로그 미수집, 가상 사용자 시뮬레이션 전용 적재).

# Coupon Compass 온라인 로그·DB 설계 (v4.5.2)

상태: **설계 확정, 적재 전.** 지금 코드(`apps/api/main.py`, `events.js`)는 v1 스키마(`supabase/schema.sql`: events·exposures)에 맞춰져 있다. v2(`supabase/schema_v2.sql`)는 웹 기능을 확정한 뒤 DB 적재 단계에서 API·클라이언트와 함께 적용한다. 시뮬레이션도 이 단계에서 같은 테이블로 돌린다.

## 1. 무엇을 알고 싶은가 → 무엇을 남기나

| 알고 싶은 것 | 지표 | 필요한 기록 |
|---|---|---|
| 추천이 관심사와 맞았나 | 체험 평가 「추천 적합성」(5점), 카드 반응률(순위·탐색 칸별) | feedback, exposures + events(request_id·rank) |
| 소비 성향 리포트가 자기 이해에 도움이 됐나 | 「자기 이해」(5점), 대표 유형·잠정 비율 | feedback, session_results |
| 체험이 재미있었나 | 「재미」(5점), 완료율(시작 → 리포트) | feedback, session_funnel 뷰 |
| 탐색 칸이 새 혜택을 보여 줬나 | 탐색 칸 조회율 vs 고정 칸, Coverage | exposure_items(is_explore, 확률) + events |
| 설문과 실제 선택이 달랐나 | 설문 분야 밖 선택 비율 | surveys + session_results |
| 개인화가 실제로 일어났나 | 행동 수(n_behavior)별 관심 분야 노출 비율 | exposures(n_behavior) + surveys + events |

모의구매율은 실제 구매 전환율이 아니다. 지출이 없는 선택이기 때문이다.

## 2. 설계 원칙

1. **익명**: 이름·이메일·IP·기기 ID를 받지 않는다. `session_id`는 브라우저가 만든 임의 문자열이고 「다시 체험」하면 새로 만든다. 자유 의견란에는 개인 정보를 쓰지 말라고 안내하고 300자로 제한한다.
2. **사람과 가상 사용자 분리**: `sessions.actor_type`(human · synthetic · test). v1의 `source='simulated'`는 실제 사람의 모의구매에도 붙어 의미가 겹쳤으므로 없앤다. 모의구매는 행동 종류(`event_type='simulated_purchase'`)이고, 누가 했는지는 `actor_type`이 말한다. 분석 뷰는 기본으로 `human_sessions`(사람 + 연구 기록 동의)만 본다.
3. **멱등 적재**: 모든 행동에 클라이언트가 만든 `client_event_id`(UUID)를 붙이고 unique 제약을 건다. 재전송·중복 클릭이 와도 한 번만 저장된다. 세션 안 순서는 `client_seq`로 보존한다(기기 시계가 틀려도 순서가 맞게).
4. **재현 가능**: 노출에는 `model_version`·정책·온도·확률 3필드를, 리포트에는 `persona_rule_version`을 남긴다. 모델·정책 값은 `model_versions`에 한 번 적재한다.
5. **접근 통제**: 모든 테이블에 RLS를 켜고 정책은 만들지 않는다. 브라우저의 anon 키로는 읽기·쓰기가 안 되고, API(Render)만 service role 키로 쓴다.
6. **로그 보존 ≠ 추천 입력**: 저장 → 해제 → 재저장 같은 기록은 모두 보존하고, 추천 입력으로 바꿀 때만 「지금 저장 중인 쿠폰의 최근 저장 1건」으로 줄인다.

## 3. 테이블

```
model_versions ─┬─ catalog_items
                └─ sessions ─┬─ surveys          (세션당 0~1)
                             ├─ exposures ─┬─ impressions (카드가 실제로 보임)
                             │             └─ events (request_id·rank로 연결, FK 없음)
                             ├─ events
                             ├─ session_results  (확정 시 1)
                             └─ feedback         (선택 응답 1)
```

| 테이블 | 1행의 의미 | 핵심 열 | 키 |
|---|---|---|---|
| model_versions | 배포한 모델·정책 묶음 | policy, temperature, λd, λe, α, 가중치·카탈로그 해시, persona_rule_version | model_version |
| catalog_items | 그 버전의 판매 중 쿠폰 | 장르·가격·할인율·지역·판매 기간 | (model_version, coupon_id) |
| sessions | 체험 1회 | actor_type, sim_run_id·persona_id(가상만), 동의, 실험군(arm), 기기 종류, 예산, 설문 건너뜀 | session_id |
| surveys | 설문 응답 | 관심 분야[], 가격대, 최소 할인율, 지역, 가장 중요한 기준 | session_id |
| exposures | 화면에 그린 추천 목록 1개 | method_key, mode, n_behavior, coupon_ids[], display_share[], base_softmax_prob[], conditional_selection_prob[], is_explore[] | request_id |
| impressions | 카드가 실제로 화면에 보임(50% 이상 1초) | request_id, rank, first_visible_at | client_event_id, (request_id, rank) |
| events | 행동 1건 | event_type, coupon_id, request_id, rank, surface, origin_surface, client_seq, props | client_event_id, (session_id, client_seq) |
| session_results | 모의구매 확정 결과 | 확정 목록, 지출·예산, 정가 대비 할인 혜택, 대표 유형·잠정 여부·보조 특징, 4축 값, 노출 편향 경고 | session_id |
| feedback | 체험 평가 3문항 | fit·insight·fun(1~5), 자유 의견 | session_id |

행동 종류(웹 이벤트 이름 그대로): view · save · unsave · simulated_select(장바구니 담기) · simulated_unselect(장바구니 빼기) · simulated_cancel(확정 후 취소) · simulated_purchase(확정) · report_view · report_export · method_open · genre_filter. 앞의 7개는 쿠폰이 필수다. 확정 후 취소를 장바구니 빼기와 다른 이름으로 남겨, 리포트의 「마지막 유효 확정」을 로그만으로 재구성할 수 있게 했다.

**events.request_id에 FK를 걸지 않는 이유**: 배치 전송에서 행동이 노출보다 먼저 도착할 수 있다. 연결은 분석 뷰에서 조인으로 확인한다.

## 4. 수집 흐름

```
브라우저 ──(1) 기록을 outbox에 쌓음(localStorage)──▶ (2) 3초마다 또는 20건마다 묶어서 POST /v2/ingest
   ▲                                                      │
   └──(4) 받은 client_event_id만 outbox에서 지움 ◀──(3) API가 upsert(on conflict do nothing) 후 accepted 목록 반환
```

- **배치 엔드포인트** `POST /v2/ingest`: `{session, survey?, exposures[], impressions[], events[], result?, feedback?}`. 세션은 upsert, 나머지는 각 키로 `on conflict do nothing`(결과·평가는 `do update`). 한 요청 최대 200건.
- **재시도**: 실패하면 1·2·4·8·16초 간격으로 5번 재시도하고, 그래도 실패하면 outbox에 남겨 다음 방문 때 다시 보낸다. 탭을 닫을 때(`pagehide`)는 `navigator.sendBeacon`으로 남은 것을 보낸다.
- **저장 확인**: API는 저장 성공한 ID만 돌려준다. 흐름 테스트에서 "보낸 수 = DB 행 수"를 확인한다.
- **동의**: 체험 시작 화면에 「연구용 익명 기록에 동의」 체크박스를 둔다. 동의하지 않아도 체험은 되지만, **그 세션은 행동 로그를 전혀 전송하지 않는다**(브라우저 안에서만 추천·리포트에 쓰임). 분석 뷰의 동의 조건은 잘못 들어온 기록을 거르는 이중 안전장치다.
- **브라우저 단독 모드**: API 주소가 없으면 지금처럼 탭 안에만 기록한다.

## 5. 분석 뷰 (schema_v2.sql에 포함)

| 뷰 | 용도 |
|---|---|
| exposure_items | 노출을 카드 1장 = 1행으로 펼침(rank, is_explore, 확률) |
| human_sessions | 분석 기본 집합: actor_type='human' and 동의 |
| card_response | method·policy·순위·탐색 칸별 노출 카드 수와 조회·저장·모의구매 수 |
| session_funnel | 시작 → 설문 → 첫 추천 → 조회 → 장바구니 → 확정 → 리포트 → 평가 |

탐색 칸 IPS 평가를 한다면 `conditional_selection_prob`(탐색 칸의 조건부 선택 확률)를 성향 점수로 쓴다. 상위 4개는 확률 1로 고정이라 다른 쿠폰이 그 자리에 올 확률이 0이므로, 이 기록만으로 임의의 다른 정책을 평가할 수는 없다. 정책끼리 비교하려면 `experiment_id`·`arm`으로 무작위 배정한다.

## 6. 데이터 관리

- 원본 Ponpare 데이터는 Kaggle 대회 규정상 재배포가 제한될 수 있다. 공개 배포·공개 저장소에 올리기 전에 규정을 확인하고, 원본 CSV와 사용자-일 결과 파일은 공개 저장소에서 뺀다. `catalog_items`는 비공개 DB에만 둔다.
- 보존 기간: 수업 평가가 끝나면 체험 로그를 집계 결과만 남기고 지운다(계획).
- 가상 사용자 시뮬레이션은 같은 API로 `actor_type='synthetic'`, `sim_run_id`, `persona_id`를 붙여 넣는다. 사람 지표와 섞이지 않고, 파이프라인 검증과 개인화 확인에만 쓴다.

## 7. v1 → v2 적용 작업 (DB 단계)

| 위치 | 바꿀 것 |
|---|---|
| events.js | 동의한 세션만 전송, session 메타(actor_type·기기 종류·예산), client_event_id·client_seq 부여, outbox·배치 전송·재시도·sendBeacon, report_view 기록 |
| shop.js | 동의 체크박스, 리포트 끝 3문항 평가, 확정 시 session_results 전송, IntersectionObserver로 impressions |
| main.py | `/v2/ingest` 배치 upsert, 응답에 accepted ID, 페이로드 검증(pydantic), 요청 크기 제한 |
| tests | `tests/sql/schema_v2_smoke.sql`(완료: 멱등·사람/가상 분리·뷰 집계·값 검사), API 계약 테스트, 보낸 수 = DB 행 수 통합 테스트 |
| 배포 | Supabase에 schema_v2.sql 적용 → model_versions·catalog_items 적재 → Render 환경변수 → Vercel에 apiUrl |

## 8. 적재 후 검증 계획 (시뮬레이션 단계)

가상 사용자 시뮬레이션은 같은 API로 `actor_type='synthetic'`을 붙여 적재하고, 사람 지표와 섞지 않는다. 확인할 것:
- **파이프라인**: 보낸 행동 수 = DB 행 수, 재전송 중복 0건, 노출↔행동 request_id 연결률, 확정·취소·재확정 순서 재구성.
- **개인화 동작**: 행동 0·1·3·5·10건에서 관심 분야가 Top-5에 들어오는 비율(재고가 충분한 분야와 희소 분야를 나눠서).
- **저장 가중치 민감도**: 원천 데이터에 저장이 없어 0.4는 가정값이다. 같은 사용자·설문·행동 쿠폰·시각·난수를 고정하고 (1) 행동 구성(조회 10건 / 조회 7+저장 3 / 조회 5+저장 5 / 저장 10)과 (2) 저장 가중치(0·0.2·0.4·0.6·0.8·1.0)를 바꿔, 저장한 분야의 추천 비중·목록 변화율·장르 수·한 분야 쏠림을 비교한다. 모델 재학습은 필요 없다. 이 실험은 모델이 저장에 얼마나 민감한지를 보는 것이지 저장의 실제 예측력을 증명하지는 않으므로, 실제 사용자 로그가 쌓인 뒤 다시 판단한다.
- **설문 가중치(0.5)**도 같은 방식으로 민감도만 확인한다.
