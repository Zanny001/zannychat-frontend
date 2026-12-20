# Screen 08 — LIVE 21-experience implementation map

**Design system:** Crown Aurora — void navy, violet, cyan and restrained crown gold.  
**Architecture rule:** one canonical LIVE Hub, one broadcast route, distinct destinations only for distinct user jobs.  
**Financial rule:** Sparks, purchases, creator earnings and payouts remain separate server-authoritative domains.

| # | Experience | Canonical implementation | Status / boundary |
|---:|---|---|---|
| 1 | LIVE Presentation Studio | `LivePresentationStudioScreen` + Android/web and iOS in-app screen sharing | Added: select local images/PDFs/slide decks while the broadcast screen-share track is active. Local image decks support up to 20 slides with presenter next/previous controls; the active screen-share track carries the visible page to the audience. Files stay on-device; PDF/slide viewers open through the platform share sheet. iOS supports app-only capture and in-app image presentation; full-device/background capture and external PDF/slide viewers remain gated pending ReplayKit Broadcast Upload Extension integration. No private file upload or chat/replay storage reuse. |
| 2 | LIVE Creator Command Centre | `LiveCommandCentreScreen` | Added to the canonical LIVE navigation; it routes to existing creator operations without granting permissions. |
| 3 | LIVE Events Centre | \`LiveEventsScreen\` | Existing scheduling, RSVP, invitations and reminders. |
| 4 | LIVE Green Room | \`LivePreflightScreen\` | Existing pre-broadcast readiness and device-permission flow. |
| 5 | LIVE Audience Interaction Centre | `LiveAudienceInteractionScreen` + `LiveStreamScreen` | Added server-authoritative polls and Audience Q&A with creator/moderator answer, pin and removal controls, joined-participant question submission, and aggregate poll results. Existing comments, reactions, gifts, PK and on-demand translation remain in-room; scored quizzes use a private answer key that is revealed only after the quiz closes. |
| 6 | LIVE Safety & Trust Centre | \`LiveModerationScreen\` + \`LiveReportsScreen\` | Existing role-gated participant moderation and report adjudication. |
| 7 | LIVE Creator Partnerships | `LiveCreatorPartnershipsScreen` | Added a shareable media kit from the authenticated creator profile metrics. Brand discovery, campaign negotiation, contracts and sponsorship payouts remain unavailable until a secure partner API and agreement lifecycle exist. |
| 8 | LIVE Highlights & Clips Studio | `LiveHighlightsStudioScreen` + `LiveReplayScreen` | Added private timecoded markers (up to 60 seconds; 20 per replay) with creator-only save/delete and replay seeking. Markers reference existing replay files; no duplicate video or processing job is created. Actual clip rendering/export remains unavailable. |
| 9 | LIVE Accessibility & Language Centre | \`LiveSettingsScreen\` + LIVE captions/translation service | Existing account defaults and on-demand text-segment translation. Automatic speech recognition captions are not claimed. |
| 10 | LIVE Connection & Broadcast Health | \`LivePreflightScreen\` + broadcast quality controls | Existing device readiness and in-room quality controls; deeper diagnostics remain a separate improvement. |
| 11 | LIVE Gift Store | \`LiveGiftStoreScreen\` | Added: server catalogue, verified wallet balance, search, price bands, gift detail and safe send context. |
| 12 | Gift Categories & Details | Gift Store filters and gift detail modal | Added inside the store; price bands derive from server Sparks costs, not invented categories. |
| 13 | LIVE Wallet | \`LiveWalletScreen\` | Existing server-reconciled Sparks wallet. |
| 14 | Buy Sparks | \`LiveWalletScreen\` + native store billing | Existing verified purchase flow. No provider/package is activated by this work. |
| 15 | Secure Gift Checkout | Gift Store detail confirmation + in-room economy panel | Uses the existing atomic, idempotent gift RPC; server confirms room membership, recipient and debit. |
| 16 | Transactions Centre | \`LiveTransactionsScreen\` | Added: combines verified purchase history and personal gift transaction records; signed receipts only. |
| 17 | Orders & Receipts | \`LiveWalletScreen\` + \`LiveTransactionsScreen\` | Existing receipt generation plus new unified entry point. Receipts remain owner-scoped and short-lived signed links. |
| 18 | My Gifts | \`LiveMyGiftsScreen\` + \`GET /live/gifts/collection\` | Frontend and authenticated read-only backend endpoint merged; Render deployment live. |
| 19 | Payment & Refund Resolution | \`LivePaymentResolutionScreen\` | Added: authoritative status refresh, verified receipts and support escalation. No automatic refund is claimed; provider/support process remains authoritative. |
| 20 | Creator Earnings | \`LiveCreatorEarningsScreen\` | Existing separate NGN earnings ledger and eligibility state. |
| 21 | Creator Payout Centre | \`LiveCreatorPayoutScreen\` | Existing verification and payout workflow. Remains gated by server policy and provider readiness. |

## Release gates

- Do not activate inactive Sparks packages, reward rules, or payout policies to make a screen appear complete.
- Do not credit Sparks from a client callback or unverified provider response.
- Do not merge the frontend gift collection screen before the authenticated backend collection endpoint is merged and verified.
- Audience polls, Q&A and scored quizzes are supported through authenticated LIVE APIs; quiz answer keys remain private until closure.
- Do not present full-device/background iOS screen sharing, synchronized PDF/PowerPoint page parsing and presentation, automatic captions, sponsor agreements, or rendered clip editing/export as supported until their complete server/platform contracts exist. iOS in-app capture and image-only presentation are supported separately from system-wide broadcast.
- New routes remain behind the canonical LIVE navigation and LIVE route error boundary.
- Release acceptance includes unit/contract CI, Vercel preview, authenticated two-account checks, and Android/iOS physical-device verification. CI alone is not physical-device acceptance.
