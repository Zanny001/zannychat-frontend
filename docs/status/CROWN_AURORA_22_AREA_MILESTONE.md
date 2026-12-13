# ZannyChat Status — Crown Aurora 22-Area Milestone

**Status:** Active implementation milestone  
**Baseline:** `main` at kickoff; implementation branch `feat/status-crown-aurora-22-area`  
**Product direction:** Crown Aurora — midnight navy, restrained violet/cyan aurora, selective crown gold, Manrope/Space Grotesk, responsive iOS/Android layouts.

## Product promise

A complete social storytelling ecosystem in which creators can publish confidently and viewers can discover, watch, react, reply, manage their experience, and trust the privacy and reliability of every interaction.

This is a product scope, not a requirement to create 22 separate navigation routes. Consolidate related states into coherent flows.

## 22 experience areas

1. Status Home & Discovery — My Status, unseen/recent/viewed grouping, search, filters, timestamps, loading/empty/offline states.
2. Story Viewer — full-screen photo/video/text playback, segmented progress, tap navigation, hold-to-pause, swipe/close, next-story flow, media preloading and resume.
3. Status Creation Studio — camera/gallery/text, caption, preview, safe media editing, drafts, publishing progress and truthful success/failure.
4. Privacy & Audience — contacts, excluded contacts, selected contacts, audience preview and clear scope/expiry explanations.
5. My Status & Insights — own story sequence, viewer receipts, reactions/replies, per-item actions and deletion.
6. Archive & Highlights — private archive, calendar/grid, curated profile Highlights and explicit retention/deletion controls.
7. Reactions & Replies — throttled reactions, paginated replies, conversation handoff, permission-aware sharing and mentions.
8. Status Settings — media/data preferences, playback, muted contacts and theme-aware controls.
9. End-to-End Experience — reliable lifecycle from draft through publish, viewing, expiry, deletion and cleanup.
10. AI Studio — optional caption assistance, tone rewrites, translation, smart layouts and enhancement; explicit consent, provider disclosure and graceful no-AI fallback.
11. Advanced Video Editor — trim/split/reorder, captions, overlays, voiceover, speed and preview; staged delivery and device-performance constraints.
12. Status Discovery & Communities — separately permissioned public creator content, category discovery and ranking; never expose private contact statuses.
13. Close Friends & Custom Circles — reusable audience groups, membership preview and server-enforced recipient eligibility.
14. Scheduling & Draft Manager — durable drafts, schedule/calendar, edit/cancel, retry and timezone clarity.
15. Collaboration — owner-controlled shared stories, invitation/acceptance, contributor attribution, revocation and moderation.
16. Business & Creator Status — business profile integration, product/service showcases, enquiry actions and measured creator insights.
17. Reliability & Recovery — resumable/retryable uploads where supported, queue states, idempotent publishing, draft recovery and media optimisation.
18. Safety & Moderation — report, block, mute, content warnings, abuse controls, moderation review and appeal.
19. Accessibility & Inclusive Storytelling — screen readers, scalable text, contrast, captions, reduced motion, focus and touch targets.
20. Advanced Notifications — preference controls, quiet hours, grouping, favourites and frequency limits.
21. Privacy Transparency Centre — per-status audience explanation, view-receipt explanation, data/retention/deletion clarity and honest screenshot limitations.
22. Global & Multilingual Experience — locale-aware dates, translation on demand, language support and RTL layouts.

## Viewer experience is a first-class workstream

The viewer is not a single screen. It includes:
- Entry from Updates, contact profile and permitted discovery surfaces.
- Immersive photo, video and text viewers.
- Progress, pause/resume, tap/hold/swipe gestures and accessible alternatives.
- Reliable preloading, media retry and expiry-aware navigation.
- Quick reactions, expanded reactions and private reply handoff.
- Owner profile and permitted public discovery.
- Mute, report, block and content-warning actions.
- Viewer preferences, seen/unseen state and resume position.
- Data saver, captions, translation, reduced motion and screen-reader support.

Do not let optional overlays obscure story content. Gesture actions must have accessible button alternatives. Do not claim screenshot prevention.

## Existing frontend foundation to preserve

The current `src/screens/StatusUpdatesScreen.js` and `src/services/statusUpdates.js` already implement substantial functionality:
- Text, image and video status publishing.
- Contact, excluded-contact and selected-contact audiences.
- Per-account local drafts and selected audience persistence.
- Status grouping, search/filtering, seen/unseen markers and realtime refresh.
- Viewer pause/resume, progress, auto-advance/navigation and expiry-aware close.
- Signed private media URL refresh and retry paths.
- Reactions, paginated replies and conversation reply flow.
- Mute/exclusion controls, audience eligibility and fail-closed privacy loading.
- Own-status view counts and media cleanup.
- Status duration preferences.

Existing supporting utilities/tests include status audience, grouping, navigation, progress, expiry, seen state, draft storage, media recovery/path safety, privacy loading, reaction interaction, realtime, reply pagination and visibility. Extend these rather than duplicating them.

## Delivery sequence

### Gate 0 — Audit and architecture
- Inventory current screen states, navigation entry points, service APIs, migrations, RLS policies, tests and production behavior.
- Map every requirement to existing implementation, gap, owner and acceptance test.
- Establish viewer/creator component boundaries and shared design tokens.
- Do not change production data or apply migrations during audit.

### Gate 1 — Core viewer and home polish
- Improve Status home and viewer with Crown Aurora design system.
- Add missing viewer controls and accessible alternatives.
- Preserve current status APIs, audience rules, expiry and receipts.
- Add focused unit/contract tests and device verification.

### Gate 2 — Creation and lifecycle
- Improve creation studio, media preview, upload state, drafts, retries and truthful confirmation.
- Add staged video editing capabilities only where supported by stable libraries/device performance.
- Preserve current file limits and server validations unless separately justified and tested.

### Gate 3 — Privacy, safety and memory
- Extend custom circles, archive/Highlights and sharing permissions only with server-side enforcement.
- Add moderation/reporting and privacy transparency.
- Retention and deletion semantics must be explicit and tested end-to-end.

### Gate 4 — Growth and intelligence
- Public discovery, business/creator surfaces, collaboration, scheduling, AI and multilingual features.
- Require moderation, consent, abuse prevention, quotas, observability and graceful provider failure before release.

## Non-negotiable engineering rules

- Preserve all existing status functionality and backward compatibility.
- Server-side RLS/authorization is the security boundary; client filters are defense in depth only.
- Private media stays in private storage with short-lived signed URLs.
- Audience checks must cover status rows, media, view receipts, reactions, replies, sharing and every new derived surface.
- Expiry must be server-enforced and consistently applied to every read/action.
- No fabricated viewer counts, fake publish success, decorative dead controls or placeholder features.
- No public discovery of private/contact-only content.
- Avoid expensive full-screen video preloading; bound concurrency and release media resources.
- Respect reduced motion, accessibility, low-memory devices and poor networks.
- No production migrations or destructive data changes without migration tests, review and explicit rollout plan.

## Acceptance and release gates

- Frontend unit/contract tests for every changed flow.
- Backend authorization and migration tests for every new capability.
- Android and iOS device verification, including low-end Android.
- Light/dark themes, safe areas, keyboard, accessibility, offline and slow-network states.
- Two-account tests for contacts, excluded contacts, selected audiences, blocks, mutes, receipts, reactions and replies.
- Upload interruption/retry, duplicate-submit, expired-media and deletion-cleanup tests.
- Performance checks for story transition latency, memory, media decoding and list virtualization.
- Clean CI, preview validation, production smoke test and post-deploy monitoring.
- Merge only verified changes into `main`; keep the milestone branch focused and checkpointed.

## Kickoff audit findings

- Frontend `main` contains a mature single-screen Status implementation and extensive status-specific utilities/tests.
- Backend `main` contains migrations for text/media/video statuses, view receipts, reactions, replies, realtime, mutes, selected audiences, exclusions and server-enforced expiry.
- Therefore the milestone is an extension and redesign of a real feature, not a greenfield replacement.
- Exact gaps, route ownership and schema/API requirements must be confirmed by completing Gate 0 before feature code or migrations are introduced.

## Detailed current viewer and creator baseline audit

### Existing viewer behavior
- Viewer currently opens as a React Native `Modal` from the single `StatusUpdatesScreen`.
- It supports image/video/text content, automatic progression, a single progress indicator, pause/resume, expiry-aware close, explicit Previous/Next buttons, retry for unavailable media, local per-kind display-duration preferences, reaction buttons and private replies.
- Owner view count/reply display exists.
- Video playback uses `expo-video` and reports asynchronous playback errors.
- View receipts are idempotent upserts and are recorded when the item opens.
- The current viewer is not yet the proposed immersive Crown Aurora experience: no verified segmented per-item progress UI, profile/time header, gesture-driven tap zones/swipe navigation, viewer profile sheet, public creator discovery, translation/captions controls, contextual More menu, or dedicated viewer settings surface were found in the inspected viewer render.
- These missing items are targets for the viewer workstream, not assumptions that the existing implementation is absent in all supporting utilities.

### Existing creator and home behavior
- The current home screen is titled “Stories” and already includes contact story rings, a My Status entry, search, All/Unseen/Photos/Videos/Text filters, an inline text/photo/video composer, audience selection (contacts/selected/only-me), selected contact management, privacy exclusions, a contact-media “Discover” shelf, recent status cards, muted accounts and own-status deletion.
- The current “Discover” shelf is populated from active non-own contact image/video statuses. It is not public creator discovery and must not be re-labelled or treated as such.
- Text drafts are saved per account on device; the current helper copy explicitly notes selected media is not saved in drafts.
- Existing media publishing accepts photos up to 10 MiB and video up to 50 MiB; supported video MIME types are MP4 and QuickTime MOV. Picker export uses H.264 720p.
- Supported status lifetimes are 6, 12, 24 and 48 hours. The default is 24 hours; do not assume a universal 24-hour cap. UI, service and server policy must remain aligned.

### Immediate Gate 0 implementation tasks
1. Split the current monolithic screen responsibilities into focused, testable viewer/home/composer/insights/privacy components without changing existing service semantics.
2. Establish Crown Aurora design tokens using the existing theme system; avoid hard-coded colours where theme tokens can express the same design.
3. Design viewer layout and gesture state machine, including accessible button alternatives, touch zones, back handling, pause-on-hold, media recovery and expiry boundaries.
4. Verify the existing viewer data contracts and receipts/reaction/reply APIs before adding viewer-specific features.
5. Add contract tests before refactoring; preserve account-switch cleanup and request race protections.
6. Inventory native/web differences and available Expo libraries before choosing editor, animation, haptics, captions or AI dependencies.

## Navigation, theme and dependency reuse audit

- Status is already mounted as the `Updates` tab and `StatusUpdates` root-stack route in `src/navigation/AppNavigator.js`. Keep both entry points and their deep-link/navigation behavior intact.
- The existing design system already contains the `royalNeon` / “Crown Aurora” mood as the default theme, with midnight ink, violet signal, cyan thread and restrained gold. Reuse the existing semantic theme tokens and light-mode resolution rather than hardcoding a second palette.
- Manrope and Space Grotesk font packages are already installed.
- Existing dependencies include Expo Camera, Image Picker, Video, Blur, Media Library, Sharing, Contacts, Notifications, React Native Gesture Handler, Reanimated, SVG and safe-area support.
- Do not add duplicate gesture, animation, camera, media or typography dependencies. Audit exact APIs and native/web compatibility before changing configuration or adding any package.
- `Header` and `GlassCard` already provide theme-aware blur/tinted surfaces and should be reused selectively; avoid stacking expensive blur surfaces over full-screen video.
- Existing UI uses Expo Video and already has error recovery. New viewer work should preserve the video player's lifecycle and avoid unnecessary player recreation.

## First implementation slice — planned

The first runtime-code slice is deliberately focused:
1. Extract a dedicated `StatusStoryViewer` from the current screen modal while preserving existing service calls and lifecycle semantics.
2. Introduce Crown Aurora immersive layout: author/time header, segmented sequence progress, edge tap zones, accessible Previous/Next alternatives, pause/resume, bottom reactions/reply, and a contextual actions sheet.
3. Add safe gesture handling for tap zones, press-and-hold pause and vertical dismissal, with reduced-motion and screen-reader alternatives.
4. Preserve media retry, signed URL refresh, expiry closure, own-status insights/replies, reaction idempotency and account-switch cleanup.
5. Add viewer contract tests for all controls and regression cases before merging.
6. Keep the new component behind the existing `StatusUpdatesScreen` route so navigation and deep links remain unchanged.

## Runtime implementation checkpoint — immersive viewer slice

Commit: `f3700c60819b7ca31befb67d6c7263bc8f937352`

Updated the existing Status viewer modal in `StatusUpdatesScreen.js` on the milestone branch:
- Crown Aurora dark immersive canvas with profile/author and expiry context.
- Per-story segmented progress presentation for the active author's sequence.
- Full-height image presentation and centered text-story card.
- Accessible previous/next touch zones with press-and-hold pause behavior and explicit pause/resume control.
- Existing media retry, save-to-library, reaction, private reply, own-status reply list, display-duration preference and expiry close paths retained.
- Reused existing Expo Video player, theme spacing/typography, Ionicons and current status service callbacks; no new dependencies.

Preview deployment was observed in BUILDING state at checkpoint time. The Vercel preview integration check was successful; frontend quality checks had not yet returned a completed result. Do not merge this runtime change until the full frontend workflow and preview smoke/device verification pass.

### Known remaining viewer work
- Validate the viewer on physical Android and iOS, plus web if supported by this screen.
- Confirm tap zones, pause semantics, keyboard/back behavior and reduced-motion/screen-reader behavior.
- Validate text, image, video, failed media, expired media, multi-item sequences, own status and account switching.
- Add explicit viewer action sheet and user-configurable viewer preferences only after their permission/API contracts are verified.
- Consider extraction into a dedicated component after contract coverage is in place; avoid risky simultaneous component extraction and visual refactor.


### Runtime checkpoint — viewer hardening and action access (2026-12-11)

Latest frontend milestone commits:
- `b20d0e359b5471733d2b156282d13f26aab92ce6` — viewer modal/accessibility/touch-target correction.
- `1281e88f23c53c1f4aa2863f063a65d4a3b344e1` — viewer contract coverage for progress, navigation, recovery, replies, pause and duration controls.
- `39a17ac0ba1acba1d61047043683b617e240eb04` — existing account mute action surfaced in the immersive viewer.
- `54f789f972e034e56d9f8e4a7ebf03a491560ac5` — contract coverage for the viewer mute action.

The viewer uses the existing confirmation-based mute service; no new moderation/report API is implied. The PR remains a draft. CI was triggered for the latest head; all required jobs must complete successfully before promotion. Physical-device verification remains outstanding.

### Release boundary — features not yet implemented

The following areas remain product requirements, not shipped capabilities: archive and Highlights persistence, custom audience circles, scheduled publishing, collaboration, public creator discovery, business/creator publishing, status reporting and moderation workflows, translation/caption artifacts, AI-assisted creation, and dedicated notification/privacy transparency experiences. These require explicit backend contracts, authorization and retention rules, UI implementation, automated regression coverage and device verification. Public discovery must be opt-in and must never query or expose private contact-only statuses.


### Runtime checkpoint — touch-pause state preservation (2026-12-11)

- `b0b9cb8d7d83d27d6e4a5ce5ca6af338385698b8` preserves the viewer's pre-touch pause state when the user touches a previous/next navigation zone. This prevents touch navigation from unconditionally clearing an intentional manual pause.
- `cdb98eee305e6699e6e6f287d7ae6aa7791d5bc5` adds a contract test for the pause-state restoration behavior.
- The prior viewer implementation checkpoint `54f789f972e034e56d9f8e4a7ebf03a491560ac5` has successful completed client/quality workflow runs. The new touch-pause commits have not yet received a complete unit/native CI result; the current Vercel preview is queued.
- No production deployment or database migration was made. PR #416 remains draft and unmerged.
- Next checkpoint: complete the latest preview build and run the frontend test/audit matrix; then continue Gate 1 viewer hardening and Gate 2 creation/lifecycle. Backend PR #347 remains a documentation-only contract and must receive real additive, tested backend capabilities before the full milestone can be considered complete.


### Runtime checkpoint — viewer request isolation and Status reporting (2026-12-11)

- `d6dd7e423e95993c81df1ef94336f34b91fb2e0c` adds request-generation isolation for asynchronous own-status reply and profile-name loading. A stale response cannot replace the reply panel for a newer story; close and account changes invalidate pending viewer requests.
- `25a35b12f8ea0543c2420e3a72ef0cad86e8aa40` adds a regression contract test for stale own-status replies.
- `9254c60a0e6b13cde57e6ef2861ca0ef551f82ce` updates the auto-advance contract test to assert request invalidation when the final story closes.
- `64bebd45a82447e97fc4c757f06d094b18f6a41f` and `2d1927e70744a834c6fe17a4b4a18416ad09f749` extend the existing safety report API wrapper and add a confirmed Report Status action to the viewer. The UI truthfully states that reports are received for review, not that the content is automatically removed.
- `55cd972236980f57d10483b30e7f7cfd3b2a0e24` adds a contract test for the report action.
- The previous frontend workflow exposed one outdated auto-advance source assertion after the close path was hardened; it was updated in `9254c60`. The latest head has fresh CI runs queued. Preview deployment and device verification remain outstanding.


### Runtime checkpoint — custom audience circle studio (2026-12-11)

- The Status privacy modal now supports private named circles, create/delete, member editing and circle selection for selected-contact Status publishing.
- Frontend services list/create/rename/delete circles, load members, and use the validated `replace_status_audience_circle_members` RPC. Publishing resolves selected circle members immediately before creating the status, deduplicates them with directly selected contacts, and writes the existing per-status recipient snapshot.
- Circle-only audience publishing is supported; an empty circle cannot publish a selected-contact status. Photos, videos and text all use the same recipient expansion and validation.
- Account changes clear circle data, member edits and selected circle IDs. Deleting a circle does not change audiences of statuses already published.
- The UI keeps circles owner-only. Membership management is bounded to 100 and server-validated against conversation contact relationships and bidirectional blocks. Existing Status visibility remains authoritative for expiry and exclusions.
- New frontend contract tests cover circle management and selected-circle publishing; the latest full CI and preview checks for these new circle changes are pending.
- Backend migration `20261211102000_status_audience_circles.sql` has not been applied to production. Do not enable this feature on production until the migration workflow succeeds.


### Runtime checkpoint — scheduled publishing and circle-aware audience (2026-12-11)

- The composer supports scheduling text, photo and video Statuses. It collects device-local date/time, sends the validated audience snapshot to the authenticated backend, uploads media to the private Status bucket and confirms upload before the scheduled row can be published.
- A scheduled queue manager lists pending/expired scheduled statuses and supports cancellation. Scheduled content remains hidden until the worker publishes it; unready media cannot be published.
- Circle-only selected-contact audiences work for immediate and scheduled text/photo/video statuses. Circle members are expanded and deduplicated with direct contact selections; the backend revalidates recipients.
- Scheduled queue state and custom-circle state are cleared when the signed-in account changes.
- Frontend quality, unit/contract tests, web/Android exports, release/contract/integrity checks, bundle-exposure audit, and the advanced client-quality checks passed on the latest verified frontend checkpoint `801080e`.
- Backend quality passed on the latest scheduled-status checkpoint. Vercel preview deployment remains separate from production; no production deployment or migration has been performed.
- Scheduling remains disabled on production until the six ordered Status migrations are applied through the new guarded workflow and `STATUS_SCHEDULING_ENABLED=true` is deliberately configured.
- Remaining milestone work is substantial: archive/Highlights, public discovery with explicit opt-in, collaboration, creator/business publishing, AI/video editing, translations, notification preferences/delivery, privacy transparency and full physical-device accessibility/reliability validation.


### Runtime checkpoint — private archive, Highlights and multilingual AI Studio (2026-12-11)

- The private archive migration adds a separate non-public status-archive bucket and owner-private archive/Highlight records in the private schema. The records are not exposed to authenticated clients; the backend service role is the only executor for the archive RPCs.
- The archive endpoint copies expired media into the archive bucket before finalizing/removing the expired live Status row. It validates the owner/status media key, signs media URLs for five minutes, retries source-media cleanup, and bounds archive work to ten items per batch and ten batches per request.
- Archive UI supports listing, safe media preview for photo/video/text, signed-link refresh, local save, private Highlight creation (up to 20 statuses, title up to 32 characters), and confirmed deletion. Highlights are private; no public profile sharing is implemented.
- The backend retention worker removes archive and leftover source media after 365 days. The existing account-deletion storage worker now also includes status-archive, so deleted accounts do not leave archived media behind.
- Highlight creation locks the owner row before checking the per-owner 20-Highlight cap, preventing concurrent requests from exceeding the limit.
- The archive route, migration, worker and account-deletion bucket list have focused regression tests. Archive and scheduling UI remain feature-gated until their migrations are applied through the guarded production workflow and their Render/Vercel flags are deliberately configured.
- Story text translation is user-triggered, explicitly discloses that the text is sent to ZannyChat's AI provider, offers English, Hausa, Yoruba, Igbo, French, Arabic, Spanish, Portuguese, Swahili and Chinese, and preserves the original text. A request-generation guard prevents a late translation from appearing on a different story.
- The optional composer AI Studio offers natural, warm, playful, professional and concise caption rewrites. It requires a separate user confirmation, returns suggestions only, and never publishes or replaces the user's caption unless the user chooses a suggestion. The backend uses the existing authenticated AI limiter, bounds input/output, and treats caption text as untrusted source content rather than instructions.
- Latest frontend quality workflow passed on checkpoint 49d5486; latest backend quality workflow passed on checkpoint 36d03f5. These checks cover the archive, account-deletion cleanup, translation and AI caption changes.
- Production migrations remain unapplied. The guarded workflow now expects six migrations: 20261211095000, 20261211100000, 20261211101000, 20261211102000, 20261211103000, and 20261211104000. The preview workflow has not yet been run from main.
- Vercel did not yet report a preview deployment for the latest frontend checkpoint; physical Android/iOS, screen-reader, reduced-motion and end-to-end archive/AI verification remain outstanding.


### Runtime checkpoint — per-status privacy transparency and durable media drafts (2026-12-11)

- The privacy centre can now be opened directly from an owned story in the viewer. It explains that story's saved audience mode and actual expiry time, and clarifies that selected-contact recipients are a publish-time snapshot rather than a live circle membership lookup.
- The composer now copies selected native photo/video media into a private account-specific app document directory, saves only the local media metadata in the matching account's draft record, and restores it only if the file still exists. Text, audience, expiry and selected recipients remain account-scoped.
- Media replacement/removal, successful publishing and confirmed draft discard clean up the corresponding copied file. Async media copy, save and discard callbacks are guarded against account switches; unsupported storage paths fail closed and the app explains when media could not be persisted.
- Draft storage remains backward-compatible with existing text-only drafts. Media-only drafts are supported, and missing local media is ignored without losing recoverable text/audience fields.
- Focused tests cover account-specific storage paths, local media copy/delete boundaries, media-only draft records, screen restoration and account-switch isolation. The latest frontend quality workflow is running against the expanded implementation; do not treat the in-progress run as a pass.


### Runtime checkpoint — rollout guards, account isolation and reduced motion (2026-12-11)

- The immersive viewer now honors the operating-system reduced-motion preference: opening a story begins paused when Reduce Motion is enabled, video playback follows that pause state, and the viewer explains why automatic progression is paused. The user can still explicitly resume.
- Persistent Status media draft cleanup is included in permanent account deletion, alongside clearing the account's AsyncStorage draft. Cleanup remains scoped to the encoded account directory and reports failure through the existing account-deletion cleanup result.
- Media deletion now rejects nested and traversal-style file paths. Photo/video picker and camera callbacks re-check account identity after both the copy and any asynchronous cleanup of the previous file, preventing a late callback from attaching another account's media to the active composer.
- Custom audience circles, Status reporting and AI caption generation are now guarded by the environment flags EXPO_PUBLIC_STATUS_CIRCLES_ENABLED, EXPO_PUBLIC_STATUS_REPORTS_ENABLED and EXPO_PUBLIC_STATUS_CAPTION_AI_ENABLED. They stay hidden until their corresponding backend code and migrations are deployed. Existing archive and scheduling flags remain separate. General /ai/translate remains an existing backend endpoint and is not coupled to the new caption feature flag.
- Frontend unit, web/Android export, release, contract and integrity quality workflow passed on b2cd480. Dependency audit and production bundle-exposure audit passed. The advanced client-quality workflow has passed Android Kotlin compilation and iOS prebuild and is continuing through web export.
- Vercel preview for b2cd480 is READY at https://zannychat-g1qwbdnaq-zanny-chat.vercel.app. This is a preview deployment, not production.
- Backend PR #347 contains runtime work for report target visibility, custom circles, scheduled delivery, private archive/Highlights, retention cleanup and AI caption suggestions; backend quality passed on 2f1d6bf. Its six migrations have not been applied to production. Archive, scheduling and the newly gated circles/report/caption UI must remain disabled until backend code is deployed, the exact migration set is reviewed/applied through the main-only workflow, and matching flags are deliberately enabled.
- Still not complete: a genuine advanced video-editing/export pipeline; a separately opted-in, moderated public Status discovery/community system; explicit invitation/acceptance/revocation collaboration; verified creator/business Status publishing; Status-specific advanced notification delivery/preferences; and complete physical-device, screen-reader and end-to-end rollout verification. These are not represented as implemented by this checkpoint.
- Both PRs remain draft and unmerged. No production migration or production deployment has been performed. The next checkpoint is the advanced client-quality result, then continued implementation of the remaining areas and a full paired release gate.


## Release checkpoint — 2026-12-11 17:23 WAT

- Frontend PR: #416, branch `feat/status-crown-aurora-22-area`, head `c861af547d3f787a71bc7eb8279636765f98cd45`; open, mergeable and draft. Do not merge until the complete milestone gates pass.
- Paired backend PR: #347, branch `feat/status-crown-aurora-22-area`, head `f4c8fa19fade3eaa4c5469792cad637a04ecffaa`; open, mergeable and draft.
- GitHub Actions at these exact heads: frontend Premium Status/LIVE quality passed; backend Backend quality passed. These CI results do not replace device, two-account, accessibility or production smoke verification.
- Vercel preview for frontend head `c861af5` is READY at https://zannychat-r56ptxe2w-zanny-chat.vercel.app. Vercel also reported the free-plan daily deployment limit (>100 deployments) for later attempts; avoid repeated deployment attempts and preserve the ready preview until the quota window resets.
- Current PR implementation covers the immersive viewer, report intake, custom audience circles, scheduling, private archive/Highlights, translation, opt-in AI caption assistance, privacy transparency and account-scoped media drafts.
- Remaining product gaps: public creator discovery, collaboration, business/creator publishing, advanced video editing, advanced notification preferences, and broader locale/RTL polish. These require separate server-enforced contracts and/or native capability validation; do not expose placeholder controls.
- Release gates still outstanding: physical Android and iOS verification (including low-end Android), screen reader/reduced-motion checks, two-account privacy regression, interrupted upload/schedule/expiry/deletion tests, preview interaction validation, paired production migration review/apply, deliberate feature-flag enablement, production smoke test and post-deploy monitoring.
- Latest verified stop point: CI green at `c861af5`; ready preview available; no merge or production migration performed. Resume by closing the remaining product gaps and release gates, then merge paired changes in dependency-safe order.


## Checkpoint — viewer pause-state correction (2026-12-11)

- Corrected a subtle gesture-state regression: on long-hold, the viewer now remains paused after the finger is released. A normal tap still advances/rewinds; opening the next story resets playback according to the OS reduced-motion preference.
- Added a contract assertion covering both left and right touch-zone release callbacks.
- Commit: `2f5f5e37e1f6e77ea008c008d3155b294b40fa4a` (screen fix `147024e`, test `2f5f5e3`).
- Exact-head Premium Status/LIVE quality run `48826514057` is running; Advanced calling client checks `48826513724` are running. The immediately preceding checkpoint's quality passed, but it does not certify this correction.
- No merge, production deployment, or migration apply. Continue to preserve the PR draft state until exact-head CI and the full device/privacy/accessibility/release gates are satisfied.


## Status activity notification preferences — 2026-12-11

- Notifications settings now expose independent per-device controls for Status replies and Status reactions.
- Preference changes persist locally and sync to registered push tokens with status_replies_enabled and status_reactions_enabled fields. Older database schemas fall back safely until the paired additive migration is applied.
- Foreground banners and sounds honor each Status activity preference, shared sound preference and quiet hours. Android has dedicated privacy-conscious Status activity and silent channels.
- Tapping a Status reply/reaction notification routes into the Status Updates screen; duplicate taps are deduplicated by activity type and status ID.
- Status reply/reaction payloads intentionally carry only status ID and activity type; no private Status text, reply body or media URL is exposed in notification content.
- Exact frontend quality workflow passed at commit 55badb3c51920a4d1bdf1997e63dece5eae72686. The separate Advanced Calling client workflow remains in progress at this checkpoint.
- Physical-device push delivery, lock-screen privacy, notification permission denial, background/terminated-state routing and two-account visibility remain mandatory manual release checks.


## Public Status discovery UX — 2026-12-11

- Added an opt-in control to the Status screen. Turning it on only enables the Public audience choice; it does not publish any existing Status or change the default Contacts audience.
- Added a public discovery feed shelf with privacy-aware creator labels, image/video previews, expiry-aware viewer opening and retry/error/empty/loading states.
- Public is offered as a per-post audience only after the owner enables discovery; scheduled publishing resets to a private audience because public scheduling is not yet supported.
- Turning discovery off immediately removes Public from the composer and resets an in-progress Public draft to Contacts. Backend trigger and can_view_status remain the security boundary if a stale client tries to publish or view.
- Community foundations reuse the existing public Channels system with owner/moderator roles and post reporting. Dedicated Status-in-community posting, community onboarding and moderation queue E2E remain open.

- Public discovery opt-in is centralized in the Status privacy centre, with explicit explanation of public visibility, block/exclusion precedence and the effect of disabling discovery. The feed shelf links to that single control rather than duplicating switches.
- Public Status viewer reports are available even when the older contact-Status report rollout flag is off, so public discovery always has a report path into the existing safety/admin queue.


## Deferred schema rollout gates — 2026-12-13

The initial production Status migration rollout intentionally excludes the later collaboration and verified-publisher/community-share schemas. Their client entry points therefore remain hidden unless the matching Expo public build flags are explicitly set to `true` after the corresponding backend migrations are applied:

- `EXPO_PUBLIC_STATUS_COLLABORATION_ENABLED=true` pairs with backend `STATUS_COLLABORATION_ENABLED=true` and migration `20261212153628_status_collaboration_invites.sql`.
- `EXPO_PUBLIC_STATUS_VERIFIED_PUBLISHER_ENABLED=true` pairs with backend `STATUS_VERIFIED_PUBLISHER_ENABLED=true` and migration `20261212225742_status_verified_publisher_and_community_shares.sql`.
- `EXPO_PUBLIC_STATUS_ACTIVITY_PUSH_OUTBOX_ENABLED` is not a client feature flag; the backend-only outbox worker requires `STATUS_ACTIVITY_PUSH_OUTBOX_ENABLED=true` after migration `20261212231517_status_activity_push_outbox.sql`.

Absent flags default to disabled. The ordinary Status feed remains available without issuing collaboration permission RPCs. Do not enable the client or server flags before the paired migration and production smoke checks.


Public discovery must be enabled together with Status reporting: set both `EXPO_PUBLIC_STATUS_PUBLIC_DISCOVERY_ENABLED=true` and `EXPO_PUBLIC_STATUS_REPORTS_ENABLED=true`. The backend requires both `STATUS_PUBLIC_DISCOVERY_ENABLED=true` and `STATUS_REPORTS_ENABLED=true` before mounting the public discovery API. This keeps every public Status discoverable through the safety reporting path.


## Status notification preference rollout flags

- Keep `EXPO_PUBLIC_STATUS_ACTIVITY_NOTIFICATIONS_ENABLED` disabled until migration `20261211105000_status_activity_push_notifications.sql` is applied; this controls Status replies/reactions settings and whether the client writes their new `push_tokens` columns.
- Keep `EXPO_PUBLIC_STATUS_COLLABORATION_ENABLED` disabled until migration `20261212153628_status_collaboration_invites.sql` is applied; this controls collaboration invite settings and their server-side preference column.
- These flags are separate from local preference storage, so existing device preferences remain preserved while the schema-backed controls are hidden.
