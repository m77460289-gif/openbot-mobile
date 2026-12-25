# انتشار — Openbot Mobile

## ۱. نمای کلی

انتشار رسمی نسخه ۰.۲ به بعد **خودکار با GitHub Actions** انجام می‌شود: workflow `.github/workflows/android-release.yml` روی runner اوبونتو APK امضاشده و بسته هاست را می‌سازد، تست‌های لازم را اجرا می‌کند، checksum تولید می‌کند و همه را در GitHub Release منتشر می‌کند. EAS Build به‌عنوان مسیر جایگزین/داخلی حفظ شده است.

فایل‌های هر انتشار در GitHub Release:

| فایل | توضیح |
|---|---|
| `openbot-mobile-<version>-vc<code>-arm64-v8a.apk` | APK امضاشده با کلید release برای گوشی‌های ۶۴بیتی ARM (پیشنهادی؛ حدود ۲۳MB) |
| `openbot-mobile-<version>-vc<code>-armeabi-v7a.apk` | APK امضاشده برای دستگاه‌های ۳۲بیتی ARM (v7a) |
| `openbot-mobile-<version>-vc<code>-x86.apk` | APK امضاشده برای شبیه‌ساز/دستگاه‌های x86 |
| `openbot-mobile-<version>-vc<code>-x86_64.apk` | APK امضاشده برای شبیه‌ساز/دستگاه‌های x86_64 |
| `openbot-mobile-<version>-vc<code>-universal.apk` | APK امضاشده شامل هر چهار ABI (بزرگ‌تر؛ برای وقتی معماری دستگاه معلوم نیست) |
| `host.js` | باندل تک‌فایلی هاست Bun (حدود ۱۷۵KB) |
| `install-host.sh` | نصب‌کننده مستقل (`scripts/install-host-remote.sh`) که `host.js` را دانلود و SHA-256 آن را بررسی می‌کند |
| `SHA256SUMS.txt` | checksum SHA-256 هر هشت فایل بالا (فرمت `sha256sum`) |

اپ برای «راه‌اندازی خودکار هاست» از `https://github.com/m77460289-gif/openbot-mobile/releases/latest/download` استفاده می‌کند (قابل بازنویسی در زمان build با `EXPO_PUBLIC_HOST_RELEASE_BASE`). بنابراین هر انتشار جدید باید همه این هشت فایل را با هم داشته باشد.

## ۲. انتشار با GitHub Actions (مسیر اصلی)

### ۲.۱ پیش‌نیازها (یک‌بار)

- مخزن GitHub: `m77460289-gif/openbot-mobile`
- Secrets مخزن (Settings → Secrets and variables → Actions):

| Secret | مقدار |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | خروجی `base64 -w0 openbot-release.jks` (کلید امضای EAS نسخه vc9) |
| `ANDROID_KEYSTORE_PASSWORD` | رمز keystore |
| `ANDROID_KEY_ALIAS` | alias کلید (در keystore صادرشده از EAS: `e5c8fb1ade8b8175714bdda36588bc64`) |
| `ANDROID_KEY_PASSWORD` | رمز کلید |

> کلید امضا باید همان کلید vc9 باشد تا ارتقای مستقیم از v0.1.0 بدون حذف اپ ممکن باشد. گواهی مورد انتظار (SHA-256): `86214ba8…bf73f`. فایل keystore و رمزها هرگز در مخزن یا لاگ‌ها قرار نمی‌گیرند؛ نسخه پشتیبان خارج از git نگه‌داری می‌شود.

### ۲.۲ اجرای workflow

**نسخه تست (Pre-release):**

```bash
gh workflow run android-release.yml --ref main \
  -f version=0.2.0-rc.1 -f version_code=10 -f tag=v0.2.0-rc.1 \
  -f prerelease=true -f publish=true
```

**نسخه نهایی:** یا با push تگ (`git tag v0.2.0 && git push origin v0.2.0`) که نسخه/versionCode را از `apps/mobile/app.json` می‌خواند، یا با dispatch:

```bash
gh workflow run android-release.yml --ref main \
  -f version=0.2.0 -f version_code=12 -f tag=v0.2.0 \
  -f prerelease=false -f publish=true
```

> برای انتشار مجدد یک تگ موجود (مثل افزودن ABIهای بیشتر به `v0.2.0`)، `version_code` را در `app.json` و ورودی workflow افزایش بده (vc12) تا نصب ارتقایی روی build قبلی (vc11) ممکن باشد. workflow فایل‌های جدید را با `--clobber` جایگزین می‌کند و assetهای قدیمی که دیگر در `dist/` نیستند (مثل `openbot-mobile-0.2.0-vc11.apk`) را حذف می‌کند؛ تگ نیز باید به همان commit ساخته‌شده اشاره کند (`git tag -f v0.2.0 <commit> && git push -f origin v0.2.0`).

ورودی‌های `workflow_dispatch`:

| ورودی | پیش‌فرض | توضیح |
|---|---|---|
| `version` | `version` در `app.json` | نسخه اپ؛ اگر `-` داشته باشد Pre-release است |
| `version_code` | `android.versionCode` در `app.json` | باید از انتشار قبلی بزرگ‌تر باشد (vc10 برای rc، vc11 برای اولین 0.2.0 تک‌معماری، vc12 برای 0.2.0 چندمعماری، vc13 برای 0.2.1، vc14 برای 0.2.2، vc15 برای 0.2.3، vc16 برای 0.2.4) |
| `tag` | `v<version>` | تگ انتشار |
| `prerelease` | خودکار از روی `-` در version | علامت Pre-release |
| `publish` | `true` | اگر `false` باشد فقط artifact آپلود می‌شود و Release منتشر نمی‌شود |
| `release_base` | `https://github.com/<repo>/releases/latest/download` (یا URL همین تگ وقتی publish=true) | مقدار `EXPO_PUBLIC_HOST_RELEASE_BASE` تزریق‌شده به build |

مراحل workflow: checkout → Node 22، Bun 1.4.5، JDK 17، Android SDK (platform 37، build-tools 37.0.0، NDK 27.1.12297006، CMake 3.30.5) → `bun install --frozen-lockfile` → `bun run typecheck` + `bun run host:test` + `bun run mobile:test` + `bun run host:build` → decode keystore → نوشتن version/versionCode در `app.json` → `expo prebuild --clean --platform android --no-install` → `./gradlew assembleRelease` با `EXPO_PUBLIC_BUILD_CHANNEL=release` و متغیرهای `ANDROID_KEYSTORE_*` (با ABI splits پنج APK می‌سازد) → کپی پنج APK با نام‌گذاری variantها → `python3 scripts/check-apk-compat.py --version "$BUILD_VERSION" --version-code "$BUILD_VERSION_CODE" dist/*.apk` (بسته/نسخه/SDK/سخت‌سازی/هم‌راستایی ۱۶KB کتابخانه‌های ۶۴بیتی/گواهی V2) و بررسی گواهی با `apksigner verify --print-certs` و بررسی ABIهای داخل هر APK با `unzip` → ساخت `SHA256SUMS.txt` و artifact → انتشار GitHub Release با `gh` (برای تگ موجود: آپلود `--clobber`، حذف assetهای قدیمی خارج از `dist/` و ویرایش Release؛ برای تگ جدید: ساخت Release با `--target $GITHUB_SHA` تا workflow دوباره با push تگ اجرا نشود).

> نکته: `with-release-signing.js` فقط زمانی `signingConfigs.release` را تزریق می‌کند که `ANDROID_KEYSTORE_PATH` در محیط ست باشد؛ در نتیجه buildهای EAS یا محلی بدون این متغیر تغییر نمی‌کنند.

### ۲.۳ پس از انتشار (بررسی)

- Release نباید draft باشد؛ نسخه‌های `-rc.N` باید prerelease و نسخه پایدار `latest` باشند.
- assetها: پنج APK (چهار ABI + `universal`) + `host.js` + `install-host.sh` + `SHA256SUMS.txt`؛ `sha256sum -c SHA256SUMS.txt` روی فایل‌های دانلودشده سبز باشد.
- هر APK با `apksigner verify --print-certs` همان گواهی vc9 را نشان دهد و `versionCode`/`versionName` درست باشد؛ ABIهای داخل هر APK با نام variant مطابق باشند (`arm64-v8a`، `armeabi-v7a`، `x86`، `x86_64` و `universal` شامل هر چهار ABI).
- `python3 scripts/check-apk-compat.py --version <version> --version-code <code> <همه پنج APK>` سبز باشد (گواهی V2، همراستایی ۱۶KB/۴KB، manifest سخت‌شده، `compileSdk ≥ 37`).
- یادداشت انتشار شامل راهنمای کوتاه نصب روی اندروید ۱۶/۱۷ باشد (عدم غیرفعال‌سازی Play Store/Play Protect، دامنهٔ ۲۰۲۶: فقط استورهای همکار در ۴ کشور، عدم اجرا در کشورهای تحریم جامع، حساب‌های ADC/Play و حساب رایگان Limited distribution تا ۵۰ دستگاه، نصب با ADB یا advanced flow، لینک `docs/ANDROID-17.md`).
- روی دستگاه: نصب روی نسخه قبلی (`adb install -r`) بدون حذف داده، راه‌اندازی خودکار هاست، اتصال، چت، اعلان و بررسی پنهان‌بودن بخش عیب‌یابی (چک‌لیست `docs/TEST-PLAN.md`).

## ۳. EAS Build (مسیر جایگزین/داخلی)

### ۳.۱ راه‌اندازی اولیه (یک‌بار)

```bash
cd apps/mobile
eas login
eas init                       # پروژه EAS می‌سازد و extra.eas.projectId را به app.json اضافه می‌کند
eas build:configure            # در صورت نبود eas.json
```

`apps/mobile/eas.json` شامل پروفایل‌های زیر است:

| پروفایل | خروجی | کاربرد |
|---|---|---|
| `development` | development client (داخلی) | تست با ماژول‌های بومی |
| `preview` | APK داخلی | نصب مستقیم روی گوشی برای تست میدانی |
| `release-apk` | APK انتشار (autoIncrement) | تست پیکربندی انتشار و انتشار مستقیم |
| `production` | AAB (autoIncrement) | ارسال به Play Store |

### ۳.۲ ساخت با EAS

```bash
cd apps/mobile
EAS_SKIP_AUTO_FINGERPRINT=1 eas build --platform android --profile preview
EAS_SKIP_AUTO_FINGERPRINT=1 eas build --platform android --profile release-apk
eas build --platform android --profile production     # AAB برای Play Store
eas submit --platform android --profile production    # اختیاری
```

نکات EAS:

- **Fingerprint:** اگر روی «Computing the project fingerprint» گیر کرد، `EAS_SKIP_AUTO_FINGERPRINT=1` را ست کنید.
- **محدودیت جغرافیایی:** خطای `403 AccessDenied ... not available in your location` یعنی IP فعلی اجازه ندارد؛ VPN روشن کنید (آپلود و build در فضای ابری انجام می‌شود).
- **دانلود خروجی:** URL را از `eas build:view <id> --json` بگیرید و در صورت قطع شدن با `curl -C - -o app.apk "<url>"` ادامه دهید.
- **versionCode:** با `versionSource: remote` مقدار `android.versionCode` در `app.json` نادیده گرفته می‌شود؛ برای buildهای GitHub Actions/محلی مقدار `app.json` ملاک است.

## ۴. ساخت محلی (برای توسعه‌دهنده)

```bash
cd apps/mobile
bun node_modules/expo/bin/cli prebuild --clean --platform android --no-install
cd android && ./gradlew assembleRelease       # نیازمند Android SDK 37، NDK 27.1.12297006، CMake 3.30.5، JDK 17
```

خروجی `assembleRelease` پنج APK در `android/app/build/outputs/apk/release/` است: `app-arm64-v8a-release.apk`، `app-armeabi-v7a-release.apk`، `app-x86-release.apk`، `app-x86_64-release.apk` و `app-universal-release.apk`. برای امضای release محلی: `ANDROID_KEYSTORE_PATH`، `ANDROID_KEYSTORE_PASSWORD`، `ANDROID_KEY_ALIAS`، `ANDROID_KEY_PASSWORD` را ست کنید (پلاگین `with-release-signing.js`). بدون آن build با کلید debug امضا می‌شود.

### نکات فنی build

- **عبور از پروکسی VPN برای ترافیک محلی (config plugin):** پلاگین `apps/mobile/plugins/with-local-proxy-bypass.js` در `app.json` ثبت شده و در prebuild فایل `LocalProxyBypass.kt` را در پکیج اپ می‌سازد و `LocalProxyBypass.install()` را در `MainApplication.onCreate()` درج می‌کند. اگر الگوی `onCreate` پیدا نشود، build با خطا متوقف می‌شود تا هرگز APK بدون bypass ساخته نشود. در RN 0.88 اندروید از AAR آماده `com.facebook.react:react-android` استفاده می‌شود و پچ‌کردن سورس `node_modules/react-native` در APK اثری ندارد (در vc8 تأیید شد)؛ به همین دلیل از پلاگین استفاده می‌شود.
- **سخت‌سازی امنیتی (config plugin):** `plugins/with-security-hardening.js` (بعد از `expo-build-properties`) فایل‌های `network_security_config.xml` (cleartext فقط برای `localhost`/`127.0.0.1`)، `data_extraction_rules.xml` و `backup_rules.xml` (exclude همه دامنه‌ها) را می‌سازد و در manifest این‌ها را ست می‌کند: `allowBackup=false`، `fullBackupContent`، `dataExtractionRules`، `networkSecurityConfig`، `usesCleartextTraffic=false` و `<queries><package android:name="com.termux"/></queries>`.
- **مجوزها:** `app.json` فقط `POST_NOTIFICATIONS` را اعلام می‌کند (`INTERNET` و `VIBRATE` از کتابخانه‌ها می‌آیند و `com.termux.permission.RUN_COMMAND` در manifest ماژول `termux-runner` است). مجوزهای حساس در `blockedPermissions` مسدود شده‌اند: `CAMERA`، `RECORD_AUDIO`، `READ_MEDIA_IMAGES/VIDEO/AUDIO/VISUAL_USER_SELECTED`، `READ/WRITE_EXTERNAL_STORAGE`، مخاطبین، موقعیت (fine/coarse/background)، تقویم، SMS، تماس/phone state/call log، `SYSTEM_ALERT_WINDOW`، `REQUEST_INSTALL_PACKAGES`، `BODY_SENSORS`، `ACTIVITY_RECOGNITION`.
- **ABI splits (config plugin):** `plugins/with-abi-splits.js` در `app.json` (بعد از `with-release-signing`) در prebuild بلوک `splits.abi` را با `enable true`، `universalApk true` و چهار ABI (`armeabi-v7a`، `arm64-v8a`، `x86`، `x86_64`) در `app/build.gradle` تزریق می‌کند؛ در نتیجه `assembleRelease` پنج APK می‌سازد. `buildArchs` در `expo-build-properties` باید با `SPLIT_ABIS` در این پلاگین هم‌گام بماند تا کتابخانه‌های بومی برای هر چهار ABI کامپایل شوند (پیش‌ساخته‌های `react-android` و Hermes و کتابخانه‌های Fresco/Glide/DataStore همه چهار ABI را دارند).
- **کوچک‌سازی APK:** `expo-build-properties` با `buildArchs: ["armeabi-v7a", "arm64-v8a", "x86", "x86_64"]`، `enableMinifyInReleaseBuilds`، `enableShrinkResourcesInReleaseBuilds`، `useLegacyPackaging: true`، `networkInspector: false`، `usesCleartextTraffic: false`؛ و حذف وابستگی‌های `expo-camera`، `expo-haptics`، `expo-intent-launcher`، `expo-localization` و صفحه اسکن QR. هر APK معماری فقط `.so`های همان ABI را دارد (arm64 حدود ۲۳MB)؛ `universal` همه چهار ABI را دارد و بزرگ‌تر است.
- **بدون بخش‌های دیباگ در release:** `EXPO_PUBLIC_BUILD_CHANNEL=release` + پلاگین Babel در `apps/mobile/babel.config.js` که `console.*` و `debugger` را از سورس اپ حذف می‌کند؛ `DIAGNOSTICS_ENABLED` فقط در کانال `dev` روشن است.
- **آیکون/اسپلش:** از `assets/` خوانده می‌شوند؛ برای تغییر، `bun run scripts/generate-assets.ts` را اجرا و دوباره build کنید.
- **فونت‌ها و آیکون‌ها:** Vazirmatn/Inter و Ionicons در باندل هستند؛ اپ در زمان اجرا به CDN فونت وابسته نیست.
- **نصب روی MIUI:** اگر `adb install` با `INSTALL_FAILED_USER_RESTRICTED` رد شد، در Developer options گزینه‌های «Install via USB» و «USB debugging (Security settings)» را روشن کنید؛ در صورت ادامه، APK را از فایل‌منیجر گوشی باز و دستی نصب کنید.
- **سازگاری با اندروید ۱۵–۱۷ و دستگاه‌های ۱۶KB-page:** build با `compileSdk 37` (Android 17) و `targetSdk 36` انجام می‌شود؛ کتابخانه‌های ۶۴بیتی (`arm64-v8a`، `x86_64`) باید ELF64 با `PT_LOAD ≥ 0x4000` و کتابخانه‌های ۳۲بیتی ELF32 با `PT_LOAD ≥ 0x1000` باشند (`scripts/check-apk-compat.py` این را برای هر پنج APK بررسی می‌کند؛ در v0.2.2 هر ۲۸ کتابخانهٔ arm64/x86_64 و ۱۱۲ کتابخانهٔ universal سبز بودند). تأییدیهٔ توسعه‌دهندهٔ اندروید از ۳۰ سپتامبر ۲۰۲۶ فقط برای نصب از ۷ استور همکار (Google Play، HONOR، OPPO، Galaxy Store، Transsion Palm، vivo، Xiaomi GetApps) در برزیل/اندونزی/سنگاپور/تایلند اجرا می‌شود؛ نصب مستقیم APK و استورهای غیرهمکار در ۲۰۲۶ مشمول نیستند و روی دستگاه‌های کشورهای تحت تحریم جامع (از جمله ایران) بررسی اجرا نمی‌شود. در ۲۰۲۷ بررسی روی همهٔ اپ‌ها/دستگاه‌های certified جهانی می‌شود: کاربر می‌تواند از ADB یا advanced flow استفاده کند؛ برای نصب عادی «همه» حساب **Full distribution** در Android Developer Console (۲۵ دلار + احراز هویت با مدرک دولتی) یا حساب تأییدشدهٔ Play Console/انتشار در Play یا استور همکار لازم است؛ حساب رایگان **Limited distribution** (بدون مدرک دولتی، حداکثر ۵۰ دستگاه با دعوت QR/لینک و تأیید کاربر) برای دوستان/خانواده/آزمایش است. راهنمای کاربر و چک‌لیست «نصب شد ولی باز نمی‌شود»: `docs/ANDROID-17.md`.

## ۵. بسته هاست (سمت Termux)

- ساخت باندل: `bun run host:build` → `apps/host/dist/host.js` (تک‌فایل، حدود ۱۷۵KB).
- **نصب‌کننده انتشار (`scripts/install-host-remote.sh` → در Release با نام `install-host.sh`):** بدون نیاز به مخزن؛ `host.js` و `SHA256SUMS.txt` را از `OPENBOT_RELEASE_BASE` (پیش‌فرض `.../releases/latest/download`) دانلود، SHA-256 را بررسی، `host.js` را در `~/.local/share/openbot-mobile/app/host.js` نصب و wrapper `$PREFIX/bin/openbot-host` را می‌سازد. `$PREFIX/bin` را در `PATH` جلوتر از `~/.opencode/bin` قرار می‌دهد و OpenCode را با نشانه‌های هویت (`--version` + `--help`) اعتبارسنجی می‌کند؛ اگر Bun نباشد با نصب‌کننده رسمی نصب می‌کند و اگر OpenCode واقعی نباشد، روی Termux بسته رسمی را با `pkg update -y || true` + `DEBIAN_FRONTEND=noninteractive pkg install -y opencode` نصب می‌کند (نصب‌کننده `curl` فقط روی لینوکس غیر Termux استفاده می‌شود). گزینه‌های `--no-prereqs` (غیرفعال‌سازی نصب پیش‌نیازها)، `--start`، `OPENBOT_HOST_BUNDLE` (استفاده از فایل محلی)، `OPENBOT_INSTALL_DIR`، `OPENBOT_RELEASE_BASE`.
- **نصب‌کننده مخزن (`scripts/install-host.sh`):** برای توسعه‌دهنده‌ها؛ باندل را محلی با `bun build --target=bun` می‌سازد و همان wrapper را نصب می‌کند؛ OpenCode را اعتبارسنجی می‌کند و روی Termux در صورت نبود با `pkg` نصب می‌کند (هشدار می‌دهد که نصب‌کننده‌های `curl`/npm/bun روی Termux کار نمی‌کنند).
- **بررسی و نصب OpenCode در اپ (0.2.1):** کارت `OpenCodeSetup` در تنظیمات/خوش‌آمد از اسکریپت‌های ثابت `lib/opencodeScripts.ts` استفاده می‌کند (اسکن کامل `PATH`/`dpkg-query`/فایل‌سیستم + تأیید هویت؛ نصب خودکار فقط از بسته رسمی Termux و بدون نصب دوباره اگر OpenCode واقعی موجود باشد). جزئیات در `docs/ARCHITECTURE.md` و `docs/SECURITY.md`.
- **راه‌اندازی خودکار از اپ:** اسکریپت `buildSetupScript` در `apps/mobile/src/lib/hostSetup.ts` همین مسیر را از داخل Termux اجرا می‌کند (جزئیات در `docs/ARCHITECTURE.md` و `docs/SECURITY.md`).
- نسخه هاست (`HOST_VERSION` در `packages/contracts/src/index.ts`)، `version` در `package.json`ها و `version` اپ در `app.json` را همگام نگه دارید.

## ۶. چک‌لیست انتشار

### قبل از build

- [ ] `bun run typecheck` بدون خطا
- [ ] `bun run host:test` همه سبز (۶۷ pass، ۳ skip)
- [ ] `bun run mobile:test` همه سبز (۷۴ تست bidi/i18n، سنجاق، نقل‌قول، جست‌وجو، پیش‌نویس، نخوانده و کنترل هاست؛ ۳۱۶ expect)
- [ ] `OPENBOT_REAL_TEST=1 bun test apps/host/test/real-opencode.test.ts` سبز
- [ ] `cd apps/mobile && bun run export:android` موفق
- [ ] پس از build: `python3 scripts/check-apk-compat.py --version <version> --version-code <code> <APKها>` سبز (گواهی V2، همراستایی ۱۶KB/۴KB، manifest سخت‌شده)
- [ ] چک‌لیست میدانی `docs/TEST-PLAN.md` بخش ۴ روی دستگاه(ها) تأیید شده (شامل تست ارتقا از نسخه قبلی و راه‌اندازی خودکار)
- [ ] به‌روزرسانی `version`/`versionCode` در `apps/mobile/app.json`، `HOST_VERSION` در `packages/contracts/src/index.ts` و `version` در `package.json`ها
- [ ] بازبینی متن‌های فارسی/انگلیسی
- [ ] بررسی مجدد مجوزها و سیاست حریم خصوصی

### Play Store (نسخه‌های آینده)

- [ ] حساب Play Console + پرداخت ثبت‌نام (یک‌بار)
- [ ] ساخت App در Console با package `app.openbotmobile.mobile`
- [ ] آپلود AAB (production) در Internal testing → Closed testing → Production
- [ ] Privacy Policy عمومی (صفحه GitHub Pages یا بخشی از README) — اپ داده‌ای جمع‌آوری نمی‌کند، اما به Termux/OpenCode وابسته است؛ این را شفاف بنویسید
- [ ] Data safety form: «No data collected/shared» (پیام‌ها و فایل‌ها فقط روی دستگاه می‌مانند و درخواست مدل توسط OpenCode به ارائه‌دهنده انتخابی کاربر انجام می‌شود)
- [ ] توضیح دسترسی‌ها: اعلان‌ها برای پایان پاسخ/تأییدیه؛ اجرای فرمان Termux برای راه‌اندازی خودکار هاست؛ انتخاب فایل از طریق Picker سیستمی (بدون مجوز دوربین/میکروفون/حافظه)
- [ ] محتوای Listing: عنوان، توضیح کوتاه/بلند، آیکون ۵۱۲px، گرافیک feature، حداقل ۲ اسکرین‌شات (فارسی و انگلیسی)
- [ ] Target API level مطابق الزام فعلی Play (Expo SDK 58 به‌روز است؛ پیش از ارسال بررسی کنید)

### Android Developer Console (نصب مستقیم روی اندروید ۱۶/۱۷)

- [ ] ثبت بسته `app.openbotmobile.mobile` با گواهی امضای `86214ba845c21d69299bddb0ca2238c5fc25641d138a5777cc0e6c227c9bf73f` در Android Developer Console برای نصب عادی «همه» در ۲۰۲۷ (و نصب از استورهای همکار در ۴ کشور از ۳۰ سپتامبر ۲۰۲۶): حساب **Full distribution** (۲۵ دلار + احراز هویت با مدرک دولتی) یا حساب تأییدشدهٔ Play Console/انتشار در Play یا استور همکار. حساب رایگان **Limited distribution** (بدون مدرک دولتی، حداکثر ۵۰ دستگاه با دعوت QR/لینک و تأیید کاربر) فقط برای دوستان/خانواده/آزمایش است و توزیع عمومی نیست. نصب مستقیم APK در ۲۰۲۶ مشمول بررسی نیست و روی دستگاه‌های کشورهای تحت تحریم جامع (از جمله ایران) بررسی اجرا نمی‌شود (FAQ گوگل، ۲۰۲۶-۰۹-۳۰). جزئیات: `docs/ANDROID-17.md`. این کار حساب شخصی نگه‌دارنده را می‌خواهد و هنوز انجام نشده است.

### GitHub Release (APK مستقیم)

- [ ] اجرای workflow (بخش ۲.۲) و سبز شدن همه مراحل
- [ ] بررسی Release: non-draft، `prerelease` درست، هشت asset (پنج APK + `host.js` + `install-host.sh` + `SHA256SUMS.txt`) و صحت `SHA256SUMS.txt`
- [ ] بررسی گواهی و ABIهای هر پنج APK و نصب ارتقایی روی دستگاه
- [ ] یادداشت انتشار: تغییرات، ارتقای دیتابیس (در صورت وجود)، سازگاری هاست
- [ ] برای نسخهٔ دارای پیام سنجاق‌شده (از 0.2.3): مهاجرت خودکار اسکیما v1→v2، حفظ پیام‌ها/سنجاق‌های قبلی و به‌روزرسانی هم‌زمان اپ و باندل هاست بررسی شود
- [ ] برای 0.2.3: ارتقای اپ/هاست هم‌زمان، کارکرد سنجاق/نقل‌قول/جست‌وجو روی APK و هاست منتشرشده بررسی شود (یادداشت انتشار باید به نیاز به `host.js` جدید برای سنجاق و جست‌وجو اشاره کند)
- [ ] برای 0.2.4: ارتقای اپ روی `0.2.3`/buildهای تست vc15 با حفظ داده، کارکرد روشن‌کردن خودکار/دستی هاست، پیش‌نویس‌های Composer و نخوانده/آخرین پیام روی APK منتشرشده بررسی شود (تغییرات فقط سمت اپ‌اند؛ API/WS و اسکیمای هاست تغییری ندارند و یادداشت انتشار باید این را شفاف بگوید)

## ۷. نسخه‌گذاری و سازگاری

- نسخه‌گذاری معنایی: MAJOR.MINOR.PATCH برای اپ و هاست؛ `apiVersion` در `packages/contracts` فقط با تغییرات ناسازگار در REST/WS افزایش می‌یابد.
- نسخه‌های پیش‌انتشار با `-rc.N` (مثل `0.2.0-rc.1`) و به‌صورت GitHub Pre-release منتشر می‌شوند؛ `versionCode` آن‌ها باید کمتر از نسخه نهایی بعدی باشد (rc: 10، اولین 0.2.0 تک‌معماری: 11، 0.2.0 چندمعماری: 12، 0.2.1: 13، 0.2.2: 14، 0.2.3: 15، 0.2.4: 16).
- اپ در `/v1/info` مقدار `apiVersion` را می‌خواند؛ در صورت ناسازگاری، پیام به‌روزرسانی هاست نمایش داده می‌شود.
- مهاجرت‌های دیتابیس هاست فقط افزایشی باشند؛ مهاجرت جدید در انتهای `MIGRATIONS` در `db.ts` اضافه شود (نسخه فعلی v2: ستون `messages.pinned_at` و ایندکس سنجاق). ارتقا از v1 خودکار و بدون از دست رفتن داده است.
- **سازگاری اپ/هاست برای سنجاق و جست‌وجو (0.2.3):** مسیرهای `/v1/agents/:id/pins`، رویداد `message-pins-changed` و مسیر `/v1/agents/:id/messages/search` در هاست جدید اضافه شده‌اند؛ اپ جدید با هاست قدیمی سنجاق/جست‌وجو را نمی‌بیند (درخواست‌ها خطا می‌دهند). در 0.2.3 اپ و `host.js` با هم منتشر می‌شوند و یادداشت انتشار به به‌روزرسانی هاست اشاره می‌کند؛ اسکیمای دیتابیس از v1 به v2 به‌صورت خودکار و افزایشی مهاجرت می‌کند. نقل‌قول پیام فقط سمت اپ است و تغییری در قرارداد هاست ندارد.
- **سازگاری اپ/هاست در 0.2.4:** روشن‌کردن خودکار/دستی هاست، پیش‌نویس‌های Composer و نخوانده/آخرین پیام فقط سمت اپ‌اند. REST/WS (`apiVersion` ۱) و اسکیمای دیتابیس هاست (v2) نسبت به 0.2.3 تغییری ندارند؛ `HOST_VERSION` و باندل `host.js` برای هم‌نسخه‌ماندن با اپ به `0.2.4` ارتقا یافته‌اند، اما اپ `0.2.4` با هاست `0.2.3` هم کار می‌کند و ارتقای باندل هاست برای این سه قابلیت الزامی نیست. داده‌های اپ در ارتقا حفظ می‌شوند و کلیدهای جدید `kv` (`composer.draft.v1:<agentId>`، `chat.state.v1`) فقط اضافه می‌شوند.
- کش و وضعیت محلی اپ با کلیدهای نسخه‌دار (`settings.v1`, `events.lastSeq.v1`, `composer.draft.v1:<agentId>`, `chat.state.v1`) مدیریت می‌شود؛ تغییر ساختار هر کلید نیازمند کلید جدید یا مهاجرت/پاک‌سازی باشد. «پاک‌کردن کش» پیش‌نویس‌ها و وضعیت نخوانده را نگه می‌دارد؛ قطع اتصال/تغییر هاست آن‌ها را پاک می‌کند.

## ۸. بازگردانی (Rollback)

- GitHub Release: می‌توان Release را به‌عنوان Pre-release علامت زد یا حذف کرد؛ برای برگشت، نسخه سالم قبلی را دوباره به‌عنوان `latest` منتشر کنید (`publish=true` با تگ/نسخه قبلی و `versionCode` بالاتر یا آپلود دستی). `releases/latest` فقط Releaseهای non-prerelease و non-draft را نشان می‌دهد.
- Play Console: می‌توان انتشار را متوقف (Halt) کرد؛ برای بازگشت نسخه، build جدید با `versionCode` بالاتر از نسخه سالم قبلی بسازید (Play اجازه کاهش versionCode نمی‌دهد).
- هاست: کاربر می‌تواند با نصب دوباره باندل قبلی (`OPENBOT_HOST_BUNDLE=... ./scripts/install-host.sh`) یا تنظیم `OPENBOT_RELEASE_BASE` به نسخه قبلی برگردد؛ دیتابیس باید سازگار بماند (مهاجرت‌ها فقط افزایشی).
- در صورت خرابی دیتابیس: `host.db` با WAL در پوشه داده است؛ بازیابی از پشتیبان نیازمند `openbot-host stop` و جایگزینی فایل‌هاست.
