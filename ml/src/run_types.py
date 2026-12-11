import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import time
from expB import *
t0=time.time()
R=Regime(VAL_START,type_cfgs=('raw','backoff','gp')); print('regime',round(time.time()-t0),'s', {k:v[1] for k,v in R.types.items()})
M={}
for cfg in ['raw','backoff','gp']:
    M[f'Pop타입[{cfg}]']=m_poptype(cfg); M[f'ItemCF타입[{cfg}]']=m_itemcf_type(cfg); M[f'MF타입[{cfg}]']=m_mf_type(cfg); M[f'DAE타입[{cfg}]']=m_dae(cfg)
M.update({'Pop구매':m_pop('purch'),'Pop조회':m_pop('view'),'Pop가중':m_pop('mix')})
t0=time.time(); r=run_B(M,VAL_DAYS,R); print('eval',round(time.time()-t0),'s')
pd.set_option('display.width',220); print(r.round(4).to_string(index=False)); r.to_csv('val_types.csv',index=False)
