"""Coupon Compass 웹 추천 엔진 (numpy만 사용).

학습은 ml/ 에서 하고, 여기서는 내보낸 model_web.json(가중치·카탈로그 feature)만 읽어 추론한다.
브라우저용 apps/web/assets/js/engine.js 와 같은 계산을 하며, tests/test_parity.py 로 일치 여부를 검사한다.

입력 session:
  survey: {genres:[표시 장르], price:'low'|'mid'|'high'|'any', rate:'any'|'30'|'50'|'60', region:'수도권'...|'any'} 또는 None
  events: [{event_type:'view'|'save'|'simulated_select'|'simulated_purchase', coupon_id, hours_ago}]
"""
import json, math
import numpy as np

EV_W = {'view': 0.2, 'save': 0.4, 'simulated_select': 1.0, 'simulated_purchase': 1.0}
PURCHASE_TYPES = {'simulated_select', 'simulated_purchase'}
BEHAVIOR_TYPES = {'view', 'save', 'simulated_select', 'simulated_purchase'}


class Engine:
    def __init__(self, path_or_dict):
        M = json.load(open(path_or_dict, encoding='utf-8')) if isinstance(path_or_dict, str) else path_or_dict
        self.M = M
        cat = M['catalog']
        self.ids = [c['id'] for c in cat]
        self.idx = {c['id']: i for i, c in enumerate(cat)}
        self.n = len(cat)
        self.F = np.array([c['f_base'] for c in cat], float)
        self.genre = np.array([c['g'] for c in cat])
        self.ken = np.array([c['ken'] for c in cat])
        self.type = np.array([c['type'] for c in cat])
        self.area = [set(c['area']) for c in cat]
        self.item = np.array([[c['log_pop_p'], c['log_pop_v'], c['type_pop'], c['is_new'], c['hrs_since_start'],
                               c['log_price'], c['rate'], c['dispperiod']] for c in cat], float)
        self.ng, self.nk, self.nt = M['n_genres'], M['n_kens'], M['n_types']
        self.genre_label_to_idx = M['genre_label_to_idx']
        self.region = M['regions']  # {name: {kens:[idx], prefs:[str]}}
        self.price_band = np.array([c['pband'] for c in cat])  # 1..3 (카탈로그 3분위, 설문 기준)
        self.rate = np.array([c['rate'] for c in cat], float)
        self.pop_p = np.array([c['pop'] for c in cat], float)

    # ---------- 설문 → 가상 상호작용(프로필용) ----------
    def survey_pseudo(self, sv):
        """설문 조건에 맞는 카탈로그 쿠폰들을 '가상 관심'으로 보고 총 가중치 W_S를 나눠 준다(프로필 feature에만 사용)."""
        if not sv: return np.zeros(self.n)
        m = np.ones(self.n, bool)
        gs = [self.genre_label_to_idx[g] for g in (sv.get('genres') or []) if g in self.genre_label_to_idx]
        if gs: m &= np.isin(self.genre, gs)
        pb = {'low': 1, 'mid': 2, 'high': 3}.get(sv.get('price', 'any'))
        if pb: m2 = m & (self.price_band == pb); m = m2 if m2.any() else m
        if sv.get('rate', 'any') not in ('any', None):
            m2 = m & (self.rate >= float(sv['rate'])); m = m2 if m2.any() else m
        if not (gs or pb or sv.get('rate', 'any') not in ('any', None)): return np.zeros(self.n)
        w = m.astype(float); return self.M['survey_weight'] * w / max(w.sum(), 1)

    def region_prefs(self, sv):
        r = (sv or {}).get('region', 'any')
        return self.region.get(r) if r in self.region else None

    # ---------- feature 행렬 (카탈로그 전체, 1명) ----------
    def features(self, sv, events):
        n = self.n; decay = lambda h: math.exp(-(h / 24.0) / self.M['half_life_days'])
        seen_w = np.zeros(n); cnt = np.zeros(n); last = np.full(n, 720.0); bought = np.zeros(n)
        prof_w = np.zeros(n)  # 행동 기반 coupon 가중치
        n_ev = n_p = 0
        for e in events:
            i = self.idx.get(e['coupon_id']); t = e['event_type']
            if i is None or t not in BEHAVIOR_TYPES: continue
            h = max(float(e.get('hours_ago', 0.0)), 0.0); w = EV_W[t] * decay(h)
            seen_w[i] += w; cnt[i] += 1; last[i] = min(last[i], h); prof_w[i] += w; n_ev += 1
            if t in PURCHASE_TYPES: bought[i] = 1; n_p += 1
        pw = prof_w + self.survey_pseudo(sv)
        P = pw @ self.F
        Fn = self.F / (np.linalg.norm(self.F, axis=1, keepdims=True) + 1e-9)
        cos = Fn @ (P / (np.linalg.norm(P) + 1e-9))
        reg = self.region_prefs(sv)
        UK = np.bincount(self.ken, weights=prof_w, minlength=self.nk).astype(float)
        if reg: UK[reg['kens']] += self.M['survey_weight'] / len(reg['kens'])
        ken_share = (UK / (UK.sum() + 1e-12))[self.ken]
        pref = np.array([float(bool(reg) and bool(self.area[i] & set(reg['prefs']))) for i in range(n)])
        UT = np.bincount(self.type, weights=pw, minlength=self.nt).astype(float)
        type_share = (UT / (UT.sum() + 1e-12))[self.type]
        UG = np.bincount(self.genre, weights=pw, minlength=self.ng).astype(float)
        genre_share = (UG / (UG.sum() + 1e-12))[self.genre]
        user = np.array([math.log1p(n_ev), math.log1p(n_p), self.M['default_age'], self.M['default_female']])
        X = np.column_stack([seen_w, np.log1p(cnt), last, bought, cos, ken_share, pref, type_share, genre_share,
                             self.item, np.tile(user, (n, 1)), np.eye(self.ng)[self.genre]])
        return X, UT, n_ev

    # ---------- 모델 ----------
    def mlp(self, X):
        Z = X.copy(); Z[:, self.M['log_cols']] = np.log1p(np.maximum(Z[:, self.M['log_cols']], 0))
        out = []
        for m in self.M['mlp']:
            h = (Z - np.array(m['mean'])) / np.array(m['scale'])
            for k, (W, b) in enumerate(zip(m['coefs'], m['intercepts'])):
                h = h @ np.array(W) + np.array(b)
                h = np.maximum(h, 0) if k < len(m['coefs']) - 1 else 1 / (1 + np.exp(-h))
            out.append(h[:, 0])
        return np.mean(out, 0)

    def dae(self, UT):
        x = UT / (UT.sum() + 1e-12); d = self.M['dae']
        h = np.maximum(x @ np.array(d['coefs'][0]) + np.array(d['intercepts'][0]), 0)
        return (h @ np.array(d['coefs'][1]) + np.array(d['intercepts'][1]))[self.type]

    @staticmethod
    def rank_pct(s):
        r = np.empty(len(s)); r[np.argsort(s, kind='stable')] = np.arange(len(s)); return r / max(len(s) - 1, 1)

    def score(self, sv, events):
        X, UT, k = self.features(sv, events)
        s_mlp = self.mlp(X)
        tie = 1e-6 * self.rank_pct(self.pop_p)
        if k == 0:  # 행동 0건: 실험 C에서 검증한 결합(MLP + 타입 인기 + DAE)
            # v6.2: 설문에서 분야를 골랐으면 유형 인기를 빼고 MLP + DAE로 시작(engine.js와 동일). 설문 없음은 기존 결합 그대로
            sg = bool(sv) and any(g in self.M['genre_label_to_idx'] for g in (sv.get('genres') or []))
            w = (sg and self.M.get('k0_blend_survey')) or self.M['k0_blend']
            s = w['mlp'] * self.rank_pct(s_mlp) + w['pop_type'] * self.rank_pct(self.item[:, 2]) + w['dae'] * self.rank_pct(self.dae(UT))
            return s + tie, X, s_mlp, 'k0_blend'
        a = self.M.get('profile_alpha', 0.0)  # 행동 ≥1건: 관심 프로필(콘텐츠 코사인) 순위를 α만큼 섞음 (실험 C-val로 α=0.1 선택)
        if a: return self.rank_pct(s_mlp) + a * self.rank_pct(np.round(X[:, 4], 9)) + tie, X, s_mlp, 'mlp+profile'
        return s_mlp + tie, X, s_mlp, 'mlp'

    # ---------- 추천 이유: feature 그룹을 중립값으로 바꿨을 때 MLP 점수 하락폭 ----------
    GROUPS = {'profile': [4, 7, 8], 'region': [5, 6], 'popular': [9, 10, 11, 12, 13], 'price': [14, 15]}

    def reasons(self, X, top):
        base = self.mlp(X[top]); med = np.median(X, 0); out = []
        for j, i in enumerate(top):
            best, bv = None, 0.0
            for g, cols in self.GROUPS.items():
                Z = X[[i]].copy(); Z[0, cols] = 0.0 if g in ('profile', 'region') else med[cols]
                d = base[j] - self.mlp(Z)[0]
                if d > bv: best, bv = g, d
            out.append((best, round(float(bv), 4)))
        return out

    def diversify(self, S, k, lam, cap=0):
        """장르 다양성 재정렬: 순위 백분위 − λ × (이미 뽑힌 같은 장르 수). λ=0이면 점수순 그대로 (검증셋에서 λ=0.02 선택)
        cap: 한 분야가 차지할 수 있는 최대 칸 수(웹 v6.1, 0이면 제한 없음). 다른 분야 후보가 없을 때만 넘긴다(engine.js와 동일)"""
        P = self.rank_pct(S); valid = S > -1e8; cnt = {}; chosen = []
        for _ in range(min(k, int(valid.sum()))):
            adj = P - lam * np.array([cnt.get(g, 0) for g in self.genre]); adj[~valid] = -1e9; adj[chosen] = -1e9
            j = int(np.argmax(adj))
            if cap:
                capped = adj.copy(); capped[[cnt.get(g, 0) >= cap for g in self.genre]] = -1e9
                if capped.max() > -1e8: j = int(np.argmax(capped))
            chosen.append(j); cnt[self.genre[j]] = cnt.get(self.genre[j], 0) + 1
        return chosen

    # ---------- v4.1 추천 정책 (ml/src/run_web_policy.py에서 웹 점수 기준으로 검증·선정) ----------
    def policy_for(self, mode):
        """행동 0건(k0_blend)=mode0, 그 외=mode1. model_web.json의 policy가 없거나 W1이면 기존 방식(다양성 재정렬 5개)."""
        pol = (self.M.get('policy') or {}).get('mode0' if mode == 'k0_blend' else 'mode1')
        return pol if pol and pol.get('name') == 'W4' else {'name': 'W1'}

    @staticmethod
    def softmax(z, valid):
        z = np.where(valid, z, -np.inf)
        if not np.isfinite(z).any(): return np.zeros(len(z))
        e = np.where(np.isfinite(z), np.exp(z - np.max(z[np.isfinite(z)])), 0.0); return e / e.sum()

    def recommend(self, sv, events, k=5, exclude_seen=True, rand=None):
        """rand: 탐색 칸 추출용 균등난수 배열(카탈로그 길이). 테스트에서 Python·JS에 같은 값을 넣어 일치를 검사한다."""
        S, X, s_mlp, mode = self.score(sv, events)
        seen = {e['coupon_id'] for e in events if e['event_type'] in BEHAVIOR_TYPES}
        S = S.copy()
        if exclude_seen:
            for cid in seen:
                if cid in self.idx: S[self.idx[cid]] = -1e9
        pol = self.policy_for(mode); lam_d = self.M.get('diversity_lambda', 0.0); valid = S > -1e8
        T = float(pol.get('T', 1.0)); explore = None; cond = None
        if pol['name'] == 'W4':
            top = self.diversify(S, k - 1, lam_d, int(self.M.get('web_genre_cap') or 0))
            pool = valid.copy(); pool[top] = False
            cap = int(self.M.get('web_genre_cap') or 0)
            if cap:   # 탐색 칸도 같은 분야 상한을 지킨다(후보가 남을 때만, engine.js와 동일)
                cc = np.bincount(self.genre[top], minlength=self.ng); capped = pool & (cc[self.genre] < cap)
                if capped.any(): pool = capped
            if len(top) == k - 1 and pool.any():
                views = np.bincount([self.genre[self.idx[e['coupon_id']]] for e in events
                                     if e['event_type'] == 'view' and e['coupon_id'] in self.idx], minlength=self.ng).astype(float)
                bonus = pol.get('lam', 0.0) * np.sqrt(np.log(views.sum() + 1.0) / (views[self.genre] + 1.0))
                z = (S + bonus) / T
                u = np.clip(np.asarray(rand, float) if rand is not None else np.random.random(self.n), 1e-12, 1 - 1e-12)
                g = -np.log(-np.log(u)); j = int(np.argmax(np.where(pool, z + g, -np.inf)))
                cond = float(self.softmax(z, pool)[j]); top = top + [j]; explore = j
        else:
            top = self.diversify(S, k, lam_d)
        rs = self.reasons(X, top)
        base = self.softmax(S / T, valid)              # 후보 전체 softmax의 첫 추출 확률 (참고값)
        share = self.softmax(S[top] / T, np.ones(len(top), bool)) if top else np.zeros(0)   # 화면 표시 비중 (최종 점수 기준)
        return {'mode': mode, 'policy': pol['name'], 'T': T, 'n_behavior': int(sum(1 for e in events if e['event_type'] in BEHAVIOR_TYPES)),
                'items': [{'coupon_id': self.ids[i], 'rank': r + 1, 'score': float(S[i]), 'mlp_score': float(s_mlp[i]),
                           'reason_code': rs[r][0], 'reason_gain': rs[r][1], 'is_explore': i == explore,
                           'display_share': float(share[r]), 'base_softmax_prob': float(base[i]),
                           'conditional_selection_prob': cond if i == explore else 1.0} for r, i in enumerate(top)],
                'seen': [c for c in seen if c in self.idx]}
