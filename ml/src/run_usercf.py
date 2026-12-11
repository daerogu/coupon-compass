"""User-CF (5주차 사용자 기반 협업 필터링) 기준 모델 — 쿠폰 ID 단위와 유형 단위.

다른 기준 모델과 같은 날짜·후보·정답(expB.ctx_B)으로 평가한다. 메인 모델 선정과는 관계없는 비교용이며,
이웃 수 K=50과 30일 창은 튜닝하지 않은 설계값(Item-CF와 같은 창)이다.

- UserCF(ID):  평가일 0시 이전 30일의 사용자×쿠폰 행렬(가중치 상한 3)에서, 평가 사용자의 이력 벡터와
               코사인이 높은 이웃 50명을 고르고(자기 자신 제외), 이웃이 그 후보에 남긴 가중치를 유사도로 가중합.
- UserCF(유형): 같은 창의 사용자×유형 행렬(log1p(5w))로 이웃을 찾고, 이웃의 유형 점수를 같은 유형 쿠폰에 부여.

실행: cd ml/results && python ../src/run_usercf.py  → B_usercf.csv, B_{split}_usercf_scores.pkl, B_final_ci.csv에 행 추가
"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle
from expB import *
from discovery import disc_eval

K_NEIGHBORS, WINDOW_DAYS = 50, 30


def window_events(ctx, exclude=None):
    """평가일 0시 이전 WINDOW_DAYS일의 전체 사용자 이벤트 (미래 정보 없음)"""
    day = ctx.t.astype('datetime64[D]')
    lo, hi = np.searchsorted(EV_T, [day - np.timedelta64(WINDOW_DAYS, 'D'), day])
    e = EV.iloc[lo:hi]
    if exclude is not None: e = e[~e.u.isin(exclude)]
    return e


def topk_neighbors(Q, X, self_idx, k=K_NEIGHBORS):
    """Q: 평가 사용자 × 차원, X: 전체 사용자 × 차원 (둘 다 희소). 코사인 상위 k명만 남긴 유사도 행렬(평가 사용자 × 전체 사용자)"""
    qn = np.sqrt(np.asarray(Q.multiply(Q).sum(1)).ravel()) + 1e-9
    xn = np.sqrt(np.asarray(X.multiply(X).sum(1)).ravel()) + 1e-9
    sim = np.asarray((Q @ X.T).todense()) / qn[:, None] / xn[None, :]
    sim[np.arange(len(self_idx)), self_idx] = 0.0          # 자기 자신은 이웃에서 제외
    if sim.shape[1] > k:
        cut = np.argpartition(-sim, k, axis=1)[:, k:]
        np.put_along_axis(sim, cut, 0.0, axis=1)
    return sp.csr_matrix(np.maximum(sim, 0.0))


def m_usercf_id(ctx, R):
    e = window_events(ctx, R.exclude)
    X = sp.csr_matrix((e.w.values, (e.u.values, e.ci.values)), shape=(NU, NC)); X.data = np.minimum(X.data, 3.0)
    Q = ctx.user_item().tocsr()                              # 평가 사용자 이력(추천 시각 이전, 시간 감쇠)
    W = topk_neighbors(Q, X, ctx.users)
    return np.asarray((W @ X[:, ctx.cands]).todense()) + tie(ctx)


def m_usercf_type(ctx, R, cfg='backoff'):
    c = R.tcfg[cfg]; e = window_events(ctx, R.exclude)
    X = sp.csr_matrix((e.w.values, (e.u.values, c['tinv'][e.ci.values])), shape=(NU, c['nt'])); X.data = np.log1p(X.data * 5)
    Q = sp.csr_matrix(np.log1p(ctx.user_type(c['tinv'], c['nt']) * 5))
    W = topk_neighbors(Q, X, ctx.users)
    return type_to_coupon(ctx, R, cfg, np.asarray((W @ X).todense()))


MODELS = {'UserCF(ID)': m_usercf_id, 'UserCF(타입)': m_usercf_type}

if __name__ == '__main__':
    rng = np.random.default_rng(0); rows, summ = [], []
    for split, cut, days in [('val', VAL_START, VAL_DAYS), ('test', TEST_START, TEST_DAYS)]:
        R = Regime(cut, type_cfgs=('backoff',), mf=False, dae=False)
        out, store, P = run_B(MODELS, days, R, keep_scores=True)
        out.insert(0, 'split', split); summ.append(out); print(out.round(4).to_string(index=False))
        pickle.dump(store, open(f'B_{split}_usercf_scores.pkl', 'wb'))
        for m, L in store.items():                           # 사용자-일 부트스트랩(다른 모델과 같은 방식, 1,000회)
            for disc in [False, True]:
                dfs = []
                for (ctx, pos), S in zip(P, L):
                    if disc:
                        d = disc_eval(S, ctx.cands, ctx.t, pos, ctx.seen() > 0)
                        if d is not None: dfs.append(d)
                    else:
                        dfs.append(evaluate(S, ctx, pos)[0])
                r = pd.concat(dfs); h = r.hit.values
                bs = [h[rng.integers(0, len(h), len(h))].mean() for _ in range(1000)]
                rows.append(dict(split=split, model=m, metric='발견' if disc else '전체', HR5=h.mean(), lo=np.percentile(bs, 2.5),
                                 hi=np.percentile(bs, 97.5), NDCG5=r.ndcg.mean(), HR5_new=r.hit_new.mean(), Div5=r['div'].mean(), n=len(h)))
    pd.concat(summ).to_csv('B_usercf.csv', index=False)
    ci = pd.read_csv('B_final_ci.csv'); ci = ci[~ci.model.isin(list(MODELS))]
    pd.concat([ci, pd.DataFrame(rows)]).to_csv('B_final_ci.csv', index=False)
    print(pd.DataFrame(rows).round(4).to_string(index=False))
