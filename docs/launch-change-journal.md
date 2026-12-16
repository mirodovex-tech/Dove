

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
