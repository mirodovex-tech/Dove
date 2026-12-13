# Dove → Supabase: gated cutover and rollback runbook

## Approval boundary

The user approved staging, a protected source backup/copy rehearsal, and a separate Sevalla H1 staging app ($5/month before tax plus build/bandwidth). **This is not approval to switch production.** No production deployment, database URL change, account relinking, password reset, sender-domain change or encryption-key rotation is part of this work.

## Hosted staging handoff

The separate password-gated website is live at **https://dove-supabase-staging-29x6y.sevalla.app**, one H1 instance in London, auto-deploy disabled. HTTPS browser tests at390/1280px passed against the restricted Supabase LOGIN, without API mocks. Production remains unchanged. Use only synthetic test accounts; email/Google/billing/external AI/jobs remain disabled. The outer gate credential is in the user's protected access note, not this repo. Approved H1 cost is $5/month before tax plus build/bandwidth; no custom domain or production capacity upgrade was purchased.

## Evidence already obtained

- Source application logical snapshot exported through an authenticated, one-off command in the existing Sevalla container. No temporary public database access or new HTTP endpoint was introduced.
- Source connection uses the database CA returned by Sevalla's authenticated API with `rejectUnauthorized:true` and hostname checks. A repeatable-read **READ ONLY** transaction reads schema metadata/history and raw JSON records. It performs no DDL/DML and ends with ROLLBACK.
- Data is gzip-compressed and AES-256-GCM encrypted **inside the trusted source container, before stdout**. A fresh data key is RSA-OAEP-SHA256-wrapped to a public restore key. The private restore key stays in owner-only operator storage, never source, environment, command arguments, reports or chat.
- This is a bounded logical snapshot of Dove's application tables, not a full cluster backup or PITR. **Regenerable `ai_cache` (49 rows in the observed snapshot) is intentionally omitted**, including cached voice audio; account/habit/history tables are not omitted. Initial bounded export attempts refused oversized cache rather than returning truncated data.
- Provider-native manual backup returned HTTP400 on the current OCI source. It is **not** claimed as a completed provider backup. An offsite scheduled backup target/PITR strategy remains an operational prerequisite.
- The sealed snapshot was authenticated/decrypted in operator-process memory and restored inside a single **rollback-only** transaction on real Supabase, using the restricted DML role. There is deliberately no COMMIT flag/path in `rehearse-sealed-backup.mts`.
- All **347 restored rows** matched source JSON representations (IDs, password hashes, timestamps, encrypted values, foreign keys and JSON values). **11 migration hashes**, **283 columns**, **52 portable constraints** and **198 NOT NULL attributes** matched. Eight encrypted fields successfully authenticated with the original source encryption-key derivation.
- PostgreSQL18 catalogs NOT NULL as `pg_constraint.contype='n'`; Supabase PG17 represents it in column attributes. The rehearsal compares `information_schema.is_nullable` across all columns instead of treating this catalog representation difference as a missing constraint.
- All26target tables were independently verified empty following ROLLBACK. Normal MVCC kept the uncommitted source-copy transaction invisible to other sessions. No live Google, email, billing or AI call was made. Copies may still exist in provider WAL/backups; rollback is not a claim of physical byte erasure.

## Required gates before a real production switch

- [ ] Select and approve the actual production Supabase target, paid-plan/backup requirements and retention. The current named project is staging; do not silently turn it into production.
- [ ] Implement/review the production private-schema connection configuration. The new isolated entrypoint is deliberately hard-pinned to staging, disables integrations and is **not** a production replacement. Do not use the legacy lax-TLS driver for a new Supabase production connection.
- [ ] Use a separate restricted production LOGIN and a separately controlled migration owner. Normal startup must verify migration hashes and refuse drift without running DDL or seeding demo accounts.
- [ ] Review future DDL for private-schema references and correct runtime grants/default ACLs. Historical migrations/checksums must remain unchanged; startup must not replay public-schema foreign keys.
- [ ] Complete recovery-key custody and offsite retrieval acceptance. The authenticated encrypted backup now has an owner-only offsite copy with remote SHA-256 matching the previously restored local bytes. The private key was not uploaded there; a separate download was presented for a password manager, but the user has not yet confirmed safe vault storage/retrieval. Protected originals remain. Independently download and restore the offsite copy; agree scheduled backups and retention. One uploaded snapshot is not complete ongoing disaster recovery.
- [ ] Retain the **exact field encryption source**. Current source has no explicit DATA_ENCRYPTION_KEY, so field keys derive from JWT_SECRET via HKDF. The sealed backup includes the source inside encryption. Do not generate a new fallback JWT and thereby make encrypted fields unreadable. Any future explicit DATA_ENCRYPTION_KEY must preserve that source exactly unless a separately reviewed re-encryption is performed.
- [ ] Test load/latency, pool exhaustion, expired credentials, startup failure and database outage. H1 is a staging choice, not a production capacity assessment.
- [ ] Resolve known end-user Google consent and transactional-email deliverability gates independently. The database rehearsal does not validate either provider.
- [ ] Agree a maintenance window, accountable operator, acceptance checks and abort criteria; obtain explicit **production cutover approval**.

## Session, identity and executable-state policy for the final copy

The backup/rehearsal preserves all durable raw values to prove fidelity. That does not mean every row should become executable after the final switch.

- Preserve user IDs, password hashes, profile/consent data, habit/check-in/history/ledger/payment records and existing OAuth identity mappings. Never infer ownership from matching emails or link identities automatically.
- Preserve the encryption-key source securely; do not put it into source code or browser configuration.
- Prefer expiring sessions and requiring sign-in again, with explicit user approval/notice. Do not invalidate sessions in the still-live source during staging. Preserve account recovery capability; short-lived password-reset links may be expired deliberately only during the approved final cutover.
- Do not activate outstanding OAuth/link/connection requests or pending send/create proposals copied from the old environment. Mark them expired/cancelled in the destination through a reviewed final-copy policy. Do not execute them.
- Live connector refresh/access tokens are retained only with approved secret custody, exact encryption compatibility and disabled outbound action processing until verified. The observed source snapshot had no connected-app or Google identity rows; synthetic fixture tests are not proof of a live Google grant.
- Preserve payment transaction/webhook deduplication records and stable user/provider IDs. Pause webhook/worker writes during the switch or buffer/replay them idempotently; never let staging process live events.
- Regenerate AI/voice caches rather than copying them.

## Preferred first cutover: maintenance/write-freeze (not executed)

1. Take and verify a fresh pre-maintenance backup; record schema, source/target identity, deployment SHA and target-empty status. Review the final copy program and destructive-state policy with a second human/operator.
2. Put all production entrypoints into maintenance/read-only mode, including old mobile clients, workers and payment/social webhook writers. A frontend banner alone is not a write freeze. Drain in-flight writes. Record a final source snapshot boundary.
3. Take a fresh consistent snapshot while the source is frozen. Restore into the approved empty production target using a reviewed **separate** cutover tool, preserving raw IDs/types/ciphertext and applying only the approved ephemeral-state policy. Do not repurpose the rollback-only rehearsal command into a commit command casually.
4. Verify complete counts/digests, columns, uniqueness, foreign keys, timestamps, identity mappings, password hashes and authenticated encrypted-field readback. Keep external side effects disabled. Test the isolated production candidate with authorized test accounts, not an ownership bypass into a real account.
5. Deploy the reviewed private-schema/strict-TLS production runtime with restricted credentials. Preserve encryption compatibility, pricing and authentication semantics. Keep all entrypoints frozen while exercising readiness, sign-in, ownership boundaries and key critical reads/writes using removable synthetic fixtures.
6. **Before reopening writes**, either abort to the untouched source or explicitly accept the candidate. On acceptance, enable controlled external integrations/webhooks and reopen writes. Monitor errors, latency and row consistency; do not run both databases as writable primaries.
7. Keep the frozen old database and backups access-controlled for the agreed retention period. Remove maintenance only on the single active primary. Delete/retire old infrastructure only after separate approval and backup retention checks.

## Rollback decision matrix

| Point of failure | Safe response |
| --- | --- |
| Before target activation, no target user writes | Keep/restore production connection to original source; verify healthy, then reopen source writes. Discard/rebuild only the approved empty target. |
| Candidate active but all public writes still frozen | Stop candidate; verify no external actions/user writes; restore old deployment/config and reopen source. |
| After target accepts new writes | **Freeze writes again. Do not blindly point back to the stale source.** Capture both states, identify/verify all target-only changes and reconcile/reverse-replicate them with deduplication and foreign-key order before source reactivation. If no verified reconciliation path exists, forward-fix on Supabase instead. |
| External email/payment/social actions already occurred | A database rollback does not unsend email or undo external actions. Stop action processing, retain audit/deduplication records and reconcile with each provider. |

No lossless post-write rollback is claimed or executed. The tested operation is snapshot restore/byte-equivalence plus transactional rollback, not production traffic cutover or reverse replication.

## Operator commands and evidence

Run commands from `backend/`. Use owner-only files outside the repository; never paste values into shell history.

```sh
# Already provisioned: do not rerun to rotate or overwrite a working login.
NODE_ENV=test npx tsx scripts/provision-staging-runtime.mts \
  --credentials /secure/staging-owner.json --ca /secure/supabase-ca.crt \
  --output /secure/staging-runtime.json --report /secure/runtime-report.json

# Rollback-only restore; requires ALL26staging tables empty; stop fixture writes first.
NODE_ENV=test npm run db:rehearse:backup -- \
  --credentials /secure/staging-owner.json --ca /secure/supabase-ca.crt \
  --backup /secure/dove-production.sealed.json --private-key /secure/restore-private.pem \
  --report /secure/rehearsal-report.json

# Synthetic-only workspace preview, after npm run build in backend/frontend.
node scripts/run-isolated-staging.mjs --credentials /secure/staging-runtime.json --port 5174
```

Local reports: `supabase-production-backup-status.json`, `supabase-copy-rehearsal.json`, `supabase-runtime-login-report.json`, `supabase-staging-browser-report.json` under `/home/user/dove-check/`. These contain metadata/counts only, not row contents or keys. Sealed snapshot is under protected `/home/user/dove-private-backups/`; restore key is in protected operator config. Neither is a Git artifact or a public deliverable.
