/* 이벤트·상태 저장 (v6.1)
   · 화면 상태는 이 브라우저 탭(sessionStorage)에 둔다. 「다시 체험」하면 새 session_id로 시작한다.
   · v6.0: 실사용자 익명 기록을 켠다. 이름·연락처·IP·기기 ID는 받지 않는다. session_id는 브라우저가 만든 임의 문자열이다.
     CC_CONFIG.collectHumanLogs === true 이고 apiUrl이 있을 때만 보낸다.
   · 보내는 방식: 기록을 outbox(localStorage)에 쌓고 3초마다 또는 20건마다 묶어서 POST {apiUrl}/human/batch.
     같은 client_event_id·request_id는 서버가 한 번만 저장하므로(멱등) 재전송해도 중복이 생기지 않는다.
   · 보내는 것: 세션(시작 시각·기기 종류·첫 페이지·예산) → 설문 → 추천 노출 → 행동 → 모의구매 결과 → 체험 평가, 그리고 「세상의 모든 쿠폰」 클릭. */
(function(){
  var KEY='cc_state_v3', OB='cc_outbox_v6', VER='web-v6.1';
  function rid(n){return Math.random().toString(36).slice(2,2+(n||8));}
  function sid(){return 'web-'+Date.now().toString(36)+'-'+rid(8);}
  function now(){return new Date().toISOString();}
  function page(){try{return (location.pathname.split('/').pop()||'index').replace(/\.html$/,'')||'index';}catch(e){return null;}}
  function blank(){return {session_id:sid(),started_at:now(),entry:page(),seq:0,step:1,survey:null,events:[],saved:[],cart:[],confirmed:false,tab:'discover',baseline:null,prevTop:{},exposures:[]};}
  var S=load();
  function load(){try{var r=sessionStorage.getItem(KEY);if(r){var o=Object.assign(blank(),JSON.parse(r));if(!o.seq)o.seq=(o.events||[]).length;return o;}}catch(e){}return blank();}
  function persist(){try{sessionStorage.setItem(KEY,JSON.stringify(S));}catch(e){}}

  /* ---------- 익명 기록 전송 ---------- */
  var C=window.CC_CONFIG||{}, API=(C.apiUrl||'').replace(/\/$/,''), ON=!!(API&&C.collectHumanLogs===true);
  function uuid(){try{if(window.crypto&&crypto.randomUUID)return crypto.randomUUID();}catch(e){}
    var h='0123456789abcdef',s='';for(var i=0;i<36;i++){s+=(i===8||i===13||i===18||i===23)?'-':(i===14?'4':h[(Math.random()*16)|0]);}return s;}
  function dev(){var w=window.innerWidth||1200;return w<768?'mobile':(w<1100?'tablet':'desktop');}
  function emptyBox(){return {sessions:{},surveys:[],exposures:[],events:[],results:[],feedback:[]};}
  function box(){try{var r=localStorage.getItem(OB);if(r)return Object.assign(emptyBox(),JSON.parse(r));}catch(e){}return emptyBox();}
  function saveBox(b){try{localStorage.setItem(OB,JSON.stringify(b));}catch(e){}}
  function sessRow(){return {session_id:S.session_id,client_version:VER,device_class:dev(),entry_page:S.entry||page(),
    budget:S.budget||null,survey_skipped:S.onboarded?!S.survey:null,started_at:S.started_at,last_seen_at:now()};}
  var timer=null, busy=false, fails=0;
  function enqueue(kind,row){
    if(!ON) return;
    var b=box(); b.sessions[S.session_id]=sessRow(); if(row) b[kind].push(row);
    /* 너무 오래 못 보낸 경우를 대비해 종류별 최근 500건만 보관 */
    ['events','exposures'].forEach(function(k){if(b[k].length>500)b[k]=b[k].slice(-500);});
    saveBox(b);
    var n=b.events.length+b.exposures.length;
    if(n>=20) flush(); else if(!timer) timer=setTimeout(flush,3000);
  }
  /* 한 번에 최대 5개 세션만 묶어 보낸다(서버 한도). 행은 고유 키로 지워서, 다른 탭이 그 사이에 쌓은 기록을 건드리지 않는다.
     422(형식 오류)가 나면 세션 하나씩 나눠 다시 보내고, 하나만 보냈는데도 422이면 그 세션의 그 기록만 버린다. */
  var LOCK='cc_outbox_lock', TAB=rid(6), solo=false;
  function rowKey(k,x){return k==='events'?x.client_event_id:(k==='exposures'?x.request_id:k+':'+x.session_id+':'+(x.answered_at||x.confirmed_at||''));}
  var KINDS=['surveys','exposures','events','results','feedback'], LIM={surveys:20,exposures:60,events:200,results:10,feedback:10};
  function lock(){try{var l=JSON.parse(localStorage.getItem(LOCK)||'null');if(l&&l.t>Date.now()-10000&&l.tab!==TAB)return false;localStorage.setItem(LOCK,JSON.stringify({tab:TAB,t:Date.now()}));}catch(e){}return true;}
  function unlock(){try{var l=JSON.parse(localStorage.getItem(LOCK)||'null');if(l&&l.tab===TAB)localStorage.removeItem(LOCK);}catch(e){}}
  function retry(ms){busy=false;unlock();clearTimeout(timer);timer=setTimeout(flush,ms);}
  function flush(keep){
    clearTimeout(timer); timer=null;
    if(!ON||busy) return;
    var b=box(), has={};
    KINDS.forEach(function(k){b[k].forEach(function(x){has[x.session_id]=1;});});
    var ids=Object.keys(has).filter(function(k){return b.sessions[k];});
    if(!ids.length){if(Object.keys(b.sessions).length&&!b.events.length&&!b.exposures.length){b.sessions={};saveBox(b);}return;}
    if(!lock()){timer=setTimeout(flush,4000);return;}
    ids=ids.slice(0,solo?1:5); var pick={}; ids.forEach(function(k){pick[k]=1;});
    var body={sessions:ids.map(function(k){return b.sessions[k];})}, sent={};
    KINDS.forEach(function(k){body[k]=b[k].filter(function(x){return pick[x.session_id];}).slice(0,LIM[k]);sent[k]={};body[k].forEach(function(x){sent[k][rowKey(k,x)]=1;});});
    var payload=JSON.stringify(body);
    if(keep&&payload.length>60000) keep=false; /* keepalive 본문 한도(64KB) */
    busy=true;
    function drop(){var c=box();KINDS.forEach(function(k){c[k]=c[k].filter(function(x){return !sent[k][rowKey(k,x)];});});
      var still={}; KINDS.forEach(function(k){c[k].forEach(function(x){still[x.session_id]=1;});});
      Object.keys(c.sessions).forEach(function(k){if(!still[k]&&k!==S.session_id)delete c.sessions[k];});
      saveBox(c); return KINDS.some(function(k){return c[k].length;});}
    try{
      fetch(API+'/human/batch',{method:'POST',headers:{'Content-Type':'application/json'},body:payload,keepalive:!!keep})
        .then(function(r){
          if(r.ok){fails=0;var more=drop();if(!more)solo=false;if(more)retry(500);else{busy=false;unlock();}}
          else if(r.status===422&&ids.length>1){solo=true;retry(200);}        /* 어느 세션이 틀렸는지 하나씩 확인 */
          else if(r.status===422){var more2=drop();if(more2)retry(500);else{busy=false;unlock();}} /* 이 세션의 이번 기록만 버림 */
          else if(r.status===403){fails++;retry(600000);}                     /* 서버에서 기록을 끈 상태 */
          else{fails++;retry(Math.min(60000,3000*Math.pow(2,fails)));}
        }).catch(function(){fails++;retry(Math.min(60000,3000*Math.pow(2,fails)));});
    }catch(e){busy=false;unlock();}
  }
  if(ON){
    window.addEventListener('pagehide',function(){flush(true);});
    document.addEventListener('visibilitychange',function(){if(document.visibilityState==='hidden')flush(true);});
    setTimeout(flush,1500); /* 지난 방문에 못 보낸 기록 */
  }

  /* 웹 이벤트 → DB 행. request_id와 rank는 함께 있어야 한다(둘 중 하나만 있으면 props로 옮긴다) */
  function eventRow(e,seq){
    var r=e.request_id||null, k=e.rank==null?null:+e.rank, props=Object.assign({},e.props||{});
    if((r==null)!==(k==null)){if(r)props.request_id=r;if(k!=null)props.rank=k;r=null;k=null;}
    return {client_event_id:uuid(),session_id:e.session_id,client_seq:seq,event_type:e.event_type,coupon_id:e.coupon_id||null,
      request_id:r,rank:k&&k>=1?k:null,surface:e.surface||null,origin_surface:e.origin_surface||null,
      after_confirm:e.after_confirm==null?null:!!e.after_confirm,props:props,event_at:e.event_at};
  }

  window.CCState={
    get:function(){return S;},
    set:function(p){
      var surveyed=('survey' in p)&&p.onboarded;
      Object.assign(S,p);persist();
      if(surveyed&&p.survey){var v=p.survey;
        enqueue('surveys',{session_id:S.session_id,genres:(v.genres||[]).slice(0,20),price:v.price||'any',min_rate:v.rate||'any',region:v.region||'any',
          priority:(v.priority&&v.priority!=='any')?v.priority:null,answered_at:now()});}
      else if(surveyed) enqueue('surveys',null); /* 설문 건너뜀: sessions.survey_skipped로 남는다 */
    },
    log:function(type,id,extra){
      var e=Object.assign({session_id:S.session_id,event_type:type,coupon_id:id,event_at:now(),
        source:/^simulated/.test(type)?'simulated':'web'},extra||{});
      S.events.push(e);S.seq=(S.seq||0)+1;persist();enqueue('events',eventRow(e,S.seq));},
    /* 화면 상태에는 남기지 않는 기록(페이지 방문, 실제 혜택 클릭 등). 추천·리포트 계산에 섞이지 않는다 */
    track:function(type,id,extra){
      extra=extra||{};S.seq=(S.seq||0)+1;persist();
      enqueue('events',eventRow({session_id:S.session_id,event_type:type,coupon_id:id||null,surface:extra.surface||null,props:extra.props||{},event_at:now()},S.seq));},
    exposure:function(method,items,mode,meta){ /* 추천 노출 기록: 미선택 ≠ 비선호 판단의 분모 (v4.1: 정책·확률 3필드 포함) */
      meta=meta||{}; var has=items.length&&items[0].display_share!==undefined;
      var x={session_id:S.session_id,method_key:method,mode:mode||null,coupon_ids:items.map(function(i){return i.coupon_id;}),shown_at:new Date().toISOString(),
        request_id:meta.request_id||null,model_version:meta.model_version||null,policy:meta.policy||null,temperature:meta.T===undefined?null:meta.T,
        display_share:has?items.map(function(i){return i.display_share;}):null,base_softmax_prob:has?items.map(function(i){return i.base_softmax_prob;}):null,
        conditional_selection_prob:has?items.map(function(i){return i.conditional_selection_prob;}):null,is_explore:has?items.map(function(i){return !!i.is_explore;}):null};
      S.exposures.push(x);persist();
      if(x.request_id&&x.coupon_ids.length){
        var nb=S.events.filter(function(e){return e.event_type==='view'||e.event_type==='save';}).length, cut=function(a){return a?a.slice(0,50):null;};
        enqueue('exposures',{request_id:x.request_id,session_id:x.session_id,method_key:x.method_key,mode:x.mode,policy:x.policy,temperature:x.temperature,n_behavior:nb,
          coupon_ids:cut(x.coupon_ids),display_share:cut(x.display_share),base_softmax_prob:cut(x.base_softmax_prob),
          conditional_selection_prob:cut(x.conditional_selection_prob),is_explore:cut(x.is_explore),shown_at:x.shown_at});}
    },
    result:function(row){enqueue('results',Object.assign({session_id:S.session_id},row));},
    feedback:function(row){enqueue('feedback',Object.assign({session_id:S.session_id,answered_at:now()},row));flush();},
    logging:function(){return ON;},
    reset:function(){S=blank();persist();},
    exportJSON:function(extra){ /* v4.2.3: 리포트 재현에 필요한 예산·확정 목록·완료 여부·리포트 유형/규칙 버전 포함 */
      return JSON.stringify(Object.assign({session_id:S.session_id,survey:S.survey,budget:S.budget||10000,events:S.events,exposures:S.exposures,cart:S.cart,
        confirmed:!!S.confirmed,confirmed_ids:S.confirmedIds||[],completed:!!S.confirmed,exported_at:new Date().toISOString()},extra||{}),null,2);}
  };
})();
