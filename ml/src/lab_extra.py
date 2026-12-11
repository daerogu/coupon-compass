"""v4.5 실험실·재현 자료(재학습 없음). 저장된 점수 행렬과 원본 캐시만 사용한다.

1) I_userday_results.csv.gz : 사용자-일 × 모델별 결과(재학습 없이 부트스트랩·세그먼트·신규 정답 적중률을 누구나 다시 계산할 수 있게)
   열: split, date, user_id_hash, model, candidate_count, positive_count, hit5, ndcg5, has_new_answer, hit_new, has_disc_answer, hit_disc
2) I_segments2.csv          : 정답 장르별 · 날짜별 · 거주 지역 결측 여부별 · 후보 수 구간별 HR@5 (메인 비교 5개 모델)
3) I_types_regime.csv       : 학습 마감 시점별 유형 가격 경계(25/50/75%)와 유형 수(backoff)
4) I_sparsity.json          : 사용자×쿠폰 대 사용자×유형 구매 밀도(테스트 학습 마감 이전), 학습 표본 양성 비율
5) I_outlier_excluded.csv   : 테스트에서 극단값 쿠폰(90% 할인, 실패 사례)이 정답에 든 사용자-일을 뺐을 때 모델별 HR과 MLP−LightGBM 대응 부트스트랩
   (원인 이해용 분석. 이 결과로 모델이나 정책을 바꾸지 않는다)
선정·튜닝 없음. 실행: python ml/src/lab_extra.py (insights.py 다음)
"""
import os, sys, json, pickle
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import core
import cctypes as T
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
R = os.path.join(ROOT, 'ml', 'results')
ld = lambda f: pickle.load(open(os.path.join(R, f), 'rb'))
FEAT = json.load(open(os.path.join(ROOT, 'apps', 'api', 'model_web.json'), encoding='utf-8'))['feat_names']
FI = {n: i for i, n in enumerate(FEAT)}
GENRES = [n[2:] for n in FEAT if n.startswith('g_')]
G0 = FI['g_' + GENRES[0]]
K = 5
disc = 1 / np.log2(np.arange(2, K + 2))


def eval_users(split, EVL):  # insights.py와 같은 규칙(ctx_B)
    out = []
    for X, pos, seen, t, cands in EVL:
        t = np.datetime64(t); w = t + np.timedelta64(24, 'h'); cset = set(np.asarray(cands).tolist())
        i0, i1 = np.searchsorted(core.PUR.t.values, [t, w], side='right')
        f = core.PUR.iloc[i0:i1]; f = f[f.ci.isin(cset)]
        u = np.unique(f.u.values); assert len(u) == X.shape[0], (len(u), X.shape)
        out.append(u)
    return np.concatenate(out)


def load(split):  # insights.py와 같은 모델 묶음
    mlp = ld('mlp_main_scores.pkl')[split]
    st, _ = ld(f'B_{split}_scores.pkl'); jx = ld(f'B_{split}_jax_scores.pkl')
    TR, EVL = ld(f'cache_{split}.pkl')
    S = {'Feature-MLP(메인)': mlp[0], **{k: st[k] for k in ['LightGBM', 'ItemCF(ID)', 'Pop(타입)', 'DAE(타입)', 'BPR-MF(타입)', 'Content+지역', 'Random']},
         'NeuMF(유형)': jx['NeuMF(유형)'], 'GRU(유형 시퀀스)': jx['GRU(유형 시퀀스)']}
    uf = os.path.join(R, f'B_{split}_usercf_scores.pkl')   # v4.5.5: User-CF 두 모델도 사용자-일 결과에 포함
    if os.path.exists(uf): S.update(ld(f'B_{split}_usercf_scores.pkl'))
    return S, mlp[1], EVL

MODELS5 = ['Feature-MLP(메인)', 'LightGBM', 'ItemCF(ID)', 'Pop(타입)', 'NeuMF(유형)']

rows, seg2 = [], []
for split in ['val', 'test']:
    S, meta, EVL = load(split)
    uid = eval_users(split, EVL); uhash = core.UIDS[uid].values
    region_missing = pd.isna(core.USER_PREF[uid])
    dates, ncand, npos, hasnew, newsets, discsets, ans_genres = [], [], [], [], [], [], []
    for X, pos, seen, t, cands in EVL:
        for i, P in enumerate(pos):
            dates.append(str(t)[:10]); ncand.append(len(cands)); npos.append(len(P))
            NP = {p for p in P if X[i, p, FI['is_new']] > 0.5}; newsets.append(NP); hasnew.append(bool(NP))
            discsets.append({p for p in P if not seen[i, p]})
            ans_genres.append({GENRES[int(np.argmax(X[i, p, G0:G0 + len(GENRES)]))] for p in P})
    seenmasks = [e[2] for e in EVL]
    OUT_C = json.load(open(os.path.join(R, 'CASE_failure_coupon.json'), encoding='utf-8'))['coupon']
    has_out = np.array([any(core.CL.COUPON_ID_hash.values[cands[p]] == OUT_C for p in P) for X, pos, seen, t, cands in EVL for P in pos])
    res = {}
    for m, L in S.items():
        hit, nd, hn, hd = [], [], [], []
        for Sd, (pos, seen, t, cands), sm in zip(L, meta, seenmasks):
            top = np.argsort(-Sd, axis=1)[:, :K]
            Sm = Sd.copy(); Sm[sm] = -1e9; topd = np.argsort(-Sm, axis=1)[:, :K]
            for i, P in enumerate(pos):
                rel = np.isin(top[i], list(P)).astype(float)
                hit.append(rel.max()); nd.append((rel * disc).sum() / disc[:min(len(P), K)].sum())
        res[m] = (np.array(hit), np.array(nd))
        # 신규·발견 적중
        k = 0
        for Sd, (pos, seen, t, cands), sm in zip(L, meta, seenmasks):
            top = np.argsort(-Sd, axis=1)[:, :K]; Sm = Sd.copy(); Sm[sm] = -1e9; topd = np.argsort(-Sm, axis=1)[:, :K]
            for i, P in enumerate(pos):
                NP, DP = newsets[k], discsets[k]
                hn.append(float(np.isin(top[i], list(NP)).any()) if NP else np.nan)
                hd.append(float(np.isin(topd[i], list(DP)).any()) if DP else np.nan)
                k += 1
        for j in range(len(hit)):
            rows.append((split, dates[j], uhash[j], m, ncand[j], npos[j], int(hit[j]), round(float(nd[j]), 6), hasnew[j],
                         None if np.isnan(hn[j]) else int(hn[j]), bool(discsets[j]), None if np.isnan(hd[j]) else int(hd[j])))
    # 세그먼트 2
    ncand = np.array(ncand); dates = np.array(dates)
    qs = np.quantile(np.unique(ncand), [1 / 3, 2 / 3])
    cand_bin = np.where(ncand <= qs[0], '후보 적음(하위 1/3 일자)', np.where(ncand <= qs[1], '후보 중간', '후보 많음(상위 1/3 일자)'))
    segs = [('날짜', dates), ('거주 지역', np.where(region_missing, '거주 지역 결측', '거주 지역 있음')), ('후보 수', cand_bin)]
    for seg_name, seg in segs:
        for g in sorted(pd.unique(seg)):
            mask = seg == g
            for m in MODELS5:
                seg2.append(dict(split=split, segment=seg_name, group=g, model=m, HR5=float(res[m][0][mask].mean()),
                                 NDCG5=float(res[m][1][mask].mean()), n=int(mask.sum()),
                                 cand=float(ncand[mask].mean())))
    for g in GENRES:
        mask = np.array([g in a for a in ans_genres])
        if mask.sum() < 20: continue
        for m in MODELS5:
            seg2.append(dict(split=split, segment='정답 장르', group=g, model=m, HR5=float(res[m][0][mask].mean()),
                             NDCG5=float(res[m][1][mask].mean()), n=int(mask.sum()), cand=float(ncand[mask].mean())))
    if split == 'test':
        keep = ~has_out; rng = np.random.default_rng(0); idx = rng.integers(0, keep.sum(), (2000, keep.sum()))
        d = res['Feature-MLP(메인)'][0][keep] - res['LightGBM'][0][keep]; bs = d[idx].mean(1)
        outl = [dict(model=m, HR5_all=float(res[m][0].mean()), HR5_excl=float(res[m][0][keep].mean()), n_all=int(len(keep)), n_excl=int(keep.sum())) for m in MODELS5]
        outl.append(dict(model='MLP−LightGBM 차이(제외 후)', HR5_all=float((res['Feature-MLP(메인)'][0] - res['LightGBM'][0]).mean()), HR5_excl=float(d.mean()),
                         lo=float(np.percentile(bs, 2.5)), hi=float(np.percentile(bs, 97.5)), n_all=int(len(keep)), n_excl=int(keep.sum())))
        pd.DataFrame(outl).to_csv(os.path.join(R, 'I_outlier_excluded.csv'), index=False); print(pd.DataFrame(outl))
    # 검증: 전체 HR 재현
    print(split, {m: round(res[m][0].mean(), 4) for m in MODELS5})

cols = ['split', 'date', 'user_id_hash', 'model', 'candidate_count', 'positive_count', 'hit5', 'ndcg5', 'has_new_answer', 'hit_new', 'has_disc_answer', 'hit_disc']
UD = pd.DataFrame(rows, columns=cols)
UD.to_csv(os.path.join(R, 'I_userday_results.csv.gz'), index=False, compression='gzip')
pd.DataFrame(seg2).to_csv(os.path.join(R, 'I_segments2.csv'), index=False)

# 3) 학습 마감 시점별 유형
reg = []
for name, cut in [('신규 사용자 실험 C (05-01)', core.C_CUTOFF), ('검증 B (06-10 12시)', core.VAL_START),
                  ('테스트 B (06-17 12시)', core.TEST_START), ('웹 스냅샷 (06-18 12시)', pd.Timestamp('2012-06-18 12:00'))]:
    assign, edges = T.fit_types(core.CL, core.DET, cut)
    nt = assign(core.CL).TYPE.nunique()
    reg.append(dict(regime=name, cutoff=str(cut), p25=float(edges[0]), p50=float(edges[1]), p75=float(edges[2]), n_types=int(nt)))
pd.DataFrame(reg).to_csv(os.path.join(R, 'I_types_regime.csv'), index=False)

# 4) 희소성: 테스트 학습 마감 이전 구매 기준
cut = np.datetime64(core.TEST_START)
p = core.PUR[(core.PUR.t.values < cut) & (core.PUR.ci >= 0)]
types, _ = core.make_types(core.TEST_START); tinv, nt = types['backoff']
uc = p[['u', 'ci']].drop_duplicates(); ut = pd.DataFrame({'u': p.u.values, 'ty': tinv[p.ci.values]}).drop_duplicates()
nu = p.u.nunique()
sp = dict(cutoff=str(core.TEST_START), purchasers=int(nu), coupons_sold=int(p.ci.nunique()), types=int(nt),
          density_user_coupon_pct=len(uc) / (nu * p.ci.nunique()) * 100, density_user_type_pct=len(ut) / (nu * nt) * 100)
TRv, _ = pickle.load(open(os.path.join(R, 'cache_val.pkl'), 'rb'))
npos_tr = sum(sum(len(P) for P in x[1]) for x in TRv); pairs_tr = sum(x[0].shape[0] * x[0].shape[1] for x in TRv)
sp.update(train_window_pairs_val=int(pairs_tr), train_window_pos_val=int(npos_tr), train_window_pos_rate_pct=npos_tr / pairs_tr * 100,
          sampled_neg_per_pos=10, sampled_pos_rate_pct=100 / 11)
json.dump(sp, open(os.path.join(R, 'I_sparsity.json'), 'w'), ensure_ascii=False, indent=1)
print(pd.DataFrame(reg).to_string()); print(sp)
