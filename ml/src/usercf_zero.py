"""User-CF 사후 분석: 이웃의 반응이 후보에 전혀 없어 순수 협업 점수가 0인 사용자-일 (v4.5.5, 재학습 없음).

User-CF 점수 = 이웃 가중합 + 동점 처리용 아주 작은 인기 점수(models.tie, 최대 1e-4).
순수 협업 점수 = 저장된 점수 − tie(ctx). 이 값이 모든 후보에서 0이면 그 사용자-일의 추천은 사실상 인기순이다.
출력: ml/results/I_usercf_zero.csv
"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle
from expB import *

rows = []
for split, days in [('val', VAL_DAYS), ('test', TEST_DAYS)]:
    store = pickle.load(open(f'B_{split}_usercf_scores.pkl', 'rb'))
    for m, L in store.items():
        allzero, lt5, hit_z, n = 0, 0, [], 0
        for d, S in zip(days, L):
            ctx, pos = ctx_B(d)
            pure = S - tie(ctx); npos = (pure > 1e-12).sum(1)
            top = np.argsort(-S, axis=1)[:, :5]
            for i, P in enumerate(pos):
                n += 1
                if npos[i] == 0:
                    allzero += 1; hit_z.append(float(np.isin(top[i], list(P)).any()))
                if npos[i] < 5: lt5 += 1
        rows.append(dict(split=split, model=m, n=n, all_zero=allzero, all_zero_share=allzero / n, fewer_than_5=lt5,
                         HR5_all_zero=float(np.mean(hit_z)) if hit_z else np.nan))
out = pd.DataFrame(rows); out.to_csv('I_usercf_zero.csv', index=False); print(out.round(4).to_string(index=False))
