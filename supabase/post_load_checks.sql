-- 적재 후 점검 (SQL Editor에서 실행). 위쪽 표의 problem 열이 모두 0이어야 정상
select 'events: 노출 없는 request_id' as check, count(*) as problem from events e left join exposures x using (request_id) where e.request_id is not null and x.request_id is null
union all select 'events: 다른 세션의 노출을 가리킴', count(*) from events e join exposures x using (request_id) where e.session_id <> x.session_id
union all select 'events: 순위·쿠폰 불일치', count(*) from events e join exposures x using (request_id) where e.rank > cardinality(x.coupon_ids) or x.coupon_ids[e.rank] <> e.coupon_id
union all select 'events: 카탈로그에 없는 쿠폰', count(*) from events e left join catalog_items c on c.coupon_id = e.coupon_id where e.coupon_id is not null and c.coupon_id is null
union all select 'exposures: 모델 버전 누락', count(*) from exposures where model_version is null
union all select 'sessions(synthetic): 숨은 성향 누락', count(*) from sessions s left join sim_agents a using (session_id) where s.actor_type='synthetic' and a.session_id is null
union all select 'results: 확정 수와 구매 이벤트 불일치', count(*) from session_results r where r.n_confirmed <> (select count(distinct coupon_id) from events e where e.session_id=r.session_id and e.event_type='simulated_purchase')
union all select 'results: 금액 불일치', count(*) from session_results r where r.spent <> (select coalesce(sum(c.disc_price),0) from unnest(r.confirmed_ids) u(id) join catalog_items c on c.coupon_id=u.id)
union all select 'sessions: 사람 세션(이번 배포는 0이어야 함)', count(*) from sessions where actor_type='human'
union all select 'feedback: 행 수(이번 배포는 0)', count(*) from feedback;

-- 실행별 적재 현황
select r.sim_run_id, r.kind, r.status, r.n_target, r.n_completed,
       count(distinct s.session_id) as n_sessions, count(distinct sr.session_id) as n_results,
       (select count(*) from exposures x join sessions s2 using (session_id) where s2.sim_run_id=r.sim_run_id) as n_exposures,
       (select count(*) from events e join sessions s3 using (session_id) where s3.sim_run_id=r.sim_run_id) as n_events
from sim_runs r left join sessions s on s.sim_run_id=r.sim_run_id left join session_results sr on sr.session_id=s.session_id
group by 1,2,3,4,5 order by r.started_at;
