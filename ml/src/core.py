"""Coupon Compass 실험 코어: 데이터 로드, 행동 이벤트 표, 추천 시점 컨텍스트, 평가.

다른 실험 파일은 `from core import *`(→ models → expB → tune_mlp 순으로 이어짐)로 아래 이름을 그대로 쓴다.
실험 결과의 재현성을 지키려고 import 구조는 v3부터 바꾸지 않았고, 대신 여기서 이름의 뜻을 정리한다.

자주 나오는 이름
  CL, DET, VIS, US, AREA  원본 표: 쿠폰 목록, 구매 상세, 방문(조회) 로그, 사용자, 쿠폰 사용 지역
  NC, NU                  쿠폰 수, 사용자 수 / CIDX, UIDS: 해시 ID → 0부터 시작하는 정수 번호
  W_V, W_P, HALF          조회 0.2, 구매 1.0 가중치, 시간 감쇠 exp(-경과일/60)의 시간 상수 60일(반감기 아님, 2주차)
  EV                      조회+구매 이벤트 표(u 사용자, ci 쿠폰, t 시각, p 구매여부, w 가중치), 시각순
  PUR                     평가 정답용 구매 표(u, ci, t)
  PT, VT                  쿠폰별 구매·조회 시각 배열 → 추천 시점 이전 인기만 세는 데 사용(누출 방지)
  GENRE, G_IDX, KEN_IDX   쿠폰 장르(한글)·장르 번호·지역 번호 / DISPFROM, DISPEND: 판매 시작·종료
  Ctx                     추천 시점 t의 후보(판매 중 쿠폰)와 사용자 이력(t 이전만, 감쇠 가중치 wd)
  evaluate(S, ctx, pos)   점수 행렬 S(사용자×후보)로 Top-5를 뽑아 HR·NDCG·장르 수 계산(7주차)
"""
import sys, numpy as np, pandas as pd, scipy.sparse as sp, warnings
warnings.filterwarnings('ignore')
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cctypes as T

import os
E = os.getenv('CC_CACHE', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'cache')) + '/'
D = os.getenv('CC_DATA', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'ponpare'))
CL = pd.read_pickle(E + 'cl.pkl').reset_index(drop=True)
DET = pd.read_pickle(E + 'det.pkl')
VIS = pd.read_pickle(E + 'vis.pkl')
US = pd.read_pickle(E + 'us.pkl')
AREA = pd.read_csv(D + '/coupon_area_train.csv')
NC = len(CL)
CIDX = pd.Series(np.arange(NC), index=CL.COUPON_ID_hash)
UIDS = pd.Index(US.USER_ID_hash)
W_V, W_P, HALF = 0.2, 1.0, 60.0
VAL_START = pd.Timestamp('2012-06-10 12:00')
TEST_START = pd.Timestamp('2012-06-17 12:00')
C_CUTOFF = pd.Timestamp('2012-05-01 00:00')

# ---------- 이벤트 테이블 (속성 있는 쿠폰만) ----------
_v = VIS[VIS.PURCHASE_FLG == 0][['USER_ID_hash', 'VIEW_COUPON_ID_hash', 'I_DATE']].rename(columns={'VIEW_COUPON_ID_hash': 'COUPON_ID_hash'}).assign(p=0)
_p = DET[['USER_ID_hash', 'COUPON_ID_hash', 'I_DATE']].assign(p=1)
EV = pd.concat([_v, _p])
EV = EV[EV.COUPON_ID_hash.isin(CIDX.index)]
EV = pd.DataFrame({'u': UIDS.get_indexer(EV.USER_ID_hash), 'ci': CIDX[EV.COUPON_ID_hash].values,
                   't': EV.I_DATE.values, 'p': EV.p.values}).sort_values('t').reset_index(drop=True)
EV['w'] = np.where(EV.p == 1, W_P, W_V)
NU = len(UIDS)
EV_T = EV.t.values

# 정답용 구매 (사용자·쿠폰·시각)
PUR = pd.DataFrame({'u': UIDS.get_indexer(DET.USER_ID_hash), 'ci': CIDX.reindex(DET.COUPON_ID_hash).values, 't': DET.I_DATE.values})
PUR = PUR[PUR.ci.notna()].astype({'ci': int}).sort_values('t').reset_index(drop=True)

# 쿠폰별 정렬 시각 (시점별 인기 계산)
def _times(df):
    g = df.groupby('ci').t.apply(lambda s: np.sort(s.values))
    out = [np.array([], dtype='datetime64[ns]')] * NC
    for k, v in g.items(): out[k] = v
    return out
PT = _times(EV[EV.p == 1]); VT = _times(EV[EV.p == 0])

# ---------- 쿠폰 속성 ----------
GENRE = CL.GENRE_NAME.map(T.GENRE_KO).values
GENRES = sorted(set(GENRE)); G_IDX = np.array([GENRES.index(g) for g in GENRE])
KENS = sorted(CL.ken_name.unique()); KEN_IDX = np.array([KENS.index(k) for k in CL.ken_name])
DISPFROM = CL.DISPFROM.values; DISPEND = CL.DISPEND.values
LOGP = np.log1p(CL.DISCOUNT_PRICE.values); RATE = CL.PRICE_RATE.values.astype(float)
# 쿠폰 사용 가능 현 (area 테이블)
_ap = AREA[AREA.COUPON_ID_hash.isin(CIDX.index)]
AREA_SET = [set() for _ in range(NC)]
for c, pnm in zip(CIDX[_ap.COUPON_ID_hash].values, _ap.PREF_NAME.values): AREA_SET[c].add(pnm)
USER_PREF = US.PREF_NAME.values
USER_AGE = US.AGE.values.astype(float); USER_SEX = (US.SEX_ID.values == 'f').astype(float)

def onehot(idx, n): m = np.zeros((len(idx), n)); m[np.arange(len(idx)), idx] = 1; return m

def make_types(cutoff):
    """세 가지 타입 구성: raw(장르×가격×할인율), backoff(희소 셀 병합), gp(장르×가격)"""
    assign, edges = T.fit_types(CL, DET, cutoff)
    a = assign(CL)
    raw = (a.G + '|' + a.PB + '|' + a.RB).values
    gp = (a.G + '|' + a.PB).values
    out = {}
    for name, arr in [('raw', raw), ('backoff', a.TYPE.values), ('gp', gp)]:
        u, inv = np.unique(arr, return_inverse=True); out[name] = (inv, len(u))
    return out, a

# ---------- 시점 컨텍스트 ----------
class Ctx:
    """추천 시점 t의 후보와 사용자 이력. H: 사용자 이벤트(u_local, ci, t, w, p)"""
    def __init__(self, t, users, H, cands=None):
        self.t = np.datetime64(t)
        self.cands = cands if cands is not None else np.where((DISPFROM <= self.t) & (DISPEND > self.t))[0]
        self.users = np.asarray(users); self.nu = len(users)
        H = H.copy()
        H['wd'] = H.w * np.exp(-((self.t - H.t.values) / np.timedelta64(1, 'D')) / HALF)
        self.H = H
        self.cpos = pd.Series(np.arange(len(self.cands)), index=self.cands)
        self._cache = {}

    def user_item(self):  # users × all coupons (sparse, decayed)
        if 'ui' not in self._cache:
            self._cache['ui'] = sp.csr_matrix((self.H.wd.values, (self.H.ul.values, self.H.ci.values)), shape=(self.nu, NC))
        return self._cache['ui']

    def user_type(self, tinv, nt):
        k = ('ut', nt, id(tinv))
        if k not in self._cache:
            M = np.zeros((self.nu, nt)); np.add.at(M, (self.H.ul.values, tinv[self.H.ci.values]), self.H.wd.values)
            self._cache[k] = M
        return self._cache[k]

    def seen(self):  # users × cands decayed weight
        if 'seen' not in self._cache:
            self._cache['seen'] = self.user_item()[:, self.cands].toarray()
        return self._cache['seen']

def pop_counts(t, cands):
    t = np.datetime64(t)
    pc = np.array([np.searchsorted(PT[c], t) for c in cands], float)
    vc = np.array([np.searchsorted(VT[c], t) for c in cands], float)
    return pc, vc

def type_pop_rate(t, tinv, nt, days=30):
    t = np.datetime64(t); lo = t - np.timedelta64(days, 'D')
    i0, i1 = np.searchsorted(PUR.t.values, [lo, t])
    num = np.bincount(tinv[PUR.ci.values[i0:i1]], minlength=nt).astype(float)
    started = (DISPFROM >= lo) & (DISPFROM < t)
    den = np.bincount(tinv[started], minlength=nt).astype(float)
    return num / np.maximum(den, 1)

def norm01(x):
    x = np.asarray(x, float); return (x - x.min()) / (x.max() - x.min() + 1e-12)

def rank_pct(S):  # 사용자별 후보 내 백분위 순위
    return S.argsort(1).argsort(1) / max(S.shape[1] - 1, 1)

# ---------- 평가 ----------
MASK_FLOOR = -1e8          # 이 값 이하 점수 = 후보에서 가린 쿠폰
MASK_STATS = {'lists': 0, 'short_lists': 0}  # v4: 가린 쿠폰 때문에 Top-K가 짧아진 횟수 (보고용)

def evaluate(S, ctx, pos, k=5):
    """pos: list of sets (후보 위치 index) per user; newmask: 후보 중 당일 시작"""
    top = np.argsort(-S, axis=1)[:, :k]
    newm = DISPFROM[ctx.cands] == ctx.t
    disc = 1 / np.log2(np.arange(2, k + 2))
    rows = []
    for i in range(ctx.nu):
        P = pos[i]; rec = top[i]
        # v4 P0: 발견 지표에서 -1e9로 가린(이미 본) 쿠폰은 Top-K에 넣지 않는다.
        # 안 본 후보가 K개 미만이면 v3는 가린 쿠폰으로 빈칸을 채워 다양성·커버리지가 왜곡됐다.
        ok = S[i, rec] > MASK_FLOOR
        if not ok.all(): MASK_STATS['short_lists'] += 1; rec = rec[ok]
        MASK_STATS['lists'] += 1
        rel = np.isin(rec, list(P)).astype(float)
        if len(rec) == 0:
            rows.append((0.0, 0.0, 0, np.nan, np.nan, np.nan)); continue
        idcg = disc[:min(len(P), k)].sum()
        Pn = {p for p in P if newm[p]}; Po = P - Pn
        rows.append((rel.max(), (rel * disc[:len(rec)]).sum() / idcg, len(set(G_IDX[ctx.cands[rec]])),
                     np.isin(rec, list(Pn)).any() if Pn else np.nan, np.isin(rec, list(Po)).any() if Po else np.nan,
                     newm[rec].mean()))
    keep = top[np.take_along_axis(S, top, 1) > MASK_FLOOR]
    return pd.DataFrame(rows, columns=['hit', 'ndcg', 'div', 'hit_new', 'hit_old', 'new_slot']), set(ctx.cands[keep])

def summarize(dfs, covs):
    d = pd.concat(dfs)
    return dict(HR5=d.hit.mean(), NDCG5=d.ndcg.mean(), HR5_new=d.hit_new.mean(), HR5_old=d.hit_old.mean(),
                Div5=d['div'].mean(), NewSlot=d.new_slot.mean(), Cov=np.mean(covs), n=len(d))
