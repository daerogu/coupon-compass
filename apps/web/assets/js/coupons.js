/* 세상의 모든 쿠폰(세.모.쿠) · Beta 콘셉트 페이지 (v6.0)
   · 유형 선택 순서: 주소의 ?type= → 이 브라우저에서 체험을 마쳤다면 리포트의 대표 유형 → 알뜰한 혜택 탐험가(hunter)
   · 휴대폰 화면 4장: 화면에 들어오면 ①→④ 순서로 흐림에서 선명해지며 설명이 나오고, 그대로 남는다. 「다시 보기」로 다시 재생
   · 실제 혜택 줄: 고른 유형에 맞는 혜택만(대표 순서 먼저). 「혜택 보러 가기」는 버튼만 두고 외부로 연결하지 않는다(누른 기록은 benefit_click, linked=false)
   · 기록: hub_view(조회), benefit_filter(유형 바꿈), benefit_click(혜택 링크), open_interest(정식 오픈 기대 버튼) — 모두 익명 */
(function(){
  var B=window.CCB, D=B.data, T=window.CC_PERSONA.TYPES, ORDER=['focus','discover','hunter','premium','smart','careful','planner','balanced'];
  var $=function(s){return document.querySelector(s);}, esc=B.esc, Tr=function(ev,props){if(window.CCState) window.CCState.track(ev,null,{surface:'hub',props:props});};
  var st=window.CCState?window.CCState.get():{}, mine=st.personaKey&&!st.personaProvisional&&T[st.personaKey]?st.personaKey:null;
  var qs=(location.search.match(/[?&]type=([a-z]+)/)||[])[1];
  var ui={type:(qs&&T[qs])?qs:(mine||'hunter')}, origin=qs&&T[qs]?'url':(mine?'report':'default');
  /* 저장 화면의 「이렇게 골라서」 문장(유형 단위) */
  var REASON={focus:'좋아하는 분야를 꾸준히 골랐어요',discover:'안 해 본 분야도 자주 골랐어요',hunter:'할인 폭 큰 혜택을 자주 골랐어요',premium:'가격대가 있어도 경험형 혜택을 골랐어요',
    smart:'부담 없는 가격대를 주로 골랐어요',careful:'여러 개를 비교한 뒤 골랐어요',planner:'찜해 두고 예산에 맞춰 골랐어요',balanced:'여러 분야를 고르게 골랐어요'};

  function bar(){
    $('#rowType').innerHTML='<span class="lb">유형</span>'+ORDER.map(function(k){return '<button type="button" class="chipb'+(k===mine?' me':'')+'" data-v="'+k+'" aria-pressed="'+(k===ui.type)+'">'+esc(T[k].name)+(k===mine?' · 내 유형':'')+'</button>';}).join('');
  }
  /* 오늘의 피드: 그 유형의 혜택 4개 + 그 유형 목록에 없는 분야의 혜택 1개(새로운 분야) */
  function feed(key){
    var L=B.listType(key), four=L.slice(0,4), cats={}; L.forEach(function(b){cats[b.cat]=1;});
    var ex=D.items.filter(function(b){return !cats[b.cat];})[0]||D.items.filter(function(b){return four.indexOf(b)<0&&b.types.indexOf(key)<0;})[0];
    return {four:four,ex:ex};
  }
  function row(b,tag){return '<div class="f-row">'+B.thumb(b,true)+'<div class="f-t"><b>'+esc(b.name)+'</b><span>'+esc(b.title)+'</span></div><em>'+esc(b.head)+'</em>'+(tag?'<i class="f-new">'+tag+'</i>':'')+'</div>';}
  function lock(time,date,title,body){return '<div class="ph-lock"><p class="ph-time">'+time+'</p><p class="ph-date">'+date+'</p><div class="ph-noti"><p class="ph-app"><i></i>세.모.쿠<span>지금</span></p><b>'+esc(title)+'</b><span>'+esc(body)+'</span></div></div>';}
  function phones(){
    var k=ui.type, t=T[k], F=feed(k), save=F.four[0], last=F.four[1]||save;
    var s1=lock('8:00','오늘 아침','오늘의 내 쿠폰 5개가 도착했어요','「'+t.name+'」에게 맞춘 4개와 새로운 분야 1개를 골랐어요.');
    var s2='<div class="ph-app2"><p class="ph-bar"><b>오늘의 내 쿠폰</b><span class="ph-badge">'+esc(t.name)+'</span></p>'+F.four.map(function(b){return row(b,'');}).join('')+(F.ex?row(F.ex,'새로운 분야'):'')+'</div>';
    var s3='<div class="ph-app2"><p class="ph-bar"><b>저장한 쿠폰</b><span class="ph-heart">♥</span></p><div class="ph-big">'+B.thumb(save)+'<b>'+esc(save.name)+'</b><span>'+esc(save.title)+'</span></div>'+
      '<div class="ph-why"><p>이 쿠폰을 고른 이유</p><b>'+esc(REASON[k])+'</b><span>그래서 비슷한 혜택을 먼저 보여 드려요.</span></div></div>';
    var s4=lock('18:30','오늘 저녁','저장한 '+last.name+' 혜택, 오늘 끝나요',last.title+' · 놓치기 전에 확인해 보세요.');
    var cap=[['① 아침 알림','매일 아침, 내 성향에 맞춘 쿠폰 5개를 알림으로 보내요.'],['② 오늘의 피드','내 성향에 맞는 4개에, 안 해 본 분야 1개를 섞어 보여 줘요.'],['③ 저장과 이유','저장하면 왜 나에게 맞는지 함께 알려 줘요.'],['④ 마감 알림','저장한 쿠폰이 끝나는 날, 놓치지 않게 알려 줘요.']];
    $('#phones').innerHTML=[s1,s2,s3,s4].map(function(h,i){return '<figure class="ph-cell" data-i="'+i+'"><div class="phone"><i class="ph-notch"></i><div class="ph-scr">'+h+'</div></div><figcaption><b>'+cap[i][0]+'</b><span>'+cap[i][1]+'</span></figcaption></figure>';}).join('');
  }
  function list(){
    var L=B.listType(ui.type);
    $('#listSub').textContent='「'+T[ui.type].name+'」에 맞는 혜택 '+L.length+'개 · '+D.why[ui.type];
    $('#grid').innerHTML=L.map(function(b){return B.card(b,{tag:ui.type===mine?'mine':'fit',nolink:true});}).join('');
    $('#grid').scrollLeft=0;
  }
  /* 순서대로 선명해지기(한 장에 0.8초). 줄인 동작 설정이면 바로 모두 보여 준다 */
  var timers=[], reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  function play(){
    timers.forEach(clearTimeout); timers=[];
    var cells=[].slice.call(document.querySelectorAll('.ph-cell'));
    if(reduce){cells.forEach(function(c){c.classList.add('on');});return;}
    cells.forEach(function(c){c.classList.remove('on');});
    cells.forEach(function(c,i){timers.push(setTimeout(function(){c.classList.add('on');},150+i*800));});
  }
  var played=false;
  function render(){bar();phones();list();if(played) document.querySelectorAll('.ph-cell').forEach(function(c){c.classList.add('on');});}
  render();
  if('IntersectionObserver' in window&&!reduce){
    var io=new IntersectionObserver(function(es){if(es.some(function(e){return e.isIntersecting;})){played=true;play();io.disconnect();}},{threshold:.35});
    io.observe($('#phones'));
  }else{played=true;play();}
  $('#replay').addEventListener('click',function(){played=true;play();});
  $('#rowType').addEventListener('click',function(e){var c=e.target.closest('.chipb');if(!c||c.dataset.v===ui.type)return;ui.type=c.dataset.v;render();
    Tr('benefit_filter',{persona:ui.type,changed:'type'});});
  /* 정식 오픈 기대 버튼: 연락처 없이 누른 사실만 기록 */
  $('#want').addEventListener('click',function(){var b=this;if(b.dataset.done)return;b.dataset.done='1';b.textContent='기록했어요 ✓';b.classList.add('done');
    if(window.CCState) window.CCState.track('open_interest',null,{surface:'hub',props:{persona:ui.type}});});
  B.bind('hub',function(){return ui.type;});
  Tr('hub_view',{persona:ui.type,origin:origin});
})();
