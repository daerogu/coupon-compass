"""4번: 실험 C 안정성 — MLP 5시드 앙상블을 서로 다른 시드 세트 3개로 반복 + 사용자 부트스트랩 95% CI"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle
from tune_mlp import *
from expC import *
from discovery import disc_eval
R=pickle.load(open('R_C.pkl','rb'))
TR=[]
for d in pd.date_range(C_CUTOFF-pd.Timedelta(days=29),periods=28):
    ctx,pos=ctx_B(d,HOLD); X=features(ctx,R,ctx.user_global); TR.append((X.astype(np.float32),pos,ctx.seen()>0))
ev=pickle.load(open('C_test_events.pkl','rb'))
Xev=[]
for (u,k,tau,H,cands,tg) in ev:
    ctx=Ctx(tau,[u],H,cands); ctx.user_global=np.array([u]); Xev.append((features(ctx,R,np.array([u]))[0].astype(np.float32),[ctx.cpos[c] for c in tg],np.isin(cands,list(set(H.ci.values.tolist())))))
rows=[]
for rep,seeds in enumerate([range(0,5),range(5,10),range(10,15)]):
    ps=[]
    for s in seeds:
        X,y=sample(TR,10,seed=s); ps.append(fit_mlp(X,y,(64,32),1e-2,seed=s))
    for i,((u,k,tau,H,cands,tg),(X,pos,seen)) in enumerate(zip(ev,Xev)):
        sc=np.mean([p(X) for p in ps],0); top=np.argsort(-sc)[:5]; hit=float(np.isin(top,pos).any())
        s2=sc.copy(); s2[seen]=-1e9; P2=[p for p in pos if not seen[p]]
        dh=float(np.isin(np.argsort(-s2)[:5],P2).any()) if P2 else np.nan
        rows.append(dict(rep=rep,k=k,u=u,hit=hit,disc=dh))
    print('rep',rep,'done',flush=True)
r=pd.DataFrame(rows); r.to_csv('C_seed_rows.csv',index=False)
rng=np.random.default_rng(0); out=[]
for k,g in r[r.rep==0].groupby('k'):
    for col in ['hit','disc']:
        h=g[col].dropna().values; bs=[h[rng.integers(0,len(h),len(h))].mean() for _ in range(1000)]
        reps=[r[(r.rep==j)&(r.k==k)][col].mean() for j in range(3)]
        out.append(dict(k=k,metric=col,mean=h.mean(),lo=np.percentile(bs,2.5),hi=np.percentile(bs,97.5),rep0=reps[0],rep1=reps[1],rep2=reps[2],n=len(h)))
o=pd.DataFrame(out); o.to_csv('C_seed_ci.csv',index=False); print(o.round(3).to_string(index=False))
