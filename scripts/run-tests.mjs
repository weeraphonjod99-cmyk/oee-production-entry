// Runs every test file in tests/. TypeScript tests run through tsx.
// tests/capacitySource.test.ts needs a downloaded capacity XLSX: set CAPACITY_XLSX=path/to/file.xlsx to include it.
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';

const dir = 'tests';
const files = readdirSync(dir).filter(f => /\.test\.(cjs|mjs|ts)$/.test(f)).sort();
const failed = [];
for (const file of files) {
  const path = join(dir, file);
  const args = [];
  if (file === 'capacitySource.test.ts') {
    if (!process.env.CAPACITY_XLSX) { console.log(`SKIP ${path} (set CAPACITY_XLSX to run)`); continue; }
    args.push(process.env.CAPACITY_XLSX);
  }
  const cmd = file.endsWith('.ts') ? ['node', ['--import', 'tsx', path, ...args]] : ['node', [path, ...args]];
  const result = spawnSync(cmd[0], cmd[1], {stdio: 'pipe', encoding: 'utf8'});
  if (result.status === 0) console.log(`PASS ${path}`);
  else { failed.push(path); console.log(`FAIL ${path}\n${result.stdout}${result.stderr}`); }
}
console.log(`\n${files.length - failed.length} passed or skipped, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
