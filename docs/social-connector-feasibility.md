# WhatsApp and Facebook — official API boundaries

The user requested both personal and business use cases. This research does not implement or claim an active Meta connection. No Meta user tokens, business IDs, phone numbers, Page IDs, or webhooks have been configured. No unofficial personal-account sessions, scraping, browser automation, or third-party account bridges are part of this plan.

## Personal accounts

- **Personal WhatsApp inbox:** the WhatsApp Business Platform is for a business communicating with consumer users. It is not a general permission to read a person's existing private WhatsApp chats. Do not show a “connect personal inbox” button that promises this.
- **Personal Facebook publishing:** the official User Feed reference says creating/updating/deleting are not supported on that endpoint. Do not advertise automatic personal-timeline posting. Limited profile/post-reading permissions are distinct, subject to current permission/App Review requirements, and are not unrestricted private-inbox access.
- Potential honest personal-use feature: user-requested drafts and manual copy/share through the user's own app. It must be labelled manual sharing, not a connected inbox, automatic delivery, or verified send. This fallback is not yet built in this slice.

Official sources inspected:
- https://www.facebook.com/legal/Meta-Terms-for-WhatsApp-Business-Platform (sections 1–2 describe business/consumer relationship and required business accounts)
- https://developers.facebook.com/docs/graph-api/reference/user/feed/ (Creating/Updating/Deleting: cannot perform operation)

## Facebook business Pages

The Pages API supports Page posts and related Page management with a Page access token, appropriate permissions and user Page tasks. The official Posts guide documents `pages_manage_posts`, `pages_manage_engagement`, `pages_read_engagement`, related permissions, and `CREATE_CONTENT`/`MANAGE`/`MODERATE` tasks. Request only permissions needed by the exact supported feature; do not request all of these preemptively.

A scoped next implementation could connect a Page through reviewed Facebook Login, explicitly select a managed Page, prepare a post, and reuse the independent human-review pattern for publishing. It needs the Dove Meta app, approved callback/configuration, applicable App Review/business verification, correct Page token handling and revocation, and exact per-user/Page permissions. No personal-profile publishing is implied. Page Messenger is a separate permission/webhook/messaging-policy project, not bundled with post publishing.

Official guide: https://developers.facebook.com/docs/pages-api/posts/ (redirects to https://developers.facebook.com/documentation/pages-api/posts).

## WhatsApp Business — important AI restriction

Meta Terms section **4.7** restricts AI Providers from using the Business Platform to distribute a general-purpose AI assistant when AI is the primary functionality, with exceptions in certain markets. A business can retain an AI solution provider for an ancillary business use case, subject to data-use restrictions, including restrictions on training/improving other AI models with platform data.

The official AI-provider policy explains that general-purpose assistants are permitted only where Meta is legally required to permit the use case. The inspected page lists country/phone-code-specific exceptions (including parts of Europe, Brazil and Türkiye), not worldwide permission. **Zambia is not in the inspected exception list.** These rules concern recipient markets and must not be inferred from the developer's country alone. Do not promise “Dove on WhatsApp for everyone,” and do not present the restriction as a universal ban without exceptions.

The permitted scope of an in-app business connector that uses Dove for ancillary customer-service drafting, versus general-purpose assistant distribution, needs product-specific review with Meta before implementation/launch. No blanket eligibility conclusion for all Dove customers is established. Business messaging would also require official onboarding, eligible business assets/phone numbers, webhook verification/signature validation, opt-in/message-window/template compliance, and appropriate token storage. No webhook endpoint or send path is implemented in this slice.

Official sources:
- https://www.facebook.com/legal/Meta-Terms-for-WhatsApp-Business-Platform — section 4.7, AI Providers (page declares September 23, 2026 modification).
- https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/ai-providers — policy, permitted markets and effective dates (inspected page declares October 15, 2026 update). The page also makes clear the customer-service window remains relevant. No rate-card numbers are copied into Dove pricing.

## Sequencing

Finish Google setup/acceptance and Drive selected-file onboarding first. Then establish the exact permitted Meta product scope and official app configuration. Personal manual sharing and Page business publishing can be separate, honestly labelled features. Keep WhatsApp general-purpose distribution gated pending eligibility confirmation; no unofficial workaround. Tier pricing and leaderboards remain after connector work, as requested.
