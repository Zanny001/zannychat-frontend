# Creator LIVE replay — zero-cost design and production readiness

**Last audited:** 2026-12-09  
**Budget constraint:** ₦0; no paid Egress, storage, or hosting is approved.

## 1. Verified free-tier ceilings

The current provider documentation lists:

### LiveKit Cloud Build

- 60 transcode minutes per month for composite Egress.
- 60 track-Egress minutes per month.
- Two concurrent Egress requests.
- The free allowance is a hard cap: new Egress requests fail when it is exhausted; do not assume paid overage.

Official reference: [LiveKit quotas and limits](https://docs.livekit.io/deploy/admin/quotas-and-limits/).

### Supabase Free

- 1 GB Storage.
- 5 GB cached and 5 GB uncached egress, shared across project traffic.
- 50 MB maximum file size.

Official references: [Supabase pricing](https://supabase.com/pricing), [Storage upload limits](https://supabase.com/docs/guides/storage/uploads/file-limits), [Storage egress](https://supabase.com/docs/guides/storage/serving/bandwidth).

These are published plan ceilings. The production Egress API authentication check does not independently prove the LiveKit organization’s billing tier or remaining provider-side monthly allowance. The project must continue to operate within the tighter app-side limits below.

## 2. Existing ZannyChat limits

The backend enforces limits below the provider ceilings:

| Control | Enforced application limit |
| --- | ---: |
| Maximum recording duration | 300 seconds (5 minutes) |
| Monthly composite Egress reservation | 3,000 seconds (50 minutes) |
| Concurrent recordings | One globally active reservation |
| Maximum MP4 object | 48,000,000 bytes |
| Total replay storage ceiling | 700,000,000 bytes |
| Replay retention | 7 days |
| Signed playback URL | 360 seconds |
| Replay bucket | Private; MP4 only |

This leaves 10 minutes below LiveKit's published 60-minute composite Egress allowance and about 300 MB below Supabase Free's 1 GB Storage allowance. The project-wide limit is shared across all creators; it is not 50 minutes per creator.

Implementation references:
- Backend `src/services/livekitEgress.js`: Egress config, 300-second duration and 48 MB output limits, and replay feature gate.
- Backend `src/routes/liveStreams.js`: creator-only start, storage headroom check and quota reservation.
- Backend `src/routes/liveHistory.js`: playback authorization, signed URLs and owner deletion.
- Backend `src/jobs/liveReplayWorker.js`: automatic stop, restart recovery and seven-day retention cleanup.
- Backend `src/services/liveReplayQuota.js`: read-only project-wide monthly/storage quota summary.
- Backend `supabase/migrations/20261114084400_live_replay_storage_quota.sql`: service-role-only metadata/quota tables, quota functions and private bucket.

## 3. Current production configuration and evidence

Read-only checks on 2026-12-09 found:

- Render startup logs report `replayEnabled: true`; the replay feature gate and build-plan confirmation flag are therefore active.
- Dedicated LiveKit Egress credentials are configured; the read-only Egress API authentication check succeeded.
- Supabase Storage S3 credentials are configured; the read-only S3 ListObjects authorization check succeeded.
- Production `live_stream_replays` currently has 0 rows (0 active, 0 ready).
- The private `live-replays` bucket currently has 0 objects and 0 bytes.
- The quota ledger has no active reservation. Its last persisted month is November 2026 with 101 seconds used; because there is no active reservation, the next quota reservation rolls the ledger to December and resets monthly counters.

The previous 2026-11-20 snapshot showing one 43-second ready replay and one MP4 object is historical. That object is no longer present in the current snapshot, consistent with the seven-day retention/cleanup lifecycle. Do not use the older row/object as evidence of current storage usage.

No test recording was started during this audit. Provider credential checks and an empty storage bucket do not prove end-to-end recording, upload, signed playback, deletion or retention.

## 4. Creator-facing controls and quota visibility

Backend PR #259 is merged and deployed. The authenticated `GET /live/replays/config` response now includes a read-only `quota` summary:

- Project-wide monthly used, reserved and remaining seconds.
- Whether a new 5-minute reservation can be started.
- The reason recording is blocked (disabled, another active replay, monthly limit, or storage limit).
- Storage headroom, 48 MB per-file limit and seven-day retention.

Frontend PR #399 is merged as `ddae3c5ebb3f2ac5b100ba67739f6534e9940604` and deployed to the production alias `zannychat.vercel.app` (deployment `dpl_nprs5krinBWgrbcTEKD94MJf96Uq`, READY). Native and web LIVE creator controls now show the project-wide remaining allowance, disable new recordings when quota is unavailable or blocked, and explain the 5-minute/48 MB/7-day limits before recording. The backend start endpoint remains the authoritative reservation gate. Vercel's post-deploy runtime error aggregation found no runtime errors in the first hour; this is platform health evidence, not physical replay acceptance.

Guest and viewer clients must never inherit creator recording controls. Server-issued roles, not navigation parameters, remain authoritative.

## 5. Feature gate and safety behavior

The backend only enables recording when all of the following are true:

- `LIVEKIT_REPLAY_ENABLED=true`.
- `LIVEKIT_REPLAY_BUILD_PLAN_CONFIRMED=true`.
- Dedicated Egress credentials and webhook configuration are valid.
- Private Supabase S3 storage configuration is valid.
- Monthly quota and storage headroom can be reserved.

Fail-closed requirements:
- No public-bucket fallback.
- No client-side S3 credentials.
- No recording when quota cannot be reserved or quota status is unavailable.
- No playback URL without checking the original stream audience, invite/follow rules, moderation and bidirectional block rules.
- Do not increase the 50-minute monthly cap, 48 MB file cap or 700 MB storage ceiling to work around a free-tier limit.
- Do not enable paid overage or upgrade plans without explicit owner approval.

## 6. Required physical-device acceptance

1. Confirm the actual LiveKit Build plan and current provider-side Egress usage in the LiveKit dashboard.
2. Confirm the actual Supabase Free tier and Storage/egress usage in the Supabase dashboard.
3. Use two authenticated test accounts and two registered physical devices.
4. Start a LIVE as creator A and start a replay; verify the creator-only control and five-minute automatic stop.
5. Verify the Egress completion webhook signature, duration/size validation, private MP4 upload, quota finalization and replay status transition to `ready`.
6. Verify signed playback for an eligible viewer and denial for non-followers, non-invited private viewers, blocked users and users denied by moderation.
7. Verify owner deletion removes the private object and retention cleanup deletes expired objects after seven days.
8. Verify monthly reservation and 700 MB storage guards refuse starts at the cap.
9. Confirm provider-side Egress use remains within the 60-minute free allowance.

Do not create a production recording just to satisfy this checklist. Use a controlled test LIVE and stop if provider-side remaining quota cannot be confirmed.

## 7. Cost decision

A limited replay pilot is designed to fit the published free quotas, with a 10-minute Egress margin and 300 MB Storage margin. It is not unlimited recording and is not a separate allowance per creator. If the provider plan or remaining allowance is uncertain, or if the backend cannot read quota/storage state, the app must refuse new recordings.

No paid service or extra infrastructure is required by this design. Physical two-account/device acceptance remains open; until it passes, describe replay as a limited creator feature, not a guaranteed recording service.

---
**Status:** Free-tier limits and app-side caps are documented; production configuration checks pass; quota transparency is live on production; current replay storage is empty. End-to-end physical-device recording/playback/deletion/retention acceptance is still open.
