# Status video editor technical decision

Date: 2026-12-11
Status: Evaluation complete; native editor integration is not yet approved for production.

## Current app constraints

- ZannyChat is on Expo SDK 57 / React Native 0.86.3 / Reanimated 4.5 / Worklets 0.10.
- Existing Status video publishing is private-storage-first, MP4/MOV picker input with MP4 server storage and signed URLs.
- Expo Video is a playback API, not a media editing/export pipeline.
- The Expo SDK 57 baseline supports Android 7+; do not silently raise the app's global minimum Android version without a deliberate product decision and install-base analysis.

## Candidate evaluated

`@dahab-tech/react-native-media-editor@0.3.2` (MIT) was inspected at its public GitHub source and package manifest.

It advertises native AVFoundation (iOS) and Media3 Transformer (Android) editing, including trim, crop, cover selection, filters/adjustments, speed, text/sticker/drawing overlays and export. It targets Expo development builds, not Expo Go. Its package manifest uses Expo SDK 57 in development and peers on Reanimated 4 / Worklets, which align with ZannyChat's current runtime.

## Release blockers before integration

1. The package's VideoEditor requires Android minSdk 26+ because its Skia video decoder is not supported below API 26. Its config plugin raises the app minimum to 26. This would exclude Android 7 and Android 8.0 devices from installing ZannyChat; do not apply it without a compatibility decision.
2. The public repository currently has a small adoption footprint, 11 open issues and no GitHub releases. A dependency upgrade alone is not proof of production stability.
3. Its documented editor does not yet cover the full Status roadmap: multi-clip split/reorder, voiceover recording/mixing, and robust caption/subtitle workflow still need separate implementation or verified native APIs.
4. The library requires a development build and real Android/iOS device validation for codec, memory, cache cleanup, export cancellation, interrupted export, orientation, HDR/rotation and low-storage behavior.
5. Exported cache files must be copied into the app's controlled temporary/persistent workflow before upload; never upload an ephemeral cache URI without checking that the file still exists and is readable.

## Decision

Do not add the dependency or its config plugin to the milestone branch yet. Preserve Android 7+ compatibility until product data supports changing the minimum. Continue the video-editor work by evaluating a compatible native processing path that supports the full export contract, or explicitly scope a lower-Android fallback. Do not label picker compression or Expo Video playback as editing.

## Required integration acceptance

- Trim/split/reorder clips with exact duration and frame-boundary tests.
- Preview matches exported result for crop, rotation, overlays, text/captions, speed and audio.
- Voiceover mix with source-audio mute/duck controls and bounded output loudness.
- Export progress, cancellation, retry, background/foreground recovery and low-storage failure states.
- Output format/codec/size/duration validation before publishing.
- Android 7+ behavior preserved or an approved minimum-version change with impact analysis.
- Physical low-end Android and iPhone verification; no UI-only or mocked export acceptance.
