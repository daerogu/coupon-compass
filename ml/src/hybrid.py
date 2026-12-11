"""Hybrid: 모델별 사용자 내 백분위 순위의 가중합. 가중치는 검증 데이터에서 격자 탐색"""
import itertools
from core import *

class _C:  # evaluate()용 경량 컨텍스트
    def __init__(self, t, cands, nu): self.t, self.cands, self.nu = t, cands, nu

def blend(stores, names, w, i):
    return sum(wj * rank_pct(stores[n][i]) for n, wj in zip(names, w) if wj) + 1e-6 * rank_pct(stores[names[0]][i])

def eval_blend(stores, meta, names, w, idx=None):
    dfs, covs = [], []
    idx = range(len(meta)) if idx is None else idx
    for i in idx:
        t, cands, nu, pos = meta[i]
        S = blend(stores, names, w, i); df, rc = evaluate(S, _C(t, cands, nu), pos)
        dfs.append(df); covs.append(len(rc) / len(cands))
    return summarize(dfs, covs)

def tune(stores, meta, names, grid=(0, 0.5, 1, 2), metric='NDCG5', idx=None):
    best = None
    for w in itertools.product(grid, repeat=len(names)):
        if not any(w): continue
        r = eval_blend(stores, meta, names, w, idx)
        if best is None or r[metric] > best[1][metric]: best = (w, r)
    return best
