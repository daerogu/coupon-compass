"""실험 C: 신규 사용자 k-truncation
- holdout = 2012-05-01 이후 처음 활동한 사용자 (모델 학습에서 완전히 제외)
- 모든 학습형 모델은 2012-05-01 이전 데이터·비-holdout 사용자로만 학습 (시간·사용자 누수 차단)
- 사용자별 최초 k개 행동만 이력으로 사용, 시점 τ_k(k번째 행동 직후)에 판매 중인 쿠폰을 후보로,
  τ_k 이후 24시간 내 구매(후보 내)를 정답으로 평가. k=0은 첫 행동 직전.
"""
from expB import *

ALLFIRST = pd.concat([VIS[['USER_ID_hash', 'I_DATE']], DET[['USER_ID_hash', 'I_DATE']]]).groupby('USER_ID_hash').I_DATE.min()
HOLD = UIDS.get_indexer(ALLFIRST[ALLFIRST >= C_CUTOFF].index)
HOLD = HOLD[HOLD >= 0]
C_VAL = HOLD[HOLD % 2 == 0]; C_TEST = HOLD[HOLD % 2 == 1]
KS = [0, 1, 3, 5, 10]
WIN = np.timedelta64(24, 'h')
# v4 P0: 정답 구간 (τ, τ+24h]가 로그 관측 종료(2012-06-23 23:59)를 넘으면 정답이 잘린다 → 평가에서 제외
OBS_END = np.datetime64(max(EV.t.max(), PUR.t.max()))
C_DROPPED = {'obs_window': 0}

def build_events(users, ks=KS):
    """(u, k, tau, history df, target coupon set)"""
    E_ = EV[EV.u.isin(users)].sort_values(['u', 't'])
    P_ = PUR[PUR.u.isin(users)]
    out = []
    for u, e in E_.groupby('u'):
        e = e.reset_index(drop=True); pu = P_[P_.u == u]
        for k in ks:
            if k > len(e) - 1: continue  # k번째 이후 행동이 있어야 예측 대상이 생김
            tau = (e.t.iloc[0] - np.timedelta64(1, 's')) if k == 0 else (e.t.iloc[k - 1] + np.timedelta64(1, 's'))
            tau = np.datetime64(tau)
            if tau + WIN > OBS_END: C_DROPPED['obs_window'] += 1; continue  # v4 P0: 관측기간 부족
            cands = np.where((DISPFROM <= tau) & (DISPEND > tau))[0]
            tg = pu[(pu.t.values > tau) & (pu.t.values <= tau + WIN) & np.isin(pu.ci.values, cands)]
            if len(tg) == 0: continue
            H = e.iloc[:k].copy(); H['ul'] = 0
            out.append((u, k, tau, H, cands, set(tg.ci.values.tolist())))
    return out

def run_C(models, events, R):
    rows = []; store = {m: [] for m in models}; meta = []
    for (u, k, tau, H, cands, tg) in events:
        ctx = Ctx(tau, [u], H, cands); ctx.user_global = np.array([u])
        pos = [{ctx.cpos[c] for c in tg}]
        meta.append((u, k, tau, cands, pos))
        for m, f in models.items():
            S = f(ctx, R); df, _ = evaluate(S, ctx, pos)
            rows.append(dict(model=m, k=k, u=u, **df.iloc[0].to_dict())); store[m].append(S)
    return pd.DataFrame(rows), store, meta

def build_C_regime():
    R = Regime(C_CUTOFF, exclude=HOLD, type_cfgs=('backoff',))
    days = pd.date_range(C_CUTOFF - pd.Timedelta(days=29), periods=28)
    n, pr = train_learned(R, days, exclude=HOLD); print('C train rows', n, round(pr, 3))
    return R
