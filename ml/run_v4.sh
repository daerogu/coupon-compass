#!/usr/bin/env bash
# v4 전체 재현 순서. 사용: CC_DATA=<Ponpare CSV 폴더> bash ml/run_v4.sh
# 결과 CSV는 ml/results/에 쓰이고, 중간 pickle도 ml/results/에 남는다(용량 큼, 커밋하지 않음).
set -euo pipefail
cd "$(dirname "$0")"
: "${CC_DATA:?Ponpare CSV 폴더를 CC_DATA로 지정하세요}"
python src/prepare_data.py
cd results
python ../src/dist_compare.py        # 실험 A: 학습·검증·테스트 분포
python ../src/run_all_B.py           # 실험 B: 고전 모델 + LightGBM (BPR negative 수정 반영, 충돌률 기록)
python ../src/final_main.py          # 실험 B: Feature-MLP 5시드, 신뢰구간, 다양성
python ../src/run_usercf.py           # 실험 B: User-CF(ID·유형) 기준 모델 (v4.5.4, B_final_ci.csv에 행 추가)
python ../src/run_jax.py             # 실험 B: NCF 3종·GRU (negative 수정 반영, 충돌률 기록)
python ../src/run_C.py               # 실험 C-1 (events pickle 없으면 생성)
python ../src/run_C_mlp.py           # 실험 C-1 Feature-MLP + k별 결합
python ../src/discovery.py           # 발견 지표 B·C (마스킹 수정 반영)
python ../src/c_seeds.py             # 실험 C 시드 안정성 (보고서 인용 시)
python ../src/profile_blend.py       # 웹 관심 프로필 α 검증 (보고서 인용 시)
python ../src/expC2.py               # 실험 C-2 공통 표본 (신규)
python ../src/run_ablation_mlp.py    # 실험 D: Feature-MLP context ablation (신규)
python ../src/run_policy.py          # 실험 E: 추천 정책 A/B/C (신규)
python ../src/run_web_policy.py      # 실험 E-web: 웹 실제 점수 기준 W1/W4 모드별 선정 (결합 설정은 web_params.py, model_web.json 불필요)
python ../src/case_study.py          # 성공·실패 사례 (v4.1)
python ../src/case_userday.py        # 실패 사례 사용자 하루(그림 12, v4.7)
python ../src/export_web_model.py ../../apps/api/model_web.json && python ../src/build_web_model_js.py   # v4 가중치·선정 정책 → 웹
python ../src/ops_metrics.py         # 실험 F: 운영 지표 (웹 모델 기준)
python ../src/insights.py            # v4.3·v4.4 사후 분석(재학습 없음, 클러스터 부트스트랩·신규 정답 적중률 포함)
python ../src/lab_extra.py           # 실험실·재현 자료(재학습 없음, User-CF 포함)
python ../src/usercf_zero.py         # User-CF 순수 협업 점수 0 비율(재학습 없음)
python ../src/update_manifest.py     # 원본·결과 해시, 환경 기록 (build_final_results가 이 파일의 데이터 규모를 읽으므로 먼저)
python ../src/build_final_results.py # 공통 결과 관리 → results.js · RESULTS.md
echo "완료: ml/results/ 확인. 이어서 python tests/make_cases.py && node tests/parity.test.mjs && pytest -q tests/"
