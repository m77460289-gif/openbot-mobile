# نصب روی اندروید ۱۶/۱۷ و تأییدیهٔ توسعه‌دهنده

این سند برای رفع مشکلات رایج نصب مستقیم APK روی اندروید ۱۶ و ۱۷ (پیام‌های Play Store / Play Protect، تأییدیهٔ توسعه‌دهندهٔ اندروید و «نصب شد ولی باز نمی‌شود») نوشته شده است. خلاصهٔ مهم (بر اساس مستندات رسمی گوگل، بررسی‌شده در ۲۰۲۶-۱۲-۲۲):

- **Play Store یا Play Protect را غیرفعال یا حذف نکن.** این کارها مشکل تأییدیهٔ توسعه‌دهنده را حل نمی‌کنند و امنیت گوشی را پایین می‌آورند.
- هشدارهای Play Protect برای APKهای خارج از Google Play طبیعی‌اند و با «More details → Install anyway» رد می‌شوند.
- **در ۲۰۲۶ تأییدیهٔ توسعه‌دهنده فقط نصب از ۷ استور همکار در برزیل، اندونزی، سنگاپور و تایلند را بررسی می‌کند**، نه نصب مستقیم APK از مرورگر/فایل‌منیجر یا استورهای دیگر را. در **۲۰۲۷** این بررسی برای همهٔ اپ‌ها روی دستگاه‌های certified (اندروید ۸+) جهانی می‌شود.
- روی دستگاه‌هایی که **فیزیکاً در کشورهای تحت تحریم جامع** هستند (ایران هم مشمول است) بررسی تأییدیه اجرا نمی‌شود و هر اپی نصب می‌شود؛ توسعه‌دهنده‌های مقیم این کشورها هم نمی‌توانند ثبت انجام دهند.
- اگر APK نصب شد ولی باز نشد، بخش [۵](#۵-اگر-نصب-شد-ولی-اپ-باز-نمی‌شود) را قدم‌به‌قدم انجام بده.

## ۰. چه راه‌هایی برای نصب «رفیق و همهٔ مردم» وجود دارد؟

### ۰.۱ وضعیت فعلی (دسامبر ۲۰۲۶)

| کجا / چه نصب | بررسی تأییدیهٔ توسعه‌دهنده در ۲۰۲۶ |
|---|---|
| نصب مستقیم APK (مرورگر، فایل‌منیجر، تلگرام و …) در هر کشور | ❌ اجرا نمی‌شود (فقط هشدار Play Protect) |
| نصب از استورهای غیرهمکار (F-Droid، Amazon، Aptoide و …) | ❌ اجرا نمی‌شود (طبق FAQ گوگل، به‌روزرسانی ۲۰۲۶-۰۷-۱۵) |
| نصب از ۷ استور همکار در برزیل، اندونزی، سنگاپور، تایلند: Google Play، HONOR App Market، OPPO App Market، Samsung Galaxy Store، Transsion Palm Store، vivo Appstore، Xiaomi GetApps | ✅ فقط اپ‌های ثبت‌شده (از ۲۰۲۶-۰۹-۳۰، دستگاه‌های certified اندروید ۸ / API 26+) |
| گوشی واقع در کشور تحت تحریم جامع (از جمله ایران) | ❌ اجرا نمی‌شود؛ هر اپی نصب می‌شود |
| ۲۰۲۷ به بعد | ✅ همهٔ اپ‌ها روی همهٔ دستگاه‌های certified (و همهٔ استورهای شخص ثالث) |

نتیجه: اگر گوشی رفیق تو در ایران است و اپ نصب نمی‌شود یا باز نمی‌شود، **مانع نباید تأییدیهٔ توسعه‌دهنده باشد**؛ سراغ Play Protect (بخش ۲)، APK درست/سالم (بخش‌های ۱ و ۵) و کرش اپ (بخش ۵) برو. اگر در یکی از آن ۴ کشور است و از Play/GetApps/Galaxy Store نصب می‌کند، بخش ۰.۲ را ببین.

### ۰.۲ وقتی بررسی فعال است (۲۰۲۷ جهانی، یا نصب از استورهای همکار در ۴ کشور)

| راه | هزینه و شرایط | ظرفیت | تجربهٔ کاربر |
|---|---|---|---|
| **Full distribution در Android Developer Console** | ۲۵ دلار؛ احراز هویت با مدرک دولتی (عکس‌دار) + مدرک آدرس + تأیید ایمیل/شماره؛ سازمان: D-U-N-S، وب‌سایت تأییدشده در Search Console و مدارک شرکت | نامحدود؛ همهٔ اپ‌ها را می‌توان ثبت کرد | نصب عادی برای همه از هر کانال (وب‌سایت، تلگرام، هر استور) |
| **حساب تأییدشدهٔ Play Console / انتشار در Google Play** | حساب Play Console ($25) و احراز هویت؛ ۹۹٪ اپ‌های Play خودکار ثبت می‌شوند و اپ‌های خارج از Play را هم می‌توان در Play Console ثبت کرد | نامحدود | نصب عادی از Play یا هر کانال |
| **انتشار در یک استور همکار** (Galaxy Store، GetApps، …) | حساب آن استور + بازبینی/سیاست‌های همان استور | نامحدود | نصب عادی از آن استور |
| **Limited distribution در Android Developer Console** | **رایگان**، بدون مدرک دولتی؛ فقط حساب گوگل با تأیید دومرحله‌ای، Google Payments profile و ایمیل تماس | حداکثر **۵۰ دستگاه**؛ کاربر باید دعوت (QR/لینک) را روی گوشی خودش بپذیرد | نصب از «توسعه‌دهندهٔ مورداعتماد»؛ برای خانواده/دوستان/دانشجو، نه توزیع عمومی |
| **Open-source registry** | طبق راهنمای گوگل، مخزن‌های متن‌باز که با Android Developer Console API یکپارچه‌اند می‌توانند بسته/کلید را ثبت کنند؛ همچنان حساب تأییدشدهٔ ADC/Play لازم است | بسته به مخزن | نصب عادی از همان مخزن |
| **ADB برای هر کاربر** | `adb install -r …`؛ بدون انتظار و بدون ثبت | هر تعداد نصب | فقط برای کاربر فنی‌تر؛ آپدیت هم با ADB |
| **Advanced flow برای هر کاربر** | یک‌بار روی هر گوشی (پایین‌تر) | هر تعداد نصب/آپدیت روی همان گوشی | هشدار «توسعه‌دهندهٔ تأییدنشده» می‌ماند ولی «Install Anyway» دارد |

- **برای «رفیق و آدم‌های دور و بر» تا ۵۰ دستگاه** ارزان‌ترین و ساده‌ترین راه ساخت **حساب Limited distribution** است (بدون مدرک دولتی؛ تبدیل به Full هم بعداً ممکن است).
- **برای «همهٔ مردم»** (بیش از ۵۰ دستگاه و توزیع عمومی) یا باید با **Full distribution** (۲۵ دلار + احراز هویت) بسته را ثبت کنی، یا از **Play Console** استفاده کنی، یا در **Play/استور همکار** منتشر کنی.
- **هیچ راه میان‌بُری** مثل فرستادن APK در تلگرام، استور غیرهمکار، یا غیرفعال‌کردن Play Store/Play Protect در ۲۰۲۷ بررسی سیستمی را دور نمی‌زند؛ در ۲۰۲۶ نصب مستقیم و استورهای غیرهمکار هنوز مشمول نیستند (۰.۱).
- **اگر نگه‌دارنده مقیم کشور تحت تحریم جامع باشد** (طبق FAQ گوگل، ۲۰۲۶-۰۹-۳۰): نمی‌تواند احراز هویت/ثبت انجام دهد. در این حالت کاربران داخل ایران نیازی به ثبت ندارند (بررسی اجرا نمی‌شود) و کاربران خارج از ایران که در مناطق مشمول‌اند باید ADB یا Advanced flow را فعال کنند، مگر اپ از طریق یک حساب/شرکت خارج از ایران در Play یا استور همکار منتشر شود.
- ثبت حساب و احراز هویت کار **شخص نگه‌دارنده** است و از داخل اپ یا به‌صورت خودکار ممکن نیست؛ تا انجام‌شدنش، کاربران در مناطق مشمول به ADB یا Advanced flow نیاز دارند.

## ۱. سازگاری APKهای Openbot Mobile

| مورد | مقدار |
|---|---|
| نام بسته | `app.openbotmobile.mobile` |
| حداقل اندروید | ۷.۰ (API 24) |
| `targetSdkVersion` | ۳۶ |
| `compileSdkVersion` | ۳۷ (اندروید ۱۷) |
| معماری‌ها | `arm64-v8a` (پیشنهادی)، `armeabi-v7a`، `x86`، `x86_64`، `universal` |
| هم‌راستایی صفحه | کتابخانه‌های ۶۴بیتی (`arm64-v8a`، `x86_64`): ELF64 با `PT_LOAD` ≥ ۱۶KB؛ کتابخانه‌های ۳۲بیتی: ELF32 با `PT_LOAD` ≥ ۴KB — آماده برای دستگاه‌های ۱۶KB-page اندروید ۱۵+/۱۷ |
| امضا | APK Signing Block v2 با گواهی ثابت انتشار |
| SHA-256 گواهی امضا | `86214ba845c21d69299bddb0ca2238c5fc25641d138a5777cc0e6c227c9bf73f` |

هر پنج APK در CI (مرحلهٔ *Stage release assets and checksums* در `.github/workflows/android-release.yml`) با `apksigner` و [`scripts/check-apk-compat.py`](../scripts/check-apk-compat.py) بررسی می‌شوند: بسته/نسخه/versionCode، `minSdk`/`targetSdk`/`compileSdk`، ویژگی‌های سخت‌سازی manifest، هم‌راستایی و کلاس ELF همهٔ کتابخانه‌های بومی، و گواهی امضای V2.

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

**چه کار نکن:** حذف/غیرفعال‌کردن Play Store، غیرفعال‌کردن Play Protect یا خاموش‌کردن «Scan apps with Play Protect». این کارها نه هشدار تأییدیهٔ توسعه‌دهنده را برمی‌دارند و نه مشکل باز نشدن اپ را حل می‌کنند؛ فقط گوشی را در برابر بدافزار بی‌حفاظ می‌کنند.

## ۳. تأییدیهٔ توسعه‌دهندهٔ اندروید (Android developer verification)

این مکانیزم با Play Protect فرق دارد: سرویس سیستمی `Android Developer Verifier` (از ژوئن ۲۰۲۶) بررسی می‌کند بستهٔ نصب‌شده به یک توسعه‌دهندهٔ ثبت‌شده/تأییدشده تعلق دارد یا نه؛ بدافزار را اسکن نمی‌کند.

- **۲۰۲۶:** فقط نصب از ۷ استور همکار (Google Play، HONOR، OPPO، Samsung Galaxy Store، Transsion Palm، vivo، Xiaomi GetApps) در برزیل، اندونزی، سنگاپور و تایلند، روی دستگاه‌های certified با اندروید ۸ (API 26) یا بالاتر. نصب مستقیم APK و استورهای غیرهمکار طبق FAQ گوگل (۲۰۲۶-۰۷-۱۵) هنوز مشمول نیستند.
- **۲۰۲۷:** بررسی برای همهٔ اپ‌ها روی دستگاه‌های certified جهانی می‌شود (و به‌تدریج همهٔ استورهای شخص ثالث را هم پوشش می‌دهد).
- **کشورهای تحت تحریم جامع:** بررسی روی دستگاه‌های واقع در این کشورها اجرا نمی‌شود (هر اپی نصب می‌شود) و توسعه‌دهندهٔ مقیم نمی‌تواند احراز هویت کند.
- اپ ثبت‌نشده در مناطق مشمول فقط با **ADB** یا **Advanced flow** نصب/آپدیت می‌شود:

### الف) نصب با ADB (مطمئن‌ترین راه)

```bash
adb install -r openbot-mobile-0.2.2-vc14-arm64-v8a.apk
```

- روی MIUI/Xiaomi: در Developer options گزینه‌های **Install via USB** و **USB debugging (Security settings)** را فعال کن.
- Wireless debugging اندروید ۱۱+ هم کار می‌کند (`adb pair` و سپس `adb install`).
- ADB منتظر نمی‌ماند و Developer options هم لازم نیست روشن بماند؛ برای ارتقای نسخهٔ نصب‌شده، `adb install -r` داده‌ها را نگه می‌دارد.

### ب) Advanced flow روی خود گوشی (یک‌بار برای هر دستگاه)

اگر کاربر بخواهد بدون ADB نصب کند، گوگل از آگوست ۲۰۲۶ این جریان را ارائه می‌کند (جزئیات در بلاگ رسمی، ۱۹ مارس ۲۰۲۶):

1. فعال‌کردن Developer options.
2. تأیید آگاهانه که کسی کاربر را برای این کار تحت فشار/فریب قرار نمی‌دهد.
3. ری‌استارت گوشی و احراز هویت مجدد.
4. انتظار ۲۴ ساعته.
5. تأیید با اثر انگشت/چهره یا PIN دستگاه.
6. فعال‌کردن برای **۷ روز** یا **برای همیشه**؛ پس از آن نصب و آپدیت اپ‌های ثبت‌نشده با هشدار «Unverified developer» و دکمهٔ **Install Anyway** ممکن است.

نکته‌ها: Developer options بعد از فعال‌شدن لازم نیست روشن بماند؛ اگر Advanced flow را خاموش کنی، نصب/آپدیت اپ ثبت‌نشده دوباره مسدود می‌شود؛ ADB این ۲۴ ساعت انتظار را ندارد. متن دقیق گزینه‌ها بین سازندگان و نسخه‌های اندروید متفاوت است.

### ج) ثبت اپ (راه‌حل ساختاری برای همه)

نگه‌دارندهٔ پروژه بستهٔ `app.openbotmobile.mobile` را با گواهی امضای `86214ba845c21d69299bddb0ca2238c5fc25641d138a5777cc0e6c227c9bf73f` ثبت کند:

- **Full distribution (۲۵ دلار + احراز هویت با مدرک دولتی):** نصب عادی برای همه از هر کانال؛ یا حساب تأییدشدهٔ Play Console / انتشار در Play یا استور همکار.
- **Limited distribution (رایگان، بدون مدرک دولتی، تا ۵۰ دستگاه با دعوت QR/لینک و تأیید کاربر):** برای رفیق/خانواده/دانشجو کافی است، ولی توزیع عمومی نیست.
- **Open-source registry:** اگر اپ از مخزن متن‌باز دارای اتصال به Android Developer Console API توزیع شود، همان مخزن می‌تواند ثبت بسته/کلید را انجام دهد؛ همچنان حساب تأییدشدهٔ ADC/Play لازم است.

این کارها به حساب شخصی نگه‌دارنده نیاز دارد و از داخل اپ یا به‌صورت خودکار ممکن نیست. کلید امضا را عوض نکن؛ همهٔ نسخه‌ها باید با همان گواهی `86214ba8…bf73f` امضا شوند تا ارتقای روی نسخهٔ قبلی کار کند.

## ۴. Advanced Protection (اندروید ۱۶+)

اگر در **Settings → Security & privacy → Advanced Protection** این حالت روشن باشد، گوشی سخت‌گیرانه‌تر عمل می‌کند و ممکن است نصب اپ‌های خارج از Play Store را محدود کند (این غیر از Play Protect است). اگر نصب مستقیم به همین دلیل بسته شده، از ADB استفاده کن یا موقتاً این حالت را خاموش کن (فقط اگر خودت آگاهانه این کار را می‌خواهی).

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
   اگر اپ قبل از نمایش رابط کرش می‌کند، خروجی `logcat -b crash -d` و مدل/نسخهٔ اندروید را برای نگه‌دارنده بفرست.
5. **اگر اپ باز می‌شود ولی به هاست وصل نمی‌شود:** مشکل نصب نیست؛ جدول عیب‌یابی README (Termux، `allow-external-apps`، مجوز RUN_COMMAND، VPN) را ببین.
6. **اگر پیام «App not installed» / «Update failed» گرفتی:** امضای APK باید همان گواهی بالا باشد؛ اگر نسخهٔ قبلی با کلید دیگری نصب شده، فقط با حذف آن (`adb uninstall app.openbotmobile.mobile`) نصب می‌شود (داده‌های داخل اپ پاک می‌شود).

## ۶. چیزهایی که نباید انجام داد

- حذف/غیرفعال‌کردن **Play Store** یا **Play Protect** یا سرویس‌های Google Play.
- نصب APK از منابع ناشناس بدون بررسی `SHA256SUMS.txt` و گواهی امضا.
- تغییر کلید امضا بین نسخه‌ها (باعث خطای «App not installed» هنگام ارتقا می‌شود).

## ۷. برای نگه‌دارنده: CI و انتشار

- `scripts/check-apk-compat.py` در مرحلهٔ *Stage release assets and checksums* روی هر پنج APK اجرا می‌شود و علاوه بر بررسی‌های بالا، امضای V2 و SHA-256 گواهی را هم تأیید می‌کند؛ `apksigner` در همان مرحله ABIهای داخل هر APK و گواهی را دوباره چک می‌کند.
- یادداشت‌های انتشار (`.github/workflows/android-release.yml`) شامل راهنمای کوتاه نصب روی اندروید ۱۶/۱۷ هستند.
- برای نصب عادی «همه» در ۲۰۲۷: حساب **Full distribution** (۲۵ دلار + احراز هویت) در Android Developer Console یا حساب تأییدشدهٔ Play Console/انتشار در Play یا استور همکار. حساب **Limited distribution** رایگان (حداکثر ۵۰ دستگاه با دعوت QR/لینک) فقط برای رفیق/دوستان/آزمایش است. شناسهٔ ثبت را در `docs/RELEASE.md` یادداشت کن.

### منابع رسمی

- <https://developer.android.com/developer-verification>
- راهنمای گام‌به‌گام: <https://developer.android.com/developer-verification/guides>
- پرسش‌های متداول: <https://developer.android.com/developer-verification/guides/faq>
- حساب‌ها: <https://developer.android.com/developer-verification/guides/full-distribution> و <https://developer.android.com/developer-verification/guides/limited-distribution>
- Open-source registry: <https://developer.android.com/developer-verification/guides/open-source-app-registration>
- بلاگ Advanced flow: <https://android-developers.googleblog.com/2026/03/android-developer-verification.html>

---

## English summary

- Openbot Mobile is built with `compileSdk 37` (Android 17), `targetSdk 36`, `minSdk 24`; 64-bit native libraries are 16 KB page-size aligned and every APK carries a v2 signature with certificate SHA-256 `86214ba845c21d69299bddb0ca2238c5fc25641d138a5777cc0e6c227c9bf73f`.
- **Never disable or uninstall the Play Store or Play Protect** to install the app. Play Protect warnings on sideloaded APKs are expected; verify `SHA256SUMS.txt` and choose **More details → Install anyway**.
- **What applies right now (December 2026):** Android developer verification (separate from Play Protect) began on September 30, 2026 for installs **from seven participating stores** (Google Play, HONOR, OPPO, Samsung Galaxy Store, Transsion Palm, vivo, Xiaomi GetApps) in Brazil, Indonesia, Singapore and Thailand, on certified Android 8+ devices. Per Google's FAQ (updated July 15, 2026), direct APK sideloads and other stores are **not yet subject** to the check. Checks **do not run** on devices physically located in comprehensively sanctioned countries (Iran included). The requirement expands globally in 2027.
- **Per-user options when the check applies:** use **ADB** (`adb install -r openbot-mobile-<version>-vc<code>-arm64-v8a.apk`, no waiting period) or the one-time **advanced flow** (Developer options → confirm not being coached → reboot/re-auth → 24-hour wait → biometric/PIN → enable for 7 days or indefinitely; afterward installs/updates still show a warning with **Install Anyway**).
- **Ways to make normal installs work for everyone:** a **full distribution account** in Android Developer Console ($25 fee + government-ID identity verification; unlimited apps/installs), a verified **Play Console** account / publishing on Google Play or a participating store, or the **open-source registry** route (repositories integrating with the Android Developer Console API; still requires a verified ADC/Play account). A free **limited distribution account** (no government ID; requires Google account with 2-Step Verification, a Google payments profile and contact email) covers up to **50 devices** whose users accept a QR/link invitation with on-device consent — suitable for friends/family/students, not public distribution. Per Google's FAQ (September 30, 2026), developers located in comprehensively sanctioned countries cannot complete verification; their users inside those countries are not subject to checks, while users outside in enforcement regions need ADB or advanced flow (or the app must be published via an account/organization outside the sanctioned country). None of this can be done automatically from inside the app; it needs the maintainer's Google account and identity verification.
- If the app installs but won't open: make sure you downloaded the right ABI (`arm64-v8a` for modern phones, `universal` if unsure), check Android 16+ **Advanced Protection**, clear app data (`adb shell pm clear app.openbotmobile.mobile`), reinstall, and capture `adb logcat -b crash -d` to report the crash.
