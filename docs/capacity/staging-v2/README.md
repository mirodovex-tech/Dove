# Current-release staging alignment — deployment handoff

## Status
- Owner explicitly approved aligning the existing isolated staging setup, including its missing additive database migration.
- **Production untouched. Paid AI/provider spend: US$0. No new cloud resources or plan changes.**
- Existing named Supabase staging project: `yyueancjykiyorfmwuch`; existing staging website: `https://dove-supabase-staging-29x6y.sevalla.app`.
- Hosted staging DB aligned and verified using the actual restricted login with strict TLS: **12 exact application migration hashes, 28 private RLS tables**. New tables are empty. Browser roles retain no private-schema usage; runtime cannot create schemas/tables, write the journal, manage roles or bypass RLS. Runtime pool remains three connections.
- Code is based on application release `9816f7a`; it adds a separately selected staging entrypoint and existing private-runtime guard, not a production entrypoint change. `Dockerfile.staging` runs `dist/staging.js`.
- Hosted staging APP deployment is **PENDING**. The old app must not be restarted as a purported current-release candidate: its older startup verifier will reject the newly aligned history. Deploy the new staging branch instead.
- The 15-minute hosted ramp/soak is **NOT RUN**. `test-plan.json` is the bounded proposed execution plan, not an executable driver or a result. It caps the first pass at10HTTP/s,8inflight,5000requests total including setup/probes,20minutes total wall time. No writes in the measured workload. Fixtures will be run-scoped synthetic accounts only.

## Sevalla handoff — STAGING ONLY
1. Open **Dove Supabase Staging**, not the production Dove app.
2. Keep the existing app, H1 size, replica count, domain and all current isolated staging environment values. Confirm the current resource settings; saved deployment metadata is not an up-to-date billing guarantee.
3. Select Git branch **`staging-capacity-v2`** once it has been pushed. Keep auto-deploy OFF.
4. Build with **`Dockerfile.staging`**, context `.`. Do **not** use the ordinary `Dockerfile` or `dist/index.js` startup.
5. Deploy that branch. Do not copy production credentials or enable any live integrations. No new environment variables or keys are needed.
6. Tell the assistant when staging has deployed. Verify the gated `/__staging/build` marker (`capacity-v2`, applicationBase `9816f7a2709ce74bf8d752d43ad79f38f6b43228`) and db readiness before any synthetic fixture creation or load.

Deployment must remain separate from production. The production `main` branch is unchanged by this handoff. Sevalla API credentials were previously rejected/revoked and were NOT retried; dashboard deployment remains with the owner.

## Verified before handoff
- Full backend suite: **774 tests,60files PASS**.
- Added alignment rehearsal verifies old11hashes unchanged, private-only two-table creation, RLS/browser separation, restricted-role table read/no-DDL and fail-closed replay.
- Staging startup and boundary local HTTP smoke using the real hosted restricted staging DB:12/12checks PASS. New signout contract present; separate gate login/build metadata/logout/replay revocation, readiness and WhatsApp/connectors/storage/AWS blocking pass. No authenticated customer account reads or data fixtures were used.
- Frontend82/82unit tests and frontend typecheck/production build PASS (existing large-chunk warning). Backend typecheck/build verified; final receipts in this folder. Local validation server stopped after checks.
- Both backend/src/index.ts and the normal production Dockerfile remain unchanged. Imported Swishy scene/player code untouched.

## Schema change and transparency
`align-private-staging.sql` runs in one transaction with a cooperating advisory lock, exact old-history fingerprint,26-table precondition,5slock/30sstatement timeout, private search path, original migration0011body, browser-role revocation, restricted-runtime grant and exact original Drizzle hash/timestamp. Postconditions enforce28private RLS tables and12migrations. No existing account/provider rows were read or updated.

The first hosted submission had a duplicated column introduced while transcribing the otherwise-rehearsed SQL into the connector call. PostgreSQL rejected it; a subsequent independent query confirmed full rollback (26tables,11migrations,both new tables absent). Corrected only that typo, reran successfully, and verified the exact complete history and runtime privileges over strict TLS. The saved SQL/rehearsal reflects the successful canonical version. Do not describe the rejected attempt as a successful migration.

Imported older staging tests initially expected11migrations/26tables and a generic-migrator guard not present in this release. Updated the inventory assertions and tested the actual staging read-only history verifier instead; no normal production migrator was modified. A local smoke found the new build metadata route being swallowed by SPA fallback; excluded that gated route from static fallback and reran12/12PASS. Initial tests are retained in local logs, not reported as clean passes. The owner-only credential check also correctly rejected snapshot-restored permissive local file modes; tightened directory/file permissions without changing any key values.

## Rollback and cleanup
- Prefer forward repair; do not rerun the empty initializer or generic migrator against this private schema.
- The additive tables were not seeded and need no customer-data cleanup. Keep them private with RLS. Do not drop them merely to roll back code.
- An older staging binary requires a deliberately reviewed compatibility change or targeted empty-table schema rollback; blindly redeploying the former11-migration binary will fail its exact-history check. Any schema removal needs separate approval and an emptiness/dependency check. Production rollback is unaffected.
- No cloud resource was created, resized, reset, paused or deleted. Local credential permission tightening is intentional; do not loosen permissions to roll back.
- New code is confined to the staging branch. Use a targeted revert/fix there, never force-push or merge staging entrypoint/config into production by accident.

## Remaining gates
Dockerfile.staging uses the same Node22 base/build stages as the production Dockerfile, with only isolated flags/entrypoint changed. Docker is unavailable in this sandbox; an image build/hosted boot is still a deployment gate, not claimed tested.
Current live hosted resource/replica limits need confirmation. Initial existing metadata identified H1 in London, a three-connection app pool and a separate Supabase session pooler in eu-west-1; these are not automatically production-equivalent. Fresh hosted deployment, independent bounded generator, run-scoped fixture setup/cleanup, longer timing/resource telemetry and actual provider/voice capacity remain pending. No production-scale user-count claim is supported.
