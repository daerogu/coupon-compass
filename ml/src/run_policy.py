"""v4 실험 E: 추천 정책 P1~P4 비교 (Ponpare 데이터 필요).

정책 (policies.py)
  P1 결정적 Top-5 [필수, 기준선]   P2 고정 T softmax 5개 추출 [필수]
  P3 Top-4 + 탐색 1칸, 행동 수 기반 동적 T(N) [필수]   P4 Top-4 + 장르 조회 수 보너스 탐색 1칸 [선택 비교]

평가 독립성 (사전 확정, 변경 금지)
  1) 모든 파라미터(T, Tmin/Tmax/τ, λ)는 검증 구간(06.10~16)에서만 고른다.
     규칙: 검증 HR@5와 검증 발견 HR@5가 모두 P1 − 2%p(우리가 정한 운영 허용치) 이상인 설정 중 Coverage 최대,
           Coverage 1%p 이내 동률은 NDCG@5 우선,
           만족하는 설정이 없으면 그 정책은 채택하지 않고 P1 유지 (policies.select_config).
  2) 고른 설정으로 테스트(06.17~22)를 한 번만 평가한다. 테스트 결과를 보고 파라미터를 다시 고르지 않는다.
     (v3 단계에서 테스트 결과를 이미 확인했다는 사실은 보고서에 별도로 명시한다.)
  3) 확률 정책은 추출 시드 N_SEEDS개로 반복해 평균±표준편차.

한계 (보고서에 명시): 과거 로그는 노출 정책과 무관하게 정해져 있으므로 오프라인에서는 탐색의 비용(HR 하락)과
노출 다양화(Coverage·Diversity·하위 순위 노출)만 측정된다. 탐색으로 선호를 더 빨리 알아내는 효과는 웹 노출 로그로만 검증 가능.
P4의 '장르 조회 수'는 Ponpare 조회 로그를 노출 이력의 proxy로 쓴 것이다 (조회 ≠ 우리가 보여준 것).

입력: final_main.py의 mlp_main_scores.pkl + tune_mlp 캐시(cache_val.pkl, cache_test.pkl)
출력: ml/results/E_policy_grid_val.csv, E_policy_selected.json, E_policy_test.csv
"""
import sys, os, json, itertools; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle
from tune_mlp import *
from policies import P1, P2, P3, P4, to_logit, select_config

MAX_DROP, COV_TIE, N_SEEDS = 0.02, 0.01, 10
NG = len(GENRES)
RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results')
DISC_W = 1 / np.log2(np.arange(2, 7))


def user_history_stats(days):
    """사용자-일별 (누적 행동 수 N, 장르별 행동 수, 장르별 조회 수). EVL과 같은 사용자 순서(ctx_B)."""
    out = []
    for d in days:
        ctx, _ = ctx_B(d); H = ctx.H; g = G_IDX[H.ci.values]; ul = H.ul.values
        act = np.zeros((ctx.nu, NG)); np.add.at(act, (ul, g), 1)
        view = np.zeros((ctx.nu, NG)); m = H.p.values == 0; np.add.at(view, (ul[m], g[m]), 1)
        out.append((act.sum(1), act, view))
    return out


def eval_policy(S_list, EVL, HS, pol, prm, seed, disc=False):
    rng = np.random.default_rng(seed)
    hit, ndcg, div, low, cov, xhit = [], [], [], [], [], []
    for S, (X, pos, seen, t, cands), (N, act, view) in zip(S_list, EVL, HS):
        L = to_logit(S); g = G_IDX[cands]; shown_all = set()
        for i in range(S.shape[0]):
            s = L[i].copy(); P = set(pos[i])
            if disc:
                s[seen[i]] = -1e9; P = {p for p in P if not seen[i, p]}
                if not P: continue
            rank = np.empty(len(s), int); rank[np.argsort(-s)] = np.arange(len(s))
            if pol == 'P1': r = P1(s)
            elif pol == 'P2': r = P2(s, prm['T'], rng)
            elif pol == 'P3': r = P3(s, g, act[i], N[i], rng, Tmin=prm['Tmin'], Tmax=prm['Tmax'], tau=prm['tau'])
            else: r = P4(s, g, view[i], rng, lam=prm['lam'], T=prm['T'])
            sh = r['shown']; rel = np.isin(sh, list(P)).astype(float)
            hit.append(rel.max() if len(sh) else 0.0)
            ndcg.append((rel * DISC_W[:len(sh)]).sum() / DISC_W[:min(len(P), 5)].sum())
            div.append(len(set(g[sh]))); low.append(float((rank[sh] >= 5).mean()) if len(sh) else 0.0)
            if r['explore'].any(): xhit.append(float(rel[r['explore']].max()))
            shown_all.update(cands[sh].tolist())
        cov.append(len(shown_all) / len(cands))
    return dict(HR5=np.mean(hit), NDCG5=np.mean(ndcg), Div5=np.mean(div), LowRankShare=np.mean(low),
                Coverage=np.mean(cov), ExploreSlotHR=np.mean(xhit) if xhit else np.nan, n=len(hit))


def run(split, S_list, EVL, HS, configs, disc=False):
    rows = []
    for pol, prm in configs:
        rs = pd.DataFrame([eval_policy(S_list, EVL, HS, pol, prm, sd, disc) for sd in (range(N_SEEDS) if pol != 'P1' else [0])])
        m, sd = rs.mean(numeric_only=True), rs.std(numeric_only=True).fillna(0)
        rows.append(dict(split=split, metric='발견' if disc else '전체', policy=pol, params=json.dumps(prm),
                         **m.to_dict(), **{k + '_sd': sd[k] for k in ['HR5', 'NDCG5', 'Coverage', 'Div5', 'LowRankShare']}))
    return pd.DataFrame(rows)


GRID = {'P2': [dict(T=T) for T in [0.25, 0.5, 1.0, 2.0]],
        'P3': [dict(Tmin=a, Tmax=b, tau=c) for a, b, c in itertools.product([0.25, 0.5], [1.0, 2.0, 4.0], [3.0, 10.0])],
        'P4': [dict(lam=l, T=T) for l, T in itertools.product([0.25, 0.5, 1.0, 2.0], [0.5, 1.0])]}

if __name__ == '__main__':
    res = pickle.load(open('mlp_main_scores.pkl', 'rb'))
    # ---------- 1) 검증: 격자 평가와 선정 ----------
    _, EVL_v = build_cache(VAL_START, VAL_DAYS, 'val'); HS_v = user_history_stats(VAL_DAYS)
    cfgs = [('P1', {})] + [(p, prm) for p in ['P2', 'P3', 'P4'] for prm in GRID[p]]
    gv = run('val', res['val'][0], EVL_v, HS_v, cfgs)
    gvd = run('val', res['val'][0], EVL_v, HS_v, cfgs, disc=True)   # 발견 HR도 허용 하락 확인
    gv = gv.merge(gvd[['policy', 'params', 'HR5', 'NDCG5', 'Coverage']].rename(columns={'HR5': 'discHR5', 'NDCG5': 'discNDCG5', 'Coverage': 'discCoverage'}), on=['policy', 'params'])
    base = gv[gv.policy == 'P1'].iloc[0]
    gv['ok_disc'] = gv.discHR5 >= base.discHR5 - MAX_DROP - 1e-12   # 발견 HR 하락도 2%p 이내여야 후보
    gv['ok_hr'] = gv.HR5 >= base.HR5 - MAX_DROP - 1e-12
    gv.to_csv(os.path.join(RES, 'E_policy_grid_val.csv'), index=False)
    sel = {'규칙': f'검증 HR@5 ≥ P1−{MAX_DROP:.2f} 그리고 검증 발견 HR@5 ≥ P1−{MAX_DROP:.2f}, Coverage 최대(1%p 이내 동률은 NDCG@5), 미충족 시 P1 유지',
           '평가 점수': '순수 Feature-MLP 5시드 점수 (웹 운영 점수(행동 0건 결합·관심 프로필)와 다름 → 웹 정책은 별도 동일 조건 검증)',
           'P1_val_HR5': float(base.HR5), 'P1_val_discHR5': float(base.discHR5), 'P1_val_NDCG5': float(base.NDCG5), 'P1_val_Coverage': float(base.Coverage)}
    chosen = [('P1', {})]
    for p in ['P2', 'P3', 'P4']:
        g = gv[(gv.policy == p) & gv.ok_disc].to_dict('records'); best = select_config(g, base.HR5, MAX_DROP, COV_TIE)
        sel[p] = json.loads(best['params']) if best else '미채택(조건 불충족) → P1 유지'
        if best: chosen.append((p, json.loads(best['params'])))
    # 최종 운영 정책: 채택된 후보 중 같은 규칙을 한 번 더 적용
    cand = [r for r in gv[gv.ok_disc].to_dict('records') if (r['policy'], json.loads(r['params'])) in chosen and r['policy'] != 'P1']
    best = select_config(cand, base.HR5, MAX_DROP, COV_TIE)
    sel['최종_운영정책'] = (best['policy'] + ' ' + best['params']) if best else 'P1'
    json.dump(sel, open(os.path.join(RES, 'E_policy_selected.json'), 'w'), ensure_ascii=False, indent=1)
    print(json.dumps(sel, ensure_ascii=False, indent=1), flush=True)
    # ---------- 2) 테스트: 고른 설정으로 한 번만 ----------
    _, EVL_t = build_cache(TEST_START, TEST_DAYS, 'test'); HS_t = user_history_stats(TEST_DAYS)
    out = pd.concat([run('test', res['test'][0], EVL_t, HS_t, chosen), run('test', res['test'][0], EVL_t, HS_t, chosen, disc=True)])
    out.to_csv(os.path.join(RES, 'E_policy_test.csv'), index=False)
    print(out.round(4).to_string(index=False))
