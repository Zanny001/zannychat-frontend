# Dependency override

Expo SDK 57 currently resolves @expo/fingerprint 0.20.17, whose published dependency range still selects minimatch 10.2.6. The 10.x line is affected by the December 2026 minimatch escape-output advisory; the patched 11.x line is 11.0.8 or later. The project pins 11.0.12 only beneath @expo/fingerprint until Expo widens its dependency range.

This is a build-tool-only override, not an application runtime dependency. It must remain only if the full Expo Android/iOS/web exports, native compile checks, and test suites pass. Remove it when the SDK 57-compatible upstream fingerprint release declares a patched range.

The lockfile pins the exact patched package and CI runs npm audit at the moderate threshold so this does not silently regress.
