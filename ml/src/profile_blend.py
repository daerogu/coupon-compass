"""3번: MLP에 '관심 프로필(콘텐츠 기반 코사인)' 순위를 α만큼 섞을 때의 정확도·발견·반응성 트레이드오프.
반응성 = 발견 Top-5 중 사용자 이력의 최다 장르와 같은 장르 비율 (행동을 따라가는 정도)"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # v4: 절대경로 제거
import pickle
from expB import *
from discovery import disc_eval
from hybrid import _C
main=pickle.load(open('mlp_main_scores.pkl','rb'))
rows=[]
for split,days in [('val',VAL_DAYS),('test',TEST_DAYS)]:
    st,_=pickle.load(open(f'B_{split}_scores.pkl','rb')); Sm,meta=main[split]
    ctxs=[ctx_B(d) for d in days]
    topg=[]
    for ctx,pos in ctxs:
        H=ctx.H; g=pd.Series(H.wd.values).groupby([H.ul.values,G_IDX[H.ci.values]]).sum()
        tg=np.full(ctx.nu,-1)
        if len(g): idx=g.groupby(level=0).idxmax(); tg[idx.index.values]=[v[1] for v in idx.values]
        topg.append(tg)
    for a in [0,0.1,0.2,0.3,0.5,1.0]:
        F=[];Dd=[];resp=[]
        for k,((ctx,pos),S,C) in enumerate(zip(ctxs,Sm,st['Content'])):
            B=rank_pct(S)+a*rank_pct(C); seen=ctx.seen()>0
            df,_=evaluate(B,ctx,pos); F.append(df); d=disc_eval(B,ctx.cands,ctx.t,pos,seen)
            if d is not None: Dd.append(d)
            B2=B.copy(); B2[seen]=-1e9; top=np.argsort(-B2,1)[:,:5]
            gm=(G_IDX[ctx.cands][top]==topg[k][:,None]); resp.append(gm[topg[k]>=0].mean(1))
        f=pd.concat(F); d=pd.concat(Dd)
        rows.append(dict(split=split,alpha=a,HR5=f.hit.mean(),disc_HR5=d.hit.mean(),disc_NDCG5=d.ndcg.mean(),Div5=f['div'].mean(),반응성=np.concatenate(resp).mean()))
# C (신규 사용자): 저장된 MLP·Content 점수로 동일 비교
for split in ['val','test']:
    st,mt=pickle.load(open(f'C_{split}_scores.pkl','rb')); ev=pickle.load(open(f'C_{split}_events.pkl','rb'))
    for a in [0,0.1,0.2,0.3,0.5,1.0]:
        hit=[];dh=[];rs=[]
        for i,(u,k,tau,H,cands,tg) in enumerate(ev):
            if k==0: continue
            B=rank_pct(st['Feature-MLP(메인)'][i])+a*rank_pct(st['Content'][i]); pos=mt[i][4]
            seen=np.isin(cands,list(set(H.ci.values.tolist())))[None,:]
            top=np.argsort(-B[0])[:5]; hit.append(np.isin(top,list(pos[0])).any())
            d=disc_eval(B,cands,tau,pos,seen)
            if d is not None: dh.append(d.hit.iloc[0])
            B2=B.copy(); B2[seen]=-1e9; t5=np.argsort(-B2[0])[:5]
            g=pd.Series(H.w.values).groupby(G_IDX[H.ci.values]).sum().idxmax(); rs.append((G_IDX[cands][t5]==g).mean())
        rows.append(dict(split='C-'+split+'(k≥1)',alpha=a,HR5=np.mean(hit),disc_HR5=np.mean(dh),Div5=np.nan,반응성=np.mean(rs)))
r=pd.DataFrame(rows); r.to_csv('profile_blend.csv',index=False); pd.set_option('display.width',200); print(r.round(4).to_string(index=False))
