#!/usr/bin/env node
// 점검 실험 ②·③ (DB에 적재하지 않음). 본 실험(run.mjs)과 같은 엔진·같은 체험 절차·같은 효용 함수(U1)를 쓰고, 숨은 성향만 정해 준다.
//   ② 유형별 점검: 8가지 소비 유형마다 「그 유형답게 행동하도록」 숨은 성향을 정한 가상 사용자 30명씩(240명)
//      → 유형이 실제로 판정되는가(도달), 의도한 유형으로 판정되는 비율(일관성), 어디로 잘못 가는가(혼동표), 유형별 실제 혜택 연결
//      ※ 유형을 정해 놓고 만든 사용자이므로 「리포트가 사람의 성향을 맞힌다」는 근거가 아니라 판정 규칙의 동작·일관성 점검이다.
//   ③ 상황별 점검: 행동이 적은 사용자 · 둘러보는 도중 관심이 바뀌는 사용자 · 설문과 실제 취향이 다른 사용자 각 20명
//   실행: node sim/checks.mjs [--seed 20261212] [--per-type 30] [--per-scenario 20]
//   결과: sim/out/check_types_s<seed>_<유형 규칙 버전>.json·csv, sim/out/check_scenarios_s<seed>.json·csv
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHost } from './host.mjs';
import { rng, catalogStats } from './agents.mjs';
import { simulateSession, CLOCK, SIM_VERSION } from './run.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const a = process.argv.slice(2), arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? +a[i + 1] : d; };
const SEED = arg('--seed', 20261212), PER_TYPE = arg('--per-type', 30), PER_SC = arg('--per-scenario', 20);
const PV = a.includes('--profiles-v2') ? 'p2' : 'p1', ONLY_TYPES = a.includes('--only-types');   // p2: 유형과 무관한 분야 취향을 고르게 해서 그 유형의 기준이 선택을 좌우하게 한 설계
const OUT = path.join(DIR, 'out'); fs.mkdirSync(OUT, { recursive: true });

const H = loadHost({ rand: rng(SEED ^ 0x5bd1e995), now: () => CLOCK.t });
const st = catalogStats(H.CATALOG.items), BY = H.RECO.BY;
const ORDER = ['focus', 'discover', 'hunter', 'premium', 'smart', 'careful', 'planner', 'balanced'];
const NAME = Object.fromEntries(ORDER.map((k) => [k, H.PERSONA.TYPES[k].name]));
const cnt = {}; H.CATALOG.items.forEach((c) => { cnt[c.genre] = (cnt[c.genre] || 0) + 1; });
const BIG = Object.keys(cnt).filter((g) => cnt[g] >= 9 && g !== '기타');          // 쿠폰이 9개 이상인 분야만 주력 분야로 쓴다
const MID = Object.keys(cnt).filter((g) => cnt[g] >= 13 && g !== '기타');
const EXP = ['호텔·료칸', '음식', '레슨', '레저', '릴랙세이션', '에스테'];
// 실제 혜택 예시(리포트 하단): 유형마다 연결되는 혜택 수
const bctx = { window: {} }; vm.createContext(bctx); vm.runInContext(fs.readFileSync(path.join(DIR, '..', 'apps/web/data/benefits.js'), 'utf8'), bctx);
const PICKS = bctx.window.CC_BENEFITS.picks;

// ---------- 숨은 성향 도우미 ----------
const weights = (main, share, r) => {                 // main 분야들에 share를 나누고 나머지는 조금씩
  const gs = st.genres, rest = gs.filter((g) => !main.includes(g)), w = {};
  main.forEach((g, i) => { w[g] = Array.isArray(share) ? share[i] : share / main.length; });
  const left = 1 - Object.values(w).reduce((x, y) => x + y, 0);
  const raw = rest.map(() => r.gamma(1)), s = raw.reduce((x, y) => x + y, 0) || 1;
  rest.forEach((g, i) => { w[g] = left * raw[i] / s; });
  return Object.fromEntries(gs.map((g) => [g, +(w[g] || 0).toFixed(4)]));
};
const spread = (r) => weights([], 0, r);
const top1 = (t) => Object.entries(t.genre_weights).sort((x, y) => y[1] - x[1])[0][0];
const set = (t, o) => Object.assign(t, o, { survey_answered: true });

// ② 유형별 숨은 성향(효용 함수 U1의 계수 범위 안에서 정함. 프리미엄만 가격 민감도를 음수로 넓혀 「비싼 혜택을 더 원함」을 표현)
const PROFILE = {
  focus: (t, r) => set(t, { genre_weights: weights([r.pick(BIG)], 0.9, r), preference_concentration: 0.95, novelty_preference: 0.05 }),
  discover: (t, r) => set(t, { genre_weights: spread(r), preference_concentration: 0.2, novelty_preference: 0.85 }),
  hunter: (t, r) => set(t, { genre_weights: spread(r), preference_concentration: 0.2, discount_sensitivity: 0.97, price_sensitivity: 0.4, novelty_preference: 0.5 }),
  premium: (t, r) => set(t, { genre_weights: weights(['호텔·료칸', '음식', '레슨', '레저'], [0.45, 0.2, 0.2, 0.1], r), price_sensitivity: -0.8, discount_sensitivity: 0.3 }),
  smart: (t, r) => set(t, { price_sensitivity: 0.98, planning_tendency: 0.2 }),
  careful: (t, r) => set(t, { browse_count: 20, planning_tendency: 0.35, novelty_preference: 0.4 }),
  planner: (t, r) => set(t, { planning_tendency: 0.95, price_sensitivity: 0.05, browse_count: 14 }),
  balanced: (t, r) => set(t, { preference_concentration: 0.5, price_sensitivity: 0.5, discount_sensitivity: 0.5, planning_tendency: 0.5, novelty_preference: 0.4, browse_count: 8 }),
};
// p2(더 뚜렷한 설계): 유형과 상관없는 분야 취향은 고르게(flat) 두어, 효용에서 분야 항목이 선택을 좌우하지 않고 그 유형의 기준(할인·가격·계획 등)이 드러나게 한다.
const flat = (gs) => Object.fromEntries(st.genres.map((g) => [g, gs.includes(g) ? +(1 / gs.length).toFixed(4) : 0.0001]));
const ALL = st.genres.filter((g) => g !== '기타');
const PROFILE2 = {
  focus: (t, r) => set(t, { genre_weights: weights([r.pick(BIG)], 0.95, r), preference_concentration: 0.98, novelty_preference: 0.02, planning_tendency: 0.6 }),
  discover: (t, r) => set(t, { genre_weights: flat(ALL), preference_concentration: 0.1, novelty_preference: 0.9, planning_tendency: 0.6 }),
  hunter: (t, r) => set(t, { genre_weights: flat(ALL), preference_concentration: 0.1, discount_sensitivity: 1.0, price_sensitivity: 0.3, novelty_preference: 0.6, planning_tendency: 0.6, browse_count: 10 }),
  premium: (t, r) => set(t, { genre_weights: flat(EXP.filter((g) => st.genres.includes(g))), price_sensitivity: -1.0, discount_sensitivity: 0.3, planning_tendency: 0.7 }),
  smart: (t, r) => set(t, { genre_weights: flat(ALL), price_sensitivity: 1.0, discount_sensitivity: 0.5, planning_tendency: 0.6 }),
  careful: (t, r) => set(t, { genre_weights: flat(ALL), browse_count: 20, planning_tendency: 0.6, novelty_preference: 0.4 }),
  planner: (t, r) => set(t, { genre_weights: flat(ALL), planning_tendency: 1.0, price_sensitivity: 0.0, browse_count: 14 }),
  balanced: (t, r) => set(t, { genre_weights: flat(ALL), preference_concentration: 0.5, price_sensitivity: 0.5, discount_sensitivity: 0.5, planning_tendency: 0.5, novelty_preference: 0.4, browse_count: 8 }),
};
const SURVEY2 = {
  discover: (t, r) => ({ genres: [r.pick(BIG)], price: 'any', rate: 'any', region: 'any', priority: 'category' }),
  balanced: (t, r) => ({ genres: ALL.slice(), price: 'any', rate: 'any', region: 'any', priority: 'category' }),
  hunter: (t, r) => ({ genres: ALL.slice(), price: 'any', rate: '50', region: 'any', priority: 'discount' }),
  smart: (t, r) => ({ genres: ALL.slice(), price: 'low', rate: 'any', region: 'any', priority: 'price' }),
  premium: (t, r) => ({ genres: EXP.filter((g) => st.genres.includes(g)), price: 'high', rate: 'any', region: 'any', priority: 'category' }),
  careful: (t, r) => ({ genres: ALL.slice(), price: 'any', rate: 'any', region: 'any', priority: 'category' }),
  planner: (t, r) => ({ genres: ALL.slice(), price: 'any', rate: 'any', region: 'any', priority: 'category' }),
};
// 새로운 취향 발견자: 설문에는 실제로 덜 좋아하는 분야 하나만 고른다(설문과 실제 선택이 갈리게)
const SURVEY = {
  discover: (t, r) => ({ genres: [BIG.slice().sort((x, y) => t.genre_weights[x] - t.genre_weights[y])[0]], price: 'any', rate: 'any', region: 'any', priority: 'category' }),
};

// ③ 상황별
const SCEN = {
  low_activity: { label: '행동이 적은 사용자', opt: () => ({ profile: (t, r) => { t.browse_count = 1 + Math.floor(r() * 2); } }) },
  interest_shift: { label: '둘러보는 도중 관심이 바뀌는 사용자', opt: (i) => {
    const A = MID[i % MID.length], B = MID[(i + 1 + Math.floor(i / MID.length)) % MID.length];   // A ≠ B (MID가 2개 이상일 때)
    return { meta: { A, B }, profile: (t, r) => set(t, { genre_weights: weights([A], 0.85, r), novelty_preference: 0.1, browse_count: 16 }),
      survey: () => null, extra: genreFilter, shift: { at: 8, profile: (t, r) => { t.genre_weights = weights([B], 0.85, r); } } }; } },
  survey_mismatch: { label: '설문과 실제 취향이 다른 사용자', opt: (i) => {
    const X = MID[i % MID.length], Y = MID[(i + 2) % MID.length];
    return { meta: { X, Y }, profile: (t, r) => set(t, { genre_weights: weights([X], 0.85, r), novelty_preference: 0.1, browse_count: 12 }),
      extra: genreFilter, survey: (t) => ({ genres: [Y], price: t.price_sensitivity > 0.5 ? 'high' : 'low', rate: 'any', region: 'any', priority: 'category' }) }; } },
};

// 웹의 분야 필터처럼, 지금 가장 좋아하는 분야의 혜택 중 아직 안 본 것 5개를 후보에 더한다(③의 관심 전환·설문 불일치 사용자만)
const byGenre = {}; H.CATALOG.items.forEach((c) => { (byGenre[c.genre] = byGenre[c.genre] || []).push(c.id); });
const genreFilter = (t, viewed, topIds, r) => { const pool = byGenre[top1(t)].filter((id) => !viewed.has(id) && !topIds.includes(id)), out = [];
  while (out.length < Math.min(5, pool.length)) { const id = r.pick(pool); if (!out.includes(id)) out.push(id); } return out; };
const genreShare = (ids, gs) => ids.length ? ids.filter((id) => gs.includes(BY[id].genre)).length / ids.length : 0;
const r3 = (x) => (x == null || Number.isNaN(x) ? null : Math.round(x * 1000) / 1000);
const mean = (xs) => (xs.length ? xs.reduce((p, q) => p + q, 0) / xs.length : null);
let T0 = Date.parse('2026-12-12T00:00:00Z');
const run = (runId, i, opt) => { try { const s = simulateSession(H, st, i, runId, SEED, T0 + i * 900000, { ...opt, debug: true }); return s; } catch (e) { return { error: e.message }; } };

// ---------- ② ----------
const typeRows = [], confusion = Object.fromEntries(ORDER.map((k) => [k, Object.fromEntries(ORDER.map((j) => [j, 0]))]));
const byType = {};
for (const k of ORDER) {
  const runId = `check-type-${k}`, rows = [];
  for (let i = 0; i < PER_TYPE; i++) {
    const s = run(runId, i, PV === 'p2' ? { profile: PROFILE2[k], survey: SURVEY2[k] } : { profile: PROFILE[k], survey: SURVEY[k] });
    const res = s.result || null;
    const row = { intended: k, agent: `${runId}-${i + 1}`, error: s.error || null, reached_report: !!res, n_confirmed: res ? res.confirmed_ids.length : 0,
      judged: res ? res.persona_key : null, provisional: res ? res.persona_provisional : null, secondary: res ? res.secondary_keys.join('|') : '',
      rate_pct: res ? res.axes.rate : null, price_pct: res ? res.axes.price : null, field: res ? res.axes.field : null, budget_use: res ? res.axes.budget : null,
      n_explored: res ? res.n_explored_unique : null, n_behavior: s.debug ? s.debug.n_behavior : null, rule: res ? res.persona_rule_version : null };
    rows.push(row); typeRows.push(row);
    if (row.judged) confusion[k][row.judged]++;
  }
  const rep = rows.filter((x) => x.reached_report), full = rep.filter((x) => !x.provisional);
  byType[k] = { name: NAME[k], n: rows.length, errors: rows.filter((x) => x.error).length, reached_report: rep.length,
    provisional: rep.filter((x) => x.provisional).length, judged_as_intended: rep.filter((x) => x.judged === k).length,
    judged_as_intended_full: full.filter((x) => x.judged === k).length, n_full: full.length,
    intended_in_secondary: rep.filter((x) => x.judged !== k && x.secondary.split('|').includes(k)).length,
    consistency: r3(rep.length ? rep.filter((x) => x.judged === k).length / rep.length : null),
    consistency_full: r3(full.length ? full.filter((x) => x.judged === k).length / full.length : null),
    real_benefits_linked: (PICKS[k] || []).length };
}
const RULE = (typeRows.find((x) => x.rule) || {}).rule || 'unknown';
const reachedTypes = ORDER.filter((k) => ORDER.some((j) => confusion[j][k] > 0));
const typesOut = { experiment: '② 유형별 점검', profiles: PV === 'p2' ? 'p2: 유형과 무관한 분야 취향은 고르게, 설문도 그 유형답게' : 'p1: 유형 기준만 정하고 나머지는 무작위', seed: SEED, per_type: PER_TYPE, simulator_version: SIM_VERSION, rule_version: RULE, utility: 'U1 (프리미엄만 가격 민감도 −0.8로 확장)',
  note: '유형을 정해 만든 가상 사용자로 판정 규칙의 동작·일관성을 점검한 것이며, 사람의 성향을 맞히는 정확도 근거가 아니다.',
  summary: { n: typeRows.length, errors: typeRows.filter((x) => x.error).length, reached_report: typeRows.filter((x) => x.reached_report).length,
    types_reached: reachedTypes.length, types_reached_list: reachedTypes,
    overall_consistency: r3(mean(ORDER.map((k) => byType[k].consistency))), overall_consistency_full: r3(mean(ORDER.map((k) => byType[k].consistency_full).filter((x) => x != null))) },
  by_type: byType, confusion };
fs.writeFileSync(path.join(OUT, `check_types_s${SEED}_${RULE}${PV === 'p2' ? '_p2' : ''}.json`), JSON.stringify(typesOut, null, 2));
const csv = (rows) => { const ks = Object.keys(rows[0]); return [ks.join(',')].concat(rows.map((r) => ks.map((k) => (r[k] == null ? '' : String(r[k]).replace(/,/g, ';'))).join(','))).join('\n') + '\n'; };
fs.writeFileSync(path.join(OUT, `check_types_s${SEED}_${RULE}${PV === 'p2' ? '_p2' : ''}.csv`), csv(typeRows));

if (ONLY_TYPES) { console.log(JSON.stringify(typesOut.summary)); process.exit(0); }
// ---------- ③ ----------
const scOut = { experiment: '③ 상황별 점검', seed: SEED, per_scenario: PER_SC, simulator_version: SIM_VERSION, scenarios: {} }, scRows = [];
for (const [key, def] of Object.entries(SCEN)) {
  const runId = `check-sc-${key}`, rows = [];
  for (let i = 0; i < PER_SC; i++) {
    const opt = def.opt(i), s = run(runId, i, opt), res = s.result || null, ex = s.exposures || [];
    const first = ex[0] ? ex[0].coupon_ids : [], last = ex.length ? ex[ex.length - 1].coupon_ids : [];
    const row = { scenario: key, agent: `${runId}-${i + 1}`, error: s.error || null, n_behavior: s.debug ? s.debug.n_behavior : (s.events || []).filter((e) => ['view', 'save'].includes(e.event_type)).length,
      reached_report: !!res, provisional: res ? res.persona_provisional : null, judged: res ? res.persona_key : null,
      first_mode: ex[0] ? ex[0].mode : null, last_mode: ex.length ? ex[ex.length - 1].mode : null };
    if (key === 'interest_shift') {
      const pre = ex[s.shift_exposure] ? ex[s.shift_exposure].coupon_ids : first;
      Object.assign(row, { A: opt.meta.A, B: opt.meta.B, top5_A_first: r3(genreShare(first, [opt.meta.A])), top5_A_at_shift: r3(genreShare(pre, [opt.meta.A])), top5_A_last: r3(genreShare(last, [opt.meta.A])),
        top5_B_at_shift: r3(genreShare(pre, [opt.meta.B])), top5_B_last: r3(genreShare(last, [opt.meta.B])) });
    }
    if (key === 'survey_mismatch') {
      Object.assign(row, { real: opt.meta.X, survey: opt.meta.Y, top5_survey_first: r3(genreShare(first, [opt.meta.Y])), top5_survey_last: r3(genreShare(last, [opt.meta.Y])),
        top5_real_first: r3(genreShare(first, [opt.meta.X])), top5_real_last: r3(genreShare(last, [opt.meta.X])), outside_survey_axis: res ? res.axes.field : null,
        report_flags_difference: !!(s.debug && s.debug.traits_text.some((t) => /설문과 다른 분야/.test(t))) });
    }
    rows.push(row); scRows.push(row);
  }
  const rep = rows.filter((x) => x.reached_report), m = (f) => r3(mean(rows.map(f).filter((v) => v != null)));
  const sum = { label: def.label, n: rows.length, errors: rows.filter((x) => x.error).length, reached_report: rep.length, mean_behaviors: m((x) => x.n_behavior),
    provisional_share: r3(rep.length ? rep.filter((x) => x.provisional).length / rep.length : null) };
  if (key === 'low_activity') {
    const modes = {}; rows.forEach((x) => { modes[x.last_mode] = (modes[x.last_mode] || 0) + 1; }); sum.last_reco_mode = modes;
  }
  if (key === 'interest_shift') Object.assign(sum, { top5_A_at_shift: m((x) => x.top5_A_at_shift), top5_A_last: m((x) => x.top5_A_last), top5_B_at_shift: m((x) => x.top5_B_at_shift), top5_B_last: m((x) => x.top5_B_last),
    note: '둘러보기 8번째에 주력 분야를 A → B로 바꿈(분야 필터로 관심 분야를 직접 찾아봄). 추천 상위 5개 중 A·B 분야 비율을 바뀌는 시점과 마지막에 비교' });
  if (key === 'survey_mismatch') Object.assign(sum, { top5_survey_first: m((x) => x.top5_survey_first), top5_survey_last: m((x) => x.top5_survey_last), top5_real_first: m((x) => x.top5_real_first), top5_real_last: m((x) => x.top5_real_last),
    mean_outside_survey_axis: m((x) => x.outside_survey_axis), report_flags_difference_share: r3(rep.length ? rep.filter((x) => x.report_flags_difference).length / rep.length : null),
    judged_discover: rep.filter((x) => x.judged === 'discover').length, note: '실제로는 X 분야를 좋아하지만 설문에는 Y 분야를 고름' });
  scOut.scenarios[key] = sum;
}
fs.writeFileSync(path.join(OUT, `check_scenarios_s${SEED}.json`), JSON.stringify(scOut, null, 2));
fs.writeFileSync(path.join(OUT, `check_scenarios_s${SEED}.csv`), csv(scRows.map((r) => ({ scenario: r.scenario, agent: r.agent, error: r.error, n_behavior: r.n_behavior, reached_report: r.reached_report, provisional: r.provisional, judged: r.judged,
  first_mode: r.first_mode, last_mode: r.last_mode, top5_A_at_shift: r.top5_A_at_shift ?? '', top5_B_last: r.top5_B_last ?? '', top5_survey_first: r.top5_survey_first ?? '', top5_real_last: r.top5_real_last ?? '', report_flags_difference: r.report_flags_difference ?? '' }))));
console.log(JSON.stringify({ types: typesOut.summary, by_type: Object.fromEntries(ORDER.map((k) => [k, [byType[k].reached_report, byType[k].provisional, byType[k].judged_as_intended, byType[k].consistency_full]])), scenarios: scOut.scenarios }, null, 1));
