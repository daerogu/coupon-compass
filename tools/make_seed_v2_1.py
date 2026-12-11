"""supabase/seed_v2_1.sql 생성: model_versions 1행 + catalog_items 225행.
모델 파일(apps/api/model_web.json)에서 읽기만 한다. 실행: python tools/make_seed_v2_1.py"""
import json, hashlib, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'apps', 'api', 'model_web.json')
raw = open(P, 'rb').read(); M = json.loads(raw)
w_sha = hashlib.sha256(raw).hexdigest()
cat = json.dumps(M['catalog'], ensure_ascii=False, sort_keys=True).encode()
c_sha = hashlib.sha256(cat).hexdigest()
pol = M['policy']['mode1']
T = pol.get('T', 0.1); lam_e = pol.get('lam', 0.0)
MV = 'v4.1-web'
def q(x): return 'null' if x is None else "'" + str(x).replace("'", "''") + "'"
out = ['-- 자동 생성: tools/make_seed_v2_1.py (schema_v2_1.sql 실행 후 1회)',
       'insert into public.model_versions (model_version,snapshot_at,policy,temperature,lambda_d,lambda_e,profile_alpha,weights_sha256,catalog_sha256,persona_rule_version,notes) values',
       f"  ({q(MV)},'2012-06-18 12:00+09','W4',{T},{M['diversity_lambda']},{lam_e},{M['profile_alpha']},{q(w_sha)},{q(c_sha)},'persona-v4.2.4',{q('model_web.json version '+M['version'])})",
       'on conflict (model_version) do nothing;', '',
       'insert into public.catalog_items (model_version,coupon_id,genre,price,disc_price,rate,region_kr,disp_from,disp_end,pop) values']
rows = []
for c in M['catalog']:
    rows.append(f"  ({q(MV)},{q(c['id'])},{q(c['genre'])},{int(c['price'])},{int(c['disc'])},{int(c['rate'])},{q(c.get('region_kr'))},"
                f"{q(c['dispFrom']+'+09')},{q(c['dispEnd']+'+09')},{int(c.get('pop') or 0)})")
out.append(',\n'.join(rows) + '\non conflict (model_version, coupon_id) do nothing;')
open(os.path.join(ROOT, 'supabase', 'seed_v2_1.sql'), 'w').write('\n'.join(out) + '\n')
print('seed ok', len(rows), w_sha[:12], 'T', T, 'lam_e', lam_e)
