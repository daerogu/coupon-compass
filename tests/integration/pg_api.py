"""로컬 통합 테스트용: 실제 API(apps/api/main.py)를 띄우되, Supabase REST 대신 로컬 Postgres에 같은 upsert 규칙으로 쓴다.
   시뮬레이터 → API(검증·인증) → DB 제약까지 한 번에 확인한다.
   실행: PG_DSN=... SIM_API_KEY=test python tests/integration/pg_api.py  (포트 8799)"""
import os, sys, json
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'apps', 'api'))
os.chdir(os.path.join(os.path.dirname(__file__), '..', '..', 'apps', 'api'))
import psycopg
from psycopg.types.json import Jsonb
import main
from fastapi import HTTPException

DSN = os.environ['PG_DSN']
JSONB = {'traits', 'props', 'axes', 'params'}
main.SUPABASE_URL = 'local'; main.SUPABASE_KEY = 'local'; main.SIM_API_KEY = os.environ.get('SIM_API_KEY', 'test')

async def _write(table, rows, on_conflict, merge):
    if not rows: return 0
    cols = list(rows[0].keys())
    upd = ', '.join(f'{c}=excluded.{c}' for c in cols if c != on_conflict)
    sql = (f"insert into public.{table} ({', '.join(cols)}) values ({', '.join(['%s'] * len(cols))}) "
           f"on conflict ({on_conflict}) " + (f"do update set {upd}" if merge and upd else "do nothing"))
    try:
        with psycopg.connect(DSN) as con:
            con.cursor().executemany(sql, [[Jsonb(r[c]) if c in JSONB else r[c] for c in cols] for r in rows])
    except psycopg.Error as e:
        raise HTTPException(422, f'{table}: {e}')
    return len(rows)

async def _patch(table, match, row):
    k, v = match.split('=eq.')
    with psycopg.connect(DSN) as con:
        con.execute(f"update public.{table} set {', '.join(f'{c}=%s' for c in row)} where {k}=%s", [*row.values(), v])
    return 1

main._write = _write; main._patch = _patch
if __name__ == '__main__':
    import uvicorn
    uvicorn.run(main.app, host='127.0.0.1', port=8799, log_level='warning')
