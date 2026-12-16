# Dove — Play testing launch gates

## Status: NOT yet certified ready for public launch
User target: enter Google testing in 2–3 weeks. Android/Play setup not started or unknown. User approved fewer and cheaper tiers as a direction, NOT specific prices or quota changes.

## Approved frontend release
- Reviewed version: commit 87ea143, pushed main successfully.
- Rollback source: 0f5bb8f92a24d1b75cd09509e788e4198dd9ac52.
- Runtime production frontend assets still older at last check. Dashboard deployment required; do not reuse rejected Sevalla credential.
- No backend/schema/flags/billing changes in this release.
- Local release evidence: /home/user/workspace-release/all-four-release-result.json.

## Verified baseline — not a claim of exhaustive certification
- Backend: 744 tests / 55 files passed on this checkout. Initial bash wait expired while tests continued; completed result recovered from log, not counted as failure or rerun.
- Frontend: 79 tests passed; TypeScript and production build passed.
- Browser evidence from reviewed release: five-width feature checks; six-width navigation checks; six immersive cases. Voice/provider responses mocked where applicable; no paid model/load tests.
- npm audit --omit=dev: zero reported production advisories in backend and frontend. This covers known dependency advisories only, not vulnerabilities in app logic, infrastructure or all development tools.
- Source checks located backend delete-account routes. A backend endpoint alone does not establish Play compliance.
- Initial app route/source inventory did not locate Android/Capacitor/Gradle/manifest packaging, public privacy/deletion routes or user-facing Settings deletion controls. Verify before adding duplicates; no full line-by-line audit has been completed.

## Launch blockers and acceptance tests
1. **Runtime deployment:** deploy main 87ea143 in Sevalla dashboard, verify release identity and sign-in smoke on live runtime. Local hashes can differ under production env; inspect deployment commit as well as assets.
2. **Play Console:** owner creates/verifies account, chooses correct legal account type, supplies required identity/contact details in Google's secure UI. Never send identity or signing secrets in chat.
3. **Android packaging choice:** technical spike for Capacitor versus a suitable browser-based wrapper. Prove microphone permissions, speech recognition support/fallback, playback unlock, OAuth redirect/deep-link safety and background capture stop on real Android before choosing. Desktop browser success is insufficient. No broad device-control/accessibility permissions for MVP.
4. **Privacy and account controls:** live privacy policy, retention/AI-provider disclosures, in-app account deletion and external deletion-request page, reauthentication/confirmation, connector token deletion, memory/data retention checks and Data safety answers matching actual behavior. Deletion cannot be silently best-effort. Verify existing backend deletion tests and failure semantics before exposing UI.
5. **Simpler Settings (first local pass implemented/tested, not deployed):** customer view focused on voice, spoken replies, passing thoughts, connected apps, memory/privacy and account security/deletion. Hide raw IDs, webhook URLs, operator diagnostics, inactive quota/future-feature explanations behind a genuinely restricted operator workflow or remove them from customer view. Keep important consent, provider limits, connection status and actionable errors. Do not simplify by hiding safety disclosures or inventing a working connection.
6. **Connector onboarding:** one service choice -> Google permission -> correct-account review -> connected status -> useful first action. Confirm cancel, denial, expired/revoked token, disconnect, duplicate callback and wrong-account paths. OAuth app verification is an external launch gate, especially restricted Gmail scopes. Narrow public beta scope if approvals are not ready. Never advertise general access to all Drive files when current scope is narrower.
7. **Action safety:** exact preview and explicit final confirmation; authorization/isolation, replay, expiry, quota and duplicate-action tests. Keep WhatsApp BUSINESS receive-only test separate from public Google connectors. No personal WhatsApp inbox/sending or outgoing WhatsApp worker enabled.
8. **Real-device regression matrix:** signup/login/Google/recovery/logout; habits all schedules/timezones/DST/checkins; text chat and cancellation; mic permission denied, silence, interruption, route/app switch, locked screen; voice/network failures; memory opt-in/delete; connector review/approve/cancel/expire; usage limit messaging; offline/reconnect; TalkBack/keyboard/text scaling.
9. **Security review:** authentication/session/token storage, cross-account resource access, input validation, XSS/CSRF/OAuth state and redirect validation, SSRF/egress, webhook signature/replay/body caps, secrets/logs, rate limits and cost-abuse controls, upload/file isolation and deletion. Document each finding with severity, exploit scenario, regression and residual risk. No claim of hack-proofness.
10. **Operations:** confirm backup restore drill, rollback, migration compatibility, secret rotation procedure, error monitoring without private conversation content, health/readiness, budget alarms, provider outage fallback and support/incident contact. Do not claim 50k/million-user capacity from unit tests or single-user speed.
11. **Payments:** review Play payments policies for digital subscriptions before exposing web checkout inside Android. No plan migrations, price edits or purchase activation until user approves exact terms and platform billing approach is validated.
12. **Store package:** signed AAB, target API compliance verified against current Play policy, app icon/splash/screenshots, content rating, AI-content reporting requirements review, permission disclosures, reviewer instructions and test accounts, support contact, no claims about unavailable automation.

## Working 2–3 week sequence (conditional, not a guarantee)
- Days 1–3: Console/account setup and tester recruitment; Android voice/OAuth spike; deploy and verify reviewed web release; inventory issues; simplify settings; consent/account-control design.
- Days 4–7: fix launch blockers, device testing, policy/privacy/deletion work, connector verification readiness, freeze minimal beta scope. Submit internal build once actual gates pass.
- Week 2: closed-test build if prerequisites are ready, collect real feedback/crashes, prioritize failures over new features.
- Week 3: keep qualifying closed test running; fix reproducible issues and resubmit as needed. Public production release requires eligibility and review; not promised within this window.
- Google states new personal accounts created after Nov 13 2023 need at least 12 testers opted in continuously for at least 14 days before applying for production access. Internal testing does not replace this condition. Recruit a few backup testers; don't use fake engagement.

## Pricing proposal — discussion only, NOT implemented
Recommended structure: Free + Plus + Pro (three choices total, down from four). Initial price hypothesis: Plus US$7/month and Pro US$15/month; retain Free. This is NOT a viability-approved price and must not be published yet.
- Build a cost sheet first: provider cost per completed interaction, speech/transcription, hosting/storage/egress, platform fees/taxes/refunds, heavy-user percentile, acquisition and support.
- Set clear interaction/token protections and grace messages based on measured costs; don't reuse high old quotas blindly at a lower price or promise unlimited usage.
- Agree treatment of existing Ultra/Mid users before migration. Prefer no unexpected loss or automatic plan changes.
- Do not price or advertise WhatsApp sending as available. Meta fees separate if that service is enabled later.

## Product focus
Make the reliable loop: open Dove -> ask naturally -> see a useful draft/plan -> approve the exact action -> understand the outcome. First useful action should require minimal onboarding, with permissions requested only when necessary. A short onboarding checklist and a visible report-a-problem entry are stronger launch additions than broad unsupported automation.

## Sources checked
- https://support.google.com/googleplay/android-developer/answer/14151465?hl=en — personal-account testing requirements.
- https://support.google.com/googleplay/android-developer/answer/13327111?hl=en — account deletion pathway and web resource requirements.
Other policy gates above remain verification tasks, not assertions that review approval has been obtained.

## Follow-up evidence
- Customer WhatsApp/operator separation, connection loading/retry, and OAuth cleanup preserving Settings hash implemented locally; source/test references in docs/launch-change-journal.md.
- Account deletion integrity finding: performAccountDeletion attempts success email before deletion transaction. Failure semantics/cascade coverage and notification ordering require remediation and regression before new deletion UI.
- Selected new symbol exported as raster review assets only, not installed or Play-certified.
