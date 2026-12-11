"""Ponpare CSV(Kaggle Coupon Purchase Prediction) → 분석용 캐시(pickle). 가장 먼저 실행.
사용: CC_DATA=<csv 폴더> python ml/src/prepare_data.py"""
import os, pandas as pd
D = os.getenv('CC_DATA', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'ponpare'))
E = os.getenv('CC_CACHE', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'cache')); os.makedirs(E, exist_ok=True)
pd.read_csv(f'{D}/coupon_list_train.csv', parse_dates=['DISPFROM', 'DISPEND']).to_pickle(f'{E}/cl.pkl')
pd.read_csv(f'{D}/coupon_detail_train.csv', parse_dates=['I_DATE']).to_pickle(f'{E}/det.pkl')
pd.read_csv(f'{D}/coupon_visit_train.csv', parse_dates=['I_DATE']).to_pickle(f'{E}/vis.pkl')
pd.read_csv(f'{D}/user_list.csv').to_pickle(f'{E}/us.pkl')
print('cache ready:', E)
