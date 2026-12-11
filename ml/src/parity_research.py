"""웹 엔진(apps/api/scorer.py)의 feature가 연구 코드 features()와 같은지 검사 (행동만 있는 세션)"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','apps','api'))
import types as _t
from tune_mlp import *
from scorer import Engine
T_STAR=pd.Timestamp('2012-06-18 12:00'); TS=np.datetime64(T_STAR)
E_=Engine(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','apps','api','model_web.json'))
ty,_a=make_types(T_STAR); R=_t.SimpleNamespace(tcfg={'backoff':{'tinv':ty['backoff'][0],'nt':ty['backoff'][1]}},exclude=None)
cands=np.where((DISPFROM<=TS)&(DISPEND>TS))[0]
hash2ci={CL.COUPON_ID_hash[c]:c for c in cands}; cat=E_.M['catalog']
u=int(np.where(pd.isna(USER_PREF))[0][0])
rng=np.random.default_rng(1); worst=0
for trial in range(5):
    k=rng.integers(1,8); pick=rng.choice(len(cat),k); hrs=rng.uniform(0.05,30,k); tp=rng.choice(['view','simulated_purchase'],k,p=[.8,.2])
    ev=[{'event_type':t,'coupon_id':cat[i]['id'],'hours_ago':float(h)} for i,h,t in zip(pick,hrs,tp)]
    Xw,_,_=E_.features(None,ev)
    H=pd.DataFrame({'u':u,'ci':[hash2ci[cat[i]['hash']] for i in pick],'t':[TS-np.timedelta64(int(h*3600e9),'ns') for h in hrs],
                    'p':[1 if t!='view' else 0 for t in tp]}); H['w']=np.where(H.p==1,W_P,W_V); H['ul']=0
    ctx=Ctx(TS,[u],H,cands); Xr=features(ctx,R,np.array([u]))[0]
    cols=[i for i,f in enumerate(FEAT_NAMES) if f not in ('age','female')]
    d=np.abs(Xw[:,cols]-Xr[:,cols]).max(0); worst=max(worst,d.max())
    bad=[(FEAT_NAMES[cols[j]],round(float(d[j]),6)) for j in range(len(cols)) if d[j]>1e-4]
    print('trial',trial,'events',k,'max diff',round(float(d.max()),8),bad)
print('WORST',worst)
