/* 실제 혜택 쿠폰 카드 (세.모.쿠 콘셉트 페이지 · 리포트 하단 공용) v6.0
   · 데이터: data/benefits.js (사람이 고른 실제 혜택 예시, 추천 모델 출력 아님)
   · 로고: assets/img/brands/<brand>.png → 없으면 .svg → 둘 다 없으면 분야 색 + 쿠폰 특성 일러스트.
     로고가 뜨면 카드가 그 브랜드 색으로 바뀐다(브랜드 색은 data/benefits.js의 brands).
   · 클릭은 익명 기록(benefit_click)으로만 남고, 화면 상태·추천 계산에는 섞이지 않는다. */
(function(){
  var D=window.CC_BENEFITS; if(!D) return;
  var BY={}; D.items.forEach(function(b){BY[b.id]=b;});
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];});}
  var CAT={cafe:['#5B3A29','#B9814F'],food:['#9C3A22','#E39A2B'],store:['#0E6158','#3BA595'],travel:['#183F66','#4C8CC4'],culture:['#4B3478','#9677CF'],sub:['#13223B','#46618E']};
  var W='rgba(255,255,255,.28)', S='rgba(255,255,255,.75)';
  /* 쿠폰 특성 일러스트(직접 그림, viewBox 0 0 120 100) */
  var ART={
    park:'<circle cx="60" cy="44" r="32" fill="none" stroke="'+S+'" stroke-width="4"/><g stroke="'+S+'" stroke-width="2.5">'+[0,45,90,135].map(function(a){var r=a*Math.PI/180,x=32*Math.cos(r),y=32*Math.sin(r);return '<line x1="'+(60-x).toFixed(1)+'" y1="'+(44-y).toFixed(1)+'" x2="'+(60+x).toFixed(1)+'" y2="'+(44+y).toFixed(1)+'"/>';}).join('')+'</g>'+[0,60,120,180,240,300].map(function(a){var r=a*Math.PI/180;return '<rect x="'+(60+32*Math.cos(r)-6).toFixed(1)+'" y="'+(44+32*Math.sin(r)-5).toFixed(1)+'" width="12" height="10" rx="3" fill="'+W+'"/>';}).join('')+'<path d="M48,94 L60,44 L72,94" fill="none" stroke="'+S+'" stroke-width="4"/>',
    spa:'<path d="M14,70 q12,-10 24,0 t24,0 t24,0 t24,0" fill="none" stroke="'+S+'" stroke-width="4"/><path d="M14,84 q12,-10 24,0 t24,0 t24,0 t24,0" fill="none" stroke="'+W+'" stroke-width="4"/><path d="M44,52 c-8,-10 8,-14 0,-26 M60,52 c-8,-10 8,-14 0,-26 M76,52 c-8,-10 8,-14 0,-26" fill="none" stroke="'+S+'" stroke-width="3.5" stroke-linecap="round"/>',
    ski:'<path d="M6,92 L46,30 L64,58 L78,40 L114,92 Z" fill="'+W+'"/><path d="M46,30 L56,46 L50,44 L44,50 L38,42 Z" fill="'+S+'"/><circle cx="96" cy="22" r="9" fill="'+S+'"/><g fill="'+S+'"><circle cx="20" cy="20" r="2.5"/><circle cx="32" cy="12" r="2"/><circle cx="70" cy="14" r="2"/></g>',
    hotel:'<rect x="34" y="22" width="52" height="72" rx="4" fill="'+W+'"/>'+[0,1,2,3].map(function(r){return [0,1,2].map(function(c){return '<rect x="'+(41+c*14)+'" y="'+(30+r*14)+'" width="8" height="8" rx="1.5" fill="'+S+'"/>';}).join('');}).join('')+'<path d="M96,14 a10,10 0 1 0 8,16 a8,8 0 1 1 -8,-16 z" fill="'+S+'"/>',
    exhibit:'<rect x="18" y="12" width="84" height="70" rx="3" fill="none" stroke="'+S+'" stroke-width="5"/><path d="M26,74 L50,44 L64,60 L76,48 L94,74 Z" fill="'+W+'"/><circle cx="82" cy="30" r="7" fill="'+S+'"/><path d="M40,94 h40" stroke="'+S+'" stroke-width="4" stroke-linecap="round"/>',
    musical:'<path d="M8,8 h104 v10 h-104 z" fill="'+S+'"/><path d="M8,18 c10,30 10,60 22,76 h-22 z M112,18 c-10,30 -10,60 -22,76 h22 z" fill="'+W+'"/><path d="M60,18 L40,94 h40 z" fill="rgba(255,255,255,.18)"/><g fill="'+S+'"><path d="M60,52 l3,7 7,1 -5,5 1.5,7 -6.5,-3.5 -6.5,3.5 1.5,-7 -5,-5 7,-1 z"/></g>',
    festa:'<path d="M20,40 L60,14 L100,40 Z" fill="'+S+'"/><rect x="26" y="40" width="68" height="46" fill="'+W+'"/><path d="M20,40 q10,10 20,0 t20,0 t20,0 t20,0" fill="'+S+'"/><rect x="50" y="56" width="20" height="30" rx="2" fill="'+S+'"/><path d="M8,20 L36,8 M84,8 L112,20" stroke="'+S+'" stroke-width="2"/>',
    cafe:'<path d="M30,40 h52 v28 a20,20 0 0 1 -20,20 h-12 a20,20 0 0 1 -20,-20 z" fill="'+W+'"/><path d="M82,48 h8 a10,10 0 0 1 0,20 h-8" fill="none" stroke="'+S+'" stroke-width="5"/><path d="M44,30 c-6,-8 6,-12 0,-22 M58,30 c-6,-8 6,-12 0,-22 M72,30 c-6,-8 6,-12 0,-22" fill="none" stroke="'+S+'" stroke-width="3.5" stroke-linecap="round"/>',
    bakery:'<path d="M14,70 C20,36 100,36 106,70 C96,84 24,84 14,70 Z" fill="'+W+'"/><path d="M36,52 l8,22 M56,46 l4,28 M76,48 l-4,26 M92,56 l-8,18" stroke="'+S+'" stroke-width="4" stroke-linecap="round"/>',
    pizza:'<path d="M60,90 L18,20 Q60,2 102,20 Z" fill="'+W+'"/><path d="M18,20 Q60,2 102,20" fill="none" stroke="'+S+'" stroke-width="7" stroke-linecap="round"/><g fill="'+S+'"><circle cx="50" cy="34" r="6"/><circle cx="72" cy="36" r="5"/><circle cx="60" cy="56" r="6"/></g>',
    burger:'<path d="M20,46 a40,26 0 0 1 80,0 z" fill="'+S+'"/><rect x="16" y="50" width="88" height="8" rx="4" fill="'+W+'"/><rect x="20" y="60" width="80" height="10" rx="3" fill="'+S+'"/><path d="M20,74 h80 a0,0 0 0 1 0,0 v6 a8,8 0 0 1 -8,8 h-64 a8,8 0 0 1 -8,-8 z" fill="'+W+'"/>',
    dining:'<circle cx="60" cy="54" r="34" fill="'+W+'"/><circle cx="60" cy="54" r="22" fill="none" stroke="'+S+'" stroke-width="3"/><path d="M12,22 v26 M8,22 v12 a4,4 0 0 0 8,0 v-12 M108,22 c-8,4 -8,22 0,26 v40" fill="none" stroke="'+S+'" stroke-width="3.5" stroke-linecap="round"/>',
    delivery:'<rect x="40" y="28" width="44" height="34" rx="4" fill="'+W+'"/><path d="M84,40 h14 l10,14 v8 h-24 z" fill="'+S+'"/><circle cx="54" cy="72" r="9" fill="'+S+'"/><circle cx="96" cy="72" r="9" fill="'+S+'"/><path d="M8,36 h24 M14,48 h18 M4,60 h28" stroke="'+S+'" stroke-width="4" stroke-linecap="round"/>',
    store:'<path d="M18,40 h84 l-10,48 h-64 z" fill="'+W+'"/><path d="M36,40 c0,-30 48,-30 48,0" fill="none" stroke="'+S+'" stroke-width="5"/><path d="M40,54 v22 M60,54 v22 M80,54 v22" stroke="'+S+'" stroke-width="4" stroke-linecap="round"/>',
    cake:'<rect x="22" y="50" width="76" height="38" rx="6" fill="'+W+'"/><path d="M22,60 q9,8 19,0 t19,0 t19,0 t19,0" fill="none" stroke="'+S+'" stroke-width="4"/><rect x="56" y="26" width="8" height="22" rx="2" fill="'+S+'"/><path d="M60,10 c-6,8 0,14 0,14 c0,0 6,-6 0,-14" fill="'+S+'"/>',
    gift:'<rect x="22" y="40" width="76" height="50" rx="4" fill="'+W+'"/><rect x="16" y="30" width="88" height="14" rx="3" fill="'+S+'"/><rect x="54" y="30" width="12" height="60" fill="'+S+'"/><path d="M60,30 c-10,-18 -30,-14 -22,-2 M60,30 c10,-18 30,-14 22,-2" fill="none" stroke="'+S+'" stroke-width="4"/>',
    sub:'<rect x="16" y="22" width="88" height="56" rx="8" fill="'+W+'"/><rect x="16" y="34" width="88" height="10" fill="'+S+'"/><path d="M38,62 l8,8 l16,-16" fill="none" stroke="'+S+'" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M76,60 h18" stroke="'+S+'" stroke-width="4" stroke-linecap="round"/>'
  };
  function art(k){return '<svg viewBox="0 0 120 100" aria-hidden="true">'+(ART[k]||ART.sub)+'</svg>';}
  function logo(key,name){return '<span class="cp-logo"><img class="cp-img" alt="'+esc(name)+'" data-k="'+esc(key)+'" src="assets/img/brands/'+esc(key)+'.png" hidden><b>'+esc(name)+'</b></span>';}
  /* 쿠폰 모양 이미지. 로고가 있으면 data-b*의 브랜드 색으로 바뀐다 */
  function thumb(b,small){var c=CAT[b.cat]||CAT.sub, br=b.brand&&D.brands[b.brand];
    return '<div class="cp'+(small?' sm':'')+'" style="--c1:'+c[0]+';--c2:'+c[1]+';--ink:#fff"'+(br?' data-b1="'+br.c1+'" data-b2="'+br.c2+'" data-bink="'+br.ink+'"':'')+'>'+
      '<div class="cp-top">'+(b.brand?logo(b.brand,b.name):'<span class="cp-logo txt"><b>'+esc(b.name)+'</b></span>')+(b.brand2?logo(b.brand2,''):'')+'</div>'+
      '<div class="cp-art">'+art(b.art)+'</div><div class="cp-head">'+esc(b.head)+'</div><div class="cp-via">'+esc(b.via)+'</div>'+
      '<i class="cp-n l"></i><i class="cp-n r"></i></div>';}
  /* 로고 파일 찾기: png → svg → 없음(글자 유지). load·error는 버블링하지 않아 캡처 단계에서 한 번에 받는다 */
  document.addEventListener('load',function(e){var im=e.target;if(!im.classList||!im.classList.contains('cp-img'))return;
    im.hidden=false;var lg=im.parentNode;lg.classList.add('ok');var cp=im.closest('.cp');if(cp&&cp.dataset.b1&&!cp.classList.contains('has-logo')){cp.classList.add('has-logo');
      cp.style.setProperty('--c1',cp.dataset.b1);cp.style.setProperty('--c2',cp.dataset.b2);cp.style.setProperty('--ink',cp.dataset.bink);}},true);
  document.addEventListener('error',function(e){var im=e.target;if(!im.classList||!im.classList.contains('cp-img'))return;
    if(/\.png$/.test(im.getAttribute('src'))) im.setAttribute('src','assets/img/brands/'+im.dataset.k+'.svg'); else im.remove();},true);
  /* 카드: o.tag = 'mine'(내 유형) | 'fit'(고른 유형에 맞음), o.nolink = 버튼만 두고 링크는 열지 않음(세.모.쿠 콘셉트 페이지), o.nobtn = 버튼 없음(리포트 하단) */
  function card(b,o){o=o||{};
    return '<article class="bc" data-bid="'+b.id+'">'+thumb(b)+'<div class="bc-body">'+
      '<p class="bc-cat">'+esc(D.cats[b.cat]||'')+(o.tag==='mine'?'<span class="bc-st mine">내 성향</span>':(o.tag==='fit'?'<span class="bc-st fit">이 유형에 맞음</span>':''))+'</p>'+
      '<h3><span>'+esc(b.name)+'</span>'+esc(b.title)+'</h3><p class="bc-cond">'+esc(b.cond)+'</p>'+
      (o.nobtn?'':o.nolink?'<span class="bc-go off" role="link" aria-disabled="true" title="콘셉트 화면이라 연결하지 않았어요" data-bclick="'+b.id+'" data-nolink="1">혜택 보러 가기 ↗</span>'
        :'<a class="bc-go" href="'+esc(b.url)+'" target="_blank" rel="noopener noreferrer" data-bclick="'+b.id+'">혜택 보러 가기 ↗</a>')+'</div></article>';}
  /* 유형의 혜택 목록: 대표 순서(picks) → 그 유형에 맞는 나머지. genres(설문 분야)가 있으면 맞는 분야를 앞으로(안정 정렬) */
  function listType(key,genres){var P=D.picks[key]||D.picks.balanced, seen={}, out=[];
    P.forEach(function(i){if(BY[i]&&!seen[i]){seen[i]=1;out.push(BY[i]);}});
    D.items.forEach(function(b){if(!seen[b.id]&&b.types.indexOf(key)>=0){seen[b.id]=1;out.push(b);}});
    if(genres&&genres.length){var want={};genres.forEach(function(g){(D.genreCats[g]||[]).forEach(function(c){want[c]=1;});});
      out=out.map(function(b,i){return {b:b,i:i,w:want[b.cat]?0:1};}).sort(function(a,b){return a.w-b.w||a.i-b.i;}).map(function(x){return x.b;});}
    return out;}
  function forType(key,n,genres){return listType(key,genres).slice(0,n||2);}
  var KIND_ICON={card:'<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10h18" stroke="currentColor" stroke-width="2"/></svg>',
    coupon:'<svg viewBox="0 0 24 24"><rect x="4" y="9" width="16" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-4 0M12 7c2-4 6-3 4 0" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    telco:'<svg viewBox="0 0 24 24"><path d="M5 5h14v10H10l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'};
  function sites(surface,n){return '<div class="bsites">'+D.sites.slice(0,n||D.sites.length).map(function(s){return '<a class="bsite k-'+s.kind+'" href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer" data-bclick="'+s.id+'" data-bsurface="'+(surface||'')+'"><i>'+KIND_ICON[s.kind]+'</i><span><em>'+esc(D.kinds[s.kind])+'</em><b>'+esc(s.name)+' ↗</b></span></a>';}).join('')+'</div>';}
  /* 클릭 기록: 문서에 한 번만 건다. persona()는 클릭 당시 고른 유형 */
  var bound=false;
  function bind(surface,persona){
    if(bound) return; bound=true;
    document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('[data-bclick]');if(!a||!window.CCState)return;
      var id=a.dataset.bclick, b=BY[id], site=D.sites.filter(function(x){return x.id===id;})[0], p=persona?persona():null, sf=a.dataset.bsurface||surface;
      window.CCState.track('benefit_click',id,{surface:sf,props:{brand:b?b.name:(site?site.name:id),persona:p||null,match:!!(b&&p&&b.types.indexOf(p)>=0),cat:b?b.cat:'site',linked:!a.dataset.nolink}});});
  }
  window.CCB={data:D,by:BY,thumb:thumb,card:card,art:art,listType:listType,forType:forType,sites:sites,bind:bind,esc:esc};
})();
