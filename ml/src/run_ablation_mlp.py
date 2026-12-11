"""v4 실험 D: Feature-MLP Context Ablation (교안 14주차 1차시 'Context Ablation').

v3의 run_ablation.py는 LightGBM 기준이었다. 최종 모델이 Feature-MLP이므로 같은 설정
(log 변환, (64,32), alpha 1e-2, negative 1:10, 5시드 앙상블)으로 묶음을 하나씩 빼고 '재학습'한다.
추론 때 값만 0으로 바꾸는 방식이 아니다.

검증·테스트 모두 보고하되, 해석과 서술은 검증 결과를 기준으로 하고 테스트는 확인용으로 한 번 본다.
출력: ml/results/D_mlp_ablation.csv
"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tune_mlp import *

SEEDS = int(os.getenv('CC_ABL_SEEDS', '5'))
GROUPS = {
    'Full MLP': [],
    'MLP − 지역 (공간 context)': ['ken_share', 'pref_in_area'],
    'MLP − 최근성 (본 쿠폰·경과 시간)': ['seen_w', 'seen_n', 'hrs_last_seen', 'bought_c'],
    'MLP − 신선도 (판매 시작·기간)': ['is_new', 'hrs_since_start', 'dispperiod'],
    'MLP − 유형 (유형 선호·인기)': ['type_share', 'type_pop'],
    'MLP − 인구통계 (연령·성별)': ['age', 'female'],
}
GROUPS['MLP − context 전체 (지역+최근성+신선도)'] = sorted(set(GROUPS['MLP − 지역 (공간 context)'] + GROUPS['MLP − 최근성 (본 쿠폰·경과 시간)'] + GROUPS['MLP − 신선도 (판매 시작·기간)']))
RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results')


def fit_variant(TR, keep):
    """keep에 해당하는 feature만으로 5시드 학습. log 변환 열 위치가 바뀌므로 변환을 먼저 적용한 뒤 열을 고른다."""
    ps = []
    for s in range(SEEDS):
        X, y = sample(TR, 10, seed=s)
        Xk = tf(X)[:, keep]; sc = StandardScaler().fit(Xk)
        m = MLPClassifier(hidden_layer_sizes=(64, 32), alpha=1e-2, max_iter=300, early_stopping=True,
                          n_iter_no_change=15, random_state=s).fit(sc.transform(Xk), y)
        ps.append((sc, m))
    return lambda Z: np.mean([m.predict_proba(sc.transform(tf(Z)[:, keep]))[:, 1] for sc, m in ps], 0)


if __name__ == '__main__':
    rows = []
    for split, cut, days in [('val', VAL_START, VAL_DAYS), ('test', TEST_START, TEST_DAYS)]:
        TR, EVL = build_cache(cut, days, split)
        for name, drop in GROUPS.items():
            keep = np.array([f not in drop for f in FEAT_NAMES])
            pred = fit_variant(TR, keep)
            for disc in (False, True):
                r = evaluate_model(pred, EVL, disc=disc)
                rows.append(dict(split=split, variant=name, metric='발견' if disc else '전체', dropped=','.join(drop), **r))
            print(split, name, round(rows[-2]['HR5'], 4), flush=True)
    d = pd.DataFrame(rows)
    full = d[d.variant == 'Full MLP'].set_index(['split', 'metric']).HR5
    d['dHR5_vs_full'] = d.HR5 - full.loc[list(zip(d.split, d.metric))].values
    d.to_csv(os.path.join(RES, 'D_mlp_ablation.csv'), index=False)
    print(d.round(4).to_string(index=False))
