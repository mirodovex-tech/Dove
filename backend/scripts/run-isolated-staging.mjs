import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
const { values } = parseArgs({
  options: {
    credentials: { type: 'string' },
    port: { type: 'string', default: '5174' },
    'public-url': { type: 'string' },
  },
});
if (!values.credentials || (await stat(values.credentials)).mode & 0o077)
  throw new Error('Supply an owner-only staging runtime credential file.');
const c = JSON.parse(await readFile(values.credentials, 'utf8'));
if (c.name !== 'dove-isolated-staging' || c.projectRef !== 'yyueancjykiyorfmwuch')
  throw new Error('Unexpected runtime configuration.');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Construct a clean environment. Never inherit production integration credentials.
const env = {
  PATH: process.env.PATH,
  DOTENV_CONFIG_PATH: '/dev/null',
  NODE_ENV: 'production',
  DOVE_ISOLATED_STAGING: 'true',
  HOST: '0.0.0.0',
  PORT: values.port,
  STATIC_DIR: resolve(root, '../frontend/dist'),
  JWT_SECRET: c.jwtSecret,
  DATA_ENCRYPTION_KEY: c.dataEncryptionKey,
  STAGING_GATE_SECRET: c.gateSecret,
  STAGING_DB_HOST: c.connection.host,
  STAGING_DB_PORT: String(c.connection.port),
  STAGING_DB_USER: c.connection.user,
  STAGING_DB_PASSWORD: c.connection.password,
  STAGING_DB_CA_PEM: c.connection.ca,
  TTS_PROVIDER: 'browser',
  AI_ENABLE_FREE_FLEET: 'false',
  ENFORCE_HTTPS: 'false',
  CORS_ORIGINS: values['public-url'] ?? 'https://staging.invalid',
  ...(values['public-url'] ? { APP_PUBLIC_URL: values['public-url'] } : {}),
};
const child = spawn(process.execPath, ['dist/staging.js'], { cwd: root, env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 1));
