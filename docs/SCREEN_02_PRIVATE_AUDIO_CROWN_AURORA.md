# Screen 02 — Private Audio | Crown Aurora

Status: implementation in progress. This document is the acceptance contract for the private one-to-one audio-call experience.

## Product boundary

Screen 02 covers the complete private audio lifecycle: incoming invitation, outgoing invitation, answer/decline/cancel, active call, audio routing, minimized call, reconnection, termination, and call-history handoff. It must preserve the existing call-session, WebRTC/LiveKit, native call UI, notification, mini-player, and call-history contracts. It must not create a parallel call engine or claim end-to-end encryption.

## Experience principles

- Private and human: the caller/contact is the visual focal point; controls remain predictable and calm.
- Crown Aurora: void navy foundation, aurora violet and electric cyan accents, restrained crown gold, Manrope and Space Grotesk where already available, translucent depth used sparingly.
- Honest state: distinguish ringing, connecting, connected, reconnecting, unavailable, declined, missed, and ended. Never animate or label a connection as live before the transport confirms it.
- Media-first performance: avoid heavy blur, particle layers, or high-frequency JS animation while media is active.
- Accessible by default: labelled actions, announced state changes, 48-point minimum primary hit targets, readable contrast, scalable text, reduced-motion fallback.
- Platform truth: use OS-reported audio routes and native route pickers; never show a route as selected before the platform accepts it.

## Current implementation slice

1. Incoming answer failure is now visible and retryable instead of silently resetting the busy state.
2. Ring countdown changes are exposed as polite accessibility announcements.
3. Outgoing invitation uses an explicit ringing status treatment instead of an indefinite spinner.
4. Android audio route selection now presents every string route reported by the audio session, including known Bluetooth and wired/USB labels, and reflects a successfully selected route.
5. The active-call minimize action now has a 48 × 48 hit target and a meaningful accessibility hint.
6. Contract tests cover these behaviors and existing active-call accessibility requirements.
7. Direct private audio shows a measured connection grade using the existing LiveKit transport-statistics sampler; insufficient data remains “Measuring connection”, and the grade clears during reconnect/disconnect.
8. Both LiveKit and WebRTC private-audio paths surface speaking feedback only when the transport reports a real participant speaking state or a measured inbound audio level.
9. Incoming and outgoing screens reconcile stale initial call states, including already-expired invitations, rather than leaving an inert call screen open.


## Visual refinement slice (in progress)

- Incoming, outgoing and active private-call identity stages now share a compact ZannyChat lockup, private-line label, layered Crown Aurora halo treatment, and clearer state hierarchy.
- Invitation action docks use large, distinct answer/decline/cancel targets with a calmer glass-surface treatment.
- Short/narrow viewports scale the avatar stage while preserving accessible primary control sizes.
- Native LiveKit and WebRTC call paths both enumerate only audio outputs reported by the active platform session; known Bluetooth, wired, headphone and USB routes receive human-readable labels. A route label is updated only after selection succeeds.
- Static layered lighting is used instead of continuous decorative animation to protect media performance and reduced-motion expectations.

This is a source-level visual refinement, not visual acceptance. Genuine running-app screenshots remain mandatory.

## Required state matrix

- Incoming: ringing, answering, declined, remote-cancelled, expired, native answer failure, in-app answer failure.
- Outgoing: preparing, ringing, accepted, declined, cancelled, expired/no answer, remote-ended.
- Active: connecting, connected, muted, unmuted, speaker, earpiece, Bluetooth/wired/USB route where supported, route-switch failure, poor network, reconnecting, recovered, unavailable, ended locally, ended remotely.
- Lifecycle: app background/foreground, device lock, native call UI handoff, audio focus interruption, headset connect/disconnect, Bluetooth route change, permission denied/revoked, account sign-out/switch, minimized/restored, process interruption.
- Accessibility: TalkBack, VoiceOver, large text, high contrast, reduced motion, focus order, live announcements, keyboard navigation on web.
- Layout: 320, 360, 390 × 844, 430+, tablet/foldable, portrait and landscape where supported.

## Release gates

- No regressions to call-session state transitions, native Telecom/CallKit, audio-session ownership, WebRTC/LiveKit signaling, ICE recovery, mini-player, group-call upgrade, or call history.
- No stale account data, duplicate sessions, orphaned tracks, leaked timers/subscriptions, or audio continuing after teardown.
- Audio route choices originate from the active platform API. Unsupported choices are not fabricated.
- CI must pass on the exact PR head, including unit/contract tests, dependency and bundle exposure audits, Android Kotlin compile, iOS prebuild/CallKit patch verification, and export/build checks.
- Capture genuine screenshots from the running application for incoming, outgoing, active, reconnecting, and minimized states; review both dark and light themes and compact/large layouts before visual sign-off.
- Do not declare Screen 02 complete or merge its final visual milestone without runtime evidence. A source-level contract or mockup is not a screenshot.

## Deferred until verified

- Real-time remote voice activity indicator: only implement if the supported WebRTC/LiveKit stats expose a reliable inbound audio level on each target platform.
- The first measured connection-quality grade is now displayed for direct private audio using the existing LiveKit stats sampler. Wider group-call quality presentation and more frequent sampling remain separate work.
- Hold/resume: do not expose until true two-sided media hold behavior is implemented and tested.
- Bluetooth route presentation: route names and supported selection values must be confirmed against the installed native audio-session implementation and actual devices.
- End-to-end encryption: do not claim E2EE without a separately reviewed E2EE design and implementation.

## Visual acceptance

A screen is accepted only after genuine screenshots are reviewed against the Crown Aurora design direction. Review hierarchy, balance, safe areas, typography, contrast, control reachability, dynamic text, state feedback, visual noise, and performance. Fix and recapture any weak state. Concept imagery is inspiration only and must never be represented as an application screenshot.
