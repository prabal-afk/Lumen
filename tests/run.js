// Runs the tests with Node's built-in test runner (no dependencies to install).
//   npm test      runs everything in tests/unit
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const suites = wanted.length ? wanted : ['unit'];
const files = suites.flatMap((s) =>
  readdirSync(join(here, s))
    .filter((f) => f.endsWith('.test.js'))
    .sort()
    .map((f) => join(here, s, f))
);
if (!files.length) {
  console.error('No test files found.');
  process.exit(1);
}
const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(r.status ?? 1);
