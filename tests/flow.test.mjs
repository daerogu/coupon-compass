// v4.2.1 서비스 체험 전체 흐름 테스트 (jsdom). 실행: node tests/flow.test.mjs
// 확인: 온보딩 → 추천 홈 → 조회·저장·담기 → 비교 추천 → 모의구매 확정 → 리포트,
//       노출↔행동 request_id 연결, 확정 전 장바구니 미집계, 비중 합 100, 기준선 = 첫 노출, 추천 이유 보존, 모델 실패 대체
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
const root = new URL('../apps/web', import.meta.url).pathname;
function boot(breakEngine) {
  const vc = new VirtualConsole(), errs = []; vc.on('jsdomError', e => errs.push(e.message));
  let html = fs.readFileSync(path.join(root, 'experience.html'), 'utf8');
  if (breakEngine) html = html.replace('<script src="assets/js/shop.js"></script>', '<script>window.CCEngine.prototype.recommend=function(){throw new Error("model load failed")}</script><script src="assets/js/shop.js"></script>');
  html = html
    // 테스트는 실제 API로 보내지 않도록 config.js 대신 apiUrl을 비운 설정을 쓴다
    .replace(/<script src="([^"]+)"><\/script>/g, (m, src) => '<script>' + (src === 'config.js' ? "window.CC_CONFIG={apiUrl:'',collectHumanLogs:true};" : fs.readFileSync(path.join(root, src), 'utf8')) + '</script>').replace(/<link[^>]+>/g, '');
  const dom = new JSDOM(html, {runScripts: 'dangerously', virtualConsole: vc, url: 'https://example.test/experience.html', pretendToBeVisual: true});
  const w = dom.window; w.scrollTo = () => {};
  return {w, d: w.document, errs};
}
const {w, d, errs} = boot(false);
const q = s => d.querySelector(s), click = el => el.dispatchEvent(new w.MouseEvent('click', {bubbles: true})), S = () => w.CCState.get();
d.querySelector('input[name=g][value="음식"]').checked = true;
d.querySelector('input[name=region][value="수도권"]').checked = true;
q('#f').dispatchEvent(new w.Event('submit', {bubbles: true, cancelable: true}));
// v6.1: 설문 직후 이용 방법 3단계 → 닫으면 다시 안 뜸 · 쿠폰 이름에 #번호 없음 · 첫 카드 안내
assert.ok(!q('#ov').hidden && d.querySelectorAll('#modal .tut-cell').length === 3 && d.querySelectorAll('#modal .tut-cell .pc').length === 1, '설문 직후 이용 방법 3단계');
click(q('#tutgo')); assert.ok(q('#ov').hidden && w.localStorage.getItem('cc_tut_v1') === '1', '이용 방법 닫으면 기록');
assert.ok([...d.querySelectorAll('.pc h3')].every(h => !/#\d/.test(h.textContent) && /이용권$/.test(h.textContent)), '쿠폰 이름: 지역·업종·정가 이용권');
assert.ok(q('.pgrid.top5 .pc .taphint') && q('.pgrid.top5 .pc .seewhy'), '첫 추천 카드에 「눌러서 추천 이유 보기」');
const top = () => [...d.querySelectorAll('.pgrid.top5 .pc')];
assert.equal(top().length, 5, 'Top-5 카드 5개');
const pcts = [...d.querySelectorAll('.pgrid.top5 .share span:first-child')].map(e => /미만/.test(e.textContent) ? 0 : +e.textContent.match(/\d+/)[0]);   // v6.6: 반올림해 0%인 카드는 「1% 미만」으로 표시
assert.equal(pcts.reduce((a, b) => a + b, 0), 100, '추천 비중 합 100');
assert.ok([...d.querySelectorAll('.pgrid.top5 .share span:first-child')].every(e => !/비중 0%/.test(e.textContent)), '추천 비중 0% 표시 없음');
assert.deepEqual(S().baseline, S().exposures[0].coupon_ids, '기준선 = 첫 노출');
// 같은 Top-5 재렌더 시 노출 중복 없음
click(q('[data-genre="음식"]')); assert.equal(S().exposures.length, 1, '목록이 같으면 노출 재기록 없음');
// 조회: 이유 보존 + request_id 연결
click(top()[2].querySelector('h3')); assert.ok(q('.reason2'), '상세 모달에 추천 이유 표시'); click(q('#mc'));
{ // v6.1: 눌러 본 직후에도 추천 5칸은 그대로, 「본 혜택」 표시 + 「새 추천 보기」 띠. 누르면 새로 계산·노출 기록
  const ids0 = S().exposures[0].coupon_ids, now = top().map(c => c.dataset.id);
  assert.equal(JSON.stringify(now), JSON.stringify(ids0), '눌러 본 뒤에도 추천 5칸 유지'); assert.ok(top()[2].querySelector('.seenb'), '본 혜택 표시');
  assert.ok(q('[data-refresh]'), '새 추천 보기 띠'); assert.equal(S().exposures.length, 1, '새 추천 보기 전에는 노출 재기록 없음');
  click(q('[data-refresh]')); assert.ok(!top().map(c => c.dataset.id).includes(ids0[2]), '새 추천에서는 본 혜택이 빠짐'); assert.equal(S().exposures.length, 2, '새 추천 = 새 노출 기록');
}
click(top()[0].querySelector('[data-heart]'));
click(top()[0].querySelector('[data-cart]')); click(top()[1].querySelector('[data-cart]'));
// 비교 추천: 펼쳤을 때만 노출 기록
const before = S().exposures.filter(x => x.method_key.startsWith('method_')).length; assert.equal(before, 0);
const box = q('#cmpbox'); box.open = true; box.dispatchEvent(new w.Event('toggle'));
assert.ok(S().exposures.some(x => x.method_key === 'method_popular'), '비교 추천 펼치면 노출 기록');
click(q('#cmpbox .pc h3')); click(q('#mc'));
// 확정 전 리포트: 모의구매 0건
click(q('[data-nav=report]')); assert.ok(q('.ph-hero.empty2'), '확정 전 장바구니는 모의구매로 집계하지 않음(유형 보류)');
click(q('[data-nav=cart]')); click(q('[data-confirm]'));
assert.equal([...d.querySelectorAll('.rep-sum .stat')].find(x => /선택한 혜택/.test(x.textContent)).querySelector('b').textContent, '2개', '확정 후 2개');
assert.ok([...d.querySelectorAll('.rep-sum .stat')].some(x => /정가 대비 할인 혜택/.test(x.textContent)) && !/아낀/.test(d.querySelector('.rep-sum').textContent), 'v4.4: 할인 금액은 「정가 대비 할인 혜택」으로만 표시');
assert.ok(q('.ph-hero h2') && /잠정/.test(q('.ph-hero .eyebrow').textContent), '2건이면 유형은 잠정 표시');
assert.equal(d.querySelectorAll('.ax').length, 4, '성향 축 4개');
assert.equal(d.querySelectorAll('.dex .dc').length, 8, '소비 유형 도감 8개');
assert.ok(/가까운 유형/.test((d.querySelector('.dex .dc.me .me-tag')||{}).textContent||''), '잠정이면 도감에 「가까운 유형」으로 표시');
assert.ok(d.querySelector('.trait mark.hl'), '특징 문장 형광펜');
// 유형 규칙 단위 확인: 같은 장르 3건 확정 → 취향 확고형
const P = w.buildReport(Object.assign({}, S(), {confirmedIds: w.CATALOG.items.filter(c => c.genre === '음식').slice(0, 3).map(c => c.id), saved: [], events: [], exposures: []})).persona;
assert.equal(P.key, 'focus', '같은 장르 3건 → 취향 확고형');
assert.equal(P.ruleVersion, 'persona-v4.3.1', '유형 규칙 v4.3.1');
const food = w.CATALOG.items.filter(c => c.genre === '음식'), other = w.CATALOG.items.filter(c => c.genre === '택배·배송');
const P2 = w.buildReport(Object.assign({}, S(), {survey: null, confirmedIds: [food[0].id, food[1].id, other[0].id], saved: [], events: [], exposures: []})).persona;
assert.ok(P2.key !== 'focus' && P2.secondary.includes('한 분야 집중'), 'v4.3: 2/3을 겨우 넘긴 취향 확고형은 대표가 아니라 보조 특징');
assert.equal(P2.axes[2].l, '한 분야 집중', '설문 생략 시 셋째 축은 선택 분야 다양성');
assert.equal(P2.axes[0].l, '낮은 할인율', '축 명칭은 관측값 기준');
const one = w.buildReport(Object.assign({}, S(), {confirmedIds: [food[0].id]})).persona;
assert.ok(one.provisional, '1건은 잠정');
// 보조 특징: 여러 유형 조건을 동시에 만족하면 대표 1개 + 나머지는 secondary
const cheap = w.CATALOG.items.slice().sort((a, b) => a.disc - b.disc).filter((c, i, a) => a.findIndex(x => x.genre === c.genre) === i).slice(0, 4);
const P3 = w.buildReport(Object.assign({}, S(), {survey: {genres: ['호텔·료칸'], price: 'any', rate: 'any', region: 'any', priority: 'price'}, confirmedIds: cheap.map(c => c.id), saved: [], events: [], exposures: []})).persona;
assert.ok(['smart', 'discover'].includes(P3.key) && P3.secondary.length >= 1, '저가·설문 밖 선택 → 대표 + 보조 특징');
const ex = JSON.parse(w.CCState.exportJSON({report: {type: 'x'}}));
assert.ok(ex.budget && Array.isArray(ex.confirmed_ids) && ex.confirmed === true && ex.report, 'JSON에 예산·확정 목록·리포트 포함');
const rids = new Set(S().exposures.map(x => x.request_id));
const linked = S().events.filter(e => e.request_id);
assert.ok(linked.length >= 5 && linked.every(e => rids.has(e.request_id)), '모든 request_id가 노출 기록과 연결');
const buys = S().events.filter(e => e.event_type === 'simulated_purchase');
assert.ok(buys.length === 2 && buys.every(e => e.origin_surface === 'ai_top5' && e.rank && rids.has(e.request_id)), '모의구매에 출처·순위 연결');
// v6.0: 리포트 아래 실제 혜택 예시(성향 맞춤 2개) · 세상의 모든 쿠폰 연결 · 대표 유형 보관
const V6 = S().personaKey;
assert.ok(V6, '확정 후 대표 유형이 상태에 보관됨');
if (V6) {
  assert.ok(q('.rb-wrap') && d.querySelectorAll('.rb-wrap .bc').length === 2, '리포트 아래 실제 혜택 예시 2개');
  assert.ok(q('.rb-soon a').getAttribute('href') === 'coupons.html?type=' + S().personaKey, '세상의 모든 쿠폰 링크에 내 유형');
  const picks = [...d.querySelectorAll('.rb-wrap .bc')].map(e => e.dataset.bid);
  assert.ok(picks.every(id => w.CCB.by[id].types.includes(S().personaKey)), '예시 혜택은 모두 내 유형에 맞는 것');
  assert.ok(S().resultSig, '확정 결과 기록 1회');
}
assert.equal(w.CCState.logging(), false, 'apiUrl이 비어 있으면 익명 기록도 보내지 않음');
// 재체험 시 화면 상태 초기화
click(q('[data-gohome-genre]')); assert.ok(q('[data-genre][aria-pressed="true"]').dataset.genre !== 'all', '관심 장르 필터 적용');
click(q('[data-nav=report]')); click(q('#again'));
d.querySelector('#skip').dispatchEvent(new w.MouseEvent('click', {bubbles: true}));
assert.equal(q('[data-genre][aria-pressed="true"]').dataset.genre, 'all', '재체험 시 장르 필터 초기화');
// v4.5.2: 저장 → 해제 → 재저장은 1건만 반영, 사실 기반 이유, 찜 판정 시점
const cid = w.CATALOG.items[3].id, t0 = new Date().toISOString();
const evs = [{event_type: 'save', coupon_id: cid, event_at: t0}, {event_type: 'unsave', coupon_id: cid, event_at: t0}, {event_type: 'save', coupon_id: cid, event_at: t0}];
assert.equal(w.CC_RECO.effectiveEvents(evs, [cid]).filter(e => e.event_type === 'save').length, 1, '재저장은 최근 save 1건만');
const fr = w.getRecommendations({method_key: 'discover', survey: {genres: ['음식'], price: 'any', rate: 'any', region: 'any'}, events: [], saved: [], k: 5});
assert.ok(fr.items.some(i => i.fact && /관심 분야/.test(i.fact)) || fr.items.every(i => i.fact === '' || typeof i.fact === 'string'), '사실 기반 이유 필드');
const pl = (later) => { const ids = food.slice(2, 5).map(c => c.id), e = [];
  ids.forEach(id => { if (!later) e.push({event_type: 'save', coupon_id: id}); e.push({event_type: 'simulated_purchase', coupon_id: id}); if (later) e.push({event_type: 'save', coupon_id: id}); });
  return w.buildReport(Object.assign({}, S(), {budget: 3000, confirmedIds: ids, saved: ids, events: e, exposures: []})).persona; };
const hasP = P => P.key === 'planner' || JSON.stringify(P.secondary || []).includes('planner') || JSON.stringify(P.secondary || []).includes('찜한');
assert.ok(hasP(pl(false)) && !hasP(pl(true)), '찜 판정은 모의구매 이전 저장 기준');
// 취소 후 재확정: 마지막 유효 확정 시점의 저장 상태로 판정
const rc = (() => { const ids = food.slice(2, 5).map(c => c.id), e = [];
  ids.forEach(id => e.push({event_type: 'simulated_purchase', coupon_id: id}));
  ids.forEach(id => { e.push({event_type: 'simulated_cancel', coupon_id: id}); e.push({event_type: 'save', coupon_id: id}); e.push({event_type: 'simulated_purchase', coupon_id: id}); });
  return w.buildReport(Object.assign({}, S(), {budget: 3000, confirmedIds: ids, saved: ids, events: e, exposures: []})).persona; })();
assert.ok(hasP(rc), '재확정 시점에 저장돼 있었으면 찜 선택으로 셈');
assert.deepEqual(errs, [], 'JS 오류 없음');
// 모델 실패 시 인기 기반 대체
const F = boot(true);
F.d.querySelector('#skip').dispatchEvent(new F.w.MouseEvent('click', {bubbles: true}));
assert.equal(F.d.querySelectorAll('.pgrid.top5 .pc').length, 5, '모델 실패 시에도 5개');
assert.equal(F.w.CCState.get().exposures[0].method_key, 'fallback_popular', '대체 추천으로 기록');
assert.equal(F.d.querySelector('.sh .tag').textContent, '인기순 대체 추천', '대체 추천일 때 모델명 대신 대체 표시');
{ const m = (q("#app").textContent + q("footer").textContent).match(/[\s\S]{0,60}Ponpare[\s\S]{0,40}/); assert.ok(!m, '체험 화면에 데이터 출처 문구 없음: ' + (m && m[0])); }
console.log('flow ok · exposures', S().exposures.length, '· linked events', linked.length, '· v6 report persona', V6);
