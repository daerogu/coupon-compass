#!/usr/bin/env node
// 실험 1. 행동이 쌓일수록 숨은 취향을 더 잘 맞히는가 (DB 없이 로컬에서, 웹과 같은 엔진)
//  - 같은 가상 사용자 N명, 같은 숨은 효용 정답, 같은 평가 후보(행동 이력 10건은 모든 k에서 후보에서 뺌)
//  - 바꾸는 것은 모델에 보여 주는 행동 수(0·1·3·5·10건)뿐. 행동 이력은 추천과 무관하게 사용자 자신의 효용으로 미리 뽑아 고정
//  - 비교: 행동 0건 추천, 인기 추천(같은 후보)
//  실행: node sim/exp1.mjs --n 300 --seed 20261210
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHost } from './host.mjs';
import { rng, catalogStats, makeTraits, makeUtility, makeSurvey, UTILITY_VERSION } from './agents.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const N = +opt('--n', 300), SEED = +opt('--seed', 20261210), KS = [0, 1, 3, 5, 10];
const CLOCK = { t: Date.parse('2026-12-10T00:00:00Z') };
let rs = rng(SEED ^ 0x9e3779b9);
const H = loadHost({ rand: () => rs(), now: () => CLOCK.t });
const items = H.CATALOG.items, st = catalogStats(items);

function metrics(top, det, pool, topGenre) {
  const vals = pool.map((id) => det[id]), mu = vals.reduce((x, y) => x + y, 0) / vals.length, sd = Math.sqrt(vals.reduce((x, y) => x + (y - mu) ** 2, 0) / vals.length) || 1;
  const lo = Math.min(...vals), hi = Math.max(...vals), g = (id) => (det[id] - lo) / (hi - lo || 1);
  const ideal = pool.slice().sort((x, y) => det[y] - det[x]), truth = new Set(ideal.slice(0, 10));
  const dcg = (ids) => ids.reduce((s, id, i) => s + g(id) / Math.log2(i + 2), 0);
  return { ndcg: dcg(top) / dcg(ideal.slice(0, 5)), hit10: top.some((id) => truth.has(id)) ? 1 : 0,
    genre: top.filter((id) => H.RECO.BY[id].genre === topGenre).length / top.length, util_z: top.reduce((s, id) => s + (det[id] - mu) / sd, 0) / top.length };
}

const rows = [];
for (let i = 0; i < N; i++) {
  const r = rng((SEED * 2654435761 + i * 40503) >>> 0);
  const traits = makeTraits(r, st), util = makeUtility(traits, items, st, r), survey = makeSurvey(traits, r, H.RECO.REGIONS);
  const topGenre = Object.entries(traits.genre_weights).sort((x, y) => y[1] - x[1])[0][0];
  // 행동 이력 10건: 사용자 자신의 효용으로 뽑음(softmax, 중복 없음)
  const hist = []; const left = items.map((c) => c.id);
  while (hist.length < 10) { const w = left.map((id) => Math.exp(util.U(id) / 0.5)), s = w.reduce((x, y) => x + y, 0); let u = r() * s, j = 0; for (; j < left.length - 1; j++) { u -= w[j]; if (u <= 0) break; } hist.push(left.splice(j, 1)[0]); }
  const pool = left;                                     // 모든 k에서 같은 평가 후보
  const evs = hist.map((id, j) => ({ event_type: 'view', coupon_id: id, source: 'web', event_at: new Date(CLOCK.t - (10 - j) * 600000).toISOString() }));
  for (const k of KS) {
    rs = rng((SEED + i * 7919 + 1) >>> 0);               // k마다 같은 난수 → 탐색 칸 차이는 행동 수 때문만
    const rec = H.recommend({ method_key: 'discover', survey, events: evs.slice(hist.length - k), saved: [], ref_ids: [], k: 5, exclude_ids: hist });
    rows.push({ i, k, model: 'AI 맞춤 추천', ...metrics(rec.items.map((x) => x.coupon_id), util.det, pool, topGenre) });
  }
  const pop = H.recommend({ method_key: 'popular', survey, events: [], saved: [], k: 5, exclude_ids: hist });
  rows.push({ i, k: null, model: '인기 추천', ...metrics(pop.items.map((x) => x.coupon_id), util.det, pool, topGenre) });
}
const mean = (xs) => xs.reduce((x, y) => x + y, 0) / xs.length;
const summ = (f) => { const s = rows.filter(f); return { n: s.length, ndcg: mean(s.map((x) => x.ndcg)), hit10: mean(s.map((x) => x.hit10)), genre: mean(s.map((x) => x.genre)), util_z: mean(s.map((x) => x.util_z)) }; };
const table = KS.map((k) => ({ k, ...summ((x) => x.model === 'AI 맞춤 추천' && x.k === k) })).concat([{ k: '인기', ...summ((x) => x.model === '인기 추천') }]);
// 사용자 단위 부트스트랩: k0 → k10 NDCG 변화
const by = {}; rows.filter((x) => x.model === 'AI 맞춤 추천').forEach((x) => { (by[x.i] = by[x.i] || {})[x.k] = x.ndcg; });
const d = Object.values(by).map((v) => v[10] - v[0]); const br = rng(7), boots = [];
for (let b = 0; b < 1000; b++) { let s = 0; for (let j = 0; j < d.length; j++) s += d[Math.floor(br() * d.length)]; boots.push(s / d.length); }
boots.sort((x, y) => x - y);
const out = { experiment: 'exp1_personalization', utility_version: UTILITY_VERSION, seed: SEED, n_agents: N, ks: KS, table,
  ndcg_gain_k0_k10: { mean: mean(d), ci95: [boots[25], boots[974]] },
  note: '시뮬레이션 조건 안의 검증입니다. 정답은 연구자가 정한 숨은 효용이며 실제 사용자 효과가 아닙니다.' };
fs.mkdirSync(path.join(DIR, 'out'), { recursive: true });
const f = path.join(DIR, 'out', `exp1_n${N}_s${SEED}.json`); fs.writeFileSync(f, JSON.stringify(out, null, 2));
console.table(table.map((t) => ({ 행동: t.k, n: t.n, 'NDCG@5(효용)': t.ndcg.toFixed(3), '정답10 적중': t.hit10.toFixed(3), '선호 장르 일치': t.genre.toFixed(3), '평균 효용(z)': t.util_z.toFixed(2) })));
console.log('NDCG k0→k10', out.ndcg_gain_k0_k10.mean.toFixed(3), 'CI', out.ndcg_gain_k0_k10.ci95.map((x) => x.toFixed(3)).join('~'), '→', path.relative(process.cwd(), f));
