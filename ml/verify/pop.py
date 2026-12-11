import pandas as pd, numpy as np
import os; D=os.getenv('CC_DATA','data/ponpare')+'/'
cl=pd.read_csv(D+'coupon_list_train.csv',parse_dates=['DISPFROM','DISPEND'])
det=pd.read_csv(D+'coupon_detail_train.csv',parse_dates=['I_DATE'])
vis=pd.read_csv(D+'coupon_visit_train.csv',parse_dates=['I_DATE'])
pv=vis[vis.PURCHASE_FLG==0]
hits=[];nd=[]
for d in pd.date_range('2012-06-17','2012-06-22'):
    t=pd.Timestamp(d)+pd.Timedelta(hours=12); w=t+pd.Timedelta(hours=24)
    c=cl[(cl.DISPFROM<=t)&(cl.DISPEND>t)].COUPON_ID_hash.values
    pc=det[det.I_DATE<t].COUPON_ID_hash.value_counts().reindex(c).fillna(0).values
    vc=pv[pv.I_DATE<t].VIEW_COUPON_ID_hash.value_counts().reindex(c).fillna(0).values
    s=pc+1e-6*np.log1p(pc+0.1*vc)
    top=set(c[np.argsort(-s,kind='stable')[:5]])
    f=det[(det.I_DATE>t)&(det.I_DATE<=w)&det.COUPON_ID_hash.isin(set(c))].drop_duplicates(['USER_ID_hash','COUPON_ID_hash'])
    for u,g in f.groupby('USER_ID_hash'):
        P=set(g.COUPON_ID_hash); hits.append(len(P&top)>0)
        k=min(len(P),5)
print('Pop구매(ID) 독립 HR@5', np.mean(hits), len(hits))
