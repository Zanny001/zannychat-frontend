# Screen 04 — Private Video | Crown Aurora

## Product intent
Deliver a cinematic, reliable one-to-one video call experience without introducing a second calling engine or weakening the existing call-session, WebRTC, LiveKit, native Telecom/CallKit, ICE recovery, or mini-player contracts.

## Experience requirements
- Edge-to-edge remote video with readable, restrained overlays.
- User-selectable floating self-view, full-screen self-view, equal side-by-side split, and equal top-and-bottom split layouts.
- Split layouts allow users to swap which participant appears in each half; layout changes are local to the participant's own device and never renegotiate or interrupt media.
- Floating previews remain movable and corner-snapped.
- Controls reveal on stage tap and auto-hide only after the call is connected and idle.
- Keep the end-call action visible even while secondary controls are hidden.
- Preserve accessible labels and hints for the preview, controls, and end-call action.
- If camera acquisition fails on native, retry audio-only so microphone calling can continue.
- Web camera permission/device failures retain browser-specific recovery guidance and audio-only fallback.
- Preserve current call lifecycle, camera switch, audio routing, signaling, and call-to-group upgrade behavior.

## Implementation details
- Native and web use the same 4.8-second connected-call control auto-hide behavior.
- PiP drag uses bounded translation and snaps to the nearest horizontal/vertical safe corner.
- A live layout control cycles through all four compositions without leaving the call; split modes expose a swap action.
- Native spring uses the native animation driver; web uses the JS driver for React Native Web compatibility.
- The end-call action remains rendered independently from the auto-hidden control dock.
- Camera fallback is surfaced as a polite, visible notice; it is cleared after camera recovery.

## Acceptance matrix
- [ ] Incoming and outgoing private video calls.
- [ ] Both cameras active; remote camera off; local camera off; both cameras off.
- [ ] Camera permission denied, camera missing/busy, and camera retry.
- [ ] PiP drag, all four snap corners, compact viewport, landscape, and resize.
- [ ] Change among floating-self, full-screen-self, side-by-side split, and top/bottom split while connected; swap split order without interrupting media.
- [ ] Controls reveal/hide, persistent end action, screen-reader focus, and reduced-motion review.
- [ ] Microphone mute/unmute and supported audio routes.
- [ ] Poor network, ICE reconnect, recovery, remote end, local end, minimize/restore.
- [ ] Android and iOS physical-device verification; browser verification for web.
- [ ] Genuine screenshots captured from the running app for each major visual state.
- [ ] Exact-head CI and production compatibility review pass before merge.

## Release guard
Source-level contracts and CI do not replace physical-device tests. Keep the PR in draft until two authenticated participants have completed a real call and the screenshot/accessibility review has been recorded.
