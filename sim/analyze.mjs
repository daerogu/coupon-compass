#!/usr/bin/env node
// 시뮬레이션 결과 분석 (실험 2·3 + 적재 요약). 입력: sim/out/<sim_run_id>.jsonl (run.mjs가 DB로 보낸 것과 같은 행)
//   node sim/analyze.mjs sim/out/main-300-....jsonl
// DB 쪽 숫자는 supabase/post_load_checks.sql 과 card_response_list·sim_agent_results 뷰로 같은 값을 다시 확인한다.
// 해석 원칙: 「추천 목록 기준」 반응률이며 실제 화면 노출 기준이 아니다. 탐색 칸 비교는 기술통계이지 인과 효과가 아니다.
import fs from 'node:fs';
import path from 'node:path';

const file = process.argv[2]; if (!file) { console.error('usage: node sim/analyze.mjs <jsonl>'); process.exit(1); }
const L = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const run = L.find((x) => x.table === 'sim_runs').row, S = L.filter((x) => x.table === 'session').map((x) => x.row);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const r3 = (x) => (Number.isFinite(x) ? +x.toFixed(3) : null);
function spearman(x, y) {
  const rank = (v) => { const o = v.map((a, i) => [a, i]).sort((a, b) => a[0] - b[0]), r = Array(v.length); let i = 0;
    while (i < o.length) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2 + 1; i = j + 1; } return r; };
  const a = rank(x), b = rank(y), ma = mean(a), mb = mean(b); let n = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return n / Math.sqrt(da * db);
}
function bootCI(x, y, B = 1000) { let s = 12345; const rnd = () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; const v = [];
  for (let b = 0; b < B; b++) { const xi = [], yi = []; for (let i = 0; i < x.length; i++) { const j = Math.floor(rnd() * x.length); xi.push(x[j]); yi.push(y[j]); } v.push(spearman(xi, yi)); }
  v.sort((a, b) => a - b); return [v[Math.floor(B * 0.025)], v[Math.floor(B * 0.975)]]; }

// ---------- 적재·체험 요약 ----------
const done = S.filter((s) => s.result);
const funnel = { sessions: S.length, survey_answered: mean(S.map((s) => (s.survey ? 1 : 0))), views_per_session: mean(S.map((s) => s.events.filter((e) => e.event_type === 'view').length)),
  saves_per_session: mean(S.map((s) => s.events.filter((e) => e.event_type === 'save').length)), confirmed: done.length / S.length, items_per_confirmed: mean(done.map((s) => s.result.confirmed_ids.length)),
  exposures: S.reduce((a, s) => a + s.exposures.length, 0), events: S.reduce((a, s) => a + s.events.length, 0) };

// ---------- 실험 2: 탐색 칸 반응 (추천 목록 기준) ----------
const slot = {}; const add = (k, f) => { slot[k] = slot[k] || { cards: 0, view: 0, save: 0, buy: 0 }; for (const x in f) slot[k][x] += f[x]; };
const byNov = {}; const tert = (v) => (v < 1 / 3 ? '낮음' : v < 2 / 3 ? '중간' : '높음');
const novQ = S.map((s) => s.session.traits.novelty_preference).sort((a, b) => a - b), q = (p) => novQ[Math.floor(p * (novQ.length - 1))];
for (const s of S) {
  const ev = s.events, tn = s.session.traits.novelty_preference, nt = tn < q(1 / 3) ? '낮음' : tn < q(2 / 3) ? '중간' : '높음';
  for (const x of s.exposures) x.coupon_ids.forEach((id, i) => {
    const hit = (t) => (ev.some((e) => e.request_id === x.request_id && e.rank === i + 1 && e.event_type === t) ? 1 : 0);
    const f = { cards: 1, view: hit('view'), save: hit('save'), buy: hit('simulated_purchase') };
    const key = x.is_explore && x.is_explore[i] ? '탐색 칸(5번째)' : `고정 칸(${i + 1}위)`; add(key, f);
    if (x.is_explore && x.is_explore[i]) { byNov[nt] = byNov[nt] || { cards: 0, view: 0, save: 0, buy: 0 }; for (const k in f) byNov[nt][k] += f[k]; }
  });
}
const rate = (o) => ({ n_cards: o.cards, view_rate: r3(o.view / o.cards), save_rate: r3(o.save / o.cards), purchase_rate: r3(o.buy / o.cards) });
const shown = new Set(), shownTop4 = new Set(); S.forEach((s) => s.exposures.forEach((x) => x.coupon_ids.forEach((id, i) => { shown.add(id); if (!(x.is_explore && x.is_explore[i])) shownTop4.add(id); })));
const exp2 = { slots: Object.fromEntries(Object.entries(slot).sort().map(([k, v]) => [k, rate(v)])), explore_by_novelty: Object.fromEntries(['낮음', '중간', '높음'].filter((k) => byNov[k]).map((k) => [k, rate(byNov[k])])),
  coverage_all: r3(shown.size / 225), coverage_fixed4_only: r3(shownTop4.size / 225),
  note: '추천 목록에 들어간 카드 수가 분모입니다(가상 사용자는 화면이 없음). 탐색 칸 비교는 기술통계이며 정책의 인과 효과가 아닙니다.' };

// ---------- 실험 3: 리포트 4축과 숨은 성향 ----------
const T = (k) => done.map((s) => s.session.traits[k]), A = (k) => done.map((s) => s.result.axes[k]);
const pairs = [
  ['price_sensitivity', 'price', '가격 민감도 ↔ 가격대 축', '음(−)'],
  ['discount_sensitivity', 'rate', '할인 민감도 ↔ 할인율 축', '양(+)'],
  ['planning_tendency', 'budget', '계획 성향 ↔ 예산 사용 축', '양(+)'],
];
const exp3 = { n: done.length, correlations: pairs.map(([t, ax, label, expect]) => { const x = T(t), y = A(ax); return { label, expected: expect, spearman: r3(spearman(x, y)), ci95: bootCI(x, y).map(r3) }; }) };
const sv = done.filter((s) => s.result.axes.field_kind === 'outside_survey');
if (sv.length > 5) { const x = sv.map((s) => s.session.traits.novelty_preference), y = sv.map((s) => s.result.axes.field);
  exp3.correlations.push({ label: '새 혜택 수용 ↔ 설문 밖 분야 축(설문 응답자)', expected: '양(+)', spearman: r3(spearman(x, y)), ci95: bootCI(x, y).map(r3), n: sv.length }); }
const dist = {}; done.forEach((s) => { const k = s.result.persona_key; dist[k] = dist[k] || { n: 0, provisional: 0, traits: [] }; dist[k].n++; if (s.result.persona_provisional) dist[k].provisional++; dist[k].traits.push(s.session.traits); });
exp3.persona = Object.fromEntries(Object.entries(dist).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => [k, { n: v.n, share: r3(v.n / done.length), provisional: v.provisional,
  mean_traits: Object.fromEntries(['price_sensitivity', 'discount_sensitivity', 'novelty_preference', 'planning_tendency', 'preference_concentration'].map((t) => [t, r3(mean(v.traits.map((x) => x[t])))])) }]));
exp3.provisional_rate = r3(mean(done.map((s) => (s.result.persona_provisional ? 1 : 0))));
// 대표 사례: 확정 유형 중 가장 흔한 두 유형에서 하나씩 + 잠정 하나
const pickCase = (f) => { const s = done.find(f); return s && { session_id: s.session.session_id, traits: Object.fromEntries(Object.entries(s.session.traits).filter(([k]) => k !== 'genre_weights')),
  top_genres: Object.entries(s.session.traits.genre_weights).sort((a, b) => b[1] - a[1]).slice(0, 3), survey: s.survey, n_views: s.events.filter((e) => e.event_type === 'view').length,
  confirmed: s.result.confirmed_ids.length, persona: s.result.persona_key, provisional: s.result.persona_provisional, axes: s.result.axes }; };
const common = Object.keys(exp3.persona).filter((k) => k !== 'null');
exp3.cases = [pickCase((s) => !s.result.persona_provisional && s.result.persona_key === common[0]), pickCase((s) => !s.result.persona_provisional && s.result.persona_key === common[1]), pickCase((s) => s.result.persona_provisional)].filter(Boolean);

const out = { sim_run_id: run.sim_run_id, kind: run.kind, seed: run.seed, utility_version: run.utility_version, funnel: Object.fromEntries(Object.entries(funnel).map(([k, v]) => [k, r3(v)])), exp2, exp3,
  limits: '시뮬레이션 조건 안의 검증입니다. 실제 사용자의 만족도·자기 이해·구매 전환 효과는 검증하지 않았습니다.' };
const f = path.join(path.dirname(file), `analysis_${run.sim_run_id}.json`); fs.writeFileSync(f, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ funnel: out.funnel, exp2: { slots: exp2.slots, coverage_all: exp2.coverage_all, coverage_fixed4_only: exp2.coverage_fixed4_only }, exp3: { correlations: exp3.correlations, provisional_rate: exp3.provisional_rate } }, null, 1));
console.log('→', path.relative(process.cwd(), f));
