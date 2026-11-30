// Проверяет архивы для магазинов: собирает их, распаковывает в чистые
// временные папки и гоняет на распакованном тесты в настоящих браузерах.
//
//   node tools/test-package.mjs
//
// Chromium проверяется всегда. Firefox — если заданы FIREFOX_BIN и
// GECKODRIVER (как для tests/firefox/smoke.mjs).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './lib/load-detector.mjs';

execFileSync(process.execPath, [join(ROOT, 'tools', 'make-package.mjs')], { stdio: 'inherit' });
const dist = join(ROOT, 'dist');
const pick = (target) => readdirSync(dist).filter((f) => f.endsWith(`-${target}.zip`)).sort().pop();

const temp = mkdtempSync(join(tmpdir(), 'dvoinik-package-'));
let failed = false;
const run = (title, command, args, env) => {
  console.log(`\n== ${title}`);
  const r = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.status !== 0) failed = true;
};
try {
  const chromiumDir = join(temp, 'chromium');
  execFileSync('unzip', ['-q', join(dist, pick('chromium')), '-d', chromiumDir]);
  run(`Chromium: ${pick('chromium')}`, process.execPath,
    ['--test', '--test-concurrency=1', 'tests/e2e/extension.test.js', 'tests/e2e/update.test.js'],
    { DVOINIK_EXT: chromiumDir });

  if (process.env.FIREFOX_BIN && process.env.GECKODRIVER) {
    const firefoxDir = join(temp, 'firefox');
    execFileSync('unzip', ['-q', join(dist, pick('firefox')), '-d', firefoxDir]);
    run(`Firefox: ${pick('firefox')}`, process.execPath, ['tests/firefox/smoke.mjs'], { DVOINIK_EXT: firefoxDir });
  } else {
    console.log('\n== Firefox пропущен: не заданы FIREFOX_BIN и GECKODRIVER');
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
