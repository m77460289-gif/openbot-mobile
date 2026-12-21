# Openbot Mobile

اپ اندرویدی مستقل برای کار با عامل‌های هوش مصنوعی **کاملاً روی گوشی خودت** — بدون کامپیوتر، بدون VPS و بدون حساب ابری واسط.

- **اپ موبایل:** Expo SDK 58 / React Native 0.88 / TypeScript (پوشه `apps/mobile`)
- **هاست محلی:** Bun + TypeScript روی Termux (پوشه `apps/host`) — HTTP + WebSocket روی `127.0.0.1:4780` با SQLite و توکن Bearer
- **عامل:** OpenCode از طریق ACP (`opencode acp`) در MVP؛ معماری آداپتور برای Codex/Claude در V1 آماده است
- **نصب:** APK از GitHub Releases؛ راه‌اندازی هاست با یک ضربه از داخل اپ (بدون کلون‌کردن مخزن و بدون اسکن QR)
- **انتشار:** build و انتشار خودکار APK + بسته هاست با GitHub Actions (`.github/workflows/android-release.yml`)

> کد این پروژه کاملاً اصلی و با مجوز MIT است. هیچ کد یا دارایی‌ای از مخزن OpenBot (با مجوز PolyForm Noncommercial) کپی نشده است. پیش از انتشار عمومی در استور، وضعیت علامت تجاری نام «OpenBot» باید بررسی شود (به `docs/LICENSE-NOTES.md` نگاه کن).

---

## قابلیت‌های MVP (0.2.1)

- **راه‌اندازی خودکار هاست:** در صفحه خوش‌آمد دکمه «راه‌اندازی و اتصال خودکار» → اپ از طریق `RUN_COMMAND` در Termux نصب‌کننده رسمی را از آخرین GitHub Release دانلود می‌کند، SHA-256 را بررسی می‌کند، Bun و OpenCode را در صورت نبود نصب می‌کند (OpenCode روی Termux فقط از مخزن رسمی با `pkg install -y opencode`؛ روی لینوکس با نصب‌کننده رسمی)، هاست را اجرا/ری‌استارت می‌کند، URI جفت‌شدن را می‌خواند و خودکار وصل می‌شود. بدون کلون مخزن و بدون اسکن QR.
- **بررسی و نصب OpenCode در Termux:** کارت «بررسی و نصب OpenCode» در تنظیمات و صفحه خوش‌آمد → اسکن کامل `PATH`، متادیتای بسته‌های Termux (`dpkg-query`) و فایل‌سیستم `$HOME`/`$PREFIX`؛ فقط فایلی پذیرفته می‌شود که `--version` نشانه OpenCode + نسخه و `--help` عنوان OpenCode CLI و نشانه ACP بدهد. باینری‌های هم‌نام یا خراب (مثل `opencode-pty` یا باینری glibc/musl در `~/.opencode/bin`) با دلیل رد می‌شوند. نصب خودکار بسته رسمی `opencode` را با `pkg` نصب و دوباره بررسی می‌کند و اگر OpenCode واقعی از قبل نصب باشد دوباره نصب نمی‌کند.
- **اتصال:** ورود دستی آدرس + توکن یا چسباندن کد اتصال؛ لینک عمیق `openbotmobile://pair?...`؛ ذخیره توکن در SecureStore؛ بررسی اتصال و نمایش نسخه هاست و OpenCode (اسکنر QR/دوربین در ۰.۲ حذف شد)
- **عامل‌ها:** ساخت/ویرایش/حذف (با حفظ یا حذف فایل‌ها)/سنجاق/آرشیو؛ ایموجی و رنگ؛ دستورالعمل؛ پوشه کاری اختصاصی در `~/Openbot_mobile/agents/`؛ انتخاب مدل/Effort/حالت (build/plan)؛ سیاست تأیید `ask`/`auto`
- **چت:** استریم زنده متن و thinking؛ Markdown با بلوک کد و کپی؛ کارت tool call؛ پیام خطا و Retry؛ توقف turn؛ صف پیام‌ها و لغو تک‌تک؛ صفحه‌بندی تاریخچه
- **تأییدیه‌ها:** کارت تأیید با «یک‌بار / همیشه / رد»؛ صفحه مستقل تأییدیه‌های در انتظار؛ بنر در لیست عامل‌ها
- **پیوست‌ها:** عکس از گالری (Photo Picker سیستمی) و فایل از گوشی → آپلود به فضای کاری عامل و ارجاع در پیام
- **فایل‌ها:** مرور پوشه‌ها؛ مشاهده/ویرایش/ذخیره فایل متنی؛ پیش‌نمایش تصویر؛ ساخت فایل جدید؛ آپلود؛ حذف؛ اشتراک‌گذاری فایل
- **آفلاین:** کش عامل‌ها/پیام‌ها/تأییدیه‌ها در SQLite اپ؛ Outbox با `clientMessageId` و ارسال دقیقاً یک‌بار؛ اتصال مجدد خودکار WebSocket با Backoff؛ همگام‌سازی رویدادها با `seq`
- **اعلان‌ها:** اعلان محلی برای پایان پاسخ/خطا/درخواست تأیید وقتی اپ در پس‌زمینه است؛ لمس اعلان چت را باز می‌کند
- **فارسی/RTL:** رابط کامل دوزبانه فارسی/انگلیسی (پیش‌فرض فارسی)، وزیرمتن/Inter، تم روشن/تیره/سیستم
- **امنیت و داده‌ها:** بخش «امنیت و داده‌ها» در تنظیمات (چرخش توکن، پاک‌کردن کش، قطع اتصال)؛ `FLAG_SECURE` روی صفحات حساس؛ `allowBackup=false`؛ cleartext فقط برای loopback؛ مجوزهای حساس مسدود؛ APKهای تفکیک‌شده بر اساس معماری (`arm64-v8a`، `armeabi-v7a`، `x86`، `x86_64`) + `universal` با R8/minify
- **بدون بخش‌های دیباگ در انتشار:** صفحه «عیب‌یابی»/`/logs` و `console.*`/`debugger` فقط در buildهای داخلی (`dev`) هستند و در buildهای `preview`/`release` حذف/پنهان می‌شوند
- **APK کوچک‌تر:** حذف `expo-camera`، `expo-haptics`، `expo-intent-launcher`، `expo-localization`، حذف صفحه اسکن، R8 + shrinkResources + legacy packaging؛ هر APK معماری فقط کتابخانه‌های همان ABI را دارد (arm64 حدود ۲۳MB) و APK `universal` هر چهار ABI را یک‌جا دارد

جزئیات کامل در `docs/PRD.md`.

---

## شروع سریع (روی گوشی)

### ۱) نصب اپ

APK آخرین نسخه را از [GitHub Releases](https://github.com/m77460289-gif/openbot-mobile/releases/latest) دانلود و نصب کن. هر انتشار پنج APK هم‌نسخه و هم‌امضا دارد:

| فایل | مناسب برای |
|---|---|
| `openbot-mobile-<version>-vc<code>-arm64-v8a.apk` | گوشی‌های اندروید مدرن ۶۴بیتی (پیشنهادی برای اکثر گوشی‌ها؛ کم‌حجم‌ترین) |
| `openbot-mobile-<version>-vc<code>-armeabi-v7a.apk` | گوشی‌های قدیمی‌تر ۳۲بیتی ARM |
| `openbot-mobile-<version>-vc<code>-x86.apk` | شبیه‌ساز/دستگاه‌های x86 |
| `openbot-mobile-<version>-vc<code>-x86_64.apk` | شبیه‌ساز/دستگاه‌های x86_64 |
| `openbot-mobile-<version>-vc<code>-universal.apk` | هر چهار معماری در یک فایل (بزرگ‌تر؛ اگر مطمئن نیستی کدام را می‌خواهی) |

همه APKها حداقل Android 7.0 (minSdk 24) می‌خواهند و روی Android 12 تست شده‌اند؛ checksum همه فایل‌ها در `SHA256SUMS.txt` است.

### ۲) راه‌اندازی خودکار هاست (پیشنهادی)

1. Termux را از F-Droid نصب و یک بار باز کن (برای نصب خودکار Bun/OpenCode به اینترنت نیاز دارد).
2. اپ را باز کن و در صفحه خوش‌آمد «راه‌اندازی و اتصال خودکار» را بزن؛ درخواست مجوز `com.termux.permission.RUN_COMMAND` را تأیید کن.
3. اپ بقیه کارها را انجام می‌دهد: فعال‌کردن `allow-external-apps` در Termux (اگر فعال نباشد راهنمای دو دستور را نشان می‌دهد)، نصب `curl`/`unzip`/Bun در صورت نیاز، دانلود `SHA256SUMS.txt` و `install-host.sh` از GitHub Release، بررسی SHA-256، اجرای نصب‌کننده (نصب `host.js` و در صورت نبود OpenCode نصب آن با `pkg install -y opencode` روی Termux)، ری‌استارت هاست و اتصال خودکار.

اگر می‌خواهی دستی انجام دهی:

```bash
# در Termux
echo 'allow-external-apps=true' >> ~/.termux/termux.properties
termux-reload-settings
curl -fsSL https://github.com/m77460289-gif/openbot-mobile/releases/latest/download/install-host.sh | OPENBOT_RELEASE_BASE=https://github.com/m77460289-gif/openbot-mobile/releases/latest/download bash -s -- --start
```

برای نصب از مخزن (برای توسعه‌دهنده‌ها):

```bash
cd ~/Openbot_mobile
./scripts/install-host.sh      # ساخت bundle با bun build + نصب wrapper در $PREFIX/bin/openbot-host
openbot-host start             # اجرای هاست در پس‌زمینه + چاپ URI اتصال
```

> نصب‌کننده مخزن (`scripts/install-host.sh`) محلی می‌سازد؛ نصب‌کننده انتشار (`scripts/install-host-remote.sh` که در Release با نام `install-host.sh` منتشر می‌شود) `host.js` را از Release دانلود و SHA-256 آن را بررسی می‌کند. هر دو نصب‌کننده OpenCode را با بررسی هویت (`--version` + `--help`) تأیید می‌کنند و `$PREFIX/bin` را در `PATH` جلوتر از `~/.opencode/bin` قرار می‌دهند.

### ۳) بررسی و نصب OpenCode در Termux

اگر OpenCode نصب نیست یا مطمئن نیستی نسخه واقعی است، در تنظیمات اپ بخش «OpenCode در Termux» → «بررسی OpenCode در Termux» یا «نصب خودکار OpenCode». نصب خودکار در صورت نبود OpenCode واقعی همین دستور را در Termux اجرا می‌کند:

```bash
pkg update && pkg install -y opencode
```

سه روش آزمایش‌شده روی Termux/Android:

```bash
pkg update && pkg install -y opencode                                  # مخزن رسمی Termux (پیشنهادی؛ همان روش نصب خودکار)
apt update && apt install -y opencode                                  # همان بسته با APT
pkg update && apt-get download opencode && pkg install -y ./opencode_*.deb   # دانلود و نصب محلی .deb
```

> نصب‌کننده‌های رسمی OpenCode (`curl -fsSL https://opencode.ai/install | bash`، npm و bun) روی Termux کار نمی‌کنند: باینری‌های glibc/musl مخصوص لینوکس‌اند (روی اندروید با خطای `No such file or directory` مواجه می‌شوند) و npm پلتفرم android را رد می‌کند. بسته رسمی Termux `opencode` (نسخه ۲.۶.۶ تأیید شد) وابستگی‌های `bun`، `libc++` و `ripgrep` را خودکار نصب می‌کند.

دستورهای هاست:

```text
openbot-host start [--no-qr]  اجرای هاست در پس‌زمینه و چاپ QR/URI
openbot-host stop             توقف هاست
openbot-host restart [--no-qr] راه‌اندازی مجدد
openbot-host status           وضعیت، آدرس، وضعیت OpenCode و تعداد عامل‌ها
openbot-host logs [-n N] [-f] لاگ‌های هاست
openbot-host pair [--no-qr]   نمایش دوباره URI و QR اتصال
openbot-host token [rotate]   نمایش توکن یا چرخش آن (هنگام توقف هاست)
openbot-host doctor           عیب‌یابی محیط، دیتابیس، پورت و OpenCode
openbot-host uninstall [--purge] [--purge-workspaces]
```

متغیرهای محیطی: `OPENBOT_MOBILE_DATA` (پیش‌فرض `~/.local/share/openbot-mobile`)، `OPENBOT_MOBILE_WORKSPACES` (پیش‌فرض `~/Openbot_mobile/agents`)، `OPENBOT_MOBILE_PORT` (پیش‌فرض `4780`)، `OPENBOT_OPENCODE_CMD` (پیش‌فرض `opencode`)، `OPENBOT_LOG_LEVEL`، `OPENBOT_MAX_CONCURRENT_TURNS` (پیش‌فرض `2`)، `OPENBOT_IDLE_TIMEOUT_MS` (پیش‌فرض ۱۵ دقیقه).

> نکته: `openbot-host start` در Termux در صورت وجود `termux-wake-lock` آن را فعال می‌کند. برای جلوگیری از خواب‌رفتن CPU، بهینه‌سازی باتری Termux را غیرفعال کن.

### ۴) ساخت و توسعه اپ

```bash
cd apps/mobile
bun run start                  # Metro / Expo dev server (build داخلی با عیب‌یابی فعال)
```

در حالت توسعه می‌توانی با Expo Go یا development build وصل شوی (راه‌اندازی خودکار هاست و بررسی/نصب OpenCode فقط در buildهای بومی که ماژول `termux-runner` را دارند فعال است؛ در Expo Go کد اتصال/دستور دستی را استفاده کن و این دکمه‌ها فقط پیام «فقط در نسخه نصب‌شده اندروید» را نشان می‌دهند).

ساخت APK/AAB: انتشار رسمی با GitHub Actions انجام می‌شود (به `docs/RELEASE.md` نگاه کن)؛ EAS Build هم پشتیبانی می‌شود.

---

## ساختار مخزن

```text
Openbot_mobile/
  .github/workflows/
    android-release.yml     build + تست + انتشار خودکار APK/host.js/install-host.sh با GitHub Actions
  apps/
    mobile/                 اپ Expo / React Native (app/ routes، src/lib، src/store، src/components)
      modules/termux-runner ماژول بومی محلی برای اجرای دستور در Termux (RUN_COMMAND)
      plugins/              config pluginها: local-proxy-bypass، security-hardening، release-signing، abi-splits
    host/                   هاست Bun (server، runtime، store، acp، files، cli)
  packages/
    contracts/              تایپ‌ها، ثابت‌ها و پارس payload اتصال (مشترک اپ و هاست)
  docs/                     PRD، معماری، پروتکل، مدل داده، امنیت، طراحی، تست، انتشار، مجوز
  scripts/
    install-host.sh         نصب هاست از مخزن (ساخت محلی bundle) + wrapper `openbot-host`
    install-host-remote.sh  نصب‌کننده مستقل انتشار (دانلود host.js + بررسی SHA-256) — در Release با نام install-host.sh
    dev.sh                  کمک‌کننده توسعه (host/mobile/all/test/typecheck)
    generate-assets.ts      تولید آیکون/اسپلش اپ
  spike/                    اسکریپت‌های اسپایک ACP (فاز ۰)
  LICENSE                   MIT
```

---

## توسعه و تست

```bash
bun install
bun run host:test             # 53 pass + 3 skip (تست‌های واقعی OpenCode به‌صورت پیش‌فرض skip؛ شامل تست پارسر/اسکریپت/تشخیص هویت OpenCode)
bun run typecheck             # typecheck هاست + اپ موبایل
bun run host:build            # ساخت apps/host/dist/host.js
./scripts/dev.sh host         # اجرای هاست در foreground
./scripts/dev.sh mobile       # اجرای Expo dev server
./scripts/dev.sh all          # هاست پس‌زمینه + Expo در foreground
```

تست واقعی ACP با OpenCode نصب‌شده روی گوشی:

```bash
OPENBOT_REAL_TEST=1 bun test apps/host/test/real-opencode.test.ts
```

تست باندل اپ (بدون نیاز به Hermes compiler؛ روی خود گوشی):

```bash
cd apps/mobile
bun run export:android        # خروجی در dist/ (با --no-bytecode)
```

### کانال‌های build

`EXPO_PUBLIC_BUILD_CHANNEL` مقدار `dev` | `preview` | `release` (پیش‌فرض: `__DEV__ ? 'dev' : 'release'`). فقط کانال `dev` بخش‌های عیب‌یابی/لاگ را نشان می‌دهد؛ در `preview`/`release` بخش «عیب‌یابی» پنهان است، مسیر `/logs` به تنظیمات هدایت می‌شود و پلاگین Babel در `apps/mobile/babel.config.js` تمام `console.*` و `debugger` سورس اپ را در باندل غیرتوسعه حذف می‌کند. buildهای تست/انتشار (از جمله `0.2.0-rc.1`) با کانال `release` ساخته می‌شوند تا دقیقاً رفتار نسخه نهایی تست شود.

> در Termux معمولاً `node` نصب نیست و shimهای `node_modules/.bin` با `#!/usr/bin/env node` اجرا نمی‌شوند؛ به همین دلیل اسکریپت‌های `package.json` مستقیماً `bun node_modules/...` را صدا می‌زنند.

---

## انتشار خودکار (GitHub Actions)

workflow `.github/workflows/android-release.yml` روی push تگ‌های `v*` یا `workflow_dispatch` (با ورودی‌های `version`، `version_code`، `tag`، `prerelease`، `publish`، `release_base`) اجرا می‌شود: typecheck + تست هاست + build هاست، prebuild اندروید، `assembleRelease` با امضای release و ABI splits (پنج APK: `arm64-v8a`، `armeabi-v7a`، `x86`، `x86_64`، `universal`)، بررسی گواهی و ABIهای هر APK با `apksigner`/`unzip`، ساخت `SHA256SUMS.txt` و انتشار GitHub Release با فایل‌های `openbot-mobile-<version>-vc<code>-<abi>.apk`، `host.js`، `install-host.sh` و `SHA256SUMS.txt`. نسخه‌های حاوی `-` (مثل `0.2.0-rc.1`) به‌صورت Pre-release منتشر می‌شوند. جزئیات و Secrets در `docs/RELEASE.md`.

---

## عیب‌یابی سریع

- **راه‌اندازی خودکار خطای `allow-external-apps` می‌دهد:** در Termux این دو دستور را اجرا کن و دوباره تلاش کن: `echo 'allow-external-apps=true' >> ~/.termux/termux.properties` و `termux-reload-settings`.
- **راه‌اندازی خودکار خطای مجوز Termux می‌دهد:** در تنظیمات اپ → Openbot Mobile → مجوزها، «اجرای فرمان» (Termux RUN_COMMAND) را فعال کن؛ یا در Termux دستور دستی بخش شروع سریع را اجرا کن.
- **OpenCode پیدا نشد یا فایل هم‌نام پیدا شده:** در تنظیمات → «OpenCode در Termux» → «بررسی OpenCode در Termux» (فهرست موارد ردشده و دلیل هرکدام را نشان می‌دهد) یا «نصب خودکار OpenCode». برای نصب دستی: `pkg update && pkg install -y opencode`. اگر `~/.opencode/bin/opencode` از نصب‌کننده لینوکسی باقی مانده باشد (باینری glibc/musl که روی اندروید اجرا نمی‌شود)، اسکنر اپ، اسکریپت راه‌اندازی، نصب‌کننده‌ها و `openbot-host doctor` آن را رد می‌کنند و `$PREFIX/bin` را جلوتر از آن در `PATH` قرار می‌دهند.
- **`openbot-host doctor` می‌گوید OpenCode نیست:** `pkg update && pkg install -y opencode` را در Termux اجرا کن و هاست را ری‌استارت کن؛ برای دیدن جزئیات `openbot-host doctor` را بزن (نسخه ۲.۶.۶ و مسیر باینری را نشان می‌دهد). نصب‌کننده‌های `curl`/npm/bun روی Termux کار نمی‌کنند.
- **اپ به هاست وصل می‌شود ولی بنر «اتصال به هاست قطع شد» می‌ماند:** برخی VPNها (مثل pattng/v2rayNG) روی شبکه VPN یک HTTP proxy محلی (`127.0.0.1:10808`) اعلام می‌کنند؛ OkHttp اندروید ترافیک loopback را هم از آن عبور می‌دهد، پروکسی هدرهای `Upgrade`/`Connection` وب‌سوکت را حذف می‌کند و WebSocket برقرار نمی‌شود. اپ با پلاگین `apps/mobile/plugins/with-local-proxy-bypass.js` در `MainApplication.onCreate` یک `ProxySelector` سراسری نصب می‌کند که loopback/شبکه محلی را مستقیم و بدون پروکسی می‌فرستد؛ بنابراین در APKهای جدید VPN روشن مشکلی ایجاد نمی‌کند. در Expo Go (بدون پلاگین) یا بیلدهای قدیمی، VPN را خاموش کنید یا localhost را مستثنی کنید. (مشاهده‌شده با pattng روی Android 12)
- **`adb install` روی MIUI خطای `INSTALL_FAILED_USER_RESTRICTED` می‌دهد:** در Developer options گزینه‌های «Install via USB» و «USB debugging (Security settings)» را روشن کنید؛ اگر باز هم رد شد، APK را از فایل‌منیجر گوشی دستی نصب کنید.
- **EAS روی fingerprint گیر می‌کند:** با `EAS_SKIP_AUTO_FINGERPRINT=1 eas build ...` اجرا کنید.
- **EAS هنگام upload خطای `403 AccessDenied ... not available in your location` می‌دهد:** VPN روشن کنید و دوباره build بزنید.
- **دانلود APK از EAS یا Release قطع می‌شود:** با `curl -C - -o app.apk "<artifact-url>"` ادامه دهید.

---

## مستندات

| سند | محتوا |
|---|---|
| `docs/PRD.md` | نیازمندی‌های محصول، جریان‌ها، معیارهای پذیرش |
| `docs/ARCHITECTURE.md` | معماری اپ، هاست، آداپتور ACP و جریان داده |
| `docs/PROTOCOL.md` | REST API، WebSocket، رویدادها، کدهای خطا |
| `docs/DATA-MODEL.md` | جداول SQLite هاست و اپ، مهاجرت‌ها، کلیدها |
| `docs/SECURITY.md` | مدل تهدید، توکن، sandbox فایل، لاگ‌ها، نگاشت MASVS |
| `docs/DESIGN.md` | دیزاین سیستم، RTL، کامپوننت‌ها و صفحات |
| `docs/TEST-PLAN.md` | استراتژی تست، موارد دستی و معیار خروج |
| `docs/RELEASE.md` | GitHub Actions، EAS Build، Play Store، چک‌لیست انتشار |
| `docs/LICENSE-NOTES.md` | مجوز MIT، تفاوت با OpenBot، علامت تجاری |

---

## مجوز

[MIT](LICENSE) © 2026 Openbot_mobile contributors
