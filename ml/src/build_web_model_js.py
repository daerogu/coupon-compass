"""apps/api/model_web.json → apps/web/data/model.js (브라우저용 래퍼). v3에는 이 생성 단계가 저장소에 없어 웹 폴더에 파일이 빠져 있었다.
사용: python ml/src/build_web_model_js.py"""
import os, json
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
M = json.load(open(os.path.join(ROOT, 'apps', 'api', 'model_web.json'), encoding='utf-8'))
out = os.path.join(ROOT, 'apps', 'web', 'data', 'model.js'); os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, 'w', encoding='utf-8') as f:
    f.write('/* 자동 생성: ml/src/export_web_model.py → apps/api/model_web.json → ml/src/build_web_model_js.py. 직접 수정하지 말 것 */\n')
    f.write('window.CC_MODEL=' + json.dumps(M, ensure_ascii=False, separators=(',', ':')) + ';\n')
    f.write('window.CATALOG={snapshot:window.CC_MODEL.snapshot,items:window.CC_MODEL.catalog};\n')
print('saved', out, os.path.getsize(out) // 1024, 'KB', M['version'], M.get('policy'))
