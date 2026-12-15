# CI validation checklist

The Android CI workflow must pass all of the following before the foundation is considered build-verified:

- Gradle Wrapper JAR checksum validation.
- Android SDK Platform 36 and Build Tools 36.0.0 provisioning.
- JVM unit tests via `testDebugUnitTest`.
- Debug APK assembly via `assembleDebug`.
- Debug APK artifact upload.

Physical-device installation and runtime behavior remain a separate validation stage.
