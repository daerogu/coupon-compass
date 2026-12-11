"""v4 실험 F: 운영 지표 실측 (Ponpare 원본 불필요, model_web.json만 사용).

기말 가이드 5번 '운영 지표 측정': 추천 생성 시간·모델 크기·메모리 사용량의 실제 측정값 + 측정 환경·방법.
측정 대상은 웹/API가 실제로 쓰는 추론 경로(apps/api/scorer.py Engine.recommend)이다.
  - 추천 생성 시간: time.perf_counter, 입력 시나리오별(행동 0/1/3/5/10건 × 설문 유무) 워밍업 5회 후 N회 반복
  - 모델 크기: model_web.json 전체, MLP 가중치만, DAE 가중치만, 카탈로그만 (JSON 직렬화 바이트)
  - 메모리: psutil 프로세스 RSS (엔진 로드 전·후 차이, 측정 중 최대)
  - 엔진 로드 시간 (콜드 스타트)
실행: python ml/src/ops_metrics.py  → ml/results/F_ops_metrics.csv, F_ops_env.json
"""
import os, sys, json, time, platform, statistics as st
import numpy as np, psutil

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'apps', 'api'))
MODEL = os.path.join(ROOT, 'apps', 'api', 'model_web.json')
RES = os.path.join(ROOT, 'ml', 'results')
REPS = int(os.getenv('OPS_REPS', '200'))
proc = psutil.Process()


def rss_mb(): return proc.memory_info().rss / 2**20


def size_kb(obj): return len(json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode()) / 1024


if __name__ == '__main__':
    import scorer
    rss0 = rss_mb()
    t0 = time.perf_counter(); eng = scorer.Engine(MODEL); load_ms = (time.perf_counter() - t0) * 1000
    rss1 = rss_mb()
    M = eng.M
    rng = np.random.default_rng(0)
    survey = {'genres': list(M['genre_label_to_idx'])[:2], 'price': 'mid', 'rate': '50', 'region': next(iter(M['regions']))}
    rows, peak = [], rss1
    for k in [0, 1, 3, 5, 10]:
        for sv_name, sv in [('설문 없음', None), ('설문 있음', survey)]:
            lat = []
            for rep in range(REPS + 5):
                ids = rng.choice(eng.ids, k, replace=False)
                events = [{'event_type': rng.choice(['view', 'view', 'save']), 'coupon_id': str(c), 'hours_ago': float(rng.uniform(0, 48))} for c in ids]
                t = time.perf_counter(); r = eng.recommend(sv, events); dt = (time.perf_counter() - t) * 1000
                if rep >= 5: lat.append(dt)
                peak = max(peak, rss_mb())
            lat = np.array(lat)
            rows.append(dict(행동수=k, 설문=sv_name, 모드=r['mode'], 반복=len(lat), 평균_ms=lat.mean(), 중앙_ms=np.median(lat),
                             P95_ms=np.percentile(lat, 95), 최대_ms=lat.max()))
    import pandas as pd
    d = pd.DataFrame(rows)
    sizes = dict(model_web_json_KB=os.path.getsize(MODEL) / 1024, mlp_weights_KB=size_kb(M['mlp']), dae_weights_KB=size_kb(M['dae']),
                 catalog_KB=size_kb(M['catalog']), catalog_coupons=len(M['catalog']), mlp_models=len(M['mlp']) if isinstance(M['mlp'], list) else 1)
    web_js = os.path.join(ROOT, 'apps', 'web', 'data', 'model.js')
    if os.path.exists(web_js): sizes['web_model_js_KB'] = os.path.getsize(web_js) / 1024
    env = dict(측정일=time.strftime('%Y-%m-%d %H:%M'), python=platform.python_version(), numpy=np.__version__,
               os=platform.platform(), cpu=platform.processor() or platform.machine(), 논리코어=psutil.cpu_count(),
               메모리_GB=round(psutil.virtual_memory().total / 2**30, 1), 반복=REPS, 워밍업=5,
               방법='Engine.recommend 1회 = feature 계산(225×34)+MLP 5개+DAE(행동 0건)+다양성 재정렬 4개+정책 W4 탐색 1칸+이유 산출+확률 3필드. API 통신·브라우저 렌더링 제외',
               엔진로드_ms=round(load_ms, 1), RSS_로드전_MB=round(rss0, 1), RSS_로드후_MB=round(rss1, 1),
               RSS_엔진증가_MB=round(rss1 - rss0, 1), RSS_측정중최대_MB=round(peak, 1), **{k: round(v, 1) for k, v in sizes.items()})
    os.makedirs(RES, exist_ok=True)
    d.round(3).to_csv(os.path.join(RES, 'F_ops_metrics.csv'), index=False)
    json.dump(env, open(os.path.join(RES, 'F_ops_env.json'), 'w'), ensure_ascii=False, indent=1)
    pd.set_option('display.width', 200); print(d.round(2).to_string(index=False)); print(json.dumps(env, ensure_ascii=False, indent=1))
