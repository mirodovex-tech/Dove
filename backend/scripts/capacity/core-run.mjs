#!/usr/bin/env node
// No application/config imports here. The child receives an allowlisted environment,
// not the operator's database URLs, provider keys, cloud credentials or .env file.
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const args = process.argv.slice(2);
if (args.length) {
  console.error(
    'Usage: node scripts/capacity/core-run.mjs. No arguments or external targets accepted.',
  );
  process.exit(2);
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const temporary = await mkdtemp(join(tmpdir(), 'dove-capacity-'));
const empty = join(temporary, 'empty.env');
await writeFile(empty, '');
const env = {};
for (const key of [
  'PATH',
  'HOME',
  'USERPROFILE',
  'SystemRoot',
  'SYSTEMROOT',
  'WINDIR',
  'COMSPEC',
  'PATHEXT',
  'TEMP',
  'TMP',
  'TMPDIR',
  'LOCALAPPDATA',
  'APPDATA',
])
  if (process.env[key]) env[key] = process.env[key];
Object.assign(env, {
  NODE_ENV: 'test',
  DOTENV_CONFIG_PATH: empty,
  JWT_SECRET: 'synthetic-capacity-only-not-for-production-'.repeat(2),
  DATABASE_PATH: ':memory:',
  AI_ENABLE_FREE_FLEET: 'false',
  TTS_PROVIDER: 'browser',
  CAPACITY_HARNESS_CHILD: 'isolated-v1',
});
let timedOut = false;
try {
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', join(root, 'scripts/capacity/core-runner.mts'), ...args],
    { cwd: root, env, stdio: 'inherit' },
  );
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGTERM');
  }, 180000);
  const code = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
  clearTimeout(timer);
  process.exitCode = timedOut ? 1 : code;
  if (timedOut)
    console.error(
      'Harness exceeded its 180-second limit; stopped. No external target was permitted.',
    );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
