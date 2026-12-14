/* ============================================================
   서비스 체험 화면 (v4.2 커머스형 UI)
   추천 계산은 기존 계층을 그대로 쓴다: getRecommendations() → CCEngine(Feature-MLP, 정책 W4).
   이 파일은 화면만 담당한다. 모델·가중치·정책 변경 없음.
   v4.2 추가: 카드에서 발생한 조회·저장·담기 이벤트에 request_id·rank·surface를 붙여
   「어떤 추천 목록의 몇 번째 카드」에서 행동했는지 연결한다(CTR·탐색 칸 반응률 계산용).
   ============================================================ */
(function(){
  var ITEMS=window.CATALOG.items, R=window.CC_RECO, B=R.BY, St=window.CCState;
  var $=function(s){return document.querySelector(s);};
  var KRW=14.5, BUDGETS=[5000,10000,20000]; function BUDGET_(){return S().budget||10000;} /* v5.1: 가상 예산은 설문으로 받지 않고 10,000엔(≈145,000원, 체험 혜택 할인가 중앙값의 약 3배)으로 고정. 리포트의 「다른 예산으로 다시 해 보기」에서만 바꾼다. 2012년 환율 근사(100엔≈1,450원) */
  var ART={'음식':'food','호텔·료칸':'hotel','택배·배송':'delivery','헤어 살롱':'hair','릴랙세이션':'relax','네일·아이':'nail','에스테':'esthe','레슨':'lesson','레저':'leisure','건강·의료':'health','기타':'etc'};
  var GENRES=Object.keys(ART).filter(function(g){return ITEMS.some(function(c){return c.genre===g;});})
    .sort(function(a,b){return cnt(b)-cnt(a);});
  function cnt(g){return ITEMS.filter(function(c){return c.genre===g;}).length;}
  function G(g){return window.CC_GL?window.CC_GL(g):g;}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];});}
  function won(n){return (Math.round(n*KRW/100)*100).toLocaleString()+'원';}
  /* v6.1 쿠폰 이름: 「지역 + 업종 + 정가(원) + 이용권」. 정가만큼 쓰는 쿠폰이라는 뜻이 이름에서 보이게 한다(택배는 「상품 ○원 상당」) */
  function man(n){var v=Math.round(n*KRW/1000)*1000,m=Math.floor(v/10000),t=Math.round((v%10000)/1000);return (m?m+'만':'')+(t?(m?' ':'')+t+'천':'')+'원';}
  var CAPN={'기타':'생활 서비스','통신 강좌':'온라인 강좌'};
  function place(c){return c.region==='전국 배송'?'온라인 쇼핑':c.region_kr+' '+(CAPN[c.capsule]||c.capsule);}   /* 택배형 쿠폰은 화면에서 「온라인 쇼핑」 */
  window.CATALOG.items.forEach(function(c){c.title=place(c)+' '+man(c.price)+' 이용권';});
  function useHow(c){return won(c.disc)+'에 사면 '+place(c)+'에서 '+won(c.price)+'만큼 쓸 수 있어요.';}
  function hsh(id){var h=0;for(var i=0;i<id.length;i++)h=(h*31+id.charCodeAt(i))|0;return Math.abs(h);}
  /* v4.5.1: 같은 카테고리라도 카드 그림이 겹치지 않게 변형을 늘림(쿠폰 ID로 고정 배정). 호텔은 세부 유형(료칸·민박 vs 호텔)에 맞춤 */
  var VAR={food:['food','food2','food3','food4','food5','food6'],delivery:['delivery','delivery2','delivery3','delivery4','delivery5'],hair:['hair','hair2'],relax:['relax','relax2'],nail:['nail','nail2']};
  var LAST={}, USED={}; /* 화면 영역(surface)마다 같은 그림이 겹치지 않게: 영역 안에서 아직 안 쓴 변형부터 배정, 다 쓰면 다시 순환. render()마다 초기화 */
  function art(c,h,area){var a=ART[c.genre]||'etc',v;if(a==='hotel'){v=/료칸|민박/.test(c.capsule||'')?['hotel2','hotel4']:['hotel','hotel3'];}else{v=VAR[a]||[a];}
    if(!area)return LAST[c.id]||v[h%v.length];var u=USED[area]||(USED[area]={});if(u[c.id])return u[c.id];
    var taken=function(x){return Object.keys(u).some(function(k){return u[k]===x;});};
    var pick=(LAST[c.id]&&!taken(LAST[c.id]))?LAST[c.id]:null; /* 이전에 보여 준 그림을 우선 유지해 화면이 바뀌어도 같은 쿠폰은 같은 그림 */
    for(var i=0;!pick&&i<v.length;i++){var cand=v[(h+i)%v.length];if(!taken(cand))pick=cand;}
    pick=pick||LAST[c.id]||v[h%v.length]; u[c.id]=pick; if(!LAST[c.id])LAST[c.id]=pick; return pick;}
  function img(c,area){var h=hsh(c.id);return '<img src="assets/img/genre/'+art(c,h,area)+'.svg" alt="" loading="lazy" style="filter:hue-rotate('+((h%25)-12)+'deg) saturate('+(0.9+(h%20)/100)+');object-position:'+(30+h%40)+'% 50%">';}
  function S(){return St.get();}
  function spent(){return S().cart.reduce(function(s,id){return s+B[id].disc;},0);}
  function left(){return BUDGET_()-spent();}

  /* ---------- 추천 계산 (행동이 바뀔 때만 다시 계산: W4 탐색 칸이 렌더마다 바뀌지 않도록) ---------- */
  function webEvents(){return S().events.filter(function(e){return e.source==='web';});}
  function behaviorKey(){var s=S();return JSON.stringify([s.survey,webEvents().filter(function(e){return e.event_type==='view'||e.event_type==='save'||e.event_type==='unsave';}).length,s.saved]);}
  var cache={};
  function refIds(){return S().saved.concat(webEvents().filter(function(x){return x.event_type==='view';}).map(function(x){return x.coupon_id;}).reverse()).filter(function(v,i,a){return a.indexOf(v)===i;}).slice(0,3);}
  function recs(key,k){
    var bkey=behaviorKey(); if(cache._k!==bkey) cache={_k:bkey}; var bk=key+'|'+(k||5); if(cache[bk]) return cache[bk];
    var s=S(), r=getRecommendations({method_key:key,survey:s.survey,events:webEvents(),saved:s.saved,ref_ids:refIds(),k:k||5});
    r.request_id='req-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
    cache[bk]=r; return r;
  }
  var fullCache={};
  function ranked(){var bk=behaviorKey(); if(fullCache.k===bk) return fullCache.v;
    var s=S(),v;try{v=getRecommendations({method_key:'discover',survey:s.survey,events:webEvents(),saved:s.saved,k:ITEMS.length,full:true}).items.map(function(i){return i.coupon_id;});}catch(e){v=ITEMS.slice().sort(function(a,b){return b.pop-a.pop;}).map(function(c){return c.id;});}
    fullCache={k:bk,v:v}; return v;}
  function seenList(){var seen=[];webEvents().slice().reverse().forEach(function(e){if((e.event_type==='view'||e.event_type==='save')&&seen.indexOf(e.coupon_id)<0)seen.push(e.coupon_id);});return seen;}

  /* ---------- 노출 기록 (v4.2.1) ----------
     같은 목록(key)의 Top-k가 직전 노출과 같으면 직전 request_id를 그대로 쓰고 노출을 다시 기록하지 않는다.
     목록이 바뀌면 새 request_id로 노출을 1회 기록한다. 화면에 실제로 보인 목록만 기록한다. */
  function ensureExposure(key,r){
    var ids=r.items.map(function(i){return i.coupon_id;}), shown=Object.assign({},S().shown||{}), st=shown[key];
    var bk=behaviorKey();
    /* 재렌더링·화면 이동(행동 변화 없음, 같은 목록) → 기존 request_id 유지.
       행동이 바뀌어 다시 계산했으면 목록이 같아도 점수·비중이 달라질 수 있으므로 새 추천 결과로 기록 */
    if(st&&st.bk===bk&&JSON.stringify(st.ids)===JSON.stringify(ids)){r.request_id=st.rid;return {changed:false,prev:st.prev};}
    St.exposure(key,r.items,r.mode||null,{request_id:r.request_id,model_version:r.model_version||null,policy:r.policy||null,T:r.T});
    var listChanged=!st||JSON.stringify(st.ids)!==JSON.stringify(ids);
    shown[key]={ids:ids,rid:r.request_id,bk:bk,prev:listChanged?(st?st.ids:null):(st?st.prev:null)}; St.set({shown:shown});
    return {changed:!!st&&listChanged,prev:shown[key].prev};
  }
  /* 화면 표시용 비중: 반올림 합이 정확히 100이 되도록 최대 나머지 방식 */
  function pct100(shares){var raw=shares.map(function(x){return (x||0)*100;}),fl=raw.map(Math.floor),left=100-fl.reduce(function(a,b){return a+b;},0);
    raw.map(function(v,i){return [v-fl[i],i];}).sort(function(a,b){return b[0]-a[0];}).slice(0,Math.max(0,left)).forEach(function(x){fl[x[1]]++;});return fl;}

  /* v4.5.1: 판매·사용 기간을 과거 날짜 대신 체험 시점(카탈로그 스냅샷 = 「지금」) 기준 남은 기간으로 보여 준다 */
  var NOW=new Date(String(window.CATALOG.snapshot||'2012-06-18 12:00').replace(' ','T'));
  function dd(s){return new Date(String(s).replace(' ','T'));}
  function daysLeft(c){return Math.max(0,Math.round((dd(c.dispEnd)-NOW)/864e5));}
  function leftChip(c){var d=daysLeft(c),open=dd(c.dispFrom).getTime()===NOW.getTime();return '<span class="dl'+(d<=1?' urgent':'')+'">'+(open?'오늘 오픈 · ':'')+(d<=1?'내일 마감':d+'일 남음')+'</span>';}
  function saleText(c){var d=daysLeft(c),open=dd(c.dispFrom).getTime()===NOW.getTime();
    return (open?'오늘 오픈 · ':'')+'<b>'+(d<=1?'내일 마감':d+'일 남음')+'</b>';}
  function useText(c){if(!c.vFrom)return '-';var a=Math.round((dd(c.vFrom)-dd(c.dispEnd))/864e5),len=Math.round((dd(c.vEnd)-dd(c.vFrom))/864e5)+1;
    return '판매 마감 '+(a<=1?'다음 날':a+'일 뒤')+'부터 '+len+'일';}

  /* ---------- 카드 ---------- */
  function mv(id,rank,prev){if(!prev||!prev.length)return '';var i=prev.indexOf(id);if(i<0)return '<span class="mv nw">NEW</span>';var d=(i+1)-rank;
    return d>0?'<span class="mv up">▲'+d+'</span>':(d<0?'<span class="mv dn">▼'+(-d)+'</span>':'');}
  /* ctx: {surface, rid, rank, share, explore, prev, mini} */
  function card(id,ctx){
    var c=B[id]; if(!c) return ''; ctx=ctx||{};
    var saved=S().saved.indexOf(id)>=0, inC=S().cart.indexOf(id)>=0, over=!inC&&c.disc>left();
    var data=' data-id="'+id+'" data-surface="'+esc(ctx.surface||'')+'"'+(ctx.rid?' data-rid="'+ctx.rid+'" data-rank="'+ctx.rank+'"':'');
    var lab=ctx.surface==='ai_top5'?(ctx.explore?'<span class="ex">탐색 추천</span>':'AI 맞춤 추천'):'';
    return '<article class="pc'+(ctx.mini?' mini':'')+'"'+data+' data-open="1">'+
      '<div class="ph">'+img(c,ctx.surface||'')+(ctx.rank&&ctx.surface==='ai_top5'?'<span class="rk">'+ctx.rank+'</span>':'')+(ctx.hint?'<span class="taphint">눌러서 추천 이유 보기</span>':'')+(ctx.seen?'<span class="seenb">본 혜택</span>':mv(id,ctx.rank,ctx.prev))+
      '<button class="heart" type="button" data-heart="1" aria-pressed="'+saved+'" aria-label="관심 혜택 '+(saved?'해제':'저장')+'">'+(saved?'♥':'♡')+'</button>'+leftChip(c)+'</div>'+
      '<div class="cat">'+esc(G(c.genre))+(lab?' · '+lab:'')+'</div>'+
      '<h3>'+esc(c.title)+'</h3>'+
      '<div class="pr"><span class="rt">'+c.rate+'%</span><span class="won">'+won(c.disc)+'</span><s>'+won(c.price)+'</s></div>'+
      (ctx.pct!==undefined?'<div class="share" title="보이는 5개 안에서의 상대 점수예요. 구매 확률은 아니에요."><span>추천 비중 '+(ctx.pct===0?'1% 미만':ctx.pct+'%')+'</span><span class="b"><i style="width:'+Math.max(3,ctx.pct)+'%"></i></span></div>':'')+
      (ctx.surface==='ai_top5'&&!ctx.mini?'<span class="seewhy">추천 이유 보기 ›</span>':'')+
      (ctx.mini?'':'<button class="add'+(inC?' on':'')+'" type="button" data-cart="1"'+(over?' disabled':'')+'>'+(inC?'장바구니 담김 ✓':(over?'예산 초과':'장바구니 담기'))+'</button>')+
      '</article>';
  }

  /* ---------- 상단 지갑 바 ---------- */
  function wallet(){
    var v=S().view||'home', l=left();
    function b(k,t,n){return '<button type="button" data-nav="'+k+'" aria-current="'+(v===k)+'">'+t+(n?'<span class="n">'+n+'</span>':'')+'</button>';}
    return '<div class="wallet"><div><div class="lbl">나의 남은 가상 예산</div><div class="amt">'+won(l)+'</div></div>'+
      '<div class="meter" aria-label="예산 사용률"><i style="width:'+Math.min(100,100*spent()/BUDGET_())+'%"></i></div>'+
      '<nav aria-label="체험 메뉴">'+b('home','추천 홈')+b('saved','관심 혜택',S().saved.length)+b('cart','장바구니',S().cart.length)+b('report','리포트')+'<button type="button" class="howbtn" data-tut="1" aria-label="이용 방법 보기">?</button></nav></div>';
  }

  /* ---------- 온보딩(설문) ---------- */
  function onboarding(){
    var sv=S().survey||{genres:[],price:'any',rate:'any',region:'any',priority:'category'};
    function radios(n,list,cur){return '<div class="opts">'+list.map(function(o){return '<label class="opt"><input type="radio" name="'+n+'" value="'+esc(o[0])+'"'+(cur===o[0]?' checked':'')+'><span>'+esc(o[1])+'</span></label>';}).join('')+'</div>';}
    var mos=['food','hotel','relax','nail','leisure','delivery'].map(function(k){return '<img src="assets/img/genre/'+k+'.svg" alt="">';}).join('');
    $('#app').innerHTML='<section class="onb"><div class="vis"><div><p class="eyebrow" style="color:var(--accent)">COUPON COMPASS</p><h1>나에게 맞는 혜택을 <em>발견</em>하고,<br>나의 소비를 <em>이해</em>하다.</h1></div>'+
      '<div class="mos">'+mos+'</div><p>실제 결제 없이 가상 예산 '+won(10000)+' 안에서 마음에 드는 혜택을 골라 봐요.</p></div>'+
      '<form id="f"><div><h2>몇 가지만 알려 주세요</h2><p class="sub">첫 추천의 출발점이에요. 이후에는 둘러보고 저장한 행동이 함께 반영돼요. 모두 건너뛰어도 돼요.</p></div>'+
      '<fieldset><legend>관심 분야 (여러 개 선택 가능)</legend><div class="opts">'+GENRES.filter(function(g){return g!=='기타';}).map(function(g){return '<label class="opt"><input type="checkbox" name="g" value="'+esc(g)+'"'+(sv.genres.indexOf(g)>=0?' checked':'')+'><span>'+esc(G(g))+'</span></label>';}).join('')+'</div></fieldset>'+
      '<fieldset><legend>주로 이용하는 지역</legend>'+radios('region',[['any','상관없음']].concat(R.REGIONS.map(function(r){return [r,r];})),sv.region||'any')+'</fieldset>'+
      '<fieldset><legend>선호 가격대 (할인가)</legend>'+radios('price',[['any','상관없음'],['low','~'+won(R.P1)],['mid',won(R.P1)+' ~ '+won(R.P2)],['high',won(R.P2)+' ~']],sv.price)+'</fieldset>'+
      '<fieldset><legend>최소 할인율</legend>'+radios('rate',[['any','상관없음'],['30','30%↑'],['50','50%↑'],['60','60%↑']],sv.rate)+'<p class="hint">조건에 안 맞는 혜택을 빼지는 않고, 맞는 혜택을 더 위로 올려요.</p></fieldset>'+
      '<fieldset><legend>가장 중요한 기준</legend>'+radios('priority',[['category','관심 분야'],['price','낮은 가격'],['discount','큰 할인율']],sv.priority)+'<p class="hint">리포트에서 「말한 기준」과 실제 선택을 비교할 때 써요.</p></fieldset>'+
      '<div class="acts"><button class="btn ghost" type="button" id="skip">건너뛰기</button><button class="btn primary" type="submit">맞춤 혜택 보기 →</button></div></form></section>';
    $('#f').onsubmit=function(e){e.preventDefault();var f=e.target,val=function(n){var x=f.querySelector('input[name="'+n+'"]:checked');return x?x.value:'any';};
      start({genres:Array.from(f.querySelectorAll('input[name=g]:checked')).map(function(x){return x.value;}),price:val('price'),rate:val('rate'),region:val('region'),priority:val('priority')},S().nextBudget||10000);};
    $('#skip').onclick=function(){start(null,S().nextBudget||10000);};
  }
  function resetUI(){ui={genre:'all',sort:'rec',more:24,method:'popular',toast:null,methodOpen:false,hold:null};}
  function start(sv,budget){
    St.reset(); cache={}; fullCache={}; resetUI();
    St.set({survey:sv,onboarded:true,view:'home',baseline:null,budget:budget||10000}); /* 기준선은 실제 첫 노출 목록으로 저장(home) */
    render(); window.scrollTo({top:0});
    var seen=false; try{seen=localStorage.getItem('cc_tut_v1')==='1';}catch(e){}
    if(!seen) tutorial();
  }
  /* ---------- v6.1 이용 방법: 설문 직후 한 번(지갑 바 「?」로 다시 보기)
     실제 첫 추천 1위 쿠폰과 실제 화면 요소(지갑 바·쿠폰 카드·상세)로 3단계를 보여 준다. 세.모.쿠처럼 ①→③ 순서로 선명해지고 설명이 남는다. */
  var tutTimers=[];
  function tutorial(){
    var r; try{r=recs('discover');}catch(e){r=recs('popular');}
    var it=r.items[0], id=it.coupon_id, c=B[id], sh=SHOWN[r.request_id]&&SHOWN[r.request_id][id], reason=(sh&&sh.reason)||it.reason||'';
    var inert=function(h){return h.replace(/ data-(id|open|surface|rid|rank|heart|cart)="[^"]*"/g,'');};
    var w0='<div class="tw"><div><div class="lbl">나의 남은 가상 예산</div><div class="amt">'+won(BUDGET_())+'</div></div><span class="tw-cart">장바구니</span></div>';
    var p1=w0+'<div class="tpc">'+inert(card(id,{surface:'tutorial'}))+'</div>';
    var p2='<div class="tdet"><div class="tdet-ph">'+img(c)+'</div><p class="sub">'+esc(G(c.genre))+'</p><h4>'+esc(c.title)+'</h4>'+
      '<div class="pr"><span class="rt">'+c.rate+'%</span><span class="won">'+won(c.disc)+'</span><s>'+won(c.price)+'</s></div>'+
      (reason?'<div class="reason2 tpulse"><b>추천 이유</b> · '+esc(reason)+'</div>':'')+'</div>';
    var p3='<div class="tcal"><p class="tc-n">'+esc(c.title)+'</p><span>정가</span><b class="g">'+won(c.price)+'</b><span>구매 가격 ('+c.rate+'% 할인)</span><b class="a">'+won(c.disc)+'</b><i>↓</i>'+
      '<div class="tc-use"><b>'+won(c.price)+'</b><span>'+esc(place(c))+'에서 사용</span></div></div>';
    var st=[[p1,'① 내 예산으로 담기','가상 예산 '+won(BUDGET_())+' 안에서 마음에 드는 쿠폰을 장바구니에 담아요. 남은 예산은 위쪽에 계속 보여요.'],
      [p2,'② 쿠폰 눌러 보기','쿠폰을 누르면 추천 이유와 자세한 내용이 나와요. 둘러보고 ♡ 저장할수록 추천이 나에게 맞춰 바뀌어요.'],
      [p3,'③ 쿠폰 이해하기','쿠폰은 할인가로 사서 정가만큼 쓰는 이용권이에요. 이 쿠폰은 '+won(c.disc)+'에 사서 '+place(c)+'에서 '+won(c.price)+'만큼 써요.']];
    $('#modal').innerHTML='<div class="tut"><div class="tut-h"><h2 id="mt">이렇게 이용해요</h2><button class="btn" type="button" id="tutre">다시 보기</button></div>'+
      '<div class="tut-steps">'+st.map(function(x){return '<figure class="ph-cell tut-cell"><div class="phone"><i class="ph-notch"></i><div class="ph-scr">'+x[0]+'</div></div><figcaption><b>'+x[1]+'</b><span>'+x[2]+'</span></figcaption></figure>';}).join('')+'</div>'+
      '<p class="tut-end"><b>마음에 드는 쿠폰을 자유롭게 골라 보세요.</b><br>고른 쿠폰을 확정하면 나의 소비 성향 리포트를 받아요.</p>'+
      '<button class="btn primary tut-go" type="button" id="tutgo">혜택 탐색 시작하기</button><p class="tut-note">가상 예산이라 실제 결제는 없어요.</p></div>'+
      '<button class="btn x" type="button" id="mc" aria-label="닫기">✕</button>';
    $('#modal').classList.add('is-tut'); $('#ov').hidden=false;
    function play(){tutTimers.forEach(clearTimeout);tutTimers=[];var cells=[].slice.call(document.querySelectorAll('.tut-cell'));
      if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches){cells.forEach(function(x){x.classList.add('on');});return;}
      cells.forEach(function(x){x.classList.remove('on');});
      cells.forEach(function(x,i){tutTimers.push(setTimeout(function(){x.classList.add('on');var sc=x.parentNode;if(sc.scrollWidth>sc.clientWidth+4&&sc.scrollTo)sc.scrollTo({left:x.offsetLeft-sc.offsetLeft-12,behavior:'smooth'});},250+i*900));});}
    play();
    function done(){tutTimers.forEach(clearTimeout);try{localStorage.setItem('cc_tut_v1','1');}catch(e){} $('#modal').classList.remove('is-tut'); $('#ov').hidden=true;}
    $('#tutgo').onclick=done; $('#mc').onclick=done; $('#tutre').onclick=play; try{$('#tutgo').focus({preventScroll:true});}catch(e){}
  }

  /* ---------- 추천 홈 ---------- */
  var ui={genre:'all',sort:'rec',more:24,method:'popular',toast:null};
  function home(){
    /* v6.1: 추천 5칸은 사용자가 「새 추천 보기」를 누르거나 다른 탭에 다녀올 때만 바꾼다(쿠폰을 눌러 본 직후 카드가 사라지지 않게).
       그사이 둘러본 내용은 기록되고, 새로 계산할 추천이 생기면 위쪽 띠로 알린다. 노출 기록은 실제로 보인 목록 기준 그대로 */
    var r, failed=false, ex, pending=false;
    if(ui.hold){r=ui.hold.r;failed=ui.hold.failed;ex={changed:false,prev:ui.hold.prev};pending=ui.hold.bk!==behaviorKey();}
    else{
      try{r=recs('discover');}catch(err){failed=true;r=recs('popular');r.mode='fallback_popular';} /* 모델 계산 실패 시 인기 기반 대체 */
      ex=ensureExposure(failed?'fallback_popular':'discover',r); ui.hold={r:r,failed:failed,prev:ex.prev,bk:behaviorKey()};
    }
    var prev=ex.prev, s=S(), seenNow=seenList();
    SHOWN[r.request_id]={}; r.items.forEach(function(it){SHOWN[r.request_id][it.coupon_id]={reason:it.reason||'',fact:it.fact||''};}); /* v4.5.2: 화면에 보인 추천과 그 이유를 같은 요청 단위로 보존 */
    if(ex.changed) ui.toast='방금 본 혜택을 반영해 추천을 다시 계산했어요';
    if(!s.baseline) St.set({baseline:r.items.map(function(i){return i.coupon_id;})});
    var pcts=pct100(r.items.map(function(i){return i.display_share;}));
    var nb=r.n_behavior, sub=failed?'추천 모델을 불러오지 못해 인기순으로 대신 보여 드려요.':r.mode==='k0_blend'?(s.survey?'설문 응답으로 시작한 추천이에요. 둘러본 뒤 「새 추천 보기」를 누르면 나에게 맞춰 바뀌어요.':'아직 정보가 없어 인기 혜택과 비슷한 유형으로 시작했어요.'):'최근 조회·저장 '+nb+'건을 반영했어요. 이미 본 혜택은 아래 「최근 본 혜택」에 모았어요.';
    var top='<section style="display:grid;gap:14px"><div class="sh"><div><h2>'+(failed?'지금 인기 있는 혜택':'지금 나에게 추천하는 혜택')+'</h2><p class="sub">'+sub+'</p></div><span class="tag">'+(failed?'인기순 대체 추천':'AI 맞춤 추천')+'</span></div>'+
      (ui.toast?'<div class="toast"><b>●</b>'+esc(ui.toast)+' <span style="opacity:.7">(NEW·▲ 표시)</span></div>':'')+
      (pending&&!failed?'<div class="refresh"><span><b>둘러본 내용을 반영한 새 추천이 준비됐어요</b><br><span class="muted">지금 보이는 추천은 그대로 두었어요.</span></span><button class="btn" type="button" data-refresh="1">새 추천 보기</button></div>':'')+
      '<div class="pgrid top5">'+r.items.map(function(it,i){return card(it.coupon_id,{surface:'ai_top5',rid:r.request_id,rank:it.rank,pct:failed?undefined:pcts[i],explore:it.is_explore,prev:prev,hint:i===0&&!S().openedDetail,seen:seenNow.indexOf(it.coupon_id)>=0});}).join('')+'</div>'+
      '<p class="foot">* 추천 비중은 보이는 5개 안에서의 상대 점수예요(구매 확률 아님). 「탐색 추천」은 상위 4개 밖에서 골라 보여 주는 칸이에요.</p>'+(failed?'':whyPanel(r))+'</section>';
    ui.toast=null;
    var seen=seenList();
    var recent='<section style="display:grid;gap:12px"><div class="sh"><h2>최근 본 혜택</h2></div>'+(seen.length?'<div class="row-scroll">'+seen.slice(0,10).map(function(id){return card(id,{surface:'recent',mini:true});}).join('')+'</div>':'<p class="sub">아직 없어요. 마음에 드는 혜택을 눌러 자세히 보세요.</p>')+'</section>';
    var M={popular:'지금 인기',survey:'내 설문 기준',similar:'비슷한 혜택'};
    var other='<details class="why" id="cmpbox"'+(ui.methodOpen?' open':'')+'><summary>다른 추천 방식과 비교하기 · 인기 · 설문 · 콘텐츠 기반</summary>';
    if(ui.methodOpen){ /* 펼쳤을 때만 계산·노출 기록 */
      var mr=recs(ui.method); ensureExposure('method_'+ui.method,mr);
      other+='<div class="in"><p class="muted" style="margin:0">수업에서 다룬 기준 추천(인기·규칙·콘텐츠 기반)이에요. 위 AI 맞춤 추천과 어떻게 다른지 비교해 보세요.</p>'+
        '<div class="seg" role="tablist">'+Object.keys(M).map(function(k){return '<button role="tab" type="button" data-method="'+k+'" aria-selected="'+(k===ui.method)+'">'+M[k]+'</button>';}).join('')+'</div>'+
        (mr.fallback_used?'<p class="sub">'+(ui.method==='survey'?'설문을 건너뛰어 인기순으로 대신 보여 드려요.':'아직 본 혜택이 없어 인기순으로 대신 보여 드려요.')+'</p>':'')+
        '<div class="row-scroll">'+mr.items.map(function(it){return card(it.coupon_id,{surface:'method_'+ui.method,rid:mr.request_id,rank:it.rank,mini:true});}).join('')+'</div></div>';
    }
    other+='</details>';
    /* v4.2.2 관심 장르 더 보기: 같은 장르를 2번 이상 본 경우, AI 전체 순위에서 그 장르만 골라 별도 줄로 보여 준다(Top-5·정책 불변) */
    var gc={}, gu={}; webEvents().filter(function(e){return e.event_type==='view';}).map(function(e){return e.coupon_id;}).concat(S().saved).forEach(function(id){if(gu[id]||!B[id])return;gu[id]=1;var g=B[id].genre;gc[g]=(gc[g]||0)+1;}); /* 고유 쿠폰 기준, 저장 해제분 제외 */
    var tg=Object.keys(gc).sort(function(a,b){return gc[b]-gc[a];})[0], more='';
    if(tg&&gc[tg]>=2){var seenIds=seenList(), topIds=r.items.map(function(i){return i.coupon_id;});
      var gl=ranked().filter(function(id){return B[id].genre===tg&&seenIds.indexOf(id)<0&&topIds.indexOf(id)<0;}).slice(0,8);
      if(gl.length){var gr={request_id:'req-'+Date.now().toString(36)+'-g',items:gl.map(function(id,i){return {coupon_id:id,rank:i+1};}),mode:'genre_more'};ensureExposure('genre_more_'+tg,gr);
        more='<section style="display:grid;gap:12px"><div class="sh"><div><h2>「'+esc(G(tg))+'」 혜택 더 보기</h2><p class="sub">최근 「'+esc(G(tg))+'」 혜택 '+gc[tg]+'개를 살펴보셨어요. AI 전체 순위에서 이 분야만 골라 보여 드려요(위 Top-5와 별도).</p></div></div>'+
          '<div class="row-scroll">'+gl.map(function(id,i){return card(id,{surface:'genre_more',rid:gr.request_id,rank:i+1,mini:true});}).join('')+'</div></section>';}
      else more='<section class="empty" style="text-align:left">「'+esc(G(tg))+'」 혜택은 모두 살펴보셨어요('+cnt(tg)+'개). 아래 「최근 본 혜택」에서 다시 비교하거나, 다른 분야도 둘러보세요.</section>';}
    var rk=ranked(), list=rk.filter(function(id){return ui.genre==='all'||B[id].genre===ui.genre;});
    if(ui.sort==='rate') list=list.slice().sort(function(a,b){return B[b].rate-B[a].rate;});
    if(ui.sort==='price') list=list.slice().sort(function(a,b){return B[a].disc-B[b].disc;});
    if(ui.sort==='pop') list=list.slice().sort(function(a,b){return B[b].pop-B[a].pop;});
    var all='<section style="display:grid;gap:14px" id="all"><div class="sh"><div><h2>전체 혜택 탐색</h2><p class="sub">체험 혜택 '+ITEMS.length+'개</p></div>'+
      '<select class="sel" id="sort" aria-label="정렬"><option value="rec">AI 추천순</option><option value="pop">인기순</option><option value="rate">할인율순</option><option value="price">낮은 가격순</option></select></div>'+
      '<div class="chips2">'+['all'].concat(GENRES).map(function(g){return '<button type="button" class="chip2" data-genre="'+esc(g)+'" aria-pressed="'+(ui.genre===g)+'">'+(g==='all'?'전체':esc(G(g)))+' <span class="muted" style="font-size:11px">'+(g==='all'?ITEMS.length:cnt(g))+'</span></button>';}).join('')+'</div>'+
      '<div class="pgrid">'+list.slice(0,ui.more).map(function(id){return card(id,{surface:'browse'});}).join('')+'</div>'+
      (list.length>ui.more?'<div style="text-align:center"><button class="btn" type="button" id="more">더 보기 ('+(list.length-ui.more)+')</button></div>':'')+'</section>';
    $('#app').innerHTML=wallet()+top+more+recent+all+other;
    var cb=$('#cmpbox'); if(cb) cb.addEventListener('toggle',function(){if(ui.methodOpen!==cb.open){ui.methodOpen=cb.open;render(true);}});
    $('#sort').value=ui.sort; $('#sort').onchange=function(){ui.sort=this.value;render(true);};
    var mb=$('#more'); if(mb) mb.onclick=function(){ui.more+=24;render(true);};
  }
  /* v5.1 「왜 이 혜택들인가요?」: 공통 이유 한 줄 → 카드별 태그 → (행동이 있을 때만) 처음 추천과 비교 → 계산 방식은 접어서 쉬운 말로 */
  var RTAG={profile:'내 관심 조건과 비슷',region:'이용 지역',popular:'많이 찾는 혜택',price:'할인·가격',mixed:'여러 조건'};
  function whyPanel(r){
    var base=S().baseline||[], now=r.items.map(function(i){return i.coupon_id;}), nb=r.n_behavior||0;
    var cnt={}; r.items.forEach(function(i){if(!i.is_explore){var k=i.reason_code||'mixed';cnt[k]=(cnt[k]||0)+1;}});
    var top=Object.keys(cnt).sort(function(a,b){return cnt[b]-cnt[a];})[0]||'mixed';
    var SUM={profile:nb?'최근 둘러보고 저장한 혜택과 분야·가격·할인 조건이 비슷한 혜택을 주로 골랐어요.':(S().survey?'설문에서 고른 조건과 잘 맞는 혜택을 주로 골랐어요.':'많은 사람이 찾는 혜택과 조건이 비슷한 혜택으로 시작했어요.'),
      region:'선택한 이용 지역에서 쓸 수 있는 혜택을 주로 골랐어요.',popular:'많은 사람이 찾거나 새로 올라온 혜택을 주로 골랐어요.',price:'할인율과 가격 조건이 좋은 혜택을 주로 골랐어요.',mixed:'여러 조건이 고르게 맞는 혜택을 골랐어요.'};
    var list='<ul class="whyl">'+r.items.map(function(i){return '<li><b>'+i.rank+'. '+esc(B[i.coupon_id].title)+'</b> <span class="rtag'+(i.is_explore?' ex':'')+'">'+(i.is_explore?'탐색 추천':esc(RTAG[i.reason_code]||'여러 조건'))+'</span><br><span class="muted">'+esc(i.reason)+(i.fact?' · '+esc(i.fact):'')+'</span></li>';}).join('')+'</ul>';
    var change='';
    if(nb>0&&base.length){
      var added=now.filter(function(id){return base.indexOf(id)<0;}).length;
      change='<div class="chg"><b>처음 추천과 비교</b><p class="muted" style="margin:2px 0 8px">'+(added?'조회·저장 '+nb+'건을 반영해 '+added+'개가 새로 들어왔어요.':'조회·저장 '+nb+'건을 반영했지만 추천 혜택은 그대로예요. 순서만 바뀌었을 수 있어요.')+'</p><ol>'+
        now.map(function(id,j){var i=base.indexOf(id),tag=i<0?'<span class="mv nw">NEW</span>':((i-j)>0?'<span class="mv up">▲'+(i-j)+'</span>':((i-j)<0?'<span class="mv dn">▼'+(j-i)+'</span>':''));return '<li>'+esc(B[id].title)+' '+tag+'</li>';}).join('')+'</ol></div>';
    }
    return '<details class="why"><summary>왜 이 혜택들인가요?</summary><div class="in">'+
      '<p class="why1">'+esc(SUM[top])+'</p><p class="muted" style="margin:-4px 0 8px;font-size:13px">다양한 분야를 보여 드리려고 같은 분야는 5칸 중 2칸까지만 넣어요. 카드마다 적은 이유는 AI(MLP) 점수에 가장 크게 기여한 조건이고, 최종 순서에는 관심 분야 결합·분야 상한·탐색 칸도 함께 적용돼요.</p>'+(r.mode==='k0_blend'?'<p class="muted" style="margin:-4px 0 8px;font-size:13px">'+(((S().survey||{}).genres||[]).length?'아직 둘러본 기록이 없어서, 설문에서 고른 관심 분야를 AI 점수에 반영해 시작했어요.':'아직 둘러본 기록이 없어서, AI 점수에 많이 찾는 혜택 정보를 함께 반영해 시작했어요.')+' 둘러본 뒤 새 추천을 받으면 내 행동 중심으로 바뀌어요.</p>':'')+list+change+
      '<details class="why sub2"><summary>추천은 어떻게 계산하나요?</summary><div class="in"><p class="muted" style="margin:0">미리 학습해 둔 AI 모델에 지금까지의 설문과 행동을 넣어 점수를 다시 매겨요. 모델을 새로 학습하지는 않아요. 다양한 분야를 보여 드리려고 같은 분야는 5칸 중 2칸까지만 넣고, 다섯 번째 칸은 평소와 다른 혜택을 확률적으로 골라 보여 줘요.</p>'+
      '<p class="muted" style="margin:6px 0 0">카드마다 붙은 이유는 정보를 하나씩 빼 봤을 때 점수가 가장 많이 떨어지는 항목이에요. 점수가 왜 높은지를 보여 줄 뿐, 실제로 살 이유를 뜻하지는 않아요.</p></div></details></div></details>';
  }

  /* ---------- 관심 혜택 ---------- */
  function savedView(){
    var ids=S().saved.slice().reverse();
    $('#app').innerHTML=wallet()+'<section style="display:grid;gap:14px"><div class="sh"><div><h2>관심 혜택</h2><p class="sub">저장한 혜택은 AI 추천에 반영돼요.</p></div></div>'+
      (ids.length?'<div class="pgrid">'+ids.map(function(id){return card(id,{surface:'saved'});}).join('')+'</div>':'<div class="empty">아직 저장한 혜택이 없어요. 카드의 ♡를 눌러 보세요.<br><br><button class="btn primary" type="button" data-nav="home">추천 보러 가기</button></div>')+'</section>';
  }

  /* ---------- 장바구니(모의구매) ---------- */
  function cartView(){
    var s=S(), ids=s.cart, used=spent();
    var items=ids.length?'<div class="list2">'+ids.map(function(id){var c=B[id];return '<div class="li2" data-id="'+id+'" data-surface="cart">'+img(c)+'<div><div class="sub">'+esc(G(c.genre))+' · '+esc(c.region)+'</div><h3>'+esc(c.title)+'</h3><div class="pc"><div class="pr"><span class="rt">'+c.rate+'%</span><span class="won">'+won(c.disc)+'</span><s>'+won(c.price)+'</s></div></div></div><button class="btn" type="button" data-uncart="'+id+'" aria-label="빼기">빼기</button></div>';}).join('')+'</div>'
      :'<div class="empty">장바구니가 비어 있어요.<br><br><button class="btn primary" type="button" data-nav="home">혜택 고르러 가기</button></div>';
    var rest=BUDGET_()-used, cheap=ITEMS.filter(function(c){return ids.indexOf(c.id)<0&&c.disc<=rest;}).length;
    var hint2=ids.length&&ids.length<3?'<p class="hint">3개 이상 고르면 나의 소비 유형을 알려 드려요(지금 '+ids.length+'개).</p>':'';
    if(ids.length&&cheap) hint2+='<p class="hint">남은 예산 '+won(rest)+'으로 담을 수 있는 혜택이 '+cheap+'개 더 있어요.</p>';
    $('#app').innerHTML=wallet()+'<section style="display:grid;gap:14px"><div><h2>장바구니 · 모의구매</h2><p class="sub">실제 결제가 아니에요. 확정한 선택은 리포트에만 쓰이고, AI 학습에는 쓰지 않아요.</p></div>'+
      '<div class="cols2"><div>'+items+'</div><aside class="panel"><h3>결제 요약 (가상)</h3><dl class="kv2"><dt>가상 예산</dt><dd>'+won(BUDGET_())+'</dd><dt>선택 금액</dt><dd>'+won(used)+'</dd><dt>남은 예산</dt><dd>'+won(BUDGET_()-used)+'</dd><dt>선택 혜택</dt><dd>'+ids.length+'건</dd><dt>평균 할인율</dt><dd>'+(ids.length?Math.round(ids.reduce(function(a,id){return a+B[id].rate;},0)/ids.length)+'%':'-')+'</dd></dl>'+
      hint2+'<button class="btn primary" type="button" data-confirm="1"'+(ids.length?'':' disabled')+'>모의구매 확정하고 리포트 보기</button>'+(ids.length?'<button class="btn" type="button" data-nav="home">혜택 더 담으러 가기</button>':'')+(s.confirmed?'<p class="hint">이미 확정한 적이 있어요. 다시 확정하면 바뀐 선택만 추가로 기록돼요.</p>':'')+'</aside></div></section>';
  }

  /* ---------- v6.0 리포트 하단: 나의 취향을 일상에서도 (실제 혜택 예시 · 세상의 모든 쿠폰 Beta) ----------
     사람이 고른 공개 혜택 예시(data/benefits.js)이며 추천 모델 출력이 아니다. 같은 유형 안에서는 설문에서 고른 분야와 맞는 혜택을 먼저 보여 준다.
     클릭은 익명 기록(benefit_click)으로만 남는다. */
  function realBenefits(P){
    var CB=window.CCB; if(!CB||!P.type||(P.provisional&&P.why.nb<2)) return '';
    var key=P.key, T=P.type, sv=(S().survey&&S().survey.genres)||[], two=CB.forType(key,2,sv);
    CB.bind('report',function(){return key;});
    return '<section class="rb-wrap" aria-labelledby="rbh"><div class="rb-head"><h3 id="rbh">나의 취향을 일상에서도 만나보세요</h3><span class="rb-badge">'+esc(T.name)+(P.provisional?' 쪽':'')+'</span></div>'+
      '<p class="lead2">'+esc(CB.data.why[key]||'')+'</p>'+
      '<div class="bgrid">'+two.map(function(b){return CB.card(b,{tag:'mine',nobtn:true});}).join('')+'</div>'+
      '<div class="rb-sites"><b>나에게 맞는 혜택 더 알아보기</b>'+CB.sites('report',6)+'</div>'+
      '<div class="rb-soon"><div style="display:grid;gap:4px"><span class="tag-soon">BETA</span><b>세상의 모든 쿠폰</b><p>흩어진 쿠폰을 한곳에 모아, 매일 내 순서로 골라 드릴 예정이에요.</p></div>'+
      '<a class="btn teal" href="coupons.html?type='+key+'">세상의 모든 쿠폰에서 더 보기 →</a></div>'+
      '<p class="bnote">콘셉트 예시예요. 브랜드와 제휴하지 않았어요.</p></section>';
  }
  /* v6.0 익명 기록: 확정 결과 1행(같은 확정 목록이면 한 번만) + 리포트 조회 */
  function trackResult(rep,P){
    var s=S(); if(!s.confirmed||!P.type) return;
    var sig=(s.confirmedIds||[]).join(',')+'|'+(s.budget||10000); if(s.resultSig===sig) return;
    var buys=(s.events||[]).filter(function(e){return e.event_type==='simulated_purchase';}), at=buys.length?buys[buys.length-1].event_at:new Date().toISOString();
    var TY=window.CC_PERSONA.TYPES, sec=(P.secondary||[]).map(function(t){return Object.keys(TY).filter(function(k){return TY[k].trait===t;})[0];}).filter(Boolean);
    St.set({resultSig:sig,personaKey:P.key,personaProvisional:!!P.provisional});
    St.result({confirmed_at:at,confirmed_ids:(s.confirmedIds||[]).slice(),spent:rep.spent,budget:rep.budget,discount_benefit:rep.discount_benefit,
      persona_key:P.key||null,persona_provisional:!!P.provisional,secondary_keys:sec,
      axes:{rate:P.axes[0].v,price:P.axes[1].v,field:P.axes[2].v,field_kind:s.survey?'outside_survey':'genre_diversity',budget:P.axes[3].v},
      n_explored_unique:rep.nExpUnique,exposure_bias_warning:!!P.bias,persona_rule_version:P.ruleVersion,report_viewed_at:new Date().toISOString()});
    St.track('report_view',null,{surface:'report',props:{persona:P.key,provisional:!!P.provisional}});
  }

  /* ---------- 리포트 ---------- */
  function reportView(){
    var s=S(), rep=buildReport(s), P=rep.persona;
    var gl={}; ['shown','buy','view','save'].forEach(function(k){(rep.cat[k]||[]).forEach(function(d){gl[d.k]=1;});}); (rep.cat.survey||[]).forEach(function(g){gl[g]=1;});
    var sv=rep.cat.survey||[], pk=rep.nBuy?'buy':'view', pkLab=rep.nBuy?'실제 선택(모의구매)':'실제 선택(조회 기준)';
    function p(key,g){var d=(rep.cat[key]||[]).filter(function(x){return x.k===g;})[0];return d?d.p:0;}
    var genres=Object.keys(gl).sort(function(a,b){return (p(pk,b)+p('shown',b)+(sv.indexOf(b)>=0?1/sv.length:0))-(p(pk,a)+p('shown',a)+(sv.indexOf(a)>=0?1/sv.length:0));}).slice(0,6);
    var bars=genres.map(function(g){var a=sv.length&&sv.indexOf(g)>=0?1/sv.length:0,b=p('shown',g),c=p(pk,g);
      function row(v,cls){return '<div><i class="'+cls+'" style="width:'+Math.max(1,Math.round(v*100))+'%"></i><span>'+Math.round(v*100)+'%</span></div>';}
      return '<div class="gb"><span class="nm">'+esc(G(g))+'</span><div class="bs">'+row(a,'c-sv')+row(b,'c-sh')+row(c,'c-pk')+'</div></div>';}).join('');
    var hero;
    if(!P.type){
      hero='<section class="ph-hero empty2"><p class="eyebrow">MY COUPON PERSONALITY</p><h2>아직 나의 소비 유형을 알 수 없어요</h2><p>모의구매를 확정하면 할인·가격·취향·예산 4가지 축으로 나의 혜택 소비 유형을 알려 드려요. 3건 이상 고르면 더 정확해져요.</p><div class="chips2"><button class="btn primary" type="button" data-nav="home">혜택 고르러 가기</button><button class="btn" type="button" data-nav="cart">장바구니 확인</button></div></section>';
    }else{
      var T=P.type, st=P.stats;
      var statRow='<div class="rep-sum"><div class="stat"><b>'+st.rate+'%</b><span>평균 선택 할인율</span></div><div class="stat"><b>'+st.use+'%</b><span>사용한 가상 예산</span></div><div class="stat"><b>'+won(rep.discount_benefit)+'</b><span>정가 대비 할인 혜택 (정가 합계 '+won(rep.discount_benefit+rep.spent)+')</span></div><div class="stat"><b>'+st.n+'개</b><span>선택한 혜택</span></div><div class="stat"><b>'+(st.outside==null?'-':st.outside+'개')+'</b><span>'+(st.outside==null?'설문 생략':'설문 밖에서 고른 혜택')+'</span></div></div>';
      var axesP='<div class="panel"><h3>나의 혜택 선택 프로필</h3><div class="axes">'+P.axes.map(function(x){return '<div class="ax"><div class="ax-l"><span>'+esc(x.l)+'</span><span>'+esc(x.r)+'</span></div><div class="ax-t"><i style="left:'+Math.max(2,Math.min(98,x.v))+'%"></i></div><p>'+esc(x.why)+'</p></div>';}).join('')+'</div>'+
        '<p class="hint">축의 위치는 이번 선택을 체험 혜택 '+ITEMS.length+'개와 비교한 상대 위치예요. 유형 규칙은 프로젝트 상세에 공개돼 있어요('+esc(P.ruleVersion)+').</p></div>';
      var traitsP='<div class="panel"><h3>이번 선택에서 관측된 특징</h3>'+P.traits.map(function(t){return '<div class="trait"><b><mark class="hl">'+esc(t[0])+'</mark></b><p>'+esc(t[1])+'</p></div>';}).join('')+(P.bias?'<p class="insight2">'+esc(P.bias)+'</p>':'');
      if(P.provisional){
        hero='<section class="ph-hero"><div class="ph-l"><p class="eyebrow">MY COUPON PERSONALITY · 잠정</p><p class="ph-k">아직 유형을 정하기엔 기록이 부족해요</p><h2>'+(P.why.nb>=2?'지금까지는 「'+esc(T.name)+'」 쪽':'지금까지의 선택 특징')+'</h2>'+
          '<p class="ph-d">확정 모의구매 '+P.why.nb+'건 · 살펴본 혜택 '+P.why.nExp+'개 기준이에요. 3개 이상(또는 2개로 예산의 70% 이상) 모의구매하면 대표 유형과 해설을 보여 드려요.</p>'+
          '<div class="ph-tags">'+P.traits.slice(0,3).map(function(t){return '<span>'+esc(t[0])+'</span>';}).join('')+'</div></div><div class="ph-r">'+window.CC_PERSONA.art(P.why.nb>=2?P.key:'balanced',{dark:true,prov:true,cls:'emb'})+'</div></section>'+statRow+axesP+traitsP+'</div>';
      }else{
        hero='<section class="ph-hero"><div class="ph-l"><p class="eyebrow">MY COUPON PERSONALITY</p><p class="ph-k">나의 혜택 소비 유형</p><h2>'+esc(T.name)+'</h2><p class="ph-d">'+esc(T.desc)+'</p><div class="ph-tags">'+T.tag.map(function(t){return '<span>'+esc(t)+'</span>';}).join('')+'</div>'+
          (P.secondary.length?'<p class="ph-k" style="margin-top:14px">이번 체험에서 함께 나타난 특징</p><div class="ph-tags">'+P.secondary.map(function(t){return '<span class="sec">'+esc(t)+'</span>';}).join('')+'</div>':'')+'</div>'+
          '<div class="ph-r">'+window.CC_PERSONA.art(P.key,{dark:true,cls:'emb'})+'</div></section>'+statRow+axesP+traitsP+
          '<div class="gc2"><div><b>이번 선택의 강점</b><p>'+esc(T.good)+'</p></div><div><b>챙겨 보면 좋은 점</b><p>'+esc(T.care)+'</p></div></div></div>';
      }
      hero+=realBenefits(P);
    }
    var nextB=BUDGETS.filter(function(b){return b!==BUDGET_();});
    var again='<section class="ph-again"><h3>다른 선택을 하면 어떤 유형이 나올까요?</h3><p>예산이나 취향을 바꿔 다시 체험하며 새로운 소비 취향을 발견해 보세요.</p><div class="chips2">'+
      nextB.map(function(b){return '<button class="btn" type="button" data-again="'+b+'">예산 '+won(b)+'으로 다시</button>';}).join('')+
      '<button class="btn" type="button" id="resurvey">취향(설문) 바꿔서 다시</button>'+(P.topGenre?'<button class="btn" type="button" data-gohome-genre="'+esc(P.topGenre)+'">「'+esc(P.topGenreLabel||P.topGenre)+'」 혜택 다시 보기</button>':'')+'<button class="btn primary" type="button" id="again">처음부터 다시 체험</button></div></section>';
    var low=!rep.enough&&rep.nBuy?'':'';
    $('#app').innerHTML=wallet()+'<section style="display:grid;gap:16px">'+hero+
      '<details class="why" open><summary>상세 분석 · 설문 선호 vs 추천 노출 vs 실제 선택</summary><div class="in"><div class="legend2"><span><i class="c-sv"></i>설문 선호</span><span><i class="c-sh"></i>AI 추천 노출</span><span><i class="c-pk"></i>'+pkLab+'</span></div>'+
      (genres.length?'<div class="gbars">'+bars+'</div>':'<p class="sub">아직 기록이 없어요.</p>')+
      (rep.enough&&rep.exposureNote?'<p class="insight2">'+esc(rep.exposureNote)+'</p>':'')+rep.compare.map(function(t){return '<p class="insight2">'+esc(t)+'</p>';}).join('')+
      (rep.enough?rep.sentences.map(function(t){return '<p class="insight2">'+esc(t)+'</p>';}).join(''):'')+
      '<p class="hint">조회 '+rep.nView+' · 저장 '+rep.nSave+' · 확정 모의구매 '+rep.nBuy+' · AI 추천 노출 '+rep.nShown+'건 기준</p></div></details>'+
      again+
      '<section class="panel"><h3>소비 유형 도감</h3><p class="hint">이 체험에서 나올 수 있는 8가지 유형이에요. 조건은 체험 혜택과 비교한 상대 위치로 판정해요.'+(P.type?(P.provisional?(P.why.nb>=2?' 아직 잠정이라 지금까지 가장 가까운 유형만 표시했어요.':''):' 나의 유형을 강조해 두었어요.'):'')+'</p>'+window.CC_PERSONA.dex(P.type&&(!P.provisional||P.why.nb>=2)?P.key:null,P.provisional?'지금까지 가까운 유형':'나의 유형',P.provisional)+'</section>'+
      '<p class="foot">이 리포트는 이번 체험의 설문·추천 노출·둘러보기·확정한 모의구매로 만든 결과예요. 심리검사나 실제 소비 진단, 미래 행동 예측이 아니에요.</p>'+
      '</section>';
    $('#again').onclick=function(){clearTimeout(fbTimer);St.reset();cache={};fullCache={};resetUI();render();window.scrollTo({top:0});};
    $('#resurvey').onclick=function(){resetUI();St.set({onboarded:false});render();window.scrollTo({top:0});};
    document.querySelectorAll('[data-again]').forEach(function(bt){bt.onclick=function(){var b=+bt.dataset.again,sv=S().survey;St.reset();cache={};fullCache={};St.set({nextBudget:b});start(sv,b);};});
    trackResult(rep,P);
    if(P.type&&!S().fbShown) fbTimer=setTimeout(feedback,20000);
    var gh=document.querySelector('[data-gohome-genre]'); if(gh) gh.onclick=function(){ui.genre=gh.dataset.gohomeGenre;ui.more=24;St.set({view:'home'});render();var el=document.getElementById('all');if(el&&el.scrollIntoView)el.scrollIntoView();};
  }
  /* 체험 평가 팝업: 리포트 유형이 나온 뒤 20초에 한 번 띄운다. v6.0: 응답은 익명으로 저장한다(feedback 테이블, 세션당 1행). */
  var fbTimer=null;
  function feedback(){
    if(S().fbShown||S().view!=='report'||!$('#ov').hidden) return; St.set({fbShown:true});
    var Q=[['fit','추천이 내 취향에 맞았나요?'],['insight','리포트가 내 소비 기준을 이해하는 데 도움이 됐나요?'],['fun','체험이 재미있었나요?']];
    $('#modal').innerHTML='<div class="bd fb"><h2 id="mt">체험은 어떠셨나요?</h2><p class="hint" style="margin:0">세 가지만 골라 주세요(1 전혀 아니다 ~ 5 매우 그렇다). '+(St.logging()?'응답은 익명으로 저장돼 서비스 개선 분석에만 쓰여요.':'응답은 저장되지 않아요.')+'</p>'+
      Q.map(function(q){return '<fieldset><legend>'+q[1]+'</legend><div class="opts">'+[1,2,3,4,5].map(function(v){return '<label class="opt"><input type="radio" name="'+q[0]+'" value="'+v+'"><span>'+v+'</span></label>';}).join('')+'</div></fieldset>';}).join('')+
      '<textarea id="fbc" maxlength="300" placeholder="하고 싶은 말이 있다면 적어 주세요 (선택)"></textarea>'+
      '<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" type="button" id="fbx">닫기</button><button class="btn primary" type="button" id="fbs">보내기</button></div></div>'+
      '<button class="btn x" type="button" id="mc" aria-label="닫기">✕</button>';
    $('#ov').hidden=false;
    $('#fbx').onclick=function(){$('#ov').hidden=true;};
    $('#fbs').onclick=function(){
      var pick=function(n){var x=document.querySelector('#modal input[name="'+n+'"]:checked');return x?+x.value:null;}, cm=(($('#fbc')||{}).value||'').trim().slice(0,300);
      var row={fit_score:pick('fit'),insight_score:pick('insight'),fun_score:pick('fun'),comment:cm||null};
      if(row.fit_score||row.insight_score||row.fun_score||row.comment) St.feedback(row);
      $('#modal').innerHTML='<div class="bd fb"><h2 id="mt">고마워요!</h2><p class="muted">다른 예산이나 취향으로 다시 체험해 보셔도 좋아요.</p><div style="text-align:right"><button class="btn primary" type="button" id="fbx2">닫기</button></div></div>';$('#fbx2').onclick=function(){$('#ov').hidden=true;};};
  }

  /* ---------- 상세 모달 ---------- */
  var lastCtx=null, SHOWN={};
  function openDetail(id,ctx){
    var c=B[id]; lastCtx=ctx;
    var reason='', fact=''; if(ctx.surface==='ai_top5'){var sh=SHOWN[ctx.rid]&&SHOWN[ctx.rid][id];
      if(sh){reason=sh.reason;fact=sh.fact;}else{try{var r=recs('discover');var it=r.items.filter(function(i){return i.coupon_id===id;})[0];if(it){reason=it.reason;fact=it.fact||'';}}catch(e){}}} /* 저장 직후에도 화면에 보인 카드의 이유 유지 */
    St.log('view',id,ctxMeta(ctx)); if(!S().openedDetail) St.set({openedDetail:true});
    var saved=S().saved.indexOf(id)>=0, inC=S().cart.indexOf(id)>=0, over=!inC&&c.disc>left();
    $('#modal').innerHTML='<div class="ph">'+img(c)+'</div><div class="bd"><div class="sub">'+esc(G(c.genre))+(c.region==='전국 배송'||G(c.genre)===c.capsule?'':' · '+esc(CAPN[c.capsule]||c.capsule))+'</div><h2 id="mt">'+esc(c.title)+'</h2>'+
      '<div class="pc"><div class="pr"><span class="rt" style="font-size:20px">'+c.rate+'%</span><span class="won" style="font-size:20px">'+won(c.disc)+'</span><s>'+won(c.price)+'</s></div></div>'+
      '<p class="howto">'+esc(useHow(c))+'</p>'+
      (reason?'<div class="reason2"><b>추천 이유</b> · '+esc(reason)+(fact?'<br><b>내 활동과 관련</b> · '+esc(fact):'')+'</div>':'')+
      '<dl><dt>이용 지역</dt><dd>'+esc(c.region)+'</dd><dt>판매</dt><dd>'+saleText(c)+'</dd><dt>사용 기간</dt><dd>'+useText(c)+'</dd><dt>구매</dt><dd>'+c.pop+'명 구매</dd></dl>'+
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" type="button" data-mheart="'+id+'">'+(saved?'♥ 관심 해제':'♡ 관심 혜택 저장')+'</button><button class="btn primary" type="button" data-mcart="'+id+'"'+(over?' disabled':'')+'>'+(inC?'장바구니에서 빼기':(over?'예산 초과':'장바구니 담기'))+'</button></div></div>'+
      '<button class="btn x" type="button" id="mc" aria-label="닫기">✕</button>';
    $('#ov').hidden=false; $('#mc').focus();
  }
  function closeM(){var fb=!!document.querySelector('#modal .fb'),tut=!!document.querySelector('#modal .tut');if(tut){try{localStorage.setItem('cc_tut_v1','1');}catch(e){}$('#modal').classList.remove('is-tut');$('#ov').hidden=true;return;}$('#ov').hidden=true;if(!fb)render(true);}
  function ctxMeta(ctx){var m={surface:ctx.surface||null};if(ctx.rid){m.request_id=ctx.rid;m.rank=+ctx.rank;}return m;}
  function ctxOf(el){var a=el.closest('[data-id]');return a?{id:a.dataset.id,surface:a.dataset.surface,rid:a.dataset.rid,rank:a.dataset.rank}:null;}
  function toggleSave(id,ctx){var a=S().saved.slice(),i=a.indexOf(id);if(i>=0){a.splice(i,1);St.log('unsave',id,ctxMeta(ctx));}else{a.push(id);St.log('save',id,ctxMeta(ctx));}St.set({saved:a});}
  /* v4.5.1: 하트는 그 자리에서 빨간색으로만 바뀌고 카드는 그대로 둔다. 추천 재계산은 다음 화면 갱신 때 반영(이미 본·저장한 혜택은 그때 「최근 본 혜택」으로 이동) */
  function paintHeart(id){var on=S().saved.indexOf(id)>=0;
    document.querySelectorAll('[data-id="'+id+'"] .heart').forEach(function(b){b.setAttribute('aria-pressed',on);b.setAttribute('aria-label','관심 혜택 '+(on?'해제':'저장'));b.textContent=on?'♥':'♡';});
    document.querySelectorAll('[data-mheart="'+id+'"]').forEach(function(b){b.textContent=on?'♥ 관심 해제':'♡ 관심 혜택 저장';});
    var nb=document.querySelector('[data-nav="saved"]'); if(nb){var n=S().saved.length,sp=nb.querySelector('.n');if(n&&!sp){sp=document.createElement('span');sp.className='n';nb.appendChild(sp);}if(sp){if(n)sp.textContent=n;else sp.remove();}}}
  function toggleCart(id,ctx){var a=S().cart.slice(),i=a.indexOf(id);if(i>=0){a.splice(i,1);St.log('simulated_unselect',id,ctxMeta(ctx));}else{if(B[id].disc>left())return;a.push(id);var cm=Object.assign({},S().cartMeta||{});cm[id]=ctxMeta(ctx);St.set({cartMeta:cm});St.log('simulated_select',id,ctxMeta(ctx));}St.set({cart:a});}

  $('#ov').addEventListener('click',function(e){if(e.target===this)closeM();});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!$('#ov').hidden)closeM();});
  document.addEventListener('click',function(e){
    var t=e.target;
    if(t.closest('#mc')){closeM();return;}
    var mh=t.closest('[data-mheart]'); if(mh){toggleSave(mh.dataset.mheart,lastCtx||{});paintHeart(mh.dataset.mheart);return;}
    var mcb=t.closest('[data-mcart]'); if(mcb){toggleCart(mcb.dataset.mcart,lastCtx||{});closeM();return;}
    if(t.closest('[data-tut]')){tutorial();return;}
    if(t.closest('[data-refresh]')){ui.hold=null;render(true);return;}
    var nv=t.closest('[data-nav]'); if(nv){clearTimeout(fbTimer);ui.hold=null;St.set({view:nv.dataset.nav});render();window.scrollTo({top:0});return;}
    var g=t.closest('[data-genre]'); if(g){ui.genre=g.dataset.genre;ui.more=24;render(true);return;}
    var m=t.closest('[data-method]'); if(m){ui.method=m.dataset.method;render(true);return;}
    var uc=t.closest('[data-uncart]'); if(uc){toggleCart(uc.dataset.uncart,{surface:'cart'});render(true);return;}
    if(t.closest('[data-confirm]')){var prev=S().confirmedIds||[],cart=S().cart;
      var cm=S().cartMeta||{};cart.forEach(function(id){if(prev.indexOf(id)<0)St.log('simulated_purchase',id,Object.assign({origin_surface:null},cm[id]?{request_id:cm[id].request_id||null,rank:cm[id].rank||null,origin_surface:cm[id].surface||null}:{},{surface:'cart'}));});
      prev.forEach(function(id){if(cart.indexOf(id)<0)St.log('simulated_cancel',id,{after_confirm:true,surface:'cart'});}); /* 확정 뒤 취소는 장바구니 빼기와 구분 */
      St.set({confirmed:true,confirmedIds:cart.slice(),view:'report'});render();window.scrollTo({top:0});return;}
    var ctx=ctxOf(t); if(!ctx) return;
    if(t.closest('[data-heart]')){toggleSave(ctx.id,ctx);paintHeart(ctx.id);return;}
    if(t.closest('[data-cart]')){toggleCart(ctx.id,ctx);render(true);return;}
    if(t.closest('[data-open]')) openDetail(ctx.id,ctx);
  });

  function render(keep){
    var y=window.scrollY; USED={};
    if(!S().onboarded) onboarding();
    else ({home:home,saved:savedView,cart:cartView,report:reportView})[S().view||'home']();
    if(keep) window.scrollTo({top:y});
  }
  render();
})();
