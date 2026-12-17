# Screen 07 — Discover & Connect | Crown Aurora

**Status:** Source and service-contract audit completed; initial vertical slice implemented in draft PR #465. CI and preview validation are in progress. This document is not evidence of physical-device acceptance or production release.  
**Baseline:** Frontend `main` `eea46a6a6d0b5e4222b9c942bb6b2b1898ea717a`; backend `main` `ae130ceaeea561b5812c0800c6fc6a50f8101a01`.  
**Scope:** A single premium discovery entry point that orchestrates existing member search, exact ZannyChat ID lookup, QR contact exchange, shared-contact directory and opt-in phone matching.  
**Budget:** Reuse existing Expo, Supabase, backend and theme infrastructure. No paid SDK, new provider, production migration or paid plan.

## 1. Product intent

Screen 07 is the member's calm, trustworthy front door to finding and connecting with people. It should make the most direct path obvious without making contact discovery feel like address-book harvesting or a public social directory.

**Core promise:** Find the right person, understand why they are visible, and choose when to start a conversation.

Screen 07 is not a new primary tab. It is a root-stack destination reached from New Chat and other existing connection entry points. Preserve the six primary destinations: Chats, Calls, LIVE, Updates, Channels/Explore and Profile.

## 2. Audited baseline — existing assets to preserve

### Frontend
- `NewChatScreen`: shared-conversation directory, presence/favourites, debounced public name/username search, group creation and call launch.
- `ContactDiscoveryScreen`: opt-in phone discoverability, explicit contact import/review, manual E.164 entry, bounded matching and privacy-aware results.
- `QRContactScreen`: account QR display, camera permission requested only after explicit scan action, QR parsing, numeric-ID resolution and legacy UUID compatibility.
- `PeerProfileScreen`: reusable profile presentation and established call/message affordances.
- `ProfileScreen`: profile QR entry point and permanent identity display.
- `api.js`: `searchPublicProfiles`, `lookupPublicProfileByZannyChatId`, `fetchContacts`, `getPhoneDiscoverySettings`, `setPhoneDiscoverability`, `matchPhoneContacts`, `getCurrentUser` and `createConversation`.
- `contactImport.js` and `contactQr.js`: E.164 normalization, bounded selection, duplicate suppression, numeric/legacy QR validation.

### Backend and database
- Public profile search is performed through privacy-aware Supabase RPCs with bounded pagination.
- Exact numeric ID lookup validates exactly ten digits, returns at most one profile, excludes self, respects profile visibility, contacts-only rules and bidirectional blocks, and shares the existing people-search rate limit.
- Phone discovery requires verified account phone ownership, explicit discoverability enrollment, HMAC-SHA256 matching with a server secret of at least 32 bytes, bounded batches, rate limits, no-store responses and visibility/block filtering.
- Phone matching sends only selected numbers over TLS; the backend hashes them in memory and returns profile identifiers/public fields, not phone numbers.
- Conversation creation is backend-authoritative, checks blocks in either direction and profile visibility, enforces contacts-only rules, reuses an existing direct conversation and refuses hidden profiles for new conversations.
- Numeric ZannyChat IDs are permanent ten-digit strings; do not cast to numbers or lose leading zeroes.

## 3. Audit findings and required improvements

### P0 — product coherence and entry-point fragmentation
**Finding:** New Chat currently exposes separate “Find friends” and “Scan QR” shortcuts; Profile exposes “My QR code”; member search lives in New Chat; phone matching lives in Contact Discovery. The user must understand several routes before knowing the best way to connect.

**Upgrade:** Introduce Screen 07 as the single discover/connect front door. Keep the underlying screens and routes available as focused subflows and preserve deep links. Do not create a seventh primary tab or duplicate the contact/call engines.

### P0 — exact identity discovery is not first-class in the existing discovery screen
**Finding:** The permanent numeric ID lookup exists in the API and Calls keypad, but there is no dedicated ID entry in Contact Discovery. The New Chat search is name/username oriented.

**Upgrade:** Add an exact ten-digit ID lookup entry on Screen 07, with strict validation, paste support, leading-zero preservation, a single-result state and privacy-neutral “No visible account found” messaging. This is a standard text field, not a custom keypad. The custom numeric ZannyChat ID keypad remains exclusively in Calls → Call History (Screen 06).

### P0 — avoid bypassing existing authorization
**Finding:** Search, QR resolution and phone matching use distinct service paths. Conversation creation is a separate trusted backend operation and must remain the final authorization boundary.

**Upgrade:** Always resolve an identity through its existing privacy-aware lookup, then call the existing backend `createConversation`. Never create membership rows directly from the client, infer visibility from a cached result, or treat a QR payload as proof of permission. Preserve both-direction block checks and contacts-only restrictions.

### P1 — QR flow polish and trust
**Finding:** QR sharing/scanning already works in source, but the scanner is a separate route and currently proceeds directly from a valid scan to conversation creation. The screen lacks a polished confirmation/identity review step and clear recovery for camera settings/permission denial.

**Upgrade:** Screen 07 should make QR a prominent alternate path, clearly state that the QR contains a public ZannyChat identity handle (not a credential), and provide a clean handoff to the existing scanner. The QR subflow now resolves and previews the visible profile before the user chooses Message; preserve old UUID links. The scanner clears transient preview state on blur and ignores stale async results. Camera access remains opt-in at scan time only.

### P1 — phone matching consent and empty/error states
**Finding:** The current contact-import flow is privacy-conscious, but the import/match controls are not fully coordinated with verified-phone eligibility. The results empty-state copy appears before a match has been attempted; a matching error exposes a settings-refresh action that does not retry matching. Imported contacts can include up to 1,000 review rows while only the first 100 are displayed.

**Upgrade:** Separate “not searched yet”, “no matches”, “permission denied”, “phone not verified”, “rate limited”, “offline”, and “temporary service failure” states. Disable matching until prerequisites are met; retain manual entry as an explicit alternative. Make the 100-number cap and visible selection count clear. Do not upload the full address book, guess country codes, persist raw phone data, or expose which number matched which member.

### P1 — result cards and interaction safety
**Finding:** Contact matching results currently use a generic initial tile rather than the shared Avatar component. The start-chat action has no per-target busy guard; rapid taps can issue duplicate create requests. Search result actions are not consolidated into a consistent profile/message affordance.

**Upgrade:** Use shared Avatar and semantic theme tokens, stable row keys, 48dp action targets, visible busy/disabled states and a per-target request guard. Keep the server's existing conversation reuse behavior. Do not add fake follow/add-contact states or decorative controls.

### P1 — lifecycle and privacy cleanup
**Finding:** Contact Discovery already uses a screen epoch and clears sensitive state on blur. QR uses a processing guard but has no equivalent focus epoch for every in-flight step. NewChat clears account-specific state on auth changes.

**Upgrade:** Preserve and extend stale-request invalidation, clear transient ID/contact search values on blur/account switch, prevent late results from replacing another account's state, and stop camera preview when leaving the scanner. Do not persist raw phone inputs or imported contacts.

### P2 — premium visual system and motion
**Upgrade direction: “Aurora Atlas”**
- A concise editorial hero with one focal action and a subtle Knot/aurora motif; avoid oversized marketing banners.
- Three clear connection methods: ZannyChat ID, QR scan, and phone contacts; name search remains an optional directory route.
- A compact “Your identity” card with the user's ID, copy/share affordances and QR handoff.
- Premium member result rows with Avatar, display name, optional visible status and a single clear Message action.
- Privacy panel that explains phone discovery as opt-in and exposes the current setting without alarmist copy.
- Crown Aurora mood by default, but every surface, border, accent, focus ring and text color must use semantic theme tokens so all nine moods, custom palettes, light/dark, high contrast and text scaling continue to work.
- Layered glass only as progressive enhancement; use solid low-cost fallback on older Android. No continuous particles, heavy blur stacks or high-frequency JS animation.
- Motion: short entrance/section transitions, subtle pressed/selected feedback and restrained success confirmation; obey reduced-motion settings and avoid animating content height in ways that disorient screen readers.

## 4. Screen hierarchy and interaction contract

1. **Header:** back, “Discover & Connect”, no redundant action icons.
2. **Hero / identity:** concise purpose line; current user's permanent ID; copy/share; QR view.
3. **Find by ZannyChat ID:** standard text input, maximum ten digits, exact lookup only, paste-friendly, clear button, submit only when valid. No custom keypad and no name fallback.
4. **Connection methods:** QR scan and phone contacts as distinct actions with concise privacy descriptions.
5. **People directory:** route to existing New Chat directory for name/username search, existing conversations, favourites and presence. Do not duplicate its pagination or presence subscription.
6. **Phone privacy:** route to existing Contact Discovery preferences and selected-number matching. Consent must remain explicit.
7. **Result/confirmation:** display only fields returned by the authorized lookup. Provide one clear Message action; show progress; handle blocked, hidden, contacts-only, rate-limited and unavailable responses without leaking whether a private account exists.

## 5. Required states

- Initial account/identity load; profile unavailable; signed-out/guest or backend unavailable.
- Empty ID field, partial ID, invalid characters, valid ten-digit ID, lookup loading, one visible result, no visible result, rate limited, offline and retry.
- QR handoff, permission not yet requested, permission denied, camera unavailable, scanner active, malformed QR, legacy UUID QR, numeric ID QR, duplicate scan suppression, profile no longer visible, connect busy, connect failed and success.
- Phone matching disabled until verified phone; opt-in off/on; contact permission prompt/denied/revoked; import loading; no eligible contacts; review selection; selected-count limit; matching; matches; no matches; rate limit; network failure; opt-out confirmation.
- Account switch, app background/foreground, Android back, keyboard visible, narrow viewport, large text, light/dark, high contrast and reduced motion.

## 6. Accessibility, responsive and performance requirements

- 48dp minimum primary touch targets; logical focus order; accessible names, hints and busy/disabled/selected states.
- Do not rely on color or glow to convey privacy, selection, presence or errors.
- Text scaling without clipped ID digits or overlapping action rows; long names ellipsize safely.
- Keyboard does not cover the active input or submit action; support paste and hardware keyboard navigation on web.
- Test narrow Android phones (including 360px class), 390×844 reference, large phones, tablet/foldable widths and web where supported.
- Use FlatList/virtualization for unbounded member results; avoid rendering an unbounded contact list in a ScrollView.
- No repeated avatar resolution or presence subscriptions per row; debounce text search and cancel/invalidate stale requests.
- Avoid logging phone numbers, full IDs, contact names, QR payloads, access tokens or raw profile data.

## 7. Security and service-contract gates

- Exact ID search must remain exact ten-digit lookup; do not use partial numeric search or enumerate ID ranges.
- Preserve owner-only `get_my_zannychat_id()`, exact `lookup_public_profile_by_zannychat_id(text)`, profile visibility, contacts-only shared-conversation checks, bidirectional blocks and people-search rate limiting.
- Preserve HMAC secret requirements, E.164 validation, verified-phone enrollment, batch limits, persistent quotas and no-store behavior.
- Camera permission only after an explicit scan action; no camera access in the hub.
- QR data is an identifier only. Never embed auth UUID as a new format, session tokens, recovery tokens or signed media URLs.
- Conversation creation only through the existing authenticated backend endpoint.
- No database migration or backend change is justified by this UI slice unless tests expose a concrete contract defect.

## 8. Acceptance matrix

| Area | Required evidence |
|---|---|
| ID lookup | 10 digits only, leading zero preserved, exact match, no partial search, self/private/blocked/no-match behavior |
| QR | numeric and legacy UUID payloads, permission denial/recovery, duplicate scan guard, malformed QR, two-account real-device scan |
| Phone contacts | no permission until user action, explicit selection, verified-phone gate, 100-number cap, no raw-number persistence/logging |
| Authorization | visibility and block checks at lookup and backend conversation creation |
| Navigation | New Chat → Screen 07 → ID/QR/phone/name directory; existing Profile QR and deep links remain valid |
| Visual | all theme moods, light/dark, high contrast, custom palettes, compact and large widths |
| Accessibility | screen reader, focus, text scaling, target size, reduced motion |
| Reliability | offline/retry, rate limit, stale request, blur/unmount, account switch, duplicate taps |
| Quality | frontend unit/contract suite, Android compile/export, iOS prebuild/CallKit source check, web export, dependency and bundle-exposure audits |
| Release | preview verified separately from production; production deployment only after checks; physical-device acceptance explicitly recorded |

## 9. Explicit non-goals

- No new primary navigation tab.
- No new call-history keypad or replacement of Screen 06.
- No custom numeric keypad on Screen 07.
- No automatic upload or background matching of the address book.
- No public list of all members or partial ID enumeration.
- No new paid SDK, third-party directory, external SMS provider or paid hosting.
- No direct client-side database writes for conversation membership.
- No claim of real-device acceptance from source tests or a web preview.


## 10. Initial implementation slice (PR #465)

- Added `DiscoverConnectScreen` as a root-stack route and made New Chat's discovery entry point lead to it.
- Added exact ten-digit ID lookup, paste-friendly digit filtering, leading-zero-safe string handling, neutral no-visible-result copy, authenticated-session gating and a guarded Message action through `createConversation`.
- Added a native share-sheet action for the current user's ID and retained the existing QR, phone-contact and name-directory routes.
- QR scan and deep-link resolution now stop at a profile confirmation card; the user explicitly chooses whether to start a conversation. Numeric IDs and legacy UUID QR links remain accepted. Focus cleanup stops camera preview, clears the scanned profile and invalidates stale async work.
- Phone matching is disabled until the account phone is verified. Empty states now distinguish not-yet-searched from a completed no-match result; match retry is contextual; result rows use the shared Avatar component; duplicate/stale conversation starts are guarded.
- Added Screen 07, phone discovery and QR contract tests. No backend code, schema migration, new dependency or production setting was changed.

**Still required before merge:** green checks on the final PR head, successful Vercel preview build, source review, and confirmation that existing navigation/QR deep links remain intact. **Still required before release acceptance:** physical Android/iOS camera and QR testing, two-account ID/QR conversation checks, screen-reader/text-scaling checks and responsive visual review across themes.
