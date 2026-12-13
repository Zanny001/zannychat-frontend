# Screen 03 — Group Audio | Crown Aurora

Status: implementation in progress. This is the acceptance contract for the multi-participant group-audio experience across native and web.

## Product boundary

Screen 03 covers group-audio room entry and lifecycle, participant stage, active-speaker focus, truthful speaking indicators, hand raising, host/moderator controls, invitations, participant moderation, connection recovery, and safe room exit/end. Preserve the existing LiveKit room engine, group-call APIs, participant lease/heartbeat, native call integration, mini-player, permissions, and call-history contracts. Do not create a parallel call engine or imply private one-to-one semantics for a group room.

## Experience principles

- Crown Aurora: void navy foundation, restrained violet/cyan aurora depth, selective crown-gold accents, premium typography and deliberate spatial hierarchy.
- People first: make the active speaker and participant identities immediately understandable; avoid a generic grid when a speaker-led stage is more useful.
- Honest presence: show speaking only from actual LiveKit participant state; distinguish muted, connecting, reconnecting, disconnected, and raised-hand states.
- Host authority: clearly separate host/moderator actions from ordinary participant controls; confirm destructive room-wide actions and make consequences explicit.
- Media-first performance: avoid expensive blur, particle effects, and high-frequency JS animation while audio is active.
- Accessible by default: semantic labels, announced state changes, keyboard operation on web, 48-point minimum primary targets, contrast, large text, and reduced-motion support.
- Cross-platform parity: native and web must share the same product model and visual hierarchy while respecting platform-native interaction patterns.

## Required experience areas

1. Room entry, permission denial, joining, connected, reconnecting, recovered, unavailable, and failed-join states.
2. Participant stage and roster with stable identity, local-user distinction, and responsive layouts.
3. Active-speaker spotlight driven only by LiveKit speaking state, including a truthful idle state when nobody is speaking.
4. Microphone mute/unmute, audio route controls, and participant-level mute state where supported.
5. Hand raise/lower with visible, accessible queue/order and host acknowledgement.
6. Host/moderator controls: participant moderation, invite permissions, room management, leave versus end-room distinction, and clear role visibility.
7. Invitations and join/leave transitions without duplicate participants or stale presence.
8. Mini-player, background/foreground, reconnection, and cleanup behavior.
9. Native and web visual parity, including compact phones, large phones, tablets, landscape, light/dark themes, large text, TalkBack/VoiceOver, and keyboard access.

## Initial repository observations

- Existing native and web group-call screens already use LiveKit and have participant presence, connection recovery, heartbeat, active-speaker selection, invitation entry points, camera controls, and responsive video-grid logic.
- Screen 03 must audit and improve the existing group-audio experience rather than reimplement call transport.
- Existing tests cover some active-speaker and lifecycle behavior; the new work must add explicit hand-raise, host/moderator authorization, participant moderation, idle-speaker, and native/web parity contracts where those capabilities exist or are introduced.
- Do not display controls that the backend or LiveKit role model cannot actually enforce.

## Release gates

- No regressions to LiveKit signaling/media, room heartbeat/lease, participant lifecycle, audio-session ownership, native call integration, mini-player, or call history.
- No stale participants, duplicate joins, orphaned tracks, leaked timers/subscriptions, or audio continuing after room teardown.
- Host/moderator actions must be authorized by the backend, not merely hidden in the UI.
- All displayed speaker/hand/mute states must be sourced from real room or backend state.
- CI must pass on the exact PR head, including unit/contract tests, dependency and bundle-exposure audits, Android Kotlin compile, iOS prebuild/CallKit checks, and platform exports.
- Capture genuine running-app screenshots for speaker-active, idle room, roster, raised hand, host controls, moderation, reconnecting, and compact layouts. Review dark/light themes before visual sign-off.
- Do not declare Screen 03 complete based only on source-level contracts or concept imagery.

## Initial checklist

- [ ] Audit native and web group-audio screens and their shared room state.
- [ ] Map current host/moderator role and backend authorization contracts.
- [ ] Map current hand-raise and participant mute/moderation APIs; identify missing server-side enforcement.
- [ ] Review active-speaker and idle-stage presentation on both platforms.
- [ ] Define Crown Aurora visual hierarchy and compact-screen behavior.
- [ ] Implement only verified, end-to-end supported controls.
- [ ] Add regression and accessibility contracts.
- [ ] Run full CI and inspect genuine runtime screenshots when available.
