/* 실험실 「사용자 테스트」 탭 데이터 (v6.2, 2026-12-13)
   · human: 배포 사이트(coupon-compass-kaist.vercel.app) 실사용자 중 2026-12-13 00:00(KST) 이후 리포트까지 마친 20명. Supabase actor_type='human'.
   · persona: sim/personas.mjs --n 100 --seed 20261213 (설계 30명 원형 + 성향을 조금씩 흔든 변형 70명). DB sim_run_id persona-100-s20261213.
   · random:  sim/run.mjs --kind main --n 100 --seed 20261213. DB sim_run_id main-100-s20261213.
   · 가상 사용자의 views는 상세 열기, 사람의 views도 같은 view 이벤트. 탐색 칸 반응의 분모는 추천 목록에 들어간 카드 수.
   · mix: prov = 잠정 판정(유형을 단정하지 않음). 나머지는 확정 판정 수. */
window.CC_USERS = {
  groups: [
    { key: 'human', name: '실사용자', n: 20, done: 20, survey: 14, views: 1.3, saves: 0.9, lists: 2.1, items: 4.5, budget: 0.81, explore_ratio: 1.2, prov: 0, bias: 0.30,
      mix: { focus: 5, hunter: 5, smart: 4, balanced: 2, premium: 2, discover: 1, planner: 1 },
      slot: { explore: { cards: 30, buy: 0.200 }, fixed: { cards: 120, buy: 0.383 } } },
    { key: 'persona', name: '설계 페르소나', n: 100, done: 90, survey: 91, views: 8.8, saves: 5.1, lists: 4.8, items: 2.9, budget: 0.61, explore_ratio: 3.4, prov: 0.20, bias: 0.567,
      mix: { focus: 35, hunter: 10, smart: 9, balanced: 5, discover: 4, planner: 4, premium: 3, careful: 2, prov: 18 },
      slot: { explore: { cards: 485, buy: 0.008 }, fixed: { cards: 1940, buy: 0.021 } } },
    { key: 'random', name: '무작위 가상 사용자', n: 100, done: 94, survey: 86, views: 6.7, saves: 4.0, lists: 7.7, items: 2.8, budget: 0.58, explore_ratio: 2.6, prov: 0.266, bias: 0.394,
      mix: { hunter: 20, focus: 17, planner: 12, smart: 11, discover: 6, balanced: 2, careful: 1, prov: 25 },
      slot: { explore: { cards: 765, buy: 0.014 }, fixed: { cards: 3060, buy: 0.012 } } }
  ],
  expect: { hit: 7, hit_secondary: 25, n: 57 },
  /* 온라인 추천 성능(sim/replay_human.mjs): 확정한 쿠폰을 정답으로, 확정 직전까지의 기록으로 225개 순위를 다시 매김 */
  online: { purchases: 90, from_ai: 52, sessions_ai: 18, sessions: 20,
    browse: { n: 16, ai: 0.688, pop: 0.25, rand: 0.052 },        /* 직접 둘러보다 산 쿠폰만 정답(주 지표) */
    survey: { n: 20, ai: 0.95, ai_old: 0.75, pop: 0.65, rand: 0.096 } },  /* 설문만으로 매긴 첫 추천(ai_old = 수정 전 결합) */
  feedback: { n: 4, mean: 4.5 }
};
