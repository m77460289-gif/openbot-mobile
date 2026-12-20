# Openbot Mobile

اپ اندرویدی مستقل برای کار با عامل‌های هوش مصنوعی **کاملاً روی گوشی خودت** — بدون کامپیوتر، بدون VPS و بدون حساب ابری واسط.

- **اپ موبایل:** Expo SDK 58 / React Native 0.88 / TypeScript (پوشه `apps/mobile`)
- **هاست محلی:** Bun + TypeScript روی Termux (پوشه `apps/host`) — HTTP + WebSocket روی `127.0.0.1:4780` با SQLite و توکن Bearer
- **عامل:** OpenCode از طریق ACP (`opencode acp`) در MVP؛ معماری آداپتور برای Codex/Claude در V1 آماده است
- **مخزن:** پوشه `apps/mobile` با Expo Go یا dev/production build؛ APK/AAB نهایی با EAS Build

> کد این پروژه کاملاً اصلی و با مجوز MIT است. هیچ کد یا دارایی‌ای از مخزن OpenBot (با مجوز PolyForm Noncommercial) کپی نشده است. پیش از انتشار عمومی در استور، وضعیت علامت تجاری نام «OpenBot» باید بررسی شود (به `docs/LICENSE-NOTES.md` نگاه کن).

---

## قابلیت‌های MVP (0.1)

- **اتصال:** اسکن QR یا ورود دستی آدرس + توکن؛ لینک عمیق `openbotmobile://pair?...`؛ ذخیره توکن در SecureStore؛ بررسی اتصال و نمایش نسخه هاست و OpenCode
- **عامل‌ها:** ساخت/ویرایش/حذف (با حفظ یا حذف فایل‌ها)/سنجاق/آرشیو؛ ایموجی و رنگ؛ دستورالعمل؛ پوشه کاری اختصاصی در `~/Openbot_mobile/agents/`؛ انتخاب مدل/Effort/حالت (build/plan)؛ سیاست تأیید `ask`/`auto`
- **چت:** استریم زنده متن و thinking؛ Markdown با بلوک کد و کپی؛ کارت tool call؛ پیام خطا و Retry؛ توقف turn؛ صف پیام‌ها و لغو تک‌تک؛ صفحه‌بندی تاریخچه
- **تأییدیه‌ها:** کارت تأیید با «یک‌بار / همیشه / رد»؛ صفحه مستقل تأییدیه‌های در انتظار؛ بنر در لیست عامل‌ها
- **پیوست‌ها:** عکس از گالری/دوربین و فایل از گوشی → آپلود به فضای کاری عامل و ارجاع در پیام
- **فایل‌ها:** مرور پوشه‌ها؛ مشاهده/ویرایش/ذخیره فایل متنی؛ پیش‌نمایش تصویر؛ ساخت فایل جدید؛ آپلود؛ حذف؛ اشتراک‌گذاری فایل
- **آفلاین:** کش عامل‌ها/پیام‌ها/تأییدیه‌ها در SQLite اپ؛ Outbox با `clientMessageId` و ارسال دقیقاً یک‌بار؛ اتصال مجدد خودکار WebSocket با Backoff؛ همگام‌سازی رویدادها با `seq`
- **اعلان‌ها:** اعلان محلی برای پایان پاسخ/خطا/درخواست تأیید وقتی اپ در پس‌زمینه است؛ لمس اعلان چت را باز می‌کند
- **فارسی/RTL:** رابط کامل دوزبانه فارسی/انگلیسی (پیش‌فرض فارسی)، وزیرمتن/Inter، تم روشن/تیره/سیستم
- **عیب‌یابی:** صفحه لاگ‌ها با گزارش تشخیصی قابل کپی؛ چرخش توکن؛ پاک‌سازی کش؛ قطع اتصال

جزئیات کامل در `docs/PRD.md`.

---

## شروع سریع (روی گوشی)

### ۱) پیش‌نیازها در Termux

Termux را از F-Droid/GitHub نصب کن، سپس:

```bash
pkg update && pkg install -y git
curl -fsSL https://bun.sh/install | bash
curl -fsSL https://opencode.ai/install | bash
# اختیاری: برای Wake Lock و اعلان‌های Termux
pkg install -y termux-api
```

### ۲) نصب و اجرای هاست

```bash
cd ~/Openbot_mobile            # ریشه همین مخزن
./scripts/install-host.sh      # ساخت bundle با bun build + نصب wrapper در $PREFIX/bin/openbot-host
openbot-host start             # اجرای هاست در پس‌زمینه + چاپ QR و URI اتصال
```

اگر اسکریپت اجازه اجرا نداشت: `bash scripts/install-host.sh`.

دستورهای هاست:

```text
openbot-host start            اجرای هاست در پس‌زمینه و چاپ QR
openbot-host stop             توقف هاست
openbot-host restart          راه‌اندازی مجدد
openbot-host status           وضعیت، آدرس، وضعیت OpenCode و تعداد عامل‌ها
openbot-host logs [-n N] [-f] لاگ‌های هاست
openbot-host pair [--no-qr]   نمایش دوباره URI و QR اتصال
openbot-host token [rotate]   نمایش توکن یا چرخش آن (هنگام توقف هاست)
openbot-host doctor           عیب‌یابی محیط، دیتابیس، پورت و OpenCode
openbot-host uninstall [--purge] [--purge-workspaces]
```

متغیرهای محیطی: `OPENBOT_MOBILE_DATA` (پیش‌فرض `~/.local/share/openbot-mobile`)، `OPENBOT_MOBILE_WORKSPACES` (پیش‌فرض `~/Openbot_mobile/agents`)، `OPENBOT_MOBILE_PORT` (پیش‌فرض `4780`)، `OPENBOT_OPENCODE_CMD` (پیش‌فرض `opencode`)، `OPENBOT_LOG_LEVEL`، `OPENBOT_MAX_CONCURRENT_TURNS` (پیش‌فرض `2`)، `OPENBOT_IDLE_TIMEOUT_MS` (پیش‌فرض ۱۵ دقیقه).

> نکته: `openbot-host start` در Termux در صورت وجود `termux-wake-lock` آن را فعال می‌کند. برای جلوگیری از خواب‌رفتن CPU، بهینه‌سازی باتری Termux را غیرفعال کن.

### ۳) ساخت و اجرای اپ

```bash
cd apps/mobile
bun run start                  # Metro / Expo dev server
```

اپ را با Expo Go، یک development build یا APK ساخته‌شده باز کن، در صفحه خوش‌آمد «اسکن QR» را بزن و QR چاپ‌شده در Termux را اسکن کن (یا آدرس `http://127.0.0.1:4780` و توکن را دستی وارد کن).

ساخت APK/AAB نهایی با EAS Build انجام می‌شود؛ راهنما در `docs/RELEASE.md`.

---

## ساختار مخزن

```text
Openbot_mobile/
  apps/
    mobile/                 اپ Expo / React Native (app/ routes، src/lib، src/store، src/components)
    host/                   هاست Bun (server، runtime، store، acp، files، cli)
  packages/
    contracts/              تایپ‌ها، ثابت‌ها و پارس payload اتصال (مشترک اپ و هاست)
  docs/                     PRD، معماری، پروتکل، مدل داده، امنیت، طراحی، تست، انتشار، مجوز
  scripts/
    install-host.sh         نصب هاست در Termux + ساخت wrapper `openbot-host`
    dev.sh                  کمک‌کننده توسعه (host/mobile/all/test/typecheck)
    generate-assets.ts      تولید آیکون/اسپلش اپ
  spike/                    اسکریپت‌های اسپایک ACP (فاز ۰)
  LICENSE                   MIT
```

---

## توسعه و تست

```bash
bun install
bun run host:test             # 45 تست (۳ تست واقعی OpenCode به‌صورت پیش‌فرض skip)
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

> در Termux معمولاً `node` نصب نیست و shimهای `node_modules/.bin` با `#!/usr/bin/env node` اجرا نمی‌شوند؛ به همین دلیل اسکریپت‌های `package.json` مستقیماً `bun node_modules/...` را صدا می‌زنند.

---

## عیب‌یابی سریع

- **اپ به هاست وصل می‌شود ولی بنر «اتصال به هاست قطع شد» می‌ماند:** برخی VPNها (مثل pattng/v2rayNG) روی شبکه VPN یک HTTP proxy محلی (`127.0.0.1:10808`) اعلام می‌کنند؛ OkHttp اندروید ترافیک loopback را هم از آن عبور می‌دهد، پروکسی هدرهای `Upgrade`/`Connection` وب‌سوکت را حذف می‌کند و WebSocket برقرار نمی‌شود. اپ با پلاگین `apps/mobile/plugins/with-local-proxy-bypass.js` در `MainApplication.onCreate` یک `ProxySelector` سراسری نصب می‌کند که loopback/شبکه محلی را مستقیم و بدون پروکسی می‌فرستد؛ بنابراین در APKهای جدید VPN روشن مشکلی ایجاد نمی‌کند. در Expo Go (بدون پلاگین) یا بیلدهای قدیمی، VPN را خاموش کنید یا localhost را مستثنی کنید. (مشاهده‌شده با pattng روی Android 12)
- **`adb install` روی MIUI خطای `INSTALL_FAILED_USER_RESTRICTED` می‌دهد:** در Developer options گزینه‌های «Install via USB» و «USB debugging (Security settings)» را روشن کنید؛ اگر باز هم رد شد، APK را از فایل‌منیجر گوشی دستی نصب کنید.
- **EAS روی fingerprint گیر می‌کند:** با `EAS_SKIP_AUTO_FINGERPRINT=1 eas build ...` اجرا کنید.
- **EAS هنگام upload خطای `403 AccessDenied ... not available in your location` می‌دهد:** VPN روشن کنید و دوباره build بزنید.
- **دانلود APK از EAS قطع می‌شود:** با `curl -C - -o app.apk "<artifact-url>"` ادامه دهید.

---

## مستندات

| سند | محتوا |
|---|---|
| `docs/PRD.md` | نیازمندی‌های محصول، جریان‌ها، معیارهای پذیرش |
| `docs/ARCHITECTURE.md` | معماری اپ، هاست، آداپتور ACP و جریان داده |
| `docs/PROTOCOL.md` | REST API، WebSocket، رویدادها، کدهای خطا |
| `docs/DATA-MODEL.md` | جداول SQLite هاست و اپ، مهاجرت‌ها، کلیدها |
| `docs/SECURITY.md` | مدل تهدید، توکن، sandbox فایل، لاگ‌ها |
| `docs/DESIGN.md` | دیزاین سیستم، RTL، کامپوننت‌ها و صفحات |
| `docs/TEST-PLAN.md` | استراتژی تست، موارد دستی و معیار خروج |
| `docs/RELEASE.md` | EAS Build، Play Store، چک‌لیست انتشار |
| `docs/LICENSE-NOTES.md` | مجوز MIT، تفاوت با OpenBot، علامت تجاری |

---

## مجوز

[MIT](LICENSE) © 2026 Openbot_mobile contributors
