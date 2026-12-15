/* 연구 인사이트: 수치는 data/results.js(공통 결과 관리 스크립트 출력)에서만 읽는다. */
(function(){
  var R=window.CC_RESULTS, I=R.insights, $=function(s){return document.querySelector(s);};
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];});}
  function pc(x){return x==null||isNaN(x)?'-':(+x).toFixed(3);}           /* 모델 지표: 소수 3자리 */
  function pr(x,d){return x==null||isNaN(x)?'-':(x*100).toFixed(d==null?1:d)+'%';}  /* 데이터 비율·Coverage: % */
  function pp(x){return x==null||isNaN(x)?'-':(x>0?'+':'')+(+x).toFixed(3);}
  function B(s,m){return R.bench.filter(function(b){return b.split===s&&b.model===m;})[0];}
  function seg(sg,g,m){return I.segments.filter(function(x){return x.split==='test'&&x.segment===sg&&x.group===g&&x.model===m;})[0];}
  function pair(s,m,met){return I.paired.filter(function(x){return x.split===s&&x.other===m&&x.metric===met;})[0];}
  function clu(s,m,met){return I.cluster.filter(function(x){return x.split===s&&x.other===m&&x.metric===met;})[0];}
  function na(s,m){return I.new_answer.filter(function(x){return x.split===s&&x.model===m;})[0];}
  function bars(rows,mainKey){var mx=Math.max.apply(null,rows.map(function(r){return r.v;}))||1;
    return '<div class="hbar">'+rows.map(function(r){return '<div class="r'+(r.k===mainKey?' main':'')+'"><span>'+esc(r.k)+(r.sub?'<br><span class="ci">'+esc(r.sub)+'</span>':'')+'</span><span class="t"><i style="width:'+Math.max(1,Math.round(100*r.v/mx))+'%"></i></span><span class="v">'+(r.txt||pc(r.v))+'</span></div>';}).join('')+'</div>';}
  var mlp=B('test','Feature-MLP(메인)'), D=R.data, te=R.split.filter(function(s){return /테스트/.test(s.split);})[0];

  /* 신뢰도 띠: 대응 부트스트랩 */
  var pv=pair('val','LightGBM','HR5'), pt=pair('test','LightGBM','HR5'), pc1=pair('test','ItemCF(ID)','HR5'), pn=pair('test','NeuMF(유형)','HR5');
  var LAB=R.lab, OX=function(m){return LAB.outlier.filter(function(x){return x.model===m;})[0];}, oxd=OX('MLP−LightGBM 차이(제외 후)');
  var cards=[];
  /* 01 희소성 */
  var nn=seg('정답 쿠폰','정답에 당일 신규 쿠폰 포함','ItemCF(ID)'), no=seg('정답 쿠폰','정답이 기존 쿠폰만','ItemCF(ID)'), mn=seg('정답 쿠폰','정답에 당일 신규 쿠폰 포함','Feature-MLP(메인)'), mo=seg('정답 쿠폰','정답이 기존 쿠폰만','Feature-MLP(메인)');
  cards.push({t:'구매 기록이 이렇게 드물 줄은 몰랐다',lead:'사용자와 쿠폰을 짝지은 칸 가운데 실제로 산 칸은 '+D.density_pct+'%뿐이고, 쿠폰은 보통 '+D.sale_period_median_days+'일이면 내려갑니다.',
    s:[['발견','추천 수업에서 배운 NCF가 단순한 인기 추천보다도 낮게 나왔습니다. NeuMF '+pc(B('test','NeuMF(유형)').HR5)+', BPR '+pc(B('test','BPR-MF(유형)').HR5)+', 유형 인기 '+pc(B('test','Pop(유형)').HR5)+'. 쿠폰을 159개 유형으로 묶어서 학습시켰는데도 그랬습니다.'],
       ['원인','이유는 두 갈래였습니다. Item-CF는 쿠폰끼리 함께 팔린 기록으로 추천하는데, 테스트 기간 구매 기록의 '+pr(te.new_coupon_buy_ratio,0)+'가 그 기간에 막 판매를 시작한 쿠폰이라 기댈 기록이 없었습니다. 유형으로 묶은 NCF·BPR은 새 쿠폰도 다룰 수는 있지만, 같은 유형 안에서 오늘 팔릴 쿠폰을 가려내지 못했습니다.'],
       ['실험','정답에 새 쿠폰이 섞인 날과 그렇지 않은 날을 나눠 같은 모델을 다시 채점했고, 새 쿠폰 자체를 맞혔는지도 따로 셌습니다.'],
       ['결과','Item-CF는 '+pc(no.HR5)+'에서 '+pc(nn.HR5)+'로 크게 떨어졌는데, MLP는 오히려 '+pc(mo.HR5)+'에서 '+pc(mn.HR5)+'로 올랐습니다. 새 쿠폰 자체를 맞힌 비율도 MLP '+pc(na('test','Feature-MLP(메인)').HR5_new_answer)+', Item-CF '+pc(na('test','ItemCF(ID)').HR5_new_answer)+'였습니다. 비슷한 사람이 산 쿠폰을 추천하는 User-CF도 새 쿠폰은 '+pc((R.bench.filter(function(b){return b.split==='test'&&b.model==='UserCF(ID)';})[0]||{}).HR5_new)+'밖에 못 맞혔습니다. 더 복잡한 NCF나 GRU가 이기지 못한 걸 보면, 이 데이터에서는 복잡한 모델 구조보다 쿠폰 속성·상황 정보를 넣어 주는 게 더 중요했습니다.'],
       ['서비스 반영','그래서 쿠폰을 ID 대신 가격·할인율·지역·올라온 지 얼마나 됐는지로 설명하는 Feature-MLP를 메인으로 골랐습니다.']],
    viz:'<h3>정답 쿠폰 종류별 테스트 HR@5</h3>'+bars([
      {k:'Feature-MLP · 신규 포함',v:mn.HR5},{k:'Feature-MLP · 기존만',v:mo.HR5},{k:'Item-CF · 신규 포함',v:nn.HR5},{k:'Item-CF · 기존만',v:no.HR5},
      {k:'유형 인기 · 신규 포함',v:seg('정답 쿠폰','정답에 당일 신규 쿠폰 포함','Pop(유형)').HR5},{k:'NeuMF · 신규 포함',v:seg('정답 쿠폰','정답에 당일 신규 쿠폰 포함','NeuMF(유형)').HR5}],'Feature-MLP · 신규 포함')+
      '<p class="lbl-note">막대는 그날 정답 중 하나라도 맞혔는지(HR@5)입니다. 「신규 포함」은 정답에 그날 처음 올라온 쿠폰이 있는 날('+nn.n+'건), 「기존만」은 그렇지 않은 날('+no.n+'건)입니다. 새 쿠폰 자체를 맞힌 비율은 위 결과에 적었습니다.</p>'});
  /* 02 미관측 */
  cards.push({t:'안 샀다고 싫은 건 아니다',lead:'구매도 조회도 「좋아요」라고 말한 게 아니라 행동으로 남은 흔적일 뿐입니다.',
    s:[['발견','NCF·BPR은 쿠폰을 유형 단위로 묶어 학습합니다. 여기서 음성 표본(안 산 것으로 보고 학습에 쓰는 예시)을 무작위로 뽑았더니 23.4%가 그 사람이 실제로 산 유형이었습니다. 정답을 오답이라고 가르치고 있었던 셈입니다.'],
       ['원인','안 산 쿠폰은 싫어서가 아니라 못 봤거나 그날은 필요 없었던 것일 수 있습니다. 게다가 이 데이터에는 무엇을 보여 줬는지(노출) 기록이 없어서, 못 본 것과 보고도 안 산 것을 나눌 방법이 없습니다.'],
       ['실험','구매와 겹친 음성 표본만 다시 뽑고, 끝내 못 뽑은 건 학습에서 뺐습니다. 평가는 샘플링 없이 그날 팔던 쿠폰 전부를 놓고 순위를 매겼습니다.'],
       ['결과','v4 이후 BPR의 테스트 HR이 '+pc(R.v3v4.filter(function(x){return x.model==='BPR-MF(유형)'&&x.metric==='전체';})[0].HR5_v3)+'에서 '+pc(B('test','BPR-MF(유형)').HR5)+'로 올랐습니다. 다른 수정도 같이 들어가서 이것만의 효과라고 하진 않습니다. 솔직히 말하면, 안 산 쿠폰을 「싫음」으로 단정하진 않지만 다음 날 구매를 맞히려고 일부를 오답으로 쓰는 건 여전합니다. 하나 더 있습니다. 과거 구매에는 당시 Ponpare가 무엇을 보여 줬는지가 섞여 있어서, 이 평가는 예전에 노출되지 않던 쿠폰을 보여 주는 탐색에 불리합니다. 탐색의 진짜 가치는 온라인에서만 잴 수 있습니다.'],
       ['서비스 반영','그래서 웹은 무엇을 몇 번째에 보여 줬는지와 무엇을 눌렀는지를 같은 추천 ID로 묶어 기록하게 만들었습니다(이번 배포에서는 가상 사용자 시뮬레이션만 적재). 「못 봐서 안 누른 것」과 「보고도 안 누른 것」을 나누려는 준비입니다. 탐색 칸에서 각 쿠폰이 뽑힐 확률도 함께 남겨, 탐색 칸 방식을 바꿨다면 어땠을지 로그만으로 추정(역확률 가중)하거나 A/B로 비교할 수 있게 해 뒀습니다.']],
    viz:'<h3>반응을 어떻게 읽었나</h3><table class="tag-tbl"><thead><tr><th>신호</th><th>뜻</th><th>쓰는 곳</th></tr></thead><tbody>'+
      '<tr><td>구매</td><td>강한 관심(행동)</td><td>MLP 정답, 이력 가중치 1.0</td></tr><tr><td>조회</td><td>약한 관심(행동)</td><td>입력 피처, 가중치 0.2</td></tr>'+
      '<tr><td>판매 중인데 안 삼</td><td>모름</td><td>구매와 겹치지 않게 1:10으로 뽑아 음성 표본으로 씀</td></tr><tr><td>보여 줬는데 안 누름(웹)</td><td>잘 모름</td><td>노출 기록으로 분모 확보</td></tr>'+
      '<tr><td>설문 답</td><td>직접 말한 선호</td><td>첫 추천, 리포트 비교</td></tr></tbody></table>'});
  /* 03 상황 정보 */
  var A=function(v,s){return R.ablation.filter(function(a){return a.variant.indexOf(v)>=0&&a.split===s&&a.metric==='전체';})[0].dHR5;};
  cards.push({t:'나이·성별보다 「지금, 여기」가 중요했다',lead:'어디서 쓸 수 있는지, 방금 봤는지, 오늘 올라왔는지가 훨씬 많은 걸 설명했습니다.',
    s:[['발견','같은 MLP라도 어떤 피처를 넣느냐에 따라 성능이 크게 달라졌습니다.'],
       ['원인','쿠폰은 동네에서 쓰는 상품이고 금방 사라집니다. 「지금 여기서 쓸 수 있는 새 쿠폰인가」가 구매를 가르는 이유입니다.'],
       ['실험','관련 피처를 몇 개씩 묶은 「피처 그룹」(지역·최근성·신선도·유형·인구통계)을 하나씩 빼고 다시 학습해서 검증 성능을 비교했습니다.'],
       ['결과','지역을 빼면 '+pp(A('지역','val'))+', 최근성 '+pp(A('최근성','val'))+', 신선도 '+pp(A('신선도','val'))+', 셋을 한꺼번에 빼면 '+pp(A('context 전체','val'))+' 떨어졌습니다. 나이·성별은 빼도 '+pp(A('인구통계','val'))+'에 그쳤습니다. 하나씩 뺀 효과를 더한 것보다 한꺼번에 뺐을 때 더 많이 떨어지는데, 그룹끼리 서로 빈자리를 메워 줬을 가능성이 있습니다. 「최근성」 그룹에는 그 쿠폰을 몇 번 봤는지도 들어 있어서 순수한 시간 효과만은 아닙니다.'],
       ['서비스 반영','그래서 설문에 이용 지역을 넣었고, 이미 본 혜택은 따로 모아 보여 주되 「본 지 얼마나 됐는지」는 계속 모델에 넣습니다.']],
    viz:'<h3>피처 그룹을 뺐을 때 검증 HR@5 변화</h3>'+bars(R.ablation.filter(function(a){return a.split==='val'&&a.metric==='전체'&&a.variant!=='Full MLP';}).map(function(a){return {k:a.variant.replace('MLP − ',''),v:Math.abs(a.dHR5),txt:pp(a.dHR5)};}),'')});
  /* 04 신규 사용자 */
  var c2=R.coldC2.filter(function(c){return c.model==='Feature-MLP(메인)';}), c2p=R.coldC2.filter(function(c){return c.model==='Pop(유형)';});
  var lm=seg('이력량','이력 적음(하위 1/3)','Feature-MLP(메인)'), lp=seg('이력량','이력 적음(하위 1/3)','Pop(유형)'), ln=seg('이력량','이력 적음(하위 1/3)','NeuMF(유형)'), hn=seg('이력량','이력 많음(상위 1/3)','NeuMF(유형)');
  cards.push({t:'처음 온 사람도 몇 번 눌러 보면 달라진다',lead:'처음 온 사람과 오래 쓴 사람에게 같은 방식이 맞지는 않았습니다.',
    s:[['발견','기록이 없는 사람에게는 MLP만 쓰는 것보다 인기·유형 정보를 섞는 편이 나았고(행동 0건인 신규 사용자 '+R.blend[0].n+'명, HR@5 '+pc(R.blend[0].HR_mlp)+' → '+pc(R.blend[0].HR_blend)+'), 행동이 쌓이자 MLP 혼자서도 금방 따라잡았습니다.'],
       ['원인','행동이 0건이면 개인의 행동 이력이 없어서 모델이 기댈 건 인기와 쿠폰 속성뿐입니다.'],
       ['실험','학습에서 뺀 신규 사용자 가운데 행동이 10건 이상인 89명을 골랐습니다. 10번째 행동 직후로 시점·후보·정답을 고정해 두고, 모델에 보여 주는 행동만 0·1·3·5·10건으로 늘려 봤습니다.'],
       ['결과','MLP는 '+c2.map(function(c){return pc(c.HR5);}).join(' → ')+'로 올랐고(+'+(R.C2_boot.HR_gain_k0_to_k10_pp/100).toFixed(3)+', 95% CI '+R.C2_boot.ci.map(function(v){return (v/100).toFixed(3);}).join('~')+'), 유형 인기는 '+pc(c2p[0].HR5)+'에서 움직이지 않았습니다. 기존 사용자 중 기록이 적은 1/3에서도 MLP '+pc(lm.HR5)+', 유형 인기 '+pc(lp.HR5)+'였습니다.'],
       ['서비스 반영','그래서 행동이 0건일 때는 MLP·유형 인기·DAE를 섞어 보여 주고, 한 번이라도 누르면 MLP 중심으로 바꿉니다.']],
    viz:'<h3>같은 89명, 보여 준 행동 수별 HR@5</h3>'+bars(c2.map(function(c){return {k:'MLP · 행동 '+c.k+'건',v:c.HR5};}).concat([{k:'유형 인기 · 몇 건이든',v:c2p[0].HR5}]),'MLP · 행동 10건')+
      '<p class="lbl-note">행동이 10건 이상인 89명만 본 결과라 신규 사용자 전체를 대표하진 않습니다. 한 사람에게 주는 정보량만 바꾼 실험이라 학습 데이터 전체가 희소할 때의 효과나 설문의 효과를 잰 것도 아닙니다. 새 혜택을 맞히는 비율도 +'+(R.C2_boot.disc_gain_pp/100).toFixed(3)+' 올랐지만 31명뿐이라 우연일 수 있습니다. 덧붙이면 NeuMF는 기록이 많은 사람에게서 오히려 '+pc(hn.HR5)+'로 낮았습니다(기록 적은 사람 '+pc(ln.HR5)+'). 인기 유형 쪽으로 쏠린 것으로 봅니다.</p>'});
  /* 05 정확도 vs 다양성 */
  var tdv=I.tradeoff.filter(function(x){return x.family==='다양성 재정렬 λ'&&x.split==='test'&&x.metric==='전체';});
  var pol=I.tradeoff.filter(function(x){return x.family==='오프라인 추천 방식'&&x.metric==='전체';});
  var W=function(set,p){return R.web_test.filter(function(w){return w.set===set&&w.policy===p;})[0];};
  cards.push({t:'제일 정확한 추천이 제일 좋은 추천은 아니다',lead:'다섯 장이 다 음식점이면, 맞혀도 새 혜택을 만날 기회가 없습니다.',
    s:[['발견','같은 장르가 몰리지 않게 순서를 조정하면 Top-5의 장르 수는 늘지만 HR은 조금씩 줄었습니다.'],
       ['원인','음식·택배처럼 많이 팔리는 장르가 점수 상위를 차지하기 때문입니다.'],
       ['실험','재정렬 강도 λd와 확률 추천 방식(P1~P4, 웹 「고정 Top-5」·「추천 4개+탐색 1개」)을 같은 조건에서 비교했고, 웹 방식은 검증에서 「고정 Top-5보다 HR@5를 0.02 넘게 잃지 않는 것 가운데 노출 범위(Coverage)가 가장 넓은 것」을 골랐습니다.'],
       ['결과','재정렬만 했을 때 λd를 0에서 0.02로 올리면 HR은 '+pc(tdv[0].HR5)+'에서 '+pc(tdv[1].HR5)+', 장르 수는 '+tdv[0].Div5.toFixed(2)+'개에서 '+tdv[1].Div5.toFixed(2)+'개가 됩니다. 반면 탐색 칸(「추천 4개+탐색 1개」)이 넓힌 건 여러 사람에게 노출되는 쿠폰 범위였고(행동 1건 이상 '+pc(W('test-mode1','W1').Coverage)+' → '+pc(W('test-mode1','W4').Coverage)+'), 한 사람이 받는 5개 안의 장르 수는 오히려 조금 줄었습니다('+W('test-mode1','W1').Div5.toFixed(2)+' → '+W('test-mode1','W4').Div5.toFixed(2)+'). 목록 안을 섞는 건 재정렬, 노출 범위를 넓히는 건 탐색 칸의 몫이었습니다. 대가도 있었습니다. 테스트에서 행동 1건 이상일 때 HR@5가 '+pc(W('test-mode1','W1').HR5)+'에서 '+pc(W('test-mode1','W4').HR5)+'로 '+pc(W('test-mode1','W1').HR5-W('test-mode1','W4').HR5)+' 내려가, 검증에서 정한 허용 폭(0.02)보다 조금 더 떨어졌습니다.'],
       ['서비스 반영','웹은 λd=0.02로 순서를 조정하고, 상위 4개는 그대로 두고 남은 한 칸만 확률로 뽑습니다(「추천 4개+탐색 1개」, T=0.1). 카드에는 추천 비중과 「탐색 추천」 표시를 붙였습니다.']],
    viz:'<h3>정확도(HR@5)와 다양성(Top-5 장르 수) · 테스트</h3><div class="sc" id="sc"></div><p class="lbl-note">회색 점은 탐색 칸 없이 순서만 조정한 결과(λd 0~1), 골드는 웹이 쓰는 λd=0.02, 네이비는 확률 탐색 칸까지 넣은 오프라인 추천 방식 P1·P2·P4입니다. 조건이 달라 같은 선 위에서 비교하진 않습니다. <a href="lab.html#policy">실험실에서 직접 움직여 보기 →</a></p>'});
  /* 06 실패 */
  var F=R.case_failure, G=I.genre.filter(function(g){return g.genre==='레저';})[0], H=I.genre.filter(function(g){return g.genre==='음식';})[0], cnt=I.cases.counts, nCase=I.cases.n;
  cards.push({t:'실패한 추천에서 더 많이 배웠다',lead:'MLP·LightGBM·Item-CF·유형 인기가 모두 놓친 날이 '+pr(cnt['네 모델 모두 실패']/nCase,0)+'였습니다.',
    s:[['발견','이상한 결과가 세 가지 있었습니다. 테스트에서만 유형 피처를 빼면 HR이 '+pp(R.ablation.filter(function(a){return a.variant.indexOf('유형')>=0&&a.split==='test'&&a.metric==='전체';})[0].dHR5)+' 올랐고, LightGBM이 테스트에서 MLP를 '+pp(-pair('test','LightGBM','HR5').diff)+' 앞섰고, 서비스 시뮬레이션에서는 레저 쿠폰이 Top-5에 거의 나오지 않았습니다.'],
       ['원인','앞의 둘은 같은 원인으로 보입니다. 날짜별로 쪼개 보니 90% 할인 쿠폰 하나가 MLP를 흔들었습니다. 이 쿠폰의 유형 인기도는 약 '+Math.round(F.coupon_type_pop_by_day['2012-06-19'])+'로 다른 후보(중앙값 '+F.candidate_type_pop_median+')와 차원이 달랐고, MLP가 이런 극단값을 잘 다루지 못한 것으로 보입니다. 레저는 설문 없이 레저 쿠폰 2개를 본 상황을 엔진으로 재현해 봤는데, 공급 자체가 '+G.supply+'개('+pr(G.supply_share)+')뿐이었습니다.'],
       ['실험','그 쿠폰이 정답에 든 '+(OX('LightGBM').n_all-OX('LightGBM').n_excl)+'개 사용자·날짜 단위를 빼고 다시 비교했습니다. 레저는 공급 → 모델 점수 → 순서 조정 → 탐색 칸 순으로 어디서 막히는지 단계별로 확인했습니다.'],
       ['결과','그 쿠폰 하나를 빼자 MLP '+pc(OX('Feature-MLP(메인)').HR5_excl)+', LightGBM '+pc(OX('LightGBM').HR5_excl)+'로 검증 때처럼 비슷해졌습니다(차이 '+pp(oxd.HR5_excl)+', 95% CI '+pp(oxd.lo)+'~'+pp(oxd.hi)+'). 표본을 2,000번 다시 뽑아 봐도 Item-CF·NeuMF와의 순서는 한 번도 뒤집히지 않았고, LightGBM과는 검증에서 비슷했고(MLP가 앞선 비율 '+pr(pair('val','LightGBM','HR5').mlp_ahead_share,0)+') 테스트에서는 졌습니다('+pr(pair('test','LightGBM','HR5').mlp_ahead_share,0)+'). 다만 결과를 본 뒤 한 분석이라 모델을 바꾸는 데는 쓰지 않았고, 처음 정한 기준대로 MLP를 유지했습니다. 레저는 레저 2개를 본 뒤에도 남은 레저의 최고 순위가 '+G.best_score_rank+'위였고 탐색 칸에 뽑힐 확률은 '+pr(G.explore_slot_prob)+'(음식 '+pr(H.explore_slot_prob)+')였습니다. 막힌 곳은 추천 방식이 아니라 공급과 점수였고, 레저를 좋아하는 모든 사람에게 같다고 보진 않습니다.'],
       ['서비스 반영','Top-5와 검증한 추천 방식은 그대로 두고, 같은 장르를 두 개 이상 보면 「○○ 혜택 더 보기」 줄을 따로 띄웁니다. 실제로 운영한다면 이런 극단값은 피처 분포 경보로 잡을 생각입니다.']],
    viz:'<h3>레저 추천이 막히는 단계</h3><table class="tag-tbl"><thead><tr><th>단계</th><th>레저</th><th>음식</th></tr></thead><tbody>'+
      '<tr><td>공급(225개 중)</td><td>'+G.supply+'개</td><td>'+H.supply+'개</td></tr><tr><td>2개 본 뒤 남은 쿠폰 최고 점수 순위</td><td>'+G.best_score_rank+'위</td><td>'+H.best_score_rank+'위</td></tr>'+
      '<tr><td>순서 조정 후 상위 4개 안</td><td>'+G.in_diversified_top4+'개</td><td>'+H.in_diversified_top4+'개</td></tr><tr><td>탐색 칸에 뽑힐 확률</td><td>'+pr(G.explore_slot_prob)+'</td><td>'+pr(H.explore_slot_prob)+'</td></tr></tbody></table>'+
      '<p class="lbl-note">메인 모델 검증(다시 뽑기 비교) 전체는 <a href="lab.html#stat">실험실 「메인 모델 검증」</a>에 있습니다.</p><h3 style="margin-top:8px">같은 사용자·날짜 단위에서 누가 맞혔나 (테스트 '+nCase+'건)</h3>'+bars([{k:'MLP·LightGBM 둘 다 적중',v:cnt['MLP·LightGBM 모두 적중']/nCase},{k:'MLP만 적중',v:cnt['MLP만 적중']/nCase},{k:'LightGBM만 적중',v:cnt['LightGBM만 적중']/nCase},{k:'넷 다 놓침',v:cnt['네 모델 모두 실패']/nCase}].map(function(r){r.txt=pr(r.v,0);return r;}),'')});
  /* 07 말한 취향 vs 고른 혜택 */
  cards.push({t:'내가 말한 취향과 실제로 고른 혜택은 다를 수 있다',lead:'할인율이 크다고 나에게 좋은 소비라는 보장은 없습니다. 리포트는 그 차이를 보여 주려고 만들었습니다.',
    s:[['발견','설문과 다른 분야를 둘러보는 가상 사용자로 돌려 보니(기능 확인용), 행동이 쌓일수록 추천이 설문 쪽에서 행동 쪽으로 옮겨 갔습니다.'],
       ['원인','설문은 「생각하는 나」, 조회와 모의구매는 「실제로 움직인 나」입니다. 둘이 다른 건 이상한 일이 아닙니다.'],
       ['설계','설문은 첫 추천의 출발점이고, 이후에는 행동과 함께 추천에 반영돼 행동이 쌓일수록 행동의 비중이 커집니다. 리포트는 설문, AI가 보여 준 것, 실제로 고른 것을 나란히 놓고, 많이 보여 줘서 많이 고른 경우에는 취향이라고 단정하지 말라고 알려 줍니다. 금액도 「아낀 돈」이 아니라 「정가 대비 할인 혜택」으로만 씁니다.'],
       ['한계','배포 후 실사용자 20세션(설문 응답 14·건너뛰기 6)이 리포트까지 마쳤고, 가상 사용자 200명과 비교해 보니 사람은 상세 화면을 덜 보고 추천 피드에서 바로 고르는 경향이 있었습니다. 다만 세션 수가 적고 추천 노출이 선택에 영향을 줬을 수 있어, 「말한 취향과 고른 혜택의 차이」가 실제 성향 차이인지는 아직 단정하지 않습니다(실험실 「사용자 테스트」 참고).'],
       ['서비스 반영','네 가지 축(할인율·가격대·설문 밖 선택·예산 사용)으로 8가지 유형 중 하나를 대표 유형으로 보여 주고, 「말한 기준 vs 실제 선택」 문장과 다른 예산·설문으로 다시 해 보기를 붙였습니다.']],
    viz:'<h3>리포트가 나란히 놓는 세 가지</h3><table class="tag-tbl"><tbody><tr><td>설문</td><td>내가 고른 관심 분야·가격·할인율·가장 중요한 기준</td></tr><tr><td>AI가 보여 준 것</td><td>나에게 보여 준 Top-5의 분야 분포</td></tr><tr><td>실제로 고른 것</td><td>확정한 모의구매(없으면 조회)의 분야·가격·할인율</td></tr></tbody></table><p class="lbl-note"><a href="experience.html">서비스 체험</a>에서 직접 리포트를 받아 볼 수 있습니다.</p>'});

  var SHORT=['희소한 구매','안 산 것 = 싫은 것?','지금, 여기','처음 온 사람','정확도 vs 다양성','실패에서 배움','생각 vs 선택'];
  $('#itoc').innerHTML=cards.map(function(c,i){return '<a href="#i'+(i+1)+'"><span>0'+(i+1)+'</span>'+esc(SHORT[i])+'</a>';}).join('');
  $('#cards').innerHTML=cards.map(function(c,i){return '<article class="icard" id="i'+(i+1)+'"><div class="ih"><span class="no">INSIGHT 0'+(i+1)+'</span><h2>'+esc(c.t)+'</h2><p>'+esc(c.lead)+'</p></div><div class="ib"><div class="steps">'+
    c.s.map(function(x){return '<div class="step'+(x[0]==='서비스 반영'?' act':'')+'"><b>'+esc(x[0])+'</b><p>'+esc(x[1])+'</p></div>';}).join('')+'</div><div class="viz">'+c.viz+'</div></div></article>';}).join('');

  /* v5.1 목차: 스크롤해도 위에 붙어 있고, 지금 읽는 카드를 강조 */
  var tb=document.querySelector('.topbar'); function setTb(){if(tb)document.documentElement.style.setProperty('--tb',tb.offsetHeight+'px');} setTb(); window.addEventListener('resize',setTb);
  if(window.IntersectionObserver){var links=[].slice.call(document.querySelectorAll('#itoc a'));
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){links.forEach(function(a){a.classList.toggle('on',a.getAttribute('href')==='#'+e.target.id);});
      var on=document.querySelector('#itoc a.on'); if(on&&on.scrollIntoView&&window.matchMedia('(max-width:760px)').matches){var t=$('#itoc');t.scrollLeft=on.offsetLeft-12;}}});},{rootMargin:'-45% 0px -50% 0px'});
    document.querySelectorAll('.icard').forEach(function(c){io.observe(c);});}

  /* 정확도-다양성 산점도 */
  var box=$('#sc');
  function draw(){
    var W=box.clientWidth,Hh=box.clientHeight,ml=46,mb=34,mt=10,mr=12;
    var pts=tdv.map(function(x){return {x:x.Div5,y:x.HR5,l:x.label.replace('λ','λd'),c:x.label==='λ=0.02'?'#E8A317':'#94A3B8'};}).concat(pol.map(function(x){return {x:x.Div5,y:x.HR5,l:x.label,c:'#13223B'};}));
    var xs=pts.map(function(p){return p.x;}),ys=pts.map(function(p){return p.y;});
    var x0=Math.floor(Math.min.apply(null,xs)*2)/2,x1=Math.ceil(Math.max.apply(null,xs)*2)/2,y0=Math.floor(Math.min.apply(null,ys)*50)/50,y1=Math.ceil(Math.max.apply(null,ys)*50)/50;
    var X=function(v){return ml+(v-x0)/(x1-x0)*(W-ml-mr);},Y=function(v){return Hh-mb-(v-y0)/(y1-y0)*(Hh-mb-mt);};
    var g='';for(var v=x0;v<=x1+1e-9;v+=0.5)g+='<line x1="'+X(v)+'" x2="'+X(v)+'" y1="'+mt+'" y2="'+(Hh-mb)+'" stroke="var(--line)"/><text x="'+X(v)+'" y="'+(Hh-mb+16)+'" font-size="11" text-anchor="middle" fill="var(--muted)">'+v.toFixed(1)+'</text>';
    for(var u=y0;u<=y1+1e-9;u+=0.02)g+='<line x1="'+ml+'" x2="'+(W-mr)+'" y1="'+Y(u)+'" y2="'+Y(u)+'" stroke="var(--line)"/><text x="'+(ml-6)+'" y="'+(Y(u)+4)+'" font-size="11" text-anchor="end" fill="var(--muted)">'+u.toFixed(2)+'</text>';
    var line='<polyline fill="none" stroke="#94A3B8" stroke-width="1.5" points="'+tdv.map(function(p){return X(p.Div5)+','+Y(p.HR5);}).join(' ')+'"/>';
    var dots=pts.map(function(p,i){var xx=X(p.x),yy=Y(p.y),right=xx>W-70,isP=p.c==='#13223B',dy=isP?(14+12*(i%3)):-8;
      var lab=(p.l==='λd=0')?'':'<text x="'+(right?xx-8:xx+8)+'" y="'+(yy+dy)+'" font-size="11" text-anchor="'+(right?'end':'start')+'" fill="var(--ink-2)">'+esc(p.l)+'</text>';
      return '<circle cx="'+xx+'" cy="'+yy+'" r="6" fill="'+p.c+'" stroke="#fff" stroke-width="1.5"/>'+lab;}).join('');
    box.innerHTML='<svg viewBox="0 0 '+W+' '+Hh+'" role="img" aria-label="다양성이 늘수록 HR이 줄어드는 정확도-다양성 곡선">'+g+line+dots+'<text x="'+(W-mr)+'" y="'+(Hh-4)+'" font-size="11" text-anchor="end" fill="var(--muted)">Top-5 장르 수 →</text></svg>';
  }
  if(box){draw(); if(window.ResizeObserver){new ResizeObserver(draw).observe(box);}}
})();
