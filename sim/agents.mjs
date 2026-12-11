// 가상 사용자: 숨은 성향(traits)과 숨은 효용(utility). 효용 함수 버전 U1.
// 설계 원칙(docs/DB_V2_1.md)
//  - 8가지 소비 유형이나 리포트 판정 규칙을 역산해 만들지 않는다. 성향은 서로 독립적으로 무작위 부여한다.
//  - 선택은 추천 점수가 아니라 이 숨은 효용 + 예산 + 행동 성향으로 정한다.
//  - 탐색 칸이라는 이유만으로 더 반응하지 않는다. 새 혜택 수용 성향은 「평소와 다른 장르를 받아들이는 정도」로만 넣는다.
export const UTILITY_VERSION = 'U1';

// ---------- 재현 가능한 난수 (mulberry32) ----------
export function rng(seed) {
  let a = seed >>> 0;
  const r = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.normal = () => { const u = Math.max(r(), 1e-12), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  r.gamma = (k) => { // Marsaglia–Tsang
    if (k < 1) return r.gamma(k + 1) * Math.pow(Math.max(r(), 1e-12), 1 / k);
    const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) { let x, v; do { x = r.normal(); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = r();
      if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; } };
  r.beta = (a, b) => { const x = r.gamma(a), y = r.gamma(b); return x / (x + y); };
  r.gumbel = () => -Math.log(-Math.log(Math.min(Math.max(r(), 1e-12), 1 - 1e-12)));
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.uuid = () => { const h = () => Math.floor(r() * 16).toString(16); let s = ''; for (let i = 0; i < 32; i++) s += (i === 12 ? '4' : (i === 16 ? '89ab'[Math.floor(r() * 4)] : h())); return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`; };
  return r;
}

// ---------- 카탈로그 상대 위치(0~1) ----------
export function catalogStats(items) {
  const rank = (vals) => { const s = vals.slice().sort((a, b) => a - b); return (v) => { let n = 0; for (const x of s) if (x <= v) n++; return n / s.length; }; };
  const pr = rank(items.map((c) => c.disc)), rr = rank(items.map((c) => c.rate));
  const genres = [...new Set(items.map((c) => c.genre))];
  const regionShare = {}; items.forEach((c) => { regionShare[c.region_kr] = (regionShare[c.region_kr] || 0) + 1; });
  return { P: Object.fromEntries(items.map((c) => [c.id, pr(c.disc)])), D: Object.fromEntries(items.map((c) => [c.id, rr(c.rate)])), genres, regionShare };
}

// ---------- 숨은 성향 ----------
export function makeTraits(r, st) {
  const conc = r();                                         // 취향 집중도 0~1 (높을수록 한두 장르에 집중)
  const alpha = 0.15 + 1.85 * (1 - conc);
  const raw = st.genres.map(() => r.gamma(alpha)); const sum = raw.reduce((a, b) => a + b, 0) || 1;
  const genre_weights = Object.fromEntries(st.genres.map((g, i) => [g, +(raw[i] / sum).toFixed(4)]));
  const regions = Object.keys(st.regionShare), tot = Object.values(st.regionShare).reduce((a, b) => a + b, 0);
  let region = null; if (r() < 0.7) { let u = r() * tot; for (const k of regions) { u -= st.regionShare[k]; if (u <= 0) { region = k; break; } } region = region || regions[0]; }
  return {
    genre_weights,
    preference_concentration: +conc.toFixed(3),
    price_sensitivity: +r.beta(2, 2).toFixed(3),           // 높을수록 싼 혜택 선호
    discount_sensitivity: +r.beta(2, 2).toFixed(3),        // 높을수록 큰 할인율 선호
    region, region_weight: region ? +(0.3 + 0.7 * r()).toFixed(3) : 0,
    browse_count: Math.min(20, 2 + Math.floor(-Math.log(Math.max(r(), 1e-9)) * 6)),  // 둘러볼 횟수(평균 약 8)
    novelty_preference: +r.beta(2, 3).toFixed(3),          // 평소와 다른 장르를 받아들이는 정도
    planning_tendency: +r().toFixed(3),                    // 찜해 두고 그중에서 고르는 정도, 예산 계획성
    survey_answered: r() < 0.85,
    choice_temperature: 0.5,
  };
}

// 결정적 부분(정답 평가용)과 사람마다 고정된 취향 잡음(eps)을 나눈다
export function makeUtility(traits, items, st, r) {
  const gw = traits.genre_weights, gmax = Math.max(...Object.values(gw)) || 1;
  const eps = Object.fromEntries(items.map((c) => [c.id, 0.35 * r.gumbel()]));
  const base = (c) => {
    const G = (gw[c.genre] || 0) / gmax;
    const Gn = G + traits.novelty_preference * (1 - G) * 0.6;          // 새 혜택 수용: 다른 장르의 감점을 줄임
    const R = traits.region && (c.region_kr === traits.region || c.region === '전국 배송') ? 1 : 0;
    return 2.0 * Gn + 1.0 * traits.region_weight * R - 1.2 * traits.price_sensitivity * st.P[c.id] + 1.2 * traits.discount_sensitivity * st.D[c.id];
  };
  const det = Object.fromEntries(items.map((c) => [c.id, base(c)]));
  return { det, U: (id) => det[id] + eps[id] };
}

// 설문: 숨은 성향을 사람이 말할 법한 수준으로 거칠게 옮긴다(가끔 실제와 다른 답)
export function makeSurvey(traits, r, regions) {
  if (!traits.survey_answered) return null;
  const gw = Object.entries(traits.genre_weights).filter(([g]) => g !== '기타').sort((a, b) => b[1] - a[1]);
  const top = gw[0][1]; let genres = gw.filter(([, w]) => w >= 0.6 * top).slice(0, 3).map(([g]) => g);
  if (r() < 0.15) { const extra = r.pick(gw.slice(3)); if (extra) genres.push(extra[0]); }
  const ps = traits.price_sensitivity, ds = traits.discount_sensitivity;
  const price = ps > 0.66 ? 'low' : ps < 0.25 ? (r() < 0.3 ? 'high' : 'any') : (r() < 0.3 ? 'mid' : 'any');
  const rate = ds > 0.75 ? (r() < 0.5 ? '60' : '50') : ds > 0.5 ? '30' : 'any';
  const region = traits.region && regions.includes(traits.region) && r() < 0.8 ? traits.region : 'any';
  const pri = [['category', traits.preference_concentration], ['price', ps], ['discount', ds]].sort((a, b) => b[1] - a[1])[0][0];
  return { genres, price, rate, region, priority: pri };
}
