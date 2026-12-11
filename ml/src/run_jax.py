"""실험 B: NeuMF 계열·GRU (검증 → 테스트), 전체·발견 지표"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle, time
from models_jax import *
from expB import *
from discovery import disc_eval
from hybrid import _C
out=[]
for split,cut,days in [('val',VAL_START,VAL_DAYS),('test',TEST_START,TEST_DAYS)]:
    t0=time.time(); R=Regime(cut,type_cfgs=('backoff',),mf=False,dae=False); c=R.tcfg['backoff']
    uu,ii=ncf_data(cut,c['tinv']); known=np.zeros(NU,bool); known[np.unique(uu)]=True; R.ncf={}
    for kind in ['gmf','mlp','neumf']:
        R.ncf[kind]=(train_ncf(uu,ii,c['nt'],kind),kind,known); print(split,kind,'trained',round(time.time()-t0),flush=True)
    R.gru={}
    for nm,shf in [('gru',False),('gru_shuf',True)]:
        X=gru_sequences(cut,c['tinv'],shuffle=shf); print(split,nm,'seqs',X.shape,flush=True); R.gru[nm]=train_gru(X,c['nt'])
    M={'GMF(유형)':m_ncf('gmf'),'MLP-NCF(유형)':m_ncf('mlp'),'NeuMF(유형)':m_ncf('neumf'),'GRU(유형 시퀀스)':m_gru('gru'),'GRU-순서섞음':m_gru('gru_shuf',shuffle=True)}
    rows={m:[] for m in M}; drows={m:[] for m in M}; store={m:[] for m in M}; kn=[]
    for d in days:
        ctx,pos=ctx_B(d); seen=ctx.seen()>0; kn.append(known[ctx.user_global])
        for m,f in M.items():
            S=f(ctx,R); df,_=evaluate(S,ctx,pos); rows[m].append(df); store[m].append(S)
            dd=disc_eval(S,ctx.cands,ctx.t,pos,seen)
            if dd is not None: drows[m].append(dd)
    for m in M:
        a=pd.concat(rows[m]); b=pd.concat(drows[m])
        out.append(dict(split=split,model=m,HR5=a.hit.mean(),NDCG5=a.ndcg.mean(),HR5_new=a.hit_new.mean(),disc_HR5=b.hit.mean(),Div5=a['div'].mean(),n=len(a),known_users=float(np.concatenate(kn).mean())))
    pickle.dump(store,open(f'B_{split}_jax_scores.pkl','wb'))
    print(pd.DataFrame(out).round(4).to_string(index=False),flush=True)
pd.DataFrame(out).to_csv('B_jax.csv',index=False)
# v4 P0: negative 추출의 처음 충돌 비율(=v3 방식이었다면 positive가 negative로 들어갔을 비율) 기록
import json
from negs import collision_report
json.dump(collision_report(), open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results', 'neg_collision_%s.json' % os.path.basename(__file__)[:-3]), 'w'), ensure_ascii=False, indent=1)
print('negative 충돌 비율', collision_report())
