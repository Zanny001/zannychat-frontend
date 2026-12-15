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


## Deep audit — completed before implementation

Audit scope: native and web group-call screens, existing frontend contract tests, theme/accessibility tokens, backend group-call routes, group-call migrations, LiveKit token grants, and LiveKit RoomService helpers.

### Verified current capabilities

- Native uses `@livekit/react-native`; web uses `livekit-client`. Both already share the authenticated backend room lifecycle and should remain on these existing media engines.
- Both platforms have participant presence, LiveKit active-speaker events/state, mute-self, invitation entry points, reconnect handling, heartbeat/lease renewal, and room leave/end paths.
- Native audio output selection is already backed by the actual `AudioSession` output list and selection API. Web currently has no corresponding in-screen route control; browser/device support must be detected rather than simulated.
- Backend group-call routes authenticate and rate-limit requests, enforce conversation membership and invitation privacy, and use server-side RPCs for room creation, join, leave, and host/admin end.
- Group rooms are limited to 2–16 participants. This is a current product/backend constraint and must be shown accurately rather than implying unlimited capacity.
- Backend LiveKit RoomService helpers already include participant listing, removal, track mute, participant attribute/permission updates, and server data sending. The group-call routes do not currently expose participant moderation operations.
- Existing room teardown deletes the SFU room after database end, with a retry path for failed media teardown. This invariant must be preserved.

### Confirmed gaps and defects

1. **False featured speaker on idle:** native and web both fall back to the first remote/local participant when no one is speaking. The UI can visually imply that person is speaking. Idle must be a distinct room state; spotlight must be derived only from LiveKit active-speaker state.
2. **Duplicated participant presentation:** native audio currently shows both the top participant chip strip and a second participant chip list in the stage. Consolidate into one purposeful roster/constellation with a dedicated expandable participant sheet.
3. **Audio/video semantic noise:** the shared roster shows camera state even in audio-only calls. Audio mode should show only relevant microphone, connection, role, and hand state; retain camera controls only as an intentional audio-to-video upgrade.
4. **Uneven platform hierarchy:** native has a branded header and native audio-route picker; web has a simpler header and no route affordance. Align content hierarchy and semantics while keeping native OS route selection and browser capability differences honest.
5. **No call-role labels or management surface:** current UI does not expose host/moderator distinctions, participant detail actions, or a structured host console.
6. **No hand-raise implementation:** no queue table/API or participant request state exists in the group-call route/schema.
7. **No moderator role:** `group_call_participants.role` currently allows only `host` and `member`. No promotion/demotion route or RPC exists.
8. **No participant moderation routes:** no authenticated group-call route currently invokes the existing LiveKit RoomService remove/mute/permission helpers. Do not add client-side UI actions as a substitute.
9. **Publishing is currently open to all:** group-call token creation grants `canPublish: true` and `canSubscribe: true` to all users. A hand-raise queue alone therefore cannot enforce a speaker/listener stage. If a moderated audience mode is added, server-issued tokens and RoomService permission updates must enforce it.
10. **Data channel is not ready for call events:** group-call tokens set `canPublishData: false`; the current backend `sendRoomData` allowlist accepts only the LIVE feed invalidation event. Hand/role/participant events need a separate authenticated and validated event contract plus state resynchronization.
11. **Host continuity needs a decision:** the room can remain active after the host leaves while other members remain. There is no explicit host-transfer flow; group admins retain end authority. A future host handoff must be atomic and server-authorized.
12. **Accessibility and compact layout need deeper coverage:** some controls are below the 48-point target (for example, the minimize control is 42×42); live announcements, focus handling, large text, landscape, short-height devices, keyboard navigation, and reduced motion are not comprehensively covered by current contracts.

### Additional lifecycle findings from the deeper migration review

- The group-call join RPC explicitly rejects participants whose durable status is `left`. The heartbeat route contains a recent-`left` rejoin path that calls this same RPC; that recovery path needs an explicit integration test and a consistent policy rather than assuming it succeeds.
- A future moderator role must survive a participant reconnect. The current join RPC derives every non-host role as `member` and upserts `role = EXCLUDED.role`, which would silently demote a moderator on rejoin unless the migration changes that behavior.
- A host who leaves while other participants remain does not automatically end the room; the room host ID remains unchanged. Since the join RPC rejects `left`, the host cannot simply rejoin through the normal admission path. Add a host-transfer flow before allowing a host to leave an active room, or explicitly end the room. The handoff must be serialized and update both room ownership and participant roles atomically.
- Participant removal must be distinct from voluntary leave. A removed participant must not be able to use heartbeat/rejoin or an outstanding invite to re-enter the same room. Preserve history and record who removed them.
- The existing LiveKit RoomService helpers can perform server-side removal, mute, and permission updates, but the helper's URL validation currently requires a managed `.livekit.cloud` hostname. Deployment compatibility must be verified before moderation work depends on it.

### Design recommendation — unique Crown Aurora group-audio direction

Do not copy a competitor's screen. Combine proven interaction patterns with ZannyChat's own visual language:

- **Room identity header:** group identity/avatar, concise room title, live connection state, participant count/capacity (for example, 5 of 16), elapsed duration when reliably measured, and a quiet minimize action. Avoid a tall marketing header during an active call.
- **Speaker-led centre stage:** a single large featured identity with a restrained Crown Aurora halo and a precise speaking indicator. If nobody is speaking, show a designed group idle composition and the prompt “The room is listening” rather than selecting an arbitrary person.
- **Participant constellation:** a responsive row/grid of participant avatars, names, host/moderator badges, and relevant microphone/hand states. No duplicated roster. Tap opens a participant sheet with actions appropriate to the viewer's role.
- **Persistent bottom control dock:** primary microphone control, actual available audio output, raise/lower hand, participant sheet, optional invite, and a visually isolated leave/end action. Keep camera upgrade secondary in audio mode. Respect safe areas and keyboard/large-text layouts.
- **Host workspace:** a role-aware bottom sheet/panel with raised-hand queue, participant management, invite policy, moderator management, and room controls. Destructive actions require explicit confirmation and state the consequence.
- **Crown Aurora finish:** use existing theme semantic tokens and typography (Space Grotesk for display hierarchy, Manrope for reading); deep void surfaces, subtle violet/cyan depth, restrained gold only for meaningful host/priority states, layered but legible glass, generous spacing, deliberate edge treatment. No uncontrolled neon, generic gradients, or costly continuous blur/particle effects.
- **Motion:** brief, low-amplitude transitions for speaker focus, hand request acknowledgement, and sheet presentation; respect reduced-motion preferences and never animate at audio-meter frequency.
- **Cross-platform:** same information architecture and role/state model; platform-specific audio routing, focus, gestures, and keyboard behavior remain native to each platform.

### Interaction and security model recommended for implementation

- Preserve ordinary open group-call behavior by default. A hand raise in this mode is an explicit turn-taking request/attention signal; do not imply that it blocks microphone publishing.
- If a true moderated speaker/listener mode is introduced, make it an explicit room mode. Listener tokens must be server-issued without publish permission; speaker promotion must update server-side LiveKit permissions and durable room state. UI-only muting is prohibited.
- Host may appoint/demote moderators. Moderators may manage the request queue and participant conduct within explicit permission boundaries. Only host (and existing authorized conversation admins where current policy permits) can end the room. Do not let moderators end a room unless a later product decision explicitly grants it.
- Remote mute must never remotely unmute someone without that person's consent. Provide a clear participant-facing state and preserve self-unmute policy. Removal must be authorized on the backend, revoke/remove the LiveKit participant, update durable participant status, and broadcast a roster refresh.
- Persist hand-raise requests and role changes in backend-authoritative state. Reconnect must reload the queue/roles; transient LiveKit events alone are not the source of truth.
- Keep call participant identity private; never expose service-role keys, LiveKit admin JWTs, raw database IDs, or privileged actions to the client.
- Verify whether production LiveKit uses the managed `.livekit.cloud` host required by the current RoomService helper before relying on that helper. Do not assume the deployment configuration from source code.

### Competitor pattern audit (principles only; no copying)

- Discord Stage separates speakers from audience, gives moderators a request queue, and lets listeners raise hands; this is a useful pattern only for an explicit moderated stage mode. Source: Discord Stage Channels FAQ.
- Zoom separates host/co-host/participant powers and explicitly protects consent around remote unmuting; this is a mandatory safety principle for participant controls. Sources: Zoom participant management, role definitions, and mute guidance.
- WhatsApp voice chats demonstrate low-friction group participation, quiet joining/leaving, and discoverability from Chats/Calls; useful principles for ordinary group audio, not a reason to imitate its UI.

### Implementation progress — first connected slice

- Backend PR #355 adds durable hand-raise timestamps, host/moderator/member roles, host-only moderator appointment/demotion, serialized host handoff, and a guard against abandoning an active group-conversation room.
- Backend PR #355 adds authenticated room-state, hand-raise, moderator, host-transfer, participant mute/removal, and speaker-permission routes. Privileged RPCs are service-role-only. Backend quality, advanced-calling checks, full backend tests, and full migration-history validation all passed on the current backend head.
- Frontend PR #448 now uses only the actual LiveKit active speaker for group-room spotlighting; idle group audio explicitly says “The room is listening.” Private one-to-one calls retain their private identity stage.
- Native and web group audio now use one horizontally scrollable participant constellation rather than duplicate roster strips. It shows avatars, actual active-speaker state, microphone state, host/moderator labels, raised hands, and the backend-authoritative participant capacity. Camera-state indicators are suppressed in audio-only mode, and camera upgrade is styled as a secondary neutral action.
- Native and web clients fetch authoritative moderation state, expose raise/lower hand, show participant roles and raised-hand status, let the host appoint/demote moderators, allow hosts/moderators to dismiss raised-hand requests within role hierarchy, and require confirmation before transferring host ownership. Constellation actions remain disabled until the authoritative state has loaded. Participant action, sheet-close, and minimize targets now meet the 48-point minimum.
- The client refreshes moderation state every 15 seconds while connected. This is a temporary durable-state resynchronization mechanism; a server-originated LiveKit invalidation event can replace polling after RoomService host compatibility is verified.
- Backend SFU mute/removal and persistent speaker/listener permissions are now implemented in draft PR #355, and native/web participant sheets now expose mute, permission, removal, and pending-disconnect retry actions. Automatic pending-removal and speaking-permission reconciliation now run in the existing backend group-call cleanup worker with database leases. Final Crown Aurora stage polish, runtime screenshots, and two-device verification remain outstanding. Do not imply that hand raising disables microphone publishing.

- The group-audio stage now has a distinctive Crown Aurora room identity, layered restrained violet/cyan halo, live-room indicator, and truthful current/capacity count on native and web; this is a first visual polish pass, not screenshot sign-off.

### Audit completion and implementation gates

- [x] Audit native and web group-audio screens and their shared room state.
- [x] Map current host/moderator role and backend authorization contracts.
- [x] Map current hand-raise and participant mute/moderation APIs; identify missing server-side enforcement.
- [x] Review active-speaker and idle-stage presentation on both platforms.
- [x] Define Crown Aurora visual hierarchy and compact-screen behavior.
- [x] Implement backend-authoritative hand queue and role/moderation policy, including LiveKit SFU mute, removal, persistent speaker permissions, and retry workers.
- [x] Implement the first native/web group-audio stage, participant constellation, hand queue, and host/moderator surfaces.
- [x] Add behavior, security, accessibility, and parity regression contracts for the implemented flows.
- [ ] Run complete frontend and backend CI on exact PR heads (backend is green; frontend client/bundle checks are still running).
- [ ] Verify with multiple authenticated devices, including host departure, moderation, weak network, reconnect, and SFU teardown.
- [ ] Capture and critically review genuine running-app screenshots across required states and themes before sign-off.
