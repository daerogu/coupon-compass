# 연동 계약 (웹 ↔ API ↔ DB)

웹은 기본적으로 브라우저 안에서 `engine.js`로 추천을 계산한다. `apps/web/config.js`의 `apiUrl`을 설정하면 로그가 API로도 전송된다.
API의 `/recommendations`는 `engine.js`와 같은 결과를 낸다(`tests/parity.test.mjs`로 검사).

## POST /recommendations
```json
{ "session_id": "web-...", "survey": {"genres":["음식"],"price":"low","rate":"50","region":"수도권"},
  "events": [{"event_type":"view","coupon_id":"<id>","event_at":"2026-11-13T00:00:00Z"}], "saved": [], "k": 5 }
```
응답: `{mode: "k0_blend"|"mlp", n_behavior, items:[{coupon_id, rank, score, mlp_score, reason_code, reason_gain}], seen:[...]}`
- `mode=k0_blend`: 행동 0건 → MLP + 유형 인기 + DAE 결합(실험 C로 가중치 결정)
- 이미 본 쿠폰은 제외하고, 장르 다양성 재정렬(λ=0.02) 후 Top-k
- `reason_code`: profile / region / popular / price (해당 입력 묶음을 중립값으로 바꿨을 때 점수 하락폭이 가장 큰 것)

## POST /events · POST /exposures
`events`: `{session_id, event_type(view|save|unsave|simulated_select|simulated_unselect|simulated_cancel|simulated_purchase), coupon_id, event_at, source(web|simulated)}`
`exposures`: `{session_id, method_key, mode, coupon_ids[], shown_at}` — 미선택을 비선호로 단정하지 않기 위한 노출 기록.
Supabase 환경변수가 없으면 `{"stored": false}`(202)로 응답하고 저장하지 않는다.
