# نصب روی اندروید ۱۶/۱۷ و تأییدیهٔ توسعه‌دهنده

این سند برای رفع مشکلات رایج نصب مستقیم APK روی اندروید ۱۶ و ۱۷ (از جمله پیام‌های Play Store / Play Protect و «باز نشدن اپ») نوشته شده است. خلاصهٔ مهم:

- **Play Store یا Play Protect را غیرفعال یا حذف نکن.** این کارها مشکل تأییدیهٔ توسعه‌دهندهٔ اندروید را حل نمی‌کنند و امنیت گوشی را پایین می‌آورند.
- هشدارهای Play Protect برای APKهای خارج از Google Play طبیعی‌اند و با «Install anyway / More details → Install anyway» رد می‌شوند.
- اگر در منطقهٔ اجرای تأییدیهٔ توسعه‌دهنده هستی (برزیل، اندونزی، سنگاپور، تایلند از ۳۰ سپتامبر ۲۰۲۶؛ جهانی از ۲۰۲۷)، اپ‌های ثبت‌نشده را می‌توان با **ADB** یا **advanced flow** نصب کرد.
- اگر APK نصب شد ولی باز نشد، بخش [۵](#۵-اگر-نصب-شد-ولی-اپ-باز-نمی‌شود) را قدم‌به‌قدم انجام بده.

## ۱. سازگاری APKهای Openbot Mobile

| مورد | مقدار |
|---|---|
| نام بسته | `app.openbotmobile.mobile` |
| حداقل اندروید | ۷.۰ (API 24) |
| `targetSdkVersion` | ۳۶ |
| `compileSdkVersion` | ۳۷ (اندروید ۱۷) |
| معماری‌ها | `arm64-v8a` (پیشنهادی)، `armeabi-v7a`، `x86`، `x86_64`، `universal` |
| همراستایی صفحه | کتابخانه‌های ۶۴بیتی (`arm64-v8a`، `x86_64`): ELF64 با `PT_LOAD` ≥ ۱۶KB؛ کتابخانه‌های ۳۲بیتی: ELF32 با `PT_LOAD` ≥ ۴KB — آماده برای دستگاه‌های ۱۶KB-page اندروید ۱۵+/۱۷ |
| امضا | APK Signing Block v2 با گواهی ثابت انتشار |
| SHA-256 گواهی امضا | `86214ba845c21d69299bddb0ca2238c5fc25641d138a5777cc0e6c227c9bf73f` |

هر پنج APK در CI (مرحلهٔ *Stage release assets and checksums* در `.github/workflows/android-release.yml`) با `apksigner` و [`scripts/check-apk-compat.py`](../scripts/check-apk-compat.py) بررسی می‌شوند: بسته/نسخه/versionCode، `minSdk`/`targetSdk`/`compileSdk`، ویژگی‌های سخت‌سازی manifest، همراستایی و کلاس ELF همهٔ کتابخانه‌های بومی، و گواهی امضای V2.

### بررسی سلامت APK پیش از نصب

```bash
sha256sum -c SHA256SUMS.txt
# گواهی امضا (اختیاری، با Android SDK build-tools):
apksigner verify --print-certs openbot-mobile-0.2.2-vc14-arm64-v8a.apk | head -n 3
# یا بدون ابزار اضافه، از داخل مخزن:
python3 scripts/check-apk-compat.py --version 0.2.2 --version-code 14 openbot-mobile-0.2.2-vc14-arm64-v8a.apk
```

خروجی `apksigner` باید همین گواهی را نشان دهد: `86214ba845c21d69299bddb0ca2238c5fc25641d138a5777cc0e6c227c9bf73f`.

## ۲. هشدار Play Protect (طبیعی است)

Play Protect اسکنر بدافزار Google Play است و APKهای نصب‌شده از خارج Play Store را اسکن می‌کند. دیدن این پیام‌ها طبیعی است و نشانهٔ خرابی اپ نیست:

- «App scan recommended» / «Install unknown app?» → **Install anyway** یا **More details → Install anyway**.
- «Unsafe app blocked» → اگر گزینهٔ **Install anyway** یا **More details** وجود دارد انتخابش کن؛ اگر Play Protect اجازه نداد، APK را با ADB نصب کن (بخش ۳).

**چه کار نکن:** حذف/غیرفعال‌کردن Play Store، غیرفعال‌کردن Play Protect یا خاموش‌کردن «Scan apps with Play Protect». این کارها نه هشدار تأییدیهٔ توسعه‌دهنده را برمی‌دارد و نه مشکل باز نشدن اپ را حل می‌کند؛ فقط گوشی را در برابر بدافزار بی‌حفاظ می‌کند.

## ۳. تأییدیهٔ توسعه‌دهندهٔ اندروید (Android developer verification)

از ۳۰ سپتامبر ۲۰۲۶، گوگل تأییدیهٔ توسعه‌دهنده را برای استورهای همکار (Google Play، Galaxy Store، GetApps، HONOR/OPPO/vivo/Palm و …) در **برزیل، اندونزی، سنگاپور و تایلند** اجرا کرده و در **۲۰۲۷** جهانی می‌کند. سرویس سیستمی `Android Developer Verifier` از ژوئن ۲۰۲۶ روی اکثر دستگاه‌ها نصب می‌شود. این مکانیزم با Play Protect فرق دارد: هویت/ثبت توسعه‌دهنده و بسته را بررسی می‌کند، نه بدافزار را.

اگر بستهٔ `app.openbotmobile.mobile` با گواهی بالا در Android Developer Console ثبت نشده باشد، در مناطق اجراشده نصب اپ ممکن است مسدود شود یا به یکی از این دو راه نیاز داشته باشد (هر دو رسماً توسط گوگل برای اپ‌های ثبت‌نشده اعلام شده‌اند):

### الف) نصب با ADB (مطمئن‌ترین راه)

```bash
adb install -r openbot-mobile-0.2.2-vc14-arm64-v8a.apk
```

- روی MIUI/Xiaomi: در Developer options گزینه‌های **Install via USB** و **USB debugging (Security settings)** را فعال کن.
- Wireless debugging اندروید ۱۱+ هم کار می‌کند (`adb pair` و سپس `adb install`).
- ADB برای اپ‌های ثبت‌نشده در مناطق اجراشده در دسترس است؛ برای نصب عادی روی گوشی‌ای که قبلاً نسخهٔ قدیمی‌تر نصب شده، `adb install -r` نسخه را ارتقا می‌دهد و داده‌ها را نگه می‌دارد.

### ب) advanced flow روی خود گوشی

اگر نصب مستقیم از فایل‌منیجر/مرورگر مسدود شد، گوگل «advanced flow» را از آگوست ۲۰۲۶ ارائه می‌کند: فعال‌کردن Developer options، تأیید آگاهانه (no coercion)، ری‌استارت گوشی، انتظار ۲۴ ساعت، احراز مجدد و سپس «Install anyway». متن دقیق گزینه‌ها بین سازندگان و نسخه‌های اندروید متفاوت است؛ راهنمای رسمی: <https://developer.android.com/developer-verification>.

### ج) ثبت اپ (راه‌حل بلندمدت، برای نگهدارنده)

نگهدارندهٔ پروژه می‌تواند در [Android Developer Console](https://developer.android.com/developer-verification) بستهٔ `app.openbotmobile.mobile` را با گواهی امضای بالا ثبت کند:

- **حساب Limited distribution:** رایگان، بدون مدرک دولتی، برای دانشجو/علاقه‌مندان، تا ۲۰ دستگاه؛ از آگوست ۲۰۲۶ جهانی شد — برای توزیع مستقیم همین پروژه کافی است.
- **حساب عادی:** با احراز هویت و شرایط گوگل، برای توزیع گسترده‌تر.

این کار به حساب شخصی نگهدارنده نیاز دارد و از داخل اپ یا به‌صورت خودکار ممکن نیست. کلید امضا را عوض نکن؛ همهٔ نسخه‌ها باید با همان گواهی `86214ba8…bf73f` امضا شوند تا ارتقای روی نسخهٔ قبلی کار کند.

## ۴. Advanced Protection (اندروید ۱۶+)

اگر در **Settings → Security & privacy → Advanced Protection** این حالت روشن باشد، گوشی سخت‌گیرانه‌تر عمل می‌کند و ممکن است نصب اپ‌های خارج از Play Store را محدود کند (این غیر از Play Protect است). اگر نصب مستقیم به همین دلیل بسته شده، موقتاً خاموشش کن یا از ADB استفاده کن.

## ۵. اگر نصب شد ولی اپ باز نمی‌شود

1. **APK درست را انتخاب کن:** برای گوشی‌های مدرن ۶۴بیتی `arm64-v8a` (یا `universal`)؛ `x86`/`x86_64` فقط برای شبیه‌ساز/دستگاه x86 است. `armeabi-v7a` روی گوشی‌های ۶۴بیتیِ بدون پشتیبانی ۳۲بیتی معمولاً اصلاً نصب نمی‌شود.
2. **Play Protect را چک کن:** Play Protect → Scan history؛ اگر اپ در قرنطینه/غیرفعال شده، جزئیات را ببین و در صورت نیاز دوباره نصب کن.
3. **پاک‌کردن داده و نصب دوباره:**
   ```bash
   adb shell pm clear app.openbotmobile.mobile
   adb install -r openbot-mobile-0.2.2-vc14-arm64-v8a.apk
   ```
4. **گرفتن لاگ کرش** (مهم‌ترین سرنخ برای تشخیص):
   ```bash
   adb logcat -b crash -d
   adb shell getprop ro.build.version.release
   adb shell getprop ro.build.version.sdk
   adb shell getprop ro.product.cpu.abilist
   ```
   اگر اپ قبل از نمایش رابط کرش می‌کند، خروجی `logcat -b crash -d` و مدل/نسخهٔ اندروید را برای نگهدارنده بفرست.
5. **اگر اپ باز می‌شود ولی به هاست وصل نمی‌شود:** مشکل نصب نیست؛ جدول عیب‌یابی README (Termux، `allow-external-apps`، مجوز RUN_COMMAND، VPN) را ببین.

## ۶. چیزهایی که نباید انجام داد

- حذف/غیرفعال‌کردن **Play Store** یا **Play Protect** یا سرویس‌های Google Play.
- نصب APK از منابع ناشناس بدون بررسی `SHA256SUMS.txt` و گواهی امضا.
- تغییر کلید امضا بین نسخه‌ها (باعث خطای «App not installed» هنگام ارتقا می‌شود).

## ۷. برای نگهدارنده: CI و انتشار

- `scripts/check-apk-compat.py` در مرحلهٔ *Stage release assets and checksums* روی هر پنج APK اجرا می‌شود و علاوه بر بررسی‌های بالا، امضای V2 و SHA-256 گواهی را هم تأیید می‌کند؛ `apksigner` در همان مرحله ABIهای داخل هر APK و گواهی را دوباره چک می‌کند.
- یادداشت‌های انتشار (`.github/workflows/android-release.yml`) شامل راهنمای کوتاه نصب روی اندروید ۱۶/۱۷ هستند.
- برای برداشتن کامل محدودیت نصب مستقیم در مناطق اجراشده، بسته را در Android Developer Console ثبت کن (حساب Limited distribution رایگان کافی است) و شناسهٔ ثبت را در `docs/RELEASE.md` یادداشت کن.

---

## English summary

- Openbot Mobile is built with `compileSdk 37` (Android 17), `targetSdk 36`, `minSdk 24`; 64-bit native libraries are 16 KB page-size aligned and every APK carries a v2 signature with certificate SHA-256 `86214ba845c21d69299bddb0ca2238c5fc25641d138a5777cc0e6c227c9bf73f`.
- **Never disable or uninstall the Play Store or Play Protect** to install the app. Play Protect warnings on sideloaded APKs are expected; verify `SHA256SUMS.txt` and choose **More details → Install anyway**.
- Android developer verification (separate from Play Protect) took effect on September 30, 2026 for participating stores in Brazil, Indonesia, Singapore and Thailand, and goes global in 2027. Unregistered apps can still be installed with **ADB** (`adb install -r openbot-mobile-<version>-vc<code>-arm64-v8a.apk`) or Android's **advanced flow** (Developer options → confirm → reboot → 24-hour wait → install anyway). See <https://developer.android.com/developer-verification>.
- Maintainers can register `app.openbotmobile.mobile` in Android Developer Console (a free limited-distribution account covers up to 20 devices) so direct installs work without those steps.
- If the app installs but won't open: make sure you downloaded the right ABI (`arm64-v8a` for modern phones, `universal` if unsure), check Android 16+ **Advanced Protection**, clear app data (`adb shell pm clear app.openbotmobile.mobile`), reinstall, and capture `adb logcat -b crash -d` to report the crash.
