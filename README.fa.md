# Openbot Mobile

**عامل‌های هوش مصنوعی را کاملاً روی گوشی اندروید خودت اجرا کن — بدون کامپیوتر، بدون VPS و بدون حساب ابری.**

[![Latest release](https://img.shields.io/github/v/release/m77460289-gif/openbot-mobile?label=release)](https://github.com/m77460289-gif/openbot-mobile/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Android-7.0%2B-3ddc84?logo=android&logoColor=white)](#پیش‌نیازها)
[![CI](https://github.com/m77460289-gif/openbot-mobile/actions/workflows/ci.yml/badge.svg)](https://github.com/m77460289-gif/openbot-mobile/actions/workflows/ci.yml)

[English](README.md) · **فارسی** · [راهنمای توسعه‌دهندگان](README.dev.md)

## Openbot Mobile چیست؟

Openbot Mobile یک اپ مستقل اندرویدی است که گوشی را به ایستگاه کاری محلی عامل‌های هوش مصنوعی تبدیل می‌کند. این اپ به یک **هاست سبک `openbot-host`** که داخل [Termux](https://f-droid.org/packages/com.termux/) روی همان گوشی اجرا می‌شود وصل می‌شود و از طریق پروتکل Agent Client Protocol (ACP) با [OpenCode](https://opencode.ai) کار می‌کند.

همه‌چیز روی گوشی خودت می‌ماند: عامل‌ها، تاریخچه چت، تأییدیه‌ها، فایل‌ها و دیتابیس SQLite هاست. هیچ سرور واسط، آنالیتیکس یا حساب ابری وجود ندارد — تنها ارتباط خارجی همان درخواست‌های مدل است که از طریق OpenCode خودت فرستاده می‌شود.

## قابلیت‌ها

| بخش | چه چیزی داری |
|---|---|
| **راه‌اندازی خودکار هاست** | نصب و اجرای هاست در Termux با یک لمس از داخل اپ. نصب‌کننده `install-host.sh` و `host.js` از GitHub Release دانلود، SHA-256 بررسی، هاست شروع و اتصال خودکار برقرار می‌شود؛ بدون کلون مخزن و بدون اسکن QR. |
| **روشن کردن خودکار/دستی هاست** | اگر هاست بعداً خاموش شد یا اپ/Termux بسته شد، با باز کردن دوبارهٔ اپ (کلید «روشن کردن خودکار هاست»، پیش‌فرض روشن) یا دکمهٔ «روشن کردن هاست» در بنر آفلاین/تنظیمات، هاست نصب‌شده بدون باز کردن Termux و بدون دانلود دوباره روشن می‌شود. فقط برای اتصال محلی (loopback). |
| **بررسی و نصب خودکار OpenCode** | بررسی کامل `PATH`، متادیتای بسته‌های Termux، `$HOME` و `$PREFIX`؛ فقط باینری‌ای پذیرفته می‌شود که آزمون هویت واقعی (`--version` و `--help`) را پاس کند و فایل‌های هم‌نام یا باینری‌های خراب لینوکسی با دلیل رد می‌شوند. نصب خودکار از بسته رسمی Termux (`opencode`) استفاده می‌کند و اگر OpenCode واقعی از قبل نصب باشد دوباره نصب نمی‌کند. |
| **عامل‌ها** | ساخت، ویرایش، سنجاق، آرشیو و حذف عامل با ایموجی، رنگ، دستورالعمل، مدل، میزان Effort، حالت (`build`/`plan`)، سیاست تأیید (`ask`/`auto`) و پوشه کاری اختصاصی در `~/Openbot_mobile/agents/`. |
| **چت** | استریم زنده متن و thinking، Markdown با بلوک کد و دکمه کپی، کارت tool call، توقف/لغو، صف پیام، صفحه‌بندی تاریخچه، Retry پیام ناموفق، نقل‌قول پیام در Composer، پیش‌نویس جداگانهٔ هر عامل (متن و پیوست‌های آپلودشده) با بازیابی پس از خروج/ری‌استارت و پاک‌شدن پس از ارسال موفق، پیام‌های سنجاق‌شده با فهرست و پرش به پیام، جست‌وجوی گفتگو با نرمال‌سازی فارسی/عربی، هایلایت نتیجه، صفحه‌بندی و پرش به پیام، و بج نخوانده و پیش‌نمایش آخرین پیام روی کارت عامل با پرش به اولین پاسخ نخوانده هنگام باز کردن چت. |
| **تأییدیه‌ها** | کارت تأیید ابزار با «یک‌بار / همیشه / رد»، صفحه مستقل تأییدیه‌های در انتظار و نشان روی لیست عامل‌ها. |
| **فایل‌ها و پیوست‌ها** | پیوست عکس و فایل از انتخاب‌گر سیستمی؛ مرور پوشه‌های فضای کاری؛ مشاهده، ویرایش، ساخت، آپلود، حذف و اشتراک فایل. |
| **آفلاین** | کش SQLite، Outbox با ارسال دقیقاً یک‌بار (`clientMessageId`)، اتصال مجدد خودکار WebSocket با Backoff و همگام‌سازی رویدادها با `seq`. |
| **اعلان‌ها** | اعلان محلی برای پایان پاسخ، خطا یا درخواست تأیید وقتی اپ در پس‌زمینه است؛ لمس اعلان همان چت را باز می‌کند. |
| **دوزبانه و تم** | رابط کامل فارسی (RTL) و انگلیسی با جداسازی درست متن ترکیبی فارسی/انگلیسی، فونت‌های وزیرمتن/Inter و تم روشن/تیره/سیستم. |
| **امنیت پیش‌فرض** | توکن در SecureStore، هاست فقط روی `127.0.0.1`، `FLAG_SECURE` روی صفحات حساس، `allowBackup=false`، cleartext فقط برای loopback، مسدودبودن مجوزهای حساس و حذف ابزارهای دیباگ از build انتشار. |

## پیش‌نیازها

- اندروید ۷.۰ (API 24) یا بالاتر؛ تست‌شده روی اندروید ۱۲ تا ۱۶، ساخته‌شده با `compileSdk 37` (اندروید ۱۷) و آمادهٔ دستگاه‌های ۱۶KB-page.
- [Termux](https://f-droid.org/packages/com.termux/) از F-Droid (نه نسخه قدیمی Play Store) که حداقل یک‌بار باز شده باشد.
- اینترنت برای نصب بسته‌ها و درخواست‌های مدل.
- OpenCode — اپ یا نصب‌کننده هاست آن را نصب می‌کند، یا خودت با `pkg install -y opencode`.

## دانلود و نصب

آخرین APK را از [GitHub Releases](https://github.com/m77460289-gif/openbot-mobile/releases/latest) بگیر. همه نسخه‌ها با یک کلید امضا می‌شوند، پس نسخه جدید روی قبلی ارتقا می‌یابد و داده‌هایت حفظ می‌شود.

| APK | مناسب برای |
|---|---|
| `openbot-mobile-<version>-vc<code>-arm64-v8a.apk` | گوشی‌های مدرن ۶۴بیتی — پیشنهادی برای تقریباً همه، کم‌حجم‌ترین (~۲۳MB) |
| `openbot-mobile-<version>-vc<code>-armeabi-v7a.apk` | دستگاه‌های قدیمی‌تر ۳۲بیتی ARM |
| `openbot-mobile-<version>-vc<code>-x86.apk` | شبیه‌ساز/دستگاه‌های x86 |
| `openbot-mobile-<version>-vc<code>-x86_64.apk` | شبیه‌ساز/دستگاه‌های x86_64 |
| `openbot-mobile-<version>-vc<code>-universal.apk` | هر چهار معماری در یک فایل (بزرگ‌تر) |

در هر انتشار `host.js`، `install-host.sh` و `SHA256SUMS.txt` هم هست. دانلودها را با `sha256sum -c SHA256SUMS.txt` بررسی کن.

### نصب روی اندروید ۱۶/۱۷

Openbot Mobile مستقیم و خارج از Google Play توزیع می‌شود. روی اندروید ۱۶/۱۷ ممکن است هشدار Play Protect یا پیام تأییدیهٔ توسعه‌دهندهٔ اندروید ببینی. **Play Store یا Play Protect را غیرفعال یا حذف نکن** — این کار تأییدیهٔ توسعه‌دهنده را حل نمی‌کند و فقط حفاظت بدافزار را از گوشی برمی‌دارد.

- اول APK را با `sha256sum -c SHA256SUMS.txt` بررسی کن (همهٔ نسخه‌ها با گواهی SHA-256 برابر `86214ba8…bf73f` امضا می‌شوند).
- در پیام Play Protect گزینهٔ **More details → Install anyway** را بزن.
- اگر تأییدیهٔ توسعه‌دهندهٔ اندروید جلوی نصب را گرفت (در ۲۰۲۶ فقط برای نصب **از استورهای همکار** — Google Play، Galaxy Store، GetApps و … — در برزیل، اندونزی، سنگاپور و تایلند؛ نصب مستقیم APK و استورهای غیرهمکار هنوز مشمول نیستند؛ در ۲۰۲۷ جهانی می‌شود)، اپ را با ADB نصب کن یا از advanced flow استفاده کن (یک‌بار برای هر گوشی: Developer options → تأیید → ری‌استارت → انتظار ۲۴ ساعت → اثر انگشت/PIN؛ فعال‌سازی برای ۷ روز یا همیشه). روی دستگاه‌های واقع در کشورهای تحت تحریم جامع (از جمله ایران) این بررسی اجرا نمی‌شود.

  ```bash
  adb install -r openbot-mobile-<version>-vc<code>-arm64-v8a.apk
  ```

- برای اینکه نصب برای همه عادی شود: بستهٔ `app.openbotmobile.mobile` را با گواهی `86214ba8…bf73f` در Android Developer Console با حساب **Full distribution** (۲۵ دلار + احراز هویت با مدرک دولتی؛ نصب نامحدود) یا با حساب تأییدشدهٔ **Play Console** ثبت کن، یا در Google Play / استور همکار منتشر کن. حساب رایگان **Limited distribution** (بدون مدرک دولتی؛ حداکثر ۵۰ دستگاه با دعوت QR/لینک و تأیید روی هر گوشی) برای دوستان/خانواده/دانشجو است، نه توزیع عمومی. این کارها حساب و احراز هویت نگه‌دارنده را می‌خواهد؛ تا انجام‌شدنشان در مناطق مشمول، ADB یا advanced flow راه هر کاربر است.

- راهنمای کامل، بررسی سلامت APK و کارهایی که وقتی اپ نصب می‌شود ولی باز نمی‌شود باید انجام دهی: [`docs/ANDROID-17.md`](docs/ANDROID-17.md).

## شروع سریع

1. **Termux را از F-Droid نصب کن** و یک‌بار بازش کن.
2. **Openbot Mobile را باز کن** و در صفحه خوش‌آمد **«راه‌اندازی و اتصال خودکار»** را بزن. اگر مجوز `RUN_COMMAND` ترمکس خواسته شد، تأیید کن.
3. **تمام.** اپ `allow-external-apps` را در Termux فعال می‌کند (یا اگر خاموش باشد دو دستور لازم را نشان می‌دهد)، در صورت نیاز `curl`/`unzip`/Bun و OpenCode را نصب می‌کند، هاست را اجرا می‌کند، وصل می‌شود و لیست عامل‌ها را باز می‌کند.
4. **دفعات بعد:** اگر هاست خاموش باشد، کافی است اپ را باز کنی؛ با روشن بودن «روشن کردن خودکار هاست» در تنظیمات، هاست بدون باز کردن Termux روشن می‌شود. اگر خودکار خاموش باشد، دکمهٔ «روشن کردن هاست» در بنر آفلاین یا تنظیمات همین کار را می‌کند.

اگر OpenCode نصب است ولی مطمئن نیستی نسخه واقعی باشد، در **تنظیمات → OpenCode در Termux** دکمه **«بررسی OpenCode در Termux»** یا **«نصب خودکار OpenCode»** را بزن.

<details>
<summary>نصب دستی هاست (روش جایگزین)</summary>

```bash
# در Termux
echo 'allow-external-apps=true' >> ~/.termux/termux.properties
termux-reload-settings
curl -fsSL https://github.com/m77460289-gif/openbot-mobile/releases/latest/download/install-host.sh \
  | OPENBOT_RELEASE_BASE=https://github.com/m77460289-gif/openbot-mobile/releases/latest/download bash -s -- --start
```

نصب‌کننده در Termux هویت OpenCode را بررسی می‌کند؛ اگر نبود، بسته رسمی Termux را با `pkg` نصب می‌کند و `$PREFIX/bin` را در `PATH` جلوتر از `~/.opencode/bin` قرار می‌دهد.

</details>

## OpenCode در Termux

نصب‌کننده لینوکسی OpenCode روی اندروید کار نمی‌کند — باینری‌های آن به glibc/musl نیاز دارند و روی Termux خطا می‌دهند و بسته npm هم پلتفرم اندروید را رد می‌کند. منبع پشتیبانی‌شده، بسته رسمی `opencode` در مخزن Termux است (نسخه ۲.۶.۶ تأیید شد).

سه روش آزمایش‌شده نصب:

```bash
# ۱) مخزن رسمی Termux (پیشنهادی — همان روش نصب خودکار اپ)
pkg update && pkg install -y opencode

# ۲) نصب مستقیم با APT (همان بسته، بدون واسط pkg)
apt update && apt install -y opencode

# ۳) دانلود و نصب فایل محلی .deb
pkg update && apt-get download opencode && pkg install -y ./opencode_*.deb
```

بررسی داخل اپ فقط زمانی یک باینری را می‌پذیرد که:

- خروجی `opencode --version` با کد ۰ تمام شود و نشانه نسخه OpenCode را داشته باشد (مثل `opencode v2.6.6`)، و
- خروجی `opencode --help` با کد ۰ تمام شود و عنوان OpenCode CLI و نشانه‌های ACP را داشته باشد.

فایل‌هایی مثل `opencode-pty-*` یا باینری لینوکسی باقی‌مانده در `~/.opencode/bin` رد می‌شوند و دلیلشان نمایش داده می‌شود تا نتوانند جای OpenCode واقعی را در `PATH` بگیرند.

## حریم خصوصی و امنیت

- همه داده‌های اپ، هاست و فضای کاری روی گوشی می‌مانند. هیچ آنالیتیکس، تبلیغات، تلمتری یا سرور واسطی نیست.
- هاست فقط روی `127.0.0.1:4780` گوش می‌دهد و توکن Bearer آن در Android SecureStore ذخیره می‌شود.
- فقط مجوزهای لازم درخواست می‌شوند؛ دوربین، میکروفون، مخاطبین، موقعیت، پیامک و حافظه خارجی در manifest مسدود شده‌اند.
- بکاپ اندروید و ترافیک cleartext غیرفعال‌اند و صفحات حساس/تنظیمات از `FLAG_SECURE` استفاده می‌کنند.
- مدل تهدید کامل و نگاشت MASVS: [`docs/SECURITY.md`](docs/SECURITY.md).

## عیب‌یابی

| مشکل | راه‌حل |
|---|---|
| راه‌اندازی خودکار خطای `allow-external-apps` می‌دهد | در Termux دستور `echo 'allow-external-apps=true' >> ~/.termux/termux.properties` و سپس `termux-reload-settings` را اجرا کن و دوباره تلاش کن. |
| راه‌اندازی خودکار مجوز Termux می‌خواهد | در تنظیمات اندروید → اپ‌ها → Openbot Mobile، مجوز **«اجرای فرمان»** (Termux `RUN_COMMAND`) را فعال کن یا از دستور دستی بالا استفاده کن. |
| بعد از بستن اپ/Termux، هاست خاموش شده و وصل نمی‌شود | اپ را باز کن تا «روشن کردن خودکار هاست» آن را روشن کند، یا در بنر آفلاین/تنظیمات دکمهٔ «روشن کردن هاست» را بزن. اگر Termux را از تنظیمات اندروید Force stop کرده‌ای، یک بار خود Termux را باز کن و دوباره تلاش کن. |
| OpenCode پیدا نشد یا فایل هم‌نام رد شد | **تنظیمات → OpenCode در Termux** → «بررسی» برای دیدن مسیرها و دلایل رد، یا «نصب خودکار». دستی: `pkg update && pkg install -y opencode`. |
| `openbot-host doctor` می‌گوید OpenCode نیست | با `pkg update && pkg install -y opencode` نصب کن و بعد `openbot-host restart --no-qr` را بزن. |
| با VPN روشن بنر قطع اتصال می‌ماند | APKهای جدید ترافیک loopback را از پروکسی محلی مستثنی می‌کنند. در Expo Go یا buildهای قدیمی VPN را خاموش کن یا localhost را مستثنی کن. |
| `adb install` در MIUI خطای `INSTALL_FAILED_USER_RESTRICTED` می‌دهد | در Developer options گزینه‌های **Install via USB** و **USB debugging (Security settings)** را روشن کن یا APK را دستی از فایل‌منیجر نصب کن. |
| Play Protect یا تأییدیهٔ توسعه‌دهنده جلوی نصب در اندروید ۱۶/۱۷ را می‌گیرد | **Play Store/Play Protect را غیرفعال نکن.** سلامت APK را با `SHA256SUMS.txt` بررسی کن، در پیام Play Protect گزینهٔ **More details → Install anyway** را بزن یا با `adb install -r <apk>` (یا advanced flow) نصب کن. راهنما: [`docs/ANDROID-17.md`](docs/ANDROID-17.md). |
| اپ روی اندروید ۱۷ نصب می‌شود ولی باز نمی‌شود | APK `arm64-v8a` (یا `universal`) را نصب کن، **Advanced Protection** را بررسی کن، `adb shell pm clear app.openbotmobile.mobile` و نصب دوباره، و `adb logcat -b crash -d` را بگیر. |
| هاست وقتی اپ در پس‌زمینه است متوقف می‌شود | بهینه‌سازی باتری Termux را غیرفعال کن؛ `openbot-host start` در صورت وجود `termux-wake-lock` را فعال می‌کند. |

دستورهای مفید تشخیصی در Termux: `openbot-host status`، `openbot-host doctor`، `openbot-host logs -n 50`، `openbot-host restart --no-qr`.

## مستندات

| سند | محتوا |
|---|---|
| [`README.dev.md`](README.dev.md) | راهنمای توسعه‌دهنده: معماری، ساختار مخزن، build، تست‌ها، CLI/متغیرهای محیطی هاست و فرآیند انتشار |
| [`docs/PRD.md`](docs/PRD.md) | نیازمندی‌های محصول، جریان‌های کاربری و معیارهای پذیرش |
| [`docs/FEATURE-ROADMAP.md`](docs/FEATURE-ROADMAP.md) | نقشه راه افزایشی قابلیت‌ها، وضعیت و قابلیت‌های تعلیق‌شدهٔ ابری/حساب |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | معماری اپ، هاست، آداپتور ACP، پل Termux و راه‌اندازی OpenCode |
| [`docs/PROTOCOL.md`](docs/PROTOCOL.md) | REST API، رویدادهای WebSocket و کدهای خطا |
| [`docs/SECURITY.md`](docs/SECURITY.md) | مدل تهدید، مدیریت توکن، sandbox فایل و سخت‌سازی نصب‌کننده‌ها |
| [`docs/TEST-PLAN.md`](docs/TEST-PLAN.md) | استراتژی تست، پوشش خودکار و چک‌لیست دستگاه |
| [`docs/RELEASE.md`](docs/RELEASE.md) | workflow انتشار، امضا و نکات Play Store |
| [`docs/ANDROID-17.md`](docs/ANDROID-17.md) | نصب روی اندروید ۱۶/۱۷، Play Protect / تأییدیهٔ توسعه‌دهنده، بررسی APK و عیب‌یابی |

## مجوز

[MIT](LICENSE) © 2026 Openbot_mobile contributors

این پروژه یک کدبیس مستقل است و کد یا دارایی‌ای از پروژه OpenBot کپی نکرده؛ [`docs/LICENSE-NOTES.md`](docs/LICENSE-NOTES.md) را ببین (شامل نکته بررسی علامت تجاری پیش از انتشار در استور).
