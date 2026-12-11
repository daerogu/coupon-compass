"""Coupon Compass 추천 API v6.0 (Render 배포용, 웹 v6.0).
- GET  /health, /catalog
- POST /recommendations : AI 맞춤 추천 (Feature-MLP, apps/web/assets/js/engine.js와 같은 계산)
- 적재(schema_v2_1.sql + migration_v6_0.sql)
  ① 가상 사용자 시뮬레이터: POST /sim_runs → /sessions → /surveys → /exposures → /events → /session_results, POST /sim_runs/{id}/finish
     · X-Sim-Key 헤더가 SIM_API_KEY와 같아야 받는다(401). actor_type은 서버가 'synthetic'으로 정한다.
  ② 실사용자(v6.0): POST /human/batch {sessions, surveys, exposures, events, results, feedback}
     · HUMAN_LOGS=true일 때만 받는다(아니면 403). actor_type은 서버가 'human'으로 정한다. 키는 받지 않는다(익명).
     · 같은 IP에서 1분에 HUMAN_RATE_PER_MIN(기본 60)번까지만 받는다(넘으면 429). IP는 저장하지 않는다.
     · session_id는 'web-'로 시작해야 하고, 배치 안의 모든 행은 배치에 들어 있는 세션에 속해야 한다.
  · 같은 request_id·client_event_id를 다시 보내도 한 번만 저장(멱등).
  · DB 환경변수가 없으면 저장하지 않고 {'stored': 0}을 돌려준다(로컬 테스트용).
환경변수: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SIM_API_KEY, HUMAN_LOGS, HUMAN_RATE_PER_MIN, ALLOWED_ORIGINS, MODEL_VERSION(기본 v4.1-web)
"""
import os, hmac, time, datetime as dt
from collections import defaultdict, deque
from typing import Optional, List, Union, Literal, Any, Dict
import httpx
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, model_validator
from scorer import Engine

HERE = os.path.dirname(__file__)
ENGINE = Engine(os.path.join(HERE, 'model_web.json'))
SUPABASE_URL = os.getenv('SUPABASE_URL', '').strip().rstrip('/').removesuffix('/rest/v1').rstrip('/')   # 끝에 /rest/v1이 붙어 있어도 프로젝트 주소만 쓴다
SUPABASE_KEY = os.getenv('SUPABASE_SERVICE_ROLE_KEY', '').strip()

def _sb_headers(prefer: str) -> dict:
    """새 키(sb_secret_…)는 JWT가 아니라 apikey 헤더로만 보낸다. 예전 service_role 키(JWT)는 Authorization에도 같은 값을 넣는다."""
    h = {'apikey': SUPABASE_KEY, 'Prefer': prefer}
    if not SUPABASE_KEY.startswith('sb_'): h['Authorization'] = f'Bearer {SUPABASE_KEY}'
    return h
SIM_API_KEY = os.getenv('SIM_API_KEY', '')
HUMAN_LOGS = os.getenv('HUMAN_LOGS', '').lower() in ('1', 'true', 'yes')
HUMAN_RATE = int(os.getenv('HUMAN_RATE_PER_MIN', '60'))   # v6.0: 같은 IP에서 1분에 받는 /human/batch 요청 수(메모리 기준, 서버 1대 가정)
_hits: Dict[str, deque] = defaultdict(deque)

def _rate_ok(ip: str) -> bool:
    """간단한 1분 창 제한. IP는 이 판단에만 쓰고 저장하지 않는다."""
    t = time.monotonic(); q = _hits[ip]
    while q and t - q[0] > 60: q.popleft()
    if len(q) >= HUMAN_RATE: return False
    q.append(t)
    if len(_hits) > 5000:                       # 오래된 IP 정리
        for k in [k for k, v in _hits.items() if not v or t - v[-1] > 60]: _hits.pop(k, None)
    return True
NOTICE_VERSION = 'notice-v6.0'
MODEL_VERSION = os.getenv('MODEL_VERSION', 'v4.1-web')
ORIGINS = [o.strip() for o in os.getenv('ALLOWED_ORIGINS', '*').split(',') if o.strip()]

app = FastAPI(title='Coupon Compass API', version='6.0 · model ' + ENGINE.M['version'])
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=['GET', 'POST'], allow_headers=['*'])

# ---------------- 추천 ----------------
class Survey(BaseModel):
    genres: List[str] = []
    price: str = 'any'
    rate: str = 'any'
    region: str = 'any'
    priority: Optional[str] = None

class Event(BaseModel):
    session_id: Optional[str] = None
    event_type: str
    coupon_id: Optional[str] = None
    event_at: Optional[str] = None
    source: Optional[str] = None
    request_id: Optional[str] = None      # 어떤 추천 목록의
    rank: Optional[int] = None            # 몇 번째 카드에서
    surface: Optional[str] = None         # 어느 화면 영역에서
    after_confirm: Optional[bool] = None
    origin_surface: Optional[str] = None
    client_event_id: Optional[str] = None # v2.1 멱등 키(UUID)
    client_seq: Optional[int] = None      # v2.1 세션 안 순서
    props: Dict[str, Any] = {}

class RecRequest(BaseModel):
    session_id: Optional[str] = None
    survey: Optional[Survey] = None
    events: List[Event] = []
    saved: List[str] = []
    k: int = Field(5, ge=1, le=50)

def _hours_ago(ts: Optional[str]) -> float:
    if not ts: return 0.0
    t = dt.datetime.fromisoformat(ts.replace('Z', '+00:00'))
    return max((dt.datetime.now(dt.timezone.utc) - t).total_seconds() / 3600, 0.0)

def _to_engine(events: List[Event], saved: List[str]):
    # 저장은 지금 저장 중인 쿠폰의 가장 최근 save 1건만 반영 (해제 후 재저장 시 중복 방지)
    s = set(saved)
    last = {e.coupon_id: i for i, e in enumerate(events) if e.event_type == 'save' and e.coupon_id in s}
    return [{'event_type': e.event_type, 'coupon_id': e.coupon_id, 'hours_ago': _hours_ago(e.event_at)}
            for i, e in enumerate(events)
            if e.event_type == 'view' or (e.event_type == 'save' and last.get(e.coupon_id) == i)]

@app.get('/health')
def health():
    return {'ok': True, 'model': 'Feature-MLP', 'version': ENGINE.M['version'], 'model_version': MODEL_VERSION,
            'snapshot': ENGINE.M['snapshot'], 'catalog': ENGINE.n, 'logging': bool(SUPABASE_URL and SUPABASE_KEY),
            'simulator_writes': bool(SIM_API_KEY), 'human_logs': HUMAN_LOGS, 'api': '6.1'}

@app.get('/catalog')
def catalog():
    keep = ['id', 'title', 'genre', 'capsule', 'price', 'disc', 'rate', 'dispFrom', 'dispEnd', 'vFrom', 'vEnd', 'region', 'region_kr', 'pop', 'pband', 'is_new']
    return [{k: c[k] for k in keep} for c in ENGINE.M['catalog']]

@app.post('/recommendations')
def recommendations(req: RecRequest):
    sv = req.survey.model_dump() if req.survey else None
    r = ENGINE.recommend(sv, _to_engine(req.events, req.saved), k=req.k)
    return {'method_key': 'discover', 'model': 'Feature-MLP', **r}

# ---------------- 적재 ----------------
def _auth(key: Optional[str]):
    if not SIM_API_KEY or not key or not hmac.compare_digest(key, SIM_API_KEY):
        raise HTTPException(401, 'simulator key required (human logging is disabled in this deployment)')

async def _write(table: str, rows: List[dict], on_conflict: str, merge: bool) -> int:
    """Supabase REST upsert. merge=False면 같은 키는 무시(멱등), True면 덮어씀."""
    if not rows or not (SUPABASE_URL and SUPABASE_KEY): return 0
    pref = ('resolution=merge-duplicates' if merge else 'resolution=ignore-duplicates') + ',return=minimal'
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(f'{SUPABASE_URL}/rest/v1/{table}?on_conflict={on_conflict}', json=rows,
                         headers=_sb_headers(pref))
    if r.status_code >= 300:
        raise HTTPException(502 if r.status_code >= 500 else 422, f'{table}: {r.text[:300]}')
    return len(rows)

async def _patch(table: str, match: str, row: dict) -> int:
    if not (SUPABASE_URL and SUPABASE_KEY): return 0
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.patch(f'{SUPABASE_URL}/rest/v1/{table}?{match}', json=row,
                          headers=_sb_headers('return=minimal'))
    if r.status_code >= 300: raise HTTPException(422, f'{table}: {r.text[:300]}')
    return 1

def _many(x): return x if isinstance(x, list) else [x]

class SimRun(BaseModel):
    sim_run_id: str = Field(min_length=3, max_length=80)
    kind: Literal['smoke', 'main']
    simulator_version: str
    utility_version: str
    code_commit: Optional[str] = None
    seed: int
    n_target: int = Field(gt=0, le=2000)
    params: Dict[str, Any] = {}
    started_at: str
    notes: Optional[str] = None

class SimFinish(BaseModel):
    status: Literal['completed', 'failed']
    n_completed: int = Field(ge=0)
    finished_at: str

class SessionIn(BaseModel):
    session_id: str = Field(min_length=6, max_length=80)
    sim_run_id: str
    client_version: Optional[str] = None
    budget: int = Field(10000, gt=0)
    survey_skipped: Optional[bool] = None
    started_at: str
    ended_at: Optional[str] = None
    agent_id: str
    traits: Dict[str, Any]                  # 숨은 성향: sim_agents에만 저장(추천·리포트 입력 아님)

class SurveyIn(BaseModel):
    session_id: str
    genres: List[str] = []
    price: Literal['any', 'low', 'mid', 'high'] = 'any'
    min_rate: Literal['any', '30', '50', '60'] = 'any'
    region: str = 'any'
    priority: Optional[Literal['category', 'price', 'discount']] = None
    answered_at: str

class ExposureIn(BaseModel):
    request_id: str
    session_id: str
    method_key: str
    mode: Optional[str] = None
    policy: Optional[str] = None
    temperature: Optional[float] = None
    n_behavior: Optional[int] = Field(None, ge=0)
    coupon_ids: List[str] = Field(min_length=1, max_length=50)
    display_share: Optional[List[float]] = None
    base_softmax_prob: Optional[List[float]] = None
    conditional_selection_prob: Optional[List[float]] = None
    is_explore: Optional[List[bool]] = None
    shown_at: str

    @model_validator(mode='after')
    def _check(self):
        n = len(self.coupon_ids)
        if len(set(self.coupon_ids)) != n: raise ValueError('duplicate coupon_ids')
        for f in ('display_share', 'base_softmax_prob', 'conditional_selection_prob', 'is_explore'):
            v = getattr(self, f)
            if v is not None and len(v) != n: raise ValueError(f'{f} length != coupon_ids')
        for f in ('display_share', 'base_softmax_prob', 'conditional_selection_prob'):
            v = getattr(self, f)
            if v is not None and any(p < 0 or p > 1 for p in v): raise ValueError(f'{f} out of [0,1]')
        return self

NO_COUPON_EVENTS = ('report_view', 'report_export', 'method_open', 'genre_filter', 'page_view', 'hub_view', 'benefit_filter', 'open_interest')

class EventIn(BaseModel):
    client_event_id: str = Field(min_length=32, max_length=36)
    session_id: str
    client_seq: int = Field(ge=1)
    event_type: Literal['view', 'save', 'unsave', 'simulated_select', 'simulated_unselect', 'simulated_cancel',
                        'simulated_purchase', 'report_view', 'report_export', 'method_open', 'genre_filter',
                        'page_view', 'hub_view', 'benefit_filter', 'benefit_click', 'open_interest']   # v6.0: 페이지 방문·실제 혜택·정식 오픈 기대(세상의 모든 쿠폰)
    coupon_id: Optional[str] = None
    request_id: Optional[str] = None
    rank: Optional[int] = Field(None, ge=1)
    surface: Optional[str] = None
    origin_surface: Optional[str] = None
    after_confirm: Optional[bool] = None
    props: Dict[str, Any] = {}
    event_at: str

    @model_validator(mode='after')
    def _check(self):
        if (self.request_id is None) != (self.rank is None): raise ValueError('request_id and rank go together')
        if self.event_type not in NO_COUPON_EVENTS and not self.coupon_id:
            raise ValueError('coupon_id required')
        return self

class ResultIn(BaseModel):
    session_id: str
    confirmed_at: str
    confirmed_ids: List[str]
    spent: int = Field(ge=0)
    budget: int = Field(gt=0)
    discount_benefit: int = Field(ge=0)
    persona_key: Optional[Literal['focus', 'discover', 'hunter', 'premium', 'smart', 'careful', 'planner', 'balanced']] = None
    persona_provisional: bool
    secondary_keys: List[str] = []
    axes: Dict[str, Any]
    n_explored_unique: Optional[int] = Field(None, ge=0)
    exposure_bias_warning: bool = False
    persona_rule_version: str
    report_viewed_at: Optional[str] = None

    @model_validator(mode='after')
    def _check(self):
        if len(set(self.confirmed_ids)) != len(self.confirmed_ids): raise ValueError('duplicate confirmed_ids')
        if self.spent > self.budget: raise ValueError('spent > budget')
        return self

@app.post('/sim_runs', status_code=202)
async def sim_runs(x: SimRun, x_sim_key: Optional[str] = Header(None)):
    _auth(x_sim_key)
    row = {**x.model_dump(), 'model_version': MODEL_VERSION, 'status': 'running', 'n_completed': 0}
    return {'stored': await _write('sim_runs', [row], 'sim_run_id', merge=True)}

@app.post('/sim_runs/{sim_run_id}/finish', status_code=202)
async def sim_finish(sim_run_id: str, x: SimFinish, x_sim_key: Optional[str] = Header(None)):
    _auth(x_sim_key)
    return {'stored': await _patch('sim_runs', f'sim_run_id=eq.{sim_run_id}', x.model_dump())}

@app.post('/sessions', status_code=202)
async def sessions(x: Union[SessionIn, List[SessionIn]], x_sim_key: Optional[str] = Header(None)):
    _auth(x_sim_key)
    xs = _many(x)
    srows = [{'session_id': s.session_id, 'actor_type': 'synthetic', 'sim_run_id': s.sim_run_id, 'consent_research': False,
              'model_version': MODEL_VERSION, 'client_version': s.client_version, 'device_class': 'none', 'entry_page': 'simulator',
              'budget': s.budget, 'survey_skipped': s.survey_skipped, 'started_at': s.started_at, 'ended_at': s.ended_at} for s in xs]
    n = await _write('sessions', srows, 'session_id', merge=True)
    await _write('sim_agents', [{'agent_id': s.agent_id, 'sim_run_id': s.sim_run_id, 'session_id': s.session_id, 'traits': s.traits} for s in xs],
                 'agent_id', merge=True)
    return {'stored': n}

@app.post('/surveys', status_code=202)
async def surveys(x: Union[SurveyIn, List[SurveyIn]], x_sim_key: Optional[str] = Header(None)):
    _auth(x_sim_key)
    return {'stored': await _write('surveys', [s.model_dump() for s in _many(x)], 'session_id', merge=True)}

@app.post('/exposures', status_code=202)
async def exposures(x: Union[ExposureIn, List[ExposureIn]], x_sim_key: Optional[str] = Header(None)):
    _auth(x_sim_key)
    rows = [{**e.model_dump(), 'model_version': MODEL_VERSION} for e in _many(x)]
    return {'stored': await _write('exposures', rows, 'request_id', merge=False)}

@app.post('/events', status_code=202)
async def events(x: Union[EventIn, List[EventIn]], x_sim_key: Optional[str] = Header(None)):
    _auth(x_sim_key)
    return {'stored': await _write('events', [e.model_dump() for e in _many(x)], 'client_event_id', merge=False)}

@app.post('/session_results', status_code=202)
async def session_results(x: Union[ResultIn, List[ResultIn]], x_sim_key: Optional[str] = Header(None)):
    _auth(x_sim_key)
    rows = [{**r.model_dump(), 'n_confirmed': len(r.confirmed_ids)} for r in _many(x)]
    return {'stored': await _write('session_results', rows, 'session_id', merge=True)}

@app.post('/feedback', status_code=403)
async def feedback():
    raise HTTPException(403, 'use POST /human/batch (feedback is collected with the session batch)')

# ---------------- 실사용자 익명 기록 (v6.0) ----------------
class HumanSession(BaseModel):
    session_id: str = Field(pattern=r'^web-[a-z0-9]+-[a-z0-9]+$', max_length=60)
    client_version: Optional[str] = Field(None, max_length=40)
    device_class: Optional[Literal['mobile', 'tablet', 'desktop']] = None
    entry_page: Optional[str] = Field(None, max_length=40)
    budget: Optional[int] = Field(None, gt=0, le=100000)
    survey_skipped: Optional[bool] = None
    started_at: str
    last_seen_at: Optional[str] = None

class FeedbackIn(BaseModel):
    session_id: str
    fit_score: Optional[int] = Field(None, ge=1, le=5)
    insight_score: Optional[int] = Field(None, ge=1, le=5)
    fun_score: Optional[int] = Field(None, ge=1, le=5)
    comment: Optional[str] = Field(None, max_length=300)
    answered_at: str

class HumanBatch(BaseModel):
    sessions: List[HumanSession] = Field(min_length=1, max_length=5)
    surveys: List[SurveyIn] = Field([], max_length=20)
    exposures: List[ExposureIn] = Field([], max_length=60)
    events: List[EventIn] = Field([], max_length=200)
    results: List[ResultIn] = Field([], max_length=10)
    feedback: List[FeedbackIn] = Field([], max_length=10)

    @model_validator(mode='after')
    def _same_sessions(self):
        ids = {s.session_id for s in self.sessions}
        for k in ('surveys', 'exposures', 'events', 'results', 'feedback'):
            if any(r.session_id not in ids for r in getattr(self, k)): raise ValueError(f'{k}: session_id not in sessions')
        return self

@app.post('/human/batch', status_code=202)
async def human_batch(x: HumanBatch, request: Request):
    if not HUMAN_LOGS: raise HTTPException(403, 'human logging is off (set HUMAN_LOGS=true)')
    ip = (request.headers.get('x-forwarded-for') or '').split(',')[0].strip() or (request.client.host if request.client else '-')
    if not _rate_ok(ip): raise HTTPException(429, 'too many requests')
    srows = [{**s.model_dump(), 'actor_type': 'human', 'sim_run_id': None, 'consent_research': False, 'notice_version': NOTICE_VERSION,
              'model_version': MODEL_VERSION} for s in x.sessions]
    n = await _write('sessions', srows, 'session_id', merge=True)          # 부모 먼저
    n += await _write('surveys', [s.model_dump() for s in x.surveys], 'session_id', merge=True)
    n += await _write('exposures', [{**e.model_dump(), 'model_version': MODEL_VERSION} for e in x.exposures], 'request_id', merge=False)
    n += await _write('events', [e.model_dump() for e in x.events], 'client_event_id', merge=False)
    n += await _write('session_results', [{**r.model_dump(), 'n_confirmed': len(r.confirmed_ids)} for r in x.results], 'session_id', merge=True)
    n += await _write('feedback', [f.model_dump() for f in x.feedback], 'session_id', merge=True)
    return {'stored': n}
