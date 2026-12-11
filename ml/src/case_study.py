"""v4.1 추천 성공·실패 사례 (보고서 5번 '추천 사례와 실패 사례 분석').

실패 사례(분포 이동): 점검 중 찾은 테스트 기간 쿠폰 6d0a997acf…(기타, 1,000엔→100엔, 90% 할인).
  - Full MLP가 이 쿠폰을 정답으로 가진 사용자-일에서 얼마나 놓쳤는지, 쿠폰 순위, 유형 인기(type_pop) 극단값
  - 유형 묶음(type_share·type_pop)을 뺀 MLP(5시드)와의 비교 — 테스트 결과로 모델을 바꾸지 않는다(분석 전용)
성공 사례: 테스트에서 Full MLP가 '안 본 쿠폰'을 1위로 맞힌 사용자-일 하나의 입력→Top-5→정답.
출력: ml/results/CASE_failure_coupon.json, CASE_success_example.json
"""
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle
from tune_mlp import *
from run_ablation_mlp import fit_variant

RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results')
FAIL_PREFIX = '6d0a997acf'
I_TP, I_TS = FEAT_NAMES.index('type_pop'), FEAT_NAMES.index('type_share')

if __name__ == '__main__':
    TR, EVL = build_cache(TEST_START, TEST_DAYS, 'test'); S_full = pickle.load(open('mlp_main_scores.pkl', 'rb'))['test'][0]
    ci = int(np.where(CL.COUPON_ID_hash.str.startswith(FAIL_PREFIX))[0][0]); r = CL.iloc[ci]
    keep = np.array([f not in ('type_share', 'type_pop') for f in FEAT_NAMES]); pred_nt = fit_variant(TR, keep)
    rows, tp_all = [], []
    for (X, pos, seen, t, cands), Sf in zip(EVL, S_full):
        nu, nc, F = X.shape; Sn = pred_nt(X.reshape(-1, F)).reshape(nu, nc); tp_all.append(X[0, :, I_TP])
        where = np.where(cands == ci)[0]
        for i in range(nu):
            P = set(pos[i]); has = len(where) and int(where[0]) in P
            top_f = np.argsort(-Sf[i])[:5]; top_n = np.argsort(-Sn[i])[:5]
            row = dict(day=str(pd.Timestamp(t).date()), has_coupon=bool(has), hit_full=bool(np.isin(top_f, list(P)).any()), hit_notype=bool(np.isin(top_n, list(P)).any()))
            if len(where):
                j = int(where[0]); row.update(rank_full=int((Sf[i] > Sf[i, j]).sum()) + 1, rank_notype=int((Sn[i] > Sn[i, j]).sum()) + 1,
                                              type_pop=float(X[i, j, I_TP]), type_share=float(X[i, j, I_TS]))
            rows.append(row)
    d = pd.DataFrame(rows); tp = np.concatenate(tp_all); h = d[d.has_coupon]
    out = dict(coupon=r.COUPON_ID_hash, genre=str(GENRE[ci]), catalog_price=int(r.CATALOG_PRICE), discount_price=int(r.DISCOUNT_PRICE),
               rate=int(r.PRICE_RATE), disp=f'{r.DISPFROM} ~ {r.DISPEND}',
               n_user_days_with_coupon=int(len(h)), HR_full_with=float(h.hit_full.mean()), HR_notype_with=float(h.hit_notype.mean()),
               HR_full_without=float(d[~d.has_coupon].hit_full.mean()), HR_notype_without=float(d[~d.has_coupon].hit_notype.mean()),
               HR_full_all=float(d.hit_full.mean()), HR_notype_all=float(d.hit_notype.mean()),
               median_rank_full=float(h.rank_full.median()), median_rank_notype=float(h.rank_notype.median()),
               coupon_type_pop_by_day=d[d.rank_full.notna()].groupby('day').type_pop.first().round(2).to_dict(),
               candidate_type_pop_median=float(np.median(tp)), candidate_type_pop_p99=float(np.percentile(tp, 99)),
               net_hits_by_day=(d.groupby('day').hit_notype.sum() - d.groupby('day').hit_full.sum()).astype(int).to_dict(),
               note='분석 전용. 검증 기간에서는 유형 제거 효과가 없어(−0.1%p) Full MLP를 유지한다. type_share·type_pop을 함께 뺐으므로 어느 쪽이 직접 원인인지는 확정하지 않는다.')
    json.dump(out, open(os.path.join(RES, 'CASE_failure_coupon.json'), 'w'), ensure_ascii=False, indent=1); print(json.dumps(out, ensure_ascii=False, indent=1))
    # ---------- 성공 사례: 안 본 쿠폰을 1위로 맞힌 경우 ----------
    for (X, pos, seen, t, cands), Sf in zip(EVL, S_full):
        ctx, _ = ctx_B(pd.Timestamp(t).normalize()); hit = None
        for i in range(X.shape[0]):
            top = np.argsort(-Sf[i])[:5]
            if top[0] in pos[i] and not seen[i, top[0]] and (ctx.H.ul.values == i).sum() >= 3: hit = i; break
        if hit is not None: break
    H = ctx.H[ctx.H.ul == hit].sort_values('t').tail(5); top = np.argsort(-Sf[hit])[:5]
    desc = lambda c: dict(genre=str(GENRE[c]), price=int(CL.DISCOUNT_PRICE.values[c]), rate=int(RATE[c]), ken=str(CL.ken_name.values[c]))
    ex = dict(day=str(pd.Timestamp(t)), user_recent_history=[dict(kind='구매' if p else '조회', **desc(c)) for c, p in zip(H.ci.values, H.p.values)],
              top5=[dict(rank=k + 1, score=round(float(Sf[hit][j]), 4), seen=bool(seen[hit, j]), is_answer=bool(j in pos[hit]), **desc(cands[j])) for k, j in enumerate(top)],
              features_of_top1={f: round(float(X[hit, top[0], FEAT_NAMES.index(f)]), 3) for f in ['content_cos', 'ken_share', 'pref_in_area', 'genre_share', 'type_pop', 'is_new', 'rate']})
    json.dump(ex, open(os.path.join(RES, 'CASE_success_example.json'), 'w'), ensure_ascii=False, indent=1); print(json.dumps(ex, ensure_ascii=False, indent=1))
