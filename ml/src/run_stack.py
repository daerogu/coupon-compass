import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle, models
from expB import *
models.EXTRA['on']=True
out=[]
for split,cut,days in [('val',VAL_START,VAL_DAYS),('test',TEST_START,TEST_DAYS)]:
    R=Regime(cut,type_cfgs=('backoff',),mf=False,dae=False)
    tr=pd.date_range(days[0]-pd.Timedelta(days=28),periods=28); train_learned(R,tr)
    r=run_B({'Hybrid(LGBM+CF·Content점수)':m_learned('lgbm'),'Hybrid(MLP+CF·Content점수)':m_learned('mlp')},days,R); r['split']=split; out.append(r)
    print(r.round(4).to_string(index=False))
pd.concat(out).to_csv('B_stack.csv',index=False)
