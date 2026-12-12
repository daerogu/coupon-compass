#!/usr/bin/env node
// 설계된 페르소나 30명(v6.2 수정 후 점검). 무작위 300명과 달리 사람마다 나이·상황·관심 분야·설문 응답을 정해 둔 가상 사용자다.
//   - 웹 v6.2와 같이 추천 5칸을 유지하다가 「새 추천 보기」를 누를 때만 다시 계산한다(사람마다 누르는 확률이 다름).
//   - 일부는 웹의 분야 필터처럼 관심 분야를 직접 찾아본다. 일부는 설문을 건너뛰거나, 설문과 실제 취향이 다르다.
//   - 같은 30명으로 수정 전(v6.1 첫 추천 결합)의 첫 추천도 계산해 짝지어 비교한다(DB 적재 없음).
//   - 사람이 아니라 가상 사용자이므로 DB에는 actor_type = synthetic, 실행 이름 persona-30-s<seed>로 적재한다.
//   실행: node sim/personas.mjs [--seed 20261212] [--api https://...] (SIM_API_KEY) | --dry-run
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadHost } from './host.mjs';
import { rng, catalogStats, UTILITY_VERSION } from './agents.mjs';
import { simulateSession, CLOCK, SIM_VERSION, post, warmup, upload } from './run.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const SEED = +opt('--seed', 20261212), API = (opt('--api', '') || '').replace(/\/$/, ''), DRY = a.includes('--dry-run') || !API;
const KEY = process.env.SIM_API_KEY || '';
if (!DRY && !KEY) throw new Error('SIM_API_KEY 환경변수가 필요합니다');
const NP = +opt('--n', 30);                       // 30이면 설계 30명 그대로. 그보다 크면 30명을 차례로 돌며 성향을 조금씩 흔든 변형을 만든다(같은 설계 = 같은 원형)
const RUN_ID = `persona-${NP}-s${SEED}`;

const G = ['음식', '택배·배송', '호텔·료칸', '헤어 살롱', '릴랙세이션', '네일·아이', '에스테', '레슨', '레저', '건강·의료', '기타'];
const gw = (o) => { const w = Object.fromEntries(G.map((g) => [g, o[g] ?? 0.02])), s = Object.values(w).reduce((x, y) => x + y, 0); return Object.fromEntries(G.map((g) => [g, +(w[g] / s).toFixed(4)])); };
// 성향: c 취향 집중도 · ps 싼 혜택 선호 · ds 큰 할인 선호 · nov 새 분야 수용 · plan 찜 후 고르기·예산 계획 · b 둘러볼 횟수 · rf 새 추천 보기 확률 · find 분야 필터로 찾아보기
// 설문: g 분야 · p 가격대 · rate 최소 할인율 · reg 지역 · pri 우선순위 / null = 설문 건너뜀. expect = 설계자가 예상한 소비 유형(참고용)
const P = [
  { who: '27세 직장인 · 점심 맛집 할인을 자주 찾음', w: { 음식: 0.75, '택배·배송': 0.1 }, c: 0.8, ps: 0.7, ds: 0.6, reg: '수도권', nov: 0.2, plan: 0.3, b: 9, rf: 0.4, find: true, sv: { g: ['음식'], p: 'low', rate: '50', reg: '수도권', pri: 'category' }, expect: 'focus' },
  { who: '34세 워킹맘 · 생필품 온라인 쇼핑', w: { '택배·배송': 0.6, 음식: 0.25 }, c: 0.7, ps: 0.6, ds: 0.7, reg: null, nov: 0.2, plan: 0.7, b: 8, rf: 0.3, sv: { g: ['택배·배송', '음식'], p: 'mid', rate: '50', reg: 'any', pri: 'discount' }, expect: 'planner' },
  { who: '29세 대학원생 · 요가·필라테스 수업', w: { 레슨: 0.6, 릴랙세이션: 0.2 }, c: 0.85, ps: 0.6, ds: 0.5, reg: '수도권', nov: 0.3, plan: 0.5, b: 10, rf: 0.5, find: true, sv: { g: ['레슨'], p: 'low', rate: 'any', reg: '수도권', pri: 'category' }, expect: 'focus' },
  { who: '41세 영업직 · 주말 레저·캠핑', w: { 레저: 0.5, '호텔·료칸': 0.3 }, c: 0.75, ps: 0.3, ds: 0.4, reg: '충청·강원', nov: 0.4, plan: 0.3, b: 7, rf: 0.4, find: true, sv: { g: ['레저', '호텔·료칸'], p: 'any', rate: 'any', reg: '충청·강원', pri: 'category' }, expect: 'premium' },
  { who: '24세 사회초년생 · 네일·속눈썹 관리', w: { '네일·아이': 0.6, '헤어 살롱': 0.25 }, c: 0.8, ps: 0.7, ds: 0.7, reg: '수도권', nov: 0.2, plan: 0.4, b: 11, rf: 0.5, find: true, sv: { g: ['네일·아이', '헤어 살롱'], p: 'low', rate: '50', reg: '수도권', pri: 'discount' }, expect: 'hunter' },
  { who: '38세 개발자 · 할인율 높은 것만 고름', w: { 음식: 0.3, '택배·배송': 0.3, 릴랙세이션: 0.2 }, c: 0.3, ps: 0.4, ds: 0.95, reg: '수도권', nov: 0.5, plan: 0.3, b: 12, rf: 0.6, sv: { g: ['음식', '택배·배송'], p: 'any', rate: '60', reg: '수도권', pri: 'discount' }, expect: 'hunter' },
  { who: '45세 부부 · 기념일 호텔·료칸 여행', w: { '호텔·료칸': 0.7, 음식: 0.15 }, c: 0.85, ps: 0.1, ds: 0.3, reg: '부산·울산·경남', nov: 0.2, plan: 0.6, b: 6, rf: 0.3, find: true, sv: { g: ['호텔·료칸'], p: 'high', rate: 'any', reg: '부산·울산·경남', pri: 'category' }, expect: 'premium' },
  { who: '31세 프리랜서 · 마사지·스파로 휴식', w: { 릴랙세이션: 0.5, 에스테: 0.3 }, c: 0.7, ps: 0.4, ds: 0.5, reg: '수도권', nov: 0.3, plan: 0.4, b: 9, rf: 0.4, find: true, sv: { g: ['릴랙세이션', '에스테'], p: 'mid', rate: '30', reg: '수도권', pri: 'category' }, expect: 'focus' },
  { who: '22세 대학생 · 싼 것 위주, 예산 아낌', w: { 음식: 0.4, '택배·배송': 0.3 }, c: 0.4, ps: 0.95, ds: 0.5, reg: '대구·경북', nov: 0.3, plan: 0.2, b: 7, rf: 0.3, sv: { g: ['음식', '택배·배송'], p: 'low', rate: 'any', reg: '대구·경북', pri: 'price' }, expect: 'smart' },
  { who: '36세 직장인 · 찜해 두고 고르는 계획형', w: { 음식: 0.35, '헤어 살롱': 0.3, '택배·배송': 0.2 }, c: 0.5, ps: 0.5, ds: 0.5, reg: '수도권', nov: 0.3, plan: 0.95, b: 14, rf: 0.5, sv: { g: ['음식', '헤어 살롱'], p: 'mid', rate: '30', reg: '수도권', pri: 'price' }, expect: 'planner' },
  { who: '52세 자영업자 · 건강검진·의료', w: { '건강·의료': 0.4, 음식: 0.3, 릴랙세이션: 0.2 }, c: 0.6, ps: 0.4, ds: 0.4, reg: '호남·제주', nov: 0.3, plan: 0.5, b: 6, rf: 0.3, sv: { g: ['건강·의료', '음식'], p: 'any', rate: 'any', reg: '호남·제주', pri: 'category' }, expect: null },
  { who: '28세 직장인 · 헤어 시술 정기 방문', w: { '헤어 살롱': 0.7, '네일·아이': 0.1 }, c: 0.85, ps: 0.5, ds: 0.6, reg: '수도권', nov: 0.2, plan: 0.4, b: 8, rf: 0.4, find: true, sv: { g: ['헤어 살롱'], p: 'mid', rate: '50', reg: '수도권', pri: 'category' }, expect: 'focus' },
  { who: '33세 직장인 · 새로운 경험을 좋아함', w: { 레저: 0.2, 레슨: 0.2, 에스테: 0.15, 음식: 0.15 }, c: 0.2, ps: 0.4, ds: 0.4, reg: '수도권', nov: 0.9, plan: 0.3, b: 13, rf: 0.6, sv: { g: ['음식'], p: 'any', rate: 'any', reg: '수도권', pri: 'category' }, expect: 'discover' },
  { who: '47세 회사원 · 설문은 음식, 실제는 온라인 쇼핑', w: { '택배·배송': 0.7, 음식: 0.1 }, c: 0.8, ps: 0.6, ds: 0.6, reg: null, nov: 0.3, plan: 0.3, b: 10, rf: 0.5, sv: { g: ['음식'], p: 'low', rate: '30', reg: 'any', pri: 'category' }, expect: 'discover' },
  { who: '26세 직장인 · 설문은 헤어, 실제는 레슨', w: { 레슨: 0.6, 릴랙세이션: 0.15 }, c: 0.8, ps: 0.5, ds: 0.5, reg: '수도권', nov: 0.4, plan: 0.3, b: 11, rf: 0.5, find: true, sv: { g: ['헤어 살롱'], p: 'mid', rate: 'any', reg: '수도권', pri: 'category' }, expect: 'discover' },
  { who: '39세 주부 · 설문 건너뜀, 음식·온라인 쇼핑', w: { 음식: 0.45, '택배·배송': 0.4 }, c: 0.6, ps: 0.7, ds: 0.6, reg: null, nov: 0.2, plan: 0.6, b: 8, rf: 0.4, sv: null, expect: null },
  { who: '30세 직장인 · 설문 건너뜀, 빠르게 둘러봄', w: { 음식: 0.4, 릴랙세이션: 0.2, '헤어 살롱': 0.2 }, c: 0.4, ps: 0.5, ds: 0.5, reg: null, nov: 0.4, plan: 0.2, b: 4, rf: 0.2, sv: null, expect: null },
  { who: '57세 은퇴 준비 · 설문 건너뜀, 여행', w: { '호텔·료칸': 0.55, 음식: 0.25 }, c: 0.7, ps: 0.2, ds: 0.4, reg: '호남·제주', nov: 0.2, plan: 0.6, b: 7, rf: 0.3, sv: null, expect: 'premium' },
  { who: '25세 취준생 · 잠깐만 봄', w: { 음식: 0.5, '택배·배송': 0.3 }, c: 0.6, ps: 0.8, ds: 0.5, reg: '수도권', nov: 0.2, plan: 0.2, b: 2, rf: 0.1, sv: { g: ['음식'], p: 'low', rate: 'any', reg: '수도권', pri: 'price' }, expect: null },
  { who: '43세 관리자 · 바빠서 조금만 봄', w: { 음식: 0.4, '호텔·료칸': 0.3 }, c: 0.5, ps: 0.3, ds: 0.4, reg: '부산·울산·경남', nov: 0.2, plan: 0.3, b: 3, rf: 0.1, sv: { g: ['음식', '호텔·료칸'], p: 'any', rate: 'any', reg: '부산·울산·경남', pri: 'category' }, expect: null },
  { who: '35세 직장인 · 꼼꼼히 비교만 많이 함', w: { 음식: 0.3, 에스테: 0.2, '네일·아이': 0.2, '헤어 살롱': 0.2 }, c: 0.3, ps: 0.5, ds: 0.6, reg: '수도권', nov: 0.4, plan: 0.1, b: 20, rf: 0.7, sv: { g: ['음식', '에스테', '네일·아이'], p: 'any', rate: '30', reg: '수도권', pri: 'discount' }, expect: 'careful' },
  { who: '29세 연구원 · 여러 분야 고루', w: { 음식: 0.2, 레슨: 0.15, 릴랙세이션: 0.15, '택배·배송': 0.15, '헤어 살롱': 0.15 }, c: 0.1, ps: 0.5, ds: 0.5, reg: '충청·강원', nov: 0.5, plan: 0.5, b: 10, rf: 0.5, sv: { g: ['음식', '레슨', '릴랙세이션'], p: 'any', rate: 'any', reg: '충청·강원', pri: 'category' }, expect: 'balanced' },
  { who: '32세 직장인 · 피부 관리(에스테)', w: { 에스테: 0.55, 릴랙세이션: 0.2 }, c: 0.8, ps: 0.3, ds: 0.6, reg: '수도권', nov: 0.2, plan: 0.5, b: 9, rf: 0.4, find: true, sv: { g: ['에스테'], p: 'any', rate: '50', reg: '수도권', pri: 'category' }, expect: 'focus' },
  { who: '40세 아빠 · 가족 외식·레저', w: { 음식: 0.45, 레저: 0.3 }, c: 0.6, ps: 0.5, ds: 0.5, reg: '대구·경북', nov: 0.3, plan: 0.6, b: 8, rf: 0.4, find: true, sv: { g: ['음식', '레저'], p: 'mid', rate: 'any', reg: '대구·경북', pri: 'category' }, expect: null },
  { who: '23세 대학생 · 할인 큰 온라인 쇼핑', w: { '택배·배송': 0.6, '네일·아이': 0.15 }, c: 0.7, ps: 0.7, ds: 0.9, reg: null, nov: 0.3, plan: 0.3, b: 9, rf: 0.4, sv: { g: ['택배·배송'], p: 'low', rate: '60', reg: 'any', pri: 'discount' }, expect: 'hunter' },
  { who: '37세 직장인 · 비싼 체험형 선호', w: { '호텔·료칸': 0.35, 에스테: 0.3, 레저: 0.2 }, c: 0.5, ps: 0.05, ds: 0.3, reg: '수도권', nov: 0.4, plan: 0.4, b: 9, rf: 0.4, sv: { g: ['호텔·료칸', '에스테', '레저'], p: 'high', rate: 'any', reg: '수도권', pri: 'category' }, expect: 'premium' },
  { who: '50세 교사 · 강좌·배움', w: { 레슨: 0.45, 음식: 0.2, '기타': 0.15 }, c: 0.6, ps: 0.5, ds: 0.4, reg: '호남·제주', nov: 0.4, plan: 0.6, b: 8, rf: 0.4, find: true, sv: { g: ['레슨', '기타'], p: 'any', rate: 'any', reg: '호남·제주', pri: 'category' }, expect: null },
  { who: '27세 직장인 · 예산 아끼며 꼭 필요한 것만', w: { 음식: 0.35, '헤어 살롱': 0.3, '택배·배송': 0.2 }, c: 0.5, ps: 0.85, ds: 0.4, reg: '수도권', nov: 0.2, plan: 0.7, b: 8, rf: 0.4, sv: { g: ['음식', '헤어 살롱'], p: 'low', rate: 'any', reg: '수도권', pri: 'price' }, expect: 'smart' },
  { who: '44세 직장인 · 설문은 여행, 실제는 마사지', w: { 릴랙세이션: 0.55, 에스테: 0.2 }, c: 0.75, ps: 0.4, ds: 0.5, reg: '수도권', nov: 0.3, plan: 0.4, b: 10, rf: 0.5, find: true, sv: { g: ['호텔·료칸'], p: 'high', rate: 'any', reg: '수도권', pri: 'category' }, expect: 'discover' },
  { who: '31세 직장인 · 무난하게 이것저것', w: { 음식: 0.3, '택배·배송': 0.25, 릴랙세이션: 0.15, '헤어 살롱': 0.15 }, c: 0.3, ps: 0.5, ds: 0.5, reg: '수도권', nov: 0.4, plan: 0.4, b: 8, rf: 0.4, sv: { g: ['음식', '택배·배송'], p: 'any', rate: 'any', reg: '수도권', pri: 'category' }, expect: 'balanced' },
];

// 변형: 원형 성향(0~1)을 ±0.12 안에서 흔들고 둘러보기 횟수를 ±2 바꾼다. 분야 가중치·설문·예상 유형은 원형 그대로(첫 바퀴 30명은 원형 그대로)
const jr = rng((SEED ^ 0x2545f491) >>> 0), cl = (x) => +Math.min(0.98, Math.max(0.02, x)).toFixed(3), jit = (x) => cl(x + (jr() - 0.5) * 0.24);
const PL = Array.from({ length: NP }, (_, i) => { const b = P[i % P.length]; if (i < P.length) return { ...b, base: i + 1 };
  return { ...b, base: (i % P.length) + 1, c: jit(b.c), ps: jit(b.ps), ds: jit(b.ds), nov: jit(b.nov), plan: jit(b.plan), rf: jit(b.rf), b: Math.max(2, b.b + Math.round((jr() - 0.5) * 4)) }; });
const H = loadHost({ rand: rng(SEED ^ 0x5bd1e995), now: () => CLOCK.t });
const st = catalogStats(H.CATALOG.items), BY = H.RECO.BY;
const byGenre = {}; H.CATALOG.items.forEach((c) => { (byGenre[c.genre] = byGenre[c.genre] || []).push(c.id); });
const NAME = Object.fromEntries(Object.keys(H.PERSONA.TYPES).map((k) => [k, H.PERSONA.TYPES[k].name]));

function optsFor(p) {
  const top1 = Object.entries(p.w).sort((x, y) => y[1] - x[1])[0][0];
  return {
    profile: (t) => Object.assign(t, { genre_weights: gw(p.w), preference_concentration: p.c, price_sensitivity: p.ps, discount_sensitivity: p.ds, region: p.reg,
      region_weight: p.reg ? 0.6 : 0, browse_count: p.b, novelty_preference: p.nov, planning_tendency: p.plan, survey_answered: !!p.sv, choice_temperature: 0.5 }),
    survey: () => (p.sv ? { genres: p.sv.g, price: p.sv.p, rate: p.sv.rate, region: p.sv.reg, priority: p.sv.pri } : null),
    hold: { p: p.rf },
    extra: p.find ? (t, viewed, topIds, r) => { const pool = (byGenre[top1] || []).filter((id) => !viewed.has(id) && !topIds.includes(id)), out = [];
      while (out.length < Math.min(3, pool.length)) { const id = r.pick(pool); if (!out.includes(id)) out.push(id); } return out; } : null,
    debug: true,
  };
}
const gOf = (ids) => ids.map((id) => BY[id].genre);
const svShare = (ids, g) => (g && g.length ? ids.filter((id) => g.includes(BY[id].genre)).length : null);

async function main() {
  let commit = null; try { commit = execSync('git rev-parse --short HEAD', { cwd: DIR }).toString().trim(); } catch {}
  const OUT = path.join(DIR, 'out'), file = path.join(OUT, RUN_ID + '.jsonl'); fs.writeFileSync(file, '');
  const run = { sim_run_id: RUN_ID, kind: 'main', simulator_version: SIM_VERSION, utility_version: UTILITY_VERSION, code_commit: commit, seed: SEED, n_target: PL.length,
    params: { design: NP === 30 ? 'personas-30' : `personas-30 × 변형 ${NP}`, client_version: 'web-v6.2', refresh: 'hold + 새 추천 보기', budget: 10000 }, started_at: new Date().toISOString() };
  fs.appendFileSync(file, JSON.stringify({ table: 'sim_runs', row: run }) + '\n');
  const o = { api: API, key: KEY };
  if (!DRY) { const h = await warmup(o); if (h.api !== '6.2') throw new Error('API가 6.2가 아닙니다: ' + h.api); await post(o, '/sim_runs', run); }
  // 수정 전 첫 추천(짝 비교): v6.1은 설문이 있어도 MLP + 유형 인기 + DAE
  const Hold = loadHost({ rand: rng(SEED), now: () => CLOCK.t }); Hold.MODEL.k0_blend_survey = null;
  const rows = []; let failed = 0;
  for (let i = 0; i < PL.length; i++) {
    const p = PL[i], s = simulateSession(H, st, i, RUN_ID, SEED, Date.parse('2026-12-13T00:00:00Z') + i * 1800000, optsFor(p));
    fs.appendFileSync(file, JSON.stringify({ table: 'session', row: s }) + '\n');
    if (!DRY) { try { await upload(o, s); } catch (e) { failed++; console.error('전송 실패', s.session.session_id, e.message); } }
    const sv = p.sv ? p.sv.g : null, ex = s.exposures, first = ex[0].coupon_ids, last = ex[ex.length - 1].coupon_ids;
    const before = Hold.recommend({ method_key: 'discover', survey: p.sv ? { genres: sv, price: p.sv.p, rate: p.sv.rate, region: p.sv.reg, priority: p.sv.pri } : null, events: [], saved: [], k: 5 }).items.map((x) => x.coupon_id);
    const R = s.result, buys = R ? R.confirmed_ids : [];
    const top1 = Object.entries(p.w).sort((x, y) => y[1] - x[1])[0][0];
    rows.push({ n: i + 1, base: p.base, who: p.who, survey: sv ? sv.join('·') : '건너뜀', real_top: top1,
      first_survey_v61: svShare(before, sv), first_survey_v62: svShare(first, sv), first_real_v62: first.filter((id) => BY[id].genre === top1).length, last_real: last.filter((id) => BY[id].genre === top1).length,
      first_genres: gOf(first).join(','), views: s.events.filter((e) => e.event_type === 'view').length, refreshes: s.refreshes || 0, lists: ex.length,
      bought: buys.length, bought_real: buys.filter((id) => BY[id].genre === top1).length, bought_genres: gOf(buys).join(','),
      type: R ? R.persona_key : null, type_name: R && R.persona_key ? NAME[R.persona_key] : (R ? null : '확정 안 함'), provisional: R ? R.persona_provisional : null,
      expect: p.expect, expect_hit: p.expect && R && !R.persona_provisional ? R.persona_key === p.expect : null,
      expect_in_secondary: p.expect && R && !R.persona_provisional ? (R.persona_key === p.expect || (R.secondary_keys || []).includes(p.expect)) : null, secondary: R ? (R.secondary_keys || []).join('·') : '', bias_warning: R ? R.exposure_bias_warning : null, traits_text: s.debug ? s.debug.traits_text : [] });
  }
  const fin = { status: failed ? 'failed' : 'completed', n_completed: PL.length - failed, finished_at: new Date().toISOString() };
  fs.appendFileSync(file, JSON.stringify({ table: 'finish', row: fin }) + '\n');
  if (!DRY) await post(o, `/sim_runs/${encodeURIComponent(RUN_ID)}/finish`, fin);
  // 요약
  const svRows = rows.filter((r) => r.first_survey_v62 != null), done = rows.filter((r) => r.bought > 0);
  const avg = (xs) => +(xs.reduce((x, y) => x + y, 0) / Math.max(xs.length, 1)).toFixed(3);
  const ex = rows.filter((r) => r.expect_hit != null);
  const sum = {
    run: RUN_ID, n: rows.length, survey_answered: svRows.length, uploaded: !DRY, failed,
    first_reco_survey_share: { v61: avg(svRows.map((r) => r.first_survey_v61 / 5)), v62: avg(svRows.map((r) => r.first_survey_v62 / 5)) },
    first_reco_no_survey_genre: { v61: svRows.filter((r) => r.first_survey_v61 === 0).length, v62: svRows.filter((r) => r.first_survey_v62 === 0).length },
    real_genre_in_top5: { first: avg(rows.map((r) => r.first_real_v62 / 5)), last: avg(rows.map((r) => r.last_real / 5)) },
    confirmed: done.length, typed: done.filter((r) => !r.provisional).length, avg_refreshes: avg(rows.map((r) => r.refreshes)), avg_views: avg(rows.map((r) => r.views)),
    bought_real_genre_share: avg(done.map((r) => r.bought_real / r.bought)),
    type_mix: Object.fromEntries(Object.entries(done.reduce((m, r) => { const k = r.provisional ? '잠정' : r.type_name; m[k] = (m[k] || 0) + 1; return m; }, {})).sort((x, y) => y[1] - x[1])),
    expect_match: `${ex.filter((r) => r.expect_hit).length}/${ex.length}`, expect_match_incl_secondary: `${ex.filter((r) => r.expect_in_secondary).length}/${ex.length}`, bias_warning: done.filter((r) => r.bias_warning).length,
    note: '설계된 가상 사용자(사람 아님). 숨은 효용 U1로 선택. 소비 유형 예상은 설계자 판단이며 정답이 아니다.',
  };
  const base = path.join(OUT, NP === 30 ? `personas_s${SEED}` : `personas_n${NP}_s${SEED}`);
  fs.writeFileSync(base + '.json', JSON.stringify({ summary: sum, rows }, null, 1));
  const cols = Object.keys(rows[0]).filter((k) => k !== 'traits_text');
  fs.writeFileSync(base + '.csv', '﻿' + [cols.join(',')].concat(rows.map((r) => cols.map((k) => JSON.stringify(r[k] ?? '')).join(','))).join('\n'));
  console.log(JSON.stringify(sum, null, 1));
  console.log(`→ ${path.relative(process.cwd(), base)}.json·csv${DRY ? ' (dry-run, 전송 안 함)' : ''}`);
  if (failed) process.exit(1);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
