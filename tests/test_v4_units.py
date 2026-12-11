"""v4 단위 테스트 (Ponpare 데이터 없이 실행): python -m pytest tests/test_v4_units.py -q"""
import os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'ml', 'src'))
from negs import pos_codes, sample_negatives, collision_report, STATS
from policies import softmax, T_of_N, policy_A, policy_B, policy_C, display_shares, to_logit, explore_pool, exposure_record


def test_negatives_exclude_training_positives():
    rng = np.random.default_rng(0); n_items = 20
    uu = np.repeat(np.arange(50), 6); ii = np.array([rng.choice(n_items, 6, replace=False) for _ in range(50)]).ravel()
    codes = pos_codes(uu, ii, n_items); STATS.clear()
    j, first, left, ok = sample_negatives(uu, n_items, codes, rng, tag='t')
    assert left == 0 and ok.all()
    assert not np.isin(uu * n_items + j, codes).any()          # positive가 negative로 들어가지 않음
    assert 0.2 < first < 0.4                                     # 6/20=0.3: v3 방식의 충돌률을 실측으로 보고
    assert abs(collision_report()['t']['collision_rate'] - first) < 1e-12


def test_negatives_unresolvable_user_is_counted():
    rng = np.random.default_rng(1); uu = np.zeros(10, int); ii = np.arange(10) % 3   # 사용자 0이 아이템 3개 전부 positive
    j, first, left, ok = sample_negatives(uu, 3, pos_codes(uu, ii, 3), rng, max_rounds=5)
    assert first == 1.0 and left == 10 and not ok.any()     # 호출부는 ok=False 표본을 학습에서 제외 (negatives_or_drop)
    from negs import negatives_or_drop
    j2, ok2 = negatives_or_drop(np.r_[uu, 1], 3, pos_codes(uu, ii, 3), rng)
    assert ok2.sum() == 1 and ok2[-1]                         # 사용자 1은 positive가 없어 정상 추출


def test_softmax_and_display_share():
    s = np.array([3., 2., 1., 0., -1e9])
    p = softmax(s, 1.0); assert abs(p.sum() - 1) < 1e-12 and p[-1] == 0
    assert softmax(s, 0.1)[0] > softmax(s, 2.0)[0]               # T가 낮을수록 상위 집중
    sh = display_shares(s, np.array([0, 1, 2])); assert abs(sh.sum() - 1) < 1e-12 and sh[0] > sh[1] > sh[2]


def test_T_of_N_decreases_to_Tmin():
    T = T_of_N(np.array([0, 1, 5, 50]), Tmin=0.5, Tmax=2.0, tau=5)
    assert abs(T[0] - 2.0) < 1e-12 and np.all(np.diff(T) < 0) and abs(T[-1] - 0.5) < 1e-3


def test_policy_A_matches_argsort_and_skips_masked():
    s = np.array([0.1, 0.9, -1e9, 0.5, 0.7, 0.3, 0.2])
    r = policy_A(s); assert list(r['shown']) == [1, 4, 3, 5, 6]
    r2 = policy_A(np.array([0.5, -1e9, 0.1])); assert list(r2['shown']) == [0, 2]   # 안 본 후보 < 5면 짧은 목록


def test_policy_B_low_T_equals_A_and_never_masked():
    rng = np.random.default_rng(0); s = np.linspace(0, 5, 30); s[3] = -1e9
    assert list(policy_B(s, 1e-4, rng)['shown']) == list(policy_A(s)['shown'])
    for _ in range(200): assert 3 not in policy_B(s, 5.0, rng)['shown']


def test_policy_B_samples_lower_ranks_at_high_T():
    rng = np.random.default_rng(0); s = np.linspace(0, 3, 100)
    low = np.mean([np.mean(policy_B(s, 3.0, rng)['shown'] < 95) for _ in range(300)])
    assert low > 0.3


def test_policy_C_top4_fixed_and_explore_from_other_less_experienced_genre():
    rng = np.random.default_rng(0)
    s = np.array([5, 4.9, 4.8, 4.7, 4.6, 1.0, 0.9, 0.8, 0.7])
    genre = np.array([0, 0, 1, 1, 0, 2, 3, 2, 3])
    exp = {0: .6, 1: .3, 2: .1, 3: .0}           # 장르 2·3은 Top-4에 없음, 3이 덜 경험 → 중앙값 이하 = {2,3} 중 ≤0.05 → 3
    for _ in range(100):
        r = policy_C(s, genre, exp, N=0, rng=rng)
        assert list(r['shown'][:4]) == [0, 1, 2, 3] and r['explore'][-1] and not r['explore'][:4].any()
        assert genre[r['shown'][-1]] == 3 and r['explore_stage'] == 'less_experienced_genre'


def test_policy_C_fallback_when_no_other_genre():
    rng = np.random.default_rng(0); s = np.array([5., 4, 3, 2, 1, 0]); genre = np.zeros(6, int)
    r = policy_C(s, genre, {0: 1.0}, N=3, rng=rng)
    assert r['explore_stage'] == 'fallback' and r['shown'][-1] in (4, 5)


def test_exposure_record_fields():
    r = policy_A(np.array([.3, .2, .1, .05, .01, .0]))
    rec = exposure_record('req1', 'mlp-2026-11', 'A', r, np.array([.3, .2, .1, .05, .01, .0]), list('abcdef'))
    assert [x['rank'] for x in rec] == [1, 2, 3, 4, 5] and abs(sum(x['display_share'] for x in rec) - 1) < 1e-9


def test_to_logit_monotone():
    p = np.array([0.01, 0.2, 0.5, 0.9]); assert np.all(np.diff(to_logit(p)) > 0) and abs(to_logit(np.array([.5]))[0]) < 1e-9


from policies import P1, P4, genre_bonus, select_config


def test_P4_bonus_larger_for_less_viewed_genre_and_zero_without_history():
    b = genre_bonus(np.array([0, 1, 2]), np.array([10, 2, 0]), lam=1.0)
    assert b[2] > b[1] > b[0] > 0
    assert np.allclose(genre_bonus(np.array([0, 1]), np.zeros(3), 1.0), 0)      # 이력 0건 → ln(1)=0 → 보너스 0


def test_P4_top4_fixed_explore_prefers_unseen_genre():
    rng = np.random.default_rng(0)
    s = np.array([5, 4.9, 4.8, 4.7, 1.0, 1.0, 1.0]); genre = np.array([0, 0, 0, 0, 0, 1, 2])
    views = np.array([30, 30, 0])                                   # 장르 2는 한 번도 안 봄
    picks = [P4(s, genre, views, rng, lam=2.0, T=0.5)['shown'][-1] for _ in range(300)]
    assert all(list(P4(s, genre, views, rng)['shown'][:4]) == [0, 1, 2, 3] for _ in range(5))
    assert np.mean(np.array(picks) == 6) > 0.6


def test_select_config_rule():
    g = [dict(HR5=.40, NDCG5=.30, Coverage=.50, id='a'), dict(HR5=.41, NDCG5=.31, Coverage=.505, id='b'),
         dict(HR5=.37, NDCG5=.20, Coverage=.90, id='c')]                # c는 HR 하락 5%p → 탈락
    best = select_config(g, base_hr=0.42)
    assert best['id'] == 'b'                                            # a·b Coverage 1%p 이내 동률 → NDCG 높은 b
    assert select_config([dict(HR5=.30, NDCG5=.2, Coverage=.9)], base_hr=0.42) is None   # 조건 불충족 → P1 유지


from policies import P2, P3


def test_short_candidate_lists_return_all_valid():          # 후보가 k개 미만인 경우
    rng = np.random.default_rng(0)
    for nvalid in [1, 2, 4]:
        s = np.r_[np.linspace(1, 0, nvalid), np.full(6, -1e9)]; g = np.arange(len(s)) % 3
        for r in [P3(s, g, np.zeros(3), 0, rng), P4(s, g, np.zeros(3), rng), P1(s), P2(s, 1.0, rng)]:
            assert len(r['shown']) == nvalid and set(r['shown']) == set(range(nvalid)) and not r['explore'].any()


def test_conditional_selection_probs():
    rng = np.random.default_rng(0); s = np.array([2., 1, 0, -1, -2, -3]); g = np.array([0, 0, 1, 1, 2, 2])
    r1 = P1(s); assert np.all(r1['conditional_selection_prob'] == 1)
    r2 = P2(s, 1.0, rng); cp = r2['conditional_selection_prob']; assert np.all((cp > 0) & (cp <= 1))
    first = r2['shown'][0]; assert abs(cp[0] - softmax(s, 1.0)[first]) < 1e-12     # 첫 단계 = 전체 softmax
    r3 = P3(s, g, np.array([5, 5, 0]), 0, rng)
    assert np.all(r3['conditional_selection_prob'][:4] == 1) and 0 < r3['conditional_selection_prob'][4] <= 1
    assert abs(r3['display_share'].sum() - 1) < 1e-12


def test_all_masked_candidates_return_empty_without_error():   # 유효 후보가 0개인 경우(ValueError 방지)
    rng = np.random.default_rng(0); s = np.full(6, -1e9); g = np.zeros(6, int)
    for r in [P1(s), P2(s, 1.0, rng), P3(s, g, np.zeros(1), 0, rng), P4(s, g, np.zeros(1), rng)]:
        assert len(r['shown']) == 0 and len(r['conditional_selection_prob']) == 0 and len(r['display_share']) == 0
