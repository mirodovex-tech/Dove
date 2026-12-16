import type pg from 'pg';
import type { AppDatabase } from './client.js';
import {
  createPrivateDatabase,
  privatePoolOptions,
  verifyPrivateRuntime,
} from './private-runtime.js';
export { SUPABASE_CA_FINGERPRINT } from './private-runtime.js';

export const STAGING_PROJECT = 'yyueancjykiyorfmwuch';
export const STAGING_LOGIN = 'dove_staging_app';
export type StagingConnection = {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ca: string;
};

function pinned(input: StagingConnection) {
  if (
    input.host !== 'aws-1-eu-west-1.pooler.supabase.com' ||
    input.port !== 5432 ||
    input.database !== 'postgres' ||
    input.user !== `${STAGING_LOGIN}.${STAGING_PROJECT}`
  )
    throw new Error('Refusing connection outside the named staging project/restricted login.');
  return { ...input, projectRef: STAGING_PROJECT, role: STAGING_LOGIN, poolMax: 3 };
}
export const stagingPoolOptions = (input: StagingConnection): pg.PoolConfig =>
  privatePoolOptions(pinned(input));
export const createStagingDatabase = (input: StagingConnection): AppDatabase =>
  createPrivateDatabase(pinned(input));
export const verifyStagingRuntime = (db: AppDatabase) => verifyPrivateRuntime(db, STAGING_LOGIN);
