// Config plugin: configures release signing from environment variables so CI
// (GitHub Actions) can build a properly signed release APK with the same
// upload key as EAS builds.
//
// Required env vars (only when signing outside EAS):
//   ANDROID_KEYSTORE_PATH      absolute path to the decoded .jks/.keystore file
//   ANDROID_KEYSTORE_PASSWORD  keystore password
//   ANDROID_KEY_ALIAS          key alias
//   ANDROID_KEY_PASSWORD       key password
//
// When ANDROID_KEYSTORE_PATH is unset (EAS builds, local dev), the plugin is a
// no-op and the generated template stays untouched.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// openbot-release-signing';

function withReleaseSigningGradle(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (!process.env.ANDROID_KEYSTORE_PATH) {
      return cfg;
    }
    if (cfg.modResults.language !== 'groovy') {
      throw new Error(`[with-release-signing] unsupported build.gradle language: ${cfg.modResults.language}`);
    }
    let contents = cfg.modResults.contents;
    if (contents.includes(MARKER)) {
      return cfg;
    }

    const signingAnchor = /(signingConfigs\s*\{\s*\n\s*debug\s*\{[\s\S]*?\n\s*\}\n)/;
    if (!signingAnchor.test(contents)) {
      throw new Error('[with-release-signing] could not find signingConfigs.debug in app/build.gradle');
    }
    const releaseSigning = `        ${MARKER}
        release {
            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
`;
    contents = contents.replace(signingAnchor, `$1${releaseSigning}`);

    const releaseBlock = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/;
    if (!releaseBlock.test(contents)) {
      throw new Error('[with-release-signing] could not find release signingConfig in app/build.gradle');
    }
    contents = contents.replace(releaseBlock, '$1signingConfig signingConfigs.release');
    cfg.modResults.contents = contents;
    return cfg;
  });
}

module.exports = function withReleaseSigning(config) {
  return withReleaseSigningGradle(config);
};
