"""카테고리 대표 일러스트(SVG) 생성.
원본 Ponpare 데이터에는 쿠폰 이미지가 없으므로, 실제 상품 사진처럼 보이게 만들지 않고
'카테고리 대표 이미지'임을 화면에 명시한다. 실행: python apps/web/tools/make_genre_art.py
"""
import os

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "img", "genre")
os.makedirs(OUT, exist_ok=True)


def svg(bg1, bg2, body, defs=""):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{bg1}"/><stop offset="1" stop-color="{bg2}"/></linearGradient>
<radialGradient id="glow" cx=".3" cy=".25" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<filter id="sh" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="9" flood-color="#1b2433" flood-opacity=".22"/></filter>{defs}</defs>
<rect width="400" height="300" fill="url(#bg)"/><rect width="400" height="300" fill="url(#glow)"/>
{body}</svg>'''


ART = {
    # 음식: 나무 테이블 위 스테이크 플레이트 + 와인잔
    "food": svg("#F4D9B5", "#C98A55", '''
<rect y="205" width="400" height="95" fill="#8A5530"/><rect y="205" width="400" height="6" fill="#6E4024"/>
<path d="M0 230h400M0 262h400" stroke="#7A4826" stroke-width="2" opacity=".5"/>
<g filter="url(#sh)"><ellipse cx="185" cy="205" rx="128" ry="44" fill="#FBFAF7"/><ellipse cx="185" cy="200" rx="98" ry="31" fill="#F1EEE8"/></g>
<path d="M120 196c8-22 54-34 92-24 30 8 40 22 30 32-14 13-74 16-104 10-18-4-22-10-18-18z" fill="#7B3B22"/>
<path d="M132 194c10-14 50-22 80-15" stroke="#A9573A" stroke-width="5" fill="none" stroke-linecap="round"/>
<g fill="#4E8A3A"><ellipse cx="236" cy="190" rx="16" ry="6" transform="rotate(-20 236 190)"/><ellipse cx="250" cy="196" rx="14" ry="5" transform="rotate(15 250 196)"/><ellipse cx="226" cy="198" rx="12" ry="5"/></g>
<circle cx="160" cy="184" r="6" fill="#E9B44C"/><circle cx="174" cy="180" r="4" fill="#E9B44C"/>
<g filter="url(#sh)"><path d="M318 90h44c0 34-8 52-22 56-14-4-22-22-22-56z" fill="#fff" opacity=".55"/><path d="M321 112h38c-2 18-8 30-19 33-11-3-17-15-19-33z" fill="#8E1D2C"/>
<rect x="338" y="146" width="4" height="50" fill="#fff" opacity=".7"/><ellipse cx="340" cy="198" rx="20" ry="5" fill="#fff" opacity=".7"/></g>
<rect x="40" y="150" width="6" height="60" rx="3" fill="#D9D4CC"/><rect x="54" y="150" width="6" height="60" rx="3" fill="#D9D4CC"/>'''),
    # 호텔·료칸: 창밖 바다가 보이는 객실
    "hotel": svg("#E8EEF3", "#C9D6E2", '''
<rect x="170" y="30" width="200" height="150" rx="6" fill="#9FD3F0"/><rect x="170" y="120" width="200" height="60" fill="#3E8FC6"/>
<rect x="170" y="112" width="200" height="10" fill="#7FBFE5"/><circle cx="320" cy="70" r="18" fill="#FFF3C4"/>
<path d="M170 30h200v150H170z" fill="none" stroke="#FFFFFF" stroke-width="8"/><path d="M270 30v150" stroke="#fff" stroke-width="6"/>
<rect x="140" y="20" width="34" height="175" fill="#D8C3A0"/><rect x="366" y="20" width="34" height="175" fill="#D8C3A0"/>
<rect y="195" width="400" height="105" fill="#B79B78"/>
<g filter="url(#sh)"><rect x="20" y="150" width="250" height="90" rx="10" fill="#FFFFFF"/><rect x="20" y="186" width="250" height="54" rx="8" fill="#F2F2F0"/>
<rect x="34" y="160" width="70" height="32" rx="12" fill="#F7F7F5"/><rect x="112" y="160" width="70" height="32" rx="12" fill="#F7F7F5"/>
<rect x="20" y="205" width="250" height="22" fill="#2F5D8A"/></g>
<rect x="10" y="120" width="12" height="125" rx="4" fill="#8A6A47"/>
<g filter="url(#sh)"><ellipse cx="330" cy="250" rx="46" ry="12" fill="#2F5D8A" opacity=".85"/></g>
<path d="M300 150c10-30 50-30 60 0" fill="#E4C08A"/><rect x="326" y="150" width="8" height="40" fill="#8A6A47"/>'''),
    # 택배·배송: 리본 선물 상자 + 상자
    "delivery": svg("#FCE7D9", "#F2B99A", '''
<rect y="220" width="400" height="80" fill="#E6A37F"/>
<g filter="url(#sh)"><rect x="70" y="120" width="140" height="110" rx="6" fill="#C8955F"/><rect x="70" y="120" width="140" height="22" fill="#B38150"/>
<rect x="128" y="120" width="24" height="110" fill="#E7C796" opacity=".8"/><rect x="88" y="168" width="44" height="26" rx="3" fill="#fff" opacity=".85"/>
<path d="M94 176h30M94 184h20" stroke="#B38150" stroke-width="3"/></g>
<g filter="url(#sh)"><rect x="220" y="110" width="120" height="120" rx="8" fill="#D6354A"/><rect x="212" y="96" width="136" height="30" rx="6" fill="#E9475B"/>
<rect x="272" y="96" width="16" height="134" fill="#F6C945"/><rect x="212" y="104" width="136" height="12" fill="#F6C945" opacity=".0"/>
<path d="M280 96c-30-34-58-10-36 0zM280 96c30-34 58-10 36 0z" fill="#F6C945"/></g>
<circle cx="60" cy="60" r="6" fill="#fff" opacity=".7"/><circle cx="360" cy="50" r="4" fill="#fff" opacity=".7"/><circle cx="330" cy="70" r="3" fill="#fff" opacity=".7"/>'''),
    # 헤어 살롱: 거울과 가위, 빗
    "hair": svg("#EDE3F1", "#C7B2D6", '''
<g filter="url(#sh)"><ellipse cx="200" cy="120" rx="92" ry="102" fill="#E7D3B5"/><ellipse cx="200" cy="120" rx="78" ry="88" fill="#DDEAF2"/></g>
<path d="M160 70c20-20 60-20 80 10" stroke="#fff" stroke-width="10" fill="none" opacity=".7" stroke-linecap="round"/>
<rect y="225" width="400" height="75" fill="#A98FBF"/>
<g filter="url(#sh)" transform="translate(70 200) rotate(-25)"><rect x="0" y="0" width="120" height="16" rx="5" fill="#2E2A38"/>
<path d="M8 16v16M20 16v16M32 16v16M44 16v16M56 16v16M68 16v16M80 16v16M92 16v16M104 16v16" stroke="#2E2A38" stroke-width="5"/></g>
<g filter="url(#sh)" transform="translate(290 190) rotate(30)"><circle cx="-18" cy="40" r="15" fill="none" stroke="#C9A227" stroke-width="7"/><circle cx="18" cy="40" r="15" fill="none" stroke="#C9A227" stroke-width="7"/>
<path d="M-10 28L12 -50M10 28L-12 -50" stroke="#D3D8DE" stroke-width="9" stroke-linecap="round"/><circle cx="0" cy="12" r="4" fill="#6B6B6B"/></g>'''),
    # 릴랙세이션: 스파 돌, 수건, 캔들, 잎
    "relax": svg("#E3F0EA", "#A9CDBF", '''
<rect y="210" width="400" height="90" fill="#8FB8A7"/>
<g filter="url(#sh)"><rect x="40" y="170" width="150" height="50" rx="14" fill="#F7F3EC"/><path d="M40 190h150" stroke="#E6DED0" stroke-width="5"/>
<rect x="56" y="140" width="120" height="36" rx="14" fill="#FBF8F2"/></g>
<g filter="url(#sh)"><ellipse cx="270" cy="208" rx="62" ry="18" fill="#3D4547"/><ellipse cx="270" cy="182" rx="48" ry="15" fill="#555E61"/><ellipse cx="270" cy="160" rx="36" ry="12" fill="#6D777A"/></g>
<g filter="url(#sh)"><rect x="330" y="150" width="40" height="56" rx="6" fill="#F1E6D2"/><rect x="348" y="136" width="4" height="14" fill="#333"/>
<path d="M350 112c10 12 8 22 0 24-8-2-10-12 0-24z" fill="#F7B733"/></g>
<g fill="#4F8A6B"><path d="M60 60c40-10 70 20 70 50-40 0-70-20-70-50z"/><path d="M110 40c30 0 50 30 40 60-30-10-46-34-40-60z" opacity=".8"/></g>'''),
    # 네일·아이: 매니큐어 병들
    "nail": svg("#FBE3EA", "#EDA9BE", '''
<rect y="220" width="400" height="80" fill="#E595AE"/>
<g filter="url(#sh)"><rect x="80" y="140" width="70" height="90" rx="16" fill="#D7264F"/><rect x="98" y="88" width="34" height="56" rx="6" fill="#2B2B2B"/><rect x="88" y="150" width="14" height="60" rx="7" fill="#fff" opacity=".35"/></g>
<g filter="url(#sh)"><rect x="175" y="120" width="76" height="110" rx="18" fill="#F3A6BE"/><rect x="194" y="62" width="38" height="62" rx="6" fill="#C9A227"/><rect x="185" y="132" width="14" height="76" rx="7" fill="#fff" opacity=".4"/></g>
<g filter="url(#sh)"><rect x="276" y="150" width="62" height="80" rx="14" fill="#7A3FA0"/><rect x="292" y="104" width="30" height="50" rx="6" fill="#2B2B2B"/><rect x="284" y="160" width="12" height="54" rx="6" fill="#fff" opacity=".35"/></g>
<circle cx="60" cy="70" r="5" fill="#fff" opacity=".8"/><circle cx="345" cy="60" r="7" fill="#fff" opacity=".6"/>'''),
    # 에스테: 크림 병, 잎사귀, 마스크
    "esthe": svg("#F6EEE4", "#DCC6AA", '''
<rect y="215" width="400" height="85" fill="#CDB291"/>
<g filter="url(#sh)"><rect x="90" y="150" width="110" height="72" rx="14" fill="#FFFFFF"/><rect x="84" y="128" width="122" height="30" rx="10" fill="#C9A227"/><rect x="104" y="172" width="80" height="26" rx="6" fill="#F3EDE3"/></g>
<g filter="url(#sh)"><rect x="232" y="100" width="56" height="122" rx="14" fill="#F2D8C2"/><rect x="246" y="70" width="28" height="34" rx="6" fill="#FFFFFF"/><rect x="240" y="140" width="40" height="40" rx="6" fill="#fff" opacity=".6"/></g>
<g fill="#7FA36B"><path d="M300 200c20-50 70-60 80-40-10 30-40 46-80 40z"/><path d="M40 210c-6-50 30-80 50-70 0 30-20 60-50 70z" opacity=".85"/></g>
<circle cx="330" cy="70" r="26" fill="#fff" opacity=".35"/>'''),
    # 레슨: 이젤·팔레트·책
    "lesson": svg("#E6ECF7", "#AFC0E0", '''
<rect y="225" width="400" height="75" fill="#8EA2C9"/>
<g filter="url(#sh)"><path d="M120 240l40-190M240 240l-40-190M200 60h-40" stroke="#8A6A47" stroke-width="8" stroke-linecap="round"/>
<rect x="128" y="70" width="104" height="120" rx="4" fill="#FFFFFF"/><path d="M140 160c20-40 40-10 60-50 10-10 20 0 22 10" stroke="#3E8FC6" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="208" cy="96" r="12" fill="#F6C945"/></g>
<g filter="url(#sh)"><path d="M262 200c0-30 40-50 80-40 30 8 30 30 10 34-14 3-14 14-4 20 12 8-6 22-36 22-30 0-50-14-50-36z" fill="#F2D7A8"/>
<circle cx="292" cy="190" r="8" fill="#D6354A"/><circle cx="316" cy="176" r="8" fill="#3E8FC6"/><circle cx="340" cy="178" r="7" fill="#4F8A6B"/><circle cx="300" cy="214" r="7" fill="#F6C945"/></g>
<g filter="url(#sh)"><rect x="30" y="200" width="80" height="18" rx="3" fill="#D6354A"/><rect x="36" y="184" width="70" height="16" rx="3" fill="#2F5D8A"/></g>'''),
    # 레저: 산과 호수, 카약
    "leisure": svg("#CFE9F7", "#8CC6E6", '''
<path d="M0 170L80 70l60 70 70-100 90 120 100-60v170H0z" fill="#5E8C6A"/><path d="M210 40l30 40-14-6-16 14-12-12-18 10z" fill="#F4F7F9"/>
<path d="M0 190L60 140l70 50 80-40 90 50 100-30v130H0z" fill="#3F6E52"/>
<rect y="200" width="400" height="100" fill="#3C9AC7"/><path d="M0 220h400M30 245h120M220 260h150" stroke="#9AD4EF" stroke-width="3" opacity=".7"/>
<g filter="url(#sh)"><path d="M120 236c40 10 140 10 180 0-10 14-160 14-180 0z" fill="#F6C945"/><circle cx="210" cy="216" r="10" fill="#D6354A"/><rect x="204" y="224" width="12" height="12" rx="3" fill="#D6354A"/>
<path d="M160 200l110 40" stroke="#2B2B2B" stroke-width="4" stroke-linecap="round"/><ellipse cx="160" cy="200" rx="10" ry="5" fill="#D6354A" transform="rotate(20 160 200)"/><ellipse cx="270" cy="240" rx="10" ry="5" fill="#D6354A" transform="rotate(20 270 240)"/></g>
<circle cx="330" cy="50" r="20" fill="#FFF3C4"/>'''),
    # 건강·의료: 하트 + 맥박선, 청진 느낌
    "health": svg("#E4F3F1", "#A7D8D2", '''
<rect y="225" width="400" height="75" fill="#86C3BB"/>
<g filter="url(#sh)"><path d="M200 230c-80-50-110-90-90-130 16-30 60-30 90 4 30-34 74-34 90-4 20 40-10 80-90 130z" fill="#E9475B"/></g>
<path d="M60 150h70l16-30 20 60 18-50 14 20h142" stroke="#FFFFFF" stroke-width="7" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
<g filter="url(#sh)"><rect x="300" y="50" width="56" height="56" rx="10" fill="#fff"/><path d="M328 62v32M312 78h32" stroke="#12756B" stroke-width="9" stroke-linecap="round"/></g>'''),
    # 기타: 티켓/쿠폰
    "etc": svg("#F7EFD9", "#E5C77E", '''
<rect y="225" width="400" height="75" fill="#D2AE5E"/>
<g filter="url(#sh)" transform="rotate(-8 200 150)"><path d="M70 90h260v40a20 20 0 0 0 0 40v40H70v-40a20 20 0 0 0 0-40z" fill="#13223B"/>
<path d="M250 96v108" stroke="#E8A317" stroke-width="3" stroke-dasharray="8 8"/><text x="105" y="160" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="44" fill="#E8A317">%OFF</text>
<circle cx="290" cy="150" r="16" fill="none" stroke="#E8A317" stroke-width="4"/></g>
<circle cx="60" cy="60" r="6" fill="#fff" opacity=".8"/><circle cx="350" cy="250" r="5" fill="#fff" opacity=".7"/>'''),
}

ART["food2"]=svg("#FBE6C8", "#E0A15E", '''
<rect y="210" width="400" height="90" fill="#3B2A22"/>
<g filter="url(#sh)"><path d="M90 150h220c0 60-50 92-110 92S90 210 90 150z" fill="#1F1F1F"/><ellipse cx="200" cy="150" rx="110" ry="24" fill="#E9B44C"/></g>
<ellipse cx="200" cy="150" rx="96" ry="18" fill="#D98E2B"/>
<path d="M130 148c20-10 40 6 60-4s40 6 60-4 30 4 40 2" stroke="#F7E3A6" stroke-width="5" fill="none"/>
<circle cx="170" cy="144" r="14" fill="#fff"/><circle cx="170" cy="144" r="7" fill="#F2B233"/><ellipse cx="232" cy="146" rx="20" ry="8" fill="#A0522D"/>
<path d="M246 140l16-6" stroke="#3E8A3A" stroke-width="6" stroke-linecap="round"/>
<path d="M270 40l-50 100M290 46l-58 96" stroke="#C49A6C" stroke-width="6" stroke-linecap="round"/>
<path d="M150 110c-6-14 6-22 0-36M200 104c-6-14 6-22 0-36" stroke="#fff" stroke-width="4" fill="none" opacity=".6" stroke-linecap="round"/>''')
ART["food3"]=svg("#FDF1E4", "#EFC7A3", '''
<rect y="215" width="400" height="85" fill="#E2B48D"/>
<g filter="url(#sh)"><ellipse cx="150" cy="218" rx="90" ry="20" fill="#fff"/><path d="M90 140l120-20v80l-120 10z" fill="#FFF6EA"/>
<path d="M90 140l120-20v20l-120 14z" fill="#F7D9E3"/><path d="M90 170l120-16v12l-120 14z" fill="#E84D6E" opacity=".8"/>
<circle cx="150" cy="118" r="14" fill="#D7264F"/><path d="M150 104l6-10" stroke="#3E8A3A" stroke-width="4"/></g>
<g filter="url(#sh)"><ellipse cx="300" cy="220" rx="56" ry="14" fill="#fff"/><path d="M262 150h76l-8 66h-60z" fill="#C8955F"/><path d="M338 166c24 0 24 30 0 30" stroke="#C8955F" stroke-width="8" fill="none"/><ellipse cx="300" cy="150" rx="38" ry="8" fill="#5A3622"/></g>
<path d="M290 130c-6-12 6-18 0-30M310 130c-6-12 6-18 0-30" stroke="#fff" stroke-width="4" fill="none" opacity=".7" stroke-linecap="round"/>''')
ART["hotel2"]=svg("#EFE6D2", "#CDBB92", '''
<rect x="40" y="30" width="320" height="150" fill="#F7F1E1"/><path d="M40 30h320v150H40zM120 30v150M200 30v150M280 30v150M40 105h320" stroke="#8A6A47" stroke-width="5" fill="none"/>
<rect x="200" y="30" width="80" height="150" fill="#9CC48E"/><path d="M200 105h80M240 30v150" stroke="#8A6A47" stroke-width="5"/>
<rect y="180" width="400" height="120" fill="#C9B77E"/><path d="M0 220h400M0 260h400M130 180v120M270 180v120" stroke="#A8955E" stroke-width="3"/>
<g filter="url(#sh)"><rect x="140" y="200" width="120" height="40" rx="6" fill="#5C3B24"/><circle cx="175" cy="214" r="8" fill="#fff"/><circle cx="205" cy="214" r="8" fill="#fff"/><rect x="226" y="206" width="16" height="14" rx="3" fill="#7A9A5B"/></g>
<g filter="url(#sh)"><rect x="40" y="230" width="70" height="20" rx="8" fill="#B03A3A"/><rect x="290" y="230" width="70" height="20" rx="8" fill="#B03A3A"/></g>''')
ART["delivery2"]=svg("#E3EEF8", "#A9C3E0", '''
<rect y="220" width="400" height="80" fill="#8EAACC"/>
<g filter="url(#sh)"><path d="M90 110h120l14 120H76z" fill="#E8A317"/><path d="M120 110c0-40 60-40 60 0" stroke="#13223B" stroke-width="8" fill="none"/></g>
<g filter="url(#sh)"><path d="M200 130h110l12 100H188z" fill="#13223B"/><path d="M226 130c0-34 58-34 58 0" stroke="#E8A317" stroke-width="7" fill="none"/><text x="226" y="196" font-family="Arial" font-weight="700" font-size="30" fill="#E8A317">SALE</text></g>
<circle cx="340" cy="70" r="6" fill="#fff" opacity=".7"/><circle cx="60" cy="80" r="5" fill="#fff" opacity=".7"/>''')

# v4.5.1: 같은 카테고리라도 카드가 단조롭지 않게 변형 추가(사진처럼 보이게 하지 않고 대표 일러스트임을 유지)
ART["food4"]=svg("#FBE9D0", "#E7B27C", """
<rect y="210" width="400" height="90" fill="#5B3A29"/>
<g filter="url(#sh)"><ellipse cx="200" cy="200" rx="120" ry="30" fill="#2E2A2A"/><path d="M80 170h240c-6 46-56 70-120 70S86 216 80 170z" fill="#C0392B"/><ellipse cx="200" cy="170" rx="120" ry="26" fill="#E8C38E"/></g>
<path d="M120 168c20-10 40 6 60-4s40 6 60-4 30 6 40 0" stroke="#F7E2B0" stroke-width="5" fill="none"/>
<circle cx="160" cy="166" r="16" fill="#FFF6E5"/><circle cx="160" cy="166" r="7" fill="#F2B530"/>
<path d="M210 160l40-8 8 14-40 8z" fill="#B5643C"/><g fill="#4E8A3A"><circle cx="270" cy="168" r="5"/><circle cx="282" cy="164" r="4"/><circle cx="276" cy="174" r="4"/></g>
<path d="M300 60l-50 120M318 64l-46 118" stroke="#C99A5B" stroke-width="7" stroke-linecap="round"/>
<path d="M170 120c-8-14 8-20 0-36M200 116c-8-14 8-20 0-36M230 120c-8-14 8-20 0-36" stroke="#fff" stroke-width="4" fill="none" opacity=".7" stroke-linecap="round"/>""")
ART["food5"]=svg("#E9F1EC", "#A9C8B6", """
<rect y="200" width="400" height="100" fill="#C7A374"/>
<g filter="url(#sh)"><rect x="60" y="150" width="280" height="70" rx="10" fill="#2F2F2F"/><rect x="60" y="210" width="280" height="12" fill="#1E1E1E"/></g>
<g filter="url(#sh)">
<rect x="80" y="160" width="48" height="26" rx="12" fill="#fff"/><rect x="80" y="150" width="48" height="16" rx="8" fill="#F26B4F"/>
<rect x="138" y="160" width="48" height="26" rx="12" fill="#fff"/><rect x="138" y="150" width="48" height="16" rx="8" fill="#F5A06A"/>
<rect x="196" y="160" width="48" height="26" rx="12" fill="#fff"/><rect x="196" y="150" width="48" height="16" rx="8" fill="#D33C4A"/>
<rect x="254" y="156" width="60" height="32" rx="14" fill="#1F3A2B"/><circle cx="268" cy="168" r="7" fill="#F2A33A"/><circle cx="286" cy="168" r="7" fill="#F2A33A"/><circle cx="302" cy="168" r="6" fill="#F2A33A"/></g>
<ellipse cx="330" cy="120" rx="26" ry="10" fill="#fff" opacity=".6"/><path d="M60 110h70" stroke="#5B3A29" stroke-width="6" stroke-linecap="round"/><path d="M64 98h70" stroke="#5B3A29" stroke-width="6" stroke-linecap="round"/>""")
ART["food6"]=svg("#2C3550", "#141A2B", """
<g opacity=".9"><circle cx="70" cy="60" r="22" fill="#E84D3D"/><rect x="64" y="82" width="12" height="10" fill="#E84D3D"/><circle cx="330" cy="50" r="20" fill="#F2B530"/><rect x="324" y="70" width="12" height="10" fill="#F2B530"/></g>
<rect y="200" width="400" height="100" fill="#6B4228"/><rect y="200" width="400" height="8" fill="#4E2F1C"/>
<g filter="url(#sh)"><path d="M90 100h70v110H90z" fill="#F3C24A"/><rect x="90" y="96" width="70" height="20" rx="6" fill="#FFF8E6"/><path d="M160 130c26 0 26 50 0 50" stroke="#DCE3EA" stroke-width="8" fill="none"/></g>
<g filter="url(#sh)"><rect x="200" y="180" width="160" height="16" rx="8" fill="#F6F1E7"/>
<path d="M210 176h140" stroke="#A87A4C" stroke-width="4"/><g fill="#9A4A2C"><circle cx="230" cy="168" r="10"/><circle cx="254" cy="168" r="10"/><circle cx="278" cy="168" r="10"/></g><g fill="#5F8F3E"><circle cx="304" cy="168" r="9"/><circle cx="326" cy="168" r="9"/></g></g>""")
ART["delivery3"]=svg("#F6F2DE", "#D8C98C", """
<rect y="215" width="400" height="85" fill="#B9A66A"/>
<g filter="url(#sh)"><path d="M80 130h240l-14 100H94z" fill="#C9935A"/><path d="M80 130h240v16H80z" fill="#A9743F"/></g>
<g filter="url(#sh)"><circle cx="130" cy="122" r="26" fill="#E2453C"/><circle cx="180" cy="116" r="28" fill="#F29C2B"/><circle cx="232" cy="120" r="26" fill="#E2453C"/><circle cx="280" cy="124" r="24" fill="#F2C14E"/></g>
<g fill="#4E8A3A"><path d="M130 96c4-10 14-10 16-4z"/><path d="M182 88c4-10 14-10 16-4z"/><path d="M232 94c4-10 14-10 16-4z"/></g>
<rect x="160" y="170" width="80" height="26" rx="4" fill="#FFF8E6"/><path d="M172 183h56" stroke="#A9743F" stroke-width="4"/>""")
ART["delivery4"]=svg("#DDEFF6", "#8FC3DA", """
<rect y="210" width="400" height="90" fill="#6E9FB8"/>
<g filter="url(#sh)"><rect x="70" y="150" width="260" height="70" rx="8" fill="#F4F7F9"/><rect x="70" y="150" width="260" height="14" fill="#2E6F95"/></g>
<g filter="url(#sh)"><ellipse cx="200" cy="146" rx="70" ry="34" fill="#E0532F"/><ellipse cx="200" cy="140" rx="54" ry="22" fill="#F07A4F"/>
<path d="M140 140c-30-10-44-30-36-44M260 140c30-10 44-30 36-44" stroke="#E0532F" stroke-width="10" fill="none" stroke-linecap="round"/>
<path d="M150 170l-26 24M170 176l-16 26M230 176l16 26M250 170l26 24" stroke="#E0532F" stroke-width="7" stroke-linecap="round"/>
<circle cx="186" cy="124" r="5" fill="#222"/><circle cx="214" cy="124" r="5" fill="#222"/></g>
<g fill="#fff" opacity=".8"><circle cx="90" cy="196" r="6"/><circle cx="110" cy="204" r="5"/><circle cx="300" cy="198" r="6"/><circle cx="318" cy="206" r="5"/></g>""")
ART["delivery5"]=svg("#FBE8EE", "#E7AFC0", """
<rect y="215" width="400" height="85" fill="#D892A8"/>
<g filter="url(#sh)"><rect x="110" y="110" width="180" height="110" rx="6" fill="#FFF6F8"/><rect x="190" y="110" width="20" height="110" fill="#C2185B"/><rect x="110" y="152" width="180" height="20" fill="#C2185B"/></g>
<path d="M200 110c-30-40-70-10-40 0M200 110c30-40 70-10 40 0" stroke="#C2185B" stroke-width="10" fill="none" stroke-linecap="round"/>
<g filter="url(#sh)"><rect x="300" y="170" width="70" height="46" rx="6" fill="#8D5A3B"/><circle cx="318" cy="186" r="7" fill="#F2D7A0"/><circle cx="340" cy="186" r="7" fill="#F2D7A0"/><circle cx="318" cy="204" r="7" fill="#F2D7A0"/><circle cx="340" cy="204" r="7" fill="#F2D7A0"/></g>
<g filter="url(#sh)"><rect x="40" y="176" width="56" height="40" rx="6" fill="#FFFFFF"/><circle cx="68" cy="190" r="9" fill="#E84D6E"/></g>""")
ART["hotel3"]=svg("#1E2A4A", "#0E1426", """
<g fill="#F7E7A8"><circle cx="330" cy="60" r="20"/></g><g fill="#fff" opacity=".7"><circle cx="60" cy="40" r="2"/><circle cx="120" cy="70" r="2"/><circle cx="250" cy="30" r="2"/></g>
<rect x="40" y="90" width="60" height="140" fill="#2F3D63"/><rect x="110" y="60" width="70" height="170" fill="#36487A"/><rect x="190" y="100" width="50" height="130" fill="#2A3759"/><rect x="250" y="80" width="80" height="150" fill="#33446F"/>
<g fill="#F2C14E" opacity=".9"><rect x="52" y="104" width="10" height="10"/><rect x="76" y="124" width="10" height="10"/><rect x="122" y="76" width="10" height="10"/><rect x="152" y="96" width="10" height="10"/><rect x="122" y="136" width="10" height="10"/><rect x="200" y="116" width="10" height="10"/><rect x="264" y="96" width="10" height="10"/><rect x="300" y="126" width="10" height="10"/><rect x="264" y="156" width="10" height="10"/></g>
<rect y="230" width="400" height="70" fill="#121A30"/><g filter="url(#sh)"><rect x="140" y="236" width="120" height="30" rx="8" fill="#EDEFF5"/><rect x="140" y="230" width="120" height="12" rx="6" fill="#C8CEDD"/></g>""")
ART["hotel4"]=svg("#E7EEF2", "#B8CBD6", """
<path d="M0 120c60-40 120-40 180-10s140 30 220-10v180H0z" fill="#7FA88B"/><path d="M0 150c80-30 160-10 240 10s120 0 160-10v150H0z" fill="#5E8A6C"/>
<g filter="url(#sh)"><ellipse cx="200" cy="230" rx="150" ry="40" fill="#8FC9E0"/><ellipse cx="200" cy="226" rx="130" ry="30" fill="#B7E0EE"/></g>
<g fill="#9AA3A8"><ellipse cx="70" cy="236" rx="30" ry="14"/><ellipse cx="330" cy="236" rx="30" ry="14"/><ellipse cx="110" cy="252" rx="22" ry="10"/></g>
<path d="M170 200c-8-14 8-20 0-36M200 196c-8-14 8-20 0-36M230 200c-8-14 8-20 0-36" stroke="#fff" stroke-width="4" fill="none" opacity=".8" stroke-linecap="round"/>
<path d="M300 60l40 30h-80z" fill="#7A4E2D"/><rect x="270" y="90" width="60" height="40" fill="#C99A6B"/>""")
ART["hair2"]=svg("#E3F0F6", "#A7C9DA", """
<rect y="220" width="400" height="80" fill="#7DA2B8"/>
<g filter="url(#sh)"><rect x="230" y="40" width="130" height="170" rx="65" fill="#F4F8FA"/><rect x="242" y="52" width="106" height="146" rx="53" fill="#CFE3EC"/></g>
<g filter="url(#sh)"><path d="M70 110c0-50 90-50 90 0v60H70z" fill="#3B2A22"/><circle cx="115" cy="120" r="34" fill="#F1C6A4"/><path d="M80 110c10-30 60-36 74-6-20-6-50-6-74 6z" fill="#3B2A22"/></g>
<path d="M190 150l20-50 8 3-18 50z" fill="#9AA6AD"/><path d="M186 160l28-6" stroke="#9AA6AD" stroke-width="6"/><circle cx="214" cy="96" r="6" fill="#E8A317"/>""")
ART["relax2"]=svg("#F1EDE4", "#D6C8AE", """
<rect y="210" width="400" height="90" fill="#B59F7C"/>
<g filter="url(#sh)"><ellipse cx="160" cy="200" rx="60" ry="16" fill="#5E5A55"/><ellipse cx="160" cy="180" rx="46" ry="14" fill="#6E6A64"/><ellipse cx="160" cy="162" rx="34" ry="11" fill="#7E7A73"/></g>
<g filter="url(#sh)"><rect x="250" y="120" width="70" height="90" rx="8" fill="#FFFFFF"/><rect x="262" y="132" width="46" height="66" rx="4" fill="#EAF3EF"/></g>
<path d="M285 120c-8-20 10-30 0-50" stroke="#7FB08F" stroke-width="5" fill="none"/><path d="M285 80c12-6 22 0 22 10-12 4-20-2-22-10z" fill="#7FB08F"/>
<circle cx="90" cy="70" r="26" fill="#FFF8E6" opacity=".8"/>""")
ART["nail2"]=svg("#EEE7F8", "#C6B4E6", """
<rect y="220" width="400" height="80" fill="#A991D0"/>
<g filter="url(#sh)"><path d="M80 200c0-40 30-90 60-90s30 50 30 90z" fill="#F4CDB3"/>
<rect x="102" y="120" width="16" height="26" rx="8" fill="#8E44AD"/><rect x="124" y="114" width="16" height="28" rx="8" fill="#8E44AD"/><rect x="146" y="122" width="14" height="24" rx="7" fill="#8E44AD"/></g>
<g filter="url(#sh)"><rect x="240" y="120" width="40" height="80" rx="8" fill="#8E44AD"/><rect x="250" y="96" width="20" height="28" rx="4" fill="#2B2B2B"/>
<rect x="296" y="130" width="40" height="70" rx="8" fill="#F06292"/><rect x="306" y="108" width="20" height="26" rx="4" fill="#2B2B2B"/></g>
<g fill="#fff" opacity=".8"><circle cx="220" cy="80" r="4"/><circle cx="350" cy="70" r="3"/></g>""")

for k, v in ART.items():

    open(os.path.join(OUT, k + ".svg"), "w", encoding="utf-8").write(v)
print("wrote", len(ART), "svgs to", OUT)
