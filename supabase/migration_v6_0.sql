-- Coupon Compass DB 마이그레이션 v6.0 — 실사용자 익명 기록 켜기
-- 적용 순서: schema_v2_1.sql → seed_v2_1.sql → (이 파일). 이미 v2.1을 적용한 DB에는 이 파일만 SQL Editor에서 한 번 실행한다.
-- 바뀌는 것
--  1. sessions.notice_version: 사람 세션이 어떤 안내 문구(익명 기록 안내) 아래에서 수집됐는지
--  2. events.event_type에 page_view · hub_view · benefit_filter · benefit_click · open_interest 추가(「세상의 모든 쿠폰」·실제 혜택 클릭·정식 오픈 기대 버튼)
--  3. 분석 뷰: 사람 세션은 동의 체크 없이 전부 분석 대상(actor_type='human'). 가상 사용자 조건은 그대로
--  4. 실사용자 분석 뷰 6개 추가: human_session_summary, human_kpi, persona_mix, feedback_by_persona, benefit_click_stats, human_reco_response
-- 여러 번 실행해도 결과가 같다(멱등).

begin;

-- 1. 세션 안내 버전
alter table public.sessions add column if not exists notice_version text;

-- 2. 행동 종류 확장: 기존 이름 없는 check 제약을 정의 내용으로 찾아 지우고 이름 붙여 다시 만든다
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.events'::regclass and contype = 'c'
             and (pg_get_constraintdef(oid) ilike '%simulated_purchase%' or pg_get_constraintdef(oid) ilike '%genre_filter%')
  loop
    execute format('alter table public.events drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.events add constraint events_event_type_check check (event_type in (
  'view','save','unsave','simulated_select','simulated_unselect','simulated_cancel','simulated_purchase',
  'report_view','report_export','method_open','genre_filter',
  'page_view','hub_view','benefit_filter','benefit_click','open_interest'));
alter table public.events add constraint events_coupon_required check (
  event_type in ('report_view','report_export','method_open','genre_filter','page_view','hub_view','benefit_filter','open_interest') or coupon_id is not null);
create index if not exists events_type_idx on public.events(event_type, event_at);

-- 3. 분석 뷰 다시 만들기(sessions에 열이 생겨 s.* 열 순서가 바뀌므로 지우고 새로 만든다)
drop view if exists public.sim_agent_results, public.session_funnel, public.card_response_seen, public.card_response_list,
  public.exposure_items, public.synthetic_sessions, public.human_sessions, public.analysis_sessions cascade;

-- 분석 대상 세션 (v6.0): 실사용자 전체(익명 안내 후 수집, 동의 체크 없음) + 완료된 본 실험의 가상 사용자. test는 제외
create or replace view public.analysis_sessions with (security_invoker = true) as
select s.*, r.kind as sim_kind, r.status as sim_status
from public.sessions s
left join public.sim_runs r using (sim_run_id)
where (s.actor_type = 'human')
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


-- 4. 실사용자 분석 뷰 (v6.0)
-- 4-1. 사람 세션 1개 = 1행: 어디서 들어와 어디까지 갔고, 어떤 유형이 나왔고, 평가는 어땠나
create or replace view public.human_session_summary with (security_invoker = true) as
select a.session_id, a.started_at, a.last_seen_at, a.device_class, a.entry_page, a.budget, a.survey_skipped,
       (sv.session_id is not null) as answered_survey, sv.genres as survey_genres, sv.priority as survey_priority,
       (select count(*) from public.exposures x where x.session_id = a.session_id)                                       as n_reco_lists,
       (select count(*) from public.events e where e.session_id = a.session_id and e.event_type = 'view')                 as n_views,
       (select count(*) from public.events e where e.session_id = a.session_id and e.event_type = 'save')                 as n_saves,
       (select count(*) from public.events e where e.session_id = a.session_id and e.event_type = 'simulated_select')     as n_carted,
       (select count(*) from public.events e where e.session_id = a.session_id and e.event_type = 'view' and e.surface = 'ai_top5') as n_views_from_ai,
       (r.session_id is not null) as confirmed, r.n_confirmed, r.spent, r.discount_benefit,
       r.persona_key, r.persona_provisional, r.secondary_keys, r.axes,
       f.fit_score, f.insight_score, f.fun_score, f.comment,
       exists (select 1 from public.events e where e.session_id = a.session_id and e.event_type = 'hub_view')            as visited_hub,
       (select count(*) from public.events e where e.session_id = a.session_id and e.event_type = 'benefit_click')        as n_benefit_clicks,
       exists (select 1 from public.events e where e.session_id = a.session_id and e.event_type = 'open_interest')       as open_interest
from public.human_sessions a
left join public.surveys sv using (session_id)
left join public.session_results r using (session_id)
left join public.feedback f using (session_id);

-- 4-2. 한 줄 요약(보고서 5.4 파일럿 표에 그대로 옮길 숫자)
create or replace view public.human_kpi with (security_invoker = true) as
select count(*)                                                     as sessions,
       count(*) filter (where answered_survey)                      as answered_survey,
       count(*) filter (where n_reco_lists > 0)                     as saw_reco,
       count(*) filter (where n_views > 0)                          as viewed,
       count(*) filter (where n_carted > 0)                         as carted,
       count(*) filter (where confirmed)                            as confirmed,
       round(100.0 * count(*) filter (where confirmed) / nullif(count(*) filter (where n_reco_lists > 0), 0), 1) as completion_pct,
       count(*) filter (where confirmed and not persona_provisional) as typed,
       count(*) filter (where fit_score is not null)                as feedback_n,
       round(avg(fit_score), 2)                                     as fit_avg,
       round(avg(insight_score), 2)                                 as insight_avg,
       round(avg(fun_score), 2)                                     as fun_avg,
       count(*) filter (where visited_hub)                          as visited_hub,
       count(*) filter (where n_benefit_clicks > 0)                 as clicked_benefit,
       count(*) filter (where open_interest)                        as open_interest,
       count(*) filter (where device_class = 'mobile')              as mobile
from public.human_session_summary;

-- 4-3. 유형 분포: 실사용자 vs 가상 사용자
create or replace view public.persona_mix with (security_invoker = true) as
select a.actor_type, r.persona_key, r.persona_provisional, count(*) as n,
       round(100.0 * count(*) / sum(count(*)) over (partition by a.actor_type), 1) as pct
from public.session_results r
join public.analysis_sessions a using (session_id)
group by 1, 2, 3;

-- 4-4. 유형별 체험 평가(사람)
create or replace view public.feedback_by_persona with (security_invoker = true) as
select persona_key, count(*) as n, round(avg(fit_score), 2) as fit_avg, round(avg(insight_score), 2) as insight_avg, round(avg(fun_score), 2) as fun_avg
from public.human_session_summary
where fit_score is not null or insight_score is not null or fun_score is not null
group by 1;

-- 4-5. 실제 혜택 클릭(세상의 모든 쿠폰·리포트 하단). props.persona = 클릭 당시 선택돼 있던 성향, props.match = 그 혜택이 성향 추천 목록이었는지
create or replace view public.benefit_click_stats with (security_invoker = true) as
select e.coupon_id as benefit_id, e.props->>'brand' as brand, e.surface, e.props->>'persona' as persona_filter,
       coalesce((e.props->>'match')::boolean, false) as matched_persona,
       count(*) as n_clicks, count(distinct e.session_id) as n_sessions
from public.events e
join public.human_sessions a using (session_id)
where e.event_type = 'benefit_click'
group by 1, 2, 3, 4, 5;

-- 4-6. 사람의 추천 반응: 고정 칸(1~4위) vs 탐색 칸, 목록 기준 반응률
create or replace view public.human_reco_response with (security_invoker = true) as
select method_key, policy, is_explore, sum(n_cards) as n_cards, sum(n_viewed) as n_viewed, sum(n_saved) as n_saved, sum(n_bought) as n_bought,
       round(100.0 * sum(n_viewed) / nullif(sum(n_cards), 0), 2) as view_pct,
       round(100.0 * sum(n_bought) / nullif(sum(n_cards), 0), 2) as buy_pct
from public.card_response_list
where actor_type = 'human'
group by 1, 2, 3;

-- 5. 권한: 브라우저 키(anon·authenticated)로는 아무것도 못 하게(새 뷰 포함)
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

commit;

-- ---------- 실사용자 적재 후 확인 (SQL Editor) ----------
-- select * from human_kpi;                                   -- 파일럿 요약 한 줄
-- select * from human_session_summary order by started_at desc limit 50;
-- select * from persona_mix order by actor_type, n desc;     -- 실사용자 vs 가상 사용자 유형 분포
-- select * from benefit_click_stats order by n_clicks desc;  -- 어떤 실제 혜택이 눌렸나
-- select open_interest, visited_hub from human_kpi;            -- 「정식 오픈이 기대돼요」를 누른 세션 수
-- select * from human_reco_response;                         -- 고정 칸 vs 탐색 칸 반응
-- select count(*) from events e left join exposures x using (request_id) where e.request_id is not null and x.request_id is null;  -- 0이어야 정상
