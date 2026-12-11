"""재현 결과를 동결본과 비교한다.

사용: python tools/compare_results.py <동결본 ml/results 폴더> <새로 돌린 ml/results 폴더>
비교 대상: 메인 성능표(B_final_ci.csv), 신경망 비교(B_jax.csv), 신규 사용자(C2_common_summary.csv), Ablation(D_mlp_ablation.csv), 웹 정책(E_web_test.csv)
같은 시드를 쓰므로 scikit-learn·LightGBM 결과는 대부분 같게 나오고, JAX(NCF·GRU)는 CPU 종류에 따라 소수점 아래가 조금 다를 수 있다.
"""
import sys, os
import pandas as pd

FILES = {'B_final_ci.csv': ['split', 'model', 'metric'], 'B_jax.csv': None, 'C2_common_summary.csv': None,
         'D_mlp_ablation.csv': None, 'E_web_test.csv': None}


def main(old, new, tol=0.005):
    worst = 0.0
    for f, key in FILES.items():
        a, b = os.path.join(old, f), os.path.join(new, f)
        if not (os.path.exists(a) and os.path.exists(b)):
            print(f'{f:22s} 건너뜀(파일 없음)'); continue
        A, B = pd.read_csv(a), pd.read_csv(b)
        num = [c for c in A.columns if c in B.columns and pd.api.types.is_numeric_dtype(A[c])]
        if key:
            M = A.merge(B, on=key, suffixes=('_old', '_new'))
            d = max((M[c + '_old'] - M[c + '_new']).abs().max() for c in num if c not in key)
            rows = f'{len(M)}/{len(A)}행 대응'
        else:
            n = min(len(A), len(B)); d = max((A[c].iloc[:n] - B[c].iloc[:n]).abs().max() for c in num)
            rows = f'{n}행'
        worst = max(worst, d)
        print(f'{f:22s} {rows:14s} 최대 차이 {d:.6f} {"OK" if d <= tol else "확인 필요"}')
    print(f'\n최대 차이 {worst:.6f} (허용 {tol}: HR 0.5%p 이내면 같은 결과로 봄)')


if __name__ == '__main__':
    if len(sys.argv) != 3: sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
