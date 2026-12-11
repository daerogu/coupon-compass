-- ============================================================
-- Coupon Compass 로그 스키마 v2.1 (v5.1 배포용)
-- v2 대비 바뀐 점 (docs/DB_V2_1.md)
--  1. 가상 사용자 시뮬레이션 전용 테이블: sim_runs(실행 조건·재현 정보), sim_agents(숨은 성향)
--  2. 이번 배포는 실제 방문자 로그를 받지 않는다. 쓰기는 API가 시뮬레이터 키를 확인한 뒤에만 한다.
--     actor_type은 클라이언트가 아니라 API(서버)가 정한다.
--  3. 정합성 제약 추가: 확률 배열 길이·범위, 노출 쿠폰 중복 금지, synthetic 세션의 sim_run_id 필수,
--     sim_agents ↔ sessions 실행 ID 일치, 결과 개수·금액, 가상 세션의 평가(feedback) 생성 금지
--  4. 분석 뷰를 사람·가상 공통(actor_type 열 포함)으로 만들고, 반응률 분모를
--     「추천 목록 기준(card_response_list)」과 「실제 화면 노출 기준(card_response_seen, 사람 전용)」으로 나눔
--  5. 뷰도 security_invoker로 만들고 anon·authenticated 권한을 모두 회수
-- 원칙(유지): 익명 · 멱등 적재(client_event_id, request_id) · 모든 기록에 model_version · RLS on + 정책 없음
-- 처음 설치: 이 파일 → supabase/seed_v2_1.sql 순서로 SQL Editor에서 실행
-- ============================================================

-- 0. 모델·정책 버전 (배포할 때 한 번 적재: seed_v2_1.sql)
create table if not exists public.model_versions (
  model_version        text primary key,                 -- 'v4.1-web'
  snapshot_at          timestamptz not null,              -- 카탈로그 기준 시각 2012-06-18 12:00 (JST)
  policy               text not null,                     -- 'W4'
  temperature          double precision not null,         -- 0.1
  lambda_d             double precision not null,         -- 0.02
  lambda_e             double precision not null,         -- 0
  profile_alpha        double precision not null,         -- 0.1
  weights_sha256       text not null,                     -- model_web.json 해시
  catalog_sha256       text not null,
  persona_rule_version text not null,                     -- 'persona-v4.2.4'
  notes                text,
  created_at           timestamptz not null default now()
);

-- 0-1. 카탈로그 (분석 때 장르·가격 조인용)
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

-- 0-2. 시뮬레이션 실행 1회 = 1행 (스모크 테스트와 본 실험은 다른 sim_run_id)
create table if not exists public.sim_runs (
  sim_run_id        text primary key,                     -- 예: 'smoke-1-20261209', 'main-300-20261210'
  kind              text not null check (kind in ('smoke','main')),
  simulator_version text not null,                        -- sim/package 버전
  utility_version   text not null,                        -- 숨은 효용 함수 버전
  code_commit       text,                                 -- git 커밋 해시
  seed              integer not null,
  n_target          integer not null check (n_target > 0),
  n_completed       integer not null default 0 check (n_completed >= 0),
  model_version     text not null references public.model_versions(model_version),
  params            jsonb not null default '{}',          -- 예산, 탐색 횟수 분포 등
  status            text not null default 'running' check (status in ('running','completed','failed')),
  started_at        timestamptz not null,
  finished_at       timestamptz,
  notes             text,
  received_at       timestamptz not null default now(),
  check (n_completed <= n_target)
);

-- 1. 세션: 체험 1회 = 1행
create table if not exists public.sessions (
  session_id         text primary key,
  actor_type         text not null default 'human' check (actor_type in ('human','synthetic','test')),
  sim_run_id         text references public.sim_runs(sim_run_id),
  consent_research   boolean not null default false,      -- 사람 전용(향후). 이번 배포는 사람 세션을 받지 않음
  consent_at         timestamptz,
  model_version      text references public.model_versions(model_version),
  experiment_id      text,
  arm                text,
  client_version     text,                                -- 웹 빌드·시뮬레이터 버전
  device_class       text check (device_class in ('mobile','tablet','desktop','none')),
  entry_page         text,
  budget             integer check (budget > 0),
  survey_skipped     boolean,
  started_at         timestamptz not null,
  last_seen_at       timestamptz,
  ended_at           timestamptz,
  received_at        timestamptz not null default now(),
  check ((actor_type = 'synthetic') = (sim_run_id is not null)),   -- 가상 세션은 실행 ID 필수, 그 외는 금지
  unique (session_id, sim_run_id)                                   -- sim_agents 복합 FK용
);
create index if not exists sessions_actor_idx on public.sessions(actor_type, started_at);
create index if not exists sessions_sim_run_idx on public.sessions(sim_run_id, actor_type);

-- 1-1. 가상 사용자 1명 = 1행. traits는 연구자만 아는 숨은 성향이며 추천·리포트 계산에는 넘기지 않는다(분석 때만 조인)
create table if not exists public.sim_agents (
  agent_id     text primary key,
  sim_run_id   text not null references public.sim_runs(sim_run_id) on delete cascade,
  session_id   text not null unique,
  traits       jsonb not null,                            -- genre_weights, preference_concentration, price_sensitivity,
                                                          -- discount_sensitivity, region, region_weight, browse_count,
                                                          -- novelty_preference, planning_tendency, survey_answered ...
  created_at   timestamptz not null default now(),
  foreign key (session_id, sim_run_id) references public.sessions(session_id, sim_run_id) on delete cascade
);
create index if not exists sim_agents_run_idx on public.sim_agents(sim_run_id);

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

-- 배열 안 중복 검사(제약에서 쓰기 위한 immutable 함수)
create or replace function public.cc_no_dupes(a text[]) returns boolean
language sql immutable as $$ select cardinality(a) = (select count(distinct x) from unnest(a) x) $$;

-- 3. 추천 목록 1개 = 1행 (같은 목록을 다시 그리면 기록하지 않음)
create table if not exists public.exposures (
  request_id      text primary key,                       -- events.request_id와 조인
  session_id      text not null references public.sessions(session_id) on delete cascade,
  method_key      text not null,                          -- discover | fallback_popular | method_* | genre_more_<장르>
  mode            text,                                   -- k0_blend | mlp_profile ...
  model_version   text references public.model_versions(model_version),
  policy          text,
  temperature     double precision,
  n_behavior      integer check (n_behavior >= 0),        -- 추천 계산에 쓴 유효 조회·저장 수
  coupon_ids      text[] not null check (cardinality(coupon_ids) between 1 and 50 and public.cc_no_dupes(coupon_ids)),
  display_share   double precision[],
  base_softmax_prob          double precision[],
  conditional_selection_prob double precision[],          -- 고정 칸 1.0, 탐색 칸만 확률
  is_explore      boolean[],
  shown_at        timestamptz not null,
  received_at     timestamptz not null default now(),
  check (display_share is null or cardinality(display_share) = cardinality(coupon_ids)),
  check (base_softmax_prob is null or cardinality(base_softmax_prob) = cardinality(coupon_ids)),
  check (conditional_selection_prob is null or cardinality(conditional_selection_prob) = cardinality(coupon_ids)),
  check (is_explore is null or cardinality(is_explore) = cardinality(coupon_ids)),
  check (display_share is null or (0 <= all(display_share) and 1 >= all(display_share))),
  check (base_softmax_prob is null or (0 <= all(base_softmax_prob) and 1 >= all(base_softmax_prob))),
  check (conditional_selection_prob is null or (0 <= all(conditional_selection_prob) and 1 >= all(conditional_selection_prob)))
);
create index if not exists exposures_session_idx on public.exposures(session_id, shown_at);

-- 3-1. 실제로 화면에 보인 카드(사람 전용, 향후). 가상 사용자는 화면이 없어 쓰지 않는다
create table if not exists public.impressions (
  client_event_id  uuid primary key,
  request_id       text not null references public.exposures(request_id) on delete cascade,
  coupon_id        text not null,
  rank             smallint not null check (rank >= 1),
  first_visible_at timestamptz not null,
  received_at      timestamptz not null default now(),
  unique (request_id, rank)
);

-- 4. 행동 1건 = 1행 (웹 이벤트 이름 그대로)
create table if not exists public.events (
  event_id        bigint generated always as identity primary key,
  client_event_id uuid not null unique,                   -- 멱등 키
  session_id      text not null references public.sessions(session_id) on delete cascade,
  client_seq      integer not null check (client_seq >= 1),
  event_type      text not null check (event_type in (
                    'view','save','unsave','simulated_select','simulated_unselect','simulated_cancel','simulated_purchase',
                    'report_view','report_export','method_open','genre_filter')),
  coupon_id       text,
  request_id      text,                                   -- FK 없음: 노출보다 먼저 도착할 수 있음(적재 후 점검 SQL로 확인)
  rank            smallint check (rank >= 1),
  surface         text,
  origin_surface  text,
  after_confirm   boolean,
  props           jsonb not null default '{}',
  event_at        timestamptz not null,
  received_at     timestamptz not null default now(),
  unique (session_id, client_seq),
  check (event_type in ('report_view','report_export','method_open','genre_filter') or coupon_id is not null),
  check ((request_id is null) = (rank is null))
);
create index if not exists events_session_idx on public.events(session_id, client_seq);
create index if not exists events_request_idx on public.events(request_id, rank);

-- 5. 체험 결과: 모의구매 확정 시 1행 (다시 확정하면 덮어씀)
create table if not exists public.session_results (
  session_id            text primary key references public.sessions(session_id) on delete cascade,
  confirmed_at          timestamptz not null,
  confirmed_ids         text[] not null check (public.cc_no_dupes(confirmed_ids)),
  n_confirmed           smallint not null,
  spent                 integer not null check (spent >= 0),
  budget                integer not null check (budget > 0),
  discount_benefit      integer not null check (discount_benefit >= 0),  -- 정가 대비 할인 혜택 합(절약액 아님)
  persona_key           text check (persona_key in ('focus','discover','hunter','premium','smart','careful','planner','balanced')),
                                                          -- 잠정이어도 가장 가까운 유형을 넣고 persona_provisional로 구분
  persona_provisional   boolean not null,
  secondary_keys        text[] not null default '{}',
  axes                  jsonb not null,                   -- {rate, price, field, budget} 0~100과 근거 문장
  n_explored_unique     integer check (n_explored_unique >= 0),
  exposure_bias_warning boolean not null default false,
  persona_rule_version  text not null,
  report_viewed_at      timestamptz,
  received_at           timestamptz not null default now(),
  check (n_confirmed = cardinality(confirmed_ids)),
  check (spent <= budget)
);

-- 6. 체험 평가(사람 전용, 향후). 이번 배포의 화면은 응답을 보내지 않는다
create table if not exists public.feedback (
  session_id    text primary key references public.sessions(session_id) on delete cascade,
  fit_score     smallint check (fit_score between 1 and 5),
  insight_score smallint check (insight_score between 1 and 5),
  fun_score     smallint check (fun_score between 1 and 5),
  comment       text check (char_length(comment) <= 300),
  answered_at   timestamptz not null,
  received_at   timestamptz not null default now()
);
-- 가상·테스트 세션의 평가 생성 금지
create or replace function public.cc_feedback_human_only() returns trigger language plpgsql as $$
begin
  if (select actor_type from public.sessions where session_id = new.session_id) <> 'human' then
    raise exception 'feedback is allowed only for human sessions' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists feedback_human_only on public.feedback;
create trigger feedback_human_only before insert or update on public.feedback
  for each row execute function public.cc_feedback_human_only();

-- ---------- 접근 제어 ----------
alter table public.model_versions  enable row level security;
alter table public.catalog_items   enable row level security;
alter table public.sim_runs        enable row level security;
alter table public.sim_agents      enable row level security;
alter table public.sessions        enable row level security;
alter table public.surveys         enable row level security;
alter table public.exposures       enable row level security;
alter table public.impressions     enable row level security;
alter table public.events          enable row level security;
alter table public.session_results enable row level security;
alter table public.feedback        enable row level security;
-- 정책 없음 → anon/authenticated 접근 불가. API(service role)만 쓴다.

-- ---------- 분석 뷰 (security_invoker: 호출한 사람의 권한으로 실행) ----------
-- 분석 대상 세션: 동의한 사람 + 완료된 본 실험의 가상 사용자. actor_type으로 나눠 본다
create or replace view public.analysis_sessions with (security_invoker = true) as
select s.*, r.kind as sim_kind, r.status as sim_status
from public.sessions s
left join public.sim_runs r using (sim_run_id)
where (s.actor_type = 'human' and s.consent_research)
   or (s.actor_type = 'synthetic' and r.kind = 'main' and r.status = 'completed');

create or replace view public.human_sessions with (security_invoker = true) as
select * from public.analysis_sessions where actor_type = 'human';

create or replace view public.synthetic_sessions with (security_invoker = true) as
select * from public.analysis_sessions where actor_type = 'synthetic';

-- 노출을 카드 1장 = 1행으로 펼침
create or replace view public.exposure_items with (security_invoker = true) as
select x.request_id, x.session_id, a.actor_type, a.sim_run_id, x.method_key, x.mode, x.policy, x.model_version, x.n_behavior, x.shown_at,
       u.coupon_id, u.ord::int as rank,
       x.display_share[u.ord] as display_share, x.is_explore[u.ord] as is_explore,
       x.conditional_selection_prob[u.ord] as conditional_selection_prob
from public.exposures x
join public.analysis_sessions a using (session_id)
cross join lateral unnest(x.coupon_ids) with ordinality as u(coupon_id, ord);

-- 반응률 ①: 「추천 목록 기준」(분모 = 목록에 들어간 카드). 가상 사용자는 이 기준만 쓴다
create or replace view public.card_response_list with (security_invoker = true) as
select i.actor_type, i.method_key, i.policy, i.rank, coalesce(i.is_explore,false) as is_explore,
       count(*)                                  as n_cards,
       count(*) filter (where e.n_view > 0)      as n_viewed,
       count(*) filter (where e.n_save > 0)      as n_saved,
       count(*) filter (where e.n_buy  > 0)      as n_bought
from public.exposure_items i
left join lateral (
  select count(*) filter (where ev.event_type = 'view')               as n_view,
         count(*) filter (where ev.event_type = 'save')               as n_save,
         count(*) filter (where ev.event_type = 'simulated_purchase') as n_buy
  from public.events ev
  where ev.request_id = i.request_id and ev.rank = i.rank
) e on true
group by 1,2,3,4,5;

-- 반응률 ②: 「실제 화면 노출 기준」(분모 = impressions). 사람 전용
create or replace view public.card_response_seen with (security_invoker = true) as
select i.method_key, i.policy, i.rank, coalesce(i.is_explore,false) as is_explore,
       count(*)                                  as n_seen,
       count(*) filter (where e.n_view > 0)      as n_viewed,
       count(*) filter (where e.n_save > 0)      as n_saved,
       count(*) filter (where e.n_buy  > 0)      as n_bought
from public.exposure_items i
join public.impressions im on im.request_id = i.request_id and im.rank = i.rank
left join lateral (
  select count(*) filter (where ev.event_type = 'view')               as n_view,
         count(*) filter (where ev.event_type = 'save')               as n_save,
         count(*) filter (where ev.event_type = 'simulated_purchase') as n_buy
  from public.events ev
  where ev.request_id = i.request_id and ev.rank = i.rank
) e on true
where i.actor_type = 'human'
group by 1,2,3,4;

-- 단계별 이탈: 시작 → 설문 → 첫 추천 → 조회 → 장바구니 → 확정 → 평가
create or replace view public.session_funnel with (security_invoker = true) as
select a.session_id, a.actor_type, a.sim_run_id, a.started_at,
       (sv.session_id is not null)                                                                              as answered_survey,
       exists (select 1 from public.exposures x where x.session_id = a.session_id)                               as saw_reco,
       exists (select 1 from public.events e where e.session_id = a.session_id and e.event_type = 'view')        as viewed,
       exists (select 1 from public.events e where e.session_id = a.session_id and e.event_type = 'simulated_select') as carted,
       (r.session_id is not null)                                                                               as confirmed,
       (f.session_id is not null)                                                                               as gave_feedback
from public.analysis_sessions a
left join public.surveys sv using (session_id)
left join public.session_results r using (session_id)
left join public.feedback f using (session_id);

-- 가상 사용자 분석: 숨은 성향 × 리포트 결과 (분석 단계에서만 조인)
create or replace view public.sim_agent_results with (security_invoker = true) as
select g.sim_run_id, g.agent_id, g.session_id, g.traits,
       r.persona_key, r.persona_provisional, r.secondary_keys, r.axes, r.n_confirmed, r.spent, r.budget, r.n_explored_unique
from public.sim_agents g
join public.synthetic_sessions s using (session_id)
left join public.session_results r using (session_id);

-- 뷰·테이블·함수 권한: 브라우저 키(anon·authenticated)로는 아무것도 못 하게
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema public from %I', r);
      execute format('revoke all on all sequences in schema public from %I', r);
      execute format('revoke execute on all functions in schema public from %I', r);
    end if;
  end loop;
end $$;

-- ---------- 적재 후 점검 SQL (SQL Editor에서 실행해 0이 나와야 정상) ----------
-- select count(*) from events e left join exposures x using (request_id) where e.request_id is not null and x.request_id is null;   -- 노출 없는 행동
-- select count(*) from events e join exposures x using (request_id) where e.session_id <> x.session_id;                          -- 다른 세션 노출을 가리킴
-- select count(*) from events e join exposures x using (request_id) where e.rank > cardinality(x.coupon_ids) or x.coupon_ids[e.rank] <> e.coupon_id; -- 순위·쿠폰 불일치
-- select count(*) from exposures x left join model_versions m using (model_version) where x.model_version is not null and m.model_version is null;
-- select r.sim_run_id, r.n_completed, count(sr.session_id) as n_results from sim_runs r join sessions s on s.sim_run_id = r.sim_run_id left join session_results sr using (session_id) group by 1,2; -- 완료 인원 대조
