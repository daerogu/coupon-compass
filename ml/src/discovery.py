"""발견(discovery) 지표: 사용자가 t 이전에 이미 조회·구매한 쿠폰은 후보와 정답에서 제외하고 평가
→ '최근 본 혜택'을 별도 영역으로 두는 웹 설계에서 Top-5 피드가 새 혜택을 얼마나 잘 찾는지"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle
from expB import *
from hybrid import _C

def disc_eval(S, cands, t, pos, seenmask):
    S = S.copy(); S[seenmask] = -1e9
    keep = []; pos2 = []
    for i, P in enumerate(pos):
        P2 = {p for p in P if not seenmask[i, p]}
        if P2: keep.append(i); pos2.append(P2)
    if not keep: return None
    df, rc = evaluate(S[keep], _C(t, cands, len(keep)), pos2)
    return df

def B_disc(split):
    store, meta = pickle.load(open(f'B_{split}_scores.pkl', 'rb'))
    days = VAL_DAYS if split == 'val' else TEST_DAYS
    rows = []
    for di, d in enumerate(days):
        ctx, pos = ctx_B(d); seen = ctx.seen() > 0
        for m, L in store.items():
            df = disc_eval(L[di], ctx.cands, ctx.t, pos, seen)
            if df is not None: df['model'] = m; rows.append(df)
    r = pd.concat(rows).groupby('model')[['hit', 'ndcg', 'hit_new', 'hit_old', 'div']].mean()
    r['n'] = pd.concat(rows).groupby('model').size(); return r

def C_disc(split):
    store, meta = pickle.load(open(f'C_{split}_scores.pkl', 'rb'))
    ev = pickle.load(open(f'C_{split}_events.pkl', 'rb'))
    rows = []
    for i, (u, k, tau, H, cands, tg) in enumerate(ev):
        hist = set(H.ci.values.tolist()); cpos = pd.Series(np.arange(len(cands)), index=cands)
        seen = np.isin(cands, list(hist))[None, :]
        pos = meta[i][4]
        for m, L in store.items():
            df = disc_eval(L[i], cands, tau, pos, seen)
            if df is not None: rows.append(dict(model=m, k=k, hit=df.hit.iloc[0], ndcg=df.ndcg.iloc[0]))
    return pd.DataFrame(rows)

if __name__ == '__main__':
    pd.set_option('display.width', 220)
    for s in ['val', 'test']:
        r = B_disc(s); r.to_csv(f'B_{s}_disc.csv'); print('B', s); print(r.sort_values('ndcg', ascending=False).round(4).to_string())
    for s in ['val', 'test']:
        c = C_disc(s); c.to_csv(f'C_{s}_disc_rows.csv', index=False)
        print('C', s); print(c.groupby(['model', 'k']).hit.mean().unstack().round(3).to_string())
        print(c.groupby('k').size().to_dict() if False else c[c.model == 'LightGBM'].groupby('k').size().to_dict())
