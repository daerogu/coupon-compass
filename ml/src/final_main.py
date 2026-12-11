"""메인 모델(Feature-MLP, log변환·alpha1e-2·5시드 앙상블) 최종 평가 + 신뢰구간 + 다양성 재정렬"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle
from tune_mlp import *
from hybrid import _C
def ens_fit(TR, seeds=5):
    """메인 모델: 시드 0~4로 음성 표본과 초기값을 바꿔 MLP 5개를 학습하고, 평가 때 점수를 평균한다."""
    ps = []
    for s in range(seeds):
        X, y = sample(TR, 10, seed=s)                       # 시드별 학습 표본(정답 1 : 음성 10)
        ps.append(fit_mlp(X, y, (64, 32), 1e-2, seed=s))    # 은닉 (64, 32), L2 alpha=1e-2
    return ps
def scores(ps, EVL):
    out=[]
    for X,pos,seen,t,cands in EVL:
        nu,nc,F=X.shape; Z=X.reshape(-1,F); out.append(np.mean([p(Z) for p in ps],0).reshape(nu,nc))
    return out
res={}
for split,cut,days in [('val',VAL_START,VAL_DAYS),('test',TEST_START,TEST_DAYS)]:
    TR,EVL=build_cache(cut,days,split); ps=ens_fit(TR); S=scores(ps,EVL)
    res[split]=(S,[(e[1],e[2],e[3],e[4]) for e in EVL])
pickle.dump(res,open('mlp_main_scores.pkl','wb'))

# --- 사용자-일 단위 결과 행 (전체/발견) ---
def rows_for(S_list, meta, disc=False):
    out=[]
    for S,(pos,seen,t,cands) in zip(S_list,meta):
        if disc:
            df=disc_eval(S,cands,t,pos,seen)
        else:
            df,_=evaluate(S,_C(t,cands,S.shape[0]),pos)
        out.append(df)
    return pd.concat(out).reset_index(drop=True)
sv,_=pickle.load(open('B_val_scores.pkl','rb')); st,_=pickle.load(open('B_test_scores.pkl','rb'))
allS={'test':{**st,'Feature-MLP(메인)':res['test'][0]},'val':{**sv,'Feature-MLP(메인)':res['val'][0]}}
rng=np.random.default_rng(0); B=1000
summary=[]
for split in ['val','test']:
    meta=res[split][1]
    for m,L in allS[split].items():
        if m=='Feature-MLP': m2='Feature-MLP(1차)'
        else: m2=m
        for disc in [False,True]:
            r=rows_for(L,meta,disc); h=r.hit.values; n=len(h)
            bs=[h[rng.integers(0,n,n)].mean() for _ in range(B)]
            summary.append(dict(split=split,model=m2,metric='발견' if disc else '전체',HR5=h.mean(),lo=np.percentile(bs,2.5),hi=np.percentile(bs,97.5),
                                NDCG5=r.ndcg.mean(),HR5_new=r.hit_new.mean(),Div5=r['div'].mean(),n=n))
sm=pd.DataFrame(summary); sm.to_csv('B_final_ci.csv',index=False)
pd.set_option('display.width',220)
print(sm[sm.split=='test'].sort_values(['metric','HR5'],ascending=[True,False]).round(4).to_string(index=False))

# --- 다양성 재정렬: 같은 장르가 이미 뽑혔으면 감점 (λ × 이미 뽑힌 같은 장르 수) ---
def rerank(S,cands,lam,k=5):
    P=rank_pct(S); g=G_IDX[cands]; out=np.zeros_like(S)
    for i in range(S.shape[0]):
        chosen=[]; cnt={}
        sc=P[i].copy()
        for r in range(k):
            adj=sc-lam*np.array([cnt.get(x,0) for x in g]); adj[chosen]=-1e9
            j=int(adj.argmax()); chosen.append(j); cnt[g[j]]=cnt.get(g[j],0)+1
        out[i]=P[i]*1e-3; out[i,chosen]=10-np.arange(k)
    return out
div=[]
for split in ['val','test']:
    S_list,meta=res[split]
    for lam in [0,0.02,0.05,0.1,0.2,1.0]:
        L=[rerank(S,m[3],lam) for S,m in zip(S_list,meta)]
        for disc in [False,True]:
            r=rows_for(L,meta,disc); div.append(dict(split=split,lam=lam,metric='발견' if disc else '전체',HR5=r.hit.mean(),NDCG5=r.ndcg.mean(),Div5=r['div'].mean()))
dv=pd.DataFrame(div); dv.to_csv('B_diversity.csv',index=False); print(dv.round(4).to_string(index=False))
