# ZannyChat Crown Aurora — Premium Communication Experience

**Status:** Design baseline and implementation contract; not evidence of implementation or production acceptance.  
**Date:** 2026-12-13  
**Target:** `Zanny001/zannychat-frontend` with paired backend work only where an audited service contract requires it.  
**Scope:** Chat, private audio, group audio, private video, group video, and the transitions joining them.

## 1. Product ambition

ZannyChat is not being designed to imitate an incumbent messenger. Global products are research references, not a ceiling. The goal is a distinctive, internationally competitive communication experience with exceptional craft, clarity, trust, accessibility, reliability and performance. Novelty is valuable only when it improves a real user outcome.

The design is an evolution of ZannyChat's existing identity—not a replacement of it. Preserve the Signal & Thread semantic model (`signal` = the current user's voice and primary action; `thread` = the other participant's voice/presence), Crown Aurora as the default Royal Neon mood, all nine built-in moods, custom palettes, Manrope, Space Grotesk, the Knot signature mark, theme-aware components, high-contrast support, text scaling and reduced-motion behavior. Screens must consume semantic theme tokens; never hard-code a single palette into reusable communication UI.

The earlier 390 × 844 frame is a reference viewport, not a product limit. Design and verify narrow and large phones, tablets, foldables, desktop/web where the platform supports the capability, orientation changes and system insets.

## 2. Governing product constraints

- Preserve the six primary destinations: Chats, Calls, LIVE, Updates, Channels/Explore and Profile.
- Preserve real Supabase, backend, realtime, media and LiveKit behavior. No fake data, decorative controls, simulated connection success or misleading security claims.
- Reconcile main, merged PRs, open PRs, services, migrations, RLS, storage and production before changing an existing flow.
- Do not duplicate or replace the existing direct-call and group-call engines. The current frontend uses Supabase `call_sessions`, backend call notification/reconciliation, native call integration, LiveKit group rooms, and call-quality telemetry. Verify each integration before changing it.
- Existing support/messaging PR #410 and call-quality PR #408 are merged. Call-history crash PR #371, web call layout PR #370 and account-switch safety PR #369 are merged; preserve their fixes and add regression coverage rather than reintroducing old defects.
- Current unrelated draft work must remain isolated: frontend PR #416 (Status) and backend PR #347 (Status) are not part of this communication branch. Do not merge, retarget, rewrite, or deploy those branches as part of this milestone.
- No production database migration, feature-flag activation or production configuration change without explicit approval and a verified migration/deployment plan.
- Prefer existing/free-tier infrastructure and preserve the previously stated near-zero budget. Do not add paid SDKs, services or licenses without disclosure and approval.
- No E2EE claim unless an independently reviewed end-to-end encryption protocol and full key lifecycle have actually shipped. Transport encryption, RLS and private storage are not E2EE.

## 3. Experience architecture

### 3.1 Chat

**Primary structure**
- Conversation identity header with back navigation, avatar/name, presence, audio/video actions and contextual menu.
- Message timeline with stable chronology, date separators, unread boundary, pagination, replies, edits, reactions, pins, forwards, delivery/read details and rich media.
- Composer with expandable text, emoji, attachment, camera, voice recording, reply/edit context and send state.
- Contextual message actions that are permission-aware and accessible.

**Media and composition**
- Gallery, camera, document, contact and location entry points only where supported by the existing service contract.
- Preview before send; validate type/size; show upload progress, cancellation, retry and permanent failure explanations.
- Voice note recording with permission checks, hold/lock/cancel semantics, waveform, playback, seek and speed controls where supported.
- Preserve existing 25 MiB chat attachment limit unless backend policy is deliberately changed and jointly verified.

**Required states**
- Initial load, populated, empty, paginating, refreshing, offline, reconnecting, typing, recording, sending, queued, upload progress, retryable failure, permanent failure, search, selected messages, muted, archived, permission denied and account-switch cleanup.

### 3.2 Private audio

**Incoming:** full-screen and notification/OS-call surfaces, caller identity, audio-call label, accept/decline, optional supported reply action, expiry and permission-safe behavior. Microphone capture must not begin before answer.

**Outgoing:** preparing, calling, ringing, connecting, active, reconnecting, ended, declined, missed, cancelled and failed. Display a connected timer only after the authoritative call/media connection state confirms connection.

**Active:** participant identity, speaking/activity feedback, elapsed time, connection quality, mute, earpiece/speaker, Bluetooth/audio route selection where supported, more actions, minimize/restore and end. Every control must reflect the real device/media state.

### 3.3 Group audio

- Room identity/title, participant count and connection state.
- Active-speaker stage with a clear accessible speaking indicator.
- Adaptive participant roster with host/moderator roles, mute and connection states.
- Invite, participant list, raise hand, reactions and permission-scoped moderation.
- Host actions (approve, mute, remove, lock, assign moderator, end room) only when the backend authorizes them; destructive actions require confirmation.
- Joining, waiting, connected, reconnecting, disconnected, empty/ended and error states.

### 3.4 Private video

- Remote video is the primary visual surface; controls must never obscure faces unnecessarily.
- Self-view tile, movable only where platform behavior is stable and accessible.
- Camera on/off, front/rear switching, microphone, audio routing, more, minimize/restore and end.
- Camera/microphone permission recovery, remote-camera-off, local-camera-off, waiting-for-video, network degradation, reconnecting, renderer failure and ended states.
- A video renderer interruption must not destroy a healthy audio/call session or strand the user on a blank screen.

### 3.5 Group video

- Adaptive layouts for small and large participant counts; gallery, active speaker, pinned participant and supported presentation/screen-share modes.
- Self-view, participant identity, speaking/mute/camera/network states.
- Host/moderator and participant controls governed by backend permissions.
- Screen sharing only if the provider, native/web platform, consent, privacy and security behavior are verified; otherwise do not expose a decorative action.
- Explicit joining, waiting, connected, reconnecting, participant-left, camera-off, renderer-failure, room-ended and retry states.

## 4. Unified cross-experience behavior

- Chat-to-audio/video and group-chat-to-group-call transitions preserve origin context and prevent duplicate sessions.
- Minimized calls persist as a single call mini-player only while a real session is active; tapping restores that same session.
- Navigation away, Android hardware back, app background/foreground, screen lock, orientation, OS interruption, audio-device changes and account switching must have explicit lifecycle behavior.
- Incoming-call collision behavior must be deliberate and consistent with native Telecom/CallKit and backend state.
- Reconnect logic must distinguish signaling, media transport, participant and renderer states. Do not report "connected" from a UI timer or optimistic assumption.
- Call end/decline/missed/failed outcomes reconcile with backend and native call state; stale callbacks cannot mutate a newer call or a different signed-in account.

## 5. Visual and interaction principles

- Use the existing semantic theme engine, mood system, typography and shared glass/surface components. Glass is optional material, never a readability dependency; use solid fallback on older Android devices.
- Establish one clear focal point per screen. Use glow, blur, gradients and crown gold with restraint; luxury comes from hierarchy, proportion, detail and consistency—not visual noise.
- Keep text legible over media with scrims/surfaces. Preserve contrast in every mood and in light/dark/high-contrast modes.
- Use the existing 4pt spacing rhythm, shared radii/layout tokens, safe-area insets and platform-native behavior. The master blueprint's 44pt minimum target (or equivalent hit-slop) is the baseline; use 48dp on Android where practical.
- Respect font scaling, TalkBack/VoiceOver, keyboard/focus behavior, reduced motion, low-power devices and Android 10/11 solid-surface fallbacks.
- Motion is purposeful, interruptible and non-blocking. Animate transform/opacity where possible; do not put expensive blur/particle effects on real-time media surfaces.
- Design sound and haptic feedback as optional, user-controlled, accessible feedback—not as mandatory decoration. Respect OS mute, notification and quiet-hour settings.

## 6. Security, privacy and trust

- No call media permission before the user explicitly joins/answers.
- Never expose private attachment URLs, participant identifiers or call tokens in logs, analytics, notifications or public surfaces.
- Validate group membership, host/moderator privileges, participant admission and removal on the server; UI visibility is not authorization.
- Verify RLS, backend ownership, signed media URL expiry, account-switch isolation and two-account access denial.
- Provide block/report controls where appropriate and preserve safety escalation pathways.
- Do not label calls "end-to-end encrypted" unless true E2EE is implemented and independently reviewed. Use precise transport/security language.

## 7. Implementation workstreams and sequence

1. **Baseline and architecture audit:** refresh main SHA, open PRs, source map, screen/route inventory, chat service/hooks, call state machine, native call lifecycle, LiveKit group room lifecycle, backend routes/workers, Supabase tables/RLS/storage, workflows and production status.
2. **Design-system extension:** document communication-specific semantic tokens, type/spacing/motion patterns and reusable components without breaking moods/custom palettes.
3. **Chat vertical slice:** refine conversation hierarchy/composer/message actions/media/voice-note states while preserving existing send, retry, receipts, outbox, attachment, privacy and account isolation contracts.
4. **Private audio vertical slice:** incoming/outgoing/active/reconnect/end lifecycle, device routing, native surfaces and call history.
5. **Group audio vertical slice:** room join/leave, roster, active speaker, host controls, invite and recovery.
6. **Private video vertical slice:** renderer, self-view, camera/audio controls, PiP/minimize and lifecycle recovery.
7. **Group video vertical slice:** adaptive layout, pin/speaker focus, participant management and supported presentation features.
8. **Unified transitions:** mini-player, navigation, call collisions, background/foreground and origin restoration.
9. **Polish and verification:** accessibility, responsive/device matrix, performance, weak-network, privacy/two-account, regression and production smoke tests.
10. **Release:** update the delivery register and design spec with exact evidence; open reviewed PR(s), require exact-head CI and merge cleanly to main. Production deployment is a separate verified gate.

Work in vertical slices and parallelize independent audit/documentation/test preparation where safe. Do not create overlapping edits to the same call/chat files or start a second call engine.

## 8. Acceptance matrix

A slice is accepted only when all applicable checks pass:

| Gate | Required evidence |
|---|---|
| Visual | Real screen rendering in dark/light, every supported mood, narrow/large layout and no clipping/overlap |
| Interaction | Every visible control works; disabled/loading/error/focus states are correct |
| Data | Real service-backed behavior, correct pagination/receipts/outbox/participant state |
| Lifecycle | Background/foreground, lock, navigation, hardware back, interruptions, orientation and account switch |
| Calls | Real two-account audio/video connection, accurate status, device routing, teardown and recovery |
| Group | Multiple independent participants, role enforcement, join/leave/invite/moderation and cleanup |
| Accessibility | TalkBack/VoiceOver, labels, focus order, text scaling, contrast and reduced motion |
| Security | RLS/backend authorization, signed URL privacy, two-account allowed/denied tests, no secret/token leakage |
| Performance | Smooth scrolling/animations, stable media renderer, bounded subscriptions/timers and low-end device behavior |
| Regression | Existing auth, chat, LIVE, status, calls, push and navigation contracts remain green |
| Release | Exact-head CI, platform exports/builds, reviewed merge, deployed SHA and production smoke evidence |

## 9. Current implementation checkpoint — 2026-12-13

**Active implementation:** frontend PR #417, branch `feat/crown-aurora-communication-experience-20261213`. Current head: `59d674c39af4cd502dfe9cd56a45a72fe8e669a8`. Compared with current frontend `main` (`900fb2b931f2c499d4c166307bc04671f26865d7`), this branch is 165 commits ahead and 2 commits behind. PR #417 remains draft and is not merged or deployed.

Implemented source slices include:
- Chat conversation header identity/presence improvements, theme-aware message rows and responsive attachment/action-sheet presentation.
- Responsive native group-video participant grid, real active-speaker emphasis, complete participant representation when cameras/tracks are unavailable, privacy-safe participant display names and participant pin controls.
- Private-video self-view sizing and camera-off placeholder behavior on native and web.
- Responsive web group-call tiles and web active-speaker subscription lifecycle.
- An app-level call mini-player for native and web private/group calls, preserving the call route/media session while users navigate and restoring the same session.
- Incoming caller avatar resolution through the viewer-scoped profile directory RPC, including realtime and native-answer handoffs.
- Contract tests for UI, privacy, responsive layouts, mini-player lifecycle and incoming profile handoff.
- Native audio-output routing control, with platform-managed route selection and explicit retryable error handling.

**Latest exact-head automated evidence (head `59d674c39af4cd502dfe9cd56a45a72fe8e669a8`):**
- Premium status and LIVE quality workflow #49050854425: passed.
- Advanced calling workflow #49050854452: client-quality passed (Android Kotlin compile, iOS prebuild, web/Android exports, unit and call recovery/native receiver tests, release/contract/integrity audits); bundle-exposure audit passed.
- Dependency-audit job failed: `npm ci` succeeds, then `npm audit --audit-level=moderate` fails with four moderate findings in the `css-what` dependency chain (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff). The lockfile resolves `react-native-svg@15.15.4` -> `css-select@5.2.2` -> `css-what@6.2.2`. npm's suggested `--force` remediation downgrades `react-native-svg` to 10.0.0 and is not acceptable. The patched `css-what@8.1.0` line is ESM-only; no compatible, tested backport or dependency migration has been established. Do not bypass or weaken the audit.

**Integration and release gates:**
- PR #415 and #417 both touch `src/screens/ChatScreen.js`; their current changed hunks are in separate regions, but combined integration tests remain required.
- PR #416 and #417 both touch `src/navigation/AppNavigator.js`; their current changed hunks are in separate regions, but combined integration tests remain required.
- PR #415 and #418 also currently fail the same moderate dependency audit; PR #416's recorded quality checks pass but it remains separate Status work.
- Vercel has not produced a READY preview for the exact current head due to the build-rate-limit check. An older preview is not valid release evidence.
- No merge to `main`, production deployment, database migration or production configuration change has occurred.
- Physical-device and two-account verification remains outstanding: private audio/video, group audio/video, join/leave, camera-off, Bluetooth/audio routing, network recovery, minimize/restore, Android back, incoming-call interruption, orientation and accessibility.

**Still required before milestone acceptance:**
1. Establish a compatible, tested security remediation and regenerate/verify the lockfile.
2. Refresh the branch against current `main` and verify combined integration with #415 and #416.
3. Rerun all required exact-head checks and obtain a READY Vercel preview for that exact head.
4. Complete physical-device/two-account acceptance and accessibility checks.
5. Review the final diff, merge cleanly to `main`, verify the deployed SHA and run production smoke tests.

No backend schema/API migration is included in this frontend slice. Existing Supabase, backend call and LiveKit contracts remain the source of truth. Source implementation is not equivalent to device acceptance or production release.

## 10. Private-call audio routing refinement — 2026-12-13

Native private audio/video calls now expose a dedicated **Audio output** control in addition to the quick Speaker/Earpiece toggle. iOS opens the system audio-route picker; Android queries available outputs and offers the available speaker/phone-earpiece choices. This keeps Bluetooth and other system-managed routes under the operating system's route policy rather than inventing app-side device selection. Failure to load or activate a route is surfaced with an explicit retryable message. The behavior is covered by a source contract test.

**Verification caveat:** this source change is not device-accepted. Real iOS Bluetooth/AirPlay and Android Bluetooth/earpiece/speaker switching must be verified on physical devices before the milestone is accepted.
