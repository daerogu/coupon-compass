"""NeuMF·GRU 행을 B_final_ci.csv 형식으로 추가 (사용자-일 부트스트랩)"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle
from expB import *
from discovery import disc_eval
from hybrid import _C
ci=pd.read_csv('B_final_ci.csv'); ci=ci[~ci.model.isin(['GMF(유형)','MLP-NCF(유형)','NeuMF(유형)','GRU(유형 시퀀스)','GRU-순서섞음'])]
rng=np.random.default_rng(0); rows=[]
for split,days in [('val',VAL_DAYS),('test',TEST_DAYS)]:
    st=pickle.load(open(f'B_{split}_jax_scores.pkl','rb')); ctxs=[ctx_B(d) for d in days]
    for m,L in st.items():
        for disc in [False,True]:
            dfs=[]
            for (ctx,pos),S in zip(ctxs,L):
                if disc:
                    d=disc_eval(S,ctx.cands,ctx.t,pos,ctx.seen()>0)
                    if d is not None: dfs.append(d)
                else: dfs.append(evaluate(S,ctx,pos)[0])
            r=pd.concat(dfs); h=r.hit.values; bs=[h[rng.integers(0,len(h),len(h))].mean() for _ in range(1000)]
            rows.append(dict(split=split,model=m,metric='발견' if disc else '전체',HR5=h.mean(),lo=np.percentile(bs,2.5),hi=np.percentile(bs,97.5),NDCG5=r.ndcg.mean(),HR5_new=r.hit_new.mean(),Div5=r['div'].mean(),n=len(h)))
pd.concat([ci,pd.DataFrame(rows)]).to_csv('B_final_ci.csv',index=False); print(pd.DataFrame(rows)[lambda x:x.split=='test'].round(4).to_string(index=False))
