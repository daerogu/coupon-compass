-- schema_v2 동작 확인: 멱등 적재, 사람/가상 분리, 뷰 집계 (psql -v ON_ERROR_STOP=1 -f)
insert into model_versions values ('v4.1-web','2012-06-18 12:00+09','W4',0.1,0.02,0,0.1,'w','c','persona-v4.2.3',null,now());
insert into sessions(session_id,actor_type,consent_research,model_version,started_at) values
 ('h1','human',true,'v4.1-web',now()), ('h2','human',false,'v4.1-web',now()), ('s1','synthetic',true,'v4.1-web',now());
update sessions set sim_run_id='run1', persona_id='food' where session_id='s1';
insert into surveys(session_id,genres,price,min_rate,region,answered_at) values ('h1','{음식}','low','50','수도권',now());
insert into exposures(request_id,session_id,method_key,policy,coupon_ids,display_share,is_explore,conditional_selection_prob,shown_at) values
 ('r1','h1','discover','W4','{a,b,c,d,e}','{.3,.25,.2,.15,.1}','{f,f,f,f,t}','{1,1,1,1,.07}',now()),
 ('r2','s1','discover','W4','{a,b,c,d,f}','{.3,.25,.2,.15,.1}','{f,f,f,f,t}','{1,1,1,1,.05}',now());
insert into events(client_event_id,session_id,client_seq,event_type,coupon_id,request_id,rank,surface,event_at) values
 ('00000000-0000-0000-0000-000000000001','h1',1,'view','e','r1',5,'ai_top5',now()),
 ('00000000-0000-0000-0000-000000000002','h1',2,'save','e','r1',5,'ai_top5',now()),
 ('00000000-0000-0000-0000-000000000003','s1',1,'view','a','r2',1,'ai_top5',now());
-- 재전송: 같은 client_event_id는 무시
insert into events(client_event_id,session_id,client_seq,event_type,coupon_id,request_id,rank,surface,event_at) values
 ('00000000-0000-0000-0000-000000000001','h1',1,'view','e','r1',5,'ai_top5',now()) on conflict (client_event_id) do nothing;
insert into session_results(session_id,confirmed_at,confirmed_ids,n_confirmed,spent,budget,discount_benefit,persona_key,persona_provisional,axes,persona_rule_version)
 values ('h1',now(),'{e}',1,3000,10000,2000,null,true,'{}','persona-v4.2.3');
insert into feedback(session_id,fit_score,insight_score,fun_score,answered_at) values ('h1',4,5,4,now());
do $$
declare n int;
begin
  select count(*) into n from events; if n<>3 then raise exception 'idempotency fail %',n; end if;
  select count(*) into n from human_sessions; if n<>1 then raise exception 'human filter fail %',n; end if;
  select n_viewed into n from card_response where rank=5 and is_explore; if n<>1 then raise exception 'card_response fail %',n; end if;
  select count(*) into n from card_response where rank=1 and n_viewed>0; if n<>0 then raise exception 'synthetic leaked %',n; end if;
  select count(*) into n from session_funnel where answered_survey and saw_reco and viewed and confirmed and gave_feedback; if n<>1 then raise exception 'funnel fail %',n; end if;
  begin insert into feedback(session_id,fit_score,answered_at) values ('h2',7,now()); raise exception 'score check fail';
  exception when check_violation then null; end;
  begin insert into sessions(session_id,actor_type,persona_id,started_at) values ('h3','human','food',now()); raise exception 'actor check fail';
  exception when check_violation then null; end;
  raise notice 'schema_v2 smoke ok';
end $$;
