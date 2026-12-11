"""v3(ml/results_v3) 대비 v4(ml/results) 수치 비교표 + 실행 manifest.
출력: ml/results/V3_V4_compare.csv, ml/results/RUN_MANIFEST.json
v4 결과 폴더에는 이번 v4 실행이 만든 파일만 남긴다(v3에서 복사돼 있던 미재실행 CSV는 results_v3에만 보존)."""
import os, sys, json, time, glob, hashlib
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__)); RES = os.path.join(HERE, '..', 'results'); V3 = os.path.join(HERE, '..', 'results_v3')


def load(path):
    return pd.read_csv(path) if os.path.exists(path) else None


def tidy_final(d):
    if d is None: return pd.DataFrame()
    return d.rename(columns={'HR5': 'HR5', 'NDCG5': 'NDCG5'})[['split', 'model', 'metric', 'HR5', 'NDCG5']]


def tidy_jax(d):
    if d is None: return pd.DataFrame()
    a = d[['split', 'model', 'HR5', 'NDCG5']].assign(metric='전체')
    b = d[['split', 'model', 'disc_HR5']].rename(columns={'disc_HR5': 'HR5'}).assign(metric='발견', NDCG5=float('nan'))
    return pd.concat([a, b])


def table(root):
    t = pd.concat([tidy_jax(load(f'{root}/B_jax.csv')), tidy_final(load(f'{root}/B_final_ci.csv'))], ignore_index=True)
    return t.drop_duplicates(['split', 'model', 'metric'], keep='first')  # NCF·GRU는 B_jax.csv(직접 산출) 우선


if __name__ == '__main__':
    t3, t4 = table(V3), table(RES)
    m = t3.merge(t4, on=['split', 'model', 'metric'], how='outer', suffixes=('_v3', '_v4'))
    m['dHR5'] = m.HR5_v4 - m.HR5_v3; m['dNDCG5'] = m.NDCG5_v4 - m.NDCG5_v3
    m = m.sort_values(['split', 'metric', 'HR5_v4'], ascending=[True, True, False])
    m.to_csv(os.path.join(RES, 'V3_V4_compare.csv'), index=False)
    pd.set_option('display.width', 200); print(m.round(4).to_string(index=False))
    start = os.getenv('V4_RUN_START')  # epoch seconds; 이 시각 이후 생성된 파일만 v4 산출물
    files = []
    for f in sorted(glob.glob(os.path.join(RES, '*'))):
        if f.endswith('.pkl'): continue
        st = os.stat(f); fresh = start is None or st.st_mtime >= float(start)
        files.append(dict(file=os.path.basename(f), bytes=st.st_size, mtime=time.strftime('%Y-%m-%d %H:%M', time.localtime(st.st_mtime)), v4_run=fresh))
    man = dict(version='v4', git=os.popen(f'git -C {HERE} rev-parse --short HEAD').read().strip(),
               data='Kaggle Coupon Purchase Prediction (Ponpare) 학습 로그 2011-07-01~2012-06-23, 사용자 22,873·쿠폰 19,413·방문 2,833,180·구매 168,996',
               split='학습 ~2012-06-10 12시 / 검증 06.10~16 / 테스트 06.17~22 (v3 단계에서 테스트 결과를 이미 확인함)',
               seeds='Feature-MLP 0~4(5시드 앙상블), NCF·GRU·BPR·DAE 0, 정책 추출 0~9, bootstrap 0',
               created=time.strftime('%Y-%m-%d %H:%M'), files=files)
    json.dump(man, open(os.path.join(RES, 'RUN_MANIFEST.json'), 'w'), ensure_ascii=False, indent=1)
    stale = [x['file'] for x in files if not x['v4_run'] and x['file'] not in ('RUN_MANIFEST.json',)]
    print('v4 실행에서 다시 만들지 않은 파일(results_v3에 보존됨):', stale)
