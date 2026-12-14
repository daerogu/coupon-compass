"""웹 데모용 모델·카탈로그 내보내기
- 카탈로그: 2012-06-18 12:00에 판매 중인 Ponpare 쿠폰 225개 (기존 목업과 같은 시점)
- 메인 모델: Feature-MLP(log 변환, alpha 1e-2, 5시드 앙상블), 이 시점 이전 28일로 학습
- 보조: DAE(타입), 타입 인기 → 행동 0건 결합(실험 C에서 가중치 결정)
출력: model_web.json (apps/api, apps/web 공용)
"""
import sys, json, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tune_mlp import *

T_STAR = pd.Timestamp('2012-06-18 12:00'); TS = np.datetime64(T_STAR)
OUT = sys.argv[1] if len(sys.argv) > 1 else 'model_web.json'

GENRE_LABEL = {'グルメ': '음식', '宅配': '택배·배송', 'ホテル・旅館': '호텔·료칸', 'ヘアサロン': '헤어 살롱', 'リラクゼーション': '릴랙세이션',
               'ネイル・アイ': '네일·아이', 'エステ': '에스테', 'レッスン': '레슨', 'レジャー': '레저', '健康・医療': '건강·의료',
               'その他のクーポン': '기타', 'ギフトカード': '기프트카드', 'ビューティー': '뷰티'}
CAPSULE_KO = {'グルメ': '음식점', '宅配': '택배', 'ホテル': '호텔', 'ヘアサロン': '헤어 살롱', 'リラクゼーション': '릴랙세이션', 'ネイル・アイ': '네일·아이',
              '旅館': '료칸', 'エステ': '에스테', '通学レッスン': '방문 레슨', 'その他': '기타', 'レジャー': '레저', '通信講座': '통신 강좌',
              '健康・医療': '건강·의료', '民宿': '민박', 'ペンション': '펜션'}
# 체험용 권역 매핑: 일본 광역권 → 한국 권역명 (원 데이터 지역을 그대로 쓰되 이름만 대응)
REGIONS = {'수도권': (['関東'], ['東京都']), '부산·울산·경남': (['関西'], ['大阪府']), '대구·경북': (['東海'], ['愛知県']),
           '호남·제주': (['九州・沖縄', '中国', '四国'], ['福岡県', '広島県', '愛媛県']), '충청·강원': (['北信越', '東北', '北海道'], ['長野県', '宮城県', '北海道'])}
LARGE_TO_KR = {la: kr for kr, (las, _) in REGIONS.items() for la in las}

def main():
    R = Regime(T_STAR, type_cfgs=('backoff',), mf=False, dae=True)
    TR = []
    for d in pd.date_range(T_STAR.normalize() - pd.Timedelta(days=28), periods=28):
        ctx, pos = ctx_B(d); X = features(ctx, R, ctx.user_global); TR.append((X.astype(np.float32), pos, ctx.seen() > 0))
    mlps = []
    for s in range(5):
        X, y = sample(TR, 10, seed=s); Xt = tf(X, True); sc = StandardScaler().fit(Xt)
        m = MLPClassifier(hidden_layer_sizes=(64, 32), alpha=1e-2, max_iter=300, early_stopping=True, n_iter_no_change=15, random_state=s).fit(sc.transform(Xt), y)
        r6 = lambda a: np.round(np.asarray(a, float), 6).tolist()  # v4.1: v3 배포본과 같은 6자리 반올림(파일 크기 ~544KB 유지)
        mlps.append({'mean': r6(sc.mean_), 'scale': r6(sc.scale_), 'coefs': [r6(w) for w in m.coefs_], 'intercepts': [r6(b) for b in m.intercepts_]})
    c = R.tcfg['backoff']; tinv, nt = c['tinv'], c['nt']
    cands = np.where((DISPFROM <= TS) & (DISPEND > TS))[0]
    pc, vc = pop_counts(TS, cands); tpr = type_pop_rate(TS, tinv, nt)
    disc = CL.DISCOUNT_PRICE.values[cands]
    srt = np.sort(disc); q = lambda p: srt[int(np.floor((len(srt) - 1) * p))]
    P1, P2 = q(1 / 3), q(2 / 3)
    cat = []; seen_title = {}
    for j, ci in enumerate(cands):
        r = CL.iloc[ci]; kr = LARGE_TO_KR.get(r.large_area_name, '기타')
        g_lab = GENRE_LABEL[r.GENRE_NAME]; cap = CAPSULE_KO.get(r.CAPSULE_TEXT, r.CAPSULE_TEXT)
        region_disp = '전국 배송' if r.GENRE_NAME == '宅配' else kr
        base = f'{region_disp} {cap} 할인 쿠폰'; seen_title[base] = seen_title.get(base, 0) + 1
        cat.append({'id': r.COUPON_ID_hash[:10], 'hash': r.COUPON_ID_hash, 'title': f'{base} #{seen_title[base]:02d}',
                    'genre': g_lab, 'capsule': cap, 'price': int(r.CATALOG_PRICE), 'disc': int(r.DISCOUNT_PRICE), 'rate': int(r.PRICE_RATE),
                    'dispFrom': str(r.DISPFROM)[:16], 'dispEnd': str(r.DISPEND)[:16],
                    'vFrom': None if pd.isna(r.VALIDFROM) else str(r.VALIDFROM)[:10], 'vEnd': None if pd.isna(r.VALIDEND) else str(r.VALIDEND)[:10],
                    'region': region_disp, 'region_kr': kr, 'pop': int(pc[j]), 'views': int(vc[j]),
                    'pband': 1 if r.DISCOUNT_PRICE <= P1 else (2 if r.DISCOUNT_PRICE <= P2 else 3),
                    # --- 모델 입력 ---
                    'f_base': F_BASE[ci].round(6).tolist(), 'g': int(G_IDX[ci]), 'ken': int(KEN_IDX[ci]), 'type': int(tinv[ci]),
                    'area': sorted(AREA_SET[ci]), 'log_pop_p': float(np.log1p(pc[j])), 'log_pop_v': float(np.log1p(vc[j])),
                    'type_pop': float(tpr[tinv[ci]]), 'is_new': float(DISPFROM[ci] == TS),
                    'hrs_since_start': float((TS - DISPFROM[ci]) / np.timedelta64(1, 'h')), 'log_price': float(LOGP[ci]),
                    'dispperiod': float(CL.DISPPERIOD.values[ci])})
    # 표시 장르 → 모델 장르 index
    g2i = {GENRE_LABEL[jp]: GENRES.index(T.GENRE_KO[jp]) for jp in GENRE_LABEL}
    regions = {kr: {'kens': [KENS.index(p) for p in prefs if p in KENS], 'prefs': prefs, 'source_areas': las} for kr, (las, prefs) in REGIONS.items()}
    from web_params import web_params
    WP = web_params(os.getcwd()); k0 = WP['k0_blend']   # v4.5.5: run_web_policy.py와 같은 출처
    pol = {'mode0': {'name': 'W1'}, 'mode1': {'name': 'W1'}}  # v4.1: 웹 점수 기준 검증 결과(E_web_selected.json)를 정책으로 싣는다
    if os.path.exists('E_web_selected.json'):
        sel = json.load(open('E_web_selected.json', encoding='utf-8'))
        for md in ('mode0', 'mode1'):
            txt = sel[md]['선택']
            if txt.startswith('W4 '): pol[md] = {'name': 'W4', **json.loads(txt[3:])}
    M = {'version': '2026-11-29 (v4.1)', 'policy': pol, 'snapshot': str(T_STAR), 'feat_names': FEAT_NAMES, 'log_cols': LOGCOLS,
         'n_genres': len(GENRES), 'n_kens': len(KENS), 'n_types': int(nt), 'genre_label_to_idx': g2i, 'regions': regions,
         'survey_weight': 0.5, 'half_life_days': HALF, 'default_age': 40.0, 'default_female': 0.5,
         'price_cut': {'P1': int(P1), 'P2': int(P2)}, 'k0_blend': k0, 'diversity_lambda': WP['diversity_lambda'], 'profile_alpha': WP['profile_alpha'],
         'mlp': mlps, 'dae': {'coefs': [np.round(w, 6).tolist() for w in c['dae'].coefs_], 'intercepts': [np.round(b, 6).tolist() for b in c['dae'].intercepts_]},
         'catalog': cat}
    # v6.1·v6.2 서비스 규칙: 오프라인 W4 정책 선정과 별개로 웹에서 쓰는 설정(같은 분야 최대 2칸, 설문 관심 분야 응답 시 MLP·DAE만 결합)
    M['web_genre_cap'] = 2
    M['k0_blend_survey'] = {'mlp': 1, 'pop_type': 0, 'dae': 1}
    json.dump(M, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('saved', OUT, os.path.getsize(OUT) // 1024, 'KB', 'k0', k0, 'catalog', len(cat))
    return R

if __name__ == '__main__':
    main()
