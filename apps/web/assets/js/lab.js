/* 실험실: 수치는 data/results.js(공통 결과 관리 스크립트 출력)에서만 읽는다. 재학습·튜닝 없음. */
(function(){
  var R=window.CC_RESULTS, L=R.lab, I=R.insights, $=function(s,r){return (r||document).querySelector(s);};
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m];});}
  function pc(x){return x==null||isNaN(x)?'-':(+x).toFixed(3);}           /* 모델 지표: 소수 3자리 */
  function pr(x,d){return x==null||isNaN(x)?'-':(x*100).toFixed(d==null?1:d)+'%';}  /* 데이터 비율·Coverage: % */
  function pp(x){return x==null||isNaN(x)?'-':(x>0?'+':'')+(+x).toFixed(3);}
  function PN(p){return p==='W1'?'고정 Top-5':(p==='W4'?'추천 4개+탐색 1개':p);}
  function f3(x){return x==null?'-':(+x).toFixed(3);}
  function n0(x){return (+x).toLocaleString();}
  var GOLD='#E8A317', NAVY='#13223B', GRAY='#94A3B8', TEAL='#12756B', RED='#B4452B';
  var TAG={exp:'<span class="tag t-exp" tabindex="0" data-tip="검증 데이터 결과를 보고 고른 값이에요. 테스트 결과는 보지 않았어요.">검증 후 선택</span>',des:'<span class="tag t-des" tabindex="0" data-tip="실험으로 고르지 않고 설계할 때 정한 값이에요.">설계 가정</span>',post:'<span class="tag t-post" tabindex="0" data-tip="결과를 본 뒤 원인을 확인한 분석이에요. 모델 선택에는 쓰지 않았어요.">결과 확인용</span>',ex:'<span class="tag t-ex" tabindex="0" data-tip="실제 측정이 아니라 이해를 돕는 예시 계산이에요.">예시</span>'};
  function qa(q,how,read){return '<div class="qa"><div><b>알고 싶었던 것</b>'+q+'</div><div><b>어떻게 쟀나</b>'+how+'</div><div><b>읽는 법</b>'+read+'</div></div>';}
  function tbl(head,rows,opt){opt=opt||{};return '<div class="tbl-wrap"><table class="tbl-sm'+(opt.cls?' '+opt.cls:'')+'"><thead><tr>'+head.map(function(h,i){return '<th'+((opt.num||[]).indexOf(i)>=0?' class="num"':'')+'>'+h+'</th>';}).join('')+'</tr></thead><tbody>'+
    rows.map(function(r){var hl=opt.hl&&opt.hl(r);return '<tr'+(hl?' class="hl"':'')+'>'+r.map(function(c,i){return '<td'+((opt.num||[]).indexOf(i)>=0?' class="num"':'')+'>'+c+'</td>';}).join('')+'</tr>';}).join('')+'</tbody></table></div>';}
  function B(split,m){return R.bench.filter(function(b){return b.split===split&&b.model===m;})[0];}

  /* ---------- 공용 차트 ---------- */
  function hbars(rows,opt){ /* rows: {k,v,txt,c} */
    opt=opt||{}; var W=720,rh=24,ml=opt.ml||190,mr=70,H=rows.length*rh+8, mx=opt.max||Math.max.apply(null,rows.map(function(r){return r.v;}))||1;
    var g=rows.map(function(r,i){var y=i*rh+4,w=Math.max(1,(W-ml-mr)*r.v/mx);
      return '<text x="'+(ml-8)+'" y="'+(y+15)+'" font-size="12.5" text-anchor="end">'+esc(r.k)+'</text><rect x="'+ml+'" y="'+(y+4)+'" width="'+w+'" height="14" rx="7" fill="'+(r.c||GRAY)+'"/><text x="'+(ml+w+6)+'" y="'+(y+15)+'" font-size="12">'+esc(r.txt||pc(r.v))+'</text>';}).join('');
    return '<div class="chart"><svg viewBox="0 0 '+W+' '+H+'" role="img">'+g+'</svg></div>';}
  function dumbbell(rows,opt){ /* rows {k,a,b,main,lo,hi}: a=검증 b=테스트 */
    opt=opt||{}; var W=720,rh=26,ml=190,mr=20,mt=24,H=rows.length*rh+mt+26;
    var vals=[];rows.forEach(function(r){vals.push(r.a,r.b);if(r.hi!=null)vals.push(r.hi);}); var mx=Math.ceil(Math.max.apply(null,vals)*10)/10||1;
    var X=function(v){return ml+(W-ml-mr)*v/mx;};
    var g='';for(var t=0;t<=mx+1e-9;t+=mx/5){g+='<line x1="'+X(t)+'" x2="'+X(t)+'" y1="'+mt+'" y2="'+(H-22)+'" stroke="var(--line)"/><text x="'+X(t)+'" y="'+(H-6)+'" font-size="11" text-anchor="middle" fill="var(--muted)">'+t.toFixed(2)+'</text>';}
    g+='<circle cx="'+(ml)+'" cy="10" r="5" fill="'+GRAY+'"/><text x="'+(ml+10)+'" y="14" font-size="11.5">검증</text><circle cx="'+(ml+60)+'" cy="10" r="5" fill="'+NAVY+'"/><text x="'+(ml+70)+'" y="14" font-size="11.5">테스트</text>'+(opt.ci?'<text x="'+(ml+130)+'" y="14" font-size="11.5" fill="var(--muted)">가는 선: 테스트 95% CI</text>':'');
    g+=rows.map(function(r,i){var y=mt+i*rh+13,col=r.main?GOLD:NAVY;
      return '<text x="'+(ml-8)+'" y="'+(y+4)+'" font-size="12.5" text-anchor="end"'+(r.main?' font-weight="700"':'')+'>'+esc(r.k)+'</text>'+
        (r.lo!=null?'<line x1="'+X(r.lo)+'" x2="'+X(r.hi)+'" y1="'+y+'" y2="'+y+'" stroke="'+col+'" stroke-width="1" opacity=".6"/>':'')+
        '<line x1="'+X(r.a)+'" x2="'+X(r.b)+'" y1="'+y+'" y2="'+y+'" stroke="'+(r.b>=r.a?TEAL:RED)+'" stroke-width="3" opacity=".55"/>'+
        '<circle cx="'+X(r.a)+'" cy="'+y+'" r="5" fill="'+GRAY+'"/><circle cx="'+X(r.b)+'" cy="'+y+'" r="6" fill="'+col+'" stroke="#fff" stroke-width="1.5"/>';}).join('');
    return '<div class="chart"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="검증과 테스트 성능 비교">'+g+'</svg></div>';}
  function forest(rows){ /* {k,d,lo,hi,sub} 차이: MLP − 비교 모델 */
    var W=720,rh=30,ml=210,mr=90,mt=10,H=rows.length*rh+mt+28;
    var lo=Math.min(0,Math.min.apply(null,rows.map(function(r){return r.lo;}))),hi=Math.max(0,Math.max.apply(null,rows.map(function(r){return r.hi;})));
    lo=Math.floor(lo*20)/20;hi=Math.ceil(hi*20)/20;var X=function(v){return ml+(W-ml-mr)*(v-lo)/(hi-lo);};
    var g='';for(var t=lo;t<=hi+1e-9;t+=0.05){g+='<line x1="'+X(t)+'" x2="'+X(t)+'" y1="'+mt+'" y2="'+(H-22)+'" stroke="'+(Math.abs(t)<1e-9?'var(--ink-2)':'var(--line)')+'"'+(Math.abs(t)<1e-9?' stroke-width="1.5"':'')+'/><text x="'+X(t)+'" y="'+(H-6)+'" font-size="11" text-anchor="middle" fill="var(--muted)">'+(t>0?'+':'')+t.toFixed(2)+'</text>';}
    g+=rows.map(function(r,i){var y=mt+i*rh+14,col=r.lo>0?TEAL:(r.hi<0?RED:GRAY);
      return '<text x="'+(ml-8)+'" y="'+(y+4)+'" font-size="12.5" text-anchor="end">'+esc(r.k)+(r.sub?' <tspan fill="var(--muted)" font-size="11">'+esc(r.sub)+'</tspan>':'')+'</text>'+
        '<line x1="'+X(r.lo)+'" x2="'+X(r.hi)+'" y1="'+y+'" y2="'+y+'" stroke="'+col+'" stroke-width="3"/><circle cx="'+X(r.d)+'" cy="'+y+'" r="5.5" fill="'+col+'" stroke="#fff" stroke-width="1.5"/>'+
        '<text x="'+(W-mr+8)+'" y="'+(y+4)+'" font-size="11.5">'+pp(r.d)+'</text>';}).join('');
    return '<div class="chart"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="MLP와 비교 모델의 차이 신뢰구간">'+g+'<text x="'+(ml-28)+'" y="'+(H-6)+'" font-size="11" fill="var(--muted)" text-anchor="end">차이 →</text></svg></div>';}
  function lines(series,xs,opt){ /* series {name,c,ys,band:[lo,hi]} */
    opt=opt||{};var W=720,H=opt.h||260,ml=46,mr=150,mt=12,mb=30;
    var all=[];series.forEach(function(s){all=all.concat(s.ys);if(s.band){all=all.concat(s.band[0],s.band[1]);}});
    var y0=opt.y0!=null?opt.y0:0,y1=Math.ceil(Math.max.apply(null,all)*10)/10;
    var X=function(i){return ml+(W-ml-mr)*(xs.length===1?0.5:i/(xs.length-1));},Y=function(v){return H-mb-(H-mb-mt)*(v-y0)/(y1-y0);};
    var g='';for(var t=y0;t<=y1+1e-9;t+=(y1-y0)/4){g+='<line x1="'+ml+'" x2="'+(W-mr)+'" y1="'+Y(t)+'" y2="'+Y(t)+'" stroke="var(--line)"/><text x="'+(ml-6)+'" y="'+(Y(t)+4)+'" font-size="11" text-anchor="end" fill="var(--muted)">'+t.toFixed(Math.abs(((y1-y0)/4)*100-Math.round(((y1-y0)/4)*100))>1e-6?3:2)+'</text>';}
    g+=xs.map(function(x,i){return '<text x="'+X(i)+'" y="'+(H-10)+'" font-size="11.5" text-anchor="middle" fill="var(--muted)">'+esc(x)+'</text>';}).join('');
    series.forEach(function(s,si){
      if(s.band){g+='<polygon points="'+s.band[1].map(function(v,i){return X(i)+','+Y(v);}).concat(s.band[0].map(function(v,i){return X(i)+','+Y(v);}).reverse()).join(' ')+'" fill="'+s.c+'" opacity=".15"/>';}
      g+='<polyline fill="none" stroke="'+s.c+'" stroke-width="'+(s.w||2.5)+'" points="'+s.ys.map(function(v,i){return X(i)+','+Y(v);}).join(' ')+'"/>'+s.ys.map(function(v,i){return '<circle cx="'+X(i)+'" cy="'+Y(v)+'" r="3.5" fill="'+s.c+'"/>';}).join('');
      });
    var labs=series.map(function(s){return {s:s,y:Y(s.ys[s.ys.length-1])+4};}).sort(function(a,b){return a.y-b.y;});
    for(var k=1;k<labs.length;k++){if(labs[k].y-labs[k-1].y<14)labs[k].y=labs[k-1].y+14;}
    labs.forEach(function(l){g+='<text x="'+(W-mr+8)+'" y="'+l.y+'" font-size="12" fill="'+l.s.c+'" font-weight="600">'+esc(l.s.name)+' '+pc(l.s.ys[l.s.ys.length-1])+'</text>';});
    return '<div class="chart"><svg viewBox="0 0 '+W+' '+H+'" role="img">'+g+'</svg></div>';}
  function divbars(rows){ /* {k,a,b}: 부호 있는 Δ, a=검증 b=테스트. 0을 가운데 두고 왼쪽 하락·오른쪽 상승 */
    var W=720,rh=34,ml=170,mr=60,mt=26,H=rows.length*rh+mt+24, m=Math.max.apply(null,rows.map(function(r){return Math.max(Math.abs(r.a),Math.abs(r.b));}));m=Math.ceil(m*20)/20||0.05;
    var X=function(v){return ml+(W-ml-mr)*(v+m)/(2*m);};
    var g='';for(var t=-m;t<=m+1e-9;t+=m/2){g+='<line x1="'+X(t)+'" x2="'+X(t)+'" y1="'+mt+'" y2="'+(H-22)+'" stroke="'+(Math.abs(t)<1e-9?'var(--ink-2)':'var(--line)')+'"/><text x="'+X(t)+'" y="'+(H-6)+'" font-size="11" text-anchor="middle" fill="var(--muted)">'+(t>0?'+':'')+t.toFixed(3)+'</text>';}
    g+='<rect x="'+ml+'" y="4" width="12" height="9" fill="'+GRAY+'"/><text x="'+(ml+16)+'" y="13" font-size="11.5">검증</text><rect x="'+(ml+60)+'" y="4" width="12" height="9" fill="'+NAVY+'"/><text x="'+(ml+76)+'" y="13" font-size="11.5">테스트</text><text x="'+(W-mr)+'" y="13" font-size="11" text-anchor="end" fill="var(--muted)">← 떨어짐 · 오름 →</text>';
    g+=rows.map(function(r,i){var y=mt+i*rh;function bar(v,yy,c){var x0=X(0),x1=X(v);return '<rect x="'+Math.min(x0,x1)+'" y="'+yy+'" width="'+Math.max(1,Math.abs(x1-x0))+'" height="11" rx="3" fill="'+c+'"/><text x="'+(v<0?Math.min(x0,x1)-4:Math.max(x0,x1)+4)+'" y="'+(yy+9.5)+'" font-size="10.5" text-anchor="'+(v<0?'end':'start')+'" fill="var(--ink-2)">'+pp(v)+'</text>';}
      return '<text x="'+(ml-8)+'" y="'+(y+16)+'" font-size="12.5" text-anchor="end">'+esc(r.k)+'</text>'+bar(r.a,y+2,GRAY)+bar(r.b,y+15,r.b>0?TEAL:NAVY);}).join('');
    return '<div class="chart"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="피처 그룹을 뺐을 때 검증·테스트 HR@5 변화">'+g+'</svg></div>';}
  function tradeArrows(){ /* 보고서 그림과 같은 내용: 고정 Top-5 → 추천 4개+탐색 1개 변화(Coverage %p, HR@5) */
    function sel(mode){var c=JSON.parse(R.web_selected[mode]['선택'].replace(/^W4 /,''));var rows=L.web_grid_val.filter(function(r){return r.set==='val-'+mode;});
      var w1=rows.filter(function(r){return r.policy==='W1';})[0], w4=rows.filter(function(r){if(r.policy!=='W4')return false;var p=JSON.parse(r.params);return p.T===c.T&&p.lam===c.lam;})[0];return [w1,w4];}
    function tst(mode){return ['W1','W4'].map(function(p){return R.web_test.filter(function(w){return w.set==='test-'+mode&&w.policy===p;})[0];});}
    var P=[['행동 0건 · 검증',sel('mode0'),'#8FB3A2',true],['행동 0건 · 테스트',tst('mode0'),'#2E624F',false],['행동 1건 이상 · 검증',sel('mode1'),'#E3B96A',true],['행동 1건 이상 · 테스트',tst('mode1'),'#B5462F',false]].map(function(x){return {l:x[0],dx:(x[1][1].Coverage-x[1][0].Coverage)*100,dy:x[1][1].HR5-x[1][0].HR5,c:x[2],dash:x[3]};});
    var W=720,H=280,ml=60,mr=200,mt=14,mb=40,x1=Math.ceil(Math.max.apply(null,P.map(function(p){return p.dx;}))+0.5),y0=-0.035,y1=0.015;
    var X=function(v){return ml+(W-ml-mr)*v/x1;},Y=function(v){return mt+(H-mt-mb)*(y1-v)/(y1-y0);};
    var g='<rect x="'+ml+'" y="'+Y(0.015)+'" width="'+(W-ml-mr)+'" height="'+(Y(-0.02)-Y(0.015))+'" fill="#E7F0EB"/><line x1="'+ml+'" x2="'+(W-mr)+'" y1="'+Y(-0.02)+'" y2="'+Y(-0.02)+'" stroke="#2E624F" stroke-dasharray="2 3"/><text x="'+(W-mr-4)+'" y="'+(Y(-0.02)-4)+'" font-size="10.5" text-anchor="end" fill="#2E624F">허용 범위(−0.02 이내)</text>';
    for(var t=0;t<=x1;t++)g+='<text x="'+X(t)+'" y="'+(H-mb+16)+'" font-size="11" text-anchor="middle" fill="var(--muted)">+'+t+'</text>';
    [-0.03,-0.02,-0.01,0,0.01].forEach(function(v){g+='<text x="'+(ml-6)+'" y="'+(Y(v)+4)+'" font-size="11" text-anchor="end" fill="var(--muted)">'+(v>0?'+':'')+v.toFixed(2)+'</text>';});
    g+='<line x1="'+ml+'" x2="'+(W-mr)+'" y1="'+Y(0)+'" y2="'+Y(0)+'" stroke="#999" stroke-width=".6"/><line x1="'+X(0)+'" x2="'+X(0)+'" y1="'+mt+'" y2="'+(H-mb)+'" stroke="#999" stroke-width=".6"/>';
    g+='<defs>'+P.map(function(p,i){return '<marker id="ah'+i+'" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="'+p.c+'"/></marker>';}).join('')+'</defs>';
    g+='<circle cx="'+X(0)+'" cy="'+Y(0)+'" r="5" fill="#1E332F"/><text x="'+(X(0)+8)+'" y="'+(Y(0)-8)+'" font-size="11" fill="#1E332F">고정 Top-5(기준)</text>';
    var ly=P.map(function(p){return Y(p.dy);}); var order=P.map(function(p,i){return i;}).sort(function(a,b){return ly[a]-ly[b];}); for(var k=1;k<order.length;k++){if(ly[order[k]]-ly[order[k-1]]<26)ly[order[k]]=ly[order[k-1]]+26;}
    g+=P.map(function(p,i){return '<line x1="'+X(0)+'" y1="'+Y(0)+'" x2="'+X(p.dx)+'" y2="'+Y(p.dy)+'" stroke="'+p.c+'" stroke-width="2"'+(p.dash?' stroke-dasharray="5 4"':'')+' marker-end="url(#ah'+i+')"/>'+
      '<text x="'+(X(p.dx)+10)+'" y="'+(ly[i]-2)+'" font-size="11" fill="#1E332F">'+esc(p.l)+'</text><text x="'+(X(p.dx)+10)+'" y="'+(ly[i]+11)+'" font-size="10.5" fill="var(--muted)">Coverage +'+p.dx.toFixed(1)+'%p · HR@5 '+pp(p.dy)+'</text>';}).join('');
    g+='<text x="'+((ml+W-mr)/2)+'" y="'+(H-6)+'" font-size="11.5" text-anchor="middle" fill="var(--ink-2)">Coverage 변화(%p, 노출 범위가 넓어짐 →)</text><text transform="translate(14,'+((mt+H-mb)/2)+') rotate(-90)" font-size="11.5" text-anchor="middle" fill="var(--ink-2)">적중률(HR@5) 변화</text>';
    return '<div class="chart"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="고정 Top-5에서 추천 4개+탐색 1개로 바꿨을 때 노출 범위와 적중률 변화">'+g+'</svg></div>';}
  function seg(id,opts,cur){return '<div class="seg" id="'+id+'">'+opts.map(function(o){return '<button type="button" data-v="'+o[0]+'" aria-selected="'+(o[0]===cur)+'">'+o[1]+'</button>';}).join('')+'</div>';}
  function onSeg(id,fn){var el=document.getElementById(id);if(!el)return;el.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;el.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-selected',x===b);});fn(b.dataset.v);});}

  var D=R.data, SP=L.sparsity, tr=R.split.filter(function(s){return /MLP 창/.test(s.split);})[0], va=R.split.filter(function(s){return /검증/.test(s.split);})[0], te=R.split.filter(function(s){return /테스트/.test(s.split);})[0];
  var panes=[];

  /* ===== 1 Data ===== */
  panes.push({id:'data',t:'데이터',h:'데이터는 믿을 만한가',p:'원본 CSV를 처음부터 다시 세어 보고, 얼마나 드문 데이터인지, 구간마다 무엇이 달라졌는지를 봤습니다.',html:function(){
    var kp=[[n0(D.users),'사용자'],[n0(D.coupons),'쿠폰'],[n0(D.visits),'방문 로그'],[n0(D.purchases),'구매 기록'],['158,933','서로 다른 사용자-쿠폰 구매 쌍'],[D.density_pct+'%','구매 밀도(쌍 ÷ 사용자×쿠폰)'],[D.sale_period_median_days+'일','판매기간 중앙값'],['31.7%','거주 지역 결측']];
    var raw=(L.manifest_raw||[]).map(function(r){return [r.file,n0(r.rows),n0(r.bytes),'<code>'+r.sha256.slice(0,16)+'…</code>'];});
    var genres=['음식','택배·배송','기타','숙박','레저'];
    var gsplit=[tr,va,te].map(function(s){return {k:s.split.replace(/\(.*\)/,'')+'',v:s};});
    var stack='<div class="chart"><svg viewBox="0 0 720 150" role="img" aria-label="구간별 구매 장르 구성">'+gsplit.map(function(g,i){var x=150,y=10+i*42,acc=0,cols=[NAVY,GOLD,TEAL,'#7C8DA6','#B4452B','#D6DDE7'];
      var parts=genres.map(function(n){return g.v.genre_share[n]||0;});parts.push(1-parts.reduce(function(a,b){return a+b;},0));
      return '<text x="140" y="'+(y+20)+'" font-size="12.5" text-anchor="end">'+esc(['학습(MLP 창)','검증','테스트'][i])+'</text>'+parts.map(function(p,j){var w=520*p,r='<rect x="'+(x+acc)+'" y="'+(y+6)+'" width="'+w+'" height="22" fill="'+cols[j]+'"/>'+(p>0.06?'<text x="'+(x+acc+w/2)+'" y="'+(y+21)+'" font-size="11" text-anchor="middle" fill="#fff">'+(p*100).toFixed(0)+'%</text>':'');acc+=w;return r;}).join('');}).join('')+'</svg></div>'+
      '<p class="ci">왼쪽부터 '+genres.map(function(n){return n==='택배·배송'?'온라인 쇼핑':n;}).join(' · ')+' · 그 외. 음식은 '+pr(tr.genre_share['음식'],0)+' → '+pr(va.genre_share['음식'],0)+' → '+pr(te.genre_share['음식'],0)+'로, 기타는 '+pr(tr.genre_share['기타'],0)+' → '+pr(va.genre_share['기타'],0)+' → '+pr(te.genre_share['기타'],0)+'로 바뀌었습니다.</p>';
    return '<section class="exp"><h3>원본 데이터 점검</h3><div class="kpi">'+kp.map(function(k){return '<div><b>'+k[0]+'</b><span>'+k[1]+'</span></div>';}).join('')+'</div>'+
      '<ul><li>'+esc(L.verify.raw_recount)+'</li><li>'+esc(L.verify.pop_independent)+'</li><li>'+esc(L.verify.integrity)+'</li></ul>'+
      (raw.length?tbl(['원본 파일','행 수','바이트','SHA-256'],raw,{num:[1,2]}):'')+'<p class="ci">원본 CSV는 Kaggle 데이터라 저장소에 넣지 않고, 같은 파일인지 해시로 확인합니다. 점검에 쓴 스크립트는 <code>ml/verify/</code>에 있습니다.</p></section>'+
    '<section class="exp"><h3>구매는 얼마나 드물고, 학습에서는 어떻게 다뤘나</h3>'+qa('구매 신호가 얼마나 희박한지, 유형으로 묶으면 얼마나 나아지는지','테스트 학습 마감 전 구매로 사용자×쿠폰과 사용자×유형 밀도를 계산하고, 학습 창의 실제 정답 비율과 음성 표본 추출 후 비율을 비교','막대는 로그 눈금이 아니라 실제 비율입니다. 유형으로 묶으면 칸이 80배 이상 진해집니다')+
      hbars([{k:'사용자×쿠폰 구매 밀도',v:SP.density_user_coupon_pct/100,txt:SP.density_user_coupon_pct.toFixed(3)+'%',c:GRAY},{k:'사용자×유형(159) 밀도',v:SP.density_user_type_pct/100,txt:SP.density_user_type_pct.toFixed(2)+'%',c:NAVY},{k:'학습 창 후보 중 정답',v:SP.train_window_pos_rate_pct/100,txt:SP.train_window_pos_rate_pct.toFixed(2)+'%',c:GRAY},{k:'1:10 샘플링 후 양성',v:SP.sampled_pos_rate_pct/100,txt:SP.sampled_pos_rate_pct.toFixed(2)+'%',c:GOLD}],{max:0.1})+
      '<div class="slider"><div class="ctrl">음성 표본 비율 '+seg('negR',[['5','1:5'],['10','1:10 (채택)'],['20','1:20']],'10')+' '+TAG.ex+'</div><div id="negOut"></div></div>'+
      '<p class="ci">평가는 샘플링 없이 실제 비율(검증 '+pr(va.pos_rate,2)+', 테스트 '+pr(te.pos_rate,2)+')을 그대로 씁니다. SMOTE처럼 없는 사용자-쿠폰 조합을 만들지 않은 건, 판매기간·지역·장르의 실제 관계가 깨지기 때문입니다. 1:5·1:10·1:20 비교는 v3 튜닝에서 했고 v4에서 다시 탐색하지는 않았습니다.</p></section>'+
    '<section class="exp"><h3>못 본 것인지, 보고도 안 산 것인지: 노출 편향 '+'<span class="tag t-des">데이터 한계</span>'+'</h3>'+qa('안 산 쿠폰을 어떻게 읽어야 하나','과거 Ponpare 로그와 우리 웹 로그에서 각각 무엇을 알 수 있는지 나란히 비교','과거 데이터로는 「못 봄」과 「보고도 안 삼」을 나눌 수 없어 HR은 관측된 구매 예측 성능일 뿐입니다')+
      tbl(['사용자 반응','과거 Ponpare','우리 웹 로그'],[['추천 목록에 들어갔는지','알 수 없음','기록함(request_id)'],['몇 번째로 보였는지','알 수 없음','기록함(rank)'],['어떤 추천 방식·확률로 뽑혔는지','알 수 없음','기록함(추천 방식, base_softmax_prob, conditional_selection_prob)'],['상세 조회','있음','있음'],['보였는데 안 누름','구분 불가','목록 기준으로 구분 가능(실제 화면 노출은 DB 단계에서 IntersectionObserver로 보완)'],['구매','있음(실제 결제)','모의구매로 대체'],['싫다고 직접 표시','없음','없음(별도 기능 필요)']])+
      '<ul><li><b>학습에 미치는 영향</b>: 과거 구매에는 당시 플랫폼이 무엇을 보여 줬는지가 섞여 있습니다(노출 편향). 그래서 미구매를 「싫음」으로 단정하지 않고, 다음 24시간 구매 예측을 위해 일부만 음성 표본으로 씁니다. 이것이 노출 편향을 없애 주지는 않습니다.</li>'+
      '<li><b>평가에 미치는 영향</b>: HR은 과거에 노출돼 팔린 쿠폰을 맞히면 점수가 오릅니다. 관측된 구매 기록에 없는 새 혜택의 효용은 HR로 잴 수 없으므로, 그런 쿠폰을 내미는 탐색 칸의 가치는 과소평가될 수 있습니다. 「추천 4개+탐색 1개」의 HR 손실 일부는 이렇게 읽을 수 있고, 탐색의 실제 가치는 온라인에서만 잴 수 있습니다.</li>'+
      '<li><b>그래서 웹에 남기는 것</b>: 노출·행동을 연결하고 탐색 칸의 실제 선택 확률을 함께 기록합니다. 그래서 탐색 칸에 한정한 역확률 가중(IPS) 평가와 무작위 배정 A/B 테스트로 넓힐 수 있습니다. 상위 4개는 확률 없이 고정되므로 이 기록만으로 아무 추천 방식이나 평가할 수는 없습니다. 아직 실행하지 않은 계획이고, 우리 웹 로그에도 우리 모델의 노출 편향이 생긴다는 점은 같습니다.</li></ul></section>'+
    '<section class="exp"><h3>구간마다 무엇이 달라졌나</h3>'+tbl(['구간','사용자','판매 중 쿠폰','구매','평가 사용자·날짜 단위','일평균 후보','정답 비율','기간 중 판매 시작 쿠폰 구매 비율'],R.split.map(function(s){return [esc(s.split),n0(s.users),n0(s.coupons_on_sale),n0(s.purchases),s.user_days?n0(s.user_days):'-',s.cand_per_day?Math.round(s.cand_per_day):'-',s.pos_rate?pr(s.pos_rate,2):'-',pr(s.new_coupon_buy_ratio,1)];}),{num:[1,2,3,4,5,6,7]})+stack+
      '<p class="ci">분포를 일부러 맞추지 않았습니다(교수님 TIP: 실제 환경 비율 유지). 대신 차이를 재고, 그 차이가 성능에 어떻게 나타나는지는 모델 탭의 날짜별·장르별 결과에서 봅니다.</p></section>'+
    '<section class="exp"><h3>쿠폰 유형에도 미래 정보가 섞이지 않게 했다 '+TAG.des+'</h3>'+tbl(['실험','학습 마감','가격 25%','50%','75%','유형 수'],L.types_regime.map(function(r){return [esc(r.regime),esc(r.cutoff.slice(0,16)),n0(r.p25)+'엔',n0(r.p50)+'엔',n0(r.p75)+'엔',r.n_types];}),{num:[2,3,4,5]})+
      '<p>쿠폰 유형은 장르×가격 4구간×할인율 4구간으로 나눕니다. 칸마다 학습 구매가 30건 이상이면 그대로 쓰고, 모자라면 장르×가격, 그래도 모자라면 장르 하나로 합칩니다(30건은 설계 가정).</p><p>구간 경계와 30건 판정에는 학습 마감 전 데이터만 씁니다. 그래서 실험마다 유형 수가 조금 다릅니다(신규 사용자 실험 154개, 메인 실험·웹 159개). 마감 뒤에 처음 나온 쿠폰은 학습 구매가 없으니 장르 유형으로 들어가고, 미래 데이터 때문에 새 유형이 생기지는 않습니다. 콘텐츠·규칙 모델의 가격 구간은 이와 별도로 2012-05-01 이전 쿠폰 기준으로 고정했습니다.</p></section>';
  },after:function(){
    function neg(r){var p=SP.train_window_pos_val,n=p*r;$('#negOut').innerHTML='<div class="kpi"><div><b>'+n0(p)+'</b><span>양성(검증용 학습 창 실제 정답)</span></div><div><b>'+n0(n)+'</b><span>음성 표본</span></div><div><b>'+n0(p+n)+'</b><span>시드당 학습 표본</span></div><div><b>'+(100/(r+1)).toFixed(2)+'%</b><span>양성 비율</span></div></div>';}
    neg(10); onSeg('negR',function(v){neg(+v);});
  }});

  /* ===== 2 Model ===== */
  var FAM={all:'전체',nn:'신경망',base:'기준·비교'};
  panes.push({id:'model',t:'모델 비교',h:'어떤 모델이 왜 이겼나',p:'21개 기법을 23개 설정으로 같은 날짜·후보·정답에서 채점했습니다. 검증과 테스트를 나란히 놓고, 쪼개 봤을 때 어디서 차이가 나는지 확인합니다.',html:function(){
    var ox=function(m){return L.outlier.filter(function(x){return x.model===m;})[0];}, od=ox('MLP−LightGBM 차이(제외 후)');
    return '<section class="exp"><h3>검증 → 테스트, 23개 평가 설정</h3>'+qa('검증에서 고른 모델이 테스트에서도 버티는가','모델마다 검증(●회색)과 테스트(●남색, 메인은 골드) 점을 잇습니다. 선이 초록이면 테스트가 더 높고 빨강이면 낮습니다','학습 데이터 성능은 음성 표본을 일부만 뽑은 조건이라 비교에서 뺐습니다. 일반화는 검증 ↔ 테스트로 봅니다')+
      '<div class="ctrl">'+seg('mMet',[['HR5','HR@5'],['NDCG5','NDCG@5'],['discHR5','안 본 쿠폰 적중률'],['HR5_new','당일 신규 쿠폰 정답 적중률']],'HR5')+seg('mFam',[['all','전체'],['nn','신경망'],['base','기준·비교']],'all')+'</div><div id="mChart"></div>'+
      '<p class="ci">메인 MLP는 검증 NDCG@5 0.310 기준으로 골랐습니다 '+TAG.exp+'. 처음 만든 MLP와 LightGBM은 테스트에서 더 높았지만 테스트를 보고 바꾸지 않았습니다. LightGBM은 튜닝하지 않은 고정 설정이고, NCF·GRU는 단일 시드입니다. 모델마다 학습 목표·기간·튜닝 정도가 달라서 구조 자체의 우열을 증명하는 비교는 아닙니다.</p></section>'+
    '<section class="exp"><h3>테스트 차이는 어디서 났나: 극단값 쿠폰 하나 '+TAG.post+'</h3>'+tbl(['모델','테스트 전체','그 쿠폰이 정답인 날 제외'],L.outlier.filter(function(x){return x.model.indexOf('차이')<0;}).map(function(x){return [esc(x.model),pc(x.HR5_all),pc(x.HR5_excl)];}),{num:[1,2],hl:function(r){return /메인/.test(r[0]);}})+
      '<p>90% 할인 「기타」 쿠폰 하나가 정답인 '+n0(od.n_all-od.n_excl)+'개 사용자·날짜 단위를 빼면 MLP와 LightGBM의 차이는 '+pp(od.HR5_excl)+'(95% CI '+pp(od.lo)+'~'+pp(od.hi)+')로 검증 때와 같아집니다. 유형 인기도 '+pc(ox('Pop(유형)').HR5_all)+'에서 '+pc(ox('Pop(유형)').HR5_excl)+'로 크게 떨어지는데, 테스트의 높은 인기 점수도 같은 쿠폰 덕이었습니다. 결과를 본 뒤 고른 분석이라 모델 선택에는 쓰지 않았습니다.</p></section>'+
    '<section class="exp"><h3>날짜별 · 정답 장르별 · 지역 결측별 · 후보 수별 '+TAG.post+'</h3>'+qa('분포가 바뀐 테스트에서 성능 차이가 어디에 몰렸나','저장된 점수로 사용자·날짜 단위를 날짜·정답 장르·거주 지역 결측·후보 수 구간으로 나눠 HR@5를 다시 셈(재학습 없음)','한 구간이 전체 차이를 만들면 그 구간의 특성을 의심합니다')+
      '<div class="ctrl">'+seg('sDim',[['날짜','날짜'],['정답 장르','정답 장르'],['거주 지역','거주 지역'],['후보 수','후보 수']],'날짜')+'</div><div id="sChart"></div></section>';
  },after:function(){
    var st={met:'HR5',fam:'all'};
    function isNN(b){return /신경망/.test(b.family);}
    function draw(){var rows=R.bench.filter(function(b){return b.split==='test';}).filter(function(b){return st.fam==='all'||(st.fam==='nn'?isNN(b):!isNN(b));}).map(function(b){var v=B('val',b.model);return {k:b.model,a:v[st.met],b:b[st.met],main:b.model==='Feature-MLP(메인)',lo:st.met==='HR5'?b.lo:null,hi:st.met==='HR5'?b.hi:null};}).sort(function(x,y){return y.b-x.b;});
      $('#mChart').innerHTML=dumbbell(rows,{ci:st.met==='HR5'});}
    draw(); onSeg('mMet',function(v){st.met=v;draw();}); onSeg('mFam',function(v){st.fam=v;draw();});
    var MS=['Feature-MLP(메인)','LightGBM','ItemCF(ID)','Pop(유형)','NeuMF(유형)'], CC=[GOLD,NAVY,TEAL,GRAY,'#B07CC6'];
    function sdraw(dim){var rows=L.segments2.filter(function(x){return x.split==='test'&&x.segment===dim;});var groups=[];rows.forEach(function(r){if(groups.indexOf(r.group)<0)groups.push(r.group);});
      if(dim==='날짜'){$('#sChart').innerHTML=lines(MS.map(function(m,i){return {name:m.replace('(메인)','').replace('(ID)','').replace('(유형)','').replace('(유형)',''),c:CC[i],ys:groups.map(function(g){return rows.filter(function(r){return r.group===g&&r.model===m;})[0].HR5;})};}),groups.map(function(g){return g.slice(5);}))+'<p class="ci">06-19·06-20에 LightGBM이 크게 앞서는데, 90% 할인 쿠폰이 06-19부터 팔렸습니다. 날짜별 후보 수: '+groups.map(function(g){return g.slice(5)+' '+Math.round(rows.filter(function(r){return r.group===g;})[0].cand)+'개';}).join(', ')+'.</p>';return;}
      var head=['구간','n'].concat(MS.map(function(m){return m.replace('(메인)','').replace('(ID)','').replace('(유형)','').replace('(유형)','');}));
      $('#sChart').innerHTML=tbl(head,groups.map(function(g){var rr=rows.filter(function(r){return r.group===g;});return [esc(g),n0(rr[0].n)].concat(MS.map(function(m){var x=rr.filter(function(r){return r.model===m;})[0];return pc(x.HR5);}));}),{num:[1,2,3,4,5,6]})+
        (dim==='정답 장르'?'<p class="ci">정답에 그 장르가 하나라도 있는 사용자·날짜 단위(20건 이상만). 「기타」에서 LightGBM '+pc(rows.filter(function(r){return r.group==='기타'&&r.model==='LightGBM';})[0].HR5)+', MLP '+pc(rows.filter(function(r){return r.group==='기타'&&r.model==='Feature-MLP(메인)';})[0].HR5)+'로 가장 크게 벌어집니다. 극단값 쿠폰이 「기타」 장르입니다.</p>':
         dim==='거주 지역'?'<p class="ci">거주 지역이 비어 있으면 「지역 일치」 피처가 0이 되어 「지역이 다름」과 구분되지 않습니다. 결측 집단에서 MLP가 조금 낮은 건 그 영향일 수 있습니다(행동으로 계산한 지역 비중이 일부 보완).</p>':
         '<p class="ci">후보 수는 날짜마다 같으므로 날짜를 후보 수 3분위로 묶은 것입니다. 「후보 중간」에 06-19·06-20이 들어 있어 극단값 쿠폰의 영향이 섞여 있습니다.</p>');}
    sdraw('날짜'); onSeg('sDim',sdraw);
  }});

  /* ===== 3 Cold-start ===== */
  panes.push({id:'cold',t:'신규 사용자·쿠폰',h:'처음 온 사람, 처음 올라온 쿠폰',p:'기록이 없는 사람과 오늘 처음 올라온 쿠폰을 어떻게 다루는지, 그리고 실험 설계를 왜 두 번 했는지 봅니다.',html:function(){
    var ks=[0,1,3,5,10], M=['Feature-MLP(메인)','DAE(유형)','Pop(유형)'];
    var c=function(m,k){return R.coldC2.filter(function(x){return x.model===m&&x.k===k;})[0];};
    var seg=I.segments.filter(function(x){return x.split==='test'&&x.segment==='정답 쿠폰';});
    return '<section class="exp"><h3>신규 사용자는 어떻게 나눴나</h3><div class="kpi"><div><b>1,078명</b><span>2012-05-01 이후 처음 활동이 관측된 사용자(모든 학습에서 제외)</span></div><div><b>565명</b><span>C-val: 결합 비율 등 선택용</span></div><div><b>513명</b><span>C-test: 성능 확인용</span></div><div><b>89명</b><span>C-2 대상: 행동 10건 이상, 이후 24시간 구매가 있고 관측 창이 충분한 사람</span></div></div>'+
      '<p class="ci">「신규」는 Ponpare를 처음 쓴 사람이 아니라, 제공된 데이터에서 5월 1일 이후 처음 보인 사람이라는 뜻입니다. 이 실험의 유형은 05-01 마감 기준 154개입니다.</p></section>'+
    '<section class="exp"><h3>C-1에서 C-2로: 왜 실험을 다시 설계했나</h3>'+qa('행동이 늘면 추천이 좋아지는가','C-1은 행동 k건 직후마다 평가해 사람·시점·정답이 k마다 다름. C-2는 같은 89명의 10번째 행동 직후로 시점·후보·정답·인기 집계를 고정하고 모델에 보여 주는 행동만 0·1·3·5·10건으로 바꿈','C-1의 k=1 HR 0.916은 「방금 본 걸 바로 산다」가 섞인 숫자라 개인화 효과로 읽으면 안 됩니다')+
      tbl(['k','C-1 HR@5 (95% CI)','n','C-1 안 본 쿠폰 적중률','n','행동 0건 결합'],R.coldC1.map(function(x){var b=R.blend.filter(function(y){return y.k===x.k;})[0];return [x.k,pc(x.HR5)+' ('+pc(x.lo)+'~'+pc(x.hi)+')',x.n,pc(x.discHR5),x.n_disc,b?pc(b.HR_blend)+' <span class="ci">MLP 단독 '+pc(b.HR_mlp)+'</span>':'-'];}),{num:[2,4]})+
      lines(M.map(function(m,i){return {name:m.replace('(메인)','').replace('(유형)',''),c:[GOLD,TEAL,GRAY][i],ys:ks.map(function(k){return c(m,k).HR5;}),band:i===0?[ks.map(function(k){return c(m,k).lo;}),ks.map(function(k){return c(m,k).hi;})]:null};}),ks.map(function(k){return '행동 '+k+'건';}))+
      '<p class="ci">C-2: MLP +'+(R.C2_boot.HR_gain_k0_to_k10_pp/100).toFixed(3)+'(95% CI '+R.C2_boot.ci.map(function(v){return (v/100).toFixed(3);}).join('~')+', 사용자 단위 부트스트랩 1,000회). 음영은 MLP 95% CI. 행동 0건일 때 MLP·유형 인기·DAE를 1:1:1로 섞은 이유는 C-val에서 결합이 단독보다 높았기 때문입니다 '+TAG.exp+'. 설문의 효과를 잰 실험은 아닙니다(Ponpare에는 설문이 없음).</p></section>'+
    '<section class="exp"><h3>오늘 처음 올라온 쿠폰</h3>'+qa('ID 기반 모델은 새 쿠폰에 정말 약한가','정답에 그날 새 쿠폰이 있는 사용자·날짜 단위(1,376건)과 없는 사용자·날짜 단위로 나누고, 새 쿠폰 자체를 Top-5에 넣었는지도 셈','막대 = 그 집단의 HR@5, 표 = 새 쿠폰 자체의 적중률')+
      hbars(seg.map(function(x){return {k:x.model.replace('(메인)','')+' · '+(x.group.indexOf('신규')>=0?'신규 포함':'기존만'),v:x.HR5,c:x.model.indexOf('메인')>=0?GOLD:(x.group.indexOf('신규')>=0?NAVY:GRAY)};}),{ml:230})+
      tbl(['모델','신규 정답 쿠폰 자체 적중률','같은 집단 HR@5'],I.new_answer.filter(function(x){return x.split==='test';}).map(function(x){return [esc(x.model),pc(x.HR5_new_answer),pc(x.HR5_segment)];}),{num:[1,2],hl:function(r){return /메인/.test(r[0]);}})+'</section>';
  }});

  /* ===== 4 Segments (v6.0) ===== */
  var SG=window.CC_SEGMENTS, GN=function(g){return {'택배·배송':'온라인 쇼핑','에스테':'피부·에스테틱','릴렉세이션':'마사지·릴랙스','네일·아이':'네일·속눈썹','헤어':'헤어·미용실'}[g]||g;};
  if(SG) panes.push({id:'segment',t:'고객군별 쿠폰 선호도',h:'누가 어떤 쿠폰을 샀나',p:'회원을 성별과 연령대로 10개 고객군으로 나누고, 고객군마다 구매가 어느 분야에 몰렸는지 지도로 그렸습니다. 같은 할인이라도 끌리는 쿠폰이 사람마다 다르다는 문제의식을 데이터로 확인하는 탭입니다.',html:function(){
    var abl=function(sp){var a=R.ablation.filter(function(x){return x.split===sp&&x.metric==='전체'&&/인구통계/.test(x.variant);})[0];return a?a.dHR5:null;};
    var sig=SG.segments.map(function(s){var best=SG.genres.filter(function(g){return s.count[g]>=100;}).sort(function(a,b){return s.lift[b]-s.lift[a];});return {s:s,g:best.slice(0,2)};});
    var tile=function(sx){return '<div class="smap-col"><b class="smap-h">'+sx+'</b>'+sig.filter(function(x){return x.s.sex===sx;}).map(function(x){
      return '<div class="smap-t'+(sx==='여성'?' f':' m')+'"><span class="smap-age">'+x.s.age+'</span><strong>'+esc(GN(x.g[0]))+'</strong><em>전체 평균의 '+x.s.lift[x.g[0]].toFixed(1)+'배</em><small>다음: '+esc(GN(x.g[1]))+' '+x.s.lift[x.g[1]].toFixed(1)+'배 · 구매 '+n0(x.s.purchases)+'건</small></div>';}).join('')+'</div>';};
    return '<section class="exp"><h3>고객군 지도: 고객군마다 유난히 많이 산 분야</h3>'+
      qa('같은 쿠폰 목록을 봐도 고객군마다 고르는 분야가 다른가','학습기간 전체 구매 '+n0(SG.n_purchases)+'건을 회원 정보(성별·나이)와 연결해, 고객군별 분야 구매 비중을 전체 평균 비중으로 나눴습니다(리프트)','1.0배면 평균과 같고 2.0배면 평균의 두 배입니다. 구매 100건 미만인 분야는 지도에서 뺐습니다')+
      '<div class="smap">'+tile('여성')+tile('남성')+'</div>'+
      '<p class="ci">칸마다 그 고객군에서 리프트가 가장 큰 분야와 두 번째 분야입니다. 많이 산 분야(비중)가 아니라 다른 고객군보다 유난히 많이 산 분야라서, 모두가 많이 사는 택배·배송·음식은 잘 나오지 않습니다.</p></section>'+
    '<section class="exp"><h3>고객군 × 분야 히트맵</h3><div class="ctrl">보기 '+seg('segMode',[['share','구매 비중'],['lift','전체 평균 대비(배)']],'share')+'</div><div id="segHeat"></div>'+
      '<p class="ci">분야는 전체 구매 비중이 큰 순서입니다. 빗금 칸은 구매가 30건 미만이라 비율이 흔들릴 수 있는 칸입니다(건강·의료, 뷰티는 전체 구매의 0.1%대).</p></section>'+
    '<section class="exp"><h3>무엇이 보이나</h3><ul>'+
      '<li><b>공통 분모</b>: 모든 고객군에서 온라인 쇼핑과 음식이 1·2위권입니다(전체 비중 '+pr(SG.overall['택배·배송'],0)+', '+pr(SG.overall['음식'],0)+'). 인기순 목록이 누구에게나 비슷하게 보이는 이유입니다.</li>'+
      '<li><b>여성 20~30대</b>: 네일·속눈썹, 헤어·미용실, 피부·에스테틱 같은 뷰티 계열이 평균의 약 2~4배입니다. 나이가 들수록 이 배수가 줄고 택배·배송 비중이 커집니다(여성 50대 이상 47~49%).</li>'+
      '<li><b>남성 20~30대</b>: 기프트카드와 기타 쿠폰이 평균보다 많습니다. 40대부터는 레저·음식, 50대 이상은 숙박이 두드러집니다(60대 이상 '+(function(){var s=SG.segments.filter(function(x){return x.sex==='남성'&&x.age==='60대 이상';})[0];return s.lift['숙박'].toFixed(1);})()+'배).</li>'+
      '<li><b>가격대</b>: 나이가 많을수록 한 번에 사는 쿠폰 가격이 올라갑니다(남성 구매가 중앙값 '+n0(SG.segments[5].med_price)+'엔 → '+n0(SG.segments[9].med_price)+'엔). 평균 할인율은 '+SG.segments[5].mean_rate+'% → '+SG.segments[9].mean_rate+'%로 오히려 조금 낮습니다. 나이가 많을수록 할인 폭보다 가격대가 높은 쿠폰을 더 샀다는 뜻입니다.</li></ul>'+
      tbl(['고객군','회원','구매','1인당 구매','구매가 중앙값','평균 할인율'],SG.segments.map(function(s){return [s.sex+' '+s.age,n0(s.users),n0(s.purchases),s.per_buyer.toFixed(1)+'건',n0(s.med_price)+'엔',s.mean_rate+'%'];}),{num:[1,2,3,4,5]})+'</section>'+
    '<section class="exp"><h3>그런데 모델은 왜 나이·성별을 거의 쓰지 않았나</h3>'+
      '<p>고객군 차이는 이렇게 뚜렷하지만, 메인 모델에서 나이·성별 피처를 빼고 다시 학습해도 HR@5는 검증에서 '+pp(abl('val'))+', 테스트에서 '+pp(abl('test'))+' 바뀌는 데 그쳤습니다(피처 중요도 탭). 한 사람이 그동안 무엇을 보고 샀는지가 이미 고객군 정보를 더 자세히 담고 있기 때문으로 해석합니다.</p>'+
      '<p>그래서 웹은 나이·성별을 묻지 않습니다. 고객군 정보가 쓸모 있는 곳은 두 군데로 봅니다. 하나는 행동이 아직 없는 신규 사용자의 첫 추천이고, 다른 하나는 혜택 제공자에게 주는 비식별 집계 인사이트입니다. 이 지도가 그 인사이트 리포트의 예시입니다(프로젝트 상세 09 비즈니스 모델).</p>'+
      '<div class="lim"><b>한계</b> 2011~2012년 일본 Ponpare 회원 데이터이고, 나이·성별은 회원이 등록한 값입니다. 고객군과 분야가 함께 나타난다는 연관일 뿐 원인은 아닙니다. 한국 소비자에게 그대로 옮길 수 없고, 쿠폰 공급 구성(그때 어떤 쿠폰이 많이 올라왔는지)의 영향도 섞여 있습니다.</div>'+
      '<p class="ci">재현: <code>python ml/src/segments.py &lt;원본 CSV 폴더&gt;</code> → <code>ml/results/J_segments_genre.csv</code>, <code>apps/web/data/segments.js</code></p></section>';
  },after:function(){
    var G=SG.genres, S=SG.segments;
    function heat(mode){
      var W=760,ml=112,mt=78,cw=(W-ml-8)/G.length,ch=30,H=mt+S.length*ch+16;
      var col=function(s,g){var v=mode==='share'?s.share[g]:s.lift[g];
        if(mode==='share'){var t=Math.min(1,Math.sqrt(v/0.5));return 'rgba(18,117,107,'+(0.06+0.9*t).toFixed(3)+')';}
        if(v>=1){var u=Math.min(1,Math.log(v)/Math.log(4));return 'rgba(232,163,23,'+(0.08+0.85*u).toFixed(3)+')';}
        var d=Math.min(1,-Math.log(Math.max(v,0.05))/Math.log(4));return 'rgba(19,34,59,'+(0.05+0.45*d).toFixed(3)+')';};
      var g='<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#94A3B8" stroke-width="1.4"/></pattern></defs>';
      G.forEach(function(n,j){var x=ml+j*cw+cw/2;g+='<text transform="translate('+x+','+(mt-8)+') rotate(-40)" font-size="11.5">'+esc(GN(n))+'</text>';});
      S.forEach(function(s,i){var y=mt+i*ch+(i>=5?6:0);
        g+='<text x="'+(ml-8)+'" y="'+(y+19)+'" font-size="12" text-anchor="end">'+s.sex+' '+s.age+'</text>';
        G.forEach(function(n,j){var x=ml+j*cw,v=mode==='share'?s.share[n]:s.lift[n],small=s.count[n]<30,dark=mode==='share'?v>0.15:(v>=2.2);
          g+='<rect x="'+(x+1)+'" y="'+(y+1)+'" width="'+(cw-2)+'" height="'+(ch-2)+'" rx="4" fill="'+col(s,n)+'"><title>'+s.sex+' '+s.age+' · '+GN(n)+': 비중 '+(s.share[n]*100).toFixed(1)+'%, 평균 대비 '+s.lift[n].toFixed(2)+'배, 구매 '+n0(s.count[n])+'건</title></rect>'+(small?'<rect x="'+(x+1)+'" y="'+(y+1)+'" width="'+(cw-2)+'" height="'+(ch-2)+'" rx="4" fill="url(#hatch)" opacity=".55" pointer-events="none"/>':'')+
            '<text x="'+(x+cw/2)+'" y="'+(y+19)+'" font-size="11" text-anchor="middle" pointer-events="none" style="fill:'+(dark?'#fff':'var(--ink-2)')+'">'+(mode==='share'?(v*100).toFixed(v<0.1?1:0):v.toFixed(1))+'</text>';});});
      g+='<text x="'+ml+'" y="14" font-size="11.5" fill="var(--muted)">'+(mode==='share'?'숫자: 그 고객군 구매 중 해당 분야 비중(%) · 진할수록 큼':'숫자: 전체 평균 비중 대비 배수 · 금색 = 평균보다 많이, 남색 = 평균보다 적게')+'</text>';
      $('#segHeat').innerHTML='<div class="chart seg-heat"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="성별·연령대별 쿠폰 분야 구매 '+(mode==='share'?'비중':'리프트')+' 히트맵">'+g+'</svg></div>';}
    heat('share'); onSeg('segMode',heat);
  }});

  /* ===== 5 Feature ===== */
  var FEATS=[['seen_w','상호작용','그 쿠폰에 한 행동의 감쇠 가중합','관심의 세기'],['seen_n','상호작용','그 쿠폰 행동 횟수(log)','반복 관심'],['hrs_last_seen','상호작용','마지막으로 본 뒤 지난 시간(최대 720시간)','방금 본 걸 사는 경향'],['bought_c','상호작용','그 쿠폰을 산 적 있는지','재구매'],['content_cos','상호작용','내가 본 쿠폰들과의 속성 유사도','처음 보는 쿠폰에도 취향 전달'],['ken_share','상호작용','쿠폰 지역을 얼마나 봤는지','지역 관심'],['pref_in_area','상호작용','거주 지역에서 쓸 수 있는지','실제로 쓸 수 있나'],['type_share','상호작용','같은 유형을 얼마나 봤는지','세부 취향'],['genre_share','상호작용','같은 장르를 얼마나 봤는지','큰 취향'],
    ['log_pop_p','쿠폰·시점','누적 구매 수(log)','구매 인기'],['log_pop_v','쿠폰·시점','누적 조회 수(log)','관심 인기'],['type_pop','쿠폰·시점','유형 인기도: 최근 30일 유형 구매 ÷ 같은 기간 새로 올라온 그 유형 쿠폰 수','새 쿠폰의 인기 대리값(분모가 작으면 값이 튐)'],['is_new','쿠폰·시점','추천 시각에 판매를 막 시작했는지','신선도'],['hrs_since_start','쿠폰·시점','판매 시작 후 시간','판매 생애주기'],['log_price','쿠폰·시점','할인가(log)','가격'],['rate','쿠폰·시점','할인율','혜택 크기'],['dispperiod','쿠폰·시점','판매기간','결정할 시간'],
    ['u_log_n','사용자','전체 행동 수(log)','정보가 충분한가'],['u_log_np','사용자','구매 수(log)','구매 성향'],['age','사용자','연령(웹은 40 고정)','인구통계'],['female','사용자','여성 여부(웹은 0.5 고정)','인구통계'],['g_*','장르','13개 장르 원-핫','카테고리']];
  panes.push({id:'feature',t:'피처 중요도',h:'어떤 피처들이 성능으로 이어졌나',p:'피처 중요도는 관련 피처들을 한 그룹으로 빼고 다시 학습했을 때 성능이 얼마나 떨어지는지로 쟀습니다. 많이 떨어질수록 그 피처들이 성능에 크게 기여한 것입니다.',html:function(){
    var vs=R.ablation.filter(function(a){return a.metric==='전체'&&a.split==='val'&&a.variant!=='Full MLP';});
    return '<section class="exp"><h3>34개 피처</h3>'+tbl(['피처','피처 그룹','계산','왜 넣었나'],FEATS.map(function(f){return ['<code>'+f[0]+'</code>',f[1],esc(f[2]),esc(f[3])];}))+
      '<p class="ci">조회 0.2·구매 1.0 가중치와 60일 시간 상수(반감기 약 42일)는 튜닝하지 않은 설계값입니다 '+TAG.des+'. 웹은 연령·성별을 받지 않아 학습 때 없던 값(0.5)을 넣는다는 점도 서비스 적용 가정입니다.</p></section>'+
    '<section class="exp"><h3>피처 그룹을 빼고 다시 학습하면 (Context Ablation)</h3>'+qa('어떤 피처들이 성능을 만드나','같은 구조에서 피처 그룹 하나를 빼고 처음부터 다시 학습(값을 0으로 바꾸는 게 아님). 판단은 검증 기준','하나씩 뺀 효과의 합보다 한꺼번에 뺀 효과가 큽니다. 피처 그룹끼리 빈자리를 메워 줬을 가능성이 있습니다')+
      divbars(vs.map(function(a){var t=R.ablation.filter(function(x){return x.variant===a.variant&&x.split==='test'&&x.metric==='전체';})[0];return {k:a.variant.replace('MLP − ',''),a:a.dHR5,b:t.dHR5};}))+
      tbl(['뺀 피처 그룹','검증 ΔHR','테스트 ΔHR'],vs.map(function(a){var t=R.ablation.filter(function(x){return x.variant===a.variant&&x.split==='test'&&x.metric==='전체';})[0];return [esc(a.variant.replace('MLP − ','')),pp(a.dHR5),pp(t.dHR5)];}),{num:[1,2]})+
      '<p class="ci">왼쪽은 성능이 떨어진 것, 오른쪽은 오른 것입니다. 테스트에서 유형 그룹을 빼면 오히려 +0.083 올랐는데, 극단값 쿠폰 하나 때문이었고 검증에서는 효과가 없어 모델을 바꾸지 않았습니다 '+TAG.post+'. 「최근성」 그룹에는 그 쿠폰을 몇 번 봤는지도 들어 있어 순수한 시간 효과만은 아닙니다.</p></section>';
  }});

  /* ===== 6 Policy ===== */
  panes.push({id:'policy',t:'정확도 vs 다양성',h:'정확도와 다양성 사이에서 어디에 설까',p:'λd는 같은 장르가 Top-5에 몰리지 않게 주는 벌점입니다. 같은 장르의 두 번째 쿠폰부터 점수를 λd씩 깎습니다. 이 값을 직접 움직여 보고, 웹의 「추천 4개+탐색 1개」를 어떤 규칙으로 골랐는지 단계별로 봅니다.',html:function(){
    return '<section class="exp"><h3>순서 조정 강도 λd '+TAG.exp+'</h3>'+qa('같은 장르를 덜 몰리게 하면 얼마나 잃나','탐색 칸 없이 순서만 조정. λd를 키울수록 같은 장르의 두 번째 쿠폰부터 점수를 깎음','웹은 검증에서 HR 손실이 작으면서 장르 수가 크게 느는 0.02를 씀')+
      '<div class="ctrl">'+seg('dSplit',[['val','검증'],['test','테스트']],'test')+seg('dMet',[['전체','전체 HR'],['발견','안 본 쿠폰 적중률']],'전체')+'</div><div class="slider"><input type="range" id="dLam" min="0" max="5" step="1" value="1"><div id="dOut"></div></div></section>'+
    '<section class="exp"><h3>고정 Top-5 → 추천 4개+탐색 1개: 무엇이 넓어지고 무엇이 줄었나</h3>'+tradeArrows()+'<p class="ci">화살표는 「고정 Top-5」(원점)에서 「추천 4개+탐색 1개」로 바꿨을 때의 변화입니다. 오른쪽으로 갈수록 노출 범위가 넓어지고, 아래로 갈수록 적중률이 떨어집니다. 점선은 검증, 실선은 테스트이고 초록 띠가 허용 범위(−0.02 이내)입니다.</p>'+tbl(['사용자','추천 방식','HR@5','NDCG@5','Coverage(전체 노출 범위)','Top-5 장르 수(한 사람)'],R.web_test.map(function(w){return [w.set.replace('test-mode0','행동 이력 없음').replace('test-mode1','행동 이력 있음'),PN(w.policy),pc(w.HR5),f3(w.NDCG5),pr(w.Coverage),(+w.Div5).toFixed(2)];}),{num:[2,3,4,5],hl:function(r){return r[1]===PN('W4');}})+
      '<p>「추천 4개+탐색 1개」는 여러 사람에게 노출되는 쿠폰 범위를 넓혔지만, 한 사람이 받는 다섯 장 안의 장르 수는 「고정 Top-5」보다 조금 줄었습니다. 탐색 칸이 새 장르를 일부러 고르지 않고 남은 후보 전체에서 확률로 뽑기 때문입니다. 행동 이력이 있는 사용자의 테스트 HR 손실(−0.026)은 검증 허용치 0.02를 넘었고, 한계로 남겼습니다.</p></section>'+
    '<section class="exp"><h3>「추천 4개+탐색 1개」는 이렇게 골랐다 (검증 격자) '+TAG.exp+'</h3>'+qa('어떤 T·λe 조합을 웹에 쓸까','행동 이력 유무별로 검증 HR이 「고정 Top-5」보다 0.02 넘게 떨어지지 않는 후보 중 Coverage 최대, 1%p 안이면 NDCG로','0.02·1%p는 사업 비용으로 정한 게 아니라 연구용 운영 기준입니다 '+TAG.des)+
      '<div class="ctrl">'+seg('gMode',[['val-mode0','행동 0건'],['val-mode1','행동 1건 이상']],'val-mode0')+'</div><div id="gOut"></div></section>'+
    '<section class="exp"><h3>관심 프로필을 얼마나 섞을까 (α) '+TAG.exp+'</h3>'+qa('행동이 생긴 뒤 관심 프로필을 섞으면 나아지나','MLP 순위에 콘텐츠 유사도 순위를 α만큼 섞고, 신규 사용자 검증(C-val)에서 새 혜택 적중률이 가장 높은 α를 고름','웹 사용자는 모두 처음 온 사람이라 C-val 기준. 기존 사용자 검증에서는 α=0이 더 낫습니다')+
      tbl(['구간','α','HR@5','안 본 쿠폰 적중률','관심 장르 일치율'],L.profile_full.map(function(x){return [esc(x.split),x.alpha,pc(x.HR5),pc(x.disc_HR5),x['반응성']==null?'-':pr(x['반응성'])];}),{num:[1,2,3,4],hl:function(r){return /C-val/.test(r[0])&&+r[1]===0.1;}})+'</section>';
  },after:function(){
    var st={split:'test',met:'전체'}, lams=R.diversity.filter(function(d){return d.split==='test'&&d.metric==='전체';}).map(function(d){return d.lam;});
    var el=$('#dLam'); el.max=lams.length-1;
    function out(){var lam=lams[+el.value],base=R.diversity.filter(function(d){return d.split===st.split&&d.metric===st.met&&d.lam===0;})[0],cur=R.diversity.filter(function(d){return d.split===st.split&&d.metric===st.met&&d.lam===lam;})[0];
      $('#dOut').innerHTML='<div class="kpi"><div><b>λd = '+lam+'</b><span>'+(lam===0.02?'웹이 쓰는 값':'')+'</span></div><div><b>'+pc(cur.HR5)+'</b><span>HR@5 (λd=0 대비 '+pp(cur.HR5-base.HR5)+')</span></div><div><b>'+(+cur.Div5).toFixed(2)+'개</b><span>Top-5 장르 수 (λd=0 대비 +'+(cur.Div5-base.Div5).toFixed(2)+')</span></div></div>'+
        lines([{name:'HR@5',c:NAVY,ys:lams.map(function(l){return R.diversity.filter(function(d){return d.split===st.split&&d.metric===st.met&&d.lam===l;})[0].HR5;})}],lams.map(function(l){return 'λd '+l;}),{h:180,y0:0.2});}
    el.addEventListener('input',out); onSeg('dSplit',function(v){st.split=v;out();}); onSeg('dMet',function(v){st.met=v;out();}); out();
    function grid(mode){var rows=L.web_grid_val.filter(function(r){return r.set===mode;}),w1=rows.filter(function(r){return r.policy==='W1';})[0];
      var ok=rows.filter(function(r){return r.policy!=='W1'&&r.HR5>=w1.HR5-0.02;}), mxc=Math.max.apply(null,ok.map(function(r){return r.Coverage;}));
      var tie=ok.filter(function(r){return r.Coverage>=mxc-0.01;}), best=tie.slice().sort(function(a,b){return b.NDCG5-a.NDCG5;})[0];
      var chosen=JSON.parse(R.web_selected[mode==='val-mode0'?'mode0':'mode1']['선택'].replace(/^(W4|「추천 4개+탐색 1개」) /,''));
      $('#gOut').innerHTML='<p class="ci">① 고정 Top-5(기준) HR '+pc(w1.HR5)+' → 허용 하한 '+pc(w1.HR5-0.02)+'. 격자 '+(rows.length-1)+'개 중 '+ok.length+'개 통과. ② 통과한 것 중 Coverage 최대는 '+pr(mxc,2)+'이고, 그와 1%p 안인 후보 '+tie.length+'개를 「동률권」으로 봅니다. ③ 동률권에서 NDCG가 가장 높은 T='+chosen.T+', λe='+chosen.lam+'를 골랐습니다.</p>'+
        tbl(['추천 방식','T','λe','HR@5(본 쿠폰 제외)','NDCG@5','Coverage','장르 수','판정'],rows.map(function(r){var p=r.params==='{}'?{}:JSON.parse(r.params),pass=r.policy==='W1'?'기준':(r.HR5<w1.HR5-0.02?'탈락(HR)':(r.Coverage>=mxc-0.01?'동률권':'통과')),sel=r.policy==='W4'&&p.T===chosen.T&&p.lam===chosen.lam;return [PN(r.policy)+(sel?' ✓':''),p.T==null?'-':p.T,p.lam==null?'-':p.lam,pc(r.HR5),f3(r.NDCG5),pr(r.Coverage,2),(+r.Div5).toFixed(2),pass];}),{num:[3,4,5,6],hl:function(r){return /✓/.test(r[0]);}});}
    grid('val-mode0'); onSeg('gMode',grid);
  }});

  /* ===== 7 Statistical ===== */
  panes.push({id:'stat',t:'메인 모델 검증',h:'메인 모델이 정말 더 나은가',p:'메인 모델(MLP)이 다른 모델보다 나은 게 우연은 아닌지 확인했습니다. 평가 표본을 여러 번 다시 뽑아 매번 차이를 계산하고, 그 차이가 0보다 확실히 큰지 봤습니다.',html:function(){
    return '<section class="exp"><h3>MLP와 비교 모델의 차이</h3><p>점은 MLP에서 비교 모델을 뺀 차이이고, 선은 그 차이가 95% 확률로 들어가는 범위입니다. <b style="color:#12756B">초록</b>은 범위 전체가 0보다 커서 MLP가 확실히 나은 경우, <b style="color:#B4452B">빨강</b>은 비교 모델이 나은 경우, 회색은 0을 걸쳐 비긴 경우입니다.</p>'+
      '<div class="ctrl">'+seg('fSplit',[['test','테스트'],['val','검증']],'test')+seg('fMet',[['HR5','HR@5'],['NDCG5','NDCG@5']],'HR5')+seg('fKind',[['paired','사용자·날짜 단위'],['cluster','사용자 단위']],'paired')+'</div><div id="fOut"></div>'+
      '<details class="more"><summary>어떻게 계산했나 (부트스트랩)</summary><ul><li>평가 단위(사용자·날짜)를 복원 추출로 2,000번 다시 뽑아 매번 MLP와 비교 모델의 차이를 계산하고, 그 분포의 2.5~97.5% 구간을 95% 범위로 썼습니다(대응 부트스트랩).</li><li>같은 사람이 여러 날 나오는 걸 감안해, 사람 단위로 묶어 다시 뽑는 방식(사용자 단위 부트스트랩)도 위에서 바꿔 볼 수 있습니다. 테스트 2,895건은 2,412명에게서 나와(평균 1.2일) 두 방식의 범위가 거의 같습니다.</li><li>「앞선 비율」은 다시 뽑은 표본 중 MLP가 높았던 비율이지 앞으로 이길 확률이 아닙니다.</li><li>다시 학습했을 때 흔들리는 정도는 이 범위에 들어 있지 않습니다. MLP는 5시드 앙상블 안에서만 확인했고 NCF·GRU는 단일 시드입니다.</li></ul></details></section>'+
    '<section class="exp"><h3>모델별 테스트 HR@5와 95% 구간</h3>'+tbl(['모델','계열','HR@5','95% CI','n'],R.bench.filter(function(b){return b.split==='test';}).sort(function(a,b){return b.HR5-a.HR5;}).map(function(b){return [esc(b.model),esc(b.family),pc(b.HR5),b.lo!=null?pc(b.lo)+' ~ '+pc(b.hi):'-',n0(b.n)];}),{num:[2,4],hl:function(r){return /메인/.test(r[0]);}})+'</section>';
  },after:function(){
    var st={split:'test',met:'HR5',kind:'paired'};
    function out(){var src=st.kind==='paired'?I.paired:I.cluster;var rows=src.filter(function(x){return x.split===st.split&&x.metric===st.met;}).sort(function(a,b){return a.diff-b.diff;}).map(function(x){return {k:x.other,d:x.diff,lo:x.lo,hi:x.hi,sub:'앞선 비율 '+pr(x.mlp_ahead_share,0)};});
      $('#fOut').innerHTML=forest(rows);}
    out(); onSeg('fSplit',function(v){st.split=v;out();}); onSeg('fMet',function(v){st.met=v;out();}); onSeg('fKind',function(v){st.kind=v;out();});
  }});

  /* ===== 8 Engineering ===== */
  /* v6.2 사용자 테스트: 실사용자 20세션과 가상 사용자 200명(설계 페르소나 100·무작위 100)이 같은 추천에 어떻게 반응했는지 */
  var U=window.CC_USERS;
  if(U) panes.push({id:'users',t:'사용자 테스트',h:'실사용자와 가상 사용자는 추천에 어떻게 반응했나',p:'배포 사이트에서 리포트까지 마친 실사용자 20세션과, 같은 추천·리포트 엔진으로 돌린 가상 사용자 200명(설계 페르소나 100명, 무작위 100명)이 같은 추천을 받고 어떻게 움직였는지 정리했습니다.',html:function(){
    var G=U.groups, H=G[0], TN={focus:'취향 확고형',hunter:'알뜰한 혜택 탐험가',smart:'스마트 실속 소비자',planner:'계획적인 혜택 전략가',discover:'새로운 취향 발견자',premium:'프리미엄 경험 추구자',careful:'신중한 혜택 탐색가',balanced:'균형 잡힌 소비자',prov:'잠정(판정 보류)'};
    var TC={focus:'#E8A317',discover:'#2E9E8F',hunter:'#D93A3A',premium:'#7A5AF8',smart:'#3E8FC6',careful:'#5A6679',planner:'#4A6FA5',balanced:'#8A9A5B',prov:'#CBD5E1'};
    var ORD=['focus','hunter','smart','planner','discover','premium','careful','balanced','prov'];
    function stack(){ /* 모바일에서도 읽히도록 SVG 대신 가로 막대(HTML) */
      return '<div class="ustack">'+G.map(function(gr){var tot=gr.done;
        return '<div class="ustack-row"><p>'+esc(gr.name)+' <span>'+gr.done+(gr===H?'세션':'명')+'</span></p><div class="ustack-bar">'+ORD.filter(function(k){return gr.mix[k];}).map(function(k){var v=gr.mix[k]/tot;
          return '<i style="width:'+(100*v).toFixed(2)+'%;background:'+TC[k]+';color:'+(k==='prov'?NAVY:'#fff')+'" title="'+esc(TN[k])+' '+gr.mix[k]+(gr===H?'세션':'명')+' ('+pr(v,0)+')">'+(v>=0.09?Math.round(100*v)+'%':'')+'</i>';}).join('')+'</div></div>';}).join('')+'</div>'+
        '<div class="lab-legend">'+ORD.map(function(k){return '<span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:'+TC[k]+';margin-right:4px"></i>'+esc(TN[k])+'</span>';}).join('')+'</div>';}
    var rows=[['리포트까지 마친 비율',function(g){return g.done+'/'+g.n;}],['설문 응답',function(g){return g.survey+'/'+g.n;}],['상세 열어 본 횟수(1인)',function(g){return g.views.toFixed(1);}],['관심 혜택 담기(1인)',function(g){return g.saves.toFixed(1);}],
      ['받아 본 추천 목록 수(1인)',function(g){return g.lists.toFixed(1);}],['확정한 혜택 수(1인)',function(g){return g.items.toFixed(1);}],['가상 예산 사용',function(g){return pr(g.budget,0);}],['살펴본 혜택 ÷ 고른 혜택',function(g){return g.explore_ratio.toFixed(1)+'배';}],['잠정 판정',function(g){return pr(g.prov,0);}],['노출 편향 안내가 뜬 비율',function(g){return pr(g.bias,0);}]];
    var O=U.online, Hm=G[0], Pe=G[1], Ra=G[2];
    function card(name,n,head,items,c){return '<div style="border:1px solid #DDE3EA;border-top:4px solid '+c+';border-radius:14px;padding:16px 18px;background:#fff"><p style="margin:0;font-size:13px;color:#5A6679">'+esc(name)+' · '+n+'</p><p style="margin:6px 0 10px;font-weight:700;font-size:17px;line-height:1.4">'+esc(head)+'</p><ul style="margin:0;padding-left:18px">'+items.map(function(x){return '<li style="margin:5px 0">'+x+'</li>';}).join('')+'</ul></div>';}
    return '<section class="exp"><h3>누구를 비교했나</h3><div class="kpi">'+
      '<div><b>20세션</b><span>실사용자 세션(설문 응답 14·건너뛰기 6). 12/13 0시 이후 배포 사이트에서 리포트까지 본 익명 세션</span></div>'+
      '<div><b>100명</b><span>설계 페르소나. 나이·상황·관심 분야를 정한 30명을 원형으로, 성향만 조금씩 바꾼 변형 70명</span></div>'+
      '<div><b>100명</b><span>무작위 가상 사용자. 성향을 무작위로 뽑은 본 실험과 같은 방식</span></div>'+
      '<div><b>같은 엔진</b><span>세 집단 모두 웹과 같은 추천·소비 성향 규칙(persona-v4.3.1)</span></div></div></section>'+
    '<section class="exp"><h3>세 집단은 이렇게 달랐다</h3><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px">'+
      card('실사용자',Hm.done+'세션','추천 피드에서 바로 고르고, 많이 담았다',[
        '상세는 1인 <b>'+Hm.views.toFixed(1)+'회</b>만 열고 카드에서 바로 담음',
        '확정 <b>'+Hm.items.toFixed(1)+'개</b>, 가상 예산 <b>'+pr(Hm.budget,0)+'</b> 사용',
        (O?'산 쿠폰 '+O.purchases+'개 중 <b>'+Math.round(100*O.from_ai/O.purchases)+'%</b>가 AI 추천 5칸에서':''),
        '유형이 7개로 퍼짐, 잠정 판정 <b>0%</b>'],'#E8A317')+
      card('설계 페르소나',Pe.done+'명','꼼꼼히 비교하고 찜한 뒤 적게 골랐다',[
        '상세 1인 <b>'+Pe.views.toFixed(1)+'회</b>, 관심 담기 <b>'+Pe.saves.toFixed(1)+'회</b>',
        '확정 <b>'+Pe.items.toFixed(1)+'개</b>, 가상 예산 <b>'+pr(Pe.budget,0)+'</b> 사용',
        '취향을 분명히 정해 둔 사람이 많아 취향 확고형 <b>'+pr(Pe.mix.focus/Pe.done,0)+'</b>',
        '노출 편향 안내 <b>'+pr(Pe.bias,0)+'</b>로 가장 자주 뜸'],'#2E9E8F')+
      card('무작위 가상 사용자',Ra.done+'명','많이 둘러봤지만 적게 골라 판정이 늦었다',[
        '상세 1인 <b>'+Ra.views.toFixed(1)+'회</b>, 받아 본 추천 목록 <b>'+Ra.lists.toFixed(1)+'개</b>',
        '확정 <b>'+Ra.items.toFixed(1)+'개</b>, 가상 예산 <b>'+pr(Ra.budget,0)+'</b> 사용',
        '잠정 판정 <b>'+pr(Ra.prov,0)+'</b>로 가장 많음',
        '알뜰한 혜택 탐험가 <b>'+pr(Ra.mix.hunter/Ra.done,0)+'</b>, 프리미엄형은 0명'],'#4A6FA5')+
      '</div><p class="ci">같은 추천을 받아도 사람은 「보고 바로 고르는」 쪽, 가상 사용자는 「많이 보고 적게 고르는」 쪽이었습니다. 수치는 모두 기술통계이고 실사용자는 20세션입니다.</p></section>'+
    (O?'<section class="exp"><h3>추천에 어떻게 반응했나</h3>'+qa('사람이 고른 쿠폰이 AI 추천 상위 5개 안에 있었나','오프라인 평가처럼, 각 사람이 확정한 쿠폰을 정답으로 두고 확정 직전까지의 기록으로 225개 쿠폰 순위를 다시 매겼습니다. 인기순·무작위와 같은 조건으로 비교했습니다.','사람은 AI 추천을 보고 고르기 때문에 AI 쪽에 유리할 수 있습니다. 그래서 AI 추천 5칸 밖에서 산 쿠폰만 정답으로 둔 결과를 주 지표로 봅니다.')+
      '<div class="kpi"><div><b>'+O.browse.ai.toFixed(2)+'</b><span>추천 5칸 밖에서 산 쿠폰 기준 HR@5 (AI 추천, '+O.browse.n+'세션)</span></div><div><b>'+O.browse.pop.toFixed(2)+'</b><span>같은 기준 인기순</span></div><div><b>'+O.sessions_ai+'/'+O.sessions+'</b><span>추천 5칸에서 하나 이상 산 사람</span></div><div><b>'+pr(Hm.slot.explore.buy,0)+'</b><span>사람이 탐색 칸(평소 안 보던 분야)을 고른 비율</span></div></div>'+
      tbl(['정답 기준','AI 추천','인기순','무작위'],[['추천 5칸 밖에서 산 쿠폰 ('+O.browse.n+'세션)',O.browse.ai.toFixed(2),O.browse.pop.toFixed(2),O.browse.rand.toFixed(2)],['행동 이력 없는 첫 추천 ('+O.survey.n+'세션: 설문 14·건너뛰기 6)',O.survey.ai.toFixed(2)+' (수정 전 '+O.survey.ai_old.toFixed(2)+')',O.survey.pop.toFixed(2),O.survey.rand.toFixed(2)]],{num:[1,2,3]})+
      tbl(['집단','탐색 칸 카드','탐색 칸 구매율','고정 칸 카드','고정 칸 구매율'],G.map(function(g){return [g.name.replace('무작위 가상 사용자','무작위').replace('설계 페르소나','페르소나'),n0(g.slot.explore.cards),pr(g.slot.explore.buy),n0(g.slot.fixed.cards),pr(g.slot.fixed.buy)];}),{num:[1,2,3,4]})+
      '<p class="ci">추천 5칸 밖에서 산 쿠폰 기준으로도 AI 추천 상위 5개에 정답이 든 비율이 인기순의 약 2.8배였습니다. 다만 확정 전 조회·저장이 AI 순위에 반영되고 전체 혜택 목록도 AI 점수순으로 정렬돼, 추천 노출의 영향을 완전히 떼어 낼 수는 없습니다. 탐색 칸은 사람이 다섯 장 중 한 장꼴로 골라, 고정 칸(38%)보다는 낮지만 외면하지는 않았습니다. 가상 사용자는 상세를 본 뒤 고르도록 만들어져 구매율 수준을 사람과 직접 비교하지 않습니다. 오프라인 HR@5(0.415)와도 직접 비교할 수 없습니다. 과거 로그의 구매는 우리 추천을 보지 않고 일어났지만, 웹에서는 추천 화면에 보인 쿠폰 안에서 고르므로 추천이 정답에 영향을 줍니다. 한 사람이 평균 4.5개를 골라 정답이 많고, 설문과 직전 행동이 함께 들어간다는 점도 다릅니다.</p><p class="ci">행동 이력 없는 첫 추천이 0.75에서 0.95로 오른 것은 테스트 중 찾은 문제를 고친 결과입니다(20세션, 설문 응답 14·건너뛰기 6). 설문에서 레슨을 골랐는데 첫 추천 다섯 장에 레슨이 하나도 없어, 설문으로 분야를 고르면 첫 추천에서 사용자와 무관한 유형 인기를 빼도록 바꿨습니다. 같은 표본을 보고 규칙을 고쳤으므로 새 사용자에게도 같은 효과가 나는지는 추가 확인이 필요합니다.</p></section>':'')+
    '<section class="exp"><h3>세부 지표</h3>'+tbl(['지표','실사용자','페르소나','무작위'],rows.map(function(r){return [r[0]].concat(G.map(function(g){return r[1](g);}));}),{num:[1,2,3],cls:'tbl-users'})+'</section>'+
    '<section class="exp"><h3>어떤 유형이 나왔나</h3>'+stack()+
      '<p class="ci">실사용자 20세션은 7개 유형으로 고르게 퍼졌습니다. 설계 페르소나는 취향 확고형으로, 무작위 가상 사용자는 잠정 판정으로 많이 몰렸습니다. 프리미엄형은 사람 중 2명(10%) 나왔지만 무작위 가상 사용자에서는 없었습니다. 쿠폰 선택이 업종에서 먼저 갈리기 때문에 세 집단 모두 분야 집중형이 많이 나옵니다.</p></section>'+
    '<section class="exp"><h3>이 차이를 어디에 쓸까</h3><ul>'+
      '<li><b>시뮬레이터 보정.</b> 사람 기록으로 상세 열기 확률, 확정 개수, 예산 사용 분포를 맞추면 규칙을 바꾸기 전에 효과를 가상 사용자로 미리 가늠할 수 있습니다.</li>'+
      '<li><b>추천 화면.</b> 사람은 상세를 거의 열지 않고 카드에서 고르므로, 추천 이유를 카드 위에 짧게 보여 주는 쪽이 더 잘 전달됩니다.</li>'+
      '<li><b>소비 유형 기준.</b> 신중한 혜택 탐색가는 「살펴본 혜택이 고른 수의 4배 이상」이어야 하는데 사람은 평균 1.2배였습니다. 기록이 쌓이면 사람 분포로 기준을 다시 정합니다.</li>'+
      '<li><b>탐색 칸.</b> 사람도 다섯 장 중 한 장꼴로 골랐으니 유지하고, 데이터가 쌓이면 탐색 비율을 A/B로 조정합니다.</li>'+
      '<li><b>한계.</b> 실사용자는 20세션이고 체험 평가 응답은 4건(평균 4.5점), 리포트 하단 실제 혜택 카드 클릭은 0건이었습니다. 모두 인과 효과가 아니라 기술통계입니다.</li>'+
    '</ul></section>';
  }});

  panes.push({id:'eng',t:'운영·품질',h:'서비스로 돌릴 만큼 빠르고 안정적인가',p:'추천 한 번에 걸리는 시간과 모델 크기, 웹 계산이 학습 결과와 같은지 확인한 품질 점검, 그리고 배포 후 운영 계획을 봅니다.',html:function(){
    var O=R.ops,E=O.env,env=L.manifest_env||{};
    return '<section class="exp"><h3>계산 속도와 크기</h3><div class="kpi"><div><b>'+O.latency_median_ms[0].toFixed(1)+'~'+O.latency_median_ms[1].toFixed(1)+'ms</b><span>추천 1회 중앙값(조건별)</span></div><div><b>'+O.latency_p95_ms[0].toFixed(1)+'~'+O.latency_p95_ms[1].toFixed(1)+'ms</b><span>P95</span></div><div><b>'+O.latency_max_ms.toFixed(1)+'ms</b><span>최대</span></div><div><b>'+O.json_KB+'KB</b><span>모델 파일(MLP '+E.mlp_weights_KB+'KB)</span></div><div><b>'+O.rss_increase_MB+'MB</b><span>엔진 로드 메모리 증가</span></div><div><b>4,353 × 5</b><span>MLP 파라미터(34·64·32·1, 5시드)</span></div></div>'+
      hbars(O.rows.map(function(r){return {k:'행동 '+r.k+' · '+r.survey,v:r.p95,txt:'중앙 '+(+r.median).toFixed(1)+' / P95 '+(+r.p95).toFixed(1)+'ms',c:NAVY};}),{ml:150})+
      '<p class="ci">Python 추천 엔진(scorer.py)으로 조건마다 200번 잰 값입니다. 브라우저에서 화면이 바뀌기까지의 시간이나 API·DB 시간은 포함하지 않았고, 통합 테스트에서 따로 잽니다. 측정: '+esc(E['측정일'])+', '+esc(E['논리코어'])+'코어, Python '+esc(E.python)+'.</p></section>'+
    '<section class="exp"><h3>같은 계산인지, 깨지지 않는지</h3>'+tbl(['점검','결과','무엇을 보장하나'],[
        ['Python과 브라우저 계산 비교','20개 사례 모두 같음(최대 차이 1.1e-16)','같은 입력·난수에서 브라우저와 서버가 같은 순위·확률'],
        ['단위·API 테스트(pytest)','28개 모두 통과','엔진·이벤트 계약·API 응답·재저장 중복 방지'],
        ['서비스 흐름 테스트(jsdom)','통과','노출↔행동 연결, 확정한 모의구매만 리포트 집계, 할인 표기, 모델 실패 시 인기순 대체'],
        ['v4.3 이후 모델 파일','바뀌지 않음(해시 비교)','문장·분석을 고치는 동안 모델·가중치·추천 방식은 바뀌지 않음']])+'</section>'+
    '<section class="exp"><h3>운영 상황별 대응 방안</h3>'+tbl(['상황','현재 구현','향후 계획'],[
        ['데이터·모델 갱신','고정 카탈로그(2012-06-18), 재학습·내보내기 스크립트','카탈로그·인기는 매일, MLP는 주 1회 재학습. 검증 HR −0.02 초과 시 배포 보류·이전 모델 복귀'],
        ['데이터 축적 후 고도화','노출·반응 로그 DB 적재(추천 요청 ID로 연결), 실사용자 20세션 수집','설계값(저장·설문 가중치) 재추정, 탐색 칸 IPS·A/B로 온라인 효과 검증, 체험 평가 3문항 분석. 모의구매는 학습과 분리'],
        ['신규 사용자·쿠폰','행동 0건 결합(설문 분야가 있으면 MLP·DAE) → 1건부터 MLP + 관심 프로필. 쿠폰은 속성으로 즉시 점수','실제 로그로 결합 비율 재검증, 실시간 카탈로그 연동'],
        ['데이터 부족','인기·유형 기반 시작, 후보 5개 미만 시 있는 만큼, 희소 장르 「더 보기」','체험 평가로 대응 방식 점검'],
        ['품질 점검','Python·JS 일치 20개, 단위·API 테스트 28개, 흐름 테스트','피처 분포·지연·오류율 일별 감시, Coverage·탐색 반응률 주간 점검'],
        ['문제 발생','계산 실패 시 인기 목록으로 대체, 추천은 브라우저에서 계산(API·DB는 기록 적재용)','로그 재전송, 극단 피처 값 상한 처리']])+
      '<p class="ci">보고서 표 25와 같은 내용입니다. 다시 만드는 방법(실행 명령)은 저장소의 <code>README.md</code>와 <code>docs/REPRODUCE.md</code>에 있습니다.</p></section>';
  }});

  /* ---------- 탭 ---------- */
  $('#tabs').innerHTML=panes.map(function(p,i){return '<button type="button" role="tab" data-id="'+p.id+'"><span>0'+(i+1)+'</span>'+p.t+'</button>';}).join('');
  $('#panes').innerHTML=panes.map(function(p){return '<div class="pane" id="p-'+p.id+'" role="tabpanel"><header><h2>'+p.h+'</h2><p>'+p.p+'</p></header>'+p.html()+'</div>';}).join('');
  var done={};
  function show(id){if(!panes.some(function(p){return p.id===id;}))id='data';
    panes.forEach(function(p){$('#p-'+p.id).classList.toggle('on',p.id===id);});
    document.querySelectorAll('#tabs button').forEach(function(b){b.setAttribute('aria-selected',b.dataset.id===id);});
    var p=panes.filter(function(x){return x.id===id;})[0]; if(p.after&&!done[id]){p.after();done[id]=1;}}
  /* v4.5.1: 탭을 누르면 새 탭의 맨 위(탭 바로 아래)에서 시작 */
  function toTop(){var tb=$('#tabs'),y=$('#panes').getBoundingClientRect().top+window.scrollY-(tb.offsetHeight+70);if(window.scrollY>y)window.scrollTo({top:Math.max(0,y)});}
  $('#tabs').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;history.replaceState(null,'','#'+b.dataset.id);show(b.dataset.id);toTop();});
  window.addEventListener('hashchange',function(){show(location.hash.slice(1));});
  /* 오른쪽 끝 태그는 설명이 화면 밖으로 나가지 않게 왼쪽으로 펼침 */
  var VW=window.innerWidth;window.addEventListener('resize',function(){if(!document.querySelector('.tag[data-tip]:focus,.tag[data-tip]:hover'))VW=window.innerWidth;});
  function tipSide(e){var t=e.target.closest&&e.target.closest('.tag[data-tip]');if(!t)return;var r=t.getBoundingClientRect(),w=Math.min(260,VW-24),x=Math.min(0,VW-12-(r.left+w));x=Math.max(x,12-r.left);t.style.setProperty('--tx',Math.round(x)+'px');}
  document.addEventListener('pointerdown',tipSide,true);
  document.addEventListener('focusin',tipSide);document.addEventListener('mouseover',tipSide);
  show(location.hash.slice(1)||'data');
})();
