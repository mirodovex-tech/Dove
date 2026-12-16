

---
# Journal v26 — Dove workspace release and Play testing kickoff

## What prompted this change
The owner reviewed the four-area offline frontend preview and explicitly approved deployment. They asked for simpler Settings and account connection flows, fewer and cheaper plans, a new face-based Dove symbol, production-readiness/security work, and Google testing in 2–3 weeks. They confirmed Play setup is not started/unknown. This supersedes neither action-consent safeguards nor the business-only receive-only WhatsApp limits.

## Change 26.1 — reviewed workspace release
Commit: 87ea143 (main push confirmed). Rollback source: 0f5bb8f92a24d1b75cd09509e788e4198dd9ac52. Files and details: docs/workspace-all-four-review.md.
Reason: visible navigation and consistent, usable Home/Conversation/Habits/Settings, based on owner feedback and approved visual review.
Changes: real-data daily metrics and filters; persistent Speak/Type/History and honest mic status; starter prompts that only fill drafts; searchable/paginated habit library; five schedule variants; null-field clearing; accessible editor/discard and delete confirmation; Settings tabs and actual browser/session preferences. Removed Home/Habits floating overlap; initialized Settings companion within viewport; replaced obsolete Settings hash scrolling with tab routing.
Evidence: 79 frontend unit tests, TypeScript, build, five-width feature suite, six-width navigation suite, six immersive cases, 14-view offline review verification passed. All browser data synthetic; provider/model calls mocked where relevant. No production data mutations, migrations or flags/billing changes.
Deployment status: push SUCCESS, runtime NOT YET VERIFIED DEPLOYED. Production health and ready returned 200 but root assets were still older at last check. Previously rejected Sevalla credential was NOT retried. Owner dashboard deploy of main 87ea143 needed. Never describe Git push or healthy old runtime as a successful new deployment.
Revert: reviewed frontend can be reverted with a normal git revert of 87ea143 followed by deployment, after checking subsequent commits. This may require conflict resolution once later work is added. No database rollback for this frontend release.

## Change 26.2 — readiness baseline and launch gates
Created docs/play-launch-readiness.md, separating completed checks from blockers and unverified requirements.
Reason: avoid advertising an unfinished beta as production-ready or committing to external approval dates.
Checks: all 744 backend tests across 55 files PASS; npm audit --omit=dev reports 0 known advisories in backend and frontend. Not a penetration test or hack-proof guarantee. The backend suite outlived the first tool wait; final completed result was recovered, not rerun for a misleading pass.
Initial source inventory: backend account-deletion endpoints exist; in-app deletion controls, public privacy/deletion routes and Android packaging were not found in the initial inspected route/source inventory. Not proof of their absence elsewhere. Need verify before implementation.
External gates: Play Console setup and real-device build; for applicable new personal accounts 12 testers continuously opted in 14 days before applying to production; privacy/deletion/Data safety; Google connector verification; Android voice/OAuth; subscription policy/billing review. No public Store date guaranteed.
Sources: https://support.google.com/googleplay/android-developer/answer/14151465?hl=en and https://support.google.com/googleplay/android-developer/answer/13327111?hl=en.
Rollback: planning/audit documentation only, no runtime effect.

## Decisions and pending work
- Owner chose BOTH fewer plans and lower prices. No exact prices, budgets, existing-subscriber migration or billing activation approved. Working hypothesis only: Free, Plus $7, Pro $15, subject to cost/Play billing review. NOT implemented or published.
- Next Settings pass: keep user choices/security/privacy, hide raw IDs/operator setup/future features from normal customer view. Do not conceal consent or actual limitations, and do not imply unavailable integrations work.
- New icon: face-based, forest/sage/cream; visual options requested, not replacing deployed branding until selected and packaged/tested.
- Next verification: reviewed web runtime deployment; actual Android spike; connector end-to-end/provider approval; account deletion UX and external request resource; security findings and device regression matrix; operational restore/monitoring.
- No personal WhatsApp automation, outgoing WhatsApp actions, arbitrary device control, new paid AI/load tests, secret reuse or billing changes authorized by this release.

## Journal continuity
Original v25 content retained above unchanged. This v26 is a successor copy, preserving the original for recovery. Use the journal folder and latest numbered version; log each meaningful implementation batch with reason, touched files/commit, tests, deployment status and rollback. Credentials/private messages must never be logged.


---
# Journal v27 — simpler connection Settings, callback repair and selected symbol

## Prompt and reason
Owner asked to remove irrelevant/technical Settings information, make account connections easy, and create a new Dove symbol. Symbol option 2 was selected in the visual chooser. This batch is local and NOT pushed or deployed; keep the owner-reviewed 87ea143 release distinct.

## Change 27.1 — customer versus operator WhatsApp presentation
Files: frontend/src/components/WhatsAppSetupPanel.tsx, frontend/tests/whatsappSetup.browser.mjs, frontend/tests/whatsappConnect.browser.mjs, frontend/tests/workspacePolish.browser.mjs.
Ordinary unpinned accounts without a connection now see simple availability and a refresh button, not raw user IDs, asset IDs, webhook URLs, operator setup steps, inactive quotas or an unusable connect button. Actual restricted operator/owned-connection UI and disconnect path remain. Loading/failure is not described as a successful availability check. This is presentation, not a backend access-control substitute. No outgoing WhatsApp capability enabled.
Tests: eight current-tier/viewport customer cases with real isolated API/database pass; two operator approval/connect/disconnect cases pass with synthetic Meta provider checks only; no live providers. Backend entitlements and owner-pin rules unchanged.

## Change 27.2 — connection onboarding clarity and a discovered callback defect
Files: frontend/src/components/ConnectedAppsPanel.tsx and GoogleAccountPanel.tsx; frontend/tests/connectors.browser.ts.
Shortened onboarding text; retained explicit AI-content disclosure, separate Google sign-in, limited file access and final-action approval. Detailed service limits are expandable. Added honest loading and retry on status fetch errors; connection controls blocked while status loads.
A focused browser regression found that useSearchParams cleanup after confirmation discarded the settings hash, returned the customer to Account and hid the successful connection notice. Both Google-account and app-connector callback cleanup now preserve the current hash and unrelated query parameters. This is a functional bug fix, not merely visual polish.
Tests: connector two-width tests pass, including wrong-action prevention before review, exact details as inert text, explicit approval/cancel, uncertain outcome with no automatic resend, disconnect, unavailable service, new failure/retry and retained-tab assertion. Google linking two-width password/account-review/cancel/success/session/conflict/expiry checks pass with mocked Google/API. Five-width workspace suite passes against isolated API/database. 79 frontend unit tests, TypeScript and build pass.
Regression suites adapted to explicit Settings tabs; the earlier single-page selectors did not correctly target tabbed settings.

## Change 27.3 — selected symbol and review assets
Owner selected image option 2. Master: /home/user/dove-concepts/dove-new-symbol.png. PNG exports at 512/192/48/32 pixels and README: /home/user/dove-concepts/dove-symbol-assets.zip. AI-generated raster asset; no trademark clearance, adaptive-icon completion or Play certification claimed. Not installed into app; existing animated face unchanged.
New self-contained preview: /home/user/dove-concepts/dove-launch-polish-review.html. Verified 20 screen/size combinations with zero HTTP requests and zero page errors. Screenshots from synthetic local account, plus chosen symbol. Provider unavailable in synthetic screenshots is not a production outage diagnosis.

## Security observation requiring follow-up before account-deletion UI
Initial source review of backend/src/routes/auth.ts performAccountDeletion shows an account-deleted success email is attempted BEFORE the deletion transaction. A database failure could therefore send a false success notice; email failure semantics also require review. Provisional integrity/reliability finding (not evidence of exploitation). No fix claimed yet. Verify transaction/cascade behavior for memory, connector tokens/actions and WhatsApp data, then move success notification after durable deletion with an appropriate delivery strategy. Do not expose new deletion UI until failure cases are covered. No personal data deleted during review.

## Rollback and deployment
27.1/27.2 touch frontend presentation/routing/tests only. No migration, flags, account operation, billing or provider configuration change. Record final local patch commit below; normal git revert can restore it after checking later commits. 87ea143 remains latest pushed reviewed runtime candidate at this point. Sevalla dashboard deployment still needed; old rejected token not reused. Entire-product line-by-line/security/device audit remains unfinished, explicitly tracked in docs/play-launch-readiness.md.
