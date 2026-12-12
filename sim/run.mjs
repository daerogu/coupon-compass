#!/usr/bin/env node
// 가상 사용자 시뮬레이터: 웹과 같은 추천·리포트 엔진으로 체험을 돌리고, 배포 API로 DB에 적재한다.
//   스모크:  node sim/run.mjs --kind smoke --n 1  --api https://<render>.onrender.com   (SIM_API_KEY 환경변수)
//            node sim/run.mjs --kind smoke --n 10 --api ...
//   본 실험: node sim/run.mjs --kind main  --n 300 --seed 20261210 --api ...
//   로컬 확인(전송 없음): node sim/run.mjs --n 20 --dry-run
// 결과 사본은 sim/out/<sim_run_id>.jsonl 에 남는다(분석 스크립트 sim/analyze.mjs가 읽음).
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadHost } from './host.mjs';
import { rng, catalogStats, makeTraits, makeUtility, makeSurvey, UTILITY_VERSION } from './agents.mjs';

export const SIM_VERSION = 'sim-1.0';
const CLIENT_VERSION = 'web-v6.2';
const BUDGET = 10000;                         // 가상 예산 10,000엔(≈145,000원) — 웹과 같음
const DIR = path.dirname(fileURLToPath(import.meta.url));
export const CLOCK = { t: Date.parse('2026-12-10T00:00:00Z') };   // 엔진 안 Date.now()가 읽는 시뮬레이션 시계

function args() {
  const a = process.argv.slice(2), o = { n: 10, kind: 'smoke', seed: 20261210, api: '', dry: false, out: path.join(DIR, 'out'), runId: '' };
  for (let i = 0; i < a.length; i++) {
    const k = a[i], v = a[i + 1];
    if (k === '--n') { o.n = +v; i++; } else if (k === '--kind') { o.kind = v; i++; } else if (k === '--seed') { o.seed = +v; i++; }
    else if (k === '--api') { o.api = v.replace(/\/$/, ''); i++; } else if (k === '--out') { o.out = v; i++; } else if (k === '--run-id') { o.runId = v; i++; }
    else if (k === '--dry-run') o.dry = true;
  }
  if (!o.api) o.dry = true;
  if (!['smoke', 'main'].includes(o.kind)) throw new Error('--kind smoke|main');
  o.key = process.env.SIM_API_KEY || '';
  if (!o.dry && !o.key) throw new Error('SIM_API_KEY 환경변수가 필요합니다');
  return o;
}

// ---------- 체험 1회 ----------
// opt(점검 실험 전용, sim/checks.mjs·personas.mjs): hold {p} 둘러본 뒤 「새 추천 보기」를 누를 확률(없으면 매번 새 추천) · profile(t, r) 숨은 성향 덮어쓰기 · survey(t, r) 설문 덮어쓰기 · shift {at, profile} 둘러보기 도중 취향 바꾸기 · extra(t, viewed, topIds, r) 분야 필터로 찾아본 후보 · debug 리포트 세부 기록.
// 본 실험(run.mjs)은 opt 없이 부르며, 이때는 난수 소비 순서가 v5.1과 같다.
export function simulateSession(H, st, idx, runId, seed, t0, opt = {}) {
  let h = 2166136261; for (const ch of runId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);   // 실행 ID를 섞어 실행끼리 ID·성향이 겹치지 않게(같은 실행을 다시 돌리면 같은 값 → 멱등)
  const r = rng((h ^ Math.imul(seed, 1000003) ^ Math.imul(idx + 1, 2654435761)) >>> 0);
  const items = H.CATALOG.items, BY = H.RECO.BY;
  const traits = makeTraits(r, st);
  if (opt.profile) opt.profile(traits, r);
  let util = makeUtility(traits, items, st, r);
  const sid = `${runId}-${String(idx + 1).padStart(4, '0')}`;
  let clock = t0; CLOCK.t = clock; const tick = (lo = 20, hi = 90) => { clock += (lo + r() * (hi - lo)) * 1000; CLOCK.t = clock; return new Date(clock).toISOString(); };
  const S = { survey: opt.survey ? opt.survey(traits, r) : makeSurvey(traits, r, H.RECO.REGIONS), events: [], saved: [], cart: [], confirmedIds: [], exposures: [], budget: BUDGET };
  const out = { session: null, survey: null, exposures: [], events: [], result: null, agent: { agent_id: `${sid}-a`, traits } };
  const started = new Date(clock).toISOString();
  if (S.survey) out.survey = { session_id: sid, genres: S.survey.genres, price: S.survey.price, min_rate: S.survey.rate, region: S.survey.region, priority: S.survey.priority, answered_at: tick(10, 40) };
  let seq = 0, nReq = 0;
  const log = (type, id, meta = {}) => {
    const at = tick(); const e = { session_id: sid, event_type: type, coupon_id: id, event_at: at, source: /^simulated/.test(type) ? 'simulated' : 'web', ...meta };
    S.events.push(e);
    out.events.push({ client_event_id: r.uuid(), session_id: sid, client_seq: ++seq, event_type: type, coupon_id: id ?? null,
      request_id: meta.request_id ?? null, rank: meta.rank ?? null, surface: meta.surface ?? null, origin_surface: meta.origin_surface ?? null,
      after_confirm: null, props: {}, event_at: at });
  };
  const webEvents = () => S.events.filter((e) => e.source === 'web');
  // 웹 홈과 같이: 행동이 바뀔 때마다 다시 계산하고 새 request_id로 노출을 기록
  const recommend = () => {
    const rec = H.recommend({ method_key: 'discover', survey: S.survey, events: webEvents(), saved: S.saved, ref_ids: [], k: 5 });
    const rid = `${sid}-r${++nReq}`, its = rec.items;
    S.exposures.push({ method_key: 'discover', coupon_ids: its.map((i) => i.coupon_id) });
    out.exposures.push({ request_id: rid, session_id: sid, method_key: 'discover', mode: rec.mode || null, policy: rec.policy || null, temperature: rec.T ?? null,
      n_behavior: rec.n_behavior ?? 0, coupon_ids: its.map((i) => i.coupon_id), display_share: its.map((i) => i.display_share),
      base_softmax_prob: its.map((i) => i.base_softmax_prob), conditional_selection_prob: its.map((i) => i.conditional_selection_prob),
      is_explore: its.map((i) => !!i.is_explore), shown_at: tick(2, 6) });
    return { rid, items: its };
  };
  const ranked = () => H.recommend({ method_key: 'discover', survey: S.survey, events: webEvents(), saved: S.saved, k: items.length, full: true }).items.map((i) => i.coupon_id);
  const softPick = (cands, bonus) => { // 숨은 효용 + 위치 주목도(Top-5 전체 같은 값, 탐색 칸 가산 없음) → softmax
    const T = traits.choice_temperature, w = cands.map((id) => Math.exp((util.U(id) + (bonus[id] || 0)) / T)), s = w.reduce((a, b) => a + b, 0);
    let u = r() * s; for (let i = 0; i < cands.length; i++) { u -= w[i]; if (u <= 0) return cands[i]; } return cands[cands.length - 1];
  };
  // ---- 둘러보기 ----
  const viewed = new Set(); let top = recommend();
  for (let step = 0; step < traits.browse_count; step++) {
    if (opt.shift && step === opt.shift.at) { opt.shift.profile(traits, r); util = makeUtility(traits, items, st, r); out.shift_exposure = out.exposures.length - 1; }
    const topIds = top.items.map((i) => i.coupon_id);
    const browse = ranked().filter((id) => !viewed.has(id) && !topIds.includes(id)).slice(0, 40);
    const sample = []; while (sample.length < Math.min(10, browse.length)) { const id = r.pick(browse); if (!sample.includes(id)) sample.push(id); }
    if (opt.extra) opt.extra(traits, viewed, topIds, r).forEach((id) => { if (!sample.includes(id)) sample.push(id); });   // 점검 실험: 웹의 분야 필터처럼 관심 분야 혜택을 직접 찾아봄
    const cands = topIds.filter((id) => !viewed.has(id)).concat(sample); if (!cands.length) break;
    const bonus = Object.fromEntries(topIds.map((id) => [id, 0.3]));
    const id = softPick(cands, bonus), ti = topIds.indexOf(id);
    const meta = ti >= 0 ? { request_id: top.rid, rank: ti + 1, surface: 'ai_top5' } : { surface: 'browse' };
    log('view', id, meta); viewed.add(id);
    const pSave = (1 / (1 + Math.exp(-3 * (util.U(id) - 1.2)))) * (0.3 + 0.7 * traits.planning_tendency);
    if (r() < pSave) { S.saved.push(id); log('save', id, meta); }
    if (!opt.hold) top = recommend();
    else if (r() < opt.hold.p) { top = recommend(); out.refreshes = (out.refreshes || 0) + 1; }   // 웹 v6.1 보완 이후: 5칸을 유지하다 「새 추천 보기」를 누를 때만 다시 계산
  }
  // ---- 장바구니·확정 ----
  const abandon = r() < 0.08;
  if (!abandon) {
    const topIds = top.items.map((i) => i.coupon_id);
    let pool = [...new Set([...S.saved, ...viewed, ...topIds])];
    if (traits.planning_tendency > 0.6 && S.saved.length) pool = [...new Set([...S.saved, ...pool.filter(() => r() < 0.3)])];
    pool.sort((a, b) => util.U(b) - util.U(a));
    const target = 1 + Math.round(r() * 2 + traits.planning_tendency * 2), thr = 0.4 + r() * 0.6;
    let spent = 0;
    for (const id of pool) {
      if (S.cart.length >= target) break;
      if (S.cart.length >= 1 && util.U(id) < thr) continue;
      if (spent + BY[id].disc > BUDGET) continue;
      const ti = topIds.indexOf(id), meta = ti >= 0 ? { request_id: top.rid, rank: ti + 1, surface: 'ai_top5' } : { surface: S.saved.includes(id) ? 'saved' : 'recent' };
      S.cart.push(id); spent += BY[id].disc; log('simulated_select', id, meta); S._meta = { ...(S._meta || {}), [id]: meta };
    }
    if (S.cart.length) {
      for (const id of S.cart) { const m = S._meta[id]; log('simulated_purchase', id, { request_id: m.request_id, rank: m.rank, origin_surface: m.surface, surface: 'cart' }); }
      S.confirmedIds = S.cart.slice();
      const rep = H.report(S), P = rep.persona;
      if (opt.debug) out.debug = { traits_text: (P.traits || []).map((t) => t[0]), compare: rep.compare || [], n_behavior: S.events.filter((e) => e.source === 'web').length };
      log('report_view', null, { surface: 'report' });
      out.result = { session_id: sid, confirmed_at: out.events[out.events.length - 2].event_at, confirmed_ids: S.confirmedIds, spent: rep.spent, budget: BUDGET,
        discount_benefit: rep.discount_benefit, persona_key: P.key || null, persona_provisional: !!P.provisional,
        secondary_keys: (P.secondary || []).map((t) => Object.keys(H.PERSONA.TYPES).find((k) => H.PERSONA.TYPES[k].trait === t)).filter(Boolean),
        axes: { rate: P.axes[0].v, price: P.axes[1].v, field: P.axes[2].v, field_kind: S.survey ? 'outside_survey' : 'genre_diversity', budget: P.axes[3].v },
        n_explored_unique: rep.nExpUnique, exposure_bias_warning: !!P.bias, persona_rule_version: P.ruleVersion, report_viewed_at: out.events[out.events.length - 1].event_at };
    }
  }
  out.session = { session_id: sid, sim_run_id: runId, client_version: CLIENT_VERSION, budget: BUDGET, survey_skipped: !S.survey,
    started_at: started, ended_at: new Date(clock).toISOString(), agent_id: out.agent.agent_id, traits };
  out.end = clock;
  return out;
}

// ---------- API 전송 (부모 먼저, 재시도, 멱등) ----------
export async function post(o, p, body) {
  for (let a = 0, wait = 1000; ; a++, wait *= 2) {
    try {
      const res = await fetch(o.api + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sim-Key': o.key }, body: JSON.stringify(body) });
      if (res.ok) return res.json();
      const txt = await res.text();
      if (res.status < 500 && res.status !== 429) throw Object.assign(new Error(`${p} ${res.status} ${txt.slice(0, 300)}`), { fatal: true });
      throw new Error(`${p} ${res.status}`);
    } catch (e) { if (e.fatal || a >= 5) throw e; await new Promise((s) => setTimeout(s, wait)); }
  }
}
export async function warmup(o) {
  for (let a = 0; a < 12; a++) { try { const r = await fetch(o.api + '/health'); if (r.ok) { const h = await r.json(); if (!h.logging || !h.simulator_writes) throw Object.assign(new Error('API에 DB·시뮬레이터 키가 설정되지 않았습니다: ' + JSON.stringify(h)), { fatal: true }); return h; } } catch (e) { if (e.fatal) throw e; } await new Promise((s) => setTimeout(s, 10000)); }
  throw new Error('API가 응답하지 않습니다(Render가 깨어나는 데 1분 정도 걸릴 수 있음)');
}
export async function upload(o, s) {
  const { agent_id, traits, ...rest } = s.session;
  await post(o, '/sessions', { ...rest, agent_id, traits });
  if (s.survey) await post(o, '/surveys', s.survey);
  for (let i = 0; i < s.exposures.length; i += 50) await post(o, '/exposures', s.exposures.slice(i, i + 50));
  for (let i = 0; i < s.events.length; i += 100) await post(o, '/events', s.events.slice(i, i + 100));
  if (s.result) await post(o, '/session_results', s.result);
}

async function main() {
  const o = args();
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const runId = o.runId || `${o.kind}-${o.n}-${day}-s${o.seed}`;
  let commit = null; try { commit = execSync('git rev-parse --short HEAD', { cwd: DIR }).toString().trim(); } catch {}
  const H = loadHost({ rand: rng(o.seed ^ 0x5bd1e995), now: () => CLOCK.t });
  const st = catalogStats(H.CATALOG.items);
  fs.mkdirSync(o.out, { recursive: true });
  const file = path.join(o.out, runId + '.jsonl'); fs.writeFileSync(file, '');
  const run = { sim_run_id: runId, kind: o.kind, simulator_version: SIM_VERSION, utility_version: UTILITY_VERSION, code_commit: commit, seed: o.seed, n_target: o.n,
    params: { budget: BUDGET, client_version: CLIENT_VERSION, browse_mean: 8, abandon_p: 0.08, survey_p: 0.85 }, started_at: new Date().toISOString() };
  fs.appendFileSync(file, JSON.stringify({ table: 'sim_runs', row: run }) + '\n');
  if (!o.dry) { const h = await warmup(o); console.log('API ok', h.version, h.model_version); await post(o, '/sim_runs', run); }
  let done = 0, failed = 0; const t0 = Date.now();
  for (let i = 0; i < o.n; i++) {
    const s = simulateSession(H, st, i, runId, o.seed, Date.parse('2026-12-10T00:00:00Z') + i * 900000);
    fs.appendFileSync(file, JSON.stringify({ table: 'session', row: s }) + '\n');
    if (!o.dry) { try { await upload(o, s); done++; } catch (e) { failed++; console.error('세션 전송 실패', s.session.session_id, e.message); } } else done++;
    if ((i + 1) % 25 === 0 || i + 1 === o.n) console.log(`${i + 1}/${o.n} · ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  const fin = { status: failed ? 'failed' : 'completed', n_completed: done, finished_at: new Date().toISOString() };
  fs.appendFileSync(file, JSON.stringify({ table: 'finish', row: fin }) + '\n');
  if (!o.dry) await post(o, `/sim_runs/${encodeURIComponent(runId)}/finish`, fin);
  console.log(`${runId}: 완료 ${done}, 실패 ${failed}${o.dry ? ' (dry-run, 전송 안 함)' : ''} → ${path.relative(process.cwd(), file)}`);
  if (failed) process.exit(1);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch((e) => { console.error(e.message); process.exit(1); });
