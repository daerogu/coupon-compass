import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle, itertools
from tune_mlp import *
from expC import *
from hybrid import eval_blend
from discovery import disc_eval
R=pickle.load(open('R_C.pkl','rb'))
TR=[]
for d in pd.date_range(C_CUTOFF-pd.Timedelta(days=29),periods=28):
    ctx,pos=ctx_B(d,HOLD); X=features(ctx,R,ctx.user_global); TR.append((X.astype(np.float32),pos,ctx.seen()>0))
ps=[]
for s in range(5):
    X,y=sample(TR,10,seed=s); ps.append(fit_mlp(X,y,(64,32),1e-2,seed=s))
# (모델 객체는 lambda라 저장 생략)
def mlp_score(ctx,R_):
    X=features(ctx,R_,ctx.user_global).astype(np.float32); nu,nc,F=X.shape; Z=X.reshape(-1,F)
    return np.mean([p(Z) for p in ps],0).reshape(nu,nc)+tie(ctx)
out={}
for nm in ['val','test']:
    ev=pickle.load(open(f'C_{nm}_events.pkl','rb'))
    df,store,meta=run_C({'Feature-MLP(메인)':mlp_score},ev,R)
    st,mt=pickle.load(open(f'C_{nm}_scores.pkl','rb')); st['Feature-MLP(메인)']=store['Feature-MLP(메인)']
    pickle.dump((st,mt),open(f'C_{nm}_scores.pkl','wb')); out[nm]=(st,mt,ev)
    old=pd.read_csv(f'C_{nm}_rows.csv'); old=old[old.model!='Feature-MLP(메인)']; pd.concat([old,df]).to_csv(f'C_{nm}_rows.csv',index=False)
# k별 결합: C-val 튜닝 → C-test
names=['Feature-MLP(메인)','Pop(타입)','DAE(타입)','Content+지역','ItemCF(ID)']
def m4(m): return [(tau,c,1,p) for (u,k,tau,c,p) in m]
sv,mv,_=out['val']; st,mt,evt=out['test']; MV,MT=m4(mv),m4(mt)
kv=np.array([m[1] for m in mv]); kt=np.array([m[1] for m in mt]); rows=[]
for k in KS:
    iv=np.where(kv==k)[0]; it=np.where(kt==k)[0]; best=None
    for w in itertools.product([1],[0,.5,1],[0,.5,1],[0,.5],[0,.5]):
        r=eval_blend(sv,MV,names,w,iv)
        if best is None or r['NDCG5']>best[1]['NDCG5']+1e-9: best=(w,r)
    rt=eval_blend(st,MT,names,best[0],it); rl=eval_blend(st,MT,names,(1,0,0,0,0),it)
    rows.append(dict(k=k,w=best[0],test_HR_blend=rt['HR5'],test_HR_mlp=rl['HR5'],test_NDCG_blend=rt['NDCG5'],test_NDCG_mlp=rl['NDCG5'],n=len(it)))
r=pd.DataFrame(rows); print(r.round(3).to_string(index=False)); r.to_csv('C_hybrid_mlp.csv',index=False)
# 전체·발견 지표 표 (테스트)
tab=[]
for m,L in st.items():
    for i,(u,k,tau,H,cands,tg) in enumerate(evt):
        pos=mt[i][4]; S=L[i]
        top=np.argsort(-S[0])[:5]; hit=float(np.isin(top,list(pos[0])).any())
        seen=np.isin(cands,list(set(H.ci.values.tolist())))[None,:]
        d=disc_eval(S,cands,tau,pos,seen)
        tab.append(dict(model=m,k=k,hit=hit,disc_hit=(d.hit.iloc[0] if d is not None else np.nan)))
t=pd.DataFrame(tab); t.to_csv('C_test_table.csv',index=False)
print(t.groupby(['model','k']).hit.mean().unstack().round(3).to_string()); print(t.groupby(['model','k']).disc_hit.mean().unstack().round(3).to_string())
