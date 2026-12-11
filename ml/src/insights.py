"""v4.3 사후 분석(재학습 없음): 저장된 점수 행렬(ml/results/*.pkl)만으로 계산한다.

1) I_paired_bootstrap.csv : 메인 MLP와 비교 모델의 사용자-일 단위 대응(paired) 부트스트랩 2,000회
                            (HR@5·NDCG@5 차이의 95% CI, MLP가 앞선 재표본 비율)
2) I_segments.csv         : 사용자 이력량(행동 수 3분위)·구매 이력 유무·정답이 당일 신규 쿠폰인지에 따른 HR@5
3) I_tradeoff.csv         : 정확도-다양성 좌표(다양성 재정렬 λ, 오프라인 정책 P1·P2·P4, 웹 W1·W4, 관심 프로필 α)
4) I_cases.json           : 같은 사용자-일에서 MLP·LightGBM·ItemCF·유형 인기 Top-5 비교 사례(성공 2·실패 2, 선정 규칙 고정)
5) I_genre_decomp.json    : 웹 카탈로그에서 희소 장르(레저) 추천 부족의 원인 분해(공급·모델 순위·다양성·탐색 칸)
6) I_cluster_bootstrap.csv: v4.4 — 같은 사용자가 여러 날 등장하는 의존성을 반영한 사용자 단위 클러스터 부트스트랩 2,000회
7) I_new_answer.csv       : v4.4 — 정답에 신규 쿠폰이 있는 사용자-일에서 「신규 정답 쿠폰 자체」를 Top-5에 넣었는지(신규 정답 적중률)
선정·튜닝 없음. 테스트 결과로 모델이나 정책을 바꾸지 않는다. 실행: python ml/src/insights.py
"""
import os, sys, json, pickle
import numpy as np, pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
R = os.path.join(ROOT, 'ml', 'results')
ld = lambda f: pickle.load(open(os.path.join(R, f), 'rb'))
FEAT = json.load(open(os.path.join(ROOT, 'apps', 'api', 'model_web.json'), encoding='utf-8'))['feat_names']
FI = {n: i for i, n in enumerate(FEAT)}
GENRES = [n[2:] for n in FEAT if n.startswith('g_')]
G0 = FI['g_' + GENRES[0]]
K = 5
disc = 1 / np.log2(np.arange(2, K + 2))


def eval_users(split, EVL):
    """사용자-일의 사용자 ID(재학습 없음). ctx_B와 같은 규칙: 그날 12시~24시간 안에 판매 중 쿠폰을 산 사용자의 정렬된 고유값."""
    import core
    out = []
    for X, pos, seen, t, cands in EVL:
        t = np.datetime64(t); w = t + np.timedelta64(24, 'h'); cset = set(np.asarray(cands).tolist())
        i0, i1 = np.searchsorted(core.PUR.t.values, [t, w], side='right')
        f = core.PUR.iloc[i0:i1]; f = f[f.ci.isin(cset)]
        u = np.unique(f.u.values); assert len(u) == X.shape[0], (len(u), X.shape)
        out.append(u)
    return np.concatenate(out)


def load(split):
    mlp = ld('mlp_main_scores.pkl')[split]
    st, _ = ld(f'B_{split}_scores.pkl'); jx = ld(f'B_{split}_jax_scores.pkl')
    TR, EVL = ld(f'cache_{split}.pkl')
    S = {'Feature-MLP(메인)': mlp[0], **{k: st[k] for k in ['LightGBM', 'ItemCF(ID)', 'Pop(타입)', 'DAE(타입)', 'BPR-MF(타입)', 'Content+지역', 'Random']},
         'NeuMF(유형)': jx['NeuMF(유형)'], 'GRU(유형 시퀀스)': jx['GRU(유형 시퀀스)']}
    return S, mlp[1], EVL


def rows(Slist, meta):
    hit, ndcg = [], []
    for Sd, (pos, seen, t, cands) in zip(Slist, meta):
        top = np.argsort(-Sd, axis=1)[:, :K]
        for i in range(Sd.shape[0]):
            P = pos[i]; rel = np.isin(top[i], list(P)).astype(float)
            hit.append(rel.max()); ndcg.append((rel * disc).sum() / disc[:min(len(P), K)].sum())
    return np.array(hit), np.array(ndcg)


out_boot, out_seg, out_clu, out_new = [], [], [], []
for split in ['val', 'test']:
    S, meta, EVL = load(split)
    H = {m: rows(L, meta) for m, L in S.items()}
    hm, nm = H['Feature-MLP(메인)']
    rng = np.random.default_rng(0); n = len(hm); idx = rng.integers(0, n, (2000, n))
    for m in S:
        if m == 'Feature-MLP(메인)': continue
        ho, no = H[m]
        for met, a, b in [('HR5', hm, ho), ('NDCG5', nm, no)]:
            d = a - b; bs = d[idx].mean(1)
            out_boot.append(dict(split=split, other=m, metric=met, mlp=a.mean(), other_val=b.mean(), diff=d.mean(),
                                 lo=np.percentile(bs, 2.5), hi=np.percentile(bs, 97.5), mlp_ahead_share=(bs > 0).mean(), n=n))
    # 사용자 단위 클러스터 부트스트랩: 사용자를 복원추출하고 그 사용자의 모든 사용자-일을 함께 넣는다
    uid = eval_users(split, EVL); uu, inv = np.unique(uid, return_inverse=True); nu = len(uu)
    rng2 = np.random.default_rng(0); W = np.stack([np.bincount(rng2.integers(0, nu, nu), minlength=nu) for _ in range(2000)])  # (B, 사용자) 추출 횟수
    cnt_u = np.bincount(inv, minlength=nu)
    for m in ['LightGBM', 'ItemCF(ID)', 'Pop(타입)', 'NeuMF(유형)']:
        for met, a, b in [('HR5', hm, H[m][0]), ('NDCG5', nm, H[m][1])]:
            du = np.bincount(inv, weights=a - b, minlength=nu)  # 사용자별 차이 합
            bs = (W @ du) / (W @ cnt_u)
            out_clu.append(dict(split=split, other=m, metric=met, diff=(a - b).mean(), lo=np.percentile(bs, 2.5), hi=np.percentile(bs, 97.5),
                                mlp_ahead_share=(bs > 0).mean(), n_user_days=n, n_users=nu, days_per_user=n / nu))
    # 세그먼트: 사용자 이력량(u_log_n 3분위), 구매 이력(u_log_np>0), 정답이 당일 신규 쿠폰
    ulog = np.concatenate([e[0][:, 0, FI['u_log_n']] for e in EVL]); unp = np.concatenate([e[0][:, 0, FI['u_log_np']] for e in EVL])
    q1, q2 = np.quantile(ulog, [1 / 3, 2 / 3])
    seg_act = np.where(ulog <= q1, '이력 적음(하위 1/3)', np.where(ulog <= q2, '이력 중간', '이력 많음(상위 1/3)'))
    seg_buy = np.where(unp > 0, '구매 이력 있음', '조회만 있음')
    ans_new = np.concatenate([[any(e[0][i, p, FI['is_new']] > 0.5 for p in pos_i) for i, pos_i in enumerate(e[1])] for e in EVL])
    seg_new = np.where(ans_new, '정답에 당일 신규 쿠폰 포함', '정답이 기존 쿠폰만')
    for seg_name, seg in [('이력량', seg_act), ('구매 이력', seg_buy), ('정답 쿠폰', seg_new)]:
        for g in pd.unique(seg):
            mask = seg == g
            for m in ['Feature-MLP(메인)', 'LightGBM', 'ItemCF(ID)', 'Pop(타입)', 'NeuMF(유형)']:
                out_seg.append(dict(split=split, segment=seg_name, group=g, model=m, HR5=H[m][0][mask].mean(), n=int(mask.sum())))
    # 신규 정답 적중률: 정답 중 당일 신규 쿠폰만 정답으로 보고, 그 쿠폰이 Top-5에 들었는지
    newpos = [[{p for p in pos_i if e[0][i, p, FI['is_new']] > 0.5} for i, pos_i in enumerate(e[1])] for e in EVL]
    for m in ['Feature-MLP(메인)', 'LightGBM', 'ItemCF(ID)', 'Pop(타입)', 'NeuMF(유형)']:
        hits = []
        for Sd, NP in zip(S[m], newpos):
            top = np.argsort(-Sd, axis=1)[:, :K]
            hits += [float(np.isin(top[i], list(P)).any()) for i, P in enumerate(NP) if P]
        out_new.append(dict(split=split, model=m, HR5_new_answer=float(np.mean(hits)), n=len(hits),
                            HR5_segment=float(H[m][0][ans_new].mean())))
    if split == 'test':
        # ---------- 사례 (선정 규칙 고정) ----------
        tops = {m: [np.argsort(-Sd, axis=1)[:, :K] for Sd in S[m]] for m in ['Feature-MLP(메인)', 'LightGBM', 'ItemCF(ID)', 'Pop(타입)']}
        recs = []
        for d, (X, pos, seen, t, cands) in enumerate(EVL):
            for i in range(X.shape[0]):
                P = pos[i]; h = {m: bool(np.isin(tops[m][d][i], list(P)).any()) for m in tops}
                recs.append((d, i, h, ulog[sum(e[0].shape[0] for e in EVL[:d]) + i]))
        def desc(X, i, j):
            g = GENRES[int(np.argmax(X[i, j, G0:G0 + len(GENRES)]))]
            return dict(genre=g, price=int(round(float(np.expm1(X[i, j, FI['log_price']])))) if X[i, j, FI['log_price']] < 20 else None,
                        rate=int(X[i, j, FI['rate']]), is_new=bool(X[i, j, FI['is_new']] > 0.5), seen=bool(X[i, j, FI['seen_w']] > 0),
                        region_match=bool(X[i, j, FI['pref_in_area']] > 0) or float(X[i, j, FI['ken_share']]) > 0)
        def case(kind, rule, pick):
            for d, i, h, ul in recs:
                X, pos, seen, t, cands = EVL[d]
                if pick(d, i, h, ul, X, pos):
                    ans = sorted(pos[i])
                    return dict(kind=kind, rule=rule, day=str(t)[:10], user_actions_log=float(round(ul, 2)),
                                answer=[desc(X, i, j) for j in ans],
                                top5={m: [dict(rank=r + 1, hit=bool(j in pos[i]), **desc(X, i, j)) for r, j in enumerate(tops[m][d][i])] for m in tops},
                                hits=h)
            return None
        cases = [
            case('성공', 'MLP 적중·ItemCF·유형 인기 모두 실패, 정답이 당일 신규 쿠폰(첫 사례)',
                 lambda d, i, h, ul, X, pos: h['Feature-MLP(메인)'] and not h['ItemCF(ID)'] and not h['Pop(타입)'] and any(X[i, p, FI['is_new']] > 0.5 for p in pos[i])),
            case('성공', '이력 적은 사용자(하위 1/3)에서 MLP만 적중(첫 사례)',
                 lambda d, i, h, ul, X, pos: ul <= q1 and h['Feature-MLP(메인)'] and not any(h[m] for m in h if m != 'Feature-MLP(메인)')),
            case('실패', '네 모델 모두 실패, 정답이 이전에 본 적 없는 쿠폰(첫 사례)',
                 lambda d, i, h, ul, X, pos: not any(h.values()) and all(X[i, p, FI['seen_w']] == 0 for p in pos[i])),
            case('실패', 'MLP 실패·LightGBM 적중(첫 사례)',
                 lambda d, i, h, ul, X, pos: (not h['Feature-MLP(메인)']) and h['LightGBM']),
        ]
        cnt = {k: int(sum(1 for _, _, h, _ in recs if f(h))) for k, f in [
            ('MLP만 적중', lambda h: h['Feature-MLP(메인)'] and not any(h[m] for m in h if m != 'Feature-MLP(메인)')),
            ('LightGBM만 적중', lambda h: h['LightGBM'] and not any(h[m] for m in h if m != 'LightGBM')),
            ('MLP·LightGBM 모두 적중', lambda h: h['Feature-MLP(메인)'] and h['LightGBM']),
            ('네 모델 모두 실패', lambda h: not any(h.values()))]}
        json.dump({'cases': cases, 'counts': cnt, 'n': len(recs)}, open(os.path.join(R, 'I_cases.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=str)

pd.DataFrame(out_boot).to_csv(os.path.join(R, 'I_paired_bootstrap.csv'), index=False)
pd.DataFrame(out_seg).to_csv(os.path.join(R, 'I_segments.csv'), index=False)
pd.DataFrame(out_clu).to_csv(os.path.join(R, 'I_cluster_bootstrap.csv'), index=False)
pd.DataFrame(out_new).to_csv(os.path.join(R, 'I_new_answer.csv'), index=False)

# ---------- 정확도-다양성 좌표 ----------
tr = []
for _, r in pd.read_csv(os.path.join(R, 'B_diversity.csv')).iterrows():
    tr.append(dict(family='다양성 재정렬 λ', label=f'λ={r.lam:g}', split=r.split, metric=r.metric, HR5=r.HR5, Div5=r.Div5, Coverage=None))
for _, r in pd.read_csv(os.path.join(R, 'E_policy_test.csv')).iterrows():
    tr.append(dict(family='오프라인 정책', label=r.policy, split='test', metric=r.metric, HR5=r.HR5, Div5=r.Div5, Coverage=r.Coverage))
for _, r in pd.read_csv(os.path.join(R, 'E_web_test.csv')).iterrows():
    tr.append(dict(family='웹 정책', label=r.policy + ('(행동 0건)' if 'mode0' in r.set else '(행동 1건↑)'), split='test', metric='발견', HR5=r.HR5, Div5=r.Div5, Coverage=r.Coverage))
pd.DataFrame(tr).to_csv(os.path.join(R, 'I_tradeoff.csv'), index=False)

# ---------- 희소 장르 원인 분해 (웹 카탈로그, apps/api 엔진) ----------
sys.path.insert(0, os.path.join(ROOT, 'apps', 'api'))
from scorer import Engine
M = json.load(open(os.path.join(ROOT, 'apps', 'api', 'model_web.json'), encoding='utf-8'))
E = Engine(M); C = M['catalog']
def decomp(genre, nview=2):
    ids = [c['id'] for c in C if c['genre'] == genre]
    ev = [{'event_type': 'view', 'coupon_id': ids[i], 'hours_ago': 0.1 * (nview - i)} for i in range(min(nview, len(ids) - 1))]
    S, X, s_mlp, mode = E.score(None, ev); S = S.copy()
    seen = {e['coupon_id'] for e in ev}
    for cid in seen: S[E.idx[cid]] = -1e9
    remain = [i for i in ids if i not in seen]
    order = np.argsort(-S); pos = {E.ids[j]: r + 1 for r, j in enumerate(order)}
    ranks = sorted(pos[i] for i in remain)
    pol = E.policy_for(mode); lam_d = M.get('diversity_lambda', 0.0)
    top4 = E.diversify(S, 4, lam_d); pool = S > -1e8; pool[top4] = False
    pr = E.softmax(S / float(pol.get('T', 1.0)), pool)
    gmask = np.array([E.ids[j] in set(remain) for j in range(E.n)])
    return dict(genre=genre, supply=len(ids), supply_share=round(len(ids) / len(C), 4), viewed=len(ev), remaining=len(remain),
                score_ranks=ranks, best_score_rank=ranks[0] if ranks else None,
                in_diversified_top4=int(sum(1 for j in top4 if gmask[j])), explore_slot_prob=round(float(pr[gmask].sum()), 4), mode=mode)
gd = [decomp(g) for g in ['레저', '호텔·료칸', '음식', '헤어 살롱']]
json.dump(gd, open(os.path.join(R, 'I_genre_decomp.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('ok', len(out_boot), len(out_seg), len(tr))
