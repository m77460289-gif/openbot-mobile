# Stable APK signing and update migration

## Why the current APK cannot update

The previous CI workflow built a debug APK on a fresh GitHub-hosted runner. Android Gradle Plugin generated a new debug keystore on each runner. Android requires the signing certificate of an installed package and its update to match; therefore a later APK signed by a different temporary debug key is rejected as a package conflict.

The private signing key used by those already-published APKs is not stored in the repository and cannot be reconstructed from the APK certificate. The first APK signed with the new persistent key therefore requires a one-time migration.

## One-time repository setup

1. Open the repository's Settings → Secrets and variables → Actions page.
2. Create a new repository secret named OPENBOT_DEBUG_SIGNING_BUNDLE.
3. Open the supplied OPENBOT_DEBUG_SIGNING_BUNDLE.txt file and copy its entire contents into the secret value. It contains exactly two lines: the PKCS12 keystore password on line 1 and the Base64-encoded PKCS12 keystore on line 2.
4. Save the secret. Do not paste it into issues, commits, workflow logs, or public files.

The workflow validates the key and uses it for every debug APK it publishes. It also compares the APK signer certificate with the keystore certificate before uploading or creating a release. The expected certificate SHA-256 fingerprint is B1:5F:F3:CC:01:B4:A9:19:57:C7:55:2A:2F:BD:1E:E7:47:6C:BE:32:01:45:29:8E:F4:33:DE:5B:C7:11:A1:60. The keystore itself stays in GitHub Actions' temporary runner directory and is never committed or uploaded as an artifact.

## One-time phone migration

The currently installed android-build-10 / android-build-12 APK was signed with a temporary CI key. It cannot be updated to the new persistent key because the corresponding private key no longer exists.

Before uninstalling the old app, write down any agent profile names and executable settings you need to recreate. The current app stores those profiles in private local SQLite storage and has no export/import feature; uninstalling deletes that local data.

After the first Release built with the persistent key is published:

1. Uninstall the old OpenBot Mobile app once.
2. Install the new APK from the latest GitHub Release.
3. Future versions signed with the same persistent key will install as normal updates without uninstalling.

The package name remains run.openbot.mobile. The app is not renamed and future builds keep the same signing identity.

## Signing scope and security

This is a stable **debug** signing key for pre-release testing builds, not a production release key. The repository is public, but the private keystore is stored only as an encrypted GitHub Actions secret. Keep that secret private. A production release should later use a separately managed release key with a stricter release process.
