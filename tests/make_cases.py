"""Python 엔진으로 기준 케이스를 만들어 tests/cases.json 에 저장 (JS 엔진 일치 검사용).
v4.1: 탐색 칸(W4)은 무작위이므로 케이스마다 고정 균등난수 rand(카탈로그 길이)를 함께 저장해 Python·JS에 같은 값을 넣는다."""
import json, sys, random
import numpy as np
sys.path.insert(0, 'apps/api')
from scorer import Engine
E = Engine('apps/api/model_web.json'); ids = E.ids; random.seed(0); rng = np.random.default_rng(0)
surveys = [None, {'genres': ['음식'], 'price': 'low', 'rate': '50', 'region': '수도권'},
           {'genres': ['호텔·료칸', '레저'], 'price': 'high', 'rate': 'any', 'region': '부산·울산·경남'},
           {'genres': [], 'price': 'any', 'rate': '60', 'region': 'any'},
           {'genres': ['레슨', '레저'], 'price': 'any', 'rate': 'any', 'region': 'any'}]  # v6.2: 설문 분야가 있는 첫 추천(k0_blend_survey)
cases = []
for sv in surveys:
    for n in [0, 1, 3, 8]:
        ev = [{'event_type': random.choice(['view', 'view', 'save', 'simulated_select']), 'coupon_id': random.choice(ids), 'hours_ago': round(random.uniform(0, 2), 3)} for _ in range(n)]
        rand = rng.random(E.n).round(12).tolist()
        r = E.recommend(sv, ev, rand=rand)
        it = r['items']
        cases.append({'survey': sv, 'events': ev, 'rand': rand,
                      'expect': {'mode': r['mode'], 'policy': r['policy'], 'T': r['T'], 'ids': [i['coupon_id'] for i in it],
                                 'scores': [i['score'] for i in it], 'reasons': [i['reason_code'] for i in it],
                                 'explore': [i['is_explore'] for i in it], 'share': [i['display_share'] for i in it],
                                 'base': [i['base_softmax_prob'] for i in it], 'cond': [i['conditional_selection_prob'] for i in it]}})
json.dump(cases, open('tests/cases.json', 'w', encoding='utf-8'), ensure_ascii=False)
print(len(cases), 'cases', 'policies', sorted({c['expect']['policy'] for c in cases}), 'explore slots', sum(any(c['expect']['explore']) for c in cases))
