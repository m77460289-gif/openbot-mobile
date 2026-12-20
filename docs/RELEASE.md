# انتشار — Openbot Mobile

## ۱. پیش‌نیازها

- حساب رایگان [Expo](https://expo.dev) و نصب EAS CLI (`bun add -g eas-cli` یا `npm i -g eas-cli`)
- حساب Google Play Console (برای انتشار در Play Store؛ برای انتشار مستقیم APK کافی است APK را در GitHub Releases قرار دهید)
- روی گوشی: Termux + Bun + OpenCode برای تست build نهایی
- `apps/mobile/app.json` شامل `package: app.openbotmobile.mobile`، `version: 0.1.0`، `versionCode: 1` (در EAS با remote versioning خودکار بالا می‌رود)، `scheme: openbotmobile` و پلاگین‌هاست.

> نکته Termux: اگر `eas` روی گوشی اجرا نشد (به‌دلیل نیاز به Node/فضای حافظه)، می‌توانید مخزن را روی یک ماشین با Node 20+ کلون کنید و همان‌جا EAS Build را اجرا کنید؛ کد هاست و اپ تغییری نمی‌کند.

## ۲. راه‌اندازی اولیه EAS (یک‌بار)

```bash
cd apps/mobile
eas login
eas init                       # پروژه EAS می‌سازد و extra.eas.projectId را به app.json اضافه می‌کند
eas build:configure            # در صورت نبود eas.json (فایل نمونه در همین پوشه هست)
```

`apps/mobile/eas.json` شامل پروفایل‌های زیر است:

| پروفایل | خروجی | کاربرد |
|---|---|---|
| `development` | development client (داخلی) | تست با ماژول‌های بومی (دوربین/اعلان/فایل) |
| `preview` | APK داخلی | نصب مستقیم روی گوشی برای تست میدانی |
| `release-apk` | APK انتشار (autoIncrement) | تست دقیق پیکربندی انتشار و انتشار مستقیم در GitHub Release |
| `production` | AAB (autoIncrement) | ارسال به Play Store |

## ۳. ساخت

```bash
cd apps/mobile

# APK برای تست روی گوشی (بدون نیاز به Play Store)
eas build --platform android --profile preview

# APK با پیکربندی انتشار (autoIncrement، برای تست نهایی/انتشار مستقیم)
eas build --platform android --profile release-apk

# AAB برای Play Store
eas build --platform android --profile production

# (اختیاری) سابمیت خودکار به Play internal testing
eas submit --platform android --profile production
```

یا برای build محلی (نیازمند Android SDK/JDK؛ روی گوشی معمولاً موجود نیست):

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease   # یا bundleRelease
```

### نکات فنی build

- **عبور از پروکسی VPN برای ترافیک محلی (config plugin):** پلاگین `apps/mobile/plugins/with-local-proxy-bypass.js` در `app.json` ثبت شده و در prebuild (از جمله روی EAS) فایل `LocalProxyBypass.kt` را در پکیج اپ می‌سازد و `LocalProxyBypass.install()` را بعد از `super.onCreate()` در `MainApplication.kt` درج می‌کند. اگر الگوی `onCreate` در قالب جدید Expo پیدا نشود، پلاگین build را با خطا متوقف می‌کند تا هرگز APK بدون bypass ساخته نشود. دلیل استفاده از پلاگین به‌جای پچ `node_modules/react-native`: در RN 0.88 اندروید از AAR آماده `com.facebook.react:react-android` استفاده می‌شود و سورس پچ‌شده کامپایل نمی‌شود (در vc8 تأیید شد). صحت اعمال در APK با تست VPN روشن تأیید می‌شود: در لاگ VPN نباید درخواست `http://127.0.0.1:4780/...` از پروکسی دیده شود و WS باید وصل شود.
- **Fingerprint و شبکه موبایل:** اگر EAS روی «Computing the project fingerprint» گیر کرد، با `EAS_SKIP_AUTO_FINGERPRINT=1 eas build ...` اجرا کنید (تأییدشده روی Termux/شبکه موبایل).
- **محدودیت جغرافیایی آپلود:** خطای `403 AccessDenied ... service is not available in your location` هنگام upload به GCS یعنی IP فعلی اجازه ندارد؛ VPN را روشن کنید و build را دوباره اجرا کنید (آپلود و build در فضای ابری انجام می‌شود).
- **دانلود خروجی:** URL artifact از `eas build:view <id> --json` گرفته می‌شود؛ اگر دانلود قطع شد با `curl -C - -o app.apk "<url>"` ادامه دهید.
- **versionCode:** با `versionSource: remote`، مقدار `android.versionCode` در `app.json` نادیده گرفته می‌شود (EAS خودش افزایش می‌دهد و در `expo-constants` قابل خواندن است). عدد محلی را برای buildهای غیر EAS نگه دارید یا حذف کنید.
- **نصب روی MIUI:** اگر `adb install` با `INSTALL_FAILED_USER_RESTRICTED` رد شد، در Developer options گزینه‌های «Install via USB» و «USB debugging (Security settings)» را روشن کنید؛ در صورت ادامه، APK را از فایل‌منیجر گوشی باز و دستی نصب کنید.
- پلاگین `expo-build-properties` مقدار `android.usesCleartextTraffic = true` را تنظیم می‌کند تا اتصال HTTP به `127.0.0.1` (هاست محلی) در اندروید ۹+ کار کند. این ترافیک فقط به loopback/شبکه محلی است؛ در صورت تمایل به سخت‌گیری بیشتر می‌توان در `android/app/src/main/res/xml/network_security_config.xml` دامنه را به `127.0.0.1`/`localhost` محدود کرد (نیازمند prebuild و پیکربندی بومی).
- مجوزها: `CAMERA` و `POST_NOTIFICATIONS` در `app.json` اعلام شده‌اند؛ `RECORD_AUDIO` در `blockedPermissions` است.
- آیکون/اسپلش از `assets/` خوانده می‌شوند؛ برای تغییر، `bun run scripts/generate-assets.ts` (از ریشه مخزن) را اجرا و دوباره build کنید.
- برای Play Store باید `versionCode` با هر انتشار افزایش یابد؛ پروفایل `production` با `autoIncrement` این کار را خودکار انجام می‌دهد.
- فونت‌ها (Vazirmatn/Inter) و آیکون‌های Ionicons در باندل قرار می‌گیرند؛ اپ در زمان اجرا به CDN فونت وابسته نیست.

## ۴. بسته هاست (سمت Termux)

- ساخت باندل: `bun run host:build` → `apps/host/dist/host.js` (تک‌فایل، حدود ۱۷۵KB).
- نصب روی گوشی کاربر: `./scripts/install-host.sh` (از مخزن) — باندل را با `bun build --target=bun` می‌سازد و در `~/.local/share/openbot-mobile/app/host.js` نصب می‌کند + wrapper در `$PREFIX/bin/openbot-host`.
- برای انتشار بدون مخزن: فایل `host.js` را در GitHub Releases قرار دهید و کاربر با `OPENBOT_HOST_BUNDLE=/path/to/host.js ./scripts/install-host.sh` نصب کند (یا اسکریپت را طوری تغییر دهید که از URL دانلود کند). پیشنهاد V1: انتشار رسمی tarball + checksum SHA-256.
- نسخه هاست (`HOST_VERSION` در `packages/contracts/src/index.ts`) و `version` اپ را همگام نگه دارید.

## ۵. چک‌لیست انتشار

### قبل از build

- [ ] `bun run typecheck` بدون خطا
- [ ] `bun run host:test` همه سبز (۴۵ pass)
- [ ] `OPENBOT_REAL_TEST=1 bun test apps/host/test/real-opencode.test.ts` سبز
- [ ] `cd apps/mobile && bun run export:android` موفق
- [ ] چک‌لیست میدانی `docs/TEST-PLAN.md` بخش ۴ روی دستگاه(ها) تأیید شده
- [ ] به‌روزرسانی `version` در `apps/mobile/app.json` و `HOST_VERSION` در `packages/contracts/src/index.ts` (و `version` در package.jsonها در صورت نیاز)
- [ ] بازبینی متن‌های فارسی/انگلیسی و اسکرین‌شات‌ها
- [ ] بررسی مجدد مجوزها و سیاست حریم خصوصی

### Play Store

- [ ] حساب Play Console + پرداخت ثبت‌نام (یک‌بار)
- [ ] ساخت App در Console با package `app.openbotmobile.mobile`
- [ ] آپلود AAB (production) در Internal testing → Closed testing → Production
- [ ] Privacy Policy عمومی (صفحه GitHub Pages یا بخشی از README) — اپ داده‌ای جمع‌آوری نمی‌کند، اما به Termux/OpenCode وابسته است؛ این را شفاف بنویسید
- [ ] Data safety form: «No data collected/shared» (با توضیح اینکه پیام‌ها و فایل‌ها فقط روی دستگاه می‌مانند و درخواست مدل توسط OpenCode به ارائه‌دهنده انتخابی کاربر انجام می‌شود)
- [ ] توضیح دسترسی‌ها: دوربین فقط برای اسکن QR اتصال؛ اعلان‌ها برای پایان پاسخ/تأییدیه؛ دسترسی فایل از طریق Picker سیستمی
- [ ] محتوای Listing: عنوان، توضیح کوتاه/بلند، آیکون ۵۱۲px، گرافیک feature، حداقل ۲ اسکرین‌شات (فارسی و انگلیسی)
- [ ] Target API level مطابق الزام فعلی Play (Expo SDK 58 به‌روز است؛ پیش از ارسال بررسی کنید)

### GitHub Release (APK مستقیم)

- [ ] برچسب نسخه (`v0.1.0`) و انتشار APK از پروفایل `release-apk` (یا `preview` در صورت نیاز) + فایل `host.js` + checksum
- [ ] یادداشت انتشار: تغییرات، ارتقای دیتابیس (در صورت وجود)، سازگاری هاست
- [ ] راهنمای نصب سریع در صفحه Release

## ۶. نسخه‌گذاری و سازگاری

- نسخه‌گذاری معنایی: MAJOR.MINOR.PATCH برای اپ و هاست؛ `apiVersion` در `packages/contracts` فقط با تغییرات ناسازگار در REST/WS افزایش می‌یابد.
- اپ در `/v1/info` مقدار `apiVersion` را می‌خواند؛ در صورت ناسازگاری، پیام به‌روزرسانی هاست نمایش دهید (الان بررسی ساده است؛ برای آینده چک سخت‌گیرانه‌تر اضافه شود).
- مهاجرت‌های دیتابیس هاست فقط افزایشی باشند؛ مهاجرت جدید در انتهای `MIGRATIONS` در `db.ts` اضافه شود (نسخه فعلی v1).
- کش اپ با کلیدهای نسخه‌دار (`settings.v1`, `events.lastSeq.v1`) مدیریت می‌شود؛ تغییر ساختار کش نیازمند کلید جدید یا پاک‌سازی باشد.

## ۷. بازگردانی (Rollback)

- Play Console: می‌توان انتشار را متوقف (Halt) کرد؛ برای بازگشت نسخه، build جدید با `versionCode` بالاتر از نسخه سالم قبلی بسازید (Play اجازه کاهش versionCode نمی‌دهد).
- هاست: کاربر می‌تواند با نصب دوباره باندل قبلی (`OPENBOT_HOST_BUNDLE=... ./scripts/install-host.sh`) برگردد؛ دیتابیس باید سازگار بماند (مهاجرت‌ها فقط افزایشی).
- در صورت خرابی دیتابیس: `host.db` با WAL در پوشه داده است؛ بازیابی از پشتیبان نیازمند `openbot-host stop` و جایگزینی فایل‌هاست.
