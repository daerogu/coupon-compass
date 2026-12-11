/* 배포 설정 (v6.1)
   · 추천·리포트는 모두 브라우저 안에서 계산한다(서버가 없어도 체험은 그대로 동작).
   · apiUrl: Render에 올린 API 주소(예: https://coupon-compass-api.onrender.com). 끝에 /를 붙이지 않는다.
   · collectHumanLogs: true면 실사용자 기록을 익명으로 {apiUrl}/human/batch에 보낸다. API에도 HUMAN_LOGS=true가 있어야 저장된다.
     apiUrl이 비어 있으면 아무것도 보내지 않는다. */
window.CC_CONFIG = { apiUrl: 'https://coupon-compass-api.onrender.com', collectHumanLogs: true };
