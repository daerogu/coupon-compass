import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle, time
from expC import *
t0=time.time(); R=build_C_regime(); print('regime',round(time.time()-t0)); pickle.dump(R,open('R_C.pkl','wb'))
M={'Pop가중(ID)':m_pop('mix'),'Pop(타입)':m_poptype(),'Rule':m_rule,'Content':m_content(F_BASE),'Content+지역':m_content(F_REG),
   'ItemCF(ID)':m_itemcf_id(True),'ItemCF(타입)':m_itemcf_type(),'BPR-MF(타입)':m_mf_type(),'DAE(타입)':m_dae(),
   'Feature-MLP':m_learned('mlp'),'LightGBM':m_learned('lgbm')}
for nm in ['val','test']:
    # v4: v3에는 C_{val,test}_events.pkl을 만드는 스크립트가 없어 재현이 끊겼다 → 없으면 build_events로 생성
    if not os.path.exists(f'C_{nm}_events.pkl'):
        pickle.dump(build_events(C_VAL if nm=='val' else C_TEST),open(f'C_{nm}_events.pkl','wb')); print(nm,'관측기간 부족 제외',C_DROPPED,flush=True)
    ev=pickle.load(open(f'C_{nm}_events.pkl','rb'))
    df,store,meta=run_C(M,ev,R); df.to_csv(f'C_{nm}_rows.csv',index=False)
    pickle.dump((store,meta),open(f'C_{nm}_scores.pkl','wb'))
    print(nm,round(time.time()-t0)); print(df.groupby(['model','k']).hit.mean().unstack().round(3).to_string())
