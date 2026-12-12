#!/usr/bin/env node
// 실사용자 기록 재현 평가: 오프라인 평가처럼, 실제로 확정(모의구매)한 쿠폰을 정답으로 두고
// 확정 직전까지의 기록으로 웹 엔진의 전체 순위(225개)를 다시 매겨 HR@5·HR@10·NDCG@5를 잰다. 인기순·무작위와 같은 조건에서 비교.
//   A. 설문만(행동 0건, 첫 화면 조건)  B. 확정 직전까지의 조회·저장 포함(오프라인 평가와 같은 조건)
// 한계: 사용자가 AI 추천 5칸을 보고 고른 구매가 섞여 있어 AI 순위에 유리할 수 있다(노출 편향). 그래서 「직접 둘러보기로 산 쿠폰」만 정답으로 둔 결과도 함께 낸다.
//   입력: Supabase에서 내보낸 세션 JSON [{session_id, client_version, survey, ev:[{t,c,at,seq,sf,of}]}] (저장소에 포함하지 않음)
//   실행: node sim/replay_human.mjs <sessions.json> [--label human]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHost } from './host.mjs';
import { rng } from './agents.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2]; if (!file) { console.error('usage: node sim/replay_human.mjs <sessions.json> [--label name]'); process.exit(1); }
const li = process.argv.indexOf('--label'), LABEL = li > 0 ? process.argv[li + 1] : 'human';
const S = JSON.parse(fs.readFileSync(file, 'utf8'));
const CLK = { t: Date.now() };
const H = loadHost({ rand: rng(1), now: () => CLK.t });
const H61 = loadHost({ rand: rng(1), now: () => CLK.t }); H61.MODEL.k0_blend_survey = null;   // 수정 전(v6.1) 첫 추천 결합
const items = H.CATALOG.items, N = items.length, ids = items.map((c) => c.id), known = new Set(ids);
const popRank = items.slice().sort((a, b) => b.pop - a.pop).map((c) => c.id);

const rankOf = (host, sv, ev, saved) => host.recommend({ method_key: 'discover', survey: sv, events: ev, saved, k: N, full: true }).items.map((i) => i.coupon_id);
function metrics(order, pos) {
  const r = [...pos].map((id) => order.indexOf(id) + 1).filter((x) => x > 0).sort((a, b) => a - b);
  const dcg = r.filter((x) => x <= 5).reduce((s, x) => s + 1 / Math.log2(x + 1), 0), idcg = [...Array(Math.min(pos.size, 5)).keys()].reduce((s, i) => s + 1 / Math.log2(i + 2), 0);
  return { hr5: r.some((x) => x <= 5) ? 1 : 0, hr10: r.some((x) => x <= 10) ? 1 : 0, ndcg5: idcg ? dcg / idcg : 0, best: r[0] || null };
}
// 무작위 5개(10개)를 보여 줄 때 정답이 하나라도 들어갈 기대 확률
const pRand = (m, k) => { let q = 1; for (let i = 0; i < k; i++) q *= (N - m - i) / (N - i); return 1 - q; };

const rows = [];
for (const s of S) {
  const ev = (s.ev || []).filter((e) => known.has(e.c) || !e.c);
  const firstBuy = ev.find((e) => e.t === 'simulated_purchase'); if (!firstBuy) continue;
  const cut = Date.parse(firstBuy.at);
  const buys = ev.filter((e) => e.t === 'simulated_purchase' && known.has(e.c));
  const pos = new Set(buys.map((e) => e.c)), posBrowse = new Set(buys.filter((e) => e.of !== 'ai_top5').map((e) => e.c));
  const before = ev.filter((e) => Date.parse(e.at) < cut && ['view', 'save', 'unsave'].includes(e.t));
  const saved = []; before.forEach((e) => { if (e.t === 'save' && !saved.includes(e.c)) saved.push(e.c); if (e.t === 'unsave') saved.splice(saved.indexOf(e.c) >>> 0, saved.includes(e.c) ? 1 : 0); });
  const webEv = before.map((e) => ({ event_type: e.t, coupon_id: e.c, event_at: e.at }));
  const sv = s.survey ? { genres: s.survey.genres || [], price: s.survey.price || 'any', rate: s.survey.rate || 'any', region: s.survey.region || 'any', priority: s.survey.priority } : null;
  CLK.t = cut;
  const A62 = rankOf(H, sv, [], []), A61 = rankOf(H61, sv, [], []), B = rankOf(H, sv, webEv, saved);
  rows.push({ session: s.session_id.slice(0, 12), version: s.client_version, survey: !!sv, n_before: before.length, n_pos: pos.size, n_pos_browse: posBrowse.size,
    A_v62: metrics(A62, pos), A_v61: metrics(A61, pos), A_pop: metrics(popRank, pos), B_ai: metrics(B, pos), B_pop: metrics(popRank, pos),
    Bb_ai: posBrowse.size ? metrics(B, posBrowse) : null, Bb_pop: posBrowse.size ? metrics(popRank, posBrowse) : null,
    rand5: pRand(pos.size, 5), rand10: pRand(pos.size, 10), rand5b: posBrowse.size ? pRand(posBrowse.size, 5) : null });
}
const mean = (xs) => xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(3) : null;
const agg = (key, f = (r) => r[key]) => { const v = rows.map(f).filter(Boolean); return { n: v.length, HR5: mean(v.map((m) => m.hr5)), HR10: mean(v.map((m) => m.hr10)), NDCG5: mean(v.map((m) => m.ndcg5)) }; };
const sum = {
  label: LABEL, sessions: rows.length, purchases: rows.reduce((a, r) => a + r.n_pos, 0), engine: 'web-v6.2 (A_v61 = 수정 전 첫 추천 결합)',
  A_survey_only: { ai_v62: agg('A_v62'), ai_v61: agg('A_v61'), popular: agg('A_pop'), random: { HR5: mean(rows.map((r) => r.rand5)), HR10: mean(rows.map((r) => r.rand10)) } },
  B_before_confirm: { ai: agg('B_ai'), popular: agg('B_pop'), random: { HR5: mean(rows.map((r) => r.rand5)), HR10: mean(rows.map((r) => r.rand10)) } },
  B_browse_only: { ai: agg('Bb_ai'), popular: agg('Bb_pop'), random: { HR5: mean(rows.filter((r) => r.rand5b != null).map((r) => r.rand5b)) } },
  note: '정답 = 그 세션에서 확정한 쿠폰(여러 개면 하나라도 맞히면 HR 1). 순위는 225개 전체, 이미 본 쿠폰 포함(오프라인 평가와 같음). 사용자가 AI 추천을 보고 고른 구매가 섞여 AI에 유리할 수 있어 직접 둘러보기로 산 쿠폰만 정답으로 둔 결과(B_browse_only)를 함께 본다.',
};
const out = path.join(DIR, 'out', `replay_${LABEL}.json`);
fs.writeFileSync(out, JSON.stringify({ summary: sum, rows }, null, 1));
console.log(JSON.stringify(sum, null, 1)); console.log('→', path.relative(process.cwd(), out));
