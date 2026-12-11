-- ============================================================
-- Coupon Compass 온라인 로그 스키마 v2 (v4.5.2 설계안, DB 적재 단계에서 적용)
-- 현재 배포 코드(apps/api/main.py, events.js)는 schema.sql(v1: events·exposures)에 맞춰져 있다.
-- v2는 웹 기능 확정 후 DB 적재 단계에서 API·클라이언트와 함께 바꾼다. 설계 근거: docs/DB_DESIGN.md
--
-- 원칙
--  1. 익명: 이름·이메일·IP·기기 식별자를 받지 않는다. session_id는 브라우저가 만든 임의 문자열.
--  2. 사람과 가상 사용자 분리: sessions.actor_type ('human' | 'synthetic' | 'test').
--     모의구매(simulated_purchase)는 "실제 결제가 아닌 선택"이라는 행동 종류이고, 누가 했는지는 actor_type이 말한다.
--  3. 멱등 적재: 클라이언트가 만든 client_event_id(UUID)에 unique 제약 → 재전송해도 한 번만 저장.
--  4. 재현: 모든 기록에 model_version, 리포트에 persona_rule_version.
--  5. 접근: RLS를 켜고 정책을 만들지 않는다. API만 service role로 쓴다(브라우저 anon 키는 읽기·쓰기 불가).
-- ============================================================

-- 0. 모델·정책 버전 (배포할 때 한 번 적재)
create table if not exists public.model_versions (
  model_version        text primary key,                 -- 예: 'v4.1-web'
  snapshot_at          timestamptz not null,              -- 카탈로그 기준 시각 2012-06-18 12:00 (JST)
  policy               text not null,                     -- 'W4'
  temperature          double precision not null,         -- 0.1
  lambda_d             double precision not null,         -- 0.02 (상위 4개 다양성 재정렬)
  lambda_e             double precision not null,         -- 0 (탐색 칸 장르 보너스)
  profile_alpha        double precision not null,         -- 0.1
  weights_sha256       text not null,                     -- model_web.json 해시
  catalog_sha256       text not null,
  persona_rule_version text not null,                     -- 'persona-v4.2.3'
  notes                text,
  created_at           timestamptz not null default now()
);

-- 0-1. 카탈로그 (분석 때 장르·가격 조인용. 비공개 DB에만 둔다)
create table if not exists public.catalog_items (
  model_version text not null references public.model_versions(model_version),
  coupon_id     text not null,
  genre         text not null,
  price         integer not null,
  disc_price    integer not null,
  rate          smallint not null,
  region_kr     text,
  disp_from     timestamptz,
  disp_end      timestamptz,
  pop           integer,
  primary key (model_version, coupon_id)
);

-- 1. 세션: 체험 1회 = 1행. 「다시 체험」은 새 session_id
create table if not exists public.sessions (
  session_id         text primary key,
  actor_type         text not null default 'human' check (actor_type in ('human','synthetic','test')),
  sim_run_id         text,                                -- synthetic만: 시뮬레이션 실행 묶음
  persona_id         text,                                -- synthetic만: 가상 사용자 유형
  consent_research   boolean not null default false,      -- 연구용 기록 동의(체험 시작 화면). 클라이언트는 동의한 세션만 전송하며, 뷰의 동의 조건은 이중 안전장치
  consent_at         timestamptz,
  model_version      text references public.model_versions(model_version),
  experiment_id      text,                                -- 무작위 배정 실험을 할 때만
  arm                text,                                -- 예: 'W4' | 'W1'
  client_version     text,                                -- 웹 빌드 버전
  device_class       text check (device_class in ('mobile','tablet','desktop')),
  entry_page         text,
  budget             integer,
  survey_skipped     boolean,
  started_at         timestamptz not null,
  last_seen_at       timestamptz,
  ended_at           timestamptz,
  received_at        timestamptz not null default now(),
  check (actor_type = 'synthetic' or (sim_run_id is null and persona_id is null))
);
create index if not exists sessions_actor_idx on public.sessions(actor_type, started_at);

-- 2. 설문: 세션당 1행 (건너뛰면 행 없음 + sessions.survey_skipped=true)
create table if not exists public.surveys (
  session_id  text primary key references public.sessions(session_id) on delete cascade,
  genres      text[] not null default '{}',
  price       text not null default 'any' check (price in ('any','low','mid','high')),
  min_rate    text not null default 'any' check (min_rate in ('any','30','50','60')),
  region      text not null default 'any',
  priority    text check (priority in ('category','price','discount')),
  answered_at timestamptz not null,
  received_at timestamptz not null default now()
);

-- 3. 노출: 화면에 그린 추천 목록 1개 = 1행 (같은 목록을 다시 그리면 기록하지 않음)
create table if not exists public.exposures (
  request_id      text primary key,                       -- 클라이언트 생성, events.request_id와 조인
  session_id      text not null references public.sessions(session_id) on delete cascade,
  method_key      text not null,                          -- discover | fallback_popular | method_popular | method_survey | method_similar | genre_more_<장르>
  mode            text,                                   -- k0_blend | mlp_profile | genre_more ...
  model_version   text references public.model_versions(model_version),
  policy          text,
  temperature     double precision,
  n_behavior      integer,                                -- 추천 계산에 쓴 유효 조회·저장 수
  coupon_ids      text[] not null,
  display_share   double precision[],
  base_softmax_prob          double precision[],
  conditional_selection_prob double precision[],          -- 고정 칸 1.0, 탐색 칸만 확률
  is_explore      boolean[],
  shown_at        timestamptz not null,                   -- 클라이언트 시각
  received_at     timestamptz not null default now(),
  check (display_share is null or cardinality(display_share) = cardinality(coupon_ids)),
  check (is_explore is null or cardinality(is_explore) = cardinality(coupon_ids))
);
create index if not exists exposures_session_idx on public.exposures(session_id, shown_at);

-- 3-1. 실제로 화면에 보인 카드 (IntersectionObserver, 50% 이상 1초) — 노출의 진짜 분모
create table if not exists public.impressions (
  client_event_id uuid primary key,
  request_id      text not null references public.exposures(request_id) on delete cascade,
  coupon_id       text not null,
  rank            smallint not null,
  first_visible_at timestamptz not null,
  received_at     timestamptz not null default now(),
  unique (request_id, rank)
);

-- 4. 행동 (웹 이벤트 이름 그대로: simulated_select/unselect = 장바구니 담기/빼기, simulated_cancel = 확정 후 취소, simulated_purchase = 확정)
create table if not exists public.events (
  event_id        bigint generated always as identity primary key,
  client_event_id uuid not null unique,                   -- 멱등 키: 재전송해도 1번만
  session_id      text not null references public.sessions(session_id) on delete cascade,
  client_seq      integer not null,                       -- 세션 안 순서(시계가 어긋나도 순서 보존)
  event_type      text not null check (event_type in (
                    'view','save','unsave','simulated_select','simulated_unselect','simulated_cancel','simulated_purchase',
                    'report_view','report_export','method_open','genre_filter')),
  coupon_id       text,                                   -- report_view 등은 null
  request_id      text,                                   -- 어떤 추천 목록에서 (FK 없음: 노출보다 먼저 도착할 수 있음)
  rank            smallint,
  surface         text,                                   -- ai_top5 | genre_more | method_* | browse | recent | saved | cart | report
  origin_surface  text,                                   -- simulated_purchase: 장바구니에 담을 때의 영역
  after_confirm   boolean,
  props           jsonb not null default '{}',            -- 화면별 부가 정보(필터 값 등). 개인 정보 금지
  event_at        timestamptz not null,
  received_at     timestamptz not null default now(),
  unique (session_id, client_seq),
  check (event_type in ('report_view','report_export','method_open','genre_filter') or coupon_id is not null)
);
create index if not exists events_session_idx on public.events(session_id, client_seq);
create index if not exists events_request_idx on public.events(request_id, rank);

-- 5. 체험 결과: 모의구매 확정 시 1행 (다시 확정하면 덮어씀)
create table if not exists public.session_results (
  session_id           text primary key references public.sessions(session_id) on delete cascade,
  confirmed_at         timestamptz not null,
  confirmed_ids        text[] not null,
  n_confirmed          smallint not null,
  spent                integer not null,
  budget               integer not null,
  discount_benefit     integer not null,                  -- 정가 대비 할인 혜택 합(절약액 아님)
  persona_key          text,                              -- focus | discover | hunter | premium | smart | careful | planner | balanced, 잠정이면 null
  persona_provisional  boolean not null,
  secondary_keys       text[] not null default '{}',
  axes                 jsonb not null,                    -- 4개 축 값과 근거 문장
  exposure_bias_warning boolean not null default false,   -- 많이 고른 분야가 AI 노출의 40% 이상
  persona_rule_version text not null,
  report_viewed_at     timestamptz,
  received_at          timestamptz not null default now()
);

-- 6. 체험 평가: 리포트 끝 3문항(5점), 선택 응답
create table if not exists public.feedback (
  session_id    text primary key references public.sessions(session_id) on delete cascade,
  fit_score     smallint check (fit_score between 1 and 5),      -- 추천된 혜택이 내 관심사와 잘 맞았다
  insight_score smallint check (insight_score between 1 and 5),  -- 소비 성향 결과가 내 선택을 이해하는 데 도움이 됐다
  fun_score     smallint check (fun_score between 1 and 5),      -- 체험이 재미있었다
  comment       text check (char_length(comment) <= 300),        -- 자유 의견(개인 정보 입력 금지 안내)
  answered_at   timestamptz not null,
  received_at   timestamptz not null default now()
);

-- ---------- 접근 제어 ----------
alter table public.model_versions  enable row level security;
alter table public.catalog_items   enable row level security;
alter table public.sessions        enable row level security;
alter table public.surveys         enable row level security;
alter table public.exposures       enable row level security;
alter table public.impressions     enable row level security;
alter table public.events          enable row level security;
alter table public.session_results enable row level security;
alter table public.feedback        enable row level security;
-- 정책 없음 → anon/authenticated 접근 불가. service role(API)만 RLS를 우회해 쓴다.

-- ---------- 분석 뷰 ----------
-- 노출을 카드 1장 = 1행으로 펼침
create or replace view public.exposure_items as
select x.request_id, x.session_id, s.actor_type, x.method_key, x.mode, x.policy, x.model_version, x.shown_at,
       u.coupon_id, u.ord::int as rank,
       x.display_share[u.ord] as display_share, x.is_explore[u.ord] as is_explore,
       x.conditional_selection_prob[u.ord] as conditional_selection_prob
from public.exposures x
join public.sessions s using (session_id)
cross join lateral unnest(x.coupon_ids) with ordinality as u(coupon_id, ord);

-- 분석 기본 집합: 동의한 실제 체험자만 (가상·테스트 세션 제외)
create or replace view public.human_sessions as
select * from public.sessions where actor_type = 'human' and consent_research;

-- 순위·탐색 칸별 반응: 노출 카드 중 같은 request_id·rank에서 조회/저장/모의구매가 일어난 비율
create or replace view public.card_response as
select i.method_key, i.policy, i.rank, coalesce(i.is_explore,false) as is_explore,
       count(*)                                                          as n_cards,
       count(*) filter (where e.n_view > 0)                              as n_viewed,
       count(*) filter (where e.n_save > 0)                              as n_saved,
       count(*) filter (where e.n_buy  > 0)                              as n_bought
from public.exposure_items i
join public.human_sessions h using (session_id)
left join lateral (
  select count(*) filter (where ev.event_type = 'view')               as n_view,
         count(*) filter (where ev.event_type = 'save')               as n_save,
         count(*) filter (where ev.event_type = 'simulated_purchase') as n_buy
  from public.events ev
  where ev.request_id = i.request_id and ev.rank = i.rank
) e on true
group by 1,2,3,4;

-- 체험 단계별 이탈: 시작 → 설문 → 첫 추천 → 조회 → 장바구니 → 확정 → 리포트 → 평가
create or replace view public.session_funnel as
select h.session_id, h.started_at,
       (sv.session_id is not null)                                              as answered_survey,
       exists (select 1 from public.exposures x where x.session_id = h.session_id) as saw_reco,
       exists (select 1 from public.events e where e.session_id = h.session_id and e.event_type = 'view')     as viewed,
       exists (select 1 from public.events e where e.session_id = h.session_id and e.event_type = 'simulated_select') as carted,
       (r.session_id is not null)                                               as confirmed,
       (r.report_viewed_at is not null)                                         as viewed_report,
       (f.session_id is not null)                                               as gave_feedback
from public.human_sessions h
left join public.surveys sv using (session_id)
left join public.session_results r using (session_id)
left join public.feedback f using (session_id);
