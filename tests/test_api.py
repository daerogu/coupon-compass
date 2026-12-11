import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'apps', 'api'))
os.chdir(os.path.join(os.path.dirname(__file__), '..', 'apps', 'api'))
from fastapi.testclient import TestClient
from main import app, ENGINE

c = TestClient(app)

def test_health():
    r = c.get('/health').json(); assert r['ok'] and r['catalog'] == 225 and r['logging'] is False

def test_recommend_cold_and_warm():
    r = c.post('/recommendations', json={'survey': {'genres': ['음식'], 'price': 'low', 'rate': '50', 'region': '수도권'}, 'events': []}).json()
    assert r['mode'] == 'k0_blend' and len(r['items']) == 5
    first = r['items'][0]['coupon_id']
    r2 = c.post('/recommendations', json={'events': [{'event_type': 'view', 'coupon_id': first}]}).json()
    assert r2['mode'].startswith('mlp') and first not in [i['coupon_id'] for i in r2['items']]  # 본 쿠폰은 Top-5에서 제외

import uuid
UID = lambda: str(uuid.uuid4())
EV = lambda **k: {'client_event_id': UID(), 'session_id': 's', 'client_seq': 1, 'event_type': 'view', 'coupon_id': 'c', 'event_at': '2026-12-09T00:00:00Z', **k}

def test_writes_need_simulator_key(monkeypatch):
    import main
    monkeypatch.setattr(main, 'SIM_API_KEY', 'k')
    assert c.post('/events', json=EV()).status_code == 401                                   # 키 없음: 사람 로그 거부
    assert c.post('/events', json=EV(), headers={'X-Sim-Key': 'x'}).status_code == 401       # 틀린 키
    assert c.post('/events', json=EV(), headers={'X-Sim-Key': 'k'}).json() == {'stored': 0}  # DB 미설정이면 0
    assert c.post('/feedback', json={}).status_code == 403

def test_event_contract_keeps_linkage_and_batch(monkeypatch):
    import main
    monkeypatch.setattr(main, 'SIM_API_KEY', 'k')
    seen = {}
    async def fake_write(table, rows, on_conflict, merge):
        seen[table] = (rows, on_conflict, merge); return len(rows)
    monkeypatch.setattr(main, '_write', fake_write)
    r = c.post('/events', json=[EV(request_id='r', rank=2, surface='ai_top5'), EV(client_seq=2)], headers={'X-Sim-Key': 'k'})
    assert r.json() == {'stored': 2}
    rows, oc, merge = seen['events']
    assert rows[0]['request_id'] == 'r' and rows[0]['rank'] == 2 and rows[0]['surface'] == 'ai_top5' and oc == 'client_event_id' and merge is False
    # 세션: actor_type은 서버가 synthetic으로 정하고, 숨은 성향은 sim_agents로만 간다
    c.post('/sessions', json={'session_id': 'sim-000001', 'sim_run_id': 'run', 'started_at': '2026-12-09T00:00:00Z', 'agent_id': 'a1', 'traits': {'x': 1}}, headers={'X-Sim-Key': 'k'})
    assert seen['sessions'][0][0]['actor_type'] == 'synthetic' and 'traits' not in seen['sessions'][0][0] and seen['sim_agents'][0][0]['traits'] == {'x': 1}

def test_validation_rejects_bad_rows(monkeypatch):
    import main
    monkeypatch.setattr(main, 'SIM_API_KEY', 'k'); H = {'X-Sim-Key': 'k'}
    X = {'request_id': 'r', 'session_id': 's', 'method_key': 'discover', 'coupon_ids': ['a', 'b'], 'shown_at': '2026-12-09T00:00:00Z'}
    assert c.post('/exposures', json={**X, 'base_softmax_prob': [0.5]}, headers=H).status_code == 422
    assert c.post('/exposures', json={**X, 'conditional_selection_prob': [1, 1.4]}, headers=H).status_code == 422
    assert c.post('/exposures', json={**X, 'coupon_ids': ['a', 'a']}, headers=H).status_code == 422
    assert c.post('/events', json=EV(request_id='r'), headers=H).status_code == 422            # rank 없이 request_id
    R = {'session_id': 's', 'confirmed_at': 'now', 'confirmed_ids': ['a'], 'spent': 20000, 'budget': 10000, 'discount_benefit': 0,
         'persona_provisional': True, 'axes': {}, 'persona_rule_version': 'v'}
    assert c.post('/session_results', json=R, headers=H).status_code == 422


def test_resave_counts_once():
    # v4.5.2: 저장 → 해제 → 재저장이어도 추천 입력에는 최근 save 1건만
    from main import _to_engine, Event
    ev = [Event(event_type='save', coupon_id='a'), Event(event_type='unsave', coupon_id='a'), Event(event_type='save', coupon_id='a'),
          Event(event_type='save', coupon_id='b'), Event(event_type='unsave', coupon_id='b'), Event(event_type='view', coupon_id='b')]
    out = _to_engine(ev, ['a'])
    assert [(e['event_type'], e['coupon_id']) for e in out] == [('save', 'a'), ('view', 'b')]


# ---------------- v6.0 실사용자 익명 기록 ----------------
HB = lambda **k: {'sessions': [{'session_id': 'web-abc123-x1y2', 'started_at': '2026-12-10T00:00:00Z', 'device_class': 'mobile', 'entry_page': 'experience'}], **k}

def test_human_batch_off_by_default(monkeypatch):
    import main
    monkeypatch.setattr(main, 'HUMAN_LOGS', False)
    assert c.post('/human/batch', json=HB()).status_code == 403

def test_human_batch_writes_in_order_as_human(monkeypatch):
    import main
    monkeypatch.setattr(main, 'HUMAN_LOGS', True)
    order = []
    async def fake_write(table, rows, on_conflict, merge):
        if rows: order.append((table, rows))
        return len(rows)
    monkeypatch.setattr(main, '_write', fake_write)
    sid = 'web-abc123-x1y2'
    body = HB(surveys=[{'session_id': sid, 'genres': ['음식'], 'price': 'low', 'min_rate': '50', 'region': 'any', 'answered_at': '2026-12-10T00:00:01Z'}],
              exposures=[{'request_id': 'r-1', 'session_id': sid, 'method_key': 'discover', 'coupon_ids': ['a', 'b'], 'shown_at': '2026-12-10T00:00:02Z'}],
              events=[EV(session_id=sid, request_id='r-1', rank=1, surface='ai_top5'),
                      EV(session_id=sid, client_seq=2, event_type='hub_view', coupon_id=None),
                      EV(session_id=sid, client_seq=3, event_type='benefit_click', coupon_id='rb-01', surface='hub', props={'persona': 'smart', 'match': True}),
                      EV(session_id=sid, client_seq=4, event_type='open_interest', coupon_id=None, surface='hub', props={'persona': 'smart'})],
              feedback=[{'session_id': sid, 'fit_score': 4, 'insight_score': 5, 'fun_score': 4, 'answered_at': '2026-12-10T00:05:00Z'}])
    r = c.post('/human/batch', json=body)
    assert r.status_code == 202 and r.json()['stored'] == 1 + 1 + 1 + 4 + 1
    assert [t for t, _ in order] == ['sessions', 'surveys', 'exposures', 'events', 'feedback']   # 부모 먼저
    s = order[0][1][0]
    assert s['actor_type'] == 'human' and s['sim_run_id'] is None and s['notice_version'] == 'notice-v6.0'

def test_human_batch_rejects_foreign_rows(monkeypatch):
    import main
    monkeypatch.setattr(main, 'HUMAN_LOGS', True)
    assert c.post('/human/batch', json=HB(events=[EV(session_id='web-other-zz')])).status_code == 422       # 배치에 없는 세션
    assert c.post('/human/batch', json={'sessions': [{'session_id': 'sim-0001', 'started_at': 'x'}]}).status_code == 422  # 사람 세션 형식 아님
    assert c.post('/human/batch', json=HB(events=[EV(session_id='web-abc123-x1y2', event_type='benefit_click', coupon_id=None)])).status_code == 422
    assert c.post('/human/batch', json=HB(feedback=[{'session_id': 'web-abc123-x1y2', 'fit_score': 9, 'answered_at': 'x'}])).status_code == 422

def test_human_batch_rate_limited_per_ip(monkeypatch):
    import main
    monkeypatch.setattr(main, 'HUMAN_LOGS', True); monkeypatch.setattr(main, 'HUMAN_RATE', 2); main._hits.clear()
    async def fake_write(table, rows, on_conflict, merge): return len(rows)
    monkeypatch.setattr(main, '_write', fake_write)
    h = {'x-forwarded-for': '203.0.113.9'}
    codes = [c.post('/human/batch', json=HB(), headers=h).status_code for _ in range(3)]
    assert codes[-1] == 429 and codes[0] != 429
    assert c.post('/human/batch', json=HB(), headers={'x-forwarded-for': '198.51.100.7'}).status_code != 429   # 다른 IP는 영향 없음
    main._hits.clear()

def test_supabase_url_and_headers(monkeypatch):
    import importlib, main
    monkeypatch.setenv('SUPABASE_URL', 'https://abc.supabase.co/rest/v1/')
    monkeypatch.setenv('SUPABASE_SERVICE_ROLE_KEY', 'sb_secret_x')
    m = importlib.reload(main)
    assert m.SUPABASE_URL == 'https://abc.supabase.co'
    h = m._sb_headers('return=minimal')
    assert h['apikey'] == 'sb_secret_x' and 'Authorization' not in h          # 새 키는 apikey 헤더만
    monkeypatch.setenv('SUPABASE_SERVICE_ROLE_KEY', 'eyJhbGciOi.legacy.jwt')
    m = importlib.reload(main)
    assert m._sb_headers('x')['Authorization'] == 'Bearer eyJhbGciOi.legacy.jwt'   # 예전 JWT 키는 두 헤더 모두
    monkeypatch.delenv('SUPABASE_URL'); monkeypatch.delenv('SUPABASE_SERVICE_ROLE_KEY')
    importlib.reload(main)
