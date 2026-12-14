# Screen 05 — Group Video | Crown Aurora

**Status:** Deep source/design audit completed; first critical camera-mode regression fix and contract test implemented; full UI implementation and visual acceptance remain open.  
**Audit baseline:** frontend Screen 03 branch `feat/screen-03-group-audio-crown-aurora` at `1a54aee172c76b2a4ea0bbb2ecda4b2c150e819e`; current `main` at `6bb1d3fd4670f5bcedeb107e838788ea52275473`.  
**Target:** Native iOS/Android and web group video using the existing LiveKit group-call engine.  
**Design identity:** Crown Aurora / Royal Neon; preserve Signal & Thread semantics, Knot, Manrope + Space Grotesk, all built-in moods, custom palettes, semantic theme tokens, high contrast, text scaling and reduced motion.

> This document is the implementation and acceptance contract. It is not proof of a finished screen, a running-app screenshot, physical-device acceptance or production release.

## 1. Product ambition

Create a distinctive, people-first group video experience that feels calm, cinematic and premium while making every participant, media state and call action immediately understandable. Global products are interaction research, not templates to copy. Novelty must improve clarity, comfort, control or reliability.

The experience must be video-first without sacrificing the conversation: the active person should be easy to follow, the whole group should remain discoverable, and the user's own camera state should never be ambiguous.

## 2. Existing architecture to preserve

The audited implementation already contains substantial foundations:

- Native group calling uses the existing `@livekit/react-native` room engine; web uses `livekit-client`.
- Both use the existing authenticated backend group-call lifecycle, LiveKit room/token issuance, participant heartbeat/cleanup and invitation flow.
- Native and web already represent participants whose camera is off or whose video track is not yet available.
- Native and web already support a locally pinned participant; the pin must remain local to the viewer and must not silently become a room-wide spotlight.
- The existing code has responsive grid sizing, camera switching, mic/camera controls, reconnect state, audio playback recovery, minimize/restore and call end/leave distinctions.
- The Screen 03 workstream adds backend-authorized room roles and participant-management flows. Reuse its authoritative contract; never implement authorization in the client.
- Preserve call-session, native Telecom/CallKit, push, call-history, mini-player, account-switch and existing direct-call-to-group-upgrade behavior.

**Do not** create another call engine, duplicate the room API, expose privileged LiveKit credentials, or add a production migration/configuration change without a verified plan and explicit approval.

## 3. Deep audit — findings before Screen 05 implementation

### 3.1 What is already present

- Responsive participant grid and camera-off/unavailable placeholders.
- Participant identity labels and local pin/unpin.
- Active-speaker state from LiveKit.
- Camera enable/disable and front/rear switching.
- Microphone control and audio output handling where the platform supports it.
- Invitation picker, participant sheet and host/participant end-versus-leave behavior.
- Connection/reconnection state, room heartbeat, media teardown and mini-player restoration.
- Native and web implementations with contract tests for roster, layout and media lifecycle.

### 3.2 Confirmed product/design gaps to address

1. **No explicit user-selectable video layout model.** The current experience is principally a responsive grid with optional local pinning. Add a small, understandable layout selector: Auto Stage, Gallery, and (where width supports it) Sidebar. Do not expose layouts that cannot render well on the current viewport.
2. **Active speaker is not yet a complete stage experience.** LiveKit speaker state exists, but group video needs a first-class active-speaker stage with a compact participant rail. A speaking highlight alone is not equivalent to an active-speaker layout. When nobody is speaking, show a neutral group/idle state; never imply that an arbitrary participant is speaking.
3. **Pin and active-speaker precedence must be explicit.** A local pin overrides Auto Stage for that viewer. Clearing the pin returns to the selected layout. A pin is not a host spotlight and must not change other participants' screens.
4. **Native/web hierarchy needs parity.** Align the information architecture, stage priority, layout controls, participant labels, state language and bottom control dock. Preserve platform-native gestures, audio routing and keyboard/focus behavior.
5. **Participant presentation is too repetitive.** The participant strip and the video tiles can repeat names and camera/mic state. Consolidate into a compact identity rail plus purposeful tile overlays; avoid a second redundant roster.
6. **Tile composition needs participant-count-aware rules.** Define deliberate arrangements for 2, 3–4, 5–9 and 10–16 participants, plus local-only and remote-only edge cases. Use stable aspect ratios, face-safe crop, readable name scrims and predictable scrolling/pagination on small screens.
7. **The self-view needs stronger hierarchy and control.** Clearly label “You”, retain camera-off identity, make self-preview discoverable, and prevent it from covering the active speaker. Avoid draggable PiP unless native/web behavior, hit targets and accessibility can be made consistent.
8. **Call header needs better information density.** Present group identity/title, truthful connection state and participant count/capacity in a compact top rail. Avoid a tall marketing header that steals video area. Only show elapsed duration when backed by an authoritative connected/start timestamp.
9. **Control dock needs a clear priority system.** Primary: microphone, camera, participants/layout. Secondary: flip camera, invite and supported audio route. Minimize is quiet; Leave/End is visually isolated. Distinguish “Leave call” from “End room for everyone”; only server-authorized roles can end a room.
10. **Media failure states need first-class design.** Cover local camera denied/missing/busy, remote camera off, track pending, renderer failure, playback blocked, microphone denied, reconnecting, degraded network, participant departure and room ended. Camera failure must not tear down healthy audio. Microphone denial must not leave a false connected state or strand the recipient; allow a clear listen-only recovery/retry path where supported.
11. **Permission timing and recovery must be correct.** Do not request camera/microphone before the user explicitly joins. Keep microphone and camera permission paths independent. A camera denial should permit audio-only continuation. A microphone denial should be explained and recoverable without a misleading active-call state.
12. **Lifecycle coverage must include real transitions.** Test orientation, browser resize, Android back, app background/foreground, screen lock, OS interruptions, minimize/restore, account switch, remote end, host departure, reconnect and teardown. No duplicate room join, stale participant, leaked track, timer or listener.
13. **Accessibility is not yet fully proven.** Enforce 48dp primary targets where practical, visible focus on web, logical screen-reader order, participant/state announcements, meaningful tile labels, large text without clipping, high-contrast states and reduced-motion behavior.
14. **Performance must be media-safe.** Avoid continuous blur, particles, large shadow stacks and JS-driven per-frame effects on video tiles. Keep LiveKit adaptive stream/dynacast, stable keys, bounded state updates and deterministic track attach/detach cleanup.
15. **Screen sharing is not in the current accepted contract.** Do not show a share-screen button, presentation tile or “presenting” state until LiveKit/provider capability, native and browser APIs, permissions, consent, privacy and two-account behavior are independently verified. A decorative disabled control is not acceptable.

## 4. Recommended Crown Aurora visual direction

### 4.1 Signature composition — “Aurora Stage”

- **Compact top rail:** group avatar/identity, room title, live/reconnecting state, participant count (respect the current 2–16 backend limit), and a quiet minimize affordance.
- **Primary stage:** Auto Stage gives the current LiveKit active speaker the visual lead, with an elegant but restrained focus treatment. The stage must not jump on transient speaker changes; use a short stability window/hysteresis so normal conversational pauses do not cause visual churn.
- **Participant rail:** a horizontal, scrollable filmstrip on phones; a compact vertical rail/sidebar on wide layouts. Keep every participant represented, including camera-off and connecting participants.
- **Gallery mode:** equal-weight adaptive tiles, with stable identity ordering and local pin behavior. Preserve a visible indication of the active speaker without reordering the gallery unexpectedly.
- **Pinned mode:** one locally selected participant receives the main stage; a clear “Pinned for you” label and one-tap unpin affordance explain the scope.
- **Tile overlays:** bottom gradient/scrim, concise name, “You” for local self, role only when relevant, and small microphone/camera/network indicators. Avoid permanent clutter.
- **Camera-off state:** use the participant's avatar/initials with a restrained aurora halo and a clear camera-off label; distinguish it from “Connecting video…” and renderer failure.
- **Bottom dock:** a floating, theme-aware control surface with generous hit areas, clear active/disabled/busy states, subtle tactile feedback and a separately emphasized Leave/End action. On compact heights, collapse secondary controls into a labelled More sheet without hiding the end/leave action.
- **Visual language:** void navy foundation, low-amplitude violet/cyan depth, restrained crown gold for meaningful host/priority states, precise borders, soft elevation and deliberate negative space. Use existing semantic theme tokens, not hard-coded colors. Glass must have a solid readable fallback.
- **Typography:** Space Grotesk for concise display hierarchy; Manrope for labels and supporting text. Respect user font scaling.
- **Motion:** 160–220ms transform/opacity transitions for stage/layout/pin changes; a calm 180–240ms sheet transition; no high-frequency glow pulse or animation tied to audio-meter updates. Reduced motion removes spatial transitions while preserving state feedback.

### 4.2 Responsive behavior

- **Narrow phones (including 320–359px):** stage-first; one or two compact filmstrip rows; no horizontal overflow; compact dock with secondary actions in More.
- **Standard phones (360–599px):** Auto Stage plus horizontal participant rail; gallery uses a deliberate two-column grid where tile size remains legible.
- **Large phones / foldables:** use available width and hinge/safe-area geometry; never let a tile or control cross a fold/hinge.
- **Tablets (600–999px):** larger stage with a side or bottom participant rail; gallery can use two/three columns based on available media width.
- **Desktop/web (1000px+):** stage with a right-side participant rail or balanced gallery; keep the control dock anchored and keyboard-operable.
- **Landscape / short height:** prioritize media and dock visibility; use compact header and controlled scrolling; no overlapping controls or clipped tiles.

These are layout rules, not fixed breakpoints to hard-code into every component. Use measured available content width/height and safe-area insets.

## 5. Layout and interaction contract

### Layout selector
- Auto Stage: active speaker receives focus; stable idle fallback does not claim someone is speaking.
- Gallery: all participant tiles remain visible/scrollable; active speaker is indicated without forced layout jumps.
- Sidebar: wide screens only; stage plus participant rail.
- Local pin takes precedence over Auto Stage and Gallery until unpinned. Pin state is local and clears safely if that participant leaves.

### Participant tile
- Tap/click selects local pin; web hover/focus reveals contextual controls without making hover the only path.
- Accessible name includes participant display name and relevant media state.
- Tile focus does not expose raw auth IDs, LiveKit identities or private database identifiers.
- Do not hide camera-off participants by default; a future hide-video preference must be explicit and reversible.

### Controls
- Microphone: actual LiveKit publication state, permission-denied/retry/listen-only states.
- Camera: actual publication state, independent permission handling and retry.
- Flip camera: only when a live camera track and supported device capability exist.
- Participants: opens the existing role-aware participant surface.
- Invite: only when backend authorization and invitation policy permit.
- Audio output: show only real platform-supported routes; never fabricate a web route selector.
- Minimize: retains the same active session and restores it without duplicate join.
- Leave: exits only the current participant.
- End room: host/authorized administrator only, with explicit confirmation and consequence.
- Screen share: absent until its full provider/platform/security contract is verified.

## 6. Required states

- Pre-join explanation and permission disclosure; join pending; joining; connected; reconnecting; recovered; disconnected; join failed; room ended.
- Local camera on/off/denied/not found/busy/retrying; remote camera on/off/pending/renderer failed.
- Microphone on/muted/denied/unavailable/listen-only/retrying.
- Remote audio playback blocked with a user-gesture recovery action.
- Active speaker, multiple speakers if provider state supports it, no active speaker, local user speaking.
- Participant joined/left/reconnecting; host/moderator/member; local pin; participant removed; moderation action pending/failure.
- Invite pending/accepted/declined/expired and room capacity reached.
- Poor network, media degradation, reconnect timeout and retryable service failure.
- Minimized/restored, app background/foreground, orientation change and OS interruption.

## 7. Backend, privacy and safety invariants

- Backend authorization is authoritative for membership, host/moderator actions, invite, removal, speaking permission and room end.
- UI visibility is never treated as authorization.
- A participant removed from a room must not re-enter through heartbeat, stale invite or token reuse.
- Never remotely unmute a participant without their consent.
- Keep local pin local. Do not call it spotlight or imply it changes other users' layouts.
- Do not expose LiveKit admin credentials, service-role keys, raw participant IDs, tokens or private media URLs in UI, logs, analytics or notifications.
- Do not claim end-to-end encryption without a shipped, independently reviewed E2EE protocol and key lifecycle.
- Preserve existing rate limits, invitation privacy, RLS, participant lease/heartbeat and room/SFU teardown behavior.

## 8. Verification matrix

| Area | Required evidence |
|---|---|
| Visual | Real running-app screenshots: Auto Stage, Gallery, Sidebar, pinned, idle, camera-off, 2/4/9/16 participants, compact and landscape |
| Themes | Crown Aurora plus every built-in mood, custom palette, light/dark and high contrast |
| Responsive | 320/360/390/430px phones, foldable, tablet, desktop, orientation, short viewport and safe-area/hinge checks |
| Interaction | Layout selection, pin/unpin, camera/mic retry, flip camera, invite, participant sheet, minimize/restore, leave/end confirmation |
| Calls | At least 3 independently authenticated participants, real camera/audio tracks, active-speaker changes, join/leave and accurate state |
| Recovery | Mic denied then granted, camera denied then granted, no device, device busy, browser autoplay blocked, network loss/recovery, renderer interruption |
| Lifecycle | Background/foreground, lock, Android back, OS call interruption, orientation, account switch, remote end and teardown |
| Accessibility | TalkBack, VoiceOver, web keyboard/focus, labels/hints, live announcements, large text, contrast, reduced motion |
| Security | Backend role enforcement, two-account allowed/denied cases, invite privacy, removal/rejoin denial, no token/identity leakage |
| Performance | Low-end Android, stable video playback, no excessive re-renders, bounded subscriptions/timers, no expensive media-surface blur |
| Regression | Chat, private calls, group audio, call history, mini-player, LIVE, Status, push, navigation and account isolation |
| Release | Exact-head CI, Android compile, iOS prebuild/export, web export, dependency/bundle audits, genuine screenshots, reviewed merge and separate production smoke gate |

## 9. Dependency and release sequencing

- Screen 05 builds on the Screen 03 Group Audio implementation because both use the same `GroupCallScreen` files and backend role/participant contracts. Do not overwrite or parallel-edit those files while Screen 03 is still open.
- The current Screen 03 PR is #448. The current web permission-recovery PR is #452 and also modifies `GroupCallScreen.web.js`; integrate and revalidate it before final Screen 05 acceptance.
- Screen 04 private video PR #449 remains a separate verification gate. Reuse its camera/permission principles without claiming its physical-device acceptance.
- Keep all current unrelated Status work isolated. No production migration, deployment, or configuration activation is part of this screen audit.
- Screen 05 remains draft until exact-head CI, web preview, real multi-participant Android/iOS/web acceptance, screenshots and visual critique pass.

## 10. Initial acceptance decision

**Audit outcome:** substantial call transport and video-grid foundations exist, but the screen is not yet world-class or accepted. The highest-value design upgrade is a stable Auto Stage + Gallery + wide-screen Sidebar system, with local pin precedence, a unified participant rail, precise media-state overlays and a premium persistent control dock. The highest-risk engineering gates are permission recovery, active-speaker state correctness, native/web parity, multi-participant lifecycle, role enforcement, media cleanup and real device/browser verification.

No implementation or release completion is implied by this audit.


## 11. Critical code-level defect found during the deeper control-flow audit

**Severity: high — must be fixed before visual polish is accepted.**

In the Screen 03 branch's native and web `GroupCallScreen` implementations, the local camera toggle currently updates both the local camera-off state and the screen's video-mode state:

- Native: `toggleCamera` calls `setIsVideo(cameraOff)` after toggling the local camera.
- Web: `toggleCamera` likewise calls `setIsVideo(!next)` / `setIsVideo(cameraOff)` as part of the local camera action.

The screen uses that video-mode state to decide whether to render the group-video roster and video stage. Turning off only the local camera can therefore switch the whole interface into the audio presentation and hide the other participants' video tiles, even while the LiveKit room remains a video call and remote cameras are still publishing.

**Required correction:** make call media mode immutable for the lifetime of the room (derived from the authoritative room/call type), and keep local camera publication state separate. A local camera toggle must only enable/disable the local camera track and update the local self-view; remote video, the participant rail, layout mode, pinned participant and room media type must remain intact. Add native and web regression tests for: video call with local camera off while remote cameras remain visible; camera retry/re-enable restoring only the local tile; audio-only call never showing video layout; and repeated toggles during reconnect.

This defect is present in the Screen 03 branch that Screen 05 depends on. Fix it in the shared call-screen foundation before layering Screen 05's new stage/gallery layouts, so the new design is not built on incorrect mode semantics.


### Initial remediation progress — 2026-12-14

- Fixed the shared native and web group-call camera-toggle behavior so disabling the local camera no longer changes the room's video-mode state.
- Added `src/screens/GroupVideoCameraIsolation.contract.test.js` to guard native and web behavior and prevent a local camera toggle from switching the entire room into audio presentation.
- Exact-head CI, runtime/browser reproduction, real multi-participant verification and screenshot review are still pending. This is an initial correctness fix, not Screen 05 completion.


## 12. Expanded flexible layouts and live sharing — user-approved addition

The Screen 05 scope now explicitly includes the flexible self-view controls previously defined for Private Video, expanded for group calls.

### 12.1 Layout options
- **Auto Stage:** the current active speaker receives the primary stage with an adaptive participant rail. A short stability window prevents speaker flicker. A local pin overrides this only for the current viewer.
- **Gallery:** equal-weight participant tiles, with stable order and active-speaker indication.
- **Sidebar:** a large stage plus a vertical participant rail on wide viewports only; on narrow viewports it is not offered.
- **Self Focus:** the local user's camera becomes the primary view; the current active remote speaker is shown in a movable, animated corner window. If no remote speaker is active, show a neutral remote participant selection.
- **Split Horizontal:** local self-view and the selected remote participant share equal left/right space.
- **Split Vertical:** local self-view and the selected remote participant share equal top/bottom space.
- **Floating self-view:** optional picture-in-picture self-view on supported layouts, movable between safe corners and never obscuring essential controls or accessibility targets.
- **Swap views:** on split layouts, swap which participant occupies each side without leaving or interrupting the call.
- Layout changes are local, immediate and non-disruptive. No layout selection changes room membership, published tracks, host permissions or another participant's view.

### 12.2 Live screen sharing
- Add a first-class **Share screen** action for group video. On web, use the browser's native screen/window/tab chooser. On Android, use the LiveKit MediaProjection capture path with the required foreground-service permission. On iOS, keep the action disabled until the ReplayKit Broadcast Upload Extension and native signing/configuration are implemented and verified.
- The screen-share track is published as a LiveKit video track and subscribed to by every room participant, including the sharer. The sharer's local screen-share track must also render in their own stage; never hide it as a remote-only presentation.
- When a screen-share track becomes active, Auto Stage gives it primary focus while retaining camera participants in a filmstrip/rail. The user can switch back to a people-first layout without stopping the share.
- Show a persistent, unmistakable “You are sharing” state and a one-tap Stop sharing action. Also respond to browser/system stop controls and unpublish/track-ended events.
- Camera and microphone remain independent from screen-share publication. A screen-share permission or capture failure must not end a healthy call.
- **iOS screen sharing is intentionally unavailable in this build.** The official LiveKit React Native integration requires a ReplayKit Broadcast Upload Extension and native signing/configuration. The UI must disable the action and explain the blocker until that extension is implemented and verified on a physical iPhone/iPad.
- Do not capture or publish a screen before explicit user action and system consent. Surface a privacy reminder before the OS/browser picker.

### 12.3 In-call file sharing and presentation
- Add **Share file** alongside Share screen. Use the system document picker and LiveKit byte streams to transfer the selected file to all currently connected room participants.
- The sharer receives the same local presentation entry as everyone else. Show the shared file in the in-call presentation area for the sender and all recipients, with sender identity, file name/type/size and transfer progress.
- Support image previews in the shared presentation surface. For other file types, show a safe document/file preview card with an explicit open/download action; do not execute or auto-open received content.
- Bound file size (initial implementation target 25 MB), validate MIME/extension, sanitize filenames, handle cancellation and partial/failed transfer, and keep received content in app cache only. Do not persist files to chat history or remote storage unless a separate retention policy is approved.
- LiveKit byte streams are session-scoped: participants who join after a transfer do not automatically receive an earlier file. The UI must identify this limitation and allow the presenter to resend.
- Never treat the file's name, MIME type or extension as proof of safety. No macros, scripts, installers or executable content should run.

### 12.4 Required verification additions
- Verify local and remote screen-share track publication, subscription, local self-render, system/browser stop, reconnect and simultaneous camera/microphone behavior.
- Verify screen sharing on Android physical hardware and supported desktop browsers. iOS screen sharing remains disabled until ReplayKit extension setup, App Group configuration, signing and physical-device acceptance are complete.
- Verify file transfers with image, PDF and office/document files; 0-byte/oversize/unsupported files; cancellation; progress; concurrent sends; participant join during transfer; sender sees the same presentation entry; receiver open/download behavior.
- Verify each layout option, split swap, self-focus PiP movement, reduced motion, keyboard/touch operation and small-height safe areas.


### Implementation status update — live sharing and flexible layouts

The Screen 05 branch now contains an initial implementation of:
- Native and web layout selection for Auto Stage, Gallery, Sidebar on wide viewports, Self Focus with a movable corner remote window, Split L/R, and Split T/B.
- Floating self-view that can be moved between four safe corners; split views can be swapped.
- LiveKit screen-share publication and local/remote screen-share rendering. The local share is rendered on the sharer's own call screen; remote shares are rendered for other participants.
- Android MediaProjection foreground-service configuration and permission declaration through the existing LiveKit Expo config plugin.
- LiveKit byte-stream file transfer (25 MB initial cap), sender echo into the shared-files rail, image thumbnails, and synchronized “Now presenting” state so the sharer and connected participants see the same selected file/presentation card.
- Safe preview allowlist and bounded receive-stream handling.

**Platform boundary:** Android and supported desktop browsers have an implemented screen-share path pending real-device/browser acceptance. iOS screen sharing is disabled in this build: LiveKit's React Native integration requires a ReplayKit Broadcast Upload Extension and native signing/configuration. No in-app-only iOS capture claim is made.

**File presentation boundary:** all participants currently connected to the room receive the file over LiveKit byte streams and see the synchronized presentation surface. Images render inline. PDF and office files show a synchronized document card and can be handed to each participant's native system share/open sheet; page-by-page synchronized rendering is not yet implemented. A participant joining after a transfer must have the file resent.

These changes are implementation progress only. The Screen 03 base branch's calling workflow filter has now been extended to include this stacked PR target. Browser and physical-device acceptance, screenshots and visual critique remain outstanding.


### Final implementation refinements in this pass

- Added a confirmation before supported-platform screen capture that explains all call participants, including the sharer, can see the shared screen. iOS remains disabled until its ReplayKit extension is delivered.
- Added protection against starting a second screen share while another participant is already presenting, including a race check before publication.
- Screen-share video now uses “contain” sizing so shared slides, documents and desktop content are not cropped.
- The Auto Stage and Sidebar participant rails now avoid duplicating the local participant when floating self-view is enabled.
- Active-speaker stage changes use a 240 ms candidate stability window and a 900 ms idle clear to reduce visual flicker.
- Native file opening uses the installed Expo SDK 57 `expo-sharing` flow; it does not depend on the newer Expo File.preview API.
