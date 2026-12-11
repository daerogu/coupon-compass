"""JAX 구현: NeuMF 계열(10주차 GMF·MLP·NeuMF)과 GRU 순차 추천(12주차).
둘 다 쿠폰 수명이 짧아 아이템 단위는 '유형(backoff 159개)'으로 학습하고, 최종 점수는 후보 쿠폰의 유형 점수로 부여한다."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import jax, jax.numpy as jnp, optax
from core import *
from negs import pos_codes, negatives_or_drop  # v4 P0

# ---------------- NeuMF 계열 ----------------
def ncf_data(cutoff, tinv, exclude=None):
    e = EV[EV.t < np.datetime64(cutoff)]
    if exclude is not None: e = e[~e.u.isin(exclude)]
    pairs = pd.DataFrame({'u': e.u.values, 'i': tinv[e.ci.values]}).drop_duplicates()
    return pairs.u.values, pairs.i.values

def ncf_init(key, nu, ni, kind, d=16, layers=(32, 16, 8)):
    ks = jax.random.split(key, 8); p = {}
    if kind in ('gmf', 'neumf'):
        p['Pg'] = 0.01 * jax.random.normal(ks[0], (nu, d)); p['Qg'] = 0.01 * jax.random.normal(ks[1], (ni, d))
    if kind in ('mlp', 'neumf'):
        p['Pm'] = 0.01 * jax.random.normal(ks[2], (nu, d)); p['Qm'] = 0.01 * jax.random.normal(ks[3], (ni, d))
        dims = [2 * d] + list(layers); p['W'] = []; p['b'] = []
        for a, b_, k in zip(dims[:-1], dims[1:], jax.random.split(ks[4], len(layers))):
            p['W'].append(jax.random.normal(k, (a, b_)) * np.sqrt(2 / a)); p['b'].append(jnp.zeros(b_))
    out = (d if kind in ('gmf', 'neumf') else 0) + (layers[-1] if kind in ('mlp', 'neumf') else 0)
    p['h'] = jax.random.normal(ks[5], (out,)) * 0.1; p['h0'] = jnp.zeros(())
    return p

def ncf_logit(p, u, i, kind):
    z = []
    if kind in ('gmf', 'neumf'): z.append(p['Pg'][u] * p['Qg'][i])
    if kind in ('mlp', 'neumf'):
        x = jnp.concatenate([p['Pm'][u], p['Qm'][i]], -1)
        for W, b in zip(p['W'], p['b']): x = jax.nn.relu(x @ W + b)
        z.append(x)
    return jnp.concatenate(z, -1) @ p['h'] + p['h0']

def train_ncf(uu, ii, ni, kind, epochs=12, neg=4, bs=4096, lr=2e-3, l2=1e-6, seed=0):
    key = jax.random.PRNGKey(seed); p = ncf_init(key, NU, ni, kind)
    opt = optax.adam(lr); st = opt.init(p); rng = np.random.default_rng(seed)
    codes = pos_codes(uu, ii, ni)  # v4 P0
    def loss(p, u, i, y):
        lg = ncf_logit(p, u, i, kind)
        reg = sum(jnp.sum(v[u] ** 2) for k_, v in p.items() if k_ in ('Pg', 'Pm')) + sum(jnp.sum(v[i] ** 2) for k_, v in p.items() if k_ in ('Qg', 'Qm'))
        return optax.sigmoid_binary_cross_entropy(lg, y).mean() + l2 * reg / len(u)
    @jax.jit
    def step(p, st, u, i, y):
        l, g = jax.value_and_grad(loss)(p, u, i, y); up, st = opt.update(g, st, p); return optax.apply_updates(p, up), st, l
    for ep in range(epochs):
        # v4 P0: 학습 positive(조회 포함 사용자×유형 쌍)를 제외하고 negative 추출 (negs.py)
        draws = [negatives_or_drop(uu, ni, codes, rng, tag=f'ncf_{kind}') for _ in range(neg)]
        U = np.concatenate([uu] + [uu[ok] for _, ok in draws])  # v4 P0: 유효 negative가 없는 표본은 제외
        I = np.concatenate([ii] + [j[ok] for j, ok in draws])
        Y = np.concatenate([np.ones(len(uu))] + [np.zeros(int(ok.sum())) for _, ok in draws]).astype(np.float32)
        perm = rng.permutation(len(U))
        for b in range(0, len(U) - bs + 1, bs):
            s = perm[b:b + bs]; p, st, l = step(p, st, U[s], I[s], Y[s])
    return p

def m_ncf(name):
    def f(ctx, R):
        c = R.tcfg['backoff']; p, kind, known = R.ncf[name]
        types = c['tinv'][ctx.cands]; ug = ctx.user_global
        U = np.repeat(ug, len(types)); I = np.tile(types, len(ug))
        S = np.array(ncf_logit(p, jnp.asarray(U), jnp.asarray(I), kind)).reshape(len(ug), len(types))
        tp = type_pop_rate(ctx.t, c['tinv'], c['nt'])[types]
        S[~known[ug]] = tp  # 학습에 없던 사용자 → 유형 인기 (ID 임베딩의 콜드스타트 한계)
        pc, vc = pop_counts(ctx.t, ctx.cands)
        return S + 1e-4 * norm01(np.log1p(pc + 0.1 * vc))
    return f

# ---------------- GRU 순차 추천 ----------------
L = 30
def gru_init(key, ni, d=32, h=64):
    ks = jax.random.split(key, 6); V = ni + 1
    g = lambda k, s: jax.random.normal(k, s) * np.sqrt(1 / s[0])
    return {'E': 0.05 * jax.random.normal(ks[0], (V, d)), 'Wx': g(ks[1], (d, 3 * h)), 'Wh': g(ks[2], (h, 3 * h)), 'bx': jnp.zeros(3 * h),
            'Wo': g(ks[3], (h, ni)), 'bo': jnp.zeros(ni)}

def gru_run(p, seq):  # seq: B×L 토큰(0=pad, 1..ni). 반환 B×L×h
    h0 = jnp.zeros((seq.shape[0], p['Wh'].shape[0])); X = p['E'][seq]
    def cell(h, x_m):
        x, m = x_m; gx = x @ p['Wx'] + p['bx']; gh = h @ p['Wh']; H = h.shape[-1]
        r = jax.nn.sigmoid(gx[:, :H] + gh[:, :H]); z = jax.nn.sigmoid(gx[:, H:2 * H] + gh[:, H:2 * H])
        n = jnp.tanh(gx[:, 2 * H:] + r * gh[:, 2 * H:]); hn = (1 - z) * n + z * h
        hn = jnp.where(m[:, None], hn, h); return hn, hn
    _, hs = jax.lax.scan(cell, h0, (jnp.swapaxes(X, 0, 1), jnp.swapaxes(seq > 0, 0, 1)))
    return jnp.swapaxes(hs, 0, 1)

def gru_sequences(cutoff, tinv, exclude=None, shuffle=False, seed=0):
    rng = np.random.default_rng(seed)
    e = EV[EV.t < np.datetime64(cutoff)]
    if exclude is not None: e = e[~e.u.isin(exclude)]
    e = e.sort_values(['u', 't']); tok = tinv[e.ci.values] + 1; seqs = []
    for u, idx in e.groupby('u').indices.items():
        s = tok[idx]
        for a in range(0, len(s) - 1, L):
            ch = s[a:a + L + 1]
            if len(ch) < 2: continue
            if shuffle: ch = rng.permutation(ch)
            seqs.append(ch)
    X = np.zeros((len(seqs), L + 1), np.int32)
    for k, s in enumerate(seqs): X[k, -len(s):] = s  # 왼쪽 패딩
    return X

def train_gru(X, ni, epochs=4, bs=256, lr=3e-3, seed=0):
    p = gru_init(jax.random.PRNGKey(seed), ni); opt = optax.adam(lr); st = opt.init(p); rng = np.random.default_rng(seed)
    def loss(p, xb):
        inp, tgt = xb[:, :-1], xb[:, 1:]; hs = gru_run(p, inp); lg = hs @ p['Wo'] + p['bo']
        m = (inp > 0) & (tgt > 0)
        ce = optax.softmax_cross_entropy_with_integer_labels(lg, jnp.maximum(tgt - 1, 0))
        return (ce * m).sum() / m.sum()
    @jax.jit
    def step(p, st, xb):
        l, g = jax.value_and_grad(loss)(p, xb); up, st = opt.update(g, st, p); return optax.apply_updates(p, up), st, l
    for ep in range(epochs):
        perm = rng.permutation(len(X)); ls = []
        for b in range(0, len(X) - bs + 1, bs):
            p, st, l = step(p, st, jnp.asarray(X[perm[b:b + bs]])); ls.append(float(l))
        print(f'  gru epoch {ep} loss {np.mean(ls):.4f}', flush=True)
    return p

_gru_last = jax.jit(lambda p, seq: jax.nn.softmax(gru_run(p, seq)[:, -1] @ p['Wo'] + p['bo']))

def m_gru(name, shuffle=False, seed=0):
    def f(ctx, R):
        c = R.tcfg['backoff']; p = R.gru[name]; rng = np.random.default_rng(seed)
        H = ctx.H.sort_values('t'); seq = np.zeros((ctx.nu, L), np.int32)
        for ul, g in H.groupby('ul'):
            s = c['tinv'][g.ci.values[-L:]] + 1
            if shuffle: s = rng.permutation(s)
            seq[ul, -len(s):] = s
        P = np.array(_gru_last(p, jnp.asarray(seq)))
        tp = type_pop_rate(ctx.t, c['tinv'], c['nt'])
        empty = (seq > 0).sum(1) == 0; P[empty] = tp / (tp.sum() + 1e-12)
        pc, vc = pop_counts(ctx.t, ctx.cands)
        return P[:, c['tinv'][ctx.cands]] + 1e-4 * norm01(np.log1p(pc + 0.1 * vc))
    return f
