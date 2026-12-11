"""ml/results/*.csv → docs/RESULTS.md"""
import pandas as pd, os
R=os.path.join(os.path.dirname(__file__),'results')+'/'
ci=pd.read_csv(R+'B_final_ci.csv'); ch=pd.read_csv(R+'C_hybrid_mlp.csv'); ct=pd.read_csv(R+'C_test_table.csv')
dt=pd.read_csv(R+'D_test.csv').set_index('model').HR5; dtv=pd.read_csv(R+'D_test_view.csv').set_index('model').HR5; dv=pd.read_csv(R+'B_diversity.csv')
pb=pd.read_csv(R+'profile_blend.csv'); cs=pd.read_csv(R+'C_seed_ci.csv')
order=['Feature-MLP(메인)','LightGBM','ItemCF(ID)','Content+지역','Pop(타입)','DAE(타입)','GRU(유형 시퀀스)','GRU-순서섞음','ItemCF(ID,자기제외)','Pop구매(ID)','Pop가중(ID)','Rule','Content','GMF(유형)','ItemCF(타입)','MLP-NCF(유형)','NeuMF(유형)','BPR-MF(타입)','Pop조회(ID)','Random']
t=ci[ci.split=='test']; v=ci[ci.split=='val']
L=['# 실험 결과 요약','','재현: `ml/src` 스크립트, 원자료 `ml/results/*.csv`. 메인 모델은 수업 기법인 **Feature-MLP**, LightGBM은 수업 외 참고 모델.','',
   '## 실험 B — 시간순 평가 (테스트 06.17~22, 사용자-일 2,895)','','| 모델 | HR@5 (95% CI) | NDCG@5 | 당일 시작 쿠폰 HR | 발견 HR | 검증 HR | Top-5 장르 수 |','|---|---|---|---|---|---|---|']
for m in order:
    a=t[(t.model==m)&(t.metric=='전체')].iloc[0]; d=t[(t.model==m)&(t.metric=='발견')].iloc[0]; vv=v[(v.model==m)&(v.metric=='전체')].iloc[0]
    L.append(f"| {m} | {a.HR5:.3f} ({a.lo:.3f}~{a.hi:.3f}) | {a.NDCG5:.3f} | {a.HR5_new:.3f} | {d.HR5:.3f} | {vv.HR5:.3f} | {a.Div5:.2f} |")
L+=['','- 발견 HR: 사용자가 이미 본 쿠폰을 후보·정답에서 제외 (웹의 「최근 본 혜택」 분리 설계 기준)',
    '- Feature-MLP(메인): log 변환·alpha 1e-2·5시드 앙상블 (검증 NDCG 0.312, LightGBM 0.310). 튜닝 전 1차 MLP는 테스트 0.396',
    '- NCF(GMF·MLP·NeuMF)·BPR-MF는 유형 단위 ID 임베딩이라 같은 유형 안 쿠폰을 구분하지 못해 약함',
    '- GRU vs 순서 섞은 GRU: 전체 HR은 순서가 +1.8%p(검증 +4.0%p) 높지만 발견 HR은 순서 섞은 쪽이 높음 → 순서 효과 = 최근성(방금 본 쿠폰 구매), MLP의 hrs_last_seen이 이미 반영',
    '- 결합(순위 가중·stacking)은 단일 학습 모델 대비 개선 없음','',
    '## 실험 C — 신규 사용자 (학습 제외 1,078명, k개 행동 후 24시간 구매)','','| 모델 | k=0 | k=1 | k=3 | k=5 | k=10 |','|---|---|---|---|---|---|']
cm=ct.groupby(['model','k'])[['hit','disc_hit']].mean().unstack()
for m in ['Feature-MLP(메인)','LightGBM','DAE(타입)','Pop(타입)','Content+지역','ItemCF(ID)','Rule','BPR-MF(타입)']:
    L.append(f"| {m} | "+' | '.join(f"{cm.loc[m,('hit',k)]:.3f}"+(f" / {cm.loc[m,('disc_hit',k)]:.3f}" if k else '') for k in [0,1,3,5,10])+' |')
L+=['','HR@5 / 발견 HR. k끼리는 대상자가 달라 비교 불가.','','### 메인 MLP 안정성 (시드 세트 3개 × 5시드, 사용자 부트스트랩 95% CI)','','| k | 지표 | 평균 (95% CI) | 시드세트 0 / 1 / 2 | n |','|---|---|---|---|---|']
for _,r in cs.iterrows(): L.append(f"| {r.k} | {'HR' if r.metric=='hit' else '발견 HR'} | {r['mean']:.3f} ({r.lo:.3f}~{r.hi:.3f}) | {r.rep0:.3f} / {r.rep1:.3f} / {r.rep2:.3f} | {r.n} |")
L+=['','k≥1은 시드 세트 간 차이 ±0.03 이내로 안정. k=0의 MLP 단독은 0.40~0.48로 흔들림 → 행동 0건은 결합 방식 사용. 발견 HR은 표본이 작아 구간이 넓으므로 경향으로만 해석.','',
    '### k별 결합 (C-val로 가중치 선택 → C-test)','','| k | 가중치(MLP,유형인기,DAE,Content+지역,ItemCF) | 결합 HR | MLP 단독 HR |','|---|---|---|---|']
for _,r in ch.iterrows(): L.append(f"| {r.k} | {r.w} | {r.test_HR_blend:.3f} | {r.test_HR_mlp:.3f} |")
L+=['','## 관심 프로필 비중 α (MLP 순위 + α×콘텐츠 코사인 순위)','','| 구간 | α | HR@5 | 발견 HR | 최다 관심 장르 일치율 |','|---|---|---|---|---|']
for _,r in pb.iterrows(): L.append(f"| {r.split} | {r.alpha} | {r.HR5:.3f} | {r.disc_HR5:.3f} | {r['반응성']:.3f} |")
L+=['','기존 사용자(B)에서는 α가 손해, 신규 사용자(C)에서는 α=0.1이 발견 HR·장르 일치율을 함께 높임 → 웹(신규 사용자, 행동 ≥1건)에만 α=0.1 적용.','',
    '## Ablation (LightGBM, 테스트 HR@5 기준 %.3f)'%dt['LightGBM'],'','| 제외 | HR@5 |','|---|---|']
for k,lab in [('LGBM-지역제외','지역 feature'),('LGBM-본쿠폰제외','본 쿠폰 feature'),('LGBM-신선도제외','신선도'),('LGBM-타입제외','유형 feature')]: L.append(f'| {lab} | {dt[k]:.3f} |')
L.append(f"| 구매 이력 없이 조회만 | {dtv['LightGBM(조회만 이력)']:.3f} |")
L+=['','## 다양성 재정렬 (메인 MLP, 테스트)','','| λ | HR@5 | 발견 HR | Top-5 장르 수 |','|---|---|---|---|']
for lam in sorted(dv.lam.unique()):
    a=dv[(dv.split=='test')&(dv.lam==lam)&(dv.metric=='전체')].iloc[0]; d=dv[(dv.split=='test')&(dv.lam==lam)&(dv.metric=='발견')].iloc[0]
    L.append(f'| {lam} | {a.HR5:.3f} | {d.HR5:.3f} | {a.Div5:.2f} |')
L+=['','웹은 검증 기준 λ=0.02 사용.','','## 기타 결정','- 유형 구성: backoff 159개 ≥ 원본 190개 > 장르×가격 52개 (검증, DAE·Item-CF·MF 공통) → backoff',
    '- 인기: 구매 기반 > 가중 > 조회 기반(ID), 유형 단위 인기가 가장 우수',
    '- BPR-MF(유형): bias가 쿠폰 수 많은 유형을 선호 → 쿠폰 단위 순위에서 약함 (유형 선호 ≠ 개별 쿠폰 순위)',
    '- 실험 A(무작위 마스킹)는 시간 정보를 무시하고 B의 「기존 쿠폰」 구간이 같은 질문에 답하므로 제외']
open(os.path.join(os.path.dirname(__file__),'..','docs','RESULTS.md'),'w',encoding='utf-8').write('\n'.join(L)+'\n'); print(len(L),'lines')
