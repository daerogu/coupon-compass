import pandas as pd, numpy as np
GENRE_KO={'宅配':'택배·배송','グルメ':'음식','ホテル・旅館':'숙박','ヘアサロン':'헤어','リラクゼーション':'릴렉세이션','その他のクーポン':'기타','エステ':'에스테','レッスン':'레슨','レジャー':'레저','ネイル・アイ':'네일·아이','ギフトカード':'기프트카드','健康・医療':'건강·의료','ビューティー':'뷰티'}
RATE_BINS=[-1,50,60,70,100]; RATE_LAB=['R≤50','R51-60','R61-70','R71+']
def fit_types(cl, det, cutoff, min_n=30):
    """학습기간(cutoff 이전 판매 시작 쿠폰·구매)만으로 가격 경계와 backoff 타입 결정"""
    tr=cl[cl.DISPFROM<cutoff]
    edges=np.quantile(tr.DISCOUNT_PRICE,[.25,.5,.75])
    def base(c):
        c=c.copy()
        c['G']=c.GENRE_NAME.map(GENRE_KO)
        c['PB']=np.searchsorted(edges,c.DISCOUNT_PRICE,side='right')+1
        c['PB']='P'+c.PB.astype(str)
        c['RB']=pd.cut(c.PRICE_RATE,RATE_BINS,labels=RATE_LAB).astype(str)
        c['T3']=c.G+'|'+c.PB+'|'+c.RB; c['T2']=c.G+'|'+c.PB
        return c
    trb=base(tr); p=det[det.I_DATE<cutoff].merge(trb[['COUPON_ID_hash','T3','T2']],on='COUPON_ID_hash')
    n3=p.T3.value_counts(); n2=p.T2.value_counts()
    def assign(c):
        c=base(c)
        c['TYPE']=np.where(c.T3.map(n3).fillna(0)>=min_n,c.T3,np.where(c.T2.map(n2).fillna(0)>=min_n,c.T2,c.G))
        return c.drop(columns=['T3','T2'])
    return assign, edges
