import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle, expB
from expB import *
V={'LGBM-본쿠폰제외':['seen_w','seen_n','hrs_last_seen','bought_c'],'LGBM-지역제외':['ken_share','pref_in_area'],
   'LGBM-타입제외':['type_share','type_pop'],'LGBM-신선도제외':['is_new','hrs_since_start']}
R=Regime(TEST_START,type_cfgs=('backoff',))
days=pd.date_range(TEST_DAYS[0]-pd.Timedelta(days=28),periods=28)
train_learned(R,days,variants=V)
imp=pd.Series(R.learned['lgbm'].booster_.feature_importance('gain'),index=FEAT_NAMES).sort_values(ascending=False)
print((imp/imp.sum()).round(3).head(15).to_string())
M={'LightGBM':m_learned('lgbm'),**{k:m_learned(k) for k in V}}
r=run_B(M,TEST_DAYS,R); print(r.round(4).to_string(index=False)); r.to_csv('D_test.csv',index=False)
# 조회만 이력
expB.HIST_MODE['mode']='view'
R2=Regime(TEST_START,type_cfgs=('backoff',)); train_learned(R2,days)
r2=run_B({'LightGBM(조회만 이력)':m_learned('lgbm'),'Content+지역(조회만)':m_content(F_REG),'ItemCF(ID,조회만)':m_itemcf_id(True)},TEST_DAYS,R2)
print(r2.round(4).to_string(index=False)); r2.to_csv('D_test_view.csv',index=False)
(imp/imp.sum()).to_csv('lgbm_importance.csv')
