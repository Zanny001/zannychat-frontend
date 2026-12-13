# Screen 01 — Main / Chats: Global Benchmark & Evidence Standard

**Status:** Benchmark specification prepared; implementation and visual approval remain open.  
**Reviewed source baseline:** `main` at `feb2f627bf5dcc6332b8d6a0f1e84b4edb845110` (13 Dec 2026).  
**Primary modules:** `src/screens/ChatListScreen.js`, `src/components/ChatListItem.js`, `src/navigation/AppNavigator.js`.  
**Product direction:** ZannyChat Crown Aurora / royalNeon. Preserve the 5D motion identity; do not flatten the interface into a static messenger.

> This document is a research and acceptance specification. Third-party images, concept art and product-store screenshots are references only. They are not ZannyChat evidence, and no third-party screen is to be copied.

## 1. Benchmark methodology

Use four evidence classes and never conflate them:

1. **Shipped-product evidence:** screenshots captured from a currently installable production app, with app name, platform, capture date and version recorded. Prefer official App Store / Google Play listing media and independently captured current app screens.
2. **Award / craft evidence:** official design-award pages and documented interaction case studies. These establish design quality, not messaging feature parity.
3. **Motion-technology evidence:** official runtime documentation and production case studies. A demo reel is not proof of ZannyChat runtime performance.
4. **ZannyChat evidence:** screenshots and screen recordings captured from the exact tested ZannyChat build/device. Only this class can satisfy our screen approval gate.

Do not label any shortlist “the world's best” as an objective fact. Benchmark by capability and verify current versions before using screenshots.

## 2. Reference library

### A. Shipped messaging / social products

| Product | Official listing / reference | Inspect for Screen 01 | Do not copy |
|---|---|---|---|
| WhatsApp | [Google Play](https://play.google.com/store/apps/details?id=com.whatsapp) · [Official site](https://www.whatsapp.com/) | Inbox scan speed, unread cues, chat preview, archive, status and familiar actions | Its visual identity or restrictive layout decisions |
| Signal | [Google Play](https://play.google.com/store/apps/details?id=org.thoughtcrime.securesms) · [Official site](https://signal.org/) | Calm hierarchy, privacy/trust cues, conversation list and restrained decoration | Its minimalism where ZannyChat needs richer social discovery |
| Telegram | [Google Play](https://play.google.com/store/apps/details?id=org.telegram.messenger) · [Official site](https://telegram.org/) | Folders, filters, search, channel/group scale and customization | Dense controls without hierarchy |
| Discord | [Google Play](https://play.google.com/store/apps/details?id=com.discord) · [Official site](https://discord.com/) | Community identity, group context, voice discovery and navigation | Desktop-first density on small phones |
| Snapchat | [Google Play](https://play.google.com/store/apps/details?id=com.snapchat.android) · [Official site](https://www.snapchat.com/) | Story/moments tray, camera entry, visual status affordances | Camera-first trade-offs that obscure inbox utility |
| Messenger | [Google Play](https://play.google.com/store/apps/details?id=com.facebook.orca) · [Official site](https://www.messenger.com/) | Message actions, media, calling entry points and social feedback | Excessive feature chrome or promotional surfaces |

**Capture rule:** Store listing media can be promotional or version-stale. Record the capture date and app version, and prefer live in-app captures for interaction details. A listing screenshot alone cannot verify motion or interaction.

Supplementary screen-browsing collection: [Framebin — social and messaging apps](https://framebin.co/apps/category/social-and-messaging). Treat it as an index for finding examples, not as the source of truth for current app behaviour.

### B. Award-winning visual / interaction craft

| Reference | Official source | Transferable lesson |
|---|---|---|
| Tide Guide (Apple Design Award 2026, Visuals & Graphics) | [Apple Design Awards 2026](https://developer.apple.com/design/awards/) | Cohesive visual system, atmospheric visuals and disciplined detail |
| Moonlitt (Apple Design Award 2026, Interaction) | [Apple Design Awards 2026](https://developer.apple.com/design/awards/) | Interaction clarity, spatial presentation and coherent system behaviour |
| Feather: Draw in 3D (Apple Design Award 2025, Visuals & Graphics) | [Apple Design Awards 2025](https://developer.apple.com/design/awards/) | Perceived depth, 3D craft and responsive manipulation |

Award status and category must be checked against the official award page at the time of review. These apps are craft references, not messaging competitors.

### C. Motion and implementation references

| Reference | Official source | Transferable lesson |
|---|---|---|
| Apple motion guidance | [Human Interface Guidelines — Motion](https://developer.apple.com/design/human-interface-guidelines/motion/) | Motion should communicate hierarchy, continuity and cause/effect; respect reduced motion |
| React Native animation | [React Native Animations](https://reactnative.dev/docs/animations) | Native-driven motion, composition and gesture response |
| React Native performance | [React Native Performance](https://reactnative.dev/docs/performance) | Frame budget, JS-thread bottlenecks and release-build measurement |
| Rive | [Rive use cases](https://rive.app/use-cases/) | Interactive, state-driven brand and feedback animations |
| Lottie | [Lottie documentation](https://airbnb.io/lottie/) | Lightweight vector animation for bounded, non-interactive sequences |

Use Rive/Lottie only when they improve the product and are supportable on all target platforms. Avoid adding a new runtime dependency for decorative motion without measured value.

## 3. Screen 01 capability-by-capability comparison

| Screen 01 area | Primary references | ZannyChat Crown Aurora target | Current evidence / gap to verify |
|---|---|---|---|
| Header and brand identity | Signal, Tide Guide | Strong Knot identity, clear Chats hierarchy, restrained violet/cyan/gold light | Source has Knot/header; capture real header at all breakpoints |
| Moments / story tray | Snapchat, Messenger | Distinctive animated rings, own-story affordance, seen/unseen clarity | Story tray exists; verify refresh, seen markers, account scoping and motion |
| Search | Telegram, WhatsApp | Search people, groups and historical messages; honest scope and useful result grouping | Current inbox query must not imply global search if it only searches loaded rows/previews |
| Filters and folders | Telegram, WhatsApp | Fast, legible All/Unread/Favorites/Groups/Archived and discoverable custom folders | Filters exist; test overflow, horizontal scrolling, short-height devices and folder management |
| Conversation row | Signal, WhatsApp | Fast scanning, readable name/preview/time, contextual group state, semantic unread emphasis | Row exists; validate density, timestamps, contrast, group context and row action affordance |
| Conversation actions | Telegram, WhatsApp | Visible accessible overflow plus long-press; favorite/mute/archive/delete with confirmation | Long-press currently exists; visible discoverable action remains a review item |
| Empty/loading/error states | Signal, Discord | Helpful, branded, non-blocking, retry and create-chat actions | Capture each state; confirm no misleading empty state on request failure |
| Navigation | Discord, Messenger | Six clear destinations; premium floating glass navigation with restrained motion | Six tabs exist; test keyboard, screen reader, small widths and reduced motion |
| Account switching | Signal | No prior-account data or invitation survives account change | Regression test two real test accounts and all account-scoped overlays |
| 5D motion | Rive, Feather, Apple motion guidance | Ambient lighting, controlled depth/parallax, living-glass highlights, animated Knot, story and navigation transitions | Source presence is not proof; record actual animation and performance |
| Accessibility | Apple HIG, React Native | Semantic contrast, 44pt+ actions, focus order, screen-reader descriptions, large text, reduced motion | Must be tested on running builds; static source checks are insufficient |

## 4. Crown Aurora motion contract — must not be removed

The 5D experience is part of the product identity. Preserve and refine:

- **Ambient atmosphere:** low-intensity violet/cyan light with restrained crown-gold accents. No distracting full-screen pulsing.
- **Depth:** layered surfaces and subtle parallax only where it helps orientation. Disable or reduce depth movement when reduced motion is requested.
- **Living glass:** restrained specular sweep/highlight; avoid expensive continuous backdrop blur, especially on lower-end Android.
- **Knot identity:** purposeful animated brand mark with stable geometry and no blocking intro delay.
- **Moments:** smooth ring state changes and transitions that communicate unseen, seen and new activity.
- **Inbox interactions:** short, interruptible transitions for row press, unread state and contextual action feedback. No animation may delay tapping or scrolling.
- **Navigation:** restrained active-tab response and coherent screen transitions. Respect reduced motion.
- **Performance fallback:** static/low-cost visual treatment on lower-powered devices; never sacrifice content readability, touch latency or call reliability for effects.

## 5. Screenshot and recording protocol

### Device / viewport matrix

| Target | Required capture |
|---|---|
| 320×568 | Ultra-compact Android viewport; verify header, filters, first rows and bottom navigation |
| 360×800 | Compact Android viewport |
| 390×844 | Primary mobile reference viewport |
| 430×932 | Large phone viewport |
| Tablet | Responsive width and content constraints |
| Desktop web | Keyboard, hover/focus, scroll and responsive layout |

Record physical device/model, OS version, app version, build commit, theme, text scale and viewport with each capture. A browser resize is not proof of native Android/iOS behaviour.

### Required static states

1. Initial loading / skeleton.
2. Normal populated inbox, including unread and read rows.
3. Empty inbox.
4. Load error and retry.
5. Search focused, typed query, results and no-results state.
6. Each filter and custom folder state.
7. Story tray with unseen, seen, own story and newly refreshed story.
8. Conversation overflow/action sheet and long-press.
9. Delete confirmation, cancellation, failure and successful result.
10. Offline/reconnect, refresh and pagination.
11. Account switch between two test accounts.
12. Light, dark, high-contrast and large-text modes.

### Required motion recordings

Record actual interactions at native resolution (prefer 60 fps where supported):

- Cold launch to stable Chats screen.
- Knot animation and ambient lighting at rest and during interaction.
- Story ring state transition and opening a story.
- Header/search/filter/folder interaction.
- Conversation row press, opening a conversation, returning to inbox.
- Overflow and long-press action sheet open/close.
- Tab navigation and active-tab transition.
- Reduced-motion equivalent of the above.
- Lower-powered Android fallback.

Each recording must identify build SHA, device, OS, capture frame rate and test scenario. Do not use interpolated mockups or marketing animations as runtime evidence.

## 6. Performance and accessibility acceptance

- Target 60 FPS on capable devices; inspect frame pacing and dropped frames in release builds. Treat 16.67 ms as the 60 FPS frame budget, not a guarantee on every device.
- Measure cold start, first meaningful content, scroll, tab transition and animation under realistic data volume.
- Check JS-thread stalls, memory growth and battery/thermal impact during repeated navigation.
- Do not run continuous high-cost blur or particle effects behind a scrolling list.
- All controls have accessible names, roles, states and meaningful hints; keyboard focus is visible on web.
- Touch targets meet at least 44×44 points where practical; do not make destructive actions gesture-only.
- Text contrast is checked in all built-in themes and custom palettes.
- Reduced-motion mode removes/reduces parallax, continuous sweeps, spring overshoot and nonessential transitions without removing state feedback.
- Test screen reader, large text, keyboard navigation and Android accessibility settings.

## 7. Current source-level findings to validate against screenshots

At the reviewed baseline, the Chats screen is implemented in `ChatListScreen.js` and rows in `ChatListItem.js`. Source inspection identifies these review items; they are not yet confirmed visual defects:

1. Account-scoped reset must also clear invitation/prompt state and its remembered prompt ID; test a switch while an invitation is visible.
2. Search scope must be explicit. If the current search covers only loaded conversations and last-message previews, do not label it as global people/groups/message search.
3. Long-press-only row actions are insufficiently discoverable; add an accessible visible overflow affordance while retaining long-press.
4. Header, Moments, search and filters must be evaluated on short-height screens to ensure the inbox is not unnecessarily compressed.
5. Story data refresh and seen markers must be checked after focus/realtime updates.
6. Staff invitation must not unexpectedly interrupt the inbox with a blocking modal.
7. Delete confirmation and errors must be consistent across web and native.
8. Unread badge foreground must use a semantic theme token rather than a hard-coded white value.

These items require implementation, regression tests and visual re-capture before closure.

## 8. Approval record — intentionally not yet approved

| Gate | Status |
|---|---|
| Benchmark library and comparison criteria | Prepared |
| Current source-level review | Started |
| Live ZannyChat screenshots captured | **Not yet captured** |
| ZannyChat motion recordings captured | **Not yet captured** |
| Device matrix completed | **Not yet completed** |
| Performance measurements | **Not yet completed** |
| Accessibility verification | **Not yet completed** |
| Screen 01 visual approval | **Not approved** |

**Approval rule:** Screen 01 cannot be marked complete until the evidence above is attached to the audit record, defects are fixed, screenshots are reviewed critically, recordings demonstrate the 5D motion contract, and the relevant tests pass. A passing CI run or a source-code review alone does not satisfy visual approval.

## 9. Next implementation sequence

1. Capture baseline screenshots and recordings from the current running build before changing the screen.
2. Fix account-switch privacy and invitation-state leakage first.
3. Correct responsive vertical hierarchy and make row actions discoverable.
4. Define honest local-search scope or implement true global search as a separate experience.
5. Fix story refresh, invitation interruption, cross-platform deletion and semantic badge contrast.
6. Add regression tests for each fix and account-switch scenario.
7. Capture the complete device/state matrix and motion recordings.
8. Critique each capture against this benchmark; fix and recapture before approval.
9. Merge only after exact-head CI, code review and all applicable checks pass.

**No screenshot, video, performance result or device test is claimed by this document.**
