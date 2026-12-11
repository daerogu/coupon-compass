"""스모크 테스트용 합성 데이터 (Ponpare와 같은 스키마, 아주 작은 규모). 실제 결과용이 아니다.

용도: 원본 CSV 없이 v4 파이프라인(전처리→P0 수정 코드→정책·ablation·분포·C-2 스크립트)이
오류 없이 끝까지 도는지만 확인한다. 수치는 의미 없다.
사용: python tests/make_synthetic_ponpare.py <출력 폴더>
"""
import sys, os, numpy as np, pandas as pd

OUT = sys.argv[1] if len(sys.argv) > 1 else 'synthetic_ponpare'
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(0)
GEN = ['宅配', 'グルメ', 'ホテル・旅館', 'ヘアサロン', 'リラクゼーション', 'その他のクーポン', 'エステ', 'レッスン', 'レジャー', 'ネイル・アイ', 'ギフトカード', '健康・医療', 'ビューティー']
PREFS = ['東京都', '神奈川県', '大阪府', '愛知県', '福岡県', '北海道']
NU, NC = 400, 3000
start, end = pd.Timestamp('2011-07-01 12:00'), pd.Timestamp('2012-06-23 12:00')
days = (end - start).days

disp = start + pd.to_timedelta(rng.integers(0, days - 2, NC), unit='D')
per = rng.choice([1, 2, 3, 3, 4, 5, 7], NC)
cat = rng.choice([1500, 3000, 5000, 8000, 12000, 20000], NC)
rate = rng.choice(np.arange(30, 91), NC)
cl = pd.DataFrame(dict(COUPON_ID_hash=[f'c{i:05d}' for i in range(NC)], GENRE_NAME=rng.choice(GEN, NC, p=None),
                       CATALOG_PRICE=cat, PRICE_RATE=rate, DISCOUNT_PRICE=(cat * (100 - rate) / 100).astype(int),
                       DISPFROM=disp, DISPEND=disp + pd.to_timedelta(per, unit='D'), DISPPERIOD=per,
                       ken_name=rng.choice(PREFS, NC), large_area_name='x', small_area_name='y', CAPSULE_TEXT='テスト',
                       VALIDFROM=disp, VALIDEND=disp + pd.to_timedelta(per + 90, unit='D'), VALIDPERIOD=per + 90))
# 판매 중 후보가 매일 충분하도록 테스트 기간 근처 쿠폰을 보강
extra = 400; d2 = pd.Timestamp('2012-04-01 12:00') + pd.to_timedelta(rng.integers(0, 82, extra), unit='D')
ce = cl.sample(extra, random_state=1).copy(); ce['COUPON_ID_hash'] = [f'e{i:05d}' for i in range(extra)]
ce['DISPFROM'] = d2; ce['DISPEND'] = d2 + pd.to_timedelta(ce.DISPPERIOD, unit='D'); cl = pd.concat([cl, ce], ignore_index=True)
cl.to_csv(f'{OUT}/coupon_list_train.csv', index=False)
area = cl[['COUPON_ID_hash']].assign(PREF_NAME=cl.ken_name); area.to_csv(f'{OUT}/coupon_area_train.csv', index=False)

us = pd.DataFrame(dict(USER_ID_hash=[f'u{i:04d}' for i in range(NU)], SEX_ID=rng.choice(['m', 'f'], NU),
                       AGE=rng.integers(20, 70, NU), PREF_NAME=rng.choice(PREFS + [np.nan], NU),
                       REG_DATE='2011-06-01', WITHDRAW_DATE=np.nan))
us.to_csv(f'{OUT}/user_list.csv', index=False)

ufav = rng.integers(0, len(GEN), NU); first = np.array(start + pd.to_timedelta(rng.integers(0, days - 5, NU), unit='D'))
first[:80] = np.array(pd.Timestamp('2012-05-05') + pd.to_timedelta(rng.integers(0, 40, 80), unit='D'))  # 실험 C holdout 대상
vis, det = [], []
cl_from = cl.DISPFROM.values; cl_end = cl.DISPEND.values; cl_g = cl.GENRE_NAME.map({g: i for i, g in enumerate(GEN)}).values
for u in range(NU):
    f0 = pd.Timestamp(first[u]); n = rng.integers(15, 60); ts = np.sort(f0 + pd.to_timedelta(rng.uniform(0, (end - f0).days, n), unit='D'))
    ts = ts[ts < end]
    for t in pd.DatetimeIndex(ts):
        on = np.where((cl_from <= np.datetime64(t)) & (cl_end > np.datetime64(t)))[0]
        if len(on) == 0: continue
        w = np.where(cl_g[on] == ufav[u], 5.0, 1.0); c = rng.choice(on, p=w / w.sum())
        cid = cl.COUPON_ID_hash.iat[c]
        vis.append((u, cid, t, 0, f's{u}_{t.dayofyear}'))
        if rng.random() < 0.12:
            tp = t + pd.Timedelta(minutes=int(rng.integers(1, 600)))
            vis.append((u, cid, tp, 1, f's{u}_{t.dayofyear}')); det.append((u, cid, tp))
vis = pd.DataFrame(vis, columns=['u', 'VIEW_COUPON_ID_hash', 'I_DATE', 'PURCHASE_FLG', 'SESSION_ID_hash'])
vis['USER_ID_hash'] = us.USER_ID_hash.values[vis.u]; vis = vis.drop(columns='u')
vis['PURCHASEID_hash'] = ''; vis['PAGE_SERIAL'] = 1; vis['REFERRER_hash'] = 'r'
vis.to_csv(f'{OUT}/coupon_visit_train.csv', index=False)
det = pd.DataFrame(det, columns=['u', 'COUPON_ID_hash', 'I_DATE'])
det['USER_ID_hash'] = us.USER_ID_hash.values[det.u]; det = det.drop(columns='u')
det['ITEM_COUNT'] = 1; det['SMALL_AREA_NAME'] = 'y'; det['PURCHASEID_hash'] = [f'p{i}' for i in range(len(det))]
det.to_csv(f'{OUT}/coupon_detail_train.csv', index=False)
print(OUT, 'coupons', len(cl), 'visits', len(vis), 'purchases', len(det))
