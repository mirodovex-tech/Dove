# Dove → Supabase: private staging baseline

> **Current hosted-staging status:** after separate user approval, commit `d7fca35` was deployed to the existing isolated H1 staging app, deployment `b6ff0dd4-c00b-4c04-a5b2-77f905b2b1db`. Mobile/desktop browser, session/logout-replay and actual restricted-role checks passed; six synthetic users were removed and all26private tables are empty. Approved pricing is a preview at `/plans`, with checkout closed and the launch not started; explicit memory controls are polished. Backend559tests/45files, frontend44unit tests and builds passed; hosted pricing/memory and existing browser regression checks passed. See `pricing-rollout.md` for release blockers. Production remains `5312040`; no new project or production cutover. Earlier “local only / not deployed / paused” sections below describe the prior handoff, not the current staging deployment. Production-readiness remains **NO-GO**.

## Hosted hardening acceptance follow-up

The shared private/staging runtime and new gate were exercised on the existing hosted staging website. Actual negative probes denied private DDL, journal writes, auth reads and owner-role switching. Signed one-hour lifetime and logout revocation were checked; expiry boundaries retain unit-test evidence, not a new one-hour hosted wait. The ordinary production startup/maintenance/job controls were **not** deployed or validated by this isolated-entrypoint test. No real AI/provider, billing, load/outage or offsite-retrieval acceptance is claimed. Staging stays synthetic-only with integrations disabled and auto-deploy off. New project-memory/background-work architecture and a small paying-user trial remain planned, not implemented or launched. The approved standard/founding monthly and annual catalogue is now a staging preview; no live price/subscription or feature quota changed.


## Current state

Supabase project **dove-staging**, reference `yyueancjykiyorfmwuch`, organization Mirodov, region `eu-west-1`, free plan requested at project creation.

**Completed on the real staging database:**

- Verified TLS/hostname through the supplied session pooler, with the official Supabase Root 2021 CA. Certificate verification was never disabled.
- Installed all **26 Dove tables**, with RLS enabled, in `dove_private`.
- Preserved the **11 original Drizzle migration hashes and timestamps** in the restricted `drizzle` journal.
- Removed schema/table/sequence/function privileges from `PUBLIC`, `anon`, `authenticated`, and `service_role` for these schemas, including grants that followed relocated tables.
- Created a server-only `dove_staging_runtime` **NOLOGIN** role with DML privileges, no schema creation, no superuser/role-management/database-creation privilege, and no RLS bypass. Explicit non-inheriting SET ROLE membership lets the migration owner perform restricted-role tests.
- Exercised Dove's existing registration, login, profile read, habit creation, second-user isolation and encrypted connector-token storage against real Supabase PostgreSQL under that restricted role.
- Rolled back every synthetic test record, then checked that **all 26 application tables are empty**.

**Next phase completed:** a separately credentialed restricted LOGIN (`dove_staging_app`) now connects through the session pooler with strict TLS and a private search path on every pooled connection. A separate `src/staging.ts` entrypoint verifies history without startup DDL, seeding or jobs. Staging has independent JWT/encryption keys, a password gate, no live provider credentials, blocked side-effect routes, an application-level outbound fetch guard and a same-origin browser CSP. Browser tests at390/1280px exercised real HTTP/native login/habit creation/second-user isolation without API mocks; four synthetic users were removed. The existing Swishy motion scene compiler requires `unsafe-eval` for bundled local scenes; the staging CSP permits that but not external scripts/connections/fonts. This is not an OS-level network firewall.

An encrypted source application snapshot and real Supabase rollback-only copy rehearsal passed:347rows,283columns,52portable constraints,198NOT NULL attributes,11historical migration hashes and8authenticated encrypted fields. Regenerable AI/voice cache is deliberately excluded. No source writes/public database access change occurred; no production data was committed on staging. Rollback is not physical erasure from provider WAL. See [cutover and rollback runbook](supabase-cutover-runbook.md) for scope, commands and outstanding gates.

**Still not done:** production database switch, Supabase Auth rewrite, confirmed separate key custody/ongoing backup policy, production-capacity testing, live Google/email acceptance or lossless post-write reverse replication. Production remains on its previous database/configuration/deployment. The user approved separate H1 staging hosting; deployment/HTTPS verification is tracked below.

## Why a private schema?

Dove currently authenticates through its own backend, not Supabase Auth. Existing RLS policies use an application-specific setting and in some cases allow server queries when that setting is absent. They are **not** a browser-facing `auth.uid()` security model. The backend also deliberately needs access to service secrets and account records.

**Never expose `dove_private` or `drizzle` through the Supabase Data API, give browser roles schema access, or put an administrative/service-role/database key in frontend code.** The staging project's REST service was previously inspected as exposing only `public,graphql_public`; the live SQL privilege checks additionally deny the browser roles access. The restricted backend role is still trusted server code, not a per-user database identity; tested user isolation comes from the existing authenticated API's scoped queries as well as its existing RLS behaviour.

## Atomic initializer

`backend/src/db/private-staging.ts` is an explicit, empty-staging-only initializer, not part of production startup. It refuses to proceed if application or Drizzle relations already exist. It serializes cooperating initializers with a transaction advisory lock.

Historical migrations contain explicit `REFERENCES "public"."users"` foreign keys. Merely changing `search_path` before replaying them does not work. Instead the initializer:

1. Replays unchanged historical migrations inside **one transaction** in their original schema.
2. Writes original hashes/timestamps to the standard Drizzle journal.
3. Moves the baseline tables and their dependent indexes/constraints into `dove_private`, preserving PostgreSQL foreign-key object references.
4. Revokes browser-access grants and default privileges; creates/grants the restricted staging role.
5. Commits the private baseline only if all steps succeed.

There is no committed intermediate public application baseline. A failure rolls back the schema/journal/role changes together. The pre-existing empty `dove_private` boundary schema and Supabase's own migration history are not deleted. No DROP/TRUNCATE/data-copy operation is performed by this initializer.

The original schema boundary was created separately through Supabase migration `20261213105015` (`dove_private_staging_boundary`). Application baseline history is tracked in `drizzle.__drizzle_migrations`, not duplicated into `supabase_migrations`.

**The staging project is already initialized. Do not run `--initialize` again.** An initial live run installed the baseline successfully but could not SET ROLE for the smoke test. Inspection showed that Supabase's owner did not automatically have SET membership in the new role. Granted explicit non-inheriting SET membership, incorporated that grant into the initializer, and reran verification/smoke **without reinitializing**. It passed and rolled back fixtures.

## Controlled command

Run from `backend/`, using paths to operator-only local files outside the repository:

```sh
NODE_ENV=test npm run db:staging:supabase -- \
  --credentials /secure/path/supabase-staging.json \
  --ca /secure/path/supabase-prod-ca-2021.crt \
  --project-ref yyueancjykiyorfmwuch \
  --report /secure/path/staging-report.json
```

Only for a separately authorized **empty** target: add `--initialize`. Otherwise the command only verifies and uses a rolled-back synthetic transaction. Its credential checks require the named `dove-staging` target, matching project reference and pooler username, a Supabase pooler hostname, port5432, and an owner-only credential file. A caller deliberately configuring another target is still responsible for verifying the target: the script is not a production approval system.

The script uses individual connection parameters rather than a URI whose `sslmode` could override the TLS options. It requires the known CA fingerprint, a valid CA certificate and `rejectUnauthorized: true` (Node's normal hostname verification remains enabled). It neither reads nor rewrites the production database environment. Credentials are not printed in errors/reports. `NODE_ENV=test` suppresses live transactional email in this command; all fixtures use reserved example addresses, AI is disabled, and there are no Google API calls.

Local credential configuration (not committed) contains `name`, `project_ref`, `db_password` and `pooler` with `host`, `port`, `database`, `user`. The already generated database password must not be pasted into source, reports or chat. No Supabase API/service keys are needed for this server-PostgreSQL stage.

### TLS provenance

The pooler initially rejected system-default trust with `SELF_SIGNED_CERT_IN_CHAIN`. The resolution was adding Supabase's public root, **not** setting `rejectUnauthorized:false`.

- Official dashboard source names the certificate URL template: https://raw.githubusercontent.com/supabase/supabase/master/apps/studio/hooks/custom-content/custom-content.json
- Public production CA: https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt
- SHA-256 certificate fingerprint: `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`.

Review the official source and certificate validity when changing the pinned root. Neither the existing production connection driver's TLS behaviour nor the live database URL was changed by this staging work.

## Validation and evidence

- Backend typecheck (including staging CLI) and build PASS.
- Full **39files/472tests PASS**, including six staging tests for baseline/hash preservation, browser denial, nonempty/repeated-target refusal, transaction rollback, and restricted-role API compatibility.
- Real Supabase session-pooler TLS and SQL/API smoke PASS.
- All26tables empty after rollback; all26RLS-enabled;11source migration hashes/timestamps match; no foreign keys point back to public application tables.
- Existing production is independently health-checked; staging scripts are not called from application startup.

Local reports, without credentials:
- `/home/user/dove-check/supabase-staging-live-report.json`
- `/home/user/dove-check/supabase-staging-empty-and-role-report.json`
- `/home/user/dove-check/supabase-staging-unit-tests.log`
- `/home/user/dove-check/supabase-staging-all-backend.log`

The original baseline smoke used the migration owner with `SET LOCAL ROLE`. The subsequent independent LOGIN and real browser tests are separate evidence, not a claim that the initial smoke used a persistent login. Frontend production source behaviour is unchanged; a new opt-in staging browser test and a fresh frontend build were added. This is not a load test. Full backend suite subsequently passed41files/495tests (including23additional runtime/backup tests).

## Before production cutover

1. Provision a separately credentialed restricted backend role, connection pool limits and a strict-TLS private-schema runtime connection. Separate privileged schema migration from normal application startup; the current NOLOGIN smoke-test role is not a production credential.
2. Audit future Drizzle migrations for explicit public-schema references. The preserved journal prevents replay of historical migrations but does not automatically make future generated DDL schema-aware. Do not change historical migration files/checksums to hide the difference.
3. Deploy an isolated staging backend with test-only credentials and URLs. Disable jobs/webhooks/outbound delivery and never let staging mutate production billing or social/email accounts.
4. Plan an encrypted source backup and controlled copy rehearsal. Preserve stable user IDs, password hashes, identity mappings and encryption key compatibility. Decide what to do with short-lived sessions, OAuth requests and action proposals rather than blindly copying executable/expiring state. Do not move Google/billing tokens until the staging security/access plan is approved.
5. Compare schema/row counts, foreign keys, uniqueness, timestamps and encrypted-field readback without exposing user data in logs. Test account recovery and both sign-in methods against authorized test fixtures.
6. Rehearse cutover and rollback with a write-freeze/downtime or replication plan. Switching back to an old database after new writes can lose data; keeping the old URL is not, by itself, a lossless rollback strategy.
7. Only after explicit production approval: back up, perform the controlled cutover, verify, and retain the old database safely for the agreed rollback/retention window.

Supabase does not replace Google OAuth approval or production transactional-email sender verification. Supabase Auth/Storage/Realtime adoption remains optional future work, not silently enabled by this database baseline.


## Isolated hosted staging rollout

A dedicated `Dockerfile.staging` builds the same frontend/backend but starts only `dist/staging.js`; production `Dockerfile`, `src/index.ts`, database driver/config and historical migrations are untouched. The staging entrypoint fails closed if live integration settings or broad database URLs are present. The local launcher constructs a clean environment and disables dotenv file loading; it never inherits production credentials. Persistent cloud rollout uses runtime-only secret variables, one H1 instance, a separate branch, auto-deploy disabled and no live database connection or billing/social/email provider credentials.

**Deployed and HTTPS-tested:** https://dove-supabase-staging-29x6y.sevalla.app

- Separate Sevalla application `56819b0a-5495-4358-aa21-cae3dd7efaee`, London (`uk-london-1`), one H1 instance. User explicitly approved $5/month before tax plus build/bandwidth. No extra production infrastructure resource was changed.
- Successful deployment `b47f9873-36ba-4e33-a137-473c97af3af4` of commit `02ee4fd6117d605dcaa8162736070e4fda45b93b` from `supabase-staging-foundation`, using `Dockerfile.staging`. Auto-deploy disabled. Only the staged branch is pushed; production main remains unchanged.
-19application environment variables, all runtime-only; database password/JWT/encryption/gate secrets marked write-only secret. No production database URL, source encryption key or live provider credential was installed.
- Real HTTPS Playwright tests at390px/1280px passed outer gate, readiness, native signup/login, habit creation, second-user isolation and integration denial. No API mocks, page exceptions or successful third-party responses. Two existing font-load attempts were rejected by the staging CSP; system fonts remain usable. Four synthetic cloud-test users were deleted afterward.
- Final separate SQL check: all26application tables empty; private/public DDL, migration-journal UPDATE, Supabase Auth read and Storage read denied; no ability to SET ROLE postgres; browser roles remain denied private access.
- Final backend typecheck/build/full41files495tests PASS. Fresh frontend build and44frontend unit tests PASS. No frontend production source behaviour, pricing, original auth or production deployment changed.
- Production health independently returned200 and its previous deployment/commit were verified unchanged after staging deployment. Google/email delivery remain untested, not silently bypassed.

Reports: `/home/user/dove-check/supabase-hosted-staging-audit.json`, `supabase-hosted-staging-browser-report.json`, `supabase-final-runtime-security.json`, `supabase-staging-full-backend.log`. Outer gate password is handed to the user in a separate protected access note, never committed. The temporary duplicate local production DB URL/JWT file used for metadata/key-compatibility checks was removed; source key material needed for backup recovery is inside the sealed backup.

## Subsequent backup and review-only follow-up

The encrypted logical snapshot now has an owner-only offsite copy, with its remote SHA-256 matched to the previously restored local artifact. The recovery key was NOT uploaded alongside it. A separate recovery-key package was presented for storage in the user's password manager; vault custody is still awaiting confirmation. This is not scheduled backup/PITR, and an independent offsite-download recovery drill remains open.

The user selected **review only: create no new production project**. Production runtime/readiness review completed with a no-go for cutover until implementation/acceptance gates are addressed. Detailed unresolved security findings and private offsite links are kept in the protected operator report, not the public repository. No runtime/configuration/schema/role change or production deploy was made in this follow-up.108targeted tests passed; the earlier full-suite result is not claimed as newly rerun.


### Local hardening follow-up (not deployed)

The staging branch has additional strict-TLS/private-runtime startup checks, maintenance controls, encryption compatibility/fail-closed reads and single-instance server-expiring/revocable gate sessions. Backend typecheck/build and553tests/44files passed; frontend44unit tests/build passed. See the cutover runbook for flags, limitations and remaining gates. These results are local synthetic/unit evidence, **not a new hosted browser acceptance run**. Existing hosted staging and live production were not redeployed, no new project was created, and no account/data/key/configuration was changed remotely. Work is paused before any deployment or production decision.
