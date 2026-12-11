/* 소비 성향 유형 정의(이름·설명·조건 요약)와 아이콘, 유형 도감. 리포트(report.js·shop.js)와 프로젝트 상세가 같이 쓴다. persona-v4.3 규칙과 짝. */
(function(){
  var TYPES={
    focus:{name:'취향 확고형',trait:'한 분야 집중',tag:['#한우물','#확실한취향'],desc:'좋아하는 분야가 분명하고, 그 안에서 혜택을 골라 담는 유형이에요.',rule:'3건 이상 고르고, 그중 한 분야가 2/3 이상',good:'관심 분야 안에서 고르기 때문에 선택이 빠르고 일관돼요.',care:'같은 분야만 보면 다른 분야의 좋은 조건을 놓칠 수 있어요. 가끔 「탐색 추천」 칸을 눌러 보세요.'},
    discover:{name:'새로운 취향 발견자',trait:'새로운 분야 선택',tag:['#의외의선택','#열린탐색'],desc:'설문에서 고른 것과 다른 분야의 혜택도 적극적으로 고르는 유형이에요.',rule:'설문에서 고르지 않은 분야가 선택의 절반 이상',good:'익숙하지 않은 분야의 혜택까지 선택지에 넣어요.',care:'새로운 분야의 혜택은 사용 지역·기간을 한 번 더 확인해 보세요.'},
    hunter:{name:'알뜰한 혜택 탐험가',trait:'높은 할인율 선택',tag:['#할인중심','#여러분야'],desc:'할인율이 큰 혜택을 여러 분야에서 고루 고른 유형이에요.',rule:'평균 할인율이 체험 혜택 상위 1/3, 2개 분야 이상',good:'같은 정가 대비 할인 폭이 큰 혜택을 골랐어요.',care:'할인율보다 최종 결제 금액과 실제로 쓸지 여부를 먼저 확인해 보세요.'},
    premium:{name:'프리미엄 경험 추구자',trait:'높은 가격대 경험형 선택',tag:['#경험소비','#높은가격대'],desc:'가격대가 있더라도 숙박·외식처럼 경험형 분야의 혜택을 고른 유형이에요.',rule:'평균 가격이 상위 1/3, 숙박·음식·레저 같은 경험형이 절반 이상',good:'경험형 분야에서 가격대 있는 혜택을 골랐어요.',care:'고가 혜택은 사용 기간과 지역 조건을 꼭 확인하세요.'},
    smart:{name:'스마트 실속 소비자',trait:'낮은 가격대 선택',tag:['#낮은가격대','#예산여유'],desc:'낮은 가격대 혜택 위주로 고르고 예산을 넉넉히 남긴 유형이에요.',rule:'평균 가격이 하위 1/3, 예산 60% 이하 사용',good:'예산 안에서 여유를 남기며 골랐어요.',care:'싼 혜택을 여러 개 사기보다 자주 쓰는 분야 하나에 집중하는 것도 방법이에요.'},
    careful:{name:'신중한 혜택 탐색가',trait:'충분히 비교 후 선택',tag:['#비교또비교','#신중한선택'],desc:'여러 혜택을 충분히 살펴본 뒤 몇 개만 고른 유형이에요.',rule:'살펴본 서로 다른 혜택이 고른 수의 4배 이상',good:'선택하기 전에 여러 혜택을 비교했어요.',care:'비교가 길어지면 판매기간이 짧은 혜택을 놓칠 수 있어요(판매기간 중앙값 3일).'},
    planner:{name:'계획적인 혜택 전략가',trait:'찜한 혜택 중심 선택',tag:['#찜해두고구매','#예산활용'],desc:'관심 혜택에 먼저 담아 두고, 그중에서 예산에 맞춰 고른 유형이에요.',rule:'예산 70% 이상 사용, 고른 것의 절반 이상이 찜해 둔 혜택',good:'찜해 둔 혜택을 중심으로 예산을 활용했어요.',care:'찜 목록 밖에도 새 혜택이 올라오니 추천 홈을 가끔 새로 보세요.'},
    balanced:{name:'균형 잡힌 소비자',trait:'고른 선택',tag:['#고른선택','#중간가격대'],desc:'뚜렷하게 한쪽으로 치우친 특징 없이 고르게 선택한 유형이에요.',rule:'위 일곱 가지 조건이 뚜렷하게 나타나지 않음',good:'한 기준에 치우치지 않고 골랐어요.',care:'자주 쓰는 분야를 하나 정해 두면 혜택을 더 잘 챙길 수 있어요.'}
  };
  var ORDER=['focus','discover','hunter','premium','smart','careful','planner','balanced'];
  var COL={focus:'#E8A317',discover:'#2E9E8F',hunter:'#D93A3A',premium:'#7A5AF8',smart:'#3E8FC6',careful:'#5A6679',planner:'#4A6FA5',balanced:'#8A9A5B'};
  /* v5.1 유형 일러스트(직접 그림): 닻·열린 문·보물상자·왕관·저금통·쌍안경·나이트+달력·저울.
     dark=true는 남색 배경(리포트 상단)용: 배경에 바로 닿는 남색 구조물(받침·기둥·띠)만 밝게 바꾸고, 눈·렌즈처럼 밝은 면 위의 작은 남색은 그대로 둔다.
     prov=true는 「잠정」: 점선 테두리 + 반투명 그림 */
  function body(k,dark){var c=COL[k],D='#13223B',S=dark?'#C9D2DC':D,L='#FFFFFF',Y='#FFE9A8',F='font-family="IBM Plex Sans KR,Noto Sans KR,sans-serif"';
    switch(k){
    case 'focus': return '<circle cx="100" cy="46" r="13" fill="none" stroke="'+c+'" stroke-width="9"/><rect x="93" y="58" width="14" height="96" rx="6" fill="'+c+'"/><rect x="68" y="74" width="64" height="12" rx="6" fill="'+c+'"/>'+
      '<path d="M44,118 C48,150 74,168 100,168 C126,168 152,150 156,118" fill="none" stroke="'+c+'" stroke-width="12" stroke-linecap="round"/><path d="M30,126 L44,104 L58,126 Z M142,126 L156,104 L170,126 Z" fill="'+c+'"/>'+
      '<path d="M86,54 C70,70 74,92 96,100 C120,108 124,128 108,142" fill="none" stroke="'+S+'" stroke-width="5" stroke-linecap="round" stroke-dasharray="7 5"/>';
    case 'discover': return '<path d="M60,168 L60,64 C60,40 140,40 140,64 L140,168 Z" fill="'+Y+'"/><path d="M100,168 L48,186 L152,186 L140,168 Z" fill="'+Y+'" opacity=".5"/>'+
      '<path d="M60,168 L60,64 C60,50 70,43 82,40 L106,52 L106,180 Z" fill="'+c+'"/><path d="M60,64 C60,40 140,40 140,64 L140,168" fill="none" stroke="'+c+'" stroke-width="6" stroke-linejoin="round"/>'+
      '<circle cx="96" cy="116" r="5" fill="'+Y+'"/><path d="M124,76 l3,8 l8,3 l-8,3 l-3,8 l-3,-8 l-8,-3 l8,-3 z" fill="#E8A317"/><path d="M120,124 l2,5 l5,2 l-5,2 l-2,5 l-2,-5 l-5,-2 l5,-2 z" fill="#E8A317"/>';
    case 'hunter': return '<rect x="40" y="88" width="120" height="74" rx="8" fill="'+c+'"/><path d="M40,96 C40,62 160,62 160,96 Z" fill="'+c+'" opacity=".85"/><rect x="40" y="92" width="120" height="10" fill="'+D+'"/><rect x="92" y="96" width="16" height="22" rx="3" fill="'+L+'"/>'+
      '<text x="100" y="58" text-anchor="middle" font-size="38" font-weight="700" fill="'+c+'" '+F+'>%</text><circle cx="58" cy="48" r="5" fill="'+c+'"/><circle cx="146" cy="44" r="4" fill="'+c+'"/>';
    case 'premium': return '<path d="M42,140 L34,66 L72,96 L100,52 L128,96 L166,66 L158,140 Z" fill="'+c+'"/><rect x="42" y="140" width="116" height="18" rx="4" fill="'+S+'"/><circle cx="34" cy="62" r="8" fill="'+c+'"/><circle cx="100" cy="48" r="9" fill="'+c+'"/><circle cx="166" cy="62" r="8" fill="'+c+'"/><circle cx="100" cy="116" r="10" fill="'+L+'"/>';
    case 'smart': return '<ellipse cx="96" cy="112" rx="58" ry="44" fill="'+c+'"/><circle cx="150" cy="106" r="16" fill="'+c+'"/><ellipse cx="156" cy="106" rx="7" ry="9" fill="'+L+'" opacity=".85"/><path d="M70,74 L62,52 L86,68 Z" fill="'+c+'"/>'+
      '<rect x="70" y="148" width="14" height="20" rx="4" fill="'+c+'"/><rect x="110" y="148" width="14" height="20" rx="4" fill="'+c+'"/><rect x="82" y="76" width="30" height="6" rx="3" fill="'+D+'"/><circle cx="128" cy="98" r="4.5" fill="'+D+'"/>'+
      '<circle cx="97" cy="42" r="14" fill="#E8A317"/><text x="97" y="48" text-anchor="middle" font-size="16" font-weight="700" fill="'+L+'" '+F+'>₩</text>';
    case 'careful': return '<rect x="52" y="56" width="28" height="18" rx="5" fill="'+S+'"/><rect x="120" y="56" width="28" height="18" rx="5" fill="'+S+'"/><rect x="44" y="70" width="44" height="80" rx="14" fill="'+c+'"/><rect x="112" y="70" width="44" height="80" rx="14" fill="'+c+'"/>'+
      '<rect x="84" y="88" width="32" height="26" rx="6" fill="'+S+'"/><circle cx="66" cy="134" r="16" fill="'+L+'"/><circle cx="134" cy="134" r="16" fill="'+L+'"/><circle cx="66" cy="134" r="8" fill="'+D+'"/><circle cx="134" cy="134" r="8" fill="'+D+'"/>';
    case 'planner': return '<path d="M58,148 C55,132 62,121 73,113 L54,106 C45,103 42,93 48,86 L64,64 C68,56 74,50 80,47 L82,34 L92,45 C108,48 120,64 121,86 C122,108 113,128 110,148 Z" fill="'+c+'"/>'+
      '<path d="M96,52 C106,58 112,70 113,84 M104,92 C106,104 104,116 100,128" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="4" stroke-linecap="round"/><circle cx="75" cy="66" r="4.5" fill="'+D+'"/><circle cx="51" cy="92" r="2.5" fill="'+D+'"/>'+
      '<rect x="50" y="146" width="66" height="9" rx="3" fill="'+c+'"/><rect x="42" y="155" width="82" height="13" rx="5" fill="'+S+'"/>'+
      '<rect x="130" y="100" width="48" height="48" rx="7" fill="#fff" stroke="'+c+'" stroke-width="4"/><rect x="130" y="100" width="48" height="13" rx="5" fill="'+c+'"/><rect x="139" y="94" width="5" height="12" rx="2.5" fill="'+S+'"/><rect x="164" y="94" width="5" height="12" rx="2.5" fill="'+S+'"/>'+
      '<path d="M142,128 l7,7 l13,-13" fill="none" stroke="'+c+'" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>';
    case 'balanced': return '<rect x="96" y="44" width="8" height="112" rx="4" fill="'+S+'"/><rect x="66" y="152" width="68" height="14" rx="5" fill="'+S+'"/><rect x="40" y="58" width="120" height="8" rx="4" fill="'+c+'"/><circle cx="100" cy="50" r="9" fill="'+c+'"/>'+
      '<path d="M52,66 L36,110 L68,110 Z M148,66 L132,110 L164,110 Z" fill="none" stroke="'+c+'" stroke-width="3"/><path d="M30,110 C30,128 74,128 74,110 Z M126,110 C126,128 170,128 170,110 Z" fill="'+c+'"/>';
    } return '';}
  function art(key,o){o=o||{};var c=COL[key]||'#5A6679',dark=!!o.dark,prov=!!o.prov;
    var bg='<circle cx="100" cy="100" r="96" fill="'+(dark?'#20304A':c)+'" opacity="'+(dark?1:.13)+'"/>'+(prov?'<circle cx="100" cy="100" r="94" fill="none" stroke="'+(dark?'#C9D2DC':c)+'" stroke-width="3" stroke-dasharray="10 8"/>':'');
    return '<svg viewBox="0 0 200 200" class="'+(o.cls||'')+'" aria-hidden="true">'+bg+'<g'+(prov?' opacity=".45"':'')+'>'+body(key,dark)+'</g></svg>';}
  function icon(key){return art(key,{});}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];});}
  /* 도감: me가 있으면 그 유형만 강조하고 나머지는 흐리게 */
  function dex(me,label,provMe){
    return '<div class="dex'+(me?' has-me':'')+'">'+ORDER.map(function(k){var T=TYPES[k];
      return '<div class="dc'+(k===me?' me':'')+'">'+art(k,{prov:k===me&&!!provMe})+(k===me?'<span class="me-tag">'+esc(label||'나의 유형')+'</span>':'')+'<h4>'+esc(T.name)+'</h4><p>'+esc(T.desc)+'</p><p class="rule">조건: '+esc(T.rule)+'</p><div class="tg">'+T.tag.map(function(t){return '<span>'+esc(t)+'</span>';}).join('')+'</div></div>';}).join('')+'</div>';}
  /* v5.1 화면 표시용 분야명(내부 키는 그대로) */
  var GLMAP={'택배·배송':'온라인 쇼핑','에스테':'피부·에스테틱','릴랙세이션':'마사지·릴랙스','네일·아이':'네일·속눈썹','헤어 살롱':'헤어·미용실','호텔·료칸':'숙박(호텔·료칸)'};
  window.CC_GL=function(g){return GLMAP[g]||g;};
  window.CC_PERSONA={TYPES:TYPES,ORDER:ORDER.slice(0,7),COLORS:COL,icon:icon,art:art,dex:dex};
})();
