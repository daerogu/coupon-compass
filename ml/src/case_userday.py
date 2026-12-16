"""v4.7 실패 사례(사용자 하루): 90% 할인 쿠폰(6d0a997acf…)이 유일한 정답인 테스트 사용자·날짜 중
메인 MLP가 놓친(Top-5 밖) 경우에서, 정답 순위가 쿠폰 단위 중앙값(14위)에 가장 가까운 하루를 고른다.
보고서 5.3.4 그림 12와 프로젝트 상세 09-④에 쓴다. 분석 전용(모델 선택에 쓰지 않음).
출력: ml/results/CASE_failure_userday.json (조건에 맞는 사례가 없으면 found=false만 기록하고 정상 종료)
실행: run_v4.sh에서 case_study.py 다음(final_main.py의 mlp_main_scores.pkl·테스트 캐시 필요)
"""
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle
from tune_mlp import *
RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results')
I_TP = FEAT_NAMES.index('type_pop')
if __name__ == '__main__':
    TR, EVL = build_cache(TEST_START, TEST_DAYS, 'test'); S_full = pickle.load(open('mlp_main_scores.pkl', 'rb'))['test'][0]
    OUT = os.path.join(RES, 'CASE_failure_userday.json')

    def no_case(reason):
        # 조건을 만족하는 사례가 없으면 전체 실행(run_v4.sh)을 멈추지 않고 정상 종료한다.
        # 이전 실행의 결과가 새 결과로 오인되지 않도록 found=false로 덮어쓴다(build_final_results.py는 이 경우 사례를 싣지 않는다).
        json.dump(dict(found=False, note=reason), open(OUT, 'w'), ensure_ascii=False, indent=1)
        print('실패 사례 없음:', reason); sys.exit(0)

    hit = np.where(CL.COUPON_ID_hash.str.startswith('6d0a997acf'))[0]
    if not len(hit): no_case('분석 대상 쿠폰(6d0a997acf…)이 데이터에 없음')
    ci = int(hit[0])
    desc = lambda c: dict(genre=str(GENRE[c]), price=int(CL.DISCOUNT_PRICE.values[c]), rate=int(RATE[c]), ken=str(CL.ken_name.values[c]))
    found = []
    for (X, pos, seen, t, cands), Sf in zip(EVL, S_full):
        where = np.where(cands == ci)[0]
        if not len(where): continue
        j = int(where[0]); ctx, _ = ctx_B(pd.Timestamp(t).normalize())
        for i in range(X.shape[0]):
            if set(pos[i]) == {j}:
                rank = int((Sf[i] > Sf[i, j]).sum()) + 1; nh = int((ctx.H.ul.values == i).sum())
                if rank > 5 and nh >= 3: found.append((abs(rank - 14), str(pd.Timestamp(t)), i, rank))
    if not found: no_case('이 쿠폰만 구매했고 메인 MLP가 Top-5 밖으로 놓친 사용자·날짜(이력 3건 이상)가 없음')
    found.sort(); _, day, i, rank = found[0]
    for (X, pos, seen, t, cands), Sf in zip(EVL, S_full):
        if str(pd.Timestamp(t)) == day: break
    ctx, _ = ctx_B(pd.Timestamp(t).normalize()); j = int(np.where(cands == ci)[0][0])
    H = ctx.H[ctx.H.ul == i].sort_values('t').tail(5); top = np.argsort(-Sf[i])[:5]
    out = dict(day=day, n_candidates=int(len(cands)), answer=desc(ci), answer_rank=rank, answer_score=round(float(Sf[i, j]), 4),
               answer_type_pop=round(float(X[i, j, I_TP]), 1),
               user_recent_history=[dict(kind='구매' if p else '조회', **desc(c)) for c, p in zip(H.ci.values, H.p.values)],
               top5=[dict(rank=k + 1, score=round(float(Sf[i][q]), 4), type_pop=round(float(X[i, q, I_TP]), 1), **desc(cands[q])) for k, q in enumerate(top)],
               note='분석 전용. 후보 분포 대비 극단값(유형 인기)의 영향을 보여 주는 사용자 하루. 원인 피처는 확정하지 않는다(유형 묶음을 함께 제거한 실험).')
    json.dump(out, open(OUT, 'w'), ensure_ascii=False, indent=1); print(json.dumps(out, ensure_ascii=False)[:300])
