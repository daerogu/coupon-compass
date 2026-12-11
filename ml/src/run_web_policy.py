"""v4.1 실험 E-web: 실제 웹 점수 체계 기준 P1/P4 재검증.

오프라인 P4(run_policy.py)는 순수 Feature-MLP logit으로 T=0.5, λ=0.25를 골랐다. 웹은 점수 체계가 달라
같은 T·λ가 같은 탐색 강도를 보장하지 않는다. 그래서 웹 엔진과 똑같은 점수·후처리로 다시 고른다.

웹 점수 (apps/api/scorer.py와 동일)
  mode0 (행동 0건): k0_blend = w_mlp·rank(MLP) + w_pop·rank(유형 인기) + w_dae·rank(DAE)   (w = web_params.py: 실험 C-val 선택)
  mode1 (행동 ≥1건): rank(MLP) + α·rank(관심 프로필 = 콘텐츠 코사인), α = 0.1 (실험 C-val 선택)
  공통: 이미 본 쿠폰은 피드에서 제외('최근 본 혜택'으로 분리) → 평가는 발견 기준(안 본 쿠폰 정답만)
정책
  W1 (현재 웹 = P1): 다양성 재정렬 λd=0.02로 5개
  W4 (P4 웹판): 다양성 재정렬로 4개 + 5번째 칸 = 나머지에서 softmax((S + λ·√(ln(V+1)/(N_g+1)))/T) 추출
                N_g = 사용자의 장르별 조회 수 (Ponpare 조회 로그 = 노출 수 proxy. 웹에서는 실제 노출 수와 구분해 기록)
선정 (사전 확정, 모드별, 검증 구간만): HR@5 ≥ W1 − 2%p 중 Coverage 최대, 1%p 이내 동률은 NDCG@5, 미충족 시 W1 유지.
테스트는 선택된 설정으로 1회만. 추출 시드 10개.

평가 행: 실험 B(기존 사용자, 06.10~16 / 06.17~22) + 실험 C(신규 사용자 holdout, C-val / C-test)
출력: ml/results/E_web_grid_val.csv, E_web_selected.json, E_web_test.csv
"""
import sys, os, json, itertools; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle
from expB import *
from policies import genre_bonus, softmax, _gumbel_order, select_config

from web_params import web_params   # v4.5.5: model_web.json 대신 실험 결과에서 직접 (내보내기 전에도 실행 가능)
M = web_params()
K0, ALPHA, LAMD = M['k0_blend'], M['profile_alpha'], M['diversity_lambda']
MAX_DROP, COV_TIE, N_SEEDS = 0.02, 0.01, 10
NG = len(GENRES)
RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results')
DW = 1 / np.log2(np.arange(2, 7))


def rp(s):  # scorer.Engine.rank_pct와 동일 (stable)
    r = np.empty(len(s)); r[np.argsort(s, kind='stable')] = np.arange(len(s)); return r / max(len(s) - 1, 1)


def diversify(S, genre, k, lam):  # scorer.Engine.diversify와 동일
    P = rp(S); valid = S > -1e8; cnt = {}; chosen = []
    for _ in range(min(k, int(valid.sum()))):
        adj = P - lam * np.array([cnt.get(g, 0) for g in genre]); adj[~valid] = -1e9; adj[chosen] = -1e9
        j = int(np.argmax(adj)); chosen.append(j); cnt[genre[j]] = cnt.get(genre[j], 0) + 1
    return chosen


def web_score(mode, mlp, pop, dae, content):
    if mode == 0: return K0['mlp'] * rp(mlp) + K0['pop_type'] * rp(pop) + K0['dae'] * rp(dae)
    return rp(mlp) + ALPHA * rp(np.round(content, 9))


def rows_B(split):
    """(day, mode, S, genre, views_by_genre, unseen positives, cands)"""
    st, _ = pickle.load(open(f'B_{split}_scores.pkl', 'rb')); Sm, _ = pickle.load(open('mlp_main_scores.pkl', 'rb'))[split]
    out = []
    for di, d in enumerate(VAL_DAYS if split == 'val' else TEST_DAYS):
        ctx, pos = ctx_B(d); seen = ctx.seen() > 0; H = ctx.H; g = G_IDX[ctx.cands]
        nact = np.bincount(H.ul.values, minlength=ctx.nu)
        view = np.zeros((ctx.nu, NG)); m = H.p.values == 0; np.add.at(view, (H.ul.values[m], G_IDX[H.ci.values[m]]), 1)
        for i in range(ctx.nu):
            mode = 0 if nact[i] == 0 else 1
            S = web_score(mode, Sm[di][i], st['Pop(타입)'][di][i], st['DAE(타입)'][di][i], st['Content'][di][i])
            S[seen[i]] = -1e9; P = {p for p in pos[i] if not seen[i, p]}
            if P: out.append((str(d.date()), mode, S, g, view[i], P, ctx.cands))
    return out


def rows_C(split):
    st, mt = pickle.load(open(f'C_{split}_scores.pkl', 'rb')); ev = pickle.load(open(f'C_{split}_events.pkl', 'rb'))
    out = []
    for i, (u, k, tau, H, cands, tg) in enumerate(ev):
        mode = 0 if k == 0 else 1; g = G_IDX[cands]
        S = web_score(mode, st['Feature-MLP(메인)'][i][0], st['Pop(타입)'][i][0], st['DAE(타입)'][i][0], st['Content'][i][0])
        seen = np.isin(cands, list(set(H.ci.values.tolist()))); S[seen] = -1e9
        P = {p for p in mt[i][4][0] if not seen[p]}
        view = np.bincount(G_IDX[H.ci.values[H.p.values == 0]], minlength=NG).astype(float)
        if P: out.append((str(pd.Timestamp(tau).date()), mode, S, g, view, P, cands))
    return out


def evaluate_rows(rows, pol, prm, seed):
    rng = np.random.default_rng(seed); hit, nd, dv, xh = [], [], [], []; shown_day, cand_day = {}, {}
    for day, mode, S, g, view, P, cands in rows:
        top = diversify(S, g, 5 if pol == 'W1' else 4, LAMD)
        if pol == 'W4' and len(top) == 4:
            pool = S > -1e8; pool[top] = False
            if pool.any():
                sb = S + genre_bonus(g, view, prm['lam']); j = int(_gumbel_order(sb, prm['T'], rng, pool)[0]); top = top + [j]
                xh.append(float(j in P))
        sh = np.array(top, int); rel = np.isin(sh, list(P)).astype(float)
        hit.append(rel.max() if len(sh) else 0.0); nd.append((rel * DW[:len(sh)]).sum() / DW[:min(len(P), 5)].sum())
        dv.append(len(set(g[sh]))); shown_day.setdefault(day, set()).update(cands[sh].tolist()); cand_day.setdefault(day, set()).update(cands.tolist())
    cov = np.mean([len(shown_day[d]) / len(cand_day[d]) for d in shown_day])
    return dict(HR5=np.mean(hit), NDCG5=np.mean(nd), Div5=np.mean(dv), Coverage=cov, ExploreSlotHR=np.mean(xh) if xh else np.nan, n=len(hit))


def run(tag, rows, configs):
    out = []
    for pol, prm in configs:
        rs = pd.DataFrame([evaluate_rows(rows, pol, prm, s) for s in (range(N_SEEDS) if pol == 'W4' else [0])])
        m, sd = rs.mean(), rs.std().fillna(0)
        out.append(dict(set=tag, policy=pol, params=json.dumps(prm), **m.to_dict(), HR5_sd=sd.HR5, Coverage_sd=sd.Coverage))
    return pd.DataFrame(out)


GRID = [dict(T=T, lam=l) for T, l in itertools.product([0.01, 0.02, 0.05, 0.1, 0.2], [0.0, 0.01, 0.02, 0.05, 0.1])]

if __name__ == '__main__':
    val = rows_B('val') + rows_C('val'); test = rows_B('test') + rows_C('test')
    print('검증 행', len(val), '테스트 행', len(test), {m: sum(r[1] == m for r in val) for m in (0, 1)}, flush=True)
    sel, grids, chosen = {'규칙': 'mode별 검증 HR@5(발견 기준) ≥ W1−0.02 중 Coverage 최대(1%p 동률 NDCG), 미충족 시 W1 유지',
                          '점수': 'apps/api/model_web.json의 실제 웹 점수(k0_blend, profile_alpha, diversity_lambda) — 이미 본 쿠폰 제외'}, [], {}
    for mode in (0, 1):
        rv = [r for r in val if r[1] == mode]
        g = run(f'val-mode{mode}', rv, [('W1', {})] + [('W4', p) for p in GRID]); grids.append(g)
        base = g[g.policy == 'W1'].iloc[0]; best = select_config(g[g.policy == 'W4'].to_dict('records'), base.HR5, MAX_DROP, COV_TIE)
        chosen[mode] = json.loads(best['params']) if best else None
        sel[f'mode{mode}'] = dict(W1_HR5=float(base.HR5), W1_Coverage=float(base.Coverage), n=int(base.n),
                                  선택=('W4 ' + best['params']) if best else 'W1 유지(조건 불충족)')
    pd.concat(grids).to_csv(os.path.join(RES, 'E_web_grid_val.csv'), index=False)
    json.dump(sel, open(os.path.join(RES, 'E_web_selected.json'), 'w'), ensure_ascii=False, indent=1); print(json.dumps(sel, ensure_ascii=False, indent=1), flush=True)
    outs = []
    for mode in (0, 1):
        rt = [r for r in test if r[1] == mode]
        cfg = [('W1', {})] + ([('W4', chosen[mode])] if chosen[mode] else [])
        outs.append(run(f'test-mode{mode}', rt, cfg))
    t = pd.concat(outs); t.to_csv(os.path.join(RES, 'E_web_test.csv'), index=False); print(t.round(4).to_string(index=False))
