/* 프로젝트 상세: 수치는 data/results.js(CC_RESULTS, 공통 결과 관리 스크립트 출력)에서 읽는다. */
(function(){
  var R=window.CC_RESULTS, $=function(s){return document.querySelector(s);};
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];});}
  function pc(x){return x==null||isNaN(x)?'-':(+x).toFixed(3);}           /* 모델 지표: 소수 3자리 */
  function pr(x,d){return x==null||isNaN(x)?'-':(x*100).toFixed(d==null?1:d)+'%';}  /* 데이터 비율·Coverage: % */
  function f3(x){return x==null?'-':x.toFixed(3);}
  function pp(x){return x==null||isNaN(x)?'-':(x>0?'+':'')+(+x).toFixed(3);}
  function bench(split,m){return R.bench.filter(function(b){return b.split===split&&b.model===m;})[0];}
  var D=R.data, mlp=bench('test','Feature-MLP(메인)'), gbm=bench('test','LightGBM'), cf=bench('test','ItemCF(ID)'), rnd=bench('test','Random'), pop=bench('test','Pop(유형)'), neu=bench('test','NeuMF(유형)');
  var test=R.split.filter(function(s){return /테스트/.test(s.split);})[0], val=R.split.filter(function(s){return /검증/.test(s.split);})[0], tr=R.split.filter(function(s){return /MLP 창/.test(s.split);})[0];

  /* 데이터 슬롯 */
  var slot={users:D.users.toLocaleString(),coupons:D.coupons.toLocaleString(),visits:D.visits.toLocaleString(),purchases:D.purchases.toLocaleString(),density:D.density_pct,cand:Math.round(test.cand_per_day),
    ratio:Math.round(tr.user_days/100)/10+'k : '+Math.round(val.user_days/100)/10+'k : '+Math.round(test.user_days/100)/10+'k',jsonkb:R.ops.json_KB};
  document.querySelectorAll('[data-r]').forEach(function(e){if(slot[e.dataset.r]!=null)e.textContent=slot[e.dataset.r];});
  var nCfg=R.bench.filter(function(b){return b.split==='test';}).length;
  if($('#dstats'))$('#dstats').innerHTML=[[Math.round(D.visits/1e4)+'만 건','Ponpare 방문 로그 (사용자 '+D.users.toLocaleString()+'명 · 쿠폰 '+D.coupons.toLocaleString()+'개)'],[nCfg+'개 설정','같은 후보·정답으로 비교한 추천 기법 (21개 기법)'],[pc(mlp.HR5),'메인 모델 테스트 HR@5 · 구매가 있던 날 Top-5에 산 쿠폰이 들어간 비율'],['8가지 유형','모의구매로 계산하는 소비 성향 리포트 (4개 축)']].map(function(x){return '<div><b>'+x[0]+'</b><span>'+x[1]+'</span></div>';}).join('');
  var c2m=R.coldC2.filter(function(c){return c.model==='Feature-MLP(메인)';});
  var p=R.policy_test, disc=function(pol){return p.filter(function(x){return x.metric==='발견'&&x.policy===pol;})[0];};
  var OX=function(m){return R.lab.outlier.filter(function(x){return x.model===m;})[0];}, oxd=OX('MLP−LightGBM 차이(제외 후)'), mlp1=bench('test','Feature-MLP(1차)');
  $('#keyres').innerHTML=[
    '<b>RQ1</b> 맞힐 수 있었습니다. 최종 Feature-MLP의 테스트 HR@5는 <b>'+pc(mlp.HR5)+'</b>(95% CI '+pc(mlp.lo)+'~'+pc(mlp.hi)+')로 Item-CF '+pc(cf.HR5)+', 유형 인기 '+pc(pop.HR5)+', NeuMF '+pc(neu.HR5)+', 무작위 '+pc(rnd.HR5)+'보다 높았습니다. 다만 테스트에서는 처음 만든 MLP('+pc(mlp1.HR5)+')와 비신경망 LightGBM('+pc(gbm.HR5)+')이 더 높았습니다. LightGBM과의 차이는 90% 할인 쿠폰 하나가 정답인 날에 몰려 있었고, 그날을 빼면 MLP '+pc(OX('Feature-MLP(메인)').HR5_excl)+' 대 LightGBM '+pc(OX('LightGBM').HR5_excl)+'로 검증 때처럼 비슷합니다. 모델은 처음 정한 검증 기준대로 유지했습니다.',
    '<b>RQ2</b> 네. 같은 신규 사용자 89명에게 보여 주는 행동을 0건에서 10건으로 늘리자 HR이 '+pc(c2m[0].HR5)+'에서 '+pc(c2m[4].HR5)+'로 올랐습니다(+'+(R.C2_boot.HR_gain_k0_to_k10_pp/100).toFixed(3)+', 95% CI '+R.C2_boot.ci.map(function(v){return (v/100).toFixed(3);}).join('~')+'). 안 본 쿠폰 적중률(+'+(R.C2_boot.disc_gain_pp/100).toFixed(3)+')은 대상이 적어 확실하지 않습니다.',
    '<b>RQ3</b> 성능은 대부분 「지금, 여기」 신호에서 나왔습니다. 지역이나 최근성 피처들을 빼면 검증 HR이 각각 약 0.07, 지역·최근성·신선도를 한꺼번에 빼면 약 0.21 떨어졌습니다. 확률 노출은 대가가 있었습니다. 탐색 칸에 장르 보너스를 준 오프라인 실험에서 HR@5('+pc(p[0].HR5)+' → '+pc(p[2].HR5)+')는 조금 줄었지만, 안 본 쿠폰의 노출 범위(Coverage, '+pr(disc('P1').Coverage)+' → '+pr(disc('P4').Coverage)+')는 넓어졌습니다.',
    (function(){var P=R.insights.paired,f=function(sp,m){return P.filter(function(x){return x.split===sp&&x.other===m&&x.metric==='HR5';})[0];},c=f('test','ItemCF(ID)'),v=f('val','LightGBM'),t=f('test','LightGBM');
      return '<b>우연은 아닌지</b> 같은 평가 단위를 2,000번 다시 뽑아 비교했더니 Item-CF·유형 인기·NeuMF와의 순서는 한 번도 뒤집히지 않았습니다(Item-CF 대비 '+pp(c.diff)+'). LightGBM과는 검증에서 '+pp(v.diff)+'(CI '+pp(v.lo)+'~'+pp(v.hi)+')로 비겼고, 테스트에서는 '+pp(t.diff)+'로 졌습니다. 같은 사람이 여러 날 나오는 걸 감안해 사람 단위로 다시 뽑아도 결과는 거의 같았습니다. 「이긴 비율」은 다시 뽑은 표본에서의 비율이지 앞으로 이길 확률은 아닙니다. <a href="lab.html#stat">실험실 →</a>';})(),
    '<b>운영</b> 추천 한 번 계산에 Python 엔진 기준 중앙 '+R.ops.latency_median_ms[0].toFixed(1)+'~'+R.ops.latency_median_ms[1].toFixed(1)+'ms, 모델 파일 '+R.ops.json_KB+'KB, 메모리 증가 '+R.ops.rss_increase_MB+'MB.'
  ].map(function(t){return '<li>'+t+'</li>';}).join('');

  /* 분할 표 */
  if($('#splitT'))$('#splitT').innerHTML='<thead><tr><th>구간</th><th class="num">사용자</th><th class="num">판매 중 쿠폰</th><th class="num">조회</th><th class="num">구매</th><th class="num">평가 단위(한 사람의 하루)</th><th class="num">일평균 후보</th><th class="num">정답 비율</th></tr></thead><tbody>'+
    R.split.map(function(s){return '<tr><td>'+esc(s.split)+'</td><td class="num">'+s.users.toLocaleString()+'</td><td class="num">'+s.coupons_on_sale.toLocaleString()+'</td><td class="num">'+s.views.toLocaleString()+'</td><td class="num">'+s.purchases.toLocaleString()+'</td><td class="num">'+(s.user_days?s.user_days.toLocaleString():'-')+'</td><td class="num">'+(s.cand_per_day?Math.round(s.cand_per_day):'-')+'</td><td class="num">'+(s.pos_rate?pr(s.pos_rate,2):'-')+'</td></tr>';}).join('')+'</tbody>';

  /* 성능 막대 */
  var st={split:'test',met:'HR5'};
  function drawBench(){
    var CAND={};document.querySelectorAll('[data-hr]').forEach(function(e){CAND[e.dataset.hr]=1;});CAND['Random']=1; /* v5.1: 후보 기법 표에 있는 대표 설정만 */
    var rows=R.bench.filter(function(b){return b.split===st.split&&CAND[b.model];}).sort(function(a,b){return b[st.met]-a[st.met];});
    var mx=Math.max.apply(null,rows.map(function(r){return r[st.met];}));
    $('#bench').innerHTML=rows.map(function(r){var v=r[st.met];return '<div class="r'+(r.model==='Feature-MLP(메인)'?' main':'')+'"><span>'+esc(r.model)+'<br><span class="ci">'+esc(r.family)+'</span></span><span class="t"><i style="width:'+Math.round(100*v/mx)+'%"></i></span><span class="v">'+pc(v)+(st.met==='HR5'&&r.lo!=null?'<br><span class="ci">'+pc(r.lo)+'~'+pc(r.hi)+'</span>':'')+'</span></div>';}).join('');
  }
  function seg(id,key){document.getElementById(id).addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;st[key]=b.dataset.v;this.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-selected',x===b);});drawBench();});}
  seg('tSplit','split'); seg('tMet','met'); drawBench();
  var vm=bench('val','Feature-MLP(메인)'), vg=bench('val','LightGBM');
  $('#why').innerHTML=[
    '<b>속성 기반 모델이 Item-CF를 크게 앞선 이유</b>: 테스트 기간 구매 기록의 '+pr(test.new_coupon_buy_ratio,0)+'가 그 기간에 막 판매를 시작한 쿠폰이었습니다. Item-CF는 쿠폰끼리 함께 팔린 기록으로 추천하니 새 쿠폰에는 근거가 없습니다. 새 쿠폰 자체를 맞힌 비율이 MLP '+pc(mlp.HR5_new)+', Item-CF '+pc(cf.HR5_new)+'로 벌어진 게 그 흔적입니다.',
    '<b>NCF 세 가지와 BPR이 낮은 이유</b>는 조금 다릅니다. 쿠폰 대신 159개 유형으로 학습했으니 새 쿠폰도 유형 임베딩은 있습니다. 그래도 같은 유형 안에서 그날 팔릴 쿠폰을 가려내지 못했고, 유형×사용자 행렬도 성겨서 인기 유형으로 쏠렸습니다. NCF가 BPR보다도 낮은 이유는 확실히 모릅니다. 둘 다 관측 칸을 같은 무게로 쓰니 행동 가중치 차이는 아니고, 손실 함수(점별 vs 쌍별), 학습 설정, NCF가 단일 시드라는 점이 함께 작용했을 수 있습니다.',
    '<b>GRU와 순서를 섞은 GRU</b>: 전체 HR은 순서가 있는 쪽이 조금 높았지만, 이미 본 쿠폰을 빼면 순서를 섞은 쪽이 높았습니다. 순서의 이득 상당 부분이 「방금 본 쿠폰을 산다」는 최근성이었다는 뜻이고, 이 신호는 MLP의 경과 시간 피처가 이미 담고 있습니다.',
    '<b>MLP와 LightGBM</b>: 검증 NDCG는 '+f3(vm.NDCG5)+'와 '+f3(vg.NDCG5)+'로 거의 같았는데 테스트에서는 LightGBM이 앞섰습니다. 쪼개 보니 90% 할인 쿠폰 하나가 정답인 '+(OX('LightGBM').n_all-OX('LightGBM').n_excl)+'개 평가 단위에서 차이가 거의 다 났고, 그날을 빼면 차이는 '+pp(oxd.HR5_excl)+'(CI '+pp(oxd.lo)+'~'+pp(oxd.hi)+')입니다. 학습 때 못 본 극단값에 트리 모델이 덜 흔들린 것으로 봅니다. 결과를 본 뒤 한 분석이라 모델을 바꾸는 데는 쓰지 않았고, LightGBM은 튜닝하지 않은 고정 설정이었습니다.'
  ].map(function(t){return '<li>'+t+'</li>';}).join('');

  /* C-2 */
  var ks=[0,1,3,5,10], models=['Feature-MLP(메인)','DAE(유형)','Pop(유형)'];
  if($('#c2'))$('#c2').innerHTML=ks.map(function(k){return models.map(function(m){var c=R.coldC2.filter(function(x){return x.model===m&&x.k===k;})[0];return '<div class="r'+(m==='Feature-MLP(메인)'?' main':'')+'"><span>k='+k+' · '+esc(m)+'</span><span class="t"><i style="width:'+Math.round(c.HR5*100)+'%"></i></span><span class="v">'+pc(c.HR5)+'</span></div>';}).join('');}).join('');
  if($('#c2note'))$('#c2note').textContent='10번째 행동 직후로 시점·후보·정답·전체 인기 집계를 모두 고정하고, 모델에게 보여 주는 행동 수만 바꿨습니다. MLP는 행동이 늘수록 올랐고(+'+(R.C2_boot.HR_gain_k0_to_k10_pp/100).toFixed(3)+', 95% CI '+R.C2_boot.ci.map(function(v){return (v/100).toFixed(3);}).join('~')+'), 인기 기반은 그대로였습니다. 조심할 점도 있습니다. 가려 둔 행동이 고정된 인기 집계에는 조금 들어가 있을 수 있고(평균 0.03%), 행동이 10건 넘은 사람만 대상입니다. 한 사람에게 주는 정보량을 바꾼 실험이지 학습 데이터 전체의 희소성이나 설문 효과를 잰 실험이 아니고, 안 본 쿠폰 적중률은 31명뿐이라 +'+(R.C2_boot.disc_gain_pp/100).toFixed(3)+'(CI '+R.C2_boot.disc_ci.map(function(v){return (v/100).toFixed(3);}).join('~')+')를 확신할 수 없습니다.';
  if($('#c1'))$('#c1').innerHTML='<thead><tr><th>k</th><th class="num">HR@5 (95% CI)</th><th class="num">n</th><th class="num">안 본 쿠폰 적중률 (95% CI)</th><th class="num">n</th><th class="num">결합 HR</th></tr></thead><tbody>'+
    R.coldC1.map(function(c){var b=R.blend.filter(function(x){return x.k===c.k;})[0];return '<tr><td>'+c.k+'</td><td class="num">'+pc(c.HR5)+' ('+pc(c.lo)+'~'+pc(c.hi)+')</td><td class="num">'+c.n+'</td><td class="num">'+pc(c.discHR5)+' ('+pc(c.disc_lo)+'~'+pc(c.disc_hi)+')</td><td class="num">'+c.n_disc+'</td><td class="num">'+(b?pc(b.HR_blend)+' <span class="ci">'+esc(b.w)+'</span>':'-')+'</td></tr>';}).join('')+'</tbody>';
  var vs=R.ablation.filter(function(a){return a.metric==='전체'&&a.split==='val'&&a.variant!=='Full MLP';});
  $('#abl').innerHTML='<thead><tr><th>제외한 피처 그룹</th><th class="num">검증 ΔHR</th><th class="num">테스트 ΔHR</th><th class="num">검증 안 본 쿠폰 ΔHR</th></tr></thead><tbody>'+
    vs.map(function(a){var t=R.ablation.filter(function(x){return x.variant===a.variant&&x.split==='test'&&x.metric==='전체';})[0],d=R.ablation.filter(function(x){return x.variant===a.variant&&x.split==='val'&&x.metric==='발견';})[0];
      return '<tr><td>'+esc(a.variant.replace('MLP − ',''))+'</td><td class="num">'+pp(a.dHR5)+'</td><td class="num">'+pp(t.dHR5)+'</td><td class="num">'+pp(d.dHR5)+'</td></tr>';}).join('')+'</tbody>';

  /* 정책 */
  function PN(p){return p==='W1'?'고정 Top-5':(p==='W4'?'추천 4개+탐색 1개':p);}
  function ML(m){return m==='발견'?'안 본 쿠폰':m;}
  function ptab(rows,first){return '<thead><tr><th>'+first+'</th><th>추천 방식</th><th>파라미터</th><th class="num">HR@5</th><th class="num">NDCG@5</th><th class="num">Coverage</th><th class="num">Top-5 장르 수</th></tr></thead><tbody>'+
    rows.map(function(r){return '<tr'+(/P4|W4/.test(r.policy)?' class="main"':'')+'><td>'+esc(r.metric?ML(r.metric):r.set)+'</td><td>'+esc(PN(r.policy))+'</td><td><code>'+esc(r.params)+'</code></td><td class="num">'+pc(r.HR5)+'</td><td class="num">'+f3(r.NDCG5)+'</td><td class="num">'+pr(r.Coverage)+'</td><td class="num">'+r.Div5.toFixed(2)+'</td></tr>';}).join('')+'</tbody>';}
  if($('#pol'))$('#pol').innerHTML=ptab(R.policy_test,'기준');
  if($('#wpol'))$('#wpol').innerHTML=ptab(R.web_test.map(function(w){return Object.assign({},w,{set:w.set.replace('test-mode0','행동 이력 없음').replace('test-mode1','행동 이력 있음')});}),'사용자');

  /* 사례 */
  var KEN={'大阪府':'오사카','東京都':'도쿄','福岡県':'후쿠오카','長崎県':'나가사키','熊本県':'구마모토','沖縄県':'오키나와','埼玉県':'사이타마'};
  function kn(k){return KEN[k]||k;}
  var S=R.case_success;
  $('#cs').innerHTML='<p>'+esc(S.day.slice(0,10))+' 12시, 최근 조회 '+S.user_recent_history.length+'건(오사카 중심: '+S.user_recent_history.map(function(h){return h.genre;}).join(', ')+')인 사용자에게 1위로 오사카의 음식 쿠폰(400엔, 50%)을 추천했고, 이 쿠폰이 24시간 안 구매 기록과 일치했습니다(과거 로그 재현). 지역 비중·콘텐츠 유사도가 높고 당일 새로 나온 쿠폰이라, ID 기반 CF는 잡기 어려운 경우입니다.</p>'+
    '<div class="tbl-wrap"><table><thead><tr><th>순위</th><th>장르</th><th class="num">가격(엔)</th><th class="num">할인율</th><th>지역</th><th class="num">점수</th><th>정답</th></tr></thead><tbody>'+S.top5.map(function(t){return '<tr'+(t.is_answer?' class="main"':'')+'><td>'+t.rank+'</td><td>'+esc(t.genre)+'</td><td class="num">'+t.price.toLocaleString()+'</td><td class="num">'+t.rate+'%</td><td>'+esc(kn(t.ken))+'</td><td class="num">'+t.score.toFixed(3)+'</td><td>'+(t.is_answer?'✓ 구매':'')+'</td></tr>';}).join('')+'</tbody></table></div>';
  var F=R.case_failure, U=R.case_failure_user;
  var uday=U?('<p><b>실제 사용자 하루</b>: '+parseInt(U.day.slice(5,7),10)+'월 '+parseInt(U.day.slice(8,10),10)+'일 12시, 최근 '+U.user_recent_history.map(function(h){return kn(h.ken)+' '+h.genre;}).join(', ')+'를 본 사용자에게 평소 관심대로 큐슈 숙박·후쿠오카 음식 위주로 추천했지만, 실제로는 도쿄의 90% 할인 쿠폰(1,000엔→100엔)을 샀습니다. 이 쿠폰은 '+U.n_candidates+'개 후보 중 '+U.answer_rank+'위(점수 '+U.answer_score.toFixed(3)+')였습니다.</p>'+
    '<div class="tbl-wrap"><table><thead><tr><th>순위</th><th>장르</th><th class="num">가격(엔)</th><th class="num">할인율</th><th>지역</th><th class="num">점수</th><th class="num">유형 인기</th></tr></thead><tbody>'+U.top5.map(function(t){return '<tr><td>'+t.rank+'</td><td>'+esc(t.genre)+'</td><td class="num">'+t.price.toLocaleString()+'</td><td class="num">'+t.rate+'%</td><td>'+esc(kn(t.ken))+'</td><td class="num">'+t.score.toFixed(3)+'</td><td class="num">'+t.type_pop+'</td></tr>';}).join('')+
    '<tr class="main"><td>'+U.answer_rank+'</td><td>'+esc(U.answer.genre)+'</td><td class="num">'+U.answer.price.toLocaleString()+'</td><td class="num">'+U.answer.rate+'%</td><td>'+esc(kn(U.answer.ken))+'</td><td class="num">'+U.answer_score.toFixed(3)+'</td><td class="num">'+U.answer_type_pop+' ← 실제 구매</td></tr></tbody></table></div>'):'';
  $('#cf').innerHTML=uday+'<p><b>쿠폰 단위로 보면</b>: 테스트 기간 「기타」 장르 쿠폰 1개(1,000엔→100엔, 90% 할인)가 '+F.n_user_days_with_coupon+'개 평가 단위에서 팔렸습니다. 이 쿠폰의 유형 인기도(type_pop, 최근 30일 유형 구매 수 ÷ 같은 기간 새로 올라온 그 유형 쿠폰 수)는 약 '+Math.round(F.coupon_type_pop_by_day['2012-06-19'])+'으로 후보 중앙값 '+F.candidate_type_pop_median+', P99 '+F.candidate_type_pop_p99+'보다 10배 넘게 큰 값이었고, MLP는 이 쿠폰을 중앙 '+F.median_rank_full+'위에 두었습니다. 유형 피처 그룹(유형 선호·유형 인기)을 빼고 다시 학습하면 1위로 올라가 이 쿠폰이 정답인 날의 HR이 '+pc(F.HR_full_with)+' → '+pc(F.HR_notype_with)+'가 됩니다. 이 쿠폰이 정답에 없는 날은 '+pc(F.HR_full_without)+' vs '+pc(F.HR_notype_without)+'로 거의 차이가 없습니다. LightGBM이 테스트에서 앞선 것도 대부분 이 쿠폰 때문이었습니다. 두 피처를 함께 뺐으므로 어느 피처가 직접 원인인지는 확정하지 않습니다.</p>'+
    '<p class="callout">배운 점: 메인 모델은 후보 분포에서 크게 벗어난 극단값에 약했습니다. 운영에서는 피처 분포를 감시하고 상한을 두는 방식으로 막을 생각입니다. 검증에서는 이 효과가 없었기 때문에 모델은 바꾸지 않았습니다(테스트를 보고 고치지 않는다는 원칙).</p>';

  /* 운영 */
  var O=R.ops,E=O.env;
  $('#ops').innerHTML=[[O.latency_median_ms[0].toFixed(1)+'~'+O.latency_median_ms[1].toFixed(1)+'ms','추천 1회 중앙값'],[O.latency_p95_ms[0].toFixed(1)+'~'+O.latency_p95_ms[1].toFixed(1)+'ms','P95'],[O.json_KB+'KB','모델 파일 (MLP '+E.mlp_weights_KB+' · DAE '+E.dae_weights_KB+' · 카탈로그 '+E.catalog_KB+')'],[O.rss_increase_MB+'MB','엔진 로드 메모리 증가 (최대 RSS '+O.rss_peak_MB+'MB)']].map(function(x){return '<div><b>'+x[0]+'</b><span>'+esc(x[1])+'</span></div>';}).join('');
  $('#opsenv').textContent='측정 '+E['측정일']+' · '+E.os+' · '+E['논리코어']+'코어 · '+E['메모리_GB']+'GB · Python '+E.python+' · numpy '+E.numpy+' · 반복 '+E['반복']+'회(워밍업 '+E['워밍업']+') · 범위: '+E['방법'];
  $('#opsT').innerHTML='<thead><tr><th>행동 수</th><th>설문</th><th>계산 방식</th><th class="num">중앙 ms</th><th class="num">P95 ms</th></tr></thead><tbody>'+O.rows.map(function(r){return '<tr><td>'+r.k+'</td><td>'+esc(r.survey)+'</td><td>'+esc(r.mode)+'</td><td class="num">'+r.median.toFixed(1)+'</td><td class="num">'+r.p95.toFixed(1)+'</td></tr>';}).join('')+'</tbody>';

  /* 소비 유형 도감 */
  if(window.CC_PERSONA&&$('#dex'))$('#dex').innerHTML=window.CC_PERSONA.dex(null);

  /* 후보 기법 표의 실제 결과 */
  document.querySelectorAll('[data-hr]').forEach(function(e){var b=bench('test',e.dataset.hr);e.textContent=b?pc(b.HR5):'-';});

  /* 목차 하이라이트: 화면 위쪽에 걸린 절을 표시하고, 누른 항목은 바로 표시 */
  var links=[].slice.call(document.querySelectorAll('#toc a')), secs=links.map(function(a){return document.querySelector(a.getAttribute('href'));}), lock=0;
  function mark(i){links.forEach(function(a,k){a.classList.toggle('on',k===i);});}
  function onS(){if(Date.now()<lock)return;var cur=0;secs.forEach(function(s,i){if(s&&s.getBoundingClientRect().top<=Math.max(200,window.innerHeight*0.3))cur=i;});
    if(window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-40)cur=secs.length-1;mark(cur);}
  links.forEach(function(a,i){a.addEventListener('click',function(){mark(i);lock=Date.now()+900;});});
  window.addEventListener('scroll',onS,{passive:true}); document.addEventListener('scroll',onS,{passive:true,capture:true}); window.addEventListener('hashchange',function(){var i=links.findIndex(function(a){return a.getAttribute('href')===location.hash;});if(i>=0){mark(i);lock=Date.now()+900;}});
  onS();
})();
