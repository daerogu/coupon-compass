-- schema_v2_1 동작 확인 (seed_v2_1.sql 적용 후): psql -v ON_ERROR_STOP=1 -f
begin;
insert into sim_runs(sim_run_id,kind,simulator_version,utility_version,seed,n_target,model_version,started_at)
  values ('t-main','main','sim-1.0','U1',1,2,'v4.1-web',now()), ('t-smoke','smoke','sim-1.0','U1',1,1,'v4.1-web',now());
insert into sessions(session_id,actor_type,sim_run_id,model_version,budget,started_at) values
  ('s1','synthetic','t-main','v4.1-web',10000,now()), ('s2','synthetic','t-smoke','v4.1-web',10000,now());
insert into sessions(session_id,actor_type,consent_research,model_version,started_at) values ('h1','human',true,'v4.1-web',now());
insert into sim_agents(agent_id,sim_run_id,session_id,traits) values ('a1','t-main','s1','{"price_sensitivity":0.8}'), ('a2','t-smoke','s2','{}');
insert into exposures(request_id,session_id,method_key,policy,n_behavior,coupon_ids,display_share,base_softmax_prob,conditional_selection_prob,is_explore,shown_at) values
 ('r1','s1','discover','W4',0,'{a,b,c,d,e}','{.3,.25,.2,.15,.1}','{.3,.2,.1,.05,.01}','{1,1,1,1,.07}','{f,f,f,f,t}',now()),
 ('r2','h1','discover','W4',0,'{a,b,c,d,e}','{.3,.25,.2,.15,.1}',null,'{1,1,1,1,.07}','{f,f,f,f,t}',now());
insert into events(client_event_id,session_id,client_seq,event_type,coupon_id,request_id,rank,surface,event_at) values
 ('00000000-0000-0000-0000-000000000001','s1',1,'view','e','r1',5,'ai_top5',now()),
 ('00000000-0000-0000-0000-000000000002','s1',2,'simulated_purchase','e','r1',5,'cart',now()),
 ('00000000-0000-0000-0000-000000000003','h1',1,'view','a','r2',1,'ai_top5',now());
insert into events(client_event_id,session_id,client_seq,event_type,coupon_id,request_id,rank,surface,event_at) values
 ('00000000-0000-0000-0000-000000000001','s1',1,'view','e','r1',5,'ai_top5',now()) on conflict (client_event_id) do nothing;
insert into session_results(session_id,confirmed_at,confirmed_ids,n_confirmed,spent,budget,discount_benefit,persona_key,persona_provisional,axes,persona_rule_version)
 values ('s1',now(),'{e}',1,3000,10000,2000,'balanced',true,'{}','persona-v4.2.4');
update sim_runs set status='completed', n_completed=1 where sim_run_id in ('t-main','t-smoke');
do $$
declare n int;
begin
  select count(*) into n from events; if n<>3 then raise exception 'idempotency fail %',n; end if;
  select count(*) into n from synthetic_sessions; if n<>1 then raise exception 'synthetic view should only hold completed main run: %',n; end if;
  select count(*) into n from human_sessions; if n<>1 then raise exception 'human view fail %',n; end if;
  select n_viewed into n from card_response_list where actor_type='synthetic' and rank=5 and is_explore; if n<>1 then raise exception 'list response fail %',n; end if;
  select count(*) into n from card_response_seen; if n<>0 then raise exception 'seen should be empty without impressions %',n; end if;
  select count(*) into n from sim_agent_results where persona_key='balanced'; if n<>1 then raise exception 'agent join fail %',n; end if;
  -- 위반 사례들
  begin insert into sessions(session_id,actor_type,started_at) values ('x1','synthetic',now()); raise exception 'synthetic without run passed';
  exception when check_violation then null; end;
  begin insert into sessions(session_id,actor_type,sim_run_id,started_at) values ('x2','human','t-main',now()); raise exception 'human with run passed';
  exception when check_violation then null; end;
  begin insert into sim_agents(agent_id,sim_run_id,session_id,traits) values ('a3','t-smoke','s1','{}'); raise exception 'run mismatch passed';
  exception when foreign_key_violation or unique_violation then null; end;
  begin insert into exposures(request_id,session_id,method_key,coupon_ids,base_softmax_prob,shown_at) values ('r3','s1','discover','{a,b}','{.5}',now()); raise exception 'len check passed';
  exception when check_violation then null; end;
  begin insert into exposures(request_id,session_id,method_key,coupon_ids,conditional_selection_prob,shown_at) values ('r4','s1','discover','{a,b}','{1,1.4}',now()); raise exception 'range check passed';
  exception when check_violation then null; end;
  begin insert into exposures(request_id,session_id,method_key,coupon_ids,shown_at) values ('r5','s1','discover','{a,a}',now()); raise exception 'dupe check passed';
  exception when check_violation then null; end;
  begin insert into feedback(session_id,fit_score,answered_at) values ('s1',4,now()); raise exception 'synthetic feedback passed';
  exception when check_violation then null; end;
  begin insert into session_results(session_id,confirmed_at,confirmed_ids,n_confirmed,spent,budget,discount_benefit,persona_provisional,axes,persona_rule_version)
    values ('s2',now(),'{a,b}',1,0,10000,0,true,'{}','v'); raise exception 'count check passed';
  exception when check_violation then null; end;
  begin insert into events(client_event_id,session_id,client_seq,event_type,coupon_id,request_id,event_at) values ('00000000-0000-0000-0000-000000000009','s1',9,'view','a','r1',now()); raise exception 'rank pair passed';
  exception when check_violation then null; end;
  insert into feedback(session_id,fit_score,answered_at) values ('h1',5,now());
  raise notice 'schema_v2_1 smoke ok';
end $$;
rollback;
