# Android build validation

The Android CI workflow is defined in `.github/workflows/android-ci.yml`.

Every push to `main`, pull request targeting `main`, or manual workflow dispatch runs:

1. Wrapper JAR SHA-256 verification.
2. Android SDK Platform 36 and Build Tools 36.0.0 installation.
3. `testDebugUnitTest`.
4. `assembleDebug`.
5. Debug APK upload as a seven-day workflow artifact.

Local commands:

```bash
./gradlew testDebugUnitTest
./gradlew assembleDebug
```

A green workflow is required before considering the foundation build-verified. A CI pass does not replace installation and runtime testing on a physical Android device.
