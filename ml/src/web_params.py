"""웹 점수 결합 설정을 한 곳에서 정한다 (v4.5.5).

run_web_policy.py(웹 정책 W1/W4 검증)와 export_web_model.py(웹 가중치 내보내기)가 같은 값을 쓰도록,
값의 출처를 실험 결과 파일로 고정했다. 예전에는 run_web_policy.py가 기존 model_web.json을 읽었기 때문에
처음부터 다시 학습하면 「정책 검증 → 내보내기」 순서가 서로를 참조하는 구조였다.

- k0_blend: 행동 0건 결합 비율. 실험 C-val(ml/results/C_hybrid_mlp.csv, k=0에서 고른 가중치)
- profile_alpha 0.1: 관심 프로필 결합 비율(profile_blend.py C-val 비교로 고른 값)
- diversity_lambda 0.02: 다양성 재정렬 강도(실험 B 검증 Trade-off에서 고른 값)
"""
import ast
import os
import pandas as pd

RES = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results')
PROFILE_ALPHA, DIVERSITY_LAMBDA = 0.1, 0.02


def k0_blend(res_dir=RES):
    p = os.path.join(res_dir, 'C_hybrid_mlp.csv')
    if not os.path.exists(p):
        return {'mlp': 1.0, 'pop_type': 1.0, 'dae': 0.5}   # C-val 결과가 없을 때의 기본값(export_web_model과 동일)
    h = pd.read_csv(p); w = ast.literal_eval(h[h.k == 0].w.iloc[0])
    return {'mlp': w[0], 'pop_type': w[1], 'dae': w[2]}


def web_params(res_dir=RES):
    return dict(k0_blend=k0_blend(res_dir), profile_alpha=PROFILE_ALPHA, diversity_lambda=DIVERSITY_LAMBDA)
