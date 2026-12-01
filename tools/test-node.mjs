import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const tests = readdirSync('.').filter(name => name.endsWith('.test.mjs') && !/(?:browser|firefox|performance)\.test\.mjs$/.test(name)).sort();
const result = spawnSync(process.execPath, ['--test', ...tests], { stdio: 'inherit' });
process.exit(result.status ?? 1);
