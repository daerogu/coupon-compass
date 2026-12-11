"""실험 B: 매일 12시 t, 후보=판매 중 쿠폰, 정답=t 이후 24시간 구매"""
from models import *

HIST_MODE = {'mode': 'all'}
def ctx_B(day, exclude=None):
    """평가일 day의 12시를 추천 시점 t로 두고, 후보 = t에 판매 중인 쿠폰, 정답 = (t, t+24h] 구매.
    평가 대상은 그 구간에 후보를 하나라도 산 사용자이고, 이력 H는 t 이전 이벤트만 쓴다(2·14주차 시점 누출 방지)."""
    t = np.datetime64(pd.Timestamp(day) + pd.Timedelta(hours=12)); w = t + np.timedelta64(24, 'h')
    cands = np.where((DISPFROM <= t) & (DISPEND > t))[0]
    cset = set(cands.tolist())
    i0, i1 = np.searchsorted(PUR.t.values, [t, w], side='right')
    f = PUR.iloc[i0:i1]; f = f[f.ci.isin(cset)]
    if exclude is not None: f = f[~f.u.isin(exclude)]
    users = np.unique(f.u.values)
    H = EV[(EV.t.values < t) & EV.u.isin(users)].copy()
    if HIST_MODE['mode'] == 'view': H = H[H.p == 0]
    umap = pd.Series(np.arange(len(users)), index=users); H['ul'] = umap[H.u.values].values
    ctx = Ctx(t, users, H, cands); ctx.user_global = users
    pos = [set() for _ in users]
    for u, ci in zip(f.u.values, f.ci.values): pos[umap[u]].add(ctx.cpos[ci])
    return ctx, pos

def train_learned(R, train_days, neg=10, seed=0, exclude=None, cfg='backoff', variants=None):
    rng = np.random.default_rng(seed); Xs, ys = [], []
    for d in train_days:
        ctx, pos = ctx_B(d, exclude)
        X = features(ctx, R, ctx.user_global, cfg)
        for i in range(ctx.nu):
            P = np.array(sorted(pos[i])); Nn = np.setdiff1d(np.arange(len(ctx.cands)), P)
            Nn = rng.choice(Nn, min(neg * len(P), len(Nn)), replace=False)
            Xs.append(X[i, P]); ys.append(np.ones(len(P))); Xs.append(X[i, Nn]); ys.append(np.zeros(len(Nn)))
    X = np.vstack(Xs); y = np.concatenate(ys)
    sc = StandardScaler().fit(X)
    mlp = MLPClassifier(hidden_layer_sizes=(64, 32), alpha=1e-3, max_iter=200, early_stopping=True, random_state=seed).fit(sc.transform(X), y)
    gbm = lgb.LGBMClassifier(n_estimators=400, learning_rate=0.03, num_leaves=31, min_child_samples=50,
                             subsample=0.8, subsample_freq=1, colsample_bytree=0.8, verbose=-1, random_state=seed).fit(X, y)
    R.learned = {'mlp': (sc, mlp), 'lgbm': gbm}
    R.masks = {}
    for vn, drop in (variants or {}).items():
        keep = np.array([f not in drop for f in FEAT_NAMES])
        R.learned[vn] = lgb.LGBMClassifier(n_estimators=400, learning_rate=0.03, num_leaves=31, min_child_samples=50,
                             subsample=0.8, subsample_freq=1, colsample_bytree=0.8, verbose=-1, random_state=seed).fit(X[:, keep], y)
        R.masks[vn] = keep
    R.train_XY = None
    return len(y), y.mean()

def run_B(models, days, R, keep_scores=False):
    res = {m: [] for m in models}; cov = {m: [] for m in models}; store = {m: [] for m in models}; P = []
    for d in days:
        ctx, pos = ctx_B(d)
        P.append((ctx, pos))
        for m, f in models.items():
            S = f(ctx, R); df, rc = evaluate(S, ctx, pos); res[m].append(df); cov[m].append(len(rc) / len(ctx.cands))
            if keep_scores: store[m].append(S)
    out = pd.DataFrame([dict(model=m, **summarize(res[m], cov[m])) for m in models])
    return (out, store, P) if keep_scores else out

VAL_DAYS = pd.date_range('2012-06-10', '2012-06-16'); TEST_DAYS = pd.date_range('2012-06-17', '2012-06-22')
