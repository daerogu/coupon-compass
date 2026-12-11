"""결과 CSV → apps/web/index.html (프로젝트 소개·결과 페이지) 생성. 숫자를 손으로 옮기지 않기 위함."""
import pandas as pd, sys, os
R = os.path.join(os.path.dirname(__file__), 'results'); OUT = sys.argv[1]
ci = pd.read_csv(f'{R}/B_final_ci.csv'); dv = pd.read_csv(f'{R}/B_diversity.csv'); ch = pd.read_csv(f'{R}/C_hybrid_mlp.csv')
ct = pd.read_csv(f'{R}/C_test_table.csv'); dt = pd.read_csv(f'{R}/D_test.csv'); dtv = pd.read_csv(f'{R}/D_test_view.csv')
NAME = {'Feature-MLP(메인)': ('Feature-MLP ★메인', '9·10주차', 'main'), 'LightGBM': ('LightGBM (참고·수업 외)', '-', 'ref'),
        'ItemCF(ID)': ('Item-CF (쿠폰 ID)', '5주차', ''), 'Content+지역': ('콘텐츠 기반 + 지역', '4주차', ''), 'Pop(타입)': ('인기 (유형 단위)', '3주차', ''),
        'DAE(타입)': ('Denoising AE (유형)', '11주차', ''), 'Pop구매(ID)': ('인기 (쿠폰 구매수)', '3주차', ''), 'Rule': ('규칙 기반', '3주차', ''),
        'Content': ('콘텐츠 기반', '4주차', ''), 'ItemCF(타입)': ('Item-CF (유형)', '5주차', ''), 'BPR-MF(타입)': ('BPR-MF (유형)', '6주차', ''), 'GMF(유형)': ('GMF (유형)', '10주차', ''), 'NeuMF(유형)': ('NeuMF (유형)', '10주차', ''), 'GRU(유형 시퀀스)': ('GRU 순차 (유형)', '12주차', ''), 'GRU-순서섞음': ('GRU 순서 섞음 (대조)', '12주차', ''),
        'Random': ('무작위 (하한선)', '-', '')}
t = ci[(ci.split == 'test')]
def g(m, metric): r = t[(t.model == m) & (t.metric == metric)].iloc[0]; return r
rows = []; mx = g('Feature-MLP(메인)', '전체').HR5
for m in NAME:
    a, d = g(m, '전체'), g(m, '발견'); v = ci[(ci.split == 'val') & (ci.model == m) & (ci.metric == '전체')].iloc[0]
    nm, wk, cls = NAME[m]
    rows.append(f"<tr{' style=\"background:var(--real-soft)\"' if cls=='main' else ''}><td>{nm}</td><td class='mono'>{wk}</td><td class='mono'>{a.HR5*100:.1f}% <span class='muted'>({a.lo*100:.1f}~{a.hi*100:.1f})</span></td><td class='mono'>{a.NDCG5:.3f}</td>"
                f"<td class='mono'>{a.HR5_new*100:.1f}%</td><td class='mono'>{d.HR5*100:.1f}%</td><td class='mono'>{v.HR5*100:.1f}%</td><td class='mono'>{a.Div5:.2f}</td></tr>")
bars = ''.join(f"<div class='hbar {NAME[m][2]}'><span>{NAME[m][0]}</span><div class='b'><i style='width:{g(m,'전체').HR5/0.5*100:.0f}%'></i></div><span>{g(m,'전체').HR5*100:.1f}%</span></div>"
               for m in ['LightGBM', 'Feature-MLP(메인)', 'ItemCF(ID)', 'Content+지역', 'Pop(타입)', 'DAE(타입)', 'GRU(유형 시퀀스)', 'Rule', 'GMF(유형)', 'NeuMF(유형)', 'BPR-MF(타입)', 'Random'])
cm = ct.groupby(['model', 'k'])[['hit', 'disc_hit']].mean().unstack(); n_k = ct[ct.model == 'Feature-MLP(메인)'].groupby('k').size()
nd_k = ct[ct.model == 'Feature-MLP(메인)'].groupby('k').disc_hit.count()
crow = []
for m, nm in [('Feature-MLP(메인)', 'Feature-MLP ★메인'), ('LightGBM', 'LightGBM (참고)'), ('DAE(타입)', 'Denoising AE (유형)'), ('Pop(타입)', '인기 (유형)'),
              ('Content+지역', '콘텐츠 기반 + 지역'), ('ItemCF(ID)', 'Item-CF (ID)'), ('Rule', '규칙 기반')]:
    crow.append(f"<tr><td>{nm}</td>" + ''.join(f"<td class='mono'>{cm.loc[m,('hit',k)]*100:.0f}%" + (f" <span class='muted'>/ {cm.loc[m,('disc_hit',k)]*100:.0f}%</span>" if k > 0 else '') + "</td>" for k in [0, 1, 3, 5, 10]) + "</tr>")
k0 = ch[ch.k == 0].iloc[0]
lg = dt.set_index('model').HR5; base = lg['LightGBM']
abl = [('지역 feature 제외', lg['LGBM-지역제외']), ('본 쿠폰 feature 제외', lg['LGBM-본쿠폰제외']), ('신선도(신규·경과시간) 제외', lg['LGBM-신선도제외']),
       ('구매 이력 없이 조회만', dtv.set_index('model').HR5['LightGBM(조회만 이력)']), ('유형 feature 제외', lg['LGBM-타입제외'])]
ablr = ''.join(f"<tr><td>{a}</td><td class='mono'>{v*100:.1f}%</td><td class='mono'>{(v-base)*100:+.1f}%p</td></tr>" for a, v in abl)
d0 = dv[(dv.split == 'test') & (dv.metric == '전체') & (dv.lam == 0)].iloc[0]; d2 = dv[(dv.split == 'test') & (dv.metric == '전체') & (dv.lam == 0.02)].iloc[0]
html = open(os.path.join(os.path.dirname(__file__), 'index_template.html'), encoding='utf-8').read()
for k_, v_ in {'{{ROWS}}': ''.join(rows), '{{BARS}}': bars, '{{CROWS}}': ''.join(crow), '{{ABL}}': ablr,
               '{{N0}}': str(n_k[0]), '{{N1}}': str(n_k[1]), '{{N3}}': str(n_k[3]), '{{N5}}': str(n_k[5]), '{{N10}}': str(n_k[10]),
               '{{ND}}': f"{nd_k[1]}~{nd_k[3]}·{nd_k[5]}·{nd_k[10]}",
               '{{MLP_HR}}': f"{mx*100:.1f}%", '{{MLP_DISC}}': f"{g('Feature-MLP(메인)','발견').HR5*100:.1f}%", '{{LGB_HR}}': f"{base*100:.1f}%",
               '{{ICF_HR}}': f"{g('ItemCF(ID)','전체').HR5*100:.1f}%", '{{RND_HR}}': f"{g('Random','전체').HR5*100:.1f}%",
               '{{K0_MLP}}': f"{k0.test_HR_mlp*100:.1f}%", '{{K0_BLEND}}': f"{k0.test_HR_blend*100:.1f}%",
               '{{DIV0}}': f"{d0.Div5:.1f}", '{{DIV2}}': f"{d2.Div5:.1f}", '{{DIVHR}}': f"{(d2.HR5-d0.HR5)*100:+.1f}%p",
               '{{POPID_NEW}}': f"{g('Pop구매(ID)','전체').HR5_new*100:.1f}%", '{{MLP_NEW}}': f"{g('Feature-MLP(메인)','전체').HR5_new*100:.1f}%",
               '{{N_TEST}}': f"{int(g('Random','전체').n):,}", '{{REG_DROP}}': f"{(lg['LGBM-지역제외']-base)*100:+.1f}%p"}.items():
    html = html.replace(k_, v_)
assert '{{' not in html, html[html.find('{{'):html.find('{{') + 40]
open(OUT, 'w', encoding='utf-8').write(html); print('written', OUT, len(html))
