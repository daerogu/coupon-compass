/* 「세상의 모든 쿠폰(세.모.쿠)」 콘셉트 페이지와 리포트 하단의 실제 혜택 예시 (v6.0)
   · 2026년 12월 공개된 실제 혜택을 소비 성향(8개 유형)에 맞춰 사람이 고른 예시다. 추천 모델의 출력이 아니고, 브랜드와 제휴하지 않았다.
   · 예시 화면이므로 기간·확인일은 보여 주지 않는다. url은 「혜택 보러 가기」가 여는 페이지다.
   · 로고: apps/web/assets/img/brands/<brand>.png(.svg)가 있으면 카드에 로고와 브랜드 색을 쓰고, 없으면 분야 색과 art 일러스트를 쓴다.
   필드: id, brand(로고 파일 키, brands 참조), name(화면 표기), via(어디서 받나), cat(분야), art(로고 없을 때 일러스트), head(카드 큰 글씨),
         title(혜택 한 줄), cond(조건), types(어울리는 성향, 앞일수록 강함), url */
window.CC_BENEFITS = {
  cats: { cafe: '카페·베이커리', food: '외식·배달', store: '편의점·장보기', travel: '여행·레저', culture: '전시·공연', sub: '구독·멤버십' },
  /* 브랜드 키 → 표기 이름과 대표 색(c1 진한 색, c2 포인트 색, ink 글자색). 로고 파일이 있을 때만 이 색을 쓴다 */
  brands: {
    twosome: { name: '투썸플레이스', c1: '#1F1F1F', c2: '#C8102E', ink: '#fff' },
    starbucks: { name: '스타벅스', c1: '#00704A', c2: '#1E3932', ink: '#fff' },
    parisbaguette: { name: '파리바게뜨', c1: '#1B365D', c2: '#3D6DB5', ink: '#fff' },
    touslesjours: { name: '뚜레쥬르', c1: '#0E4B32', c2: '#2F7D4F', ink: '#fff' },
    dominos: { name: '도미노피자', c1: '#006491', c2: '#E31837', ink: '#fff' },
    pizzahut: { name: '피자헛', c1: '#C8102E', c2: '#2B2B2B', ink: '#fff' },
    burgerking: { name: '버거킹', c1: '#D62300', c2: '#FF8732', ink: '#fff' },
    outback: { name: '아웃백 스테이크하우스', c1: '#9E2A2B', c2: '#5E1718', ink: '#fff' },
    baemin: { name: '배달의민족', c1: '#1FB5B0', c2: '#0E8C88', ink: '#fff' },
    nobrandburger: { name: '노브랜드버거', c1: '#FFD200', c2: '#F2B705', ink: '#1A1A1A' },
    cu: { name: 'CU', c1: '#652D90', c2: '#9ACA3C', ink: '#fff' },
    gs25: { name: 'GS25', c1: '#0A8FD0', c2: '#2DC3E8', ink: '#fff' },
    '7eleven': { name: '세븐일레븐', c1: '#008061', c2: '#F47920', ink: '#fff' },
    emart24: { name: '이마트24', c1: '#FFB81C', c2: '#F29F05', ink: '#1A1A1A' },
    lottemart: { name: '롯데마트 제타', c1: '#E60012', c2: '#9E0010', ink: '#fff' },
    kurly: { name: '컬리', c1: '#5F0080', c2: '#9B3FC0', ink: '#fff' },
    lotteworld: { name: '롯데월드 어드벤처', c1: '#1B3A8C', c2: '#E4007F', ink: '#fff' },
    paradise: { name: '파라다이스 스파 도고', c1: '#1F8A96', c2: '#0B4F5A', ink: '#fff' },
    vivaldipark: { name: '비발디파크', c1: '#1E2A3A', c2: '#4E8F6A', ink: '#fff' },
    splashresom: { name: '스플라스 리솜', c1: '#3B2F2A', c2: '#8C7462', ink: '#fff' },
    seoulland: { name: '서울랜드', c1: '#14928F', c2: '#0B5E5C', ink: '#fff' },
    tripcom: { name: '트립닷컴', c1: '#2E5BFF', c2: '#0F294D', ink: '#fff' },
    tuniverse: { name: 'T 우주패스', c1: '#3B1BD6', c2: '#7B61FF', ink: '#fff' },
    coupang: { name: '쿠팡 와우', c1: '#E52528', c2: '#F7A21B', ink: '#fff' },
    naver: { name: '네이버 멤버십', c1: '#03C75A', c2: '#00A64F', ink: '#fff' }
  },
  items: [
    { id: 'rb01', brand: 'lotteworld', name: '롯데월드 어드벤처', via: 'SKT T멤버십', cat: 'travel', art: 'park', head: '최대 55%', title: '종합이용권 할인', cond: 'T멤버십 고객 · 서울·부산 파크', types: ['premium', 'discover'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb02', brand: 'paradise', name: '파라다이스 스파 도고', via: 'SKT T멤버십', cat: 'travel', art: 'spa', head: '50%', title: '스파 입장권 할인', cond: 'T멤버십 고객 · 평일·주말', types: ['premium'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb03', brand: 'vivaldipark', name: '비발디파크', via: 'SKT T멤버십', cat: 'travel', art: 'ski', head: '최대 40%', title: '리프트·스노위랜드 할인', cond: 'T멤버십 고객', types: ['premium', 'hunter'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb31', brand: 'splashresom', name: '스플라스 리솜', via: 'SKT T멤버십', cat: 'travel', art: 'spa', head: '40%', title: '스파·워터파크 종일권 할인', cond: 'T멤버십 고객 · 성인', types: ['premium', 'discover'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb04', brand: 'seoulland', name: '서울랜드', via: 'SKT T멤버십', cat: 'travel', art: 'park', head: '50%', title: '파크이용권 할인', cond: 'T멤버십 고객 · 동반 2인은 40%', types: ['discover', 'hunter'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb29', brand: 'lotteworld', name: '롯데월드 어드벤처', via: '롯데월드 온라인 예매', cat: 'travel', art: 'park', head: '46,900원', title: '성인 종일권 특가', cond: '정상가 67,000원 · 당일 온라인·모바일 예매', types: ['careful', 'premium'], url: 'https://www.insight.co.kr/news/581993' },
    { id: 'rb30', brand: 'tripcom', name: '트립닷컴', via: '트립닷컴', cat: 'travel', art: 'hotel', head: '최대 10%', title: '호텔 첫 예약 할인', cond: '트립닷컴 신규 고객', types: ['careful', 'premium'], url: 'https://kr.trip.com/hot/Trip.com+할인/' },
    { id: 'rb05', brand: null, name: '로트렉 × 발라동 전', via: 'SKT T멤버십', cat: 'culture', art: 'exhibit', head: '40%', title: '성인 입장권 할인', cond: '세종문화회관 · 동반 1인 25%', types: ['discover', 'premium'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb06', brand: null, name: '봉주르, 장자크 상페', via: 'SKT T멤버십 · NOL', cat: 'culture', art: 'exhibit', head: '50%', title: '전시 입장권 할인', cond: 'T멤버십 고객 · NOL에서 예매', types: ['discover'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb07', brand: null, name: '뮤지컬 「스위니 토드」', via: 'SKT T멤버십 · NOL', cat: 'culture', art: 'musical', head: '20%', title: '공연 티켓 할인', cond: 'T멤버십 고객 · NOL에서 예매', types: ['discover', 'premium'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb28', brand: 'kurly', name: '컬리푸드페스타', via: '컬리', cat: 'culture', art: 'festa', head: '50%', title: '멤버스 전용 입장권', cond: '컬리멤버스 · 코엑스 마곡', types: ['discover', 'focus'], url: 'https://www.kurly.com/goods/1002714318' },
    { id: 'rb08', brand: 'twosome', name: '투썸플레이스', via: 'SKT T멤버십 해피아워', cat: 'cafe', art: 'cafe', head: '40%', title: '인기 음료·조각케이크 할인', cond: 'T멤버십 VIP · 오전 9~11시', types: ['focus', 'planner'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb22', brand: 'starbucks', name: '스타벅스', via: '스타벅스 앱', cat: 'cafe', art: 'cafe', head: '17잔', title: '겨울 e-프리퀀시 증정품', cond: '미션 음료 3잔 포함 제조 음료 17잔', types: ['focus', 'planner'], url: 'https://news.bizwatch.co.kr/article/consumer/2026/10/15/0004' },
    { id: 'rb13', brand: 'parisbaguette', brand2: 'touslesjours', name: '파리바게뜨 · 뚜레쥬르', via: 'KT 멤버십 달.달.혜택', cat: 'cafe', art: 'bakery', head: '4,000원', title: '1만원 이상 구매 시 할인', cond: 'KT 멤버십 고객 · 브랜드 택1', types: ['balanced', 'planner'], url: 'https://www.inews24.com/view/2031677' },
    { id: 'rb14', brand: 'dominos', name: '도미노피자', via: 'KT 멤버십 달.달.혜택', cat: 'food', art: 'pizza', head: '50%', title: '피자 할인', cond: 'KT 멤버십 고객', types: ['hunter', 'smart'], url: 'https://www.inews24.com/view/2031677' },
    { id: 'rb09', brand: 'pizzahut', name: '피자헛', via: 'SKT T멤버십', cat: 'food', art: 'pizza', head: '50%', title: '포장 주문 할인', cond: '만 13~34세 T멤버십 고객', types: ['hunter', 'smart'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb11', brand: 'burgerking', name: '버거킹', via: 'SKT T멤버십 T day', cat: 'food', art: 'burger', head: '40%', title: '와퍼 단품 할인', cond: 'T멤버십 고객', types: ['smart', 'hunter'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb12', brand: 'outback', name: '아웃백 스테이크하우스', via: 'SKT T멤버십 T day', cat: 'food', art: 'dining', head: '25%', title: '매장 식사 할인', cond: 'T멤버십 고객', types: ['premium', 'balanced'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb16', brand: 'baemin', name: '배달의민족 배짱할인', via: '배달의민족', cat: 'food', art: 'delivery', head: '반값', title: '치킨·피자·버거 반값 딜', cond: '선착순 · 브랜드는 주차별로 달라요', types: ['hunter', 'smart'], url: 'https://sateconomy.co.kr/news/view/1065573356934649' },
    { id: 'rb17', brand: 'nobrandburger', name: '노브랜드버거', via: '배달의민족', cat: 'food', art: 'burger', head: '2,026원', title: '불고기 버거 세트 특가', cond: '선착순 · 배민 주문', types: ['smart', 'planner'], url: 'https://www.newstopkorea.com/ko-kr/articles/49385' },
    { id: 'rb10', brand: 'cu', name: 'CU', via: 'SKT T멤버십', cat: 'store', art: 'store', head: '50%', title: '삼각김밥 할인', cond: '만 13~34세 T멤버십 고객', types: ['smart'], url: 'https://news.sktelecom.com/233398' },
    { id: 'rb25', brand: 'emart24', name: '이마트24', via: '이마트24', cat: 'store', art: 'store', head: '1+1', title: '로열밀크티 350ml', cond: '이달의 행사 상품 · 개당 800원꼴', types: ['hunter', 'careful'], url: 'https://pyony.com/brands/emart24/products/60959/' },
    { id: 'rb26', brand: '7eleven', name: '세븐일레븐', via: '세븐일레븐', cat: 'store', art: 'store', head: '2+1', title: '송송야채호빵', cond: '이달의 행사 상품 · 개당 1,267원꼴', types: ['smart'], url: 'https://pyony.com/brands/seven/products/61134/' },
    { id: 'rb24', brand: 'emart24', name: '이마트24', via: '이마트24', cat: 'store', art: 'store', head: '2+1', title: '저당 과일푸딩 망고', cond: '이달의 행사 상품 · 개당 2,200원꼴', types: ['careful', 'hunter'], url: 'https://pyony.com/brands/emart24/products/61076/' },
    { id: 'rb23', brand: 'gs25', name: 'GS25', via: '우리동네GS 앱', cat: 'store', art: 'cake', head: '18,800원', title: '홀케이크 사전예약', cond: '앱 예약 · 지정 매장 수령', types: ['planner', 'smart'], url: 'https://www.newstopkorea.com/ko-kr/articles/49517' },
    { id: 'rb15', brand: 'lottemart', name: '롯데마트 제타', via: 'U+멤버십', cat: 'store', art: 'store', head: '7,000원', title: '7만원 이상 구매 시 할인', cond: 'U+멤버십 전 등급 · 월 1회', types: ['planner', 'balanced'], url: 'https://www.lguplus.com/support/service/notice/membership/2544' },
    { id: 'rb27', brand: 'kurly', name: '컬리 홀리데이마켓', via: '컬리', cat: 'store', art: 'gift', head: '최대 74%', title: '연말 기획전', cond: '2,500여 개 상품', types: ['hunter', 'careful'], url: 'https://www.segye.com/newsView/20261205502348' },
    { id: 'rb21', brand: 'tuniverse', name: 'T 우주패스', via: 'T 우주', cat: 'sub', art: 'sub', head: '월 9,900원', title: '올리브영·스타벅스·이마트24', cond: '세 브랜드 할인 최대 6만원', types: ['focus', 'balanced'], url: 'https://news.sktelecom.com/215826' },
    { id: 'rb18', brand: 'baemin', name: '배민클럽', via: '배달의민족', cat: 'sub', art: 'sub', head: '월 3,990원', title: '무료배달 + 최대 5% 적립', cond: '월 적립 한도 3,000원', types: ['focus', 'balanced'], url: 'https://biz.sbs.co.kr/amp/article/20000337807' },
    { id: 'rb19', brand: 'coupang', name: '쿠팡 와우', via: '쿠팡', cat: 'sub', art: 'sub', head: '월 7,890원', title: '무료배송 · 쿠팡이츠 무료배달', cond: '쿠팡플레이 포함', types: ['balanced', 'focus'], url: 'https://www.insight.co.kr/news/583551' },
    { id: 'rb20', brand: 'naver', name: '네이버 멤버십', via: '네이버', cat: 'sub', art: 'sub', head: '월 4,900원', title: '쇼핑 적립 + 콘텐츠 1종', cond: '2003~2007년생은 1년 무료', types: ['careful', 'balanced'], url: 'https://byline.network/2026/12/01_2918273-5/' }
  ],
  /* 성향별 대표 혜택 순서(리포트 하단은 이 중 2개, 세.모.쿠는 이 순서 먼저) */
  picks: {
    focus: ['rb21', 'rb22', 'rb18', 'rb08', 'rb28', 'rb19'],
    discover: ['rb05', 'rb28', 'rb06', 'rb04', 'rb07', 'rb31', 'rb01'],
    hunter: ['rb16', 'rb25', 'rb27', 'rb14', 'rb09', 'rb03', 'rb24', 'rb11', 'rb04'],
    premium: ['rb01', 'rb02', 'rb31', 'rb12', 'rb03', 'rb05', 'rb07', 'rb29', 'rb30'],
    smart: ['rb11', 'rb10', 'rb26', 'rb17', 'rb23', 'rb14', 'rb09', 'rb16'],
    careful: ['rb29', 'rb20', 'rb24', 'rb30', 'rb27', 'rb25'],
    planner: ['rb23', 'rb13', 'rb15', 'rb17', 'rb22', 'rb08'],
    balanced: ['rb13', 'rb19', 'rb15', 'rb12', 'rb20', 'rb21', 'rb18']
  },
  /* 왜 이 성향에 맞는지(유형 단위 설명) */
  why: {
    focus: '좋아하는 분야를 자주 쓴다면, 한 번 가입해 계속 받는 구독형 혜택이 잘 맞아요.',
    discover: '안 해 본 분야도 골라 보는 편이라, 전시·공연·체험처럼 처음 해 볼 만한 혜택을 모았어요.',
    hunter: '할인 폭이 큰 혜택을 여러 분야에서 고르는 편이라, 반값·1+1·대폭 할인을 모았어요.',
    premium: '가격대가 있어도 경험형 혜택을 고르는 편이라, 여행·레저·외식 할인을 모았어요.',
    smart: '낮은 가격대로 예산을 남기는 편이라, 부담 없는 금액의 생활 혜택을 모았어요.',
    careful: '충분히 비교하고 고르는 편이라, 가격을 견줘 보기 좋은 혜택을 모았어요.',
    planner: '찜해 두고 예산에 맞춰 사는 편이라, 미리 예약하거나 챙겨 두면 좋은 혜택을 모았어요.',
    balanced: '한쪽으로 치우치지 않고 고르는 편이라, 생활 전반에 두루 쓰는 혜택을 모았어요.'
  },
  /* 설문 분야(Ponpare 장르) → 실제 혜택 분야. 리포트 하단에서 같은 유형 안의 순서를 정할 때 쓴다 */
  genreCats: { '음식': ['food', 'cafe'], '택배·배송': ['store', 'sub'], '호텔·료칸': ['travel'], '레저': ['travel', 'culture'], '레슨': ['culture'],
    '에스테': ['travel', 'culture'], '릴랙세이션': ['travel'], '헤어 살롱': ['culture', 'cafe'], '네일·아이': ['culture', 'cafe'], '건강·의료': ['sub'], '기타': ['store'] },
  /* 더 많은 혜택을 찾아볼 수 있는 곳(제휴 아님). kind: card 카드 혜택 · coupon 쿠폰·선물 · telco 통신·구독 */
  kinds: { card: '카드', coupon: '쿠폰·선물', telco: '통신·구독' },
  sites: [
    { id: 'site-cardgorilla', kind: 'card', name: '카드고릴라', desc: '카드 혜택 비교', url: 'https://www.card-gorilla.com/' },
    { id: 'site-giftishow', kind: 'coupon', name: '기프티쇼', desc: '모바일 쿠폰·기프티콘', url: 'https://www.giftishow.com/' },
    { id: 'site-kakaogift', kind: 'coupon', name: '카카오톡 선물하기', desc: '브랜드 교환권·선물', url: 'https://gift.kakao.com/' },
    { id: 'site-tuniverse', kind: 'telco', name: 'T 우주', desc: 'SKT 구독 상품', url: 'https://sktuniverse.tworld.co.kr/' },
    { id: 'site-tmembership', kind: 'telco', name: 'T 멤버십', desc: '이달의 제휴 할인', url: 'https://sktmembership.tworld.co.kr/' },
    { id: 'site-uplus', kind: 'telco', name: 'U+멤버십 · 유독', desc: 'LG U+ 멤버십·구독', url: 'https://www.lguplus.com/' }
  ]
};
