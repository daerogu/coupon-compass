"""v4 P0: 학습 positive를 제외한 negative 추출 (NCF·BPR 공용).

교안 10주차 2차시 build_samples(), 14주차 2차시 sample_triplets()와 같은 원칙:
negative 후보 = 전체 아이템 - 그 사용자의 학습 positive.
v3는 rng.integers(0, n_items)로 균등 추출해 positive가 섞일 수 있었다.

numpy만 쓰므로 데이터 없이 단위 테스트할 수 있다 (tests/test_v4_units.py).
"""
import numpy as np

STATS = {}  # 마지막 호출의 충돌 통계 (보고서 3장 '미관측 처리'에 실측값으로 기록)


def pos_codes(uu, ii, n_items):
    """(user, item) 쌍을 int64 코드로. 중복은 제거."""
    return np.unique(np.asarray(uu, np.int64) * n_items + np.asarray(ii, np.int64))


def sample_negatives(uu, n_items, codes, rng, max_rounds=50, tag=None):
    """uu의 각 원소마다 그 사용자의 학습 positive가 아닌 아이템 1개를 균등 추출.

    처음 균등 추출에서 positive와 겹친 비율(collision_rate)을 STATS에 기록하고,
    겹친 자리만 다시 뽑는 rejection 방식으로 고친다.
    """
    uu = np.asarray(uu, np.int64)
    j = rng.integers(0, n_items, len(uu))
    bad = np.isin(uu * n_items + j, codes)
    first = float(bad.mean()) if len(uu) else 0.0
    rounds = 0
    while bad.any() and rounds < max_rounds:
        idx = np.where(bad)[0]
        j[idx] = rng.integers(0, n_items, len(idx))
        bad[idx] = np.isin(uu[idx] * n_items + j[idx], codes)
        rounds += 1
    left = int(bad.sum())  # 모든 아이템이 positive인 사용자처럼 뽑을 수 없는 경우
    if tag is not None:
        s = STATS.setdefault(tag, {'draws': 0, 'collisions': 0.0, 'unresolved': 0})
        s['draws'] += len(uu); s['collisions'] += first * len(uu); s['unresolved'] += left
    return j, first, left, ~bad  # ok: 유효 negative를 뽑은 자리. 호출부는 ok가 아닌 표본을 학습에서 뺀다


def negatives_or_drop(uu, n_items, codes, rng, tag=None):
    """(j, ok) — 재추출에 실패한 표본(ok=False)은 호출부가 학습에서 제외한다 (positive가 negative로 들어가지 않게)."""
    j, _, _, ok = sample_negatives(uu, n_items, codes, rng, tag=tag)
    return j, ok


def collision_report():
    """{tag: 처음 추출 기준 충돌 비율} — v3 방식이었다면 positive가 negative로 들어갔을 비율"""
    return {k: dict(draws=v['draws'], collision_rate=v['collisions'] / max(v['draws'], 1),
                    unresolved=v['unresolved']) for k, v in STATS.items()}
