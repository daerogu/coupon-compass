/* ============================================================
   추천 계층 — 화면(shop.js)은 getRecommendations(request)만 호출한다.
   · discover(AI 맞춤 추천): 학습된 Feature-MLP (engine.js, Ponpare로 학습한 가중치)
   · popular(인기 기반)·survey(규칙 기반)·similar(콘텐츠 기반): 수업 기준선 기법
   응답 계약: {items:[{coupon_id,rank,score,reason_code,reason}], mode, fallback_used, behavior_weight, profile}
   ============================================================ */
(function(){
  var M=window.CC_MODEL, ITEMS=window.CATALOG.items, BY={}, ENGINE=new window.CCEngine(M);
  ITEMS.forEach(function(c){BY[c.id]=c;});
  var P1=M.price_cut.P1, P2=M.price_cut.P2;
  var POPMAX=Math.max.apply(null,ITEMS.map(function(c){return c.pop;}))||1;
  function band(c){return c.pband===1?'low':(c.pband===2?'mid':'high');}
  var BANDS={low:0,mid:1,high:2};
  var W={view:1,save:2,simulated_purchase:3};
  function profile(events){
    var p={genre:{},band:{},rate:0,n:0,w:0};
    events.forEach(function(e){var c=BY[e.coupon_id]; if(!c||!W[e.event_type]) return; var w=W[e.event_type];
      p.genre[c.genre]=(p.genre[c.genre]||0)+w; p.band[band(c)]=(p.band[band(c)]||0)+w; p.rate+=c.rate*w; p.w+=w; p.n++;});
    if(p.w) p.rate=p.rate/p.w; return p;
  }
  function GL(g){return window.CC_GL?window.CC_GL(g):g;}
  function svText(sv){if(!sv) return '';var a=[];if(sv.genres&&sv.genres.length)a.push(sv.genres.map(GL).join('·'));
    if(sv.price&&sv.price!=='any')a.push({low:'저가',mid:'중간 가격',high:'고가'}[sv.price]);if(sv.rate&&sv.rate!=='any')a.push(sv.rate+'%↑');
    if(sv.region&&sv.region!=='any')a.push(sv.region);return a.join(' · ');}

  /* 규칙 기반(3주차): Base(인기) + Bonus(설문 일치) */
  function ruleScore(c,sv){
    var s=0.3*(c.pop/POPMAX); if(!sv) return s;
    if(sv.genres&&sv.genres.indexOf(c.genre)>=0) s+=0.5;
    if(sv.price&&sv.price!=='any'){var d=Math.abs(BANDS[band(c)]-BANDS[sv.price]);s+=d===0?0.3:(d===1?0.1:0);}
    if(sv.rate&&sv.rate!=='any') s+=c.rate>=+sv.rate?0.2:0;
    if(sv.region&&sv.region!=='any'&&c.region_kr===sv.region) s+=0.3;
    if(sv.priority==='discount') s+=0.2*(c.rate/100);
    if(sv.priority==='price') s+=0.2*(1-BANDS[band(c)]/2);
    return s;
  }
  /* 콘텐츠 기반(4주차): 쿠폰 속성 벡터 코사인 유사도 */
  function cos(a,b){var s=0,na=0,nb=0;for(var i=0;i<a.length;i++){s+=a[i]*b[i];na+=a[i]*a[i];nb+=b[i]*b[i];}return s/(Math.sqrt(na*nb)+1e-9);}

  /* v4.5.2: 저장은 지금 저장 중인 쿠폰의 가장 최근 save 1건만 반영(해제 후 재저장 시 중복 방지). 로그 자체는 모두 보존 */
  function effectiveEvents(events,saved){
    var sv={}, last={}; (saved||[]).forEach(function(i){sv[i]=1;});
    events.forEach(function(e,i){if(e.event_type==='save'&&sv[e.coupon_id]) last[e.coupon_id]=i;});
    return events.filter(function(e,i){return e.event_type!=='save'||last[e.coupon_id]===i;});
  }
  function toEngineEvents(events,saved){
    var now=Date.now();
    return effectiveEvents(events,saved).filter(function(e){return e.event_type==='view'||e.event_type==='save';})
      .map(function(e){return {event_type:e.event_type,coupon_id:e.coupon_id,hours_ago:Math.max(0,(now-Date.parse(e.event_at))/3.6e6)};});
  }
  function reasonText(code,c,sv,k,topGenre){
    if(code==='profile') return k?'최근 살펴본 혜택(「'+GL(topGenre)+'」 등)과 분야·가격·할인 조건이 비슷해요':(svText(sv)?'설문에서 고른 조건('+svText(sv)+')과 잘 맞아요':'많이 찾는 혜택과 분야·가격 조건이 비슷해요');
    if(code==='region') return sv&&sv.region&&sv.region!=='any'?'선택한 이용 지역('+sv.region+')과 맞는 혜택이에요':'「'+c.region+'」에서 쓰는 혜택이라 점수가 올랐어요';
    if(code==='popular') return c.is_new?'오늘 새로 올라온 혜택이에요':(c.pop>0?'구매 '+c.pop+'건으로 인기가 많은 혜택이에요':'비슷한 혜택들이 인기가 많아요');
    if(code==='price') return '할인율('+c.rate+'%)과 가격 조건이 좋은 편이에요';
    return '여러 조건이 고르게 맞아요';
  }
  /* v4.5.2: 모델 점수 근거와 별개로, 실제 행동·설문에서 확인되는 사실 한 줄 (지어낸 설명 없음) */
  function factText(c,sv,eff,code){
    var seen={}, n=0; eff.forEach(function(e){if((e.event_type==='view'||e.event_type==='save')&&!seen[e.coupon_id]&&BY[e.coupon_id]){seen[e.coupon_id]=1;if(BY[e.coupon_id].genre===c.genre&&e.coupon_id!==c.id)n++;}});
    if(n) return '최근 살펴본 「'+GL(c.genre)+'」 혜택 '+n+'개와 같은 분야예요';
    if(sv&&sv.genres&&sv.genres.indexOf(c.genre)>=0) return '설문에서 고른 관심 분야(「'+GL(c.genre)+'」)예요';
    if(code!=='region'&&sv&&sv.region&&sv.region!=='any'&&c.region_kr===sv.region) return '선택한 이용 지역('+sv.region+')의 혜택이에요';
    return '';
  }
  var LABEL={discover:'AI 맞춤 추천',popular:'지금 인기',survey:'내 설문 취향',similar:'비슷한 쿠폰'};

  window.getRecommendations=function(req){
    var k=req.k||5, sv=req.survey, ev=req.events||[], ex={}; (req.exclude_ids||[]).forEach(function(i){ex[i]=1;});
    var pool=ITEMS.filter(function(c){return !ex[c.id];}), prof=profile(effectiveEvents(ev,req.saved)), out=[], fallback=false, key=req.method_key;
    function pack(rows,fn){return rows.slice(0,k).map(function(o,i){var r=fn(o.c);return {coupon_id:o.c.id,rank:i+1,score:Math.round(o.s*1000)/1000,reason_code:r.code,reason:r.text};});}
    if(key==='popular'){
      out=pack(pool.map(function(c){return {c:c,s:c.pop/POPMAX};}).sort(function(a,b){return b.s-a.s;}),function(c){return {code:'POPULAR',text:'체험용 카탈로그 기준 시점까지 구매 '+c.pop+'건 (Ponpare 집계)'};});
    }else if(key==='survey'){
      if(!sv) fallback=true;
      out=pack(pool.map(function(c){return {c:c,s:ruleScore(c,sv)};}).sort(function(a,b){return b.s-a.s;}),function(c){
        if(!sv) return {code:'POPULAR_FALLBACK',text:'설문이 없어 인기순으로 보여 드려요'};
        var r=[]; if(sv.genres&&sv.genres.indexOf(c.genre)>=0) r.push('관심 분야('+GL(c.genre)+')');
        if(sv.price&&sv.price!=='any'&&band(c)===sv.price) r.push('선택한 가격대'); if(sv.rate&&sv.rate!=='any'&&c.rate>=+sv.rate) r.push('할인율 '+sv.rate+'% 이상');
        if(sv.region&&sv.region!=='any'&&c.region_kr===sv.region) r.push('이용 지역('+sv.region+')');
        return r.length?{code:'SURVEY_MATCH',text:r.join(' · ')+'과 맞아요'}:{code:'POPULAR_BASE',text:'설문 조건과 딱 맞는 혜택이 적어 인기 위주로 골랐어요'};});
    }else if(key==='similar'){
      var refs=(req.ref_ids||[]).map(function(i){return BY[i];}).filter(Boolean);
      if(!refs.length){fallback=true;out=pack(pool.map(function(c){return {c:c,s:c.pop/POPMAX};}).sort(function(a,b){return b.s-a.s;}),function(){return {code:'POPULAR_FALLBACK',text:'본 혜택이 없어 인기순으로 보여 드려요'};});}
      else{var rid={};refs.forEach(function(r){rid[r.id]=1;});
        out=pack(pool.filter(function(c){return !rid[c.id];}).map(function(c){var s=0;refs.forEach(function(r){s=Math.max(s,cos(c.f_base,r.f_base));});return {c:c,s:s+1e-6*c.pop/POPMAX};}).sort(function(a,b){return b.s-a.s;}),
          function(c){var best=refs.slice().sort(function(a,b){return cos(c.f_base,b.f_base)-cos(c.f_base,a.f_base);})[0];return {code:'ATTR_SIMILAR',text:'「'+best.title+'」와 분야·가격대·할인율이 비슷해요'};});}
    }else{ /* discover: Feature-MLP */
      var eev=toEngineEvents(ev,req.saved), full=!!req.full;
      var r=ENGINE.recommend(sv,eev,k,{exclude_seen:!full,lambda:full?0:undefined,noPolicy:full});
      var eff=effectiveEvents(ev,req.saved);
      var tg=Object.keys(prof.genre).sort(function(a,b){return prof.genre[b]-prof.genre[a];})[0];
      if(!sv&&r.n_behavior===0) fallback=true;
      out=r.items.map(function(it){var c=BY[it.coupon_id];return {coupon_id:it.coupon_id,rank:it.rank,score:Math.round(it.mlp_score*1000)/1000,reason_code:it.reason_code||'mixed',
        reason:full?'':(it.is_explore?'평소와 다른 혜택도 만나 보라고 넣은 칸이에요. '+reasonText(it.reason_code,c,sv,r.n_behavior,tg):reasonText(it.reason_code,c,sv,r.n_behavior,tg)),
        fact:full?'':factText(c,sv,eff,it.reason_code),is_explore:!!it.is_explore,display_share:it.display_share,base_softmax_prob:it.base_softmax_prob,conditional_selection_prob:it.conditional_selection_prob};});
      return {request_id:'r-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8),method_key:key,method_label:LABEL[key],items:out,is_mock:false,model:'Feature-MLP',mode:r.mode,policy:r.policy,T:r.T,model_version:M.version,
        fallback_used:fallback,behavior_weight:Math.min(1,r.n_behavior/3),n_behavior:r.n_behavior,seen:r.seen,profile:prof};
    }
    return {request_id:'r-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8),method_key:key,method_label:LABEL[key],items:out,is_mock:false,fallback_used:fallback,behavior_weight:0,profile:prof};
  };
  window.CC_RECO={effectiveEvents:effectiveEvents,band:band,P1:P1,P2:P2,profile:profile,BY:BY,LABEL:LABEL,svText:svText,REGIONS:Object.keys(M.regions)};
})();
