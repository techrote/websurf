import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const tests = readdirSync('.').filter(name => name.endsWith('.test.mjs') && !/(?:browser|firefox|performance)\.test\.mjs$/.test(name)).sort();
// Geometry and frozen-replay suites each retain substantial isolated state.
// Keep the gate bounded on shared cloud hosts as the suite grows.
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=2', ...tests], { stdio: 'inherit' });
process.exit(result.status ?? 1);
