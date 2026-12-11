"""v4 실험 A: 학습·검증·테스트 분포 비교 (교수님 TIP '실제 환경 비율 유지'). Ponpare 데이터 필요.

시간순 분할을 유지하고, 분포를 인위적으로 맞추지 않는다. 대신 구간별 차이를 실측해 보고한다.
학습만 negative sampling(MLP·LightGBM 1:10, NCF 1:4, BPR 1:1)을 쓰고 평가는 판매 중 후보 전체를 쓰므로,
'평가 positive 비율'(사용자-일 × 후보 중 정답 비율)을 함께 적어 학습 라벨 비율과 구분한다.
출력: ml/results/A_split_distribution.csv
"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from expB import *

RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results')
H12 = pd.Timedelta(hours=12)
SPLITS = {
    '학습(전체 이력, ~06.10 12시)': (EV.t.min(), VAL_START),
    '학습(MLP 창 28일)': (VAL_START - pd.Timedelta(days=28), VAL_START),
    '검증(06.10~16)': (VAL_START, TEST_START),
    '테스트(06.17~22)': (TEST_START, TEST_DAYS[-1] + H12 + pd.Timedelta(hours=24)),
}
FIRST_SEEN = EV.groupby('u').t.min()


def eval_days(lo, hi):
    return [d for d in pd.date_range(pd.Timestamp(lo).normalize(), pd.Timestamp(hi).normalize())
            if lo <= d + H12 and d + H12 + pd.Timedelta(hours=24) <= hi]


def row(name, lo, hi):
    lo, hi = np.datetime64(lo), np.datetime64(hi)
    e = EV[(EV.t.values >= lo) & (EV.t.values < hi)]; p = e[e.p == 1]
    started = (DISPFROM >= lo) & (DISPFROM < hi); onsale = (DISPFROM < hi) & (DISPEND > lo)
    users = e.u.unique()
    gsh = pd.Series(GENRE[p.ci.values]).value_counts(normalize=True)
    r = dict(split=name, 사용자수=len(users), 판매중쿠폰수=int(onsale.sum()), 기간중시작쿠폰수=int(started.sum()),
             조회수=int((e.p == 0).sum()), 구매수=len(p),
             구매_조회_건수비_구매율아님=len(p) / max((e.p == 0).sum(), 1),   # 구매율이 아니라 건수 비
             기록반응중_구매비중=len(p) / max(len(e), 1),                    # 실제 기록된 (조회+구매) 중 구매 비중
             신규사용자비율=float(np.mean(FIRST_SEEN.loc[users].values >= lo)) if len(users) else np.nan,
             구매쿠폰_신규쿠폰비율=float(np.mean(DISPFROM[p.ci.values] >= lo)) if len(p) else np.nan,
             구매_평균할인율=float(RATE[p.ci.values].mean()) if len(p) else np.nan,
             구매_평균할인가=float(CL.DISCOUNT_PRICE.values[p.ci.values].mean()) if len(p) else np.nan,
             사용자당행동수_중앙값=float(e.groupby('u').size().median()) if len(e) else np.nan,
             **{f'장르비중_{g}': float(gsh.get(g, 0.0)) for g in GENRES})
    days = [] if name.startswith('학습(전체') else eval_days(pd.Timestamp(lo), pd.Timestamp(hi))  # 전체 이력은 평가 단위 통계 생략(수백 일)
    if days:  # 실험 B 방식의 평가 단위 통계 (사용자-일, 후보 수, 정답 비율)
        nud, ncand, npos, pairs = 0, [], 0, 0
        for d in days:
            ctx, pos = ctx_B(d); nud += ctx.nu; ncand.append(len(ctx.cands))
            npos += sum(len(P) for P in pos); pairs += ctx.nu * len(ctx.cands)
        r.update(평가일수=len(days), 평가_사용자일=nud, 일평균후보수=float(np.mean(ncand)),
                 평가_positive비율=npos / max(pairs, 1))  # 평가 후보 전체 중 정답 비율 (실제 분포)
    # negative sampling 이후 학습 라벨의 positive 비중 (모델별 설정값, 평가 분포와 구분)
    r.update(학습라벨_positive비중_MLP_LGBM=1 / 11, 학습라벨_positive비중_NCF=1 / 5, 학습라벨_positive비중_BPR='쌍별 비교(1:1)')
    return r


if __name__ == '__main__':
    d = pd.DataFrame([row(n, lo, hi) for n, (lo, hi) in SPLITS.items()])
    d.to_csv(os.path.join(RES, 'A_split_distribution.csv'), index=False)
    pd.set_option('display.width', 250); print(d.T.to_string())
