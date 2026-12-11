"""고객군(성별×연령대)별 쿠폰 선호도 — 실험실 04 탭용 (v6.0)
입력: 원본 user_list.csv, coupon_detail_train.csv, coupon_list_train.csv (학습기간 전체 구매)
출력: ml/results/J_segments_genre.csv, apps/web/data/segments.js
선호도 = 그 고객군의 구매 건수 중 해당 분야 비중. 리프트 = 고객군 비중 / 전체 비중.
"""
import sys, json, os, pandas as pd, numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from cctypes import GENRE_KO
D = sys.argv[1] if len(sys.argv) > 1 else 'data'
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
US = pd.read_csv(f'{D}/user_list.csv')
DT = pd.read_csv(f'{D}/coupon_detail_train.csv')
CL = pd.read_csv(f'{D}/coupon_list_train.csv')
CL['G'] = CL.GENRE_NAME.map(GENRE_KO)
BANDS = [(0, 29, '20대 이하'), (30, 39, '30대'), (40, 49, '40대'), (50, 59, '50대'), (60, 200, '60대 이상')]
def band(a):
    for lo, hi, n in BANDS:
        if lo <= a <= hi: return n
US['AB'] = US.AGE.map(band); US['SX'] = US.SEX_ID.map({'m': '남성', 'f': '여성'})
P = DT.merge(US[['USER_ID_hash', 'AB', 'SX']], on='USER_ID_hash').merge(
    CL[['COUPON_ID_hash', 'G', 'DISCOUNT_PRICE', 'PRICE_RATE']], on='COUPON_ID_hash')
genres = P.G.value_counts().index.tolist()
overall = P.G.value_counts(normalize=True)
rows = []; segs = []
for sx in ['여성', '남성']:
    for _, _, ab in BANDS:
        q = P[(P.SX == sx) & (P.AB == ab)]
        n_users = int(((US.SX == sx) & (US.AB == ab)).sum())
        buyers = q.USER_ID_hash.nunique()
        sh = q.G.value_counts(normalize=True)
        segs.append({'sex': sx, 'age': ab, 'users': n_users, 'buyers': int(buyers), 'purchases': int(len(q)),
                     'per_buyer': round(len(q) / max(buyers, 1), 2),
                     'med_price': int(q.DISCOUNT_PRICE.median()), 'mean_rate': round(float(q.PRICE_RATE.mean()), 1),
                     'count': {g: int((q.G == g).sum()) for g in genres},
                     'share': {g: round(float(sh.get(g, 0)), 4) for g in genres},
                     'lift': {g: round(float(sh.get(g, 0) / overall[g]), 2) for g in genres}})
        for g in genres:
            rows.append([sx, ab, g, len(q), round(float(sh.get(g, 0)), 4), round(float(sh.get(g, 0) / overall[g]), 3)])
pd.DataFrame(rows, columns=['sex', 'age', 'genre', 'n_purchases', 'share', 'lift']).to_csv(
    f'{ROOT}/ml/results/J_segments_genre.csv', index=False)
out = {'source': 'Ponpare 학습기간 구매 전체(coupon_detail_train) × 회원 정보(user_list)',
       'n_purchases': int(len(P)), 'n_users': int(len(US)), 'n_buyers': int(P.USER_ID_hash.nunique()),
       'genres': genres, 'overall': {g: round(float(overall[g]), 4) for g in genres},
       'age_bands': [b[2] for b in BANDS], 'segments': segs,
       'overall_med_price': int(P.DISCOUNT_PRICE.median()), 'overall_mean_rate': round(float(P.PRICE_RATE.mean()), 1)}
open(f'{ROOT}/apps/web/data/segments.js', 'w').write('/* 고객군별 쿠폰 선호도 (ml/src/segments.py 생성) */\nwindow.CC_SEGMENTS=' + json.dumps(out, ensure_ascii=False) + ';\n')
print(json.dumps({k: out[k] for k in ['n_purchases', 'n_users', 'n_buyers', 'genres', 'overall']}, ensure_ascii=False))
for s in segs: print(s['sex'], s['age'], s['users'], s['buyers'], s['purchases'], s['med_price'], s['mean_rate'], sorted(s['lift'].items(), key=lambda x: -x[1])[:3], sorted(s['share'].items(), key=lambda x: -x[1])[:3])
