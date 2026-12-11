-- Coupon Compass 체험 로그 (Supabase SQL Editor에서 실행)
-- API(Render)가 service role 키로만 쓰고, 브라우저(anon)에는 권한을 주지 않는다.
create table if not exists public.events (
  id bigint generated always as identity primary key,
  session_id text,
  event_type text not null check (event_type in ('view','save','unsave','simulated_select','simulated_unselect','simulated_cancel','simulated_purchase')),
  coupon_id text not null,
  event_at timestamptz default now(),
  source text check (source in ('web','simulated')),
  -- v4.2 노출↔행동 연결
  request_id text,                          -- exposures.request_id와 조인
  rank int,                                 -- 그 목록 안 순위(1부터). 목록 밖 행동(전체 탐색 등)은 null
  surface text,                             -- ai_top5 | method_popular | method_survey | method_similar | browse | recent | saved | cart
  after_confirm boolean,
  origin_surface text,                      -- 모의구매: 담을 때의 영역 (request_id·rank는 담을 때의 추천 목록)
  created_at timestamptz default now()
);
create table if not exists public.exposures (
  id bigint generated always as identity primary key,
  session_id text not null,
  method_key text not null,
  mode text,
  coupon_ids text[] not null,
  shown_at timestamptz default now(),
  -- v4.1 노출 정책 기록: 순위별 배열 (coupon_ids와 같은 순서)
  request_id text,
  model_version text,
  policy text,                              -- W1(다양성 재정렬 5개) | W4(4개 + 탐색 1칸)
  temperature double precision,
  display_share double precision[],         -- 화면 표시 상대 비중 (최종 점수 기준, 합 1)
  base_softmax_prob double precision[],     -- 후보 전체 softmax의 첫 추출 확률 (참고값)
  conditional_selection_prob double precision[],  -- 실제 선택 단계의 조건부 확률 (고정 칸 1.0)
  is_explore boolean[],
  created_at timestamptz default now()
);
create index if not exists events_session_idx on public.events(session_id);
create index if not exists exposures_session_idx on public.exposures(session_id);
alter table public.events enable row level security;
alter table public.exposures enable row level security;
-- 정책을 만들지 않으므로 anon/authenticated 키로는 읽기·쓰기 불가. service role은 RLS를 우회한다.
-- 기존 테이블에 v4.1 열 추가 (이미 만든 경우)
alter table public.exposures add column if not exists request_id text, add column if not exists model_version text,
  add column if not exists policy text, add column if not exists temperature double precision,
  add column if not exists display_share double precision[], add column if not exists base_softmax_prob double precision[],
  add column if not exists conditional_selection_prob double precision[], add column if not exists is_explore boolean[];

-- v4.2: 기존 events 테이블에 노출 연결 열 추가 (이미 만든 경우)
alter table public.events add column if not exists request_id text, add column if not exists rank int,
  add column if not exists surface text, add column if not exists after_confirm boolean,
  add column if not exists origin_surface text;
create index if not exists events_request_idx on public.events(request_id);
create index if not exists exposures_request_idx on public.exposures(request_id);
-- v4.2: 노출을 쿠폰별 한 행으로 펼친 뷰 (rank = 배열 순서). CTR = 같은 request_id·rank의 view 이벤트 / 노출 행
create or replace view public.exposure_items as
select x.request_id, x.session_id, x.method_key, x.mode, x.policy, x.model_version, x.shown_at,
       u.coupon_id, u.ord::int as rank,
       x.display_share[u.ord] as display_share, x.is_explore[u.ord] as is_explore,
       x.conditional_selection_prob[u.ord] as conditional_selection_prob
from public.exposures x cross join lateral unnest(x.coupon_ids) with ordinality as u(coupon_id, ord);
