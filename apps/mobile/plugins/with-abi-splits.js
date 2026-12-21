// Config plugin: emits one release APK per CPU architecture plus a universal
// APK that contains all architectures.
//
// Gradle's ABI splits produce app-<abi>-release.apk for every ABI listed here
// and app-universal-release.apk for the combined build. Keep SPLIT_ABIS in sync
// with expo-build-properties `android.buildArchs` in app.json so React Native
// and Expo modules compile native code for every split ABI.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// openbot-abi-splits';
const SPLIT_ABIS = ['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'];

function withAbiSplitsGradle(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error(`[with-abi-splits] unsupported build.gradle language: ${cfg.modResults.language}`);
    }
    const contents = cfg.modResults.contents;
    if (contents.includes(MARKER)) {
      return cfg;
    }

    const anchor = /(    signingConfigs\s*\{\s*\n\s*debug\s*\{)/;
    if (!anchor.test(contents)) {
      throw new Error('[with-abi-splits] could not find signingConfigs.debug in app/build.gradle');
    }

    const includes = SPLIT_ABIS.map((abi) => `"${abi}"`).join(', ');
    const splits = `    ${MARKER}
    splits {
        abi {
            reset()
            enable true
            universalApk true
            include ${includes}
        }
    }
`;
    cfg.modResults.contents = contents.replace(anchor, `${splits}$1`);
    return cfg;
  });
}

module.exports = function withAbiSplits(config) {
  return withAbiSplitsGradle(config);
};
