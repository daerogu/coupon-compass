import pandas as pd
import os; D=os.getenv('CC_DATA','data/ponpare')+'/'
cl=pd.read_csv(D+'coupon_list_train.csv',parse_dates=['DISPFROM'])
det=pd.read_csv(D+'coupon_detail_train.csv',parse_dates=['I_DATE']).merge(cl[['COUPON_ID_hash','DISPFROM']],on='COUPON_ID_hash')
fd=(det.I_DATE-det.DISPFROM)<pd.Timedelta(hours=24)
print('all',fd.mean(),'n',len(det))
for lo,hi in [('2012-05-13 12:00','2012-06-10 12:00'),('2011-07-01','2012-06-10 12:00')]:
    m=(det.I_DATE>=lo)&(det.I_DATE<hi); print(lo,fd[m].mean())
