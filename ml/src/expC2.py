"""v4 실험 C-2: 공통 표본 콜드스타트 분석 (Ponpare 데이터 필요).

C-1(v3 expC)은 k마다 평가 시점·후보·정답·대상자가 달라 k끼리 비교할 수 없었다.
C-2는 행동 정보량의 효과만 분리한다.
  - 대상   : k=10 시점이 있는 holdout 사용자(C_TEST, 2012-05-01 이후 첫 활동, 모든 학습에서 제외)
  - 고정   : k=10 시점 tau10, 그 시점 후보군, (tau10, tau10+24h] 구매 정답
  - 발견 정답도 고정: k=10까지의 전체 이력에서 아직 보지 않은 쿠폰만 정답
  - 변경   : 모델에 주는 이력만 처음 0/1/3/5/10건. 프로필·최근 조회·유형 선호 등 파생 feature는
             Ctx/features가 허용된 이력(H)만으로 다시 계산한다.
  - 보고   : 사용자 단위 bootstrap 95% CI (1,000회)
한계: 행동이 10건 이상인 사용자만 남으므로 신규 사용자 전체를 대표하지 않는다.

모델: C용 Regime(R_C.pkl, run_C.py 산출)과 run_C_mlp.py와 같은 5시드 Feature-MLP, 비교군 Pop(타입)·DAE(타입).
출력: ml/results/C2_common_rows.csv, C2_common_summary.csv
"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle, json
from tune_mlp import *
from expC import *

KS2 = [0, 1, 3, 5, 10]
KMAX = 10
DROP = {'obs_window': 0}
RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results')


def build_common(users):
    """(u, tau10, cands10, 정답 집합, 발견 정답 집합, 사용자 이벤트 df)"""
    E_ = EV[EV.u.isin(users)].sort_values(['u', 't']); P_ = PUR[PUR.u.isin(users)]
    out = []
    for u, e in E_.groupby('u'):
        e = e.reset_index(drop=True)
        if len(e) < KMAX + 1: continue  # k=10 이후 행동이 있어야 예측 대상이 생김 (expC와 같은 조건)
        tau = np.datetime64(e.t.iloc[KMAX - 1] + np.timedelta64(1, 's'))
        cands = np.where((DISPFROM <= tau) & (DISPEND > tau))[0]
        pu = P_[P_.u == u]
        tg = set(pu[(pu.t.values > tau) & (pu.t.values <= tau + WIN) & np.isin(pu.ci.values, cands)].ci.values.tolist())
        if not tg: continue  # 정답이 없으면 원래 평가 대상이 아님
        # v4.1: 관측기간 제외는 '정답이 있어 원래 평가 대상이던 사용자'만 센다 (2명과 코드 집계 3건 구분)
        if tau + WIN > OBS_END: DROP['obs_window'] += 1; continue
        seen10 = set(e.ci.iloc[:KMAX].tolist())
        out.append((u, tau, cands, tg, tg - seen10, e))
    return out


LEAK = []

def run_common(models, common, R):
    rows = []
    for (u, tau, cands, tg, tg_disc, e) in common:
        for k in KS2:
            H = e.iloc[:k].copy(); H['ul'] = 0
            ctx = Ctx(tau, [u], H, cands); ctx.user_global = np.array([u])
            pos = [{ctx.cpos[c] for c in tg}]
            # 진단: 숨긴 이력(k~9번째 행동)이 글로벌 인기 집계(조회·구매 수)에 섞인 비율.
            # 글로벌 통계는 '추천 시점의 서비스 전체 로그'라는 외생 정보로 고정해 쓰고, 혼입 크기를 보고한다.
            hid = e.iloc[k:KMAX]; hid = hid[hid.ci.isin(cands)]
            if k < KMAX:
                pc, vc = pop_counts(tau, cands); tot = pc.sum() + vc.sum()
                LEAK.append(dict(u=u, k=k, hidden_events_on_cands=len(hid), share_of_global_counts=len(hid) / max(tot, 1),
                                 max_share_single_coupon=float(max([(hid.ci == c).sum() / max(pc[i] + vc[i], 1) for i, c in enumerate(cands) if (hid.ci == c).any()] or [0]))))
            for m, f in models.items():
                S = f(ctx, R)
                top = np.argsort(-S[0])[:5]
                hit = float(np.isin(top, list(pos[0])).any())
                dh = np.nan
                if tg_disc:  # 발견: k=10 기준으로 이미 본 쿠폰은 후보·정답에서 제외 (k와 무관하게 고정)
                    S2 = S[0].copy(); S2[np.isin(cands, list(set(e.ci.iloc[:KMAX])))] = -1e9
                    t2 = np.argsort(-S2)[:5]; t2 = t2[S2[t2] > -1e8]
                    dh = float(np.isin(cands[t2], list(tg_disc)).any())
                rows.append(dict(model=m, u=u, k=k, hit=hit, disc_hit=dh))
    return pd.DataFrame(rows)


def boot_ci(x, users, n=1000, seed=0):
    rng = np.random.default_rng(seed); uu = np.unique(users); g = pd.Series(x).groupby(users)
    s, c = g.sum(), g.count(); bs = []
    for _ in range(n):
        pick = rng.choice(uu, len(uu)); bs.append(s.loc[pick].sum() / c.loc[pick].sum())
    return np.percentile(bs, [2.5, 97.5])


if __name__ == '__main__':
    R = pickle.load(open('R_C.pkl', 'rb'))
    TR = []
    for d in pd.date_range(C_CUTOFF - pd.Timedelta(days=29), periods=28):
        ctx, pos = ctx_B(d, HOLD); X = features(ctx, R, ctx.user_global); TR.append((X.astype(np.float32), pos, ctx.seen() > 0))
    ps = []
    for s in range(5):
        X, y = sample(TR, 10, seed=s); ps.append(fit_mlp(X, y, (64, 32), 1e-2, seed=s))
    def mlp_score(ctx, R_):
        X = features(ctx, R_, ctx.user_global).astype(np.float32); nu, nc, F = X.shape
        return np.mean([p(X.reshape(-1, F)) for p in ps], 0).reshape(nu, nc) + tie(ctx)
    models = {'Feature-MLP(메인)': mlp_score, 'Pop(타입)': m_poptype(), 'DAE(타입)': m_dae()}
    common = build_common(C_TEST)
    print('C-2 공통 표본 사용자 수:', len(common), '발견 정답이 있는 사용자:', sum(1 for c in common if c[4]), '관측기간 부족 제외:', DROP)
    df = run_common(models, common, R); df.to_csv(os.path.join(RES, 'C2_common_rows.csv'), index=False)
    out = []
    for (m, k), g in df.groupby(['model', 'k']):
        lo, hi = boot_ci(g.hit.values, g.u.values)
        gd = g.dropna(subset=['disc_hit'])
        dlo, dhi = boot_ci(gd.disc_hit.values, gd.u.values) if len(gd) else (np.nan, np.nan)
        out.append(dict(model=m, k=k, n=len(g), HR5=g.hit.mean(), HR5_lo=lo, HR5_hi=hi,
                        n_disc=len(gd), discHR5=gd.disc_hit.mean(), disc_lo=dlo, disc_hi=dhi))
    o = pd.DataFrame(out); o.to_csv(os.path.join(RES, 'C2_common_summary.csv'), index=False)
    lk = pd.DataFrame(LEAK); lk.to_csv(os.path.join(RES, 'C2_global_count_leak.csv'), index=False)
    print('숨긴 이력의 글로벌 집계 혼입 (k별 평균):'); print(lk.groupby('k')[['hidden_events_on_cands', 'share_of_global_counts', 'max_share_single_coupon']].mean().round(5).to_string())
    json.dump(dict(n_users=len(common), n_disc_users=sum(1 for c in common if c[4]), dropped=DROP), open(os.path.join(RES, 'C2_sample.json'), 'w'), ensure_ascii=False)
    print(o.round(3).to_string(index=False))
