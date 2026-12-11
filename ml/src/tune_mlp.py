"""메인 모델 Feature-MLP 튜닝 (검증 기준). 학습·평가 feature 텐서를 한 번만 만들어 캐시"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pickle, time, os
from expB import *
from discovery import disc_eval
from hybrid import _C

def build_cache(cut, days_eval, tag):
    f=f'cache_{tag}.pkl'
    if os.path.exists(f): return pickle.load(open(f,'rb'))
    R=Regime(cut,type_cfgs=('backoff',),mf=False,dae=False)
    tr_days=pd.date_range(days_eval[0]-pd.Timedelta(days=28),periods=28)
    TR=[]
    for d in tr_days:
        ctx,pos=ctx_B(d); X=features(ctx,R,ctx.user_global); TR.append((X.astype(np.float32),pos,(ctx.seen()>0)))
    EVL=[]
    for d in days_eval:
        ctx,pos=ctx_B(d); X=features(ctx,R,ctx.user_global); EVL.append((X.astype(np.float32),pos,(ctx.seen()>0),ctx.t,ctx.cands))
    pickle.dump((TR,EVL),open(f,'wb'),protocol=4); return TR,EVL

def sample(TR, neg=10, seed=0, disc=False):
    """학습 표본 만들기. TR = 학습일별 (X: 사용자×후보×34 특징, pos: 사용자별 정답 후보 위치, seen: 이미 본 여부).
    정답 1개당 그날 후보 중 사지 않은 쿠폰을 neg개 뽑아 음성으로 둔다(10주차 Negative Sampling, 1:10).
    안 산 쿠폰이 싫다는 뜻은 아니며(2주차), 평가는 샘플링 없이 후보 전체로 한다. seed별로 고정 표본(Static)."""
    rng=np.random.default_rng(seed); Xs,ys=[],[]
    for X,pos,seen in TR:
        for i,P in enumerate(pos):
            P=np.array(sorted(P)); cand=np.arange(X.shape[1])
            if disc: P=P[~seen[i,P]]; cand=cand[~seen[i]]
            if len(P)==0: continue
            Nn=np.setdiff1d(cand,P); Nn=rng.choice(Nn,min(neg*len(P),len(Nn)),replace=False)
            Xs+= [X[i,P],X[i,Nn]]; ys+=[np.ones(len(P)),np.zeros(len(Nn))]
    return np.vstack(Xs),np.concatenate(ys)

LOGCOLS=[FEAT_NAMES.index(c) for c in ['hrs_last_seen','hrs_since_start','dispperiod','seen_w']]
def tf(X,log=True):
    X=X.copy()
    if log: X[...,LOGCOLS]=np.log1p(np.maximum(X[...,LOGCOLS],0))
    return X

def evaluate_model(predict, EVL, disc=False):
    dfs=[]
    for X,pos,seen,t,cands in EVL:
        nu,nc,F=X.shape; S=predict(X.reshape(-1,F)).reshape(nu,nc)
        if disc: df=disc_eval(S,cands,t,pos,seen)
        else: df,_=evaluate(S,_C(t,cands,nu),pos)
        dfs.append(df)
    d=pd.concat(dfs); return dict(HR5=d.hit.mean(),NDCG5=d.ndcg.mean(),HR5_new=d.hit_new.mean(),Div5=d['div'].mean(),n=len(d))

def fit_mlp(X,y,hidden=(64,32),alpha=1e-3,seed=0,log=True,lr=1e-3):
    """Feature-MLP 학습 (9주차 MLP). 34 → 64 → 32 → 1, ReLU, 출력 sigmoid, 손실 이진 교차엔트로피,
    Adam(lr), L2(alpha), 학습 표본의 10%를 떼어 15번 연속 개선이 없으면 조기 종료.
    PyTorch로 쓰면 nn.Sequential(Linear(34,64), ReLU, Linear(64,32), ReLU, Linear(32,1)) + BCEWithLogitsLoss + Adam(weight_decay).
    반환값은 새 특징 행렬 Z → 점수(0~1)를 내는 함수. 음성을 1:10으로 줄여 학습했으므로 실제 구매 확률은 아니다."""
    X=tf(X,log); sc=StandardScaler().fit(X)
    m=MLPClassifier(hidden_layer_sizes=hidden,alpha=alpha,learning_rate_init=lr,max_iter=300,early_stopping=True,n_iter_no_change=15,random_state=seed).fit(sc.transform(X),y)
    return lambda Z: m.predict_proba(sc.transform(tf(Z,log)))[:,1]

if __name__=='__main__':
    t0=time.time(); TR,EVL=build_cache(VAL_START,VAL_DAYS,'val'); print('cache',round(time.time()-t0))
    res=[]
    grid=[dict(name='base(64,32) a1e-3 neg10 raw',hidden=(64,32),alpha=1e-3,neg=10,log=False),
          dict(name='log변환',hidden=(64,32),alpha=1e-3,neg=10,log=True),
          dict(name='log+(128,64)',hidden=(128,64),alpha=1e-3,neg=10,log=True),
          dict(name='log+(128,64,32)',hidden=(128,64,32),alpha=1e-3,neg=10,log=True),
          dict(name='log+a1e-2',hidden=(64,32),alpha=1e-2,neg=10,log=True),
          dict(name='log+neg20',hidden=(64,32),alpha=1e-3,neg=20,log=True),
          dict(name='log+neg5',hidden=(64,32),alpha=1e-3,neg=5,log=True)]
    for g in grid:
        X,y=sample(TR,g['neg']); p=fit_mlp(X,y,g['hidden'],g['alpha'],log=g['log'])
        r=evaluate_model(p,EVL); rd=evaluate_model(p,EVL,disc=True)
        res.append(dict(cfg=g['name'],**{k:round(v,4) for k,v in r.items()},disc_HR5=round(rd['HR5'],4),disc_NDCG5=round(rd['NDCG5'],4))); print(res[-1],round(time.time()-t0))
    pd.DataFrame(res).to_csv('tune_mlp_val.csv',index=False)
