// 웹과 똑같은 추천·리포트 엔진을 Node에서 실행한다.
// apps/web의 data/model.js · engine.js · recommender.js · persona.js · report.js를 그대로 vm 안에 올린다(코드 복사 없음).
// 난수(Math.random)와 시계(Date.now)는 시뮬레이터가 정한 값으로 바꿔 재현 가능하게 한다.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'apps', 'web');
const FILES = ['data/model.js', 'assets/js/engine.js', 'assets/js/recommender.js', 'assets/js/persona.js', 'assets/js/report.js'];

export function loadHost({ rand, now }) {
  const ctx = { console };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  ctx.__rand = rand; ctx.__now = now;
  vm.runInContext('Math.random = function(){ return __rand(); }; Date.now = function(){ return __now(); };', ctx);
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  return {
    CATALOG: ctx.CATALOG, MODEL: ctx.CC_MODEL, RECO: ctx.CC_RECO, PERSONA: ctx.CC_PERSONA,
    recommend: (req) => ctx.getRecommendations(req),
    report: (state) => ctx.buildReport(state),
  };
}

export function webVersion() {
  const m = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8').match(/##\s*v?([0-9.]+)/);
  return m ? 'web-v' + m[1] : 'web';
}
