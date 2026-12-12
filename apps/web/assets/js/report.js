/* 소비·혜택 선호 리포트 — 이 세션의 설문·노출·행동·선택에서 나온 기술 통계이며 성격 진단이 아니다.
   기준선은 카탈로그 분위수. 표본이 적으면 문장 대신 안내만 낸다.
   [배포 시] GET {apiUrl}/reports/{session_id} 응답으로 교체 가능 (같은 형식). */
(function(){
  var ITEMS=window.CATALOG.items, R=window.CC_RECO, N=ITEMS.length;
  function pct(arr,v){var n=0;arr.forEach(function(x){if(x<=v)n++;});return Math.round(100*n/arr.length);}
  var PRICES=ITEMS.map(function(c){return c.disc;}), RATES=ITEMS.map(function(c){return c.rate;});
  function avg(a){return a.length?a.reduce(function(s,x){return s+x;},0)/a.length:0;}
  function dist(list){var m={},t=list.length;list.forEach(function(c){m[c.genre]=(m[c.genre]||0)+1;});
    return Object.keys(m).map(function(k){return {k:k,v:m[k],p:t?m[k]/t:0};}).sort(function(a,b){return b.v-a.v;});}
  function G(g){return window.CC_GL?window.CC_GL(g):g;}
  function ph(p){return p<=33?'낮은 편':(p>=67?'높은 편':'중간 수준');}

  window.buildReport=function(S){
    var B=R.BY, ev=S.events;
    var viewed=ev.filter(function(e){return e.event_type==='view';}).map(function(e){return B[e.coupon_id];}).filter(Boolean);
    var saved=S.saved.map(function(i){return B[i];}).filter(Boolean);
    var bought=(S.confirmedIds||[]).map(function(i){return B[i];}).filter(Boolean); /* v4.2.1: 확정한 모의구매만 집계(장바구니만 담은 것은 제외) */
    var explored=viewed.concat(saved);
    var shown=[]; (S.exposures||[]).filter(function(x){return x.method_key==='discover';}).forEach(function(x){x.coupon_ids.forEach(function(id){if(B[id])shown.push(B[id]);});});
    var out={nView:viewed.length,nSave:saved.length,nBuy:bought.length,nShown:shown.length,budget:S.budget||10000};
    out.spent=bought.reduce(function(s,c){return s+c.disc;},0);
    out.discount_benefit=bought.reduce(function(s,c){return s+(c.price-c.disc);},0); /* v4.4: 정가 대비 할인 혜택(정가−할인가 합). 원래 살 생각이 없던 상품이면 절약이 아니므로 「아낀 금액」이라 부르지 않음 */
    var uniqExp={}; explored.forEach(function(c){uniqExp[c.id]=1;}); ev.forEach(function(e){if(e.event_type==='simulated_select'&&B[e.coupon_id])uniqExp[e.coupon_id]=1;}); bought.forEach(function(c){uniqExp[c.id]=1;}); out.nExpUnique=Object.keys(uniqExp).length; /* v4.2.4: 살펴본 혜택 수 = 조회·저장·장바구니·모의구매한 고유 쿠폰 수 */
    out.enough=bought.length>=3||(bought.length>=2&&out.spent>=0.7*out.budget); /* v4.3: 확정 3건 이상, 또는 2건 이상이면서 예산 70% 이상 사용(비싼 혜택은 예산상 3건을 고르기 어려움) */
    out.price={avgBuy:Math.round(avg(bought.map(function(c){return c.disc;}))),avgExp:Math.round(avg(explored.map(function(c){return c.disc;})))};
    out.price.pct=bought.length?pct(PRICES,out.price.avgBuy):null;
    out.rate={avgBuy:Math.round(avg(bought.map(function(c){return c.rate;}))),avgExp:Math.round(avg(explored.map(function(c){return c.rate;})))};
    out.rate.pct=bought.length?pct(RATES,out.rate.avgBuy):null;
    out.cat={survey:(S.survey&&S.survey.genres)||[],shown:dist(shown),view:dist(viewed),save:dist(saved),buy:dist(bought)};
    var topBuy=out.cat.buy[0]?out.cat.buy[0].k:null, topExp=dist(explored)[0];
    out.compare=[];
    if(S.survey){
      var sg=S.survey.genres||[];
      if(bought.length){var hit=bought.filter(function(c){return sg.indexOf(c.genre)>=0;}).length;
        out.compare.push('설문에서 고른 분야('+(sg.map(G).join('·')||'선택 없음')+')에 해당하는 모의구매는 '+bought.length+'건 중 '+hit+'건이에요.');}
      if(S.survey.price&&S.survey.price!=='any'&&bought.length){var sb=bought.filter(function(c){return R.band(c)===S.survey.price;}).length;
        out.compare.push('설문에서 고른 가격대와 같은 구간의 모의구매는 '+sb+'건/'+bought.length+'건이에요.');}
      if(S.survey.region&&S.survey.region!=='any'&&bought.length){var sr=bought.filter(function(c){return c.region_kr===S.survey.region||c.region==='전국 배송';}).length;
        out.compare.push('설문에서 고른 이용 지역('+S.survey.region+')이나 전국 배송에서 쓸 수 있는 모의구매는 '+sr+'건/'+bought.length+'건이에요.');}
      if(topExp&&topBuy&&topExp.k!==topBuy) out.compare.push('탐색(조회·저장)에서는 「'+G(topExp.k)+'」 분야가 가장 많았고, 모의구매에서는 「'+G(topBuy)+'」 분야가 가장 많았어요.');
    }
    /* 노출 대비 선택: 많이 고른 카테고리가 추천에 많이 노출돼서인지 함께 본다 */
    out.exposureNote=null;
    if(shown.length&&bought.length&&topBuy){
      var sh=(out.cat.shown.filter(function(d){return d.k===topBuy;})[0]||{p:0}).p, bp=out.cat.buy[0].p;
      out.exposureNote='모의구매에서 가장 많은 「'+G(topBuy)+'」 분야는 AI 추천 노출의 '+Math.round(sh*100)+'%, 모의구매의 '+Math.round(bp*100)+'%였어요. '+(bp>sh+0.15?'노출 비중보다 더 많이 골랐어요.':(bp<sh-0.15?'노출된 만큼 고르지는 않았어요.':'노출 비중과 비슷하게 골랐어요.'));
    }
    out.sentences=[];
    if(out.enough){
      out.sentences.push('모의구매한 쿠폰의 평균 할인가는 약 '+(Math.round(out.price.avgBuy*14.5/100)*100).toLocaleString()+'원(2012년 환율 근사)으로, 체험 혜택 '+N+'개 중 '+ph(out.price.pct)+'이에요(하위 '+out.price.pct+'% 지점).');
      out.sentences.push('모의구매한 쿠폰의 평균 할인율은 '+out.rate.avgBuy+'%로 체험 혜택 대비 '+ph(out.rate.pct)+'이에요.');
      out.sentences.push('가상 예산 중 '+Math.round(100*out.spent/out.budget)+'%를 썼어요.');
    }
    var hint={'음식':'외식·배달','택배·배송':'온라인 쇼핑·마트','호텔·료칸':'여행·숙박','헤어 살롱':'뷰티·생활','릴랙세이션':'뷰티·생활','네일·아이':'뷰티·생활','에스테':'뷰티·생활','레슨':'교육·문화','레저':'레저·문화','건강·의료':'병원·약국','기타':'생활 전반'};
    var gs=[]; (out.cat.buy.concat(out.cat.save,out.cat.view)).forEach(function(d){if(gs.indexOf(d.k)<0)gs.push(d.k);});
    var hs=[]; gs.slice(0,3).forEach(function(g){var h=hint[g]||'생활 전반';if(hs.indexOf(h)<0)hs.push(h);});
    out.hints=hs;
    out.links=[{name:'기프티쇼',desc:'모바일 쿠폰·기프티콘 탐색',url:'https://www.giftishow.com/'},{name:'카드고릴라',desc:'카드 혜택 비교 탐색 (예시 사이트)',url:'https://www.card-gorilla.com/'}];
    out.persona=persona(S,out,{viewed:viewed,saved:saved,bought:bought,explored:explored,shown:shown});
    return out;
  };

  /* ---------- v4.2.3 소비 성향 유형 (규칙 기반, 설명 가능) ----------
     4개 축(관측값의 카탈로그 백분위·비율)과 8개 유형. 이번 세션의 설문·노출·조회·저장·확정 모의구매에서만 계산한다.
     · 대표 유형: 조건을 만족한 유형 중 기준을 가장 크게 넘은(가장 뚜렷한) 것. 동률이면 아래 목록 순서.
     · 보조 특징: 대표 유형 외에 조건을 만족한 나머지 유형의 특징 태그.
     · 확정 모의구매가 3건 미만이면(2건이면서 예산 70% 이상 사용한 경우는 제외) 「잠정」으로 관측된 특징만 보여 준다.
     · v4.3: 알뜰한 혜택 탐험가는 2개 분야 이상. 조건을 겨우 넘긴 정도(뚜렷함 0.1 미만)뿐이면 균형 잡힌 소비자.
     심리검사가 아니라 이번 체험에서 관측된 선택 패턴이다. */
  var RULE_VERSION='persona-v4.3.1';
  var EXPERIENCE={'호텔·료칸':1,'음식':1,'레저':1,'레슨':1,'릴랙세이션':1,'에스테':1};
  var TYPES=window.CC_PERSONA.TYPES; /* 유형 정의는 persona.js 한 곳에서 관리 */
  var ORDER=['focus','discover','hunter','premium','smart','careful','planner'];
  function persona(S,o,d){
    var b=d.bought, nb=b.length, sv=S.survey, sg=(sv&&sv.genres)||[];
    if(!nb) return {ready:false,provisional:true,axes:[],traits:[],type:null,ruleVersion:RULE_VERSION};
    var pricePct=pct(PRICES,avg(b.map(function(c){return c.disc;}))), ratePct=pct(RATES,avg(b.map(function(c){return c.rate;})));
    var gd=dist(b), top=gd[0], conc=top.p, nG=gd.length;
    var outside=sg.length?b.filter(function(c){return sg.indexOf(c.genre)<0;}).length/nb:null;
    var use=o.spent/o.budget, nExp=o.nExpUnique, ratio=nExp/nb;
    /* 마지막으로 유효하게 확정한 시점에 이미 저장(찜)돼 있던 혜택만 「찜한 혜택에서 선택」으로 센다 (구매 뒤 저장 제외, 취소 후 재확정이면 재확정 시점) */
    var st={}, evSaved={}; (S.events||[]).forEach(function(e){var id=e.coupon_id;
      if(e.event_type==='save')st[id]=1; else if(e.event_type==='unsave')st[id]=0;
      else if(e.event_type==='simulated_purchase')evSaved[id]=!!st[id];});
    var fromSaved=b.filter(function(c){return evSaved[c.id];}).length/nb;
    var expShare=b.filter(function(c){return EXPERIENCE[c.genre];}).length/nb;
    var axes=[
      {l:'낮은 할인율',r:'높은 할인율',v:ratePct,why:'선택한 혜택의 평균 할인율('+o.rate.avgBuy+'%)이 체험 혜택 '+N+'개 중 '+ratePct+'%보다 높거나 같아요'},
      {l:'낮은 가격대',r:'높은 가격대',v:pricePct,why:'선택한 혜택의 평균 가격이 체험 혜택의 '+pricePct+'%보다 높거나 같아요'},
      outside==null?{l:'한 분야 집중',r:'여러 분야 선택',v:Math.round(100*(nG-1)/Math.max(1,Math.min(nb,11)-1)),why:'설문을 건너뛰어 「선택 분야 다양성」으로 표시: '+nb+'건 중 '+nG+'개 분야'}
        :{l:'설문 분야 선택',r:'새로운 분야 선택',v:Math.round(outside*100),why:'선택 '+nb+'건 중 설문에서 고르지 않은 분야 '+Math.round(outside*nb)+'건'},
      {l:'예산 적게 사용',r:'예산 적극 사용',v:Math.round(Math.min(1,use)*100),why:'가상 예산의 '+Math.round(use*100)+'% 사용'}
    ];
    /* 유형별 충족 여부와 뚜렷함(기준을 넘은 정도, 0~1) */
    var hit={
      focus:nb>=3&&conc>=2/3-1e-9?(conc-2/3)/(1/3)+0.001:-1,
      discover:outside!=null&&outside>=0.5?(outside-0.5)/0.5+0.001:-1,
      hunter:ratePct>=67&&nG>=2?(ratePct-67)/33+0.001:-1,
      premium:pricePct>=67&&expShare>=0.5?(pricePct-67)/33+0.001:-1,
      smart:pricePct<=33&&use<=0.6?(33-pricePct)/33+0.001:-1,
      careful:ratio>=4?Math.min(1,(ratio-4)/4)+0.001:-1,
      planner:use>=0.7&&fromSaved>=0.5?(fromSaved-0.5)/0.5+0.001:-1
    };
    var met=ORDER.filter(function(k){return hit[k]>=0;});
    var strong=met.filter(function(k){return hit[k]>=0.1;}); /* v4.3: 겨우 넘긴 조건만 있으면 대표 유형으로 삼지 않는다 */
    var key=strong.length?strong.slice().sort(function(a,c){return (hit[c]-hit[a])||(ORDER.indexOf(a)-ORDER.indexOf(c));})[0]:'balanced';
    var secondary=met.filter(function(k){return k!==key;}).map(function(k){return TYPES[k].trait;});
    var traits=[];
    if(ratePct>=67) traits.push(['높은 할인율 혜택을 골랐어요','선택한 혜택의 평균 할인율은 '+o.rate.avgBuy+'%로, 체험 혜택의 '+ratePct+'%보다 높거나 같아요.']);
    else if(ratePct<=33) traits.push(['할인율이 크지 않은 혜택도 골랐어요','평균 할인율 '+o.rate.avgBuy+'%로, 체험 혜택 중 낮은 편이에요.']);
    if(nb>=2&&conc>=2/3-1e-9) traits.push(['「'+G(top.k)+'」 혜택을 많이 골랐어요','선택한 '+nb+'건 중 '+top.v+'건이 「'+G(top.k)+'」였어요.']);
    else if(nG>=3) traits.push([nG+'개 분야에서 골랐어요','선택한 '+nb+'건이 '+gd.map(function(x){return G(x.k);}).join('·')+'에 나뉘어 있어요.']);
    if(outside!=null){var ng=gd.filter(function(x){return sg.indexOf(x.k)<0;}).map(function(x){return x.k;});
      if(ng.length) traits.push([outside>=1?'설문과 다른 분야를 골랐어요':'설문과 다른 분야도 골랐어요','설문에서는 '+sg.map(G).join('·')+'를 골랐고, 실제로는 '+ng.map(G).join('·')+' 혜택'+(outside>=1?'을':'도')+' 선택했어요.']);
      else traits.push(['설문에서 고른 분야 안에서 골랐어요','선택한 혜택이 모두 설문 분야('+sg.map(G).join('·')+')였어요.']);}
    traits.push([use>=0.7?'예산을 많이 썼어요':(use<=0.4?'예산을 많이 남겼어요':'예산의 절반 안팎을 썼어요'),'가상 예산의 '+Math.round(use*100)+'%를 쓰고 '+(Math.round((o.budget-o.spent)*14.5/100)*100).toLocaleString()+'원을 남겼어요.']);
    if(ratio>=4) traits.push(['여러 혜택을 살펴보고 골랐어요','서로 다른 혜택 '+nExp+'개를 살펴보고 '+nb+'개를 골랐어요.']);
    if(sv&&sv.priority&&sv.priority!=='category'){var stated=sv.priority==='discount'?'큰 할인율':'낮은 가격';var lvl=sv.priority==='discount'?ratePct:100-pricePct;
      traits.push(['말한 기준과 실제 선택','설문에서 가장 중요한 기준으로 「'+stated+'」을 골랐고, 실제 선택은 그 기준으로 체험 혜택의 '+lvl+'%보다 '+(sv.priority==='discount'?'할인율이 높거나 같았어요.':'가격이 낮거나 같았어요.')]);}
    /* 노출 편향 주의(v4.3.1): 가장 많이 고른 분야가 AI 추천 노출의 40% 이상이고 선택의 2/3 이상(취향 확고형 기준과 같음)일 때만 표시. 웹은 같은 분야를 5칸 중 2칸까지 넣어 40%가 흔하므로, 노출과 선택이 함께 몰렸을 때만 알린다 */
    var sh=dist(d.shown), shTop=(sh.filter(function(x){return x.k===top.k;})[0]||{p:0}).p;
    var bias=d.shown.length&&shTop>=0.4&&conc>=2/3-1e-9?'「'+G(top.k)+'」는 AI 추천 노출의 '+Math.round(shTop*100)+'%, 선택의 '+Math.round(conc*100)+'%였어요. 많이 보여서 많이 골랐을 수 있으니 취향으로 단정하지는 마세요.':null;
    var GUIDE={'음식':'외식·배달 할인은 카드사 외식 특화 혜택과 겹치는지 확인해 보세요.','택배·배송':'생활용품·온라인 쇼핑 할인은 쇼핑 특화 카드나 모바일 쿠폰을 비교해 보세요.','호텔·료칸':'숙박은 사용 기간과 지역 조건이 까다로우니 여행 일정부터 정해 보세요.','헤어 살롱':'뷰티 서비스는 정기적으로 쓰는 곳의 쿠폰을 모아 보세요.','릴랙세이션':'뷰티·휴식 혜택은 평일 할인처럼 이용 조건을 확인하세요.','네일·아이':'뷰티 혜택은 재방문 할인이 있는지 확인해 보세요.','에스테':'관리 서비스는 회차권보다 1회 체험권으로 먼저 확인해 보세요.','레슨':'레슨은 체험 수업 쿠폰으로 먼저 맞는지 확인해 보세요.','레저':'레저는 날씨·시즌 영향이 크니 사용 기간을 꼭 확인하세요.','건강·의료':'건강 관련 혜택은 실제 필요와 이용 조건을 먼저 확인하세요.','기타':'생활 쿠폰은 모바일 쿠폰 사이트에서 비슷한 상품과 가격을 비교해 보세요.'};
    var guides=gd.slice(0,2).map(function(x){return GUIDE[x.k]||GUIDE['기타'];});
    guides.unshift(ratePct>=67?'할인율이 커도 최종 결제 금액과 실제로 쓸지 여부를 함께 비교해 보세요.':(ratePct<=33?'할인율이 낮아도 자주 쓰는 분야라면 카드 적립·할인을 겹쳐 받을 수 있는지 확인해 보세요.':'쿠폰 할인에 카드 할인·적립을 겹쳐 받을 수 있는지 확인하면 체감 혜택이 커져요.'));
    return {ready:o.enough,provisional:!o.enough,key:key,type:TYPES[key],secondary:secondary,axes:axes,traits:traits,bias:bias,guides:guides,topGenre:top.k,topGenreLabel:G(top.k),ruleVersion:RULE_VERSION,
      why:{nb:nb,nExp:nExp},stats:{rate:o.rate.avgBuy,use:Math.round(use*100),n:nb,outside:outside==null?null:Math.round(outside*nb)}};
  }
})();
