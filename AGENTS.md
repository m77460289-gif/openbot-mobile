# قوانین پروژه — Openbot Mobile

این فایل برای همه مشارکت‌کنندگان و عامل‌های هوش مصنوعی (از جمله OpenCode) است.

## قانون اجباری: به‌روزرسانی مستندات همراه با تغییرات کد

> **هر تغییر در کد، رفتار، قرارداد API، دیتابیس، تنظیمات، اسکریپت‌ها یا جریان‌های کاربری باید در همان تغییر (همان commit/PR) مستندات مرتبط را هم به‌روزرسانی کند. هیچ تغییر کدی بدون به‌روزرسانی مستندات مربوطه پذیرفته نیست.**

قبل از پایان هر کار:

1. مشخص کن کدام مستند تحت تأثیر تغییر است (جدول زیر).
2. همان بخش را دقیق و هم‌راستا با کد جدید ویرایش کن؛ مستندات کهنه یا متناقض باقی نگذار.
3. اگر رفتار عوض نشده اما متن سند دیگر درست نیست، همان را اصلاح کن.
4. در توضیح commit/پاسخ نهایی بنویس کدام مستندات به‌روز شدند.

| نوع تغییر | مستنداتی که باید به‌روز شود |
|---|---|
| قابلیت جدید، تغییر جریان کاربر یا معیار پذیرش | `docs/PRD.md` و در صورت نیاز `README.md` / `README.fa.md` |
| معماری، ماژول‌ها، جریان داده، آداپتور ACP | `docs/ARCHITECTURE.md` |
| اندپوینت‌ها/رویدادها/کدهای خطا/WebSocket/REST | `docs/PROTOCOL.md` و در صورت تغییر تایپ‌ها، `packages/contracts` |
| جداول SQLite، مهاجرت‌ها، کلیدهای کش/Outbox | `docs/DATA-MODEL.md` |
| توکن، sandbox فایل، مجوزها، لاگ‌ها و مدل تهدید | `docs/SECURITY.md` |
| دیزاین سیستم، تم، RTL/فارسی، کامپوننت‌ها و صفحات | `docs/DESIGN.md` |
| تست‌ها، تعداد pass/skip، چک‌لیست دستگاه و معیار خروج | `docs/TEST-PLAN.md` و در صورت تغییر تعداد تست‌ها، `README.dev.md` |
| EAS Build، پروفایل‌ها، Play Store، GitHub Release، GitHub Actions و نسخه‌گذاری | `docs/RELEASE.md` |
| کانال‌های build، پنهان‌سازی عیب‌یابی در انتشار، سخت‌سازی امنیتی و مجوزها | `docs/SECURITY.md` و در صورت تغییر جریان کاربر `docs/PRD.md` |
| راه‌اندازی خودکار هاست در Termux (ماژول `termux-runner`، اسکریپت نصب، `install-host-remote.sh`) | `docs/ARCHITECTURE.md`، `docs/SECURITY.md`، `docs/RELEASE.md` و `README.md` / `README.fa.md` |
| مجوز، تفاوت با OpenBot و علامت تجاری | `docs/LICENSE-NOTES.md` |
| دستورهای نصب/اجرا، متغیرهای محیطی یا ساختار مخزن | `README.md` / `README.fa.md` (کاربر) و `README.dev.md` (توسعه‌دهنده) |
| سازگاری نصب اندروید ۱۵–۱۷ (`targetSdk`/`compileSdk`، همراستایی ۱۶KB، Play Protect/تأییدیهٔ توسعه‌دهنده، اسکریپت بررسی APK) | `docs/ANDROID-17.md`، `docs/RELEASE.md`، `docs/TEST-PLAN.md` و `README.md` / `README.fa.md` |

## قواعد تکمیلی

- **همگام‌سازی نسخه:** `version` اپ در `apps/mobile/app.json`، `version` ریشه و `HOST_VERSION` در `packages/contracts/src/index.ts` را هم‌راستا نگه دار.
- **قراردادها:** تغییرات تایپ/ثابت مشترک را در `packages/contracts` انجام بده تا اپ و هاست هم‌زمان به‌روز شوند.
- **اعتبارسنجی:** پس از تغییرات، حداقل `bun run typecheck` و `bun run test` (تست‌های هاست + موبایل) را اجرا کن؛ برای تغییرات اپ، `cd apps/mobile && bun run export:android` را هم بررسی کن.
- **انتشار:** انتشار رسمی فقط از طریق GitHub Actions (`.github/workflows/android-release.yml`) با کلید امضای EAS (vc9) انجام می‌شود؛ هر انتشار پنج APK دارد (چهار ABI با ABI splits + `universal`) و همه باید هم‌versionCode و هم‌امضا باشند؛ `android.buildArchs` در `app.json` و `SPLIT_ABIS` در `plugins/with-abi-splits.js` را هم‌گام نگه دار. نسخه‌های تست با پسوند `-rc.N` به‌صورت Pre-release و با همان کانال `release` (بدون بخش‌های دیباگ) ساخته می‌شوند. `versionCode` هر انتشار باید از نسخه قبلی بزرگ‌تر باشد. هر پنج APK در CI با `scripts/check-apk-compat.py` (گواهی V2، همراستایی ۱۶KB/۴KB، `compileSdk ≥ 37`، manifest سخت‌شده) و `apksigner` بررسی می‌شوند.
- **کانال build:** `EXPO_PUBLIC_BUILD_CHANNEL` را در buildهای انتشار روی `release` نگه دار؛ بخش‌های عیب‌یابی/لاگ فقط در کانال `dev` مجاز هستند.
- **امنیت:** توکن، رمز، فایل امضا، APK/AAB و فایل‌های `.env` را هرگز commit نکن.
- **خروجی‌های تولیدی:** `graphify-out/`، `node_modules/`، `dist/`، `coverage/` و خروجی‌های build در `.gitignore` هستند و نباید وارد git شوند.
- **زبان مستندات:** مستندات اصلی فارسی هستند؛ اصطلاحات فنی و نام فایل‌ها/دستورها را به همان شکل انگلیسی حفظ کن.
- **Graphify:** پس از تغییرات بزرگ در معماری یا ساختار کد، در صورت نیاز گراف دانش را با `graphify update .` به‌روز کن (خروجی در `graphify-out/` و خارج از git است).
- **کامیت‌ها:** پیام‌های commit کوتاه و واضح (ترجیحاً Conventional Commits مانند `feat:`, `fix:`, `docs:`, `chore:`) باشند.
