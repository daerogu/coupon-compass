"""v4 추천 정책 (실험 E): 학습된 점수를 화면 노출로 바꾸는 규칙. 새 학습 모델이 아니다.

P1 결정적 Top-5          : 점수 상위 5개 (v3 방식, 정확도 기준선)                        [필수]
P2 고정 T Softmax         : 후보 전체 softmax(s/T)에서 5개 비복원 추출 (교수님 TIP: 하위 쿠폰 노출) [필수]
P3 동적 T 탐색            : 상위 4개 고정 + 5번째 칸은 Top-4에 없는 장르 중 사용자가 덜 경험한 장르에서
                           softmax(s/T(N)) 추출. T(N)은 누적 행동 수 N이 늘수록 Tmin으로 수렴.       [필수]
                           (합의안의 '정책 C = Top-4 + 탐색 1칸 + 행동 수 기반 T'와 같다)
P4 장르 조회 수 보너스     : 상위 4개 고정 + 5번째 칸을 softmax((s + λ·√(ln(V_u+1)/(N_ug+1)))/T)로 추출.
                           N_ug = 사용자 u의 장르 g 조회 수, V_u = 전체 조회 수. 적게 본 장르일수록 보너스가 크고
                           많이 볼수록 0으로 수렴(UCB 형태). 웹에서는 '노출 수'로 바꿀 수 있다.               [선택 비교]

확률 필드를 구분한다 (노출 로그용).
- base_softmax_prob         : 후보 전체 softmax의 첫 추출 확률. 정책과 무관한 참고값. 후보가 ~225개라 값이 작다.
- conditional_selection_prob: 각 자리를 실제로 고른 단계의 조건부 선택 확률. 결정적 자리 = 1.0,
                              P2 = Plackett-Luce 단계별 확률, P3·P4 탐색 칸 = 제한 후보군 안의 softmax 확률.
- display_share             : 화면 표시 쿠폰끼리 재정규화한 상대 추천 비중. 순서와 같은 '최종 정책 점수'로 계산한다
                              (웹 행동 0건 결합 점수처럼 간격이 좁으면 비중이 비슷하게 나오며, 그대로 표시한다).
- 구매 확률                  : 보정 전에는 알 수 없으므로 표시하지 않는다 (1:10 negative 학습이라 sigmoid 값이 과대).

교수님의 N 페널티 수식은 확인하지 못했으므로, 탐색·활용 개념을 응용한 자체 정책으로 설명한다.
numpy만 사용 → 웹 엔진(engine.js) 이식과 단위 테스트가 쉽다.
"""
import numpy as np

MASK_FLOOR = -1e8  # core.MASK_FLOOR와 같은 값: 이 이하 점수는 후보에서 가린 것


def to_logit(p, eps=1e-6):
    """Feature-MLP 출력(5시드 평균 sigmoid 확률)을 logit으로. 이미 logit/점수면 그대로 써도 된다."""
    p = np.clip(np.asarray(p, float), eps, 1 - eps)
    return np.log(p) - np.log1p(-p)


def softmax(s, T=1.0, valid=None):
    s = np.asarray(s, float)
    z = np.where(valid if valid is not None else s > MASK_FLOOR, s / max(T, 1e-6), -np.inf)
    z = z - np.max(z[np.isfinite(z)]) if np.isfinite(z).any() else z
    e = np.where(np.isfinite(z), np.exp(z), 0.0)
    tot = e.sum()
    return e / tot if tot > 0 else e


def T_of_N(N, Tmin=0.5, Tmax=2.0, tau=5.0):
    """행동 수 N이 적으면 넓게 탐색(Tmax), 쌓이면 점수 중심(Tmin)으로 수렴."""
    return Tmin + (Tmax - Tmin) * np.exp(-np.asarray(N, float) / tau)


def _gumbel_order(s, T, rng, valid):
    """Plackett-Luce 비복원 추출 = s/T + Gumbel 잡음의 내림차순 (Gumbel-top-k, 정확한 방법)."""
    g = -np.log(-np.log(rng.uniform(1e-12, 1.0, len(s))))
    z = np.where(valid, s / max(T, 1e-6) + g, -np.inf)
    return np.argsort(-z)


def display_shares(s, shown, T=1.0):
    """표시된 쿠폰끼리만 softmax로 재정규화한 상대 추천 비중 (합 = 1)."""
    return softmax(np.asarray(s, float)[shown], T, valid=np.ones(len(shown), bool))


def _result(s, shown, T, explore, cond_prob=None):
    """base_softmax_prob        : 후보 전체 softmax(s/T)에서의 '첫 추출' 확률 (정책과 무관한 참고값)
       conditional_selection_prob: 그 자리를 실제로 고른 단계의 조건부 선택 확률 (결정적 선택 = 1.0)
       display_share            : 화면에 표시된 쿠폰끼리 재정규화한 상대 추천 비중 (최종 점수 기준)"""
    shown = np.asarray(shown, int)
    cp = np.ones(len(shown)) if cond_prob is None else np.asarray(cond_prob, float)
    return dict(shown=shown, explore=np.asarray(explore, bool), base_softmax_prob=softmax(s, T)[shown],
                conditional_selection_prob=cp, display_share=display_shares(s, shown, T), T=float(T))


def _pl_cond_probs(z, order, valid):
    """Plackett-Luce 순차 비복원 추출에서 각 단계의 조건부 확률: exp(z_i) / Σ_{남은 후보} exp(z_j)."""
    if len(order) == 0 or not np.any(valid): return np.zeros(0)  # v4.1: 유효 후보 0개면 빈 결과 (ValueError 방지)
    z = np.where(valid, z, -np.inf); m = np.max(z[np.isfinite(z)]); e = np.where(np.isfinite(z), np.exp(z - m), 0.0)
    rem = e.sum(); out = []
    for i in order:
        out.append(e[i] / rem if rem > 0 else 1.0); rem -= e[i]
    return np.array(out)


def policy_A(s, k=5):
    s = np.asarray(s, float); valid = s > MASK_FLOOR
    order = np.argsort(-np.where(valid, s, -np.inf))[:min(k, valid.sum())]
    return _result(s, order, 1.0, np.zeros(len(order), bool))


def policy_B(s, T, rng, k=5):
    s = np.asarray(s, float); valid = s > MASK_FLOOR
    order = _gumbel_order(s, T, rng, valid)[:min(k, valid.sum())]
    return _result(s, order, T, np.zeros(len(order), bool), _pl_cond_probs(s / max(T, 1e-6), order, valid))


def explore_pool(genre, top_idx, genre_exp, valid):
    """탐색 칸 후보.
    1) Top-4에 없는 장르 중, 사용자 경험(genre_exp: 장르별 이력 비중 또는 횟수)이 그 장르들의 중앙값 이하인 장르
    2) 없으면 Top-4에 없는 장르 전체  3) 그래도 없으면 Top-4를 뺀 일반 후보.  반환: (bool 마스크, 단계)"""
    genre = np.asarray(genre); base = valid.copy(); base[top_idx] = False
    out_g = np.setdiff1d(np.unique(genre[base]), np.unique(genre[top_idx]))
    if len(out_g):
        e = np.array([genre_exp.get(int(g), 0.0) if isinstance(genre_exp, dict) else genre_exp[int(g)] for g in out_g])
        less = out_g[e <= np.median(e)]
        m = base & np.isin(genre, less)
        if m.any(): return m, 'less_experienced_genre'
        m = base & np.isin(genre, out_g)
        if m.any(): return m, 'other_genre'
    return base, 'fallback'


def policy_C(s, genre, genre_exp, N, rng, k=5, Tmin=0.5, Tmax=2.0, tau=5.0):
    s = np.asarray(s, float); valid = s > MASK_FLOOR
    n = min(k, int(valid.sum()))
    T = float(T_of_N(N, Tmin, Tmax, tau))
    if n < k:  # v4 P0: 유효 후보가 k개 미만이면 탐색 칸 없이 유효 후보 전체를 결정적으로 반환
        allv = np.argsort(-np.where(valid, s, -np.inf))[:n]
        return _result(s, allv, T, np.zeros(n, bool))
    top = np.argsort(-np.where(valid, s, -np.inf))[:k - 1]
    pool, stage = explore_pool(genre, top, genre_exp, valid)
    j = _gumbel_order(s, T, rng, pool)[0]
    cp = np.r_[np.ones(len(top)), softmax(s, T, valid=pool)[j]]  # 탐색 칸은 제한 후보군 안의 조건부 확률
    r = _result(s, np.r_[top, j], T, np.r_[np.zeros(len(top), bool), True], cp); r['explore_stage'] = stage
    return r


def genre_bonus(genre, views_by_genre, lam):
    """P4 탐색 보너스 λ·√(ln(V+1)/(N_g+1)) — 후보별 값. views_by_genre: 장르 index → 조회 수."""
    genre = np.asarray(genre); v = np.asarray(views_by_genre, float)
    V = v.sum(); return lam * np.sqrt(np.log(V + 1.0) / (v[genre] + 1.0))


def policy_D(s, genre, views_by_genre, rng, lam=0.5, T=1.0, k=5):
    """P4: 상위 4개 고정 + 탐색 1칸 = Top-4를 뺀 후보에서 softmax((s + 장르 보너스)/T) 추출.
    행동이 하나도 없으면 ln(1)=0이라 보너스가 0 → 점수만으로 추출."""
    s = np.asarray(s, float); valid = s > MASK_FLOOR
    n = min(k, int(valid.sum()))
    if n < k:  # 유효 후보가 k개 미만이면 전체를 결정적으로 반환
        allv = np.argsort(-np.where(valid, s, -np.inf))[:n]
        return _result(s, allv, T, np.zeros(n, bool))
    top = np.argsort(-np.where(valid, s, -np.inf))[:k - 1]
    pool = valid.copy(); pool[top] = False
    sb = s + genre_bonus(genre, views_by_genre, lam)
    j = _gumbel_order(sb, T, rng, pool)[0]
    cp = np.r_[np.ones(len(top)), softmax(sb, T, valid=pool)[j]]
    r = _result(s, np.r_[top, j], T, np.r_[np.zeros(len(top), bool), True], cp); r['explore_stage'] = 'genre_bonus'
    return r


# 보고서·노트북용 이름 (P1~P4)
P1, P2, P3, P4 = policy_A, policy_B, policy_C, policy_D


def select_config(grid, base_hr, max_drop=0.02, cov_tie=0.01):
    """사전 확정한 선정 규칙 (검증 구간 결과에만 적용, 테스트 결과로 재튜닝 금지).
    1) 검증 HR@5 ≥ P1 HR@5 − max_drop(2%p, 우리가 정한 운영 허용치)인 설정만 남긴다.
    2) Coverage 최대. Coverage 차이가 cov_tie(1%p) 이내면 동률로 보고 NDCG@5가 높은 쪽.
    3) 남는 설정이 없으면 None → 그 정책은 채택하지 않고 P1 유지.
    grid: dict 목록 (HR5, NDCG5, Coverage 포함)."""
    ok = [g for g in grid if g['HR5'] >= base_hr - max_drop - 1e-12]
    if not ok: return None
    top_cov = max(g['Coverage'] for g in ok)
    tied = [g for g in ok if g['Coverage'] >= top_cov - cov_tie - 1e-12]
    return max(tied, key=lambda g: (g['NDCG5'], g['Coverage']))


def exposure_record(request_id, model_version, policy, res, raw_scores, coupon_ids):
    """웹 exposures 테이블에 남길 행 (향후 온라인 검증의 분모)."""
    return [dict(request_id=request_id, model_version=model_version, policy=policy, rank=r + 1,
                 coupon_id=coupon_ids[i], raw_score=float(raw_scores[i]), T=res['T'],
                 base_softmax_prob=float(res['base_softmax_prob'][r]),
                 conditional_selection_prob=float(res['conditional_selection_prob'][r]),
                 display_share=float(res['display_share'][r]),
                 is_explore=bool(res['explore'][r]))
            for r, i in enumerate(res['shown'])]
