"""독립 재계산: 프로젝트 코드(core.py 등)를 import하지 않고 원본 CSV만 사용"""
import pandas as pd, numpy as np, json, sys
import os; D=os.getenv('CC_DATA','data/ponpare')+'/'
cl=pd.read_csv(D+'coupon_list_train.csv',parse_dates=['DISPFROM','DISPEND'])
det=pd.read_csv(D+'coupon_detail_train.csv',parse_dates=['I_DATE'])
vis=pd.read_csv(D+'coupon_visit_train.csv',parse_dates=['I_DATE'])
us=pd.read_csv(D+'user_list.csv')
o={}
o['users']=len(us); o['coupons']=len(cl); o['visits']=len(vis); o['purchases_detail']=len(det)
o['vis_purchase_rows']=int((vis.PURCHASE_FLG==1).sum()); o['vis_pure_views']=int((vis.PURCHASE_FLG==0).sum())
pv=vis[vis.PURCHASE_FLG==0]
o['pure_views_no_attr']=int((~pv.VIEW_COUPON_ID_hash.isin(cl.COUPON_ID_hash)).sum()); o['pure_views_no_attr_pct']=o['pure_views_no_attr']/len(pv)*100
pairs=det[['USER_ID_hash','COUPON_ID_hash']].drop_duplicates()
o['density_pct_unique_pairs']=len(pairs)/(len(us)*len(cl))*100
o['density_pct_rows']=len(det)/(len(us)*len(cl))*100
o['dup_purchase_rows']=len(det)-len(pairs)
o['sale_days_median_DISPPERIOD']=float(cl.DISPPERIOD.median())
o['sale_days_median_endfrom']=float(((cl.DISPEND-cl.DISPFROM).dt.total_seconds()/86400).median())
o['dispfrom_noon_share']=float((cl.DISPFROM.dt.hour==12).mean()); o['dispend_noon_share']=float((cl.DISPEND.dt.hour==12).mean())
o['purchase_view_ratio']=len(det)/len(pv)
o['data_range']=[str(min(vis.I_DATE.min(),det.I_DATE.min())), str(max(vis.I_DATE.max(),det.I_DATE.max()))]
# 평가 정의 재현(독립): 매일 12시 t, 후보=DISPFROM<=t<DISPEND, 정답= t~t+24h 구매 중 후보 쿠폰, 대상=정답 1개 이상 사용자
cset_all=set(cl.COUPON_ID_hash)
def evald(days):
    nud=0; nc=[]; npos=0; pairs_=0; first=0; newbuy=0; nb=0; pre_seen=0
    for d in days:
        t=pd.Timestamp(d)+pd.Timedelta(hours=12); w=t+pd.Timedelta(hours=24)
        c=cl[(cl.DISPFROM<=t)&(cl.DISPEND>t)]; cs=set(c.COUPON_ID_hash)
        f=det[(det.I_DATE>t)&(det.I_DATE<=w)&det.COUPON_ID_hash.isin(cs)]
        g=f.drop_duplicates(['USER_ID_hash','COUPON_ID_hash'])
        nud+=g.USER_ID_hash.nunique(); nc.append(len(cs)); npos+=len(g); pairs_+=g.USER_ID_hash.nunique()*len(cs)
        # 당일 신규 쿠폰(판매 시작 t-24h~t) 정답 포함 사용자-일
        newc=set(c[c.DISPFROM>t-pd.Timedelta(hours=24)].COUPON_ID_hash)
        first+=g[g.COUPON_ID_hash.isin(newc)].USER_ID_hash.nunique()
    return dict(user_days=nud,cand_mean=float(np.mean(nc)),pos_rate=npos/pairs_,user_days_with_new_answer=first)
o['val']=evald(pd.date_range('2012-06-10','2012-06-16'))
o['test']=evald(pd.date_range('2012-06-17','2012-06-22'))
# 테스트 구간 구매 쿠폰 중: (a) 테스트 시작 이후 판매 시작 비율, (b) 테스트 시작 전 어떤 이벤트(조회·구매)도 없던 비율
T0=pd.Timestamp('2012-06-17 12:00'); T1=pd.Timestamp('2012-06-23 12:00'); V0=pd.Timestamp('2012-06-10 12:00')
def newstats(lo,hi):
    p=det[(det.I_DATE>=lo)&(det.I_DATE<hi)].merge(cl[['COUPON_ID_hash','DISPFROM']],on='COUPON_ID_hash',how='left')
    seen_before=set(vis[vis.I_DATE<lo].VIEW_COUPON_ID_hash)|set(det[det.I_DATE<lo].COUPON_ID_hash)
    return dict(n=len(p),started_after=float((p.DISPFROM>=lo).mean()),no_event_before=float((~p.COUPON_ID_hash.isin(seen_before)).mean()),
                first_day_purchase=float(((p.I_DATE-p.DISPFROM)<pd.Timedelta(hours=24)).mean()))
o['test_buy_new']=newstats(T0,T1); o['val_buy_new']=newstats(V0,T0)
# 사용자당 평가 기간 행동 중앙값(테스트)
e=pd.concat([pv[['USER_ID_hash','I_DATE']],det[['USER_ID_hash','I_DATE']]]); e=e[(e.I_DATE>=T0)&(e.I_DATE<T1)]
o['test_actions_per_user_median']=float(e.groupby('USER_ID_hash').size().median())
# 테스트 장르 구성
gs=det[(det.I_DATE>=T0)&(det.I_DATE<T1)].merge(cl[['COUPON_ID_hash','GENRE_NAME']],on='COUPON_ID_hash').GENRE_NAME.value_counts(normalize=True)
o['test_genre_top']=gs.head(4).round(4).to_dict()
# 랜덤 기대 HR@5 ≈ 1 - C(n-k,5)/C(n,5) 근사: 평균 후보, 사용자-일당 평균 정답 수
print(json.dumps(o,ensure_ascii=False,indent=1,default=str))
