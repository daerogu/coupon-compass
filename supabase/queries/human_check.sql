-- 실사용자 현황 한 번에 보기 (Supabase SQL Editor에서 실행 → 결과 셀 1개를 복사)
with fx as (   -- 세션별 첫 AI 추천 목록
  select distinct on (x.session_id) x.session_id, x.coupon_ids, x.mode
  from public.exposures x join public.human_sessions h using (session_id)
  where x.method_key = 'discover' order by x.session_id, x.shown_at
), cat as (select distinct coupon_id, genre from public.catalog_items),
first_reco as (
  select h.client_version, fx.session_id,
         (select count(*) from unnest(fx.coupon_ids) c join cat on cat.coupon_id = c where cat.genre = any(sv.genres)) as n_survey_genre
  from fx join public.human_sessions h using (session_id) join public.surveys sv using (session_id)
  where cardinality(sv.genres) > 0
)
select json_build_object(
  'kpi',        (select row_to_json(k) from public.human_kpi k),
  'by_version', (select json_agg(t) from (select h.client_version, count(*) as sessions,
                   count(*) filter (where s.confirmed) as confirmed, count(*) filter (where s.fit_score is not null) as feedback
                 from public.human_sessions h join public.human_session_summary s using (session_id) group by 1 order by 1) t),
  'first_reco_survey_genre', (select json_agg(t) from (select client_version, count(*) as n,
                   round(avg(n_survey_genre) / 5, 3) as share, count(*) filter (where n_survey_genre = 0) as none
                 from first_reco group by 1 order by 1) t),
  'persona',    (select json_agg(t) from (select persona_key, persona_provisional, n, pct from public.persona_mix where actor_type = 'human' order by n desc) t),
  'feedback_by_persona', (select json_agg(f) from public.feedback_by_persona f),
  'reco_response', (select json_agg(r) from public.human_reco_response r),
  'per_session', (select json_agg(t) from (select left(session_id, 8) as sid, started_at::date as day, device_class, answered_survey, survey_genres,
                   n_views, n_saves, n_carted, confirmed, n_confirmed, persona_key, persona_provisional, fit_score, insight_score, fun_score,
                   comment, n_benefit_clicks, open_interest
                 from public.human_session_summary order by started_at) t)
) as result;
