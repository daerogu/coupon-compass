"""모델: Popularity 3종+타입, Rule, Content(±지역), Item-CF(ID/타입), BPR-MF(타입, fold-in), DAE(타입), Feature-MLP, LightGBM"""
from core import *
from sklearn.neural_network import MLPRegressor, MLPClassifier
from sklearn.preprocessing import StandardScaler
import lightgbm as lgb
from negs import pos_codes, negatives_or_drop  # v4 P0

# v4 P0: 가격 구간 경계를 전체 기간이 아니라 가장 이른 학습 마감(C_CUTOFF=2012-05-01) 이전에
# 판매를 시작한 쿠폰으로만 정한다. 실험 B(검증·테스트)와 C 모두에서 미래 쿠폰 분포가 섞이지 않는다.
# side='left'는 v3 qcut의 오른쪽 닫힌 구간 (a, b]과 같은 경계 처리.
PRICE_EDGE_CUTOFF = np.datetime64(C_CUTOFF)
_TR_COUPONS = CL.DISPFROM.values < PRICE_EDGE_CUTOFF
PRICE_EDGES = np.quantile(CL.DISCOUNT_PRICE.values[_TR_COUPONS], [.25, .5, .75])
LOGP_EDGES = np.quantile(LOGP[_TR_COUPONS], [.25, .5, .75])  # Rule의 가격 4분위
PRICE_BIN = np.searchsorted(PRICE_EDGES, CL.DISCOUNT_PRICE.values, side='left')
F_BASE = np.hstack([onehot(G_IDX, len(GENRES)), 0.6 * onehot(PRICE_BIN, 4),
                    0.6 * onehot(pd.factorize(pd.cut(CL.PRICE_RATE, [-1, 50, 60, 70, 100]))[0], 4)])
F_REG = np.hstack([F_BASE, 0.6 * onehot(KEN_IDX, len(KENS))])

def events_before(cutoff, exclude=None):
    e = EV[EV.t < np.datetime64(cutoff)]
    if exclude is not None: e = e[~e.u.isin(exclude)]
    return e

# ---------------- 학습 체제(Regime): 아이템 쪽 파라미터를 cutoff 시점에 학습 ----------------
class Regime:
    def __init__(self, cutoff, exclude=None, type_cfgs=('backoff',), mf=True, dae=True, seed=0):
        self.cutoff = np.datetime64(cutoff); self.exclude = exclude
        self.types, _ = make_types(pd.Timestamp(cutoff))
        e = events_before(cutoff, exclude)
        dec = np.exp(-((self.cutoff - e.t.values) / np.timedelta64(1, 'D')) / HALF)
        self.tcfg = {}
        for name in type_cfgs:
            tinv, nt = self.types[name]
            UT = sp.csr_matrix((e.w.values * dec, (e.u.values, tinv[e.ci.values])), shape=(NU, nt))
            UT = UT[np.unique(e.u.values)]
            cfg = {'tinv': tinv, 'nt': nt}
            # Item-CF (타입): 타입×타입 코사인
            X = UT.copy(); X.data = np.log1p(X.data * 5)
            Xn = X.multiply(1 / (np.sqrt(X.multiply(X).sum(0)).A1 + 1e-9))
            cfg['tsim'] = (Xn.T @ Xn).toarray()
            if mf: cfg['mf'] = bpr_mf(UT, nt, seed=seed)
            if dae: cfg['dae'] = train_dae(UT, seed=seed)
            self.tcfg[name] = cfg

def bpr_mf(UT, nt, d=64, epochs=80, lr=0.05, reg=0.001, seed=0):
    rng = np.random.default_rng(seed)
    coo = UT.tocoo(); uu, ii = coo.row, coo.col; nu = UT.shape[0]
    Pu = rng.normal(0, .1, (nu, d)); Qi = rng.normal(0, .1, (nt, d)); bi = np.zeros(nt)
    codes = pos_codes(uu, ii, nt)  # v4 P0: v3는 pos 집합을 만들고도 j 추출에 쓰지 않았음
    for ep in range(epochs):
        idx = rng.permutation(len(uu))
        for b in range(0, len(idx), 4096):
            s = idx[b:b + 4096]; u, i = uu[s], ii[s]
            j, ok = negatives_or_drop(u, nt, codes, rng, tag='bpr')
            if not ok.all(): u, i, j = u[ok], i[ok], j[ok]  # v4 P0: 유효 negative가 없는 표본은 제외
            x = (Pu[u] * (Qi[i] - Qi[j])).sum(1) + bi[i] - bi[j]
            g = 1 / (1 + np.exp(x))
            du = g[:, None] * (Qi[i] - Qi[j]) - reg * Pu[u]
            di = g[:, None] * Pu[u] - reg * Qi[i]; dj = -g[:, None] * Pu[u] - reg * Qi[j]
            np.add.at(Pu, u, lr * du); np.add.at(Qi, i, lr * di); np.add.at(Qi, j, lr * dj)
            np.add.at(bi, i, lr * (g - reg * bi[i])); np.add.at(bi, j, lr * (-g - reg * bi[j]))
    return {'Q': Qi, 'b': bi}

def mf_foldin(R, mf, steps=60, lr=0.5, reg=0.01):
    """새 사용자 포함 모든 사용자 표현을 t 시점 이력으로 계산: 아이템 벡터·bias 고정, BPR 손실로 사용자 벡터만 최적화"""
    Q, b = mf['Q'], mf['b']; nu, nt = R.shape
    Pm = (R > 0).astype(float); Nm = 1 - Pm
    npair = (Pm.sum(1) * Nm.sum(1))[:, None] + 1e-9
    U = np.zeros((nu, Q.shape[1]))
    for _ in range(steps):
        s = U @ Q.T + b
        W = 1 / (1 + np.exp(s[:, :, None] - s[:, None, :]))  # σ(-(s_i - s_j))
        W *= Pm[:, :, None] * Nm[:, None, :]
        g = ((W.sum(2) - W.sum(1)) @ Q) / npair - reg * U
        U += lr * g
    return U @ Q.T + b[None, :]

def train_dae(UT, hidden=64, drop=0.3, copies=2, seed=0):
    rng = np.random.default_rng(seed)
    X = UT.toarray(); X = X / (X.sum(1, keepdims=True) + 1e-12)
    Xs, Ys = [], []
    for _ in range(copies):
        m = rng.random(X.shape) > drop; Xn = X * m; Xn = Xn / (Xn.sum(1, keepdims=True) + 1e-12)
        Xs.append(Xn); Ys.append(X)
    net = MLPRegressor(hidden_layer_sizes=(hidden,), max_iter=60, early_stopping=True, random_state=seed)
    net.fit(np.vstack(Xs), np.vstack(Ys)); return net

# ---------------- 점수 함수: f(ctx, R) -> users × cands ----------------
def pop_vec(ctx, kind):
    pc, vc = pop_counts(ctx.t, ctx.cands)
    return {'purch': pc, 'view': vc, 'mix': pc + 0.1 * vc}[kind]

def tie(ctx): return 1e-4 * norm01(np.log1p(pop_vec(ctx, 'mix')))

def m_pop(kind):
    def f(ctx, R): return np.tile(pop_vec(ctx, kind) + 1e-6 * np.log1p(pop_vec(ctx, 'mix')), (ctx.nu, 1))
    return f

def m_poptype(cfg='backoff'):
    def f(ctx, R):
        c = R.tcfg[cfg]; r = type_pop_rate(ctx.t, c['tinv'], c['nt'])
        return np.tile(r[c['tinv'][ctx.cands]] + tie(ctx), (ctx.nu, 1))
    return f

def m_rule(ctx, R):
    base = 0.5 * norm01(np.log1p(pop_vec(ctx, 'mix'))); S = np.tile(base, (ctx.nu, 1))
    H = ctx.H
    if len(H) == 0: return S
    g = G_IDX[H.ci.values]; pb = np.digitize(LOGP[H.ci.values], LOGP_EDGES)  # v4 P0: 학습 기간 경계
    cg = G_IDX[ctx.cands]; cpb = np.digitize(LOGP[ctx.cands], LOGP_EDGES); cr = RATE[ctx.cands]
    df = pd.DataFrame({'ul': H.ul.values, 'g': g, 'pb': pb, 'r': RATE[H.ci.values], 'w': H.wd.values})
    for ul, x in df.groupby('ul'):
        pg = x.groupby('g').w.sum().idxmax(); pp = x.groupby('pb').w.sum().idxmax(); mr = np.percentile(x.r, 25)
        S[ul] += 2 * (cg == pg) + (cpb == pp) + (cr >= mr)
    return S

def m_content(F):
    def f(ctx, R):
        P = np.asarray(ctx.user_item() @ F); C = F[ctx.cands]
        P /= np.linalg.norm(P, axis=1, keepdims=True) + 1e-9; C = C / (np.linalg.norm(C, axis=1, keepdims=True) + 1e-9)
        return P @ C.T + tie(ctx)
    return f

ITEMCF_CACHE = {}
def itemcf_sim(ctx, exclude, window=30):
    """ID 단위 아이템 코사인: t가 속한 날 0시 이전 30일 이벤트(전 사용자)로 매일 재계산"""
    day = ctx.t.astype('datetime64[D]')
    key = (day, None if exclude is None else len(exclude), tuple(ctx.cands[:3]), len(ctx.cands))
    if key in ITEMCF_CACHE: return ITEMCF_CACHE[key]
    lo, hi = np.searchsorted(EV_T, [day - np.timedelta64(window, 'D'), day])
    e = EV.iloc[lo:hi]
    if exclude is not None: e = e[~e.u.isin(exclude)]
    X = sp.csr_matrix((e.w.values, (e.u.values, e.ci.values)), shape=(NU, NC)); X.data = np.minimum(X.data, 3.0)
    cn = np.sqrt(X.multiply(X).sum(0)).A1 + 1e-9
    Xn = X.multiply(1 / cn).tocsc()
    S = (Xn.T @ Xn[:, ctx.cands]).tocsr()  # all coupons × cands
    if len(ITEMCF_CACHE) > 400: ITEMCF_CACHE.clear()
    ITEMCF_CACHE[key] = S; return S

def m_itemcf_id(self_sim=True):
    def f(ctx, R):
        Sim = itemcf_sim(ctx, R.exclude)
        if not self_sim:
            Sim = Sim.tolil(); Sim[ctx.cands, np.arange(len(ctx.cands))] = 0; Sim = Sim.tocsr()
        return np.asarray((ctx.user_item() @ Sim).todense()) + tie(ctx)
    return f

def type_to_coupon(ctx, R, cfg, TS):
    return TS[:, R.tcfg[cfg]['tinv'][ctx.cands]] + tie(ctx)

def m_itemcf_type(cfg='backoff'):
    def f(ctx, R):
        c = R.tcfg[cfg]; UTm = ctx.user_type(c['tinv'], c['nt']); UTm = np.log1p(UTm * 5)
        return type_to_coupon(ctx, R, cfg, UTm @ c['tsim'])
    return f

def m_mf_type(cfg='backoff'):
    def f(ctx, R):
        c = R.tcfg[cfg]; UTm = ctx.user_type(c['tinv'], c['nt'])
        TS = mf_foldin(UTm, c['mf']); TS[UTm.sum(1) == 0] = c['mf']['b']
        return type_to_coupon(ctx, R, cfg, TS)
    return f

def m_dae(cfg='backoff'):
    def f(ctx, R):
        c = R.tcfg[cfg]; UTm = ctx.user_type(c['tinv'], c['nt']); X = UTm / (UTm.sum(1, keepdims=True) + 1e-12)
        return type_to_coupon(ctx, R, cfg, c['dae'].predict(X))
    return f

# ---------------- Feature 테이블 (MLP·LightGBM 공통) ----------------
FEAT_NAMES = ['seen_w', 'seen_n', 'hrs_last_seen', 'bought_c', 'content_cos', 'ken_share', 'pref_in_area',
              'type_share', 'genre_share', 'log_pop_p', 'log_pop_v', 'type_pop', 'is_new', 'hrs_since_start',
              'log_price', 'rate', 'dispperiod', 'u_log_n', 'u_log_np', 'age', 'female'] + ['g_' + g for g in GENRES]

EXTRA = {'on': False}
def features(ctx, R, user_global, cfg='backoff'):
    """Feature-MLP 입력: 사용자 × 후보 × 34개 특징 텐서 (9·10·14주차: ID 임베딩 대신 속성·상황 특징을 이어 붙임).

    묶음: 본 쿠폰(seen_w, seen_n, hrs_last_seen, bought_c) · 관심 프로필(content_cos, type_share, genre_share)
          · 지역(ken_share, pref_in_area) · 인기·신선도(log_pop_p, log_pop_v, type_pop, is_new, hrs_since_start)
          · 가격·할인(log_price, rate, dispperiod) · 사용자(u_log_n, u_log_np, age, female) · 장르 원-핫 13
    모든 값은 ctx.t 이전 이력만으로 계산한다. 정의는 docs/DESIGN.html 7장, 이름 순서는 FEAT_NAMES.
    """
    nu, nc = ctx.nu, len(ctx.cands); H = ctx.H; cands = ctx.cands
    seen = ctx.seen()
    cnt = np.zeros((nu, nc)); last = np.full((nu, nc), np.datetime64('NaT'), dtype='datetime64[ns]')
    bought = np.zeros((nu, nc))
    Hc = H[H.ci.isin(ctx.cpos.index)]
    if len(Hc):
        cp = ctx.cpos[Hc.ci.values].values
        np.add.at(cnt, (Hc.ul.values, cp), 1)
        g = Hc.assign(cp=cp).groupby(['ul', 'cp']).t.max()
        last[g.index.get_level_values(0), g.index.get_level_values(1)] = g.values
        hp = Hc[Hc.p == 1]; bought[hp.ul.values, ctx.cpos[hp.ci.values].values] = 1
    hrs = np.where(np.isnat(last), 720.0, np.minimum((ctx.t - last) / np.timedelta64(1, 'h'), 720.0))
    P = np.asarray(ctx.user_item() @ F_BASE); C = F_BASE[cands]
    cos = (P / (np.linalg.norm(P, axis=1, keepdims=True) + 1e-9)) @ (C / (np.linalg.norm(C, axis=1, keepdims=True) + 1e-9)).T
    UK = np.zeros((nu, len(KENS))); np.add.at(UK, (H.ul.values, KEN_IDX[H.ci.values]), H.wd.values)
    UK = UK / (UK.sum(1, keepdims=True) + 1e-12); ken_share = UK[:, KEN_IDX[cands]]
    pref = np.array([[USER_PREF[u] in AREA_SET[c] for c in cands] for u in user_global], float)
    c = R.tcfg[cfg]; UTm = ctx.user_type(c['tinv'], c['nt']); UTn = UTm / (UTm.sum(1, keepdims=True) + 1e-12)
    type_share = UTn[:, c['tinv'][cands]]
    UG = np.zeros((nu, len(GENRES))); np.add.at(UG, (H.ul.values, G_IDX[H.ci.values]), H.wd.values)
    UG = UG / (UG.sum(1, keepdims=True) + 1e-12); genre_share = UG[:, G_IDX[cands]]
    pc, vc = pop_counts(ctx.t, cands); tp = type_pop_rate(ctx.t, c['tinv'], c['nt'])[c['tinv'][cands]]
    item = np.column_stack([np.log1p(pc), np.log1p(vc), tp, (DISPFROM[cands] == ctx.t).astype(float),
                            (ctx.t - DISPFROM[cands]) / np.timedelta64(1, 'h'), LOGP[cands], RATE[cands],
                            CL.DISPPERIOD.values[cands], onehot(G_IDX[cands], len(GENRES))])
    un = np.bincount(H.ul.values, minlength=nu); unp = np.bincount(H.ul.values[H.p.values == 1], minlength=nu)
    user = np.column_stack([np.log1p(un), np.log1p(unp), np.nan_to_num(USER_AGE[user_global], nan=40), USER_SEX[user_global]])
    pair = np.stack([seen, np.log1p(cnt), hrs, bought, cos, ken_share, pref, type_share, genre_share], -1)
    X = np.concatenate([pair, np.broadcast_to(item[None, :, :8], (nu, nc, 8)),
                        np.broadcast_to(user[:, None, :], (nu, nc, 4)),
                        np.broadcast_to(item[None, :, 8:], (nu, nc, item.shape[1] - 8))], -1)
    if EXTRA['on']:
        icf = np.asarray((ctx.user_item() @ itemcf_sim(ctx, R.exclude)).todense())
        Pr = np.asarray(ctx.user_item() @ F_REG); Cr = F_REG[cands]
        cr = (Pr / (np.linalg.norm(Pr, axis=1, keepdims=True) + 1e-9)) @ (Cr / (np.linalg.norm(Cr, axis=1, keepdims=True) + 1e-9)).T
        X = np.concatenate([X, np.stack([icf, cr], -1)], -1)
    return X  # nu × nc × F

def m_learned(name):
    def f(ctx, R):
        X = features(ctx, R, ctx.user_global).reshape(ctx.nu * len(ctx.cands), -1)
        mdl = R.learned[name]
        if name == 'mlp': s = mdl[1].predict_proba(mdl[0].transform(X))[:, 1]
        elif name in getattr(R, 'masks', {}): s = mdl.predict_proba(X[:, R.masks[name]])[:, 1]
        else: s = mdl.predict_proba(X)[:, 1]
        return s.reshape(ctx.nu, len(ctx.cands)) + tie(ctx)
    return f
