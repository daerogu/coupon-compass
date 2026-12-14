// node tests/parity.test.mjs : JS 엔진이 Python 엔진과 같은 Top-5·점수·이유·탐색 칸·확률 3필드를 내는지 검사 (같은 난수 입력)
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
// v4: package.json이 "type":"module"이면 require가 engine.js를 ESM으로 읽어 module.exports가 비고
// (Node 22: 'Engine is not a constructor'), 엔진은 globalThis.CCEngine에만 등록된다 → 둘 다 지원
const _mod = require('../apps/web/assets/js/engine.js');
const Engine = typeof _mod === 'function' ? _mod : (_mod && _mod.default) || globalThis.CCEngine;
const M = JSON.parse(fs.readFileSync(new URL('../apps/api/model_web.json', import.meta.url)));
const cases = JSON.parse(fs.readFileSync(new URL('./cases.json', import.meta.url)));
// 내보내기에서 서비스 규칙이 빠져도 두 엔진의 결과는 서로 같을 수 있으므로, 규칙 값과 JS·JSON 가중치 동일 여부를 따로 확인한다.
assert.equal(M.web_genre_cap, 2);
assert.deepEqual(M.k0_blend_survey, {mlp: 1, pop_type: 0, dae: 1});
const wrapper = fs.readFileSync(new URL('../apps/web/data/model.js', import.meta.url), 'utf8');
const line = wrapper.split('\n').find(s => s.startsWith('window.CC_MODEL='));
assert.ok(line, '웹 가중치(model.js)에 window.CC_MODEL 줄이 없음');
assert.deepEqual(JSON.parse(line.slice('window.CC_MODEL='.length, -1)), M);
const E = new Engine(M); let fail = 0, maxd = 0, capViol = 0;
for (const [i, c] of cases.entries()) {
  const r = E.recommend(c.survey, c.events, 5, { rand: c.rand });   // v4.1: 같은 균등난수로 탐색 칸 비교
  const ids = r.items.map(x => x.coupon_id), sc = r.items.map(x => x.score), rs = r.items.map(x => x.reason_code);
  const diff = (a, b) => Math.max(0, ...a.map((v, j) => Math.abs(v - b[j])));
  const d = Math.max(diff(sc, c.expect.scores), diff(r.items.map(x => x.display_share), c.expect.share),
                     diff(r.items.map(x => x.base_softmax_prob), c.expect.base), diff(r.items.map(x => x.conditional_selection_prob), c.expect.cond));
  maxd = Math.max(maxd, d);
  const ok = r.mode === c.expect.mode && r.policy === c.expect.policy && JSON.stringify(ids) === JSON.stringify(c.expect.ids) && d < 1e-6
    && JSON.stringify(rs) === JSON.stringify(c.expect.reasons) && JSON.stringify(r.items.map(x => x.is_explore)) === JSON.stringify(c.expect.explore);
  if (M.web_genre_cap) { const gc = {}; ids.forEach((id) => { const g = E.cat[E.idx[id]].g; gc[g] = (gc[g] || 0) + 1; }); if (Math.max(...Object.values(gc)) > M.web_genre_cap) capViol++; }   // v6.1: 같은 분야 상한
  if (!ok) { fail++; console.log('FAIL case', i, { mode: [r.mode, c.expect.mode], policy: [r.policy, c.expect.policy], ids, exp: c.expect.ids, rs, expR: c.expect.reasons, d }); }
}
console.log(`${cases.length - fail}/${cases.length} cases match, max diff (score·share·base·cond) ${maxd.toExponential(2)}` + (M.web_genre_cap ? ` · 같은 분야 ${M.web_genre_cap}칸 초과 ${capViol}건` : ''));
process.exit(fail || capViol ? 1 : 0);
