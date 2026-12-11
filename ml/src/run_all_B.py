import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import time, pickle
from expB import *
def build(cutoff, start_day, ndays=28):
    R=Regime(cutoff,type_cfgs=('backoff',))
    days=pd.date_range(pd.Timestamp(start_day)-pd.Timedelta(days=ndays),periods=ndays)
    n,pr=train_learned(R,days); print('train rows',n,'pos rate',round(pr,3)); return R
MODELS={'Random':lambda c,R: np.random.default_rng(0).random((c.nu,len(c.cands))),
 'Pop구매(ID)':m_pop('purch'),'Pop조회(ID)':m_pop('view'),'Pop가중(ID)':m_pop('mix'),'Pop(타입)':m_poptype(),
 'Rule':m_rule,'Content':m_content(F_BASE),'Content+지역':m_content(F_REG),
 'ItemCF(ID)':m_itemcf_id(True),'ItemCF(ID,자기제외)':m_itemcf_id(False),'ItemCF(타입)':m_itemcf_type(),
 'BPR-MF(타입)':m_mf_type(),'DAE(타입)':m_dae(),'Feature-MLP':m_learned('mlp'),'LightGBM':m_learned('lgbm')}
for split,cut,days in [('val',VAL_START,VAL_DAYS),('test',TEST_START,TEST_DAYS)]:
    t0=time.time(); R=build(cut,days[0]); print(split,'build',round(time.time()-t0),'s')
    out,store,P=run_B(MODELS,days,R,keep_scores=True); print(split,'eval',round(time.time()-t0),'s')
    pd.set_option('display.width',220); print(out.round(4).to_string(index=False)); out.to_csv(f'B_{split}.csv',index=False)
    pickle.dump((store,[(c.t,c.cands,c.nu,p) for c,p in P]),open(f'B_{split}_scores.pkl','wb'))
    pickle.dump(R,open(f'R_{split}_full.pkl','wb'))
# v4 P0: negative 추출의 처음 충돌 비율(=v3 방식이었다면 positive가 negative로 들어갔을 비율) 기록
import json
from negs import collision_report
json.dump(collision_report(), open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results', 'neg_collision_%s.json' % os.path.basename(__file__)[:-3]), 'w'), ensure_ascii=False, indent=1)
print('negative 충돌 비율', collision_report())
