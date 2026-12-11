"""v4.5: RUN_MANIFEST.json 갱신. 원본 CSV(행 수·SHA-256), 결과 파일(크기·SHA-256), 웹 모델 해시, 라이브러리 버전을 기록한다.
원본 CSV는 Kaggle 데이터라 저장소에 넣지 않고, 같은 파일인지 해시로 확인한다.
실행: CC_DATA=<Ponpare CSV 폴더> python ml/src/update_manifest.py
"""
import os, json, hashlib, subprocess, datetime, platform
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RES = os.path.join(ROOT, 'ml', 'results'); DATA = os.getenv('CC_DATA', os.path.join(ROOT, 'data', 'ponpare'))


def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()


man = json.load(open(os.path.join(RES, 'RUN_MANIFEST.json'), encoding='utf-8'))
raw = []
for f in ['user_list.csv', 'coupon_list_train.csv', 'coupon_visit_train.csv', 'coupon_detail_train.csv', 'coupon_area_train.csv']:
    p = os.path.join(DATA, f)
    if os.path.exists(p):
        raw.append(dict(file=f, rows=sum(1 for _ in open(p, encoding='utf-8')) - 1, bytes=os.path.getsize(p), sha256=sha(p)))
files = []
for f in sorted(os.listdir(RES)):
    p = os.path.join(RES, f)
    if f == 'RUN_MANIFEST.json' or f.endswith('.pkl') or os.path.isdir(p): continue
    files.append(dict(file=f, bytes=os.path.getsize(p), sha256=sha(p),
                      mtime=datetime.datetime.fromtimestamp(os.path.getmtime(p)).strftime('%Y-%m-%d %H:%M')))
pkl = [dict(file=f, bytes=os.path.getsize(os.path.join(RES, f))) for f in sorted(os.listdir(RES)) if f.endswith('.pkl')]
vers = {}
for mod in ['numpy', 'pandas', 'sklearn', 'lightgbm', 'jax', 'optax']:
    try: vers[mod] = __import__(mod).__version__
    except Exception: vers[mod] = None
git = subprocess.run(['git', '-C', ROOT, 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True).stdout.strip()
man.update(version='v4.6', research_version='v4.1 (모델·가중치·웹 정책 동결, 2026-11-29)', service_version='v4.6 (용어·지표 표기 정리, 프로젝트 상세 재구성, 소비 유형 도감)', git=git, created=datetime.datetime.now().strftime('%Y-%m-%d %H:%M'), raw_data=raw, files=files,
           large_intermediate_not_in_zip=pkl, web_model_sha256=sha(os.path.join(ROOT, 'apps', 'api', 'model_web.json')),
           env=dict(python=platform.python_version(), **vers),
           reproduce='CC_DATA=<CSV 폴더> bash ml/run_v4.sh → python ml/src/build_final_results.py. 캐시(ml/cache, ml/results/*.pkl)가 있으면 재사용하므로 완전 재현은 두 폴더를 지운 뒤 실행. '
                     '재학습 없이 수치만 다시 계산하려면 I_userday_results.csv.gz(사용자-일×모델 결과)를 쓰면 된다.',
           note=man.get('note', '') + ' v4.5(2026-12-03)에 원본 해시·결과 해시·사후 분석(I_*) 추가.')
json.dump(man, open(os.path.join(RES, 'RUN_MANIFEST.json'), 'w'), ensure_ascii=False, indent=1)
print('raw', [(r['file'], r['rows']) for r in raw]); print('files', len(files), 'pkl', len(pkl))
