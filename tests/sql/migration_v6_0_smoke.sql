-- migration_v6_0 동작 확인 (schema_v2_1 → seed → migration_v6_0 적용 후): psql -v ON_ERROR_STOP=1 -f
begin;
insert into sessions(session_id,actor_type,model_version,notice_version,device_class,entry_page,budget,started_at) values
  ('web-a-1','human','v4.1-web','notice-v6.0','mobile','experience',10000,now()), ('web-b-2','human','v4.1-web','notice-v6.0','desktop','coupons',null,now()),
  ('t-1','test','v4.1-web',null,'desktop','experience',10000,now());
insert into surveys(session_id,genres,price,min_rate,region,priority,answered_at) values ('web-a-1','{음식}','low','50','any','price',now());
insert into exposures(request_id,session_id,method_key,policy,n_behavior,coupon_ids,is_explore,shown_at) values
  ('r-a1','web-a-1','discover','W4',0,'{a,b,c,d,e}','{f,f,f,f,t}',now());
insert into events(client_event_id,session_id,client_seq,event_type,coupon_id,request_id,rank,surface,props,event_at) values
  ('00000000-0000-0000-0000-0000000000a1','web-a-1',1,'view','e','r-a1',5,'ai_top5','{}',now()),
  ('00000000-0000-0000-0000-0000000000a2','web-a-1',2,'simulated_purchase','e','r-a1',5,'cart','{}',now()),
  ('00000000-0000-0000-0000-0000000000a3','web-a-1',3,'report_view',null,null,null,'report','{}',now()),
  ('00000000-0000-0000-0000-0000000000a4','web-a-1',4,'benefit_click','rb21',null,null,'report','{"brand":"T 우주패스","persona":"focus","match":true}',now()),
  ('00000000-0000-0000-0000-0000000000b1','web-b-2',1,'hub_view',null,null,null,'hub','{}',now()),
  ('00000000-0000-0000-0000-0000000000b2','web-b-2',2,'benefit_click','rb09',null,null,'hub','{"brand":"피자헛","persona":"smart","match":true}',now()),
  ('00000000-0000-0000-0000-0000000000b3','web-b-2',3,'open_interest',null,null,null,'hub','{"persona":"smart"}',now());
insert into session_results(session_id,confirmed_at,confirmed_ids,n_confirmed,spent,budget,discount_benefit,persona_key,persona_provisional,axes,persona_rule_version)
  values ('web-a-1',now(),'{e}',1,3000,10000,2000,'focus',false,'{}','persona-v4.2.4');
insert into feedback(session_id,fit_score,insight_score,fun_score,comment,answered_at) values ('web-a-1',4,5,3,'좋아요',now());
do $$
declare n int; r record;
begin
  select count(*) into n from human_sessions; if n<>2 then raise exception 'human sessions (no consent needed, test excluded) %',n; end if;
  select * into r from human_kpi;
  if r.sessions<>2 or r.confirmed<>1 or r.feedback_n<>1 or r.visited_hub<>1 or r.clicked_benefit<>2 or r.open_interest<>1 then raise exception 'human_kpi %',r; end if;
  select sum(n_clicks) into n from benefit_click_stats where matched_persona; if n<>2 then raise exception 'benefit clicks %',n; end if;
  select pm.n into n from persona_mix pm where pm.actor_type='human' and pm.persona_key='focus'; if n<>1 then raise exception 'persona_mix %',n; end if;
  select n_bought into n from human_reco_response where is_explore; if n<>1 then raise exception 'explore slot response %',n; end if;
  -- 위반: 쿠폰 없는 benefit_click, 알 수 없는 행동 종류
  begin insert into events(client_event_id,session_id,client_seq,event_type,event_at) values ('00000000-0000-0000-0000-0000000000c1','web-b-2',13,'benefit_click',now());
        raise exception 'benefit_click without coupon accepted'; exception when check_violation then null; end;
  begin insert into events(client_event_id,session_id,client_seq,event_type,event_at) values ('00000000-0000-0000-0000-0000000000c2','web-b-2',14,'hack',now());
        raise exception 'unknown event accepted'; exception when check_violation then null; end;
  raise notice 'migration_v6_0 smoke ok';
end $$;
rollback;
