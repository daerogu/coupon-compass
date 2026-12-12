/* Coupon Compass 추천 엔진 (브라우저용) — apps/api/scorer.py 와 같은 계산.
   메인 모델: Feature-MLP(9주차 MLP + 10주차 side feature) 5시드 앙상블.
   행동 0건이면 실험 C에서 정한 결합(MLP + 타입 인기 + DAE)을 쓴다.
   tests/parity.test.mjs 가 Python 결과와 일치하는지 검사한다. */
(function (root) {
  var EV_W = { view: 0.2, save: 0.4, simulated_select: 1.0, simulated_purchase: 1.0 };
  var PURCHASE = { simulated_select: 1, simulated_purchase: 1 };

  function Engine(M) {
    this.M = M; var cat = M.catalog; this.n = cat.length; this.cat = cat; this.idx = {};
    for (var i = 0; i < cat.length; i++) this.idx[cat[i].id] = i;
    this.F = cat.map(function (c) { return c.f_base; });
    this.Fn = this.F.map(function (r) { var s = Math.sqrt(r.reduce(function (a, x) { return a + x * x; }, 0)) + 1e-9; return r.map(function (x) { return x / s; }); });
  }
  function log1p(x) { return Math.log(1 + x); }
  function rankPct(s) {
    var o = s.map(function (v, i) { return [v, i]; }).sort(function (a, b) { return a[0] - b[0]; });
    var r = new Array(s.length); for (var k = 0; k < o.length; k++) r[o[k][1]] = k / Math.max(s.length - 1, 1); return r;
  }
  Engine.prototype.surveyPseudo = function (sv) {
    var n = this.n, cat = this.cat, M = this.M, w = new Array(n).fill(0);
    if (!sv) return w;
    var gs = (sv.genres || []).filter(function (g) { return g in M.genre_label_to_idx; }).map(function (g) { return M.genre_label_to_idx[g]; });
    var pb = { low: 1, mid: 2, high: 3 }[sv.price || 'any'];
    var hasRate = sv.rate && sv.rate !== 'any';
    if (!(gs.length || pb || hasRate)) return w;
    var m = cat.map(function (c) { return !gs.length || gs.indexOf(c.g) >= 0; });
    function refine(f) { var m2 = m.map(function (v, i) { return v && f(cat[i]); }); if (m2.some(Boolean)) m = m2; }
    if (pb) refine(function (c) { return c.pband === pb; });
    if (hasRate) refine(function (c) { return c.rate >= +sv.rate; });
    var tot = m.filter(Boolean).length || 1;
    return m.map(function (v) { return v ? M.survey_weight / tot : 0; });
  };
  Engine.prototype.features = function (sv, events) {
    var n = this.n, cat = this.cat, M = this.M, self = this;
    var seenW = new Array(n).fill(0), cnt = new Array(n).fill(0), last = new Array(n).fill(720), bought = new Array(n).fill(0), prof = new Array(n).fill(0), nEv = 0, nP = 0;
    events.forEach(function (e) {
      var i = self.idx[e.coupon_id]; if (i === undefined || !(e.event_type in EV_W)) return;
      var h = Math.max(+(e.hours_ago || 0), 0), w = EV_W[e.event_type] * Math.exp(-(h / 24) / M.half_life_days);
      seenW[i] += w; cnt[i] += 1; last[i] = Math.min(last[i], h); prof[i] += w; nEv++;
      if (PURCHASE[e.event_type]) { bought[i] = 1; nP++; }
    });
    var sp = this.surveyPseudo(sv), pw = prof.map(function (v, i) { return v + sp[i]; });
    var d = this.F[0].length, P = new Array(d).fill(0);
    for (var i = 0; i < n; i++) if (pw[i]) for (var j = 0; j < d; j++) P[j] += pw[i] * this.F[i][j];
    var pn = Math.sqrt(P.reduce(function (a, x) { return a + x * x; }, 0)) + 1e-9;
    var reg = sv && sv.region && M.regions[sv.region] ? M.regions[sv.region] : null;
    var UK = new Array(M.n_kens).fill(0), UT = new Array(M.n_types).fill(0), UG = new Array(M.n_genres).fill(0);
    for (i = 0; i < n; i++) { UK[cat[i].ken] += prof[i]; UT[cat[i].type] += pw[i]; UG[cat[i].g] += pw[i]; }
    if (reg) reg.kens.forEach(function (k) { UK[k] += M.survey_weight / reg.kens.length; });
    var sK = UK.reduce(function (a, b) { return a + b; }, 0) + 1e-12, sT = UT.reduce(function (a, b) { return a + b; }, 0) + 1e-12, sG = UG.reduce(function (a, b) { return a + b; }, 0) + 1e-12;
    var user = [log1p(nEv), log1p(nP), M.default_age, M.default_female];
    var X = [];
    for (i = 0; i < n; i++) {
      var c = cat[i], cos = 0; for (j = 0; j < d; j++) cos += this.Fn[i][j] * P[j] / pn;
      var pref = reg && c.area.some(function (p) { return reg.prefs.indexOf(p) >= 0; }) ? 1 : 0;
      var row = [seenW[i], log1p(cnt[i]), last[i], bought[i], cos, UK[c.ken] / sK, pref, UT[c.type] / sT, UG[c.g] / sG,
        c.log_pop_p, c.log_pop_v, c.type_pop, c.is_new, c.hrs_since_start, c.log_price, c.rate, c.dispperiod].concat(user);
      for (j = 0; j < M.n_genres; j++) row.push(j === c.g ? 1 : 0);
      X.push(row);
    }
    return { X: X, UT: UT, k: nEv };
  };
  Engine.prototype.mlp = function (X) {
    var M = this.M, out = new Array(X.length).fill(0);
    M.mlp.forEach(function (m) {
      X.forEach(function (x0, r) {
        var h = x0.slice(); M.log_cols.forEach(function (c) { h[c] = log1p(Math.max(h[c], 0)); });
        h = h.map(function (v, j) { return (v - m.mean[j]) / m.scale[j]; });
        for (var L = 0; L < m.coefs.length; L++) {
          var W = m.coefs[L], b = m.intercepts[L], o = b.slice();
          for (var a = 0; a < h.length; a++) { var hv = h[a]; if (hv === 0) continue; var Wa = W[a]; for (var q = 0; q < o.length; q++) o[q] += hv * Wa[q]; }
          h = L < m.coefs.length - 1 ? o.map(function (v) { return v > 0 ? v : 0; }) : o.map(function (v) { return 1 / (1 + Math.exp(-v)); });
        }
        out[r] += h[0] / M.mlp.length;
      });
    });
    return out;
  };
  Engine.prototype.dae = function (UT) {
    var d = this.M.dae, s = UT.reduce(function (a, b) { return a + b; }, 0) + 1e-12, x = UT.map(function (v) { return v / s; });
    var h = d.intercepts[0].slice(); for (var a = 0; a < x.length; a++) if (x[a]) for (var q = 0; q < h.length; q++) h[q] += x[a] * d.coefs[0][a][q];
    h = h.map(function (v) { return v > 0 ? v : 0; });
    var o = d.intercepts[1].slice(); for (a = 0; a < h.length; a++) if (h[a]) for (q = 0; q < o.length; q++) o[q] += h[a] * d.coefs[1][a][q];
    return this.cat.map(function (c) { return o[c.type]; });
  };
  Engine.prototype.score = function (sv, events) {
    var f = this.features(sv, events), sm = this.mlp(f.X), tie = rankPct(this.cat.map(function (c) { return c.pop; })).map(function (v) { return 1e-6 * v; });
    if (f.k === 0) {
      // v6.2: 설문에서 분야를 골랐으면 유형 인기(사용자와 무관한 고정값)를 빼고 MLP + DAE로 시작한다. 설문 없음(오프라인 검증과 같은 조건)은 기존 결합 그대로
      var sg = sv && (sv.genres || []).some(function (g) { return g in this.M.genre_label_to_idx; }, this);
      var w = (sg && this.M.k0_blend_survey) || this.M.k0_blend, a = rankPct(sm), b = rankPct(this.cat.map(function (c) { return c.type_pop; })), c = rankPct(this.dae(f.UT));
      return { S: a.map(function (v, i) { return w.mlp * v + w.pop_type * b[i] + w.dae * c[i] + tie[i]; }), X: f.X, mlp: sm, mode: 'k0_blend', k: 0 };
    }
    var al = this.M.profile_alpha || 0;
    if (al) { var rm = rankPct(sm), rp = rankPct(f.X.map(function (r) { return Math.round(r[4] * 1e9) / 1e9; }));
      return { S: rm.map(function (v, i) { return v + al * rp[i] + tie[i]; }), X: f.X, mlp: sm, mode: 'mlp+profile', k: f.k }; }
    return { S: sm.map(function (v, i) { return v + tie[i]; }), X: f.X, mlp: sm, mode: 'mlp', k: f.k };
  };
  // cap: 한 분야가 차지할 수 있는 최대 칸 수(웹 v6.1, 0이면 제한 없음). 다른 분야 후보가 없을 때만 넘긴다(scorer.py와 동일)
  Engine.prototype.diversify = function (S, k, lam, cap) {
    var P = rankPct(S), g = this.cat.map(function (c) { return c.g; }), cnt = {}, chosen = [], nValid = S.filter(function (v) { return v > -1e8; }).length;
    for (var r = 0; r < Math.min(k, nValid); r++) {
      var best = -1, bv = -Infinity, bestAny = -1, bvAny = -Infinity;
      for (var i = 0; i < S.length; i++) {
        if (S[i] <= -1e8 || chosen.indexOf(i) >= 0) continue;
        var v = P[i] - lam * (cnt[g[i]] || 0);
        if (v > bvAny) { bvAny = v; bestAny = i; }
        if (cap && (cnt[g[i]] || 0) >= cap) continue;
        if (v > bv) { bv = v; best = i; }
      }
      if (best < 0) best = bestAny;
      chosen.push(best); cnt[g[best]] = (cnt[g[best]] || 0) + 1;
    }
    return chosen;
  };
  var GROUPS = { profile: [4, 7, 8], region: [5, 6], popular: [9, 10, 11, 12, 13], price: [14, 15] };
  Engine.prototype.reasons = function (X, top) {
    var self = this, med = X[0].map(function (_, j) { var col = X.map(function (r) { return r[j]; }).sort(function (a, b) { return a - b; }), m = col.length;
      return m % 2 ? col[(m - 1) / 2] : (col[m / 2 - 1] + col[m / 2]) / 2; });
    var base = this.mlp(top.map(function (i) { return X[i]; }));
    return top.map(function (i, j) {
      var best = null, bv = 0;
      Object.keys(GROUPS).forEach(function (gname) {
        var z = X[i].slice(); GROUPS[gname].forEach(function (c) { z[c] = (gname === 'profile' || gname === 'region') ? 0 : med[c]; });
        var dlt = base[j] - self.mlp([z])[0]; if (dlt > bv) { bv = dlt; best = gname; }
      });
      return [best, Math.round(bv * 1e4) / 1e4];
    });
  };
  Engine.prototype.recommend = function (sv, events, k, opts) {
    k = k || 5; opts = opts || {}; var self = this, r = this.score(sv, events), S = r.S.slice(), seen = {};
    events.forEach(function (e) { if (e.event_type in EV_W && self.idx[e.coupon_id] !== undefined) seen[e.coupon_id] = 1; });
    if (opts.exclude_seen !== false) Object.keys(seen).forEach(function (id) { S[self.idx[id]] = -1e9; });
    var lam = opts.lambda === undefined ? (this.M.diversity_lambda || 0) : opts.lambda;
    // v4.1 추천 정책: model_web.json의 policy(mode0=행동 0건, mode1=그 외). W4 = 다양성 재정렬 k-1개 + 탐색 1칸 (scorer.py와 동일)
    var pol = (this.M.policy || {})[r.mode === 'k0_blend' ? 'mode0' : 'mode1'];
    var usePolicy = k <= 20 && !opts.noPolicy && pol && pol.name === 'W4';
    var T = usePolicy ? pol.T : 1.0, explore = -1, cond = null, top;
    if (k > 20) top = S.map(function (v, i) { return i; }).filter(function (i) { return S[i] > -1e8; }).sort(function (a, b) { return S[b] - S[a] || a - b; }).slice(0, k);
    else if (usePolicy) {
      top = this.diversify(S, k - 1, lam, this.M.web_genre_cap || 0);
      var pool = S.map(function (v, i) { return v > -1e8 && top.indexOf(i) < 0; }), cap = this.M.web_genre_cap || 0;
      if (cap) { var gc = this.cat.map(function (c) { return c.g; }), cc = {}; top.forEach(function (i) { cc[gc[i]] = (cc[gc[i]] || 0) + 1; });   // 탐색 칸도 같은 분야 상한을 지킨다(후보가 남을 때만)
        var capped = pool.map(function (p, i) { return p && (cc[gc[i]] || 0) < cap; }); if (capped.some(Boolean)) pool = capped; }
      if (top.length === k - 1 && pool.some(Boolean)) {
        var g = this.cat.map(function (c) { return c.g; }), views = new Array(this.M.n_genres).fill(0), V = 0;
        events.forEach(function (e) { if (e.event_type === 'view' && self.idx[e.coupon_id] !== undefined) { views[g[self.idx[e.coupon_id]]] += 1; V += 1; } });
        var lamE = pol.lam || 0, z = S.map(function (v, i) { return (v + lamE * Math.sqrt(Math.log(V + 1) / (views[g[i]] + 1))) / T; });
        var u = opts.rand || S.map(function () { return Math.random(); }), best = -1, bv = -Infinity;
        for (var i = 0; i < S.length; i++) {
          if (!pool[i]) continue;
          var ui = Math.min(Math.max(u[i], 1e-12), 1 - 1e-12), v = z[i] - Math.log(-Math.log(ui));
          if (v > bv) { bv = v; best = i; }
        }
        cond = softmaxAt(z, pool, best); top = top.concat([best]); explore = best;
      }
    } else top = this.diversify(S, k, lam);
    var rs = k > 20 ? top.map(function () { return [null, 0]; }) : this.reasons(r.X, top);
    var valid = S.map(function (v) { return v > -1e8; }), zb = S.map(function (v) { return v / T; });
    var zs = top.map(function (i) { return S[i] / T; }), share = top.map(function (_, j) { return softmaxAt(zs, zs.map(function () { return true; }), j); });
    return { mode: r.mode, policy: usePolicy ? 'W4' : 'W1', T: T, n_behavior: r.k, seen: Object.keys(seen),
      items: top.map(function (i, j) { return { coupon_id: self.cat[i].id, rank: j + 1, score: S[i], mlp_score: r.mlp[i], reason_code: rs[j][0], reason_gain: rs[j][1], x: r.X[i],
        is_explore: i === explore, display_share: share[j], base_softmax_prob: softmaxAt(zb, valid, i), conditional_selection_prob: i === explore ? cond : 1.0 }; }) };
  };
  function softmaxAt(z, valid, j) {  // valid 안에서의 softmax 확률 중 j 자리
    var m = -Infinity; for (var i = 0; i < z.length; i++) if (valid[i] && z[i] > m) m = z[i];
    if (m === -Infinity) return 0; var tot = 0; for (i = 0; i < z.length; i++) if (valid[i]) tot += Math.exp(z[i] - m);
    return valid[j] ? Math.exp(z[j] - m) / tot : 0;
  }
  root.CCEngine = Engine;
  if (typeof module !== 'undefined') module.exports = Engine;
})(typeof window !== 'undefined' ? window : globalThis);
