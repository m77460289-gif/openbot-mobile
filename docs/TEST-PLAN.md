# برنامه تست — Openbot Mobile

## ۱. استراتژی

| لایه | ابزار | محل | وضعیت فعلی (`main`) |
|---|---|---|---|
| تست‌های خودکار هاست (واحد + یکپارچه با fake ACP) | `bun test` | `apps/host/test` | ✅ ۶۷ تست pass، ۳ skip، ۰ fail (۷۱۵ expect) |
| تست‌های خودکار اپ (bidi/i18n، سنجاق، نقل‌قول، جست‌وجو، پیش‌نویس، نخوانده و کنترل هاست) | `bun test` | `apps/mobile/test` | ✅ ۷۴ تست pass، ۰ fail (۳۱۶ expect) |
| تست واقعی ACP با OpenCode نصب‌شده | `bun test` با `OPENBOT_REAL_TEST=1` | `apps/host/test/real-opencode.test.ts` | ✅ روی گوشی با OpenCode 2.6.6 pass |
| Typecheck | TypeScript 6 (`tsc --noEmit`) برای هاست و اپ | `bun run typecheck` | ✅ |
| باندل اپ | `expo export --platform android --no-bytecode` | `apps/mobile` | ✅ (کانال `release`، ~۲.۶MB، بدون `console.*`/`debugger`) |
| تست نصب‌کننده‌ها و CLI | اسکریپت دستی با `PREFIX`/`OPENBOT_MOBILE_*` موقت | `scripts/install-host.sh` و `scripts/install-host-remote.sh` | ✅ |
| تست نصب‌کننده از Release | راه‌اندازی خودکار در اپ (`AutoHostSetup`) | GitHub Release `v0.2.0-rc.1`، `v0.2.0` و `v0.2.1` | ✅ روی دستگاه (دانلود، SHA-256، نصب، restart، pair، اتصال) در vc10، vc11 و vc13؛ ارتقای هاست `0.2.0→0.2.1` روی APK منتشرشده `v0.2.1` |
| workflow انتشار | GitHub Actions `android-release.yml` | `.github/workflows/` | ✅ run `50690542345` (rc.1)، `50752941022`/`50760799024` (`v0.2.0`)، `50848251491` (تست vc13)، `50860326207` (انتشار `v0.2.1`)، `50882562160` (تست vc14)، `50889976350` (انتشار `v0.2.2`)، `51572055982` (انتشار `v0.2.3`)، `51670257113` (تست H1 با `publish=false`)، `51773104167` (تست A4/A5 با `publish=false`) و `51779792622` (انتشار `v0.2.4`) سبز؛ Release نهایی `v0.2.3` و `v0.2.4` (Latest) |
| تست دستی دستگاه | buildهای انتشار روی Android 12–16 | چک‌لیست بخش ۴ | ✅ vc10 (`0.2.0-rc.1`)، vc11/vc12 (`0.2.0`)، vc13 (`0.2.1`، تست و انتشار)، vc14 (`0.2.2`، تست و انتشار)، vc15 (`0.2.3`، انتشار و buildهای تست H1/A4/A5) و vc16 (`0.2.4`، انتشار و تست ارتقایی APK منتشرشده) روی Android 12 تست شدند؛ vc9 با VPN روشن تأیید شد |
| تست‌های خودکار UI | (پیشنهاد V1: Jest + React Native Testing Library / Maestro) | — | ⏳ خارج از MVP |

### اجرای تست‌ها

```bash
bun install
bun run host:test                 # همه تست‌های هاست (سریع، بدون شبکه/مدل؛ ۶۷ pass + ۳ skip)
bun run mobile:test               # تست‌های bidi/i18n، سنجاق، نقل‌قول، جست‌وجو، پیش‌نویس، نخوانده و کنترل هاست اپ (۷۴ تست)
bun run test                      # host:test + mobile:test
bun run typecheck                 # typecheck هاست + اپ
OPENBOT_REAL_TEST=1 bun test apps/host/test/real-opencode.test.ts   # ~۱۵ ثانیه، مصرف مدل رایگان
cd apps/mobile && bun run export:android   # تست باندل اندروید
./scripts/dev.sh test             # همان host:test + mobile:test
```

> در Termux ممکن است `node` نباشد؛ اسکریپت‌های `package.json` عمداً از `bun node_modules/...` استفاده می‌کنند.

## ۲. پوشش تست‌های خودکار هاست و اپ

فایل‌های `apps/host/test/`:

- **`fake-acp-agent.ts`**: عامل ACP ساختگی برای تست‌های قطعی و سریع (پاسخ استریم، tool call، درخواست permission، خطا، تأخیر، خروج ناگهانی، حالت‌های مختلف طبق آرگومان/محیط).
- **تست‌های store / parser / امنیت فایل**: CRUD عامل و پیام، idempotency با `clientMessageId`، صفحه‌بندی، صف، تأییدیه‌ها، بازیابی پس از crash (`recoverInterrupted`)، رد path traversal/مسیر مطلق/symlink، محدودیت اندازه، پارس payload اتصال، redact لاگ‌ها، throttle احراز هویت.
- **تست‌های جریان هاست (`host-flows.test.ts`)**: چرخه کامل عامل→پیام→استریم→پایان؛ لغو/توقف و پاک‌سازی صف؛ retry پیام ناموفق؛ تأییدیه allow/deny و تغییر حالت ask/auto؛ بازیابی پس از restart (از جمله انتشار مجدد `message.completed` برای پیام کاربرِ ناموفق) و retry؛ حذف عامل با/بدون فایل‌ها؛ آپلود multipart و خام؛ رویدادهای WS و catch-up با `seq`؛ snapshot `agent.status` برای همه عامل‌ها در هر اتصال WebSocket؛ خطاهای احراز هویت.
- **تست واقعی (`real-opencode.test.ts`)**: با `OPENBOT_REAL_TEST=1` اجرا می‌شود: `PONG` و `SECOND` از مدل واقعی، استفاده مجدد از نشست، لیست مدل‌ها (`opencode/big-pickle`, `opencode/deepseek-v4.1-flash-free`, …)، effortها (`low,high,max,default`) و حالت‌ها (`build,plan`). بدون این متغیر skip می‌شود.
- **تست‌های راه‌اندازی/تشخیص OpenCode (`opencode-setup.test.ts`)**: پارس خروجی تشخیص/نصب (شامل `REJECTED_ITEM`، `LOG` و redact)، اعتبارسنجی `bash -n` اسکریپت‌های تولیدشده بررسی/نصب و `install-host.sh`/`install-host-remote.sh`، نشانه‌های هویت در `inspectOpenCodeCli` (پذیرش نسخه/help معتبر OpenCode و رد `opencode-pty`/باینری glibc/musl)، و `resolveOpenCodeCli` برای رد کردن نامزد خراب اول `PATH` و یافتن نمونه معتبر بعدی (شامل `~/.opencode/bin/opencode` خراب قبل از `$PREFIX/bin/opencode`).
- **تست‌های سنجاق پیام (`message-pins.test.ts`)**: سنجاق/برداشتن سنجاق idempotent، snapshot کامل `{agentId, pins}` و فیلدهای `pinned`/`pinnedAt` در پیام‌ها، ترتیب جدیدترین سنجاق، متن جایگزین پیوست و برش ۱۰۰۰ کاراکتر، رد پیام ناموجود/سیستمی/در حال جریان/عامل دیگر با `404`، موفقیت برداشتن سنجاق ناموجود، سقف ۵۰ با `409 limit` (و کارکرد idempotent در حالت پر)، خطاهای `400`، تاریخچه/WS/catch-up رویداد `message-pins-changed`، پاک‌شدن سنجاق در Retry، cascade حذف عامل و مهاجرت اسکیما به v2.
- **تست‌های جست‌وجوی پیام (`message-search.test.ts`)**: تطبیق فارسی/انگلیسی با نرمال‌سازی حروف عربی/فارسی، فاصله‌ها/خط جدید، حساسیت ASCII به بزرگی/کوچکی و ترتیب جدیدترین؛ محدودسازی به پیام‌های نهایی کاربر/دستیار همان عامل و partهای `text` (رد سیستمی/در حال جریان/thinking/file/عامل دیگر)؛ literal بودن `%`/`_`/`\` و `escapeLikePattern`؛ صفحه‌بندی با cursor `rowid` و `hasMore`/`nextCursor`؛ اعتبارسنجی `q` خالی/بیش از ۲۰۰ کاراکتر، cursor نامعتبر، limit و عامل ناموجود/احراز هویت؛ برش snippet حول تطبیق بدون شکستن surrogate pair (ایموجی)؛ جست‌وجوی end-to-end پیام‌های ارسالی با fake ACP.

فایل‌های `apps/mobile/test/` (با `bun test` اجرا می‌شوند و در `apps/mobile/tsconfig.json` از typecheck اپ مستثنا هستند چون `bun:test` تایپ‌های خود را دارد):

- **`bidi.test.ts`**: ایزوله‌سازی `LRI`/`RLI`/`FSI…PDI` و حذف مقدار خالی، تشخیص جهت بلوک‌های فارسی/ترکیبی (حتی با شروع لاتین مثل `OpenCode CLI روی Termux` یا `vc13-smoke-test دریافت شد.`)، لاتین خالص (LTR)، متن خنثی/خالی با fallback، `autoTextStyle`، ایزوله‌شدن پارامترهای `translate()` در هر دو زبان (از جمله حذف پارامتر خالی)، ایزوله‌بودن توکن‌های ثابت لاتین در رشته‌های فارسی و دست‌نخورده‌بودن رشته‌های انگلیسی، و رفتار کلید ناموجود.
- **`pins.test.ts`**: قواعد `canPinMessage` برای پیام‌های نهایی کاربر/دستیار، رد پیام سیستمی/`queued`/`sent`/`streaming`/`local:`، اعمال snapshot کامل روی پیام‌ها (سنجاق/برداشتن سنجاق)، عدم تغییر آرایه در حالت بدون تغییر، و سازگاری با پیام‌های کش‌شدهٔ قدیمی بدون فیلد `pinned`.
- **`quotes.test.ts`**: استخراج متن نقل‌قول از partهای `text` و نادیده‌گرفتن thinking/file وقتی متن هست، fallback به نام پیوست‌ها، رد پیام سیستمی/خالی با `canQuoteMessage`، پیشوند `> ` برای هر خط و نرمال‌سازی CRLF/فاصلهٔ انتهایی، برش ۴۰۰ کاراکتری بدون شکستن surrogate pair (ایموجی)، و درج بلوک بالای پیش‌نویس موجود با حفظ متن کاربر.
- **`search.test.ts`**: نرمال‌سازی query (trim/فشرده‌سازی فاصله، lowercase فقط ASCII، هم‌ارزهای عربی/فارسی)، `splitSearchHighlight` برای هایلایت همهٔ تطبیق‌ها، تطبیق با حروف عربی/فارسی و فاصله‌های فشرده، و حفظ surrogate pair ایموجی در برش/هایلایت.
- **`hostControl.test.ts`**: تشخیص loopback در `isLocalHostUrl` (شامل رد `localhost.evil.example`، آدرس‌های شبکه/دامنه و userinfo)، اعتبار `bash -n` اسکریپت شروع و نبود دانلود/نصب/جفت‌شدن، اجرای واقعی اسکریپت با `bash`/`bun` و باندل ساختگی (موفقیت `start --no-qr`، fallback به `restart --no-qr`، خطای `bun_missing`/`host_not_installed`/`start_failed`)، عدم چاپ URI/توکن در stdout/stderr، پارس نشانگرها و نگاشت کدهای خطا به پیام/اقدام، و وجود کلیدهای جدید در هر دو زبان `fa`/`en`.

در صورت افزودن قابلیت جدید به هاست، تست متناظر در همان فایل‌ها اضافه شود؛ هر باگ بازتولیدشده ابتدا به تست تبدیل شود.

## ۳. تست‌های دستی CLI و نصب‌کننده

با داده موقت انجام شود تا داده واقعی کاربر دست نخورد:

```bash
T=/data/data/com.termux/files/usr/tmp/openbot-test
rm -rf "$T" && mkdir -p "$T"
PREFIX="$T/prefix" OPENBOT_INSTALL_DIR="$T/app" ./scripts/install-host.sh
export OPENBOT_MOBILE_DATA="$T/data" OPENBOT_MOBILE_WORKSPACES="$T/ws" OPENBOT_MOBILE_PORT=4791 OPENBOT_NO_WAKELOCK=1
"$T/prefix/bin/openbot-host" --version          # 0.2.4
"$T/prefix/bin/openbot-host" start --no-qr      # شروع روی 4791 + URI با پورت 4791
"$T/prefix/bin/openbot-host" status             # running + Provider: OpenCode 2.6.6 (available)
"$T/prefix/bin/openbot-host" pair --no-qr       # URI با همان پورت/توکن
"$T/prefix/bin/openbot-host" doctor             # همه ✓
"$T/prefix/bin/openbot-host" token              # نمایش توکن
"$T/prefix/bin/openbot-host" stop
"$T/prefix/bin/openbot-host" token rotate       # توکن جدید؛ pair باید توکن جدید را نشان دهد
"$T/prefix/bin/openbot-host" uninstall          # حذف wrapper، داده‌ها باقی می‌مانند
```

موارد بررسی: مجوز `host.json` = `0600`؛ `host.log` ساخته می‌شود؛ `start` دوباره وقتی هاست در حال اجراست idempotent است؛ `doctor` وقتی OpenCode در PATH نیست خطای واضح می‌دهد؛ `OPENBOT_MOBILE_PORT` در `start/status/pair/serve` یکسان اعمال می‌شود.

نصب‌کننده انتشار (`scripts/install-host-remote.sh` که در Release با نام `install-host.sh` منتشر می‌شود):

- `bash -n scripts/install-host-remote.sh` سبز؛ اسکریپت تولیدشده `buildSetupScript` در `hostSetup.ts` هم `bash -n` را پاس کرد.
- بررسی SHA-256: `sha256sum -c SHA256SUMS.txt` روی assetهای Release (APK، `host.js`، `install-host.sh`) سبز است؛ در راه‌اندازی خودکار، نصب‌کننده پیش از اجرا با Bun بررسی می‌شود و خود نصب‌کننده `host.js` را بررسی می‌کند.
- نصب‌کننده در صورت نبود `curl`/`unzip`/Bun/OpenCode آن‌ها را نصب می‌کند (اسکریپت راه‌اندازی خودکار هم قبل از Bun، `curl`/`unzip` را با `pkg` نصب می‌کند)؛ خطای checksum یا دانلود با پیام واضح متوقف می‌شود.
- اعتبارسنجی OpenCode در نصب‌کننده‌ها و doctor: نصب‌کننده‌های `install-host-remote.sh`/`install-host.sh` و `openbot-host doctor` فقط باینری‌ای را می‌پذیرند که `--version` (نشانه OpenCode + semver) و `--help` (عنوان CLI + نشانه ACP) را برگرداند؛ روی Termux در صورت نبود OpenCode بسته رسمی با `pkg update -y || true` + `pkg install -y opencode` نصب می‌شود و نصب‌کننده `curl` فقط روی لینوکس غیر Termux اجرا می‌شود؛ `$PREFIX/bin` در `PATH` جلوتر از `~/.opencode/bin` قرار می‌گیرد.
- اسکریپت‌های اپ روی دستگاه واقعی: `buildOpenCodeDetectScript` روی OpenCode 2.6.6 → `FOUND=1`، `CHECKED=2`، `REJECTED=1` (`opencode-pty-*.|version-marker-missing`)، `PATH=$PREFIX/bin/opencode`، `VERSION=2.6.6`، `METHOD=termux-pkg`، `PKG_VERSION=2.6.6` (~۷ ثانیه)؛ `buildOpenCodeInstallScript` پس از `pkg uninstall -y opencode` → `STEP=update/install/verify`، `ALREADY=0`، `INSTALL_METHOD=termux-pkg`، `INSTALL_OK=1` (~۲۲ ثانیه با کش)، بررسی دوباره 2.6.6 را تأیید کرد.

## ۴. چک‌لیست تست میدانی دستگاه

پیش‌نیاز: هاست روی `127.0.0.1:4780` در حال اجرا (`openbot-host start`)، OpenCode نصب و مدل پیش‌فرض در دسترس، اپ نصب‌شده (dev build یا APK).

> **نکته VPN/پروکسی محلی:** برخی VPNها (مثل pattng/v2rayNG) روی شبکه VPN پروکسی HTTP محلی `127.0.0.1:10808` اعلام می‌کنند. OkHttp اندروید ترافیک `127.0.0.1` را هم از آن عبور می‌دهد؛ در نتیجه HTTP کار می‌کند اما پروکسی هدرهای `Upgrade`/`Connection` وب‌سوکت را حذف می‌کند و `server.upgrade` رد می‌شود (بنر «اتصال به هاست قطع شد؛ در حال تلاش مجدد…» و تلاش‌های تکراری reconnect که شبیه هنگ دیده می‌شوند). اپ با پلاگین `apps/mobile/plugins/with-local-proxy-bypass.js` (`LocalProxyBypass` در `MainApplication.onCreate`) `ProxySelector` سراسری را طوری جایگزین می‌کند که loopback/RFC1918/`.local` بدون پروکسی بروند؛ پس در APK نهایی باید اتصال و reconnect با VPN روشن هم برقرار بماند. Expo Go این پلاگین را ندارد و برای تست با Expo Go باید VPN خاموش باشد. (تأییدشده روی Android 12 با pattng.)

### ۴.۱ نصب، اتصال، خوش‌آمد
- [x] اجرای اول: صفحه خوش‌آمد با متن فارسی RTL، لوگو، کارت «راه‌اندازی خودکار هاست»، ۳ گام راه‌اندازی دستی و دکمه‌های کپی دستور. (Expo Go و APKهای vc4 و vc10)
- [x] کپی دستور با Toast «کپی شد» تأیید می‌شود. (Expo Go، صفحه خوش‌آمد)
- [x] ~~اسکن QR/دوربین~~ — در 0.2 حذف شد؛ اتصال با کد اتصال یا ورود دستی. (مسیر `/scan`، صفحه و وابستگی `expo-camera` حذف شدند)
- [x] راه‌اندازی خودکار هاست: دکمه «راه‌اندازی و اتصال خودکار» → درخواست مجوز `RUN_COMMAND` → Alert تأیید → دانلود/بررسی/نصب/restart هاست در Termux → اتصال خودکار و رفتن به لیست عامل‌ها. (APK vc10 با هاست متوقف؛ ~۳۰ ثانیه؛ هاست از 0.1.0 به 0.2.0 ارتقا یافت و اتصال برقرار شد)
- [x] اتصال دستی با URL/Token درست؛ (Expo Go و APK ریلیز vc4 با URI جفت‌شدن و دکمه «اتصال و بررسی هاست»)
- [x] توکن غلط → جعبه خطای ترجمه‌شده «توکن نامعتبر است. دوباره جفت‌سازی کن…» و ماندن در صفحه اتصال. (Expo Go)
- [x] لینک عمیق `openbotmobile://pair?...` به صفحه اتصال می‌رود و فیلدهای URL/توکن/نام را پر می‌کند. (APK ریلیز vc4؛ نکته: در `adb shell` کل URI باید داخل کوتیشن تکی باشد وگرنه `&` توسط shell دستگاه قطع می‌شود)
- [x] ری‌استارت اپ → مستقیم به لیست عامل‌ها می‌رود (اتصال از SecureStore) و پس از ری‌استارت هاست هم خودکار وصل می‌شود. (APK ریلیز vc4)

### ۴.۲ عامل‌ها
- [x] ساخت عامل با نام/ایموجی/رنگ/دستورالعمل → پوشه `~/Openbot_mobile/agents/<workspace>/` ساخته می‌شود و عامل در لیست ظاهر می‌شود. (ساخت «عامل تست دو» و پوشه `ag_...` در Expo Go)
- [ ] انتخاب مدل از Sheet (جستجو، Refresh، پیش‌فرض)؛ Effort و حالت build/plan ذخیره می‌شوند.
- [ ] نام خالی → خطای اعتبارسنجی؛ workspace نامعتبر یا تکراری → خطای واضح.
- [x] ویرایش، سنجاق (بالای لیست/آیکون سنجاق)، آرشیو (انتقال به تب آرشیو و بازگردانی). (Expo Go)
- [ ] حذف: Alert سه‌گزینه‌ای؛ «حذف» فایل‌ها را نگه می‌دارد؛ «حذف با فایل‌ها» پوشه را پاک می‌کند. (حذف با فایل‌ها در Expo Go تأیید شد؛ «حذف» با حفظ فایل‌ها هنوز تست نشده)
- [ ] جستجو بر اساس نام/توضیح/ایموجی.
- [ ] Pull-to-refresh و دکمه refresh هدر.

### ۴.۳ چت و استریم
- [x] ارسال پیام → پیام خوش‌بینانه فوراً نمایش داده می‌شود، سپس پاسخ دستیار به‌صورت تدریجی استریم می‌شود. (Expo Go: «۲+۲ چند است؟» → «۴»، ۵٬۰۳۸ توکن؛ APK ریلیز vc4: «فقط عدد ۷+۵ را بنویس» → «۱۲»، ۵٬۰۷۸ توکن؛ پیام آفلاین → «پیام آفلاین تست یک دریافت شد.»، ۵٬۱۰۰ توکن)
- [x] Markdown: تیتر، لیست، جدول، کد درون‌خطی، بلوک کد با زبان و دکمه کپی (Toast). (Expo Go: تیتر/لیست/جدول/بلوک `bash` و کپی با ✓؛ کد درون‌خطی `openbot-ok` در APK ریلیز vc4)
- [x] بخش thinking تاشو؛ کارت tool call با ورودی/خروجی/وضعیت. (APK ریلیز vc4: «نمایش تفکر» و کارت موفق `echo openbot-ok`؛ Expo Go: کارت tool call لغوشده با X قرمز)
- [x] ارسال پیام دوم در حین اجرای turn → در کارت صف نمایش داده می‌شود؛ لغو تک‌تک و «لغو همه». (Expo Go؛ آیتم‌های صف پاک و پیام‌ها `cancelled` شدند)
- [x] دکمه توقف → turn در < ۲ ثانیه متوقف می‌شود؛ پیام‌ها `cancelled` می‌شوند. (Expo Go؛ کارت ابزار X قرمز و «لغو شد»)
- [x] خطای مدل/شبکه → پیام دستیار `failed` با متن خطا و پیام کاربر دکمه Retry؛ Retry پیام جدید می‌سازد. (مسیر failed/Retry با ری‌استارت هاست در میانه turn در Expo Go تأیید شد؛ خطای واقعی مدل/provider هنوز تست نشده)
- [x] بارگذاری پیام‌های قدیمی‌تر وقتی تاریخچه بیش از ۵۰ پیام است. (Expo Go با >۵۰ پیام؛ دکمه پس از اتمام مخفی می‌شود)
- [x] باز شدن کیبورد در چت → Composer بالای کیبورد می‌ماند و قابل تایپ است. (Expo Go: `Screen` در اندروید با `KeyboardAvoidingView behavior="height"`؛ محدوده Composer در y=1518–1634 در حالی که IME تا 1655 پایین آمده؛ نیازمند تأیید در APK نهایی)
- [ ] بازگشت و ورود دوباره به چت → تاریخچه از سرور/کش بدون تکرار.
- [ ] چرخش صفحه/بازگشت به عقب هنگام باز بودن کیبورد مشکل چیدمان ایجاد نکند.

### ۴.۴ تأییدیه‌ها
- [x] درخواست ابزار در حالت `ask` → کارت تأیید با عنوان/جزئیات/مسیر ظاهر می‌شود؛ بنر لیست عامل‌ها و بج کارت عامل به‌روز می‌شوند. (Expo Go؛ کارت در APK vc4)
- [x] «یک‌بار» → ابزار اجرا و turn ادامه می‌یابد؛ «رد» → agent ادامه می‌دهد/پیام مناسب. (Expo Go؛ «اجازه یک‌بار» در APK vc4)
- [x] «همیشه» → درخواست بعدی همان ابزار بدون کارت تأیید انجام می‌شود. (Expo Go؛ سیاست «همیشه» در workspace ذخیره شد)
- [x] صفحه `/approvals`: لیست pending، لینک باز کردن چت، refresh. (Expo Go)
- [ ] تغییر حالت به `auto` هنگام pending → تأییدیه‌ها آزاد می‌شوند.
- [ ] توقف turn با pending → تأییدیه `cancelled` و از لیست حذف می‌شود.

### ۴.۵ فایل‌ها و پیوست‌ها
- [x] پیوست عکس از گالری (Photo Picker سیستمی) و فایل از Document Picker → آپلود با spinner، FileChip در Composer و پیام، فایل در `uploads/` و لیست فایل‌ها. (Expo Go: گالری و فایل `attach-test.txt` → `uploads/attach-test.txt` با `copyToCacheDirectory: false`؛ vc9: `test-vc9.txt`؛ عکس دوربین در 0.2 حذف شد)
- [x] فایل بزرگ‌تر از ۱۰MB → خطای «حجم فایل بیشتر از حد مجاز (۱۰ مگابایت) است.» (Expo Go با `big-11mb.bin`؛ پیش‌بررسی سمت کلاینت و بدون ارسال)
- [x] مرور پوشه‌ها، ساخت فایل جدید، ویرایش و ذخیره متن (Toast موفقیت، نشانگر ذخیره‌نشده)، خروج بدون ذخیره → Alert. (APK vc4: لیست/باز کردن `opencode.json`/کپی محتوا/ساخت `note-test.md`/ذخیره؛ Expo Go: زیرپوشه `subfolder`، ساخت فایل، ذخیره/ذخیره‌نشده و Alert خروج، Sheet بالای کیبورد و JSON با آکولادهای LTR)
- [x] پیش‌نمایش تصویر (با هدر Authorization)، اشتراک‌گذاری فایل باینری/متنی با share sheet اندروید. (Expo Go)
- [x] حذف فایل/پوشه با تأیید. (Expo Go)
- [x] فایل باینری → EmptyState با دکمه اشتراک. (Expo Go: `blob.bin`)

### ۴.۶ آفلاین، اتصال مجدد، اعلان‌ها
- [x] متوقف کردن هاست (`openbot-host stop`) → بنر «اتصال به هاست قطع شد؛ در حال تلاش مجدد…» در چت و «در حال اتصال مجدد…» در هدر؛ داده کش‌شده قابل مشاهده. (APK vc4 و Expo Go)
- [x] ارسال پیام در حالت آفلاین → نمایش «در صف ارسال (آفلاین)» و Toast «هاست در دسترس نیست؛ پیام در صف ارسال قرار گرفت.» (APK vc4؛ حالت آفلاین/بررسی اتصال در Expo Go)
- [x] اجرای دوباره هاست → اتصال خودکار (≤ ۴ ثانیه)، ارسال outbox به ترتیب و دقیقاً یک‌بار؛ سرور ۶ پیام (۳ کاربر + ۳ دستیار) داشت و پاسخ واقعی به پیام آفلاین رسید. (APK vc4)
- [x] بستن/باز کردن اپ (background/foreground) → اتصال مجدد و تازه‌سازی داده. (APK vc4: پس از HOME و بازگشت، تاریخچه/لیست تازه بود)
- [x] اعلان‌ها روشن + اپ در پس‌زمینه: پایان پاسخ دستیار → اعلان محلی «دستیار تست / سلام»؛ لمس اعلان → همان چت باز شد. (APK vc4؛ اعلان روی کانال fallback می‌رفت — رفع شد و در APK نهایی باید کانال `openbot` تأیید شود. در Expo Go هم اعلان «دستیار تست / بیدار شد.» روی صفحه قفل دیده شد؛ لمس اعلان در Expo Go اپ را foreground نکرد — محدودیت Expo Go، نیازمند تأیید در APK نهایی)
- [ ] درخواست تأیید در پس‌زمینه → اعلان؛ لمس → چت با کارت تأیید.
- [x] خاموش کردن اعلان‌ها در تنظیمات → اعلانی نمایش داده نمی‌شود. (Expo Go؛ روشن/خاموش + Toast)
- [x] ری‌استارت هاست در میانه turn → پیام‌ها با خطای «Host restarted…» علامت می‌خورند و Retry کار می‌کند. (Expo Go: پیام کاربر و دستیار `failed` با یک جعبه خطا؛ هدر «آماده»؛ Retry پیام جدید ساخت؛ وضعیت کهنه با snapshot `agent.status` رفع شد)

### ۴.۷ تنظیمات، زبان، تم، RTL
- [x] تغییر زبان فارسی↔انگلیسی → کل رابط بدون ری‌استارت عوض می‌شود؛ جهت چیدمان و فونت تغییر می‌کند. (APK ریلیز vc4؛ باگ ماندن متن فارسی نتیجه «بررسی اتصال» پس از تغییر زبان رفع شد)
- [x] تم سیستم/روشن/تیره → همه صفحات (شامل Sheet، Toast، Header، StatusBar) هماهنگ می‌شوند. (APK ریلیز vc4: تم روشن و تیره بررسی شد؛ StatusBar و کارت‌ها/دکمه‌ها هماهنگ بودند)
- [x] بررسی RTL: هیچ متن بریده/ناهم‌تراز در صفحات اصلی نباشد؛ کد/مسیر/URL چپ‌چین بماند؛ اعداد فارسی درست نمایش داده شوند. (اپ در RTL درست بود؛ آکولادهای JSON در ویرایشگر کد جابه‌جا می‌شدند که با `direction: 'ltr'` رفع و در Expo Go تأیید شد)
- [x] متن ترکیبی فارسی/انگلیسی (bidi، پس از v0.2.1): جزئیات و نتایج تأیید در بخش ۴.۱۰.
- [x] «بررسی اتصال» → پیام موفقیت با نسخه هاست؛ در حالت آفلاین → پیام خطا. (موفقیت در APK vc4: «اتصال برقرار است (0.1.0)»؛ خطای ترجمه‌شده/آفلاین در Expo Go؛ نتیجه ذخیره و پس از تغییر زبان بازترجمه می‌شود)
- [ ] «چرخش توکن» → دستورها کپی‌پذیرند؛ پس از rotate، اتصال فعلی باید دوباره pair شود. (Sheet و دستورهای LTR و Toast «کپی شد» — پس از بستن Sheet چون Toast پشت Modal است — در Expo Go تأیید شد؛ اجرای واقعی rotate و pair مجدد تست نشد)
- [x] «پاک کردن کش» → کش/outbox پاک و داده از سرور دوباره بارگذاری می‌شود. (Expo Go: Toast «کش پاک شد» و بارگذاری مجدد داده)
- [x] «قطع اتصال» → بازگشت به خوش‌آمد؛ تغییر اتصال. (Expo Go: Alert تأیید، پاک‌شدن توکن، بازگشت به خوش‌آمد و اتصال مجدد دستی با توکن معتبر)

### ۴.۸ پایداری و پس‌زمینه
- [ ] خروج از Termux/قفل صفحه با Wake Lock فعال: هاست پس از ۵ دقیقه هنوز `status` پاسخ می‌دهد. (تست کوتاه Expo Go: صفحه خاموش در میانه turn، هاست turn را کامل کرد، `status` پاسخ داد و اعلان «بیدار شد.» روی صفحه قفل دیده شد؛ ۵ دقیقه و بازکردن اپ به‌دلیل قفل امن دستگاه با ADB تست نشد)
- [ ] بهینه‌سازی باتری خاموش/روشن: رفتار مستند شود.
- [x] چند عامل هم‌زمان: سقف ۲ turn هم‌زمان رعایت می‌شود؛ سومی در صف می‌ماند. (Expo Go: دو عامل هم‌زمان stream شدند و پیام سوم عامل اول در صف ماند؛ سقف سراسری با عامل سوم تست نشد)
- [ ] قطع و وصل Wi-Fi/داده در حین turn: اتصال WS برمی‌گردد و استریم/catch-up کامل می‌شود.
- [x] با VPN روشن (pattng/v2rayNG، `HttpProxy 127.0.0.1:10808`): اتصال اولیه (شروع سرد)، اتصال مجدد پس از HOME/بازگشت، ارسال/دریافت پیام چت و «بررسی اتصال» بدون بنر قطعی کار می‌کند. (APK vc10 روی Android 12: هاست `Openbot Mobile Host · متصل`، پیام `vpn-rc10-test` → «vpn-rc10-test دریافت شد.»، «اتصال برقرار است (0.2.0)»؛ VPN بلافاصله خاموش شد)

### ۴.۹ نسخه 0.2: سخت‌سازی، حذف دیباگ و انتشار

- [x] **ارتقای مستقیم:** نصب `vc10` روی `vc9` با `adb install -r` موفق؛ `firstInstallTime` حفظ شد؛ اتصال SecureStore، عامل‌ها و تاریخچه چت حفظ شدند و اپ بدون pair مجدد متصل شد. (vc10 روی vc9؛ گواهی V2 SHA-256 هر دو `86214ba8…bf73f`)
- [x] **حجم APK:** `vc10` = 22,931,542 بایت (~۲۱.۹MB) در برابر 136,083,713 بایت vc9 (~۱۳۰MB)؛ فقط `lib/arm64-v8a`؛ `native-code: 'arm64-v8a'` در badging.
- [x] **مجوزها:** badging هیچ مجوز حساسی (دوربین، میکروفون، حافظه/مدیا، مخاطبین، موقعیت، تقویم، SMS، تماس/phone state، sensor، SYSTEM_ALERT_WINDOW، REQUEST_INSTALL_PACKAGES) نشان نمی‌دهد؛ فقط `INTERNET`، `POST_NOTIFICATIONS`، `VIBRATE`، `ACCESS_NETWORK_STATE`، `com.termux.permission.RUN_COMMAND` و مجوزهای عادی کتابخانه‌ها (اعلان/badge).
- [x] **manifest:** `allowBackup=false`، `fullBackupContent`، `dataExtractionRules`، `usesCleartextTraffic=false`، `networkSecurityConfig` ست شده‌اند؛ `<queries>` شامل `com.termux` است؛ فایل‌های XML (`network_security_config.xml`، `backup_rules.xml`، `data_extraction_rules.xml`) در prebuild تولید شدند.
- [x] **پنهان‌بودن عیب‌یابی در انتشار:** در تنظیمات vc10 بخش «عیب‌یابی» وجود ندارد؛ «امنیت و داده‌ها» (چرخش توکن، پاک‌کردن کش) و «درباره» با نسخه `0.2.0-rc.1` نمایش داده می‌شوند؛ deep link `openbotmobile://logs` به تنظیمات می‌رود.
- [x] **FLAG_SECURE:** در تنظیمات، `dumpsys window` پرچم `SECURE` را نشان داد و `screencap` خروجی صفر بایت داد (اسکرین‌شات مسدود).
- [x] **باندل بدون لاگ:** `bun run export:android` با کانال `release` موفق (۲٬۵۱۶٬۴۰۴ بایت)؛ پلاگین Babel `console.*`/`debugger` سورس اپ را حذف می‌کند.
- [x] **راه‌اندازی خودکار:** هاست متوقف + مجوز RUN_COMMAND لغو → دیالوگ سیستمی مجوز Termux → Alert تأیید → اسکریپت در Termux → هاست 0.2.0 اجرا و اپ متصل شد (بخش ۴.۱).
- [x] **چت روی نسخه جدید:** ارسال `rc10-test` → «rc10-test دریافت شد.» (۱۲٬۳۵۹ توکن) و `vpn-rc10-test` با VPN روشن → پاسخ درست.
- [x] **VPN روشن:** بخش ۴.۸.
- [x] **workflow و Release:** اجرای `50690542345` همه ۱۶ مرحله موفق؛ Release `v0.2.0-rc.1` غیر-draft و prerelease با ۴ asset؛ `sha256sum -c SHA256SUMS.txt` سبز؛ `apksigner` گواهی vc9 را تأیید کرد؛ `versionCode=10`، `versionName=0.2.0-rc.1`.
- [x] **نسخه نهایی `v0.2.0`:** تگ `v0.2.0` روی commit `dfb95c8` → workflow `50752941022` سبز → Release «Openbot Mobile 0.2.0» (Latest، غیر-prerelease) با ۴ asset: `openbot-mobile-0.2.0-vc11.apk` (22,931,546 بایت، SHA-256: `6c0043484e4969eff04036455b3b564e616e9324a0d876bb74098f79b48404c1`)، `host.js` (175,215)، `install-host.sh` (6,222)، `SHA256SUMS.txt`؛ `sha256sum -c` سبز؛ `apksigner` گواهی vc9 (`86214ba8…bf73f`) را تأیید کرد؛ `versionCode=11`، `versionName=0.2.0`؛ فقط `arm64-v8a`؛ مجوزها/`manifest` مثل vc10. نصب ارتقایی روی vc10 (`adb install -r`) موفق، `firstInstallTime` حفظ شد و اپ با توکن ذخیره‌شده خودکار متصل شد؛ چت `final-vc11-test` → «final-vc11-test دریافت شد.»؛ «بررسی اتصال» → «اتصال برقرار است (0.2.0)»؛ تنظیمات: «امنیت و داده‌ها» + «درباره» با «نسخه 0.2.0» و بدون «عیب‌یابی»؛ `FLAG_SECURE` فعال (`screencap` صفر بایت)؛ deep link `openbotmobile://logs` روی تنظیمات ماند؛ راه‌اندازی خودکار هاست با مجوز RUN_COMMAND لغوشده کامل اجرا شد (Alert توضیح → دیالوگ سیستمی ALLOW → Alert تأیید → پیشرفت → اتصال به لیست عامل‌ها در ~۳۰ ثانیه، دانلود از Release `v0.2.0`).
- [x] **اعلان در نسخه نهایی:** با اپ در پس‌زمینه، پایان پاسخ `notif-vc11-test` اعلان کانال `openbot` با عنوان «دستیار تست» و متن «notif-vc11-test دریافت شد.» تولید کرد؛ لمس اعلان چت همان عامل را باز کرد.
- [x] **انتشار چند-ABI نهایی `v0.2.0` (vc12، tag `v0.2.0` روی commit `0f376e0`، workflow `50760799024` سبز):** Release «Openbot Mobile 0.2.0» (Latest، غیر-prerelease) دارای ۸ asset است: پنج APK `vc12` — `arm64-v8a` (22,931,574 بایت، SHA-256: `7756f230caef67e9d20509f08f78b2d9da798c4984c39fca18ac8381e85d03b7`)، `armeabi-v7a` (21,780,314، `6bcf38f605f4924e6c3bf5af94e0d129315a01a0448324814886997df530005f`)، `x86` (23,768,446، `ee42a53bbeba5e49ed246a302a1db85deae0715cb7452c673fabac4e8e388d8a`)، `x86_64` (23,565,838، `ba816c3ecc17089d1e59d6395060086aad5c4ad776e555ed074be05e20f0972a`)، `universal` (50,289,270، `43a2d38e4c6bd3f78ee284cd20e239fdf3d7b0e78bb9f977762e7f7e9e21d515`) — به‌همراه `host.js` (175,215، SHA-256 `9e2b17df…ed9c58ee57`، بدون تغییر)، `install-host.sh` (6,222، SHA-256 `e5431064…fb43e9017`، بدون تغییر) و `SHA256SUMS.txt`؛ APK قدیمی vc11 از Release حذف شد؛ `sha256sum -c` هر ۸ asset سبز؛ هر پنج APK: امضای V2 با گواهی `86214ba845c21d69299bddb0ca2238c5fc25641d138a5777cc0e6c227c9bf73f`، `versionCode=12`، `versionName=0.2.0`، `minSdk 24`/`targetSdk 36`؛ ABIهای داخل هر APK دقیقاً مطابق نام آن و `universal` شامل `arm64-v8a armeabi-v7a x86 x86_64`؛ manifest سخت‌شده (`allowBackup=false`، `usesCleartextTraffic=false`، `fullBackupContent`/`dataExtractionRules`/`networkSecurityConfig`) و فقط مجوزهای عادی/لازم. نصب ارتقایی `arm64-v8a` روی vc11 با `adb install -r` موفق، `firstInstallTime` حفظ شد و اپ با توکن ذخیره‌شده بدون pair مجدد خودکار متصل شد؛ چت `vc12-abi-test` → «vc12-abi-test دریافت شد.»؛ «بررسی اتصال» → «اتصال برقرار است (0.2.0)»؛ تنظیمات: «نسخه 0.2.0» و بدون بخش «عیب‌یابی»؛ `FLAG_SECURE` فعال (`SECURE` در `dumpsys window` و `screencap` صفر بایت).
- [x] **نسخه `0.2.1` (vc13، tag `v0.2.1` روی commit `2f3b8cb`):** build تستی workflow `50848251491` (`publish=false`) artifact را با `SHA256SUMS.txt`، امضای هر پنج APK، `versionCode=13`/`versionName=0.2.1` و ABIها تأیید کرد؛ نصب ارتقایی روی vc12 (`adb install -r`) `firstInstallTime` را حفظ کرد، کارت OpenCode سه روش تأییدشده را نمایش داد، «بررسی OpenCode» باینری واقعی `$PREFIX/bin/opencode` (2.6.6، `termux-pkg`) را پذیرفت و ورودی `opencode-pty` را رد کرد، نصب خودکار وقتی OpenCode نبود با `pkg update -y` + `pkg install -y opencode` بسته رسمی را دوباره نصب کرد، چت `vc13-smoke-test` → «vc13-smoke-test دریافت شد.»، «درباره» نسخه 0.2.1 و بدون «عیب‌یابی»، و `FLAG_SECURE` فعال بود.
  - **انتشار نهایی `v0.2.1`:** workflow `50860326207` (`publish=true`) سبز؛ Release «Openbot Mobile 0.2.1» (Latest، غیر-prerelease، منتشرشده `2026-12-21T18:03:01Z`) با ۸ asset؛ دانلود کامل و `sha256sum -c SHA256SUMS.txt` سبز؛ پنج APK همگی گواهی `86214ba845c21d69299bddb0ca2238c5fc25641d138a5777cc0e6c227c9bf73f`، `versionCode=13`، `versionName=0.2.1` و ABI مطابق نام دارند؛ `universal` شامل `arm64-v8a armeabi-v7a x86 x86_64` است:
    - `openbot-mobile-0.2.1-vc13-arm64-v8a.apk` — 22,966,750 بایت — `ee2c29b1c63e9f03444006e3b7bd6d3485d66bab5fa0a878a9e684fddcf91378`
    - `openbot-mobile-0.2.1-vc13-armeabi-v7a.apk` — 21,815,486 بایت — `a72f4bad0bb6adb535f5e1c9c7945fc163fe262048d45bebf7a379ec6439f9e6`
    - `openbot-mobile-0.2.1-vc13-x86.apk` — 23,803,618 بایت — `2932d6d0c494c2065e0f52d4fc1c5cff1b3a020f7e1e07bdda69d582dec7508b`
    - `openbot-mobile-0.2.1-vc13-x86_64.apk` — 23,601,010 بایت — `ea3d5b0f2c8c422844bb4b9de2e93d348eb6765930c26d9715c719ac73444d28`
    - `openbot-mobile-0.2.1-vc13-universal.apk` — 50,324,446 بایت — `a9eb6b6d4accb5a070b3cf46e96b20a7560fcc80d98395d5a170ffcd031edfd4`
    - `host.js` — 178,418 بایت — `5e635625d72e51f7f78f6d5d4f57fdd60bfdbe86aeb40b0a3b5fde5975277e9f`
    - `install-host.sh` — 8,412 بایت — `8fdf34bbdca6026cc064f68329b359592230ca7947b028c1e3f16d9adda808a5`
    - `SHA256SUMS.txt` — 679 بایت — `e669b326e1d00f3dec9cc422da92013b9bdd20b25759cb64abfd490eb5df569d`
  - **تست APK منتشرشده روی دستگاه:** APK دانلودشده `arm64-v8a` با `adb install -r` روی build تستی vc13 نصب شد؛ `firstInstallTime` حفظ شد و SHA-256 فایل `base.apk` نصب‌شده دقیقاً `ee2c29b1…` (همان asset منتشرشده) است. اجرا → اتصال «متصل»، دو عامل و تاریخچه چت بارگذاری شد. از مسیر «تغییر اتصال» → «راه‌اندازی و اتصال خودکار» → تأیید، اسکریپت در Termux `install-host.sh`/`SHA256SUMS.txt` را از Release `v0.2.1` دانلود و بررسی کرد، `host.js` با SHA-256 `5e635625…` نصب شد و هاست از `0.2.0` (PID 32634) به `0.2.1` (PID 28734) ری‌استارت شد؛ `openbot-host doctor` همه ✓، «بررسی اتصال» → «اتصال برقرار است (0.2.1)» و چت `release-vc13-smoke` → «release-vc13-smoke دریافت شد.» (۱۳٬۹۲۳ توکن). `FLAG_SECURE` در تنظیمات/اتصال فعال بود (`screencap` صفر بایت؛ ناوبری با `uiautomator dump` تأیید شد).

### ۴.۱۰ بهبود متن ترکیبی فارسی/انگلیسی (bidi، پس از v0.2.1)

- [x] **تست‌های خودکار:** `bun run mobile:test` → ۱۰ pass، ۰ fail (۳۱ expect)؛ `bun run typecheck` سبز؛ `bun run host:test` بدون تغییر ۵۳ pass/۳ skip؛ `bun run export:android` سبز (باندل ~۲.۶MB).
- [x] **Expo Go روی Android 12 (`M2102J20SG`)** با کد bidi: کارت OpenCode در تنظیمات (عنوان، توضیح، سه روش نصب، دستورهای LTR، یادداشت `curl`/npm/bun)، کارت اتصال/InfoLine ارائه‌دهنده/توکن، لیست عامل‌ها و بنر آفلاین، هدر «در حال اتصال مجدد… · Openbot Mobile Host»، پیام ترکیبی کاربر `پاسخ کوتاه بده: JSEVT1`/`JSEVT2`/`JSFROZ1` با پاسخ‌های لاتین تک‌خطی (`JSEVT1` و ...) و بلوک تفکر، Alert «فقط در نسخهٔ نصب‌شدهٔ اندروید… (نه در Expo Go)»، صفحه اتصال و تنظیمات در حالت انگلیسی (بدون ایزولهٔ اضافه/جابه‌جایی) بررسی و خوانا بودند؛ نقطه‌گذاری/پرانتز جابه‌جا نشد و دستور/URL/توکن LTR ماند.
- [x] **رفع‌های کد:** ایزوله‌سازی همهٔ پارامترهای `translate`؛ ایزوله‌سازی توکن‌های لاتین ثابت در رشته‌های `fa` (۳۸۸ کلید همگام `fa`/`en`)؛ جداسازی ردیف‌های ردشدهٔ OpenCode (مسیر LTR + دلیل RTL)؛ جهت خودکار بلوک‌های پویا/خطا/اعلان/Toast/هدر/کارت؛ LTR برای کد/مسیر/URL/خروجی ابزار؛ ایزوله‌سازی inline Markdown؛ اصلاح پیام خروج پرچم (`--{flag} exited with code {code}`)؛ افزودن تست `apps/mobile/test/bidi.test.ts` و اجرای آن در CI (`mobile:test`).
- [x] **تأیید در APK واقعی `0.2.2` (vc14، build تستی `50882562160`، commit `6c44c83`) روی Android 12 (`M2102J20SG`):** نصب ارتقایی `arm64-v8a` روی v0.2.1 با `adb install -r` موفق (`versionCode=14`، `versionName=0.2.2`)؛ اجرا → MainActivity فوکوس، «Openbot Mobile Host · متصل»؛ لیست عامل‌ها/چت با پیام ترکیبی (`CONC-2: … sleep 90 …`) و کارت ابزار (`sleep 90` / `execute · shell` — LTR) و پاسخ «تمام شد.»؛ شمارندهٔ توکن با ایزوله (`\u2068…\u2069 توکن`)؛ تنظیمات: `fl=… SECURE …` در `dumpsys window`؛ «بررسی OpenCode» → «OpenCode واقعی پیدا شد (نسخه 2.6.6)» و «۴ مورد بررسی شد؛ ۳ مورد هم‌نام/نامعتبر رد شد» با ردیف‌های ردشده (مسیر LTR + دلیل RTL با ایزولهٔ `--version`/`--help`/کدها)؛ «درباره» → «نسخه 0.2.2» با ایزولهٔ نسخه/`MIT`/`OpenBot`؛ بدون کرش.
- [x] **کارت Approval:** در این build موردی در انتظار نبود؛ ایزوله‌سازی `ApprovalCard` با تست‌های bidi و بازبینی کد پوشش داده شده است.

### ۴.۱۱ سازگاری اندروید ۱۵–۱۷، نصب مستقیم و عیب‌یابی «باز نشدن» (v0.2.2)

- [x] **بررسی APKها:** `scripts/check-apk-compat.py` روی هر پنج APK build تستی `0.2.2` سبز: `package=app.openbotmobile.mobile`، `versionName=0.2.2`، `versionCode=14`، `minSdk=24`، `targetSdk=36`، `compileSdk=37`؛ manifest سخت‌شده (`allowBackup=false`، `usesCleartextTraffic=false`، `networkSecurityConfig`/`fullBackupContent`/`dataExtractionRules`)؛ کتابخانه‌های ۶۴بیتی (`arm64-v8a`/`x86_64`) ELF64 با `PT_LOAD ≥ 0x4000` (۱۶KB) و ۳۲بیتی (`armeabi-v7a`/`x86`) ELF32 با `PT_LOAD ≥ 0x1000` (۴KB)؛ `unzip` نشان داد `universal` هر چهار ABI و بقیه فقط ABI خودشان را دارند؛ امضای V2 هر پنج APK با گواهی `86214ba845c21d69299bddb0ca2238c5fc25641d138a5777cc0e6c227c9bf73f` (هم با `apksigner` در CI و هم با استخراج مستقیم گواهی از APK Signing Block).
- [x] **علت‌یابی مشکل اندروید ۱۷ (بازبینی مستندات رسمی گوگل، ۲۰۲۶-۱۲-۲۲):** مشکل دو لایهٔ سیستمی دارد نه باگ کد اپ: (۱) هشدارهای Play Protect برای APK خارج از Google Play (با «More details → Install anyway» رد می‌شود)؛ (۲) تأییدیهٔ توسعه‌دهندهٔ اندروید (سرویس `Android Developer Verifier` از ژوئن ۲۰۲۶). طبق صفحهٔ رسمی و FAQ گوگل: از ۳۰ سپتامبر ۲۰۲۶ فقط نصب از ۷ استور همکار (Google Play، HONOR، OPPO، Samsung Galaxy Store، Transsion Palm، vivo، Xiaomi GetApps) در برزیل/اندونزی/سنگاپور/تایلند روی دستگاه‌های certified اندروید ۸+ بررسی می‌شود؛ نصب مستقیم APK و استورهای غیرهمکار در ۲۰۲۶ مشمول نیستند (FAQ، به‌روزرسانی ۲۰۲۶-۰۷-۱۵) و در ۲۰۲۷ بررسی روی همهٔ اپ‌ها/دستگاه‌های certified جهانی می‌شود. روی دستگاه‌های واقع در کشورهای تحت تحریم جامع (از جمله ایران) بررسی اجرا نمی‌شود و توسعه‌دهندهٔ مقیم نمی‌تواند احراز هویت کند (FAQ، ۲۰۲۶-۰۹-۳۰). در مناطق مشمول، اپ ثبت‌نشده فقط با ADB (بدون انتظار) یا advanced flow (یک‌بار برای هر دستگاه: Developer options → تأیید → ری‌استارت → ۲۴ ساعت انتظار → بیومتریک/PIN → فعال برای ۷ روز یا همیشه؛ هشدار Install Anyway می‌ماند) نصب/آپدیت می‌شود. غیرفعال/حذف‌کردن Play Store یا Play Protect نه مشکل را حل می‌کند نه درست است. بررسی کد/وابستگی‌ها (RN 0.88.2، Expo SDK 58، بدون `expo-updates`) و APK هیچ ناسازگاری شناخته‌شده‌ای برای اندروید ۱۷ نشان نداد؛ `targetSdk 36` است.
- [x] **تغییرات کد/مستندات:** افزودن `scripts/check-apk-compat.py` (شامل بررسی گواهی V2) و اجرای آن در مرحلهٔ Stage ورک‌فلو؛ یادداشت‌های انتشار با راهنمای دقیق نصب اندروید ۱۶/۱۷؛ سند `docs/ANDROID-17.md` (Play Protect، دامنهٔ ۲۰۲۶/۲۰۲۷، کشورهای تحریم، ADB، advanced flow، Full/Limited distribution و Play/استور/رجیستری متن‌باز، Advanced Protection، چک‌لیست «نصب شد ولی باز نمی‌شود» با `logcat -b crash -d`) و به‌روزرسانی `README.md`/`README.fa.md`/`docs/RELEASE.md`/`docs/PRD.md`/`AGENTS.md`.
- [x] **محدودیت تست:** دستگاه تست حاضر Android 12 است؛ نصب/اجرای واقعی روی Android 17 و منطقهٔ اجراشده در دسترس نبود. شبیه‌سازی «نصب با ADB» و بررسی استاتیک APK انجام شد؛ برای باز شدن اپ روی Android 17 باید در صورت ادامهٔ مشکل، متن دقیق خطا/`adb logcat -b crash -d` از دستگاه دوست گرفته شود. ثبت بسته در Android Developer Console نیازمند حساب نگه‌دارنده است و انجام نشده (چک‌لیست در `docs/RELEASE.md`).

- [x] **انتشار نهایی `v0.2.2` (vc14، commit `0ffe8c51a3ae77d3ac2df61091864b43c09a5d2a`):** workflow `50889976350` (`publish=true`) سبز (شروع `2026-12-21T20:18:09Z`، پایان `20:36:37Z`)؛ Release «Openbot Mobile 0.2.2» در `2026-12-21T20:36:33Z` منتشر شد: tag `v0.2.2`، non-draft، non-prerelease، Latest، با ۸ asset. دانلود کامل ۸ فایل و `sha256sum -c SHA256SUMS.txt` سبز؛ `check-apk-compat.py --version 0.2.2 --version-code 14` روی هر پنج APK منتشرشده سبز (بسته/نسخه/SDK/manifest/هم‌راستایی ۱۶KB و ۴KB/گواهی V2 `86214ba8…bf73f`):
    - `openbot-mobile-0.2.2-vc14-arm64-v8a.apk` — 22,972,698 بایت — `5f8fb91768c348cf18b6f0feb7108aa2826a1dbe942a02e1443aa2432fdd14b1`
    - `openbot-mobile-0.2.2-vc14-armeabi-v7a.apk` — 21,821,434 بایت — `33d25efab23f2b4453f745e72c6ae47519bc8db40549a776ca44fc70c36eb0f1`
    - `openbot-mobile-0.2.2-vc14-x86.apk` — 23,809,566 بایت — `60c31f158835dfd8da20d9e435e28083732e4efa33676a79865365d146ab12fe`
    - `openbot-mobile-0.2.2-vc14-x86_64.apk` — 23,606,958 بایت — `b66e1b977f7be56ca962e4578577c0e990d0c4528ecc15f4d222cc0c4f6b864b`
    - `openbot-mobile-0.2.2-vc14-universal.apk` — 50,330,394 بایت — `672e0447db9eeda16389eca76bb66af2df74cea1f8d8a54ed80ccf3fdd99dc50`
    - `host.js` — 178,418 بایت — `437b6b6654a198319fb1979017e03d97180fc404946c30de4ac5bf8300f07b02`
    - `install-host.sh` — 8,412 بایت — `8fdf34bbdca6026cc064f68329b359592230ca7947b028c1e3f16d9adda808a5`
    - `SHA256SUMS.txt` — 679 بایت — `9d70547e000e155bac72099562d54455dbd838a57dbce6b52f5d133475e0d7c0`
- [x] **تست APK منتشرشده روی دستگاه:** `arm64-v8a` منتشرشده با `adb install -r` روی build تستی vc14 نصب شد؛ `firstInstallTime=2026-12-17 15:30:43` حفظ شد (`lastUpdateTime=2026-12-22 00:17:27`)، `versionCode=14`/`versionName=0.2.2`/`minSdk 24`/`targetSdk 36`؛ SHA-256 فایل `base.apk` نصب‌شده دقیقاً `5f8fb917…` (همان asset منتشرشده) است. اجرا → MainActivity فوکوس، «Openbot Mobile Host · متصل»، دو عامل «آماده»؛ تنظیمات: `fl=… SECURE …` در `dumpsys window` و ردیف bidi (`OpenCode 2.6.6 — انجام شد`)، «درباره» → `نسخه 0.2.2` با ایزولهٔ نسخه/`MIT`/`OpenBot`؛ بدون کرش و دستگاه به Termux برگردانده شد. هاست متصل همان `0.2.1` قبلی (PID 28734) بود و نصب‌کنندهٔ خودکار هاست از Release `v0.2.2` دوباره اجرا نشد (فقط `host.js`/`install-host.sh` با SHA-256 تأیید شدند).
- [x] **یادداشت انتشار و هم‌گام‌سازی مستندات:** یادداشت Release `v0.2.2` پس از انتشار با متن دقیق (دامنهٔ ۲۰۲۶ فقط استورهای همکار در ۴ کشور؛ عدم اجرا در کشورهای تحت تحریم جامع؛ ۲۰۲۷ جهانی؛ ADB/advanced flow؛ Full/Play/استور/رجیستری متن‌باز و Limited distribution رایگان تا ۵۰ دستگاه) ویرایش شد؛ قالب یادداشت در `.github/workflows/android-release.yml` و `docs/ANDROID-17.md`/`README.md`/`README.fa.md`/`docs/RELEASE.md`/`docs/PRD.md`/`AGENTS.md` هم‌راستا شدند.

### وضعیت اجرای فعلی (۲۰۲۶-۱۲-۲۱)

- دیباگ با Expo Go روی `M2102J20SG` (Android 12) تقریباً کامل شد: خوش‌آمد/کپی دستور، اتصال/قطع و اتصال مجدد/توکن نامعتبر، صفحه اسکن QR (بدون اسکن کامل)، ساخت/ویرایش/سنجاق/آرشیو/حذف عامل، چت/استریم واقعی، Markdown (تیتر/لیست/جدول/بلوک کد)، صف/لغو/توقف، Retry پس از ری‌استارت هاست، بارگذاری تاریخچه >۵۰، کارت/بنر/لیست تأییدیه‌ها (یک‌بار/رد/همیشه)، پیوست گالری/دوربین/DocumentPicker و خطای >۱۰MB، مرور/ویرایش/حذف فایل‌ها، آفلاین، اعلان روشن/خاموش، تنظیمات (بررسی اتصال/لاگ‌ها/چرخش توکن UI/پاک‌کردن کش/قطع اتصال)، دو عامل هم‌زمان و پردازش turn با صفحه خاموش ✅.
- APK ریلیز vc4 (EAS build `7f365f36-de84-4f24-8cd4-ca1b2dc43060`، `versionCode 4`، SHA-256: `6b25022681c3607115bf70479556b9006a322233acbf5e45c7c0015130eeb48d`) روی دستگاه نصب و تست شد: onboarding، deep link جفت‌شدن، اتصال دستی، لیست عامل‌ها، چت واقعی (پاسخ ۱۲ به ۷+۵)، بلوک تفکر، تأییدیه «اجازه یک‌بار» و اجرای `echo openbot-ok`، فایل‌ها (لیست/باز کردن/کپی محتوا/ساخت فایل/ویرایش و ذخیره)، آفلاین/outbox دقیقاً یک‌بار، اعلان پس‌زمینه و باز شدن چت با لمس اعلان، تغییر زبان/تم، بررسی اتصال.
- باگ‌های پیداشده در APK vc4 و رفع‌شده در commit `3865abf`:
  1. Sheetهای دارای ورودی زیر کیبورد پنهان می‌شدند → `KeyboardAvoidingView` در `Modal` + `keyboardShouldPersistTaps` (تأیید در Expo Go).
  2. آکولاد/کاماهای خنثی در ویرایشگر فایل‌های کد در RTL جابه‌جا می‌شدند → `direction: 'ltr'` روی `TextInput` (تأیید در Expo Go؛ `writingDirection` در اندروید اعمال نمی‌شود).
  3. متن نتیجه «بررسی اتصال» پس از تغییر زبان به‌روز نمی‌شد → ذخیره داده و ترجمه در زمان رندر.
  4. اعلان محلی روی کانال fallback می‌رفت → `channelId` در `trigger` اندروید (نیازمند تأیید در APK نهایی).
- رفع‌های تأییدشده در Expo Go پس از vc4 (در commit بعدی):
  - آپلود پیوست DocumentPicker در Expo SDK 58 با `FormData` سازگار با Expo fetch (`ExpoFile` + `bytes()`)، `copyToCacheDirectory: false` برای URI مستقیم `content://` و پیش‌بررسی ۱۰MB با خطای ترجمه‌شده.
  - پیام خطای «بررسی اتصال» با خروجی ساخت‌یافته `refreshInfo` و `describeApiError` ترجمه می‌شود.
  - پیام `failed` دارای `message.error` فقط یک جعبه خطا نشان می‌دهد (part تکراری `error` رندر نمی‌شود).
  - وضعیت عامل‌ها پس از ری‌استارت هاست کهنه نمی‌ماند: سرور پس از `hello` برای همه عامل‌ها snapshot `agent.status` با `seq` منتشر می‌کند.
  - بازیابی پس از ری‌استارت، رویداد `message.completed` را برای پیام‌های کاربر و دستیار `failed` با خطای `Host restarted…` دوباره منتشر می‌کند تا دکمه Retry دیده شود.
- APK ریلیز vc7 (EAS build `24fb64be-33d1-47e9-a8a4-b101e5c2bd76`، `versionCode 7`، commit `8e741cf`) روی دستگاه نصب و تست دود شد: اجرا و اتصال خودکار، کانال اعلان `openbot`، پاسخ واقعی چت، اعلان پس‌زمینه و ناوبری با لمس اعلان، آپلود مستقیم curl و آپلود DocumentPicker در فایل‌های هاست.
- باگ‌های بلوکه‌کننده انتشار در vc7 و رفع آن‌ها (تست‌شده در vc9):
  1. **Composer پشت کیبورد:** `Screen` در اندروید `KeyboardAvoidingView` را بدون behavior می‌ساخت؛ به `height` تغییر کرد (مثل `Sheet`). در Expo Go تأیید شد: با کیبورد باز، Composer در y=1518–1634 و بالای IME (تا 1655) می‌ماند.
  2. **به‌نظر هنگ‌کردن پس از بازگشت از پیکر/تنظیمات/HOME:** ریشه در WebSocket بود نه فریز اپ. با VPN روشن، شبکه VPN پروکسی `127.0.0.1:10808` را اعلام می‌کند و OkHttp ترافیک loopback را از آن می‌فرستد؛ پروکسی هدرهای `Upgrade`/`Connection` را حذف می‌کند و `server.upgrade` با `false` جواب می‌دهد (426). در نتیجه reconnect هرگز موفق نمی‌شود و بنر «در حال تلاش مجدد…» می‌ماند؛ thread اصلی و JS سالم‌اند، تایمرها و reconnect با backoff کار می‌کنند و UI به لمس پاسخ می‌دهد (با Perfetto و logcat تأیید شد).
     - تلاش اول (vc8، commit `547ce62`): پچ سورس `node_modules/react-native` (`patches/react-native@0.88.2.patch` + `postinstall`). این پچ روی EAS اعمال شد (`[ensure-patches] already applied`) ولی در APK اثری نداشت چون RN 0.88 اندروید از آرتیفکت آماده `com.facebook.react:react-android` استفاده می‌کند و `:react-native` از سورس کامپایل نمی‌شود (در لاگ build هیچ تسک کامپایل RN نبود و در دستگاه با VPN روشن، لاگ VPN هنوز درخواست‌های `http://127.0.0.1:4780/v1/ws` را از پروکسی نشان می‌داد).
     - رفع نهایی (vc9): پلاگین Expo `apps/mobile/plugins/with-local-proxy-bypass.js` که در `MainApplication.onCreate()` قبل از `loadReactNative` یک `ProxySelector` سراسری نصب می‌کند (loopback/RFC1918/`.local` مستقیم، بقیه با selector پیش‌فرض قبلی). پچ RN و `scripts/ensure-patches.mjs` حذف شدند. نیازمند تأیید در APK vc9 با VPN روشن.
- APK vc8 (EAS build `9a28e8b4-cb17-4ff2-96f2-a037b8402490`، `versionCode 8`، commit `547ce62`، SHA-256: `9115db896f564f49a03c52936508b0d9354f01ce230a02ac9c97d04e098e84d2`) با VPN روشن نصب و تست شد: اتصال برقرار نشد و لاگ VPN نشان داد درخواست‌های `127.0.0.1:4780` هنوز از پروکسی عبور می‌کنند؛ یعنی پچ سورس RN در APK اثری ندارد (RN اندروید از AAR آماده استفاده می‌کند). این APK منتشر نمی‌شود.
- APK vc9 (EAS build `23ffadf2-b9ee-46de-b0ca-2c8a20f51b79`، `versionCode 9`، commit `7499913`، SHA-256: `2eb92a89b866c7a7c7fd9bb62f1b98880c1ddae3e2973094c9d07cd805a92c21`) نصب و تست شد:
  - **تأیید bypass بدون VPN:** با تنظیم پروکسی سراسری `127.0.0.1:18080` روی دستگاه (مثل مکانیزم HttpProxy VPN)، برنامه‌های دیگر درخواست‌های `CONNECT` خود را به پروکسی می‌فرستادند اما هیچ درخواستی برای `127.0.0.1:4780` به پروکسی نرسید و اپ «متصل» ماند؛ یعنی `LocalProxyBypass` برای loopback کار می‌کند.
  - **کیبورد:** Composer در y=1518–1634 و بالای IME (تا 1655) ماند؛ تایپ متن بدون جابه‌جایی.
  - **پس‌زمینه/بازگشت:** HOME و بازگشت به اپ، اتصال «متصل» ماند.
  - **Picker:** باز کردن DocumentPicker و لغو آن، اپ را به چت برگرداند و Composer فعال بود.
  - **پیوست:** انتخاب `test-vc9.txt` از Downloads، نمایش chip، ارسال پیام و آپلود فایل در `agents/ag_fd87275b8ac5/uploads/test-vc9.txt` تأیید شد.
  - **اعلان:** کانال اعلان و لمس اعلان، چت عامل را باز کرد.
  - **قطع/وصل هاست:** با توقف هاست بنر «اتصال به هاست قطع شد؛ در حال تلاش مجدد…» ظاهر شد و پس از `openbot-host start` خودکار برقرار شد.
  - **بررسی اتصال:** خطای ترجمه‌شده «اتصال به هاست برقرار نیست…» و پیام موفقیت «اتصال برقرار است (0.1.0)» درست نمایش داده شدند.
  - **ویرایشگر کد:** فایل `opencode.json` در ویرایشگر با جهت LTR و فونت یکنواخت نمایش داده شد (خط بلند URL به‌درستی wrap شد).
  - **باقی‌مانده:** تست نهایی با VPN واقعی (pattng/v2rayNG) پس از ساعت ۲:۲۰ به وقت ایران؛ تا آن زمان VPN روشن نمی‌شود.
- تست‌ها: `bun run typecheck`، `bun run host:test` (۴۵ pass / ۳ skip / ۰ fail) و `export:android` سبز.
- محدودیت‌های Expo Go (نیازمند تأیید در APK نهایی): اعلان‌ها روی کانال `expo_notifications_fallback_notification_channel` می‌روند چون `host.exp.exponent` کانال `openbot` ندارد؛ لمس اعلان در Expo Go اپ را به foreground نمی‌آورد؛ پلاگین بومی `with-local-proxy-bypass` در Expo Go اجرا نمی‌شود و برای تست Expo Go باید VPN خاموش باشد.
- **تأیید VPN روشن (۲۰۲۶-۱۲-۲۱، پس از ساعت ۲:۲۰ به وقت ایران):** با APK vc10 و VPN pattng متصل (`HttpProxy 127.0.0.1:10808`، `tun0`): شروع سرد اپ → «Openbot Mobile Host · متصل»؛ HOME/بازگشت → متصل؛ ارسال `vpn-rc10-test` در چت → پاسخ «vpn-rc10-test دریافت شد.» (۱۲٬۳۷۹ توکن)؛ «بررسی اتصال» → «اتصال برقرار است (0.2.0)». VPN بلافاصله خاموش شد. یعنی `LocalProxyBypass` در APK امضاشده با build جدید (R8/minify) هم loopback را از پروکسی VPN مستثنی می‌کند.
- **APK `0.2.0-rc.1` (vc10، GitHub Actions run `50690542345`، SHA-256: `095e26d1703ac5becb54c05b3c2c0846e1f5c03fd7cc7be1718f7de47f57bd61`، 22,931,542 بایت):** روی vc9 نصب ارتقایی شد و موارد بخش ۴.۹ تأیید شدند: حفظ داده/اتصال، راه‌اندازی خودکار هاست از GitHub Release (vc10 با `EXPO_PUBLIC_HOST_RELEASE_BASE` روی URL تگ `v0.2.0-rc.1` ساخته شد)، اتصال و چت، پنهان‌بودن عیب‌یابی، `FLAG_SECURE`، مجوزها/اندازه/امضا، VPN روشن. هاست هم به `0.2.0` ارتقا یافت (`host.js` SHA-256: `9e2b17dfa4df67336de1b1056e5b42d5658e21eee0da3c0e167d27ed9c58ee57`؛ `install-host.sh` SHA-256: `e54310641b0fba42633fb7071d561e1cfa784c5269a17f5a0f4a563fb43e9017`).
- **APK `0.2.0` نهایی (vc11، GitHub Actions run `50752941022`، commit `dfb95c8`، SHA-256: `6c0043484e4969eff04036455b3b564e616e9324a0d876bb74098f79b48404c1`، 22,931,546 بایت):** روی vc10 نصب ارتقایی شد؛ همه موارد بخش ۴.۹ از جمله اتصال خودکار، چت، اعلان/لمس اعلان، تنظیمات/`FLAG_SECURE`/deep link و راه‌اندازی خودکار هاست از Release `v0.2.0` تأیید شدند. Release نهایی اکنون Latest است و `HOST_RELEASE_BASE` پیش‌فرض (`releases/latest/download`) و URL تگ `v0.2.0` هر دو به همین assetها می‌رسند.
- **وضعیت پایانی 0.2.0:** مستندات (`README`، `PRD`، `ARCHITECTURE`، `DESIGN`، `PROTOCOL`، `SECURITY`، `RELEASE`، `TEST-PLAN`، `AGENTS`) و گراف Graphify (۱۴۲۵ گره، ۳۶۸۴ یال، ۸۹ community که همه برچسب دستی دارند و فایل pending ندارد) به‌روز شدند؛ CI `main` (run `50760780962`) سبز است؛ انتشار `v0.2.0` چند-ABI نهایی و تست‌شده است.

### ۴.۱۲ پیام‌های سنجاق‌شده (نسخه بعدی، در حال توسعه)

تست خودکار (در زمان تست A1؛ اعداد به‌روز در بالای سند): `bun run host:test`، `bun run mobile:test`، `bun run typecheck` و `cd apps/mobile && bun run export:android` سبز.

**تست دستگاه (۲۰۲۶-۱۲-۲۴، Expo Go روی `M2102J20SG`/Android 12، هاست dev نسخه ۰.۲.۲):** مهاجرت واقعی `host.db` از v1 به v2 انجام و ۲ عامل و ۱۳۸ پیام حفظ شد؛ شیت عملیات، سنجاق پیام کاربر و دستیار، بج ۱→۲، شیت سنجاق‌ها با ترتیب جدیدترین و نویسنده، برداشتن سنجاق از شیت و منوی پیام، و بازیابی سنجاق پس از force-stop/بازگشایی اپ تأیید شد. VPN روشن بود و WebSocket در Expo Go (بدون پلاگین bypass) وصل نشد؛ مسیرهای REST کار کردند، بنابراین موارد نیازمند WS زنده/آفلاین/دو کلاینت در چک‌لیست زیر باز هستند. سنجاق تستی در پایان از دادهٔ کاربر پاک شد.

- [x] نگه‌داشتن پیام کاربر/دستیار شیت «عملیات پیام» را باز کند؛ گزینه‌های کپی/نقل‌قول/سنجاق در دسترس باشند. (Expo Go)
- [ ] کپی متن، همان متن قبلی را در کلیپ‌بورد بگذارد و Toast «متن کپی شد» بدهد. (منطق کپی قبلی؛ پس از انتقال به شیت دوباره تست نشده)
- [x] سنجاق یک پیام نهایی: نشان «سنجاق‌شده» در حباب، بج شمارنده در هدر، نمایش در شیت سنجاق‌ها با نویسنده/زمان/متن. (Expo Go: پیام کاربر و دستیار)
- [x] برداشتن سنجاق از شیت یا منوی پیام، بج و نشان را فوراً به‌روز کند. (Expo Go؛ هم از شیت سنجاق‌ها و هم از «Unpin message» در شیت عملیات)
- [ ] سنجاق پیام سیستمی، پیام محلی/outbox و پیام `queued`/`sent`/`streaming` غیرفعال باشد و توضیح دلیل دیده شود.
- [ ] پرش از شیت سنجاق‌ها به پیام قدیمیِ خارج از ۵۰ پیام بارگذاری‌شده، با `loadOlder` کار کند و auto-scroll را به پایین برنگرداند.
- [ ] سقف ۵۰: سنجاق پنجاه‌ویکم Toast خطای ترجمه‌شده بدهد و سنجاق‌های قبلی دست‌نخورده بمانند.
- [ ] Retry پیام کاربر سنجاق‌شده، سنجاق را پاک کند و snapshot جدید در کلاینت دوم دیده شود.
- [x] پس از force-stop و بازگشایی مجدد اپ (با هاست در حال اجرا)، سنجاق‌ها از کش/سرور بازگردند و بج/نشان درست باشند. (Expo Go)
- [ ] پس از ری‌استارت هاست و در حالت آفلاین، سنجاق‌های کش‌شده بدون شبکه نمایش داده شوند.
- [ ] حذف عامل، سنجاق‌های آن را از state و `cached_pins` پاک کند.
- [ ] همگام‌سازی دو کلاینت/دو دستگاه با رویداد `message-pins-changed` و بدون بازنویسی snapshot جدید توسط پاسخ REST دیررس.
- [ ] رشته‌های فارسی/انگلیسی، اعداد فارسی شمارنده، RTL و bidi متن سنجاق در هر دو زبان درست باشند.

### ۴.۱۳ نقل‌قول پیام (نسخه بعدی، در حال توسعه)

تست خودکار: `bun run mobile:test` شامل `quotes.test.ts` (۶ تست)؛ `bun run typecheck` و `bun run test` سبز. قرارداد هاست و اسکیما تغییری ندارند.

**تست دستگاه (۲۰۲۶-۱۲-۲۴، Expo Go روی Android 12):** شیت «Message actions» سه ردیف Copy text / Quote / Pin message را نشان داد؛ با زدن Quote، متن پیام با پیشوند `> ` در Composer درج شد، کیبورد باز و فوکوس فعال شد و متن تایپ‌شدهٔ بعدی پس از یک خط خالی به نقل‌قول اضافه شد. پیام ارسال نشد (برای جلوگیری از مصرف مدل) و پیش‌نویس با force-stop پاک شد.

- [x] نگه‌داشتن پیام کاربر/دستیار → شیت شامل «نقل‌قول»؛ پیام سیستمی/بدون محتوا ردیف نقل‌قول ندارد. (Expo Go)
- [x] انتخاب نقل‌قول متن را با پیشوند `> ` در Composer درج کند، پیش‌نویس قبلی حفظ شود، کیبورد باز و فوکوس فعال باشد. (Expo Go)
- [ ] نقل‌قول چندخطی، پیام پیوست‌دار بدون متن، سقف ۴۰۰ کاراکتر و عدم شکستن ایموجی روی دستگاه/دو زبان (منطق خالص در `quotes.test.ts` پوشش داده شده).
- [ ] ارسال پیام نقل‌قول‌شده به مدل و نمایش درست RTL/bidi حباب و پاسخ عامل.
- [ ] بررسی ظاهر پیشوند `> ` در حالت زبان فارسی/RTL و امکان ویرایش/حذف آسان آن.

### ۴.۱۴ جست‌وجوی چت (نسخه ۰.۲.۳)

تست خودکار: `bun run host:test` (۶۷ pass / ۳ skip / ۰ fail، ۷۱۵ expect)، `bun run mobile:test` (۲۹ pass / ۰ fail، ۸۸ expect)، `bun run typecheck` و `cd apps/mobile && bun run export:android` سبز. قرارداد مشترک در `packages/contracts/src/search.ts` بدون تغییر اسکیما (همچنان v2) است.

**تست REST روی هاست واقعی (dev، ۲۰۲۶-۱۲-۲۴):** روی عامل تست با ۱۱۶ پیام، `q=vc13` چهار نتیجه و `q=vc1` شامل صفحه‌بندی (`hasMore=true`، cursor) برگرداند؛ query کوتاه `e` ۲۵ نتیجه از ۵۰ سقف با `hasMore=true` داد و صفحهٔ بعد با `before=<cursor>` ادامه یافت. پاسخ‌ها `agentId`/`query` نرمال‌شده/`author`/`snippet`/`createdAt` داشتند.

**تست دستگاه (۲۰۲۶-۱۲-۲۴، Expo Go روی `M2102J20SG`/Android 12، هاست dev ۰.۲.۲ + کد جدید):**
- هدر چت سه آیکون جست‌وجو، سنجاق و سه‌نقطه را بدون هم‌پوشانی با عنوان نشان داد.
- لمس آیکون جست‌وجو شیت «Search chat» را با حالت راهنما و ورودی فوکوس‌شده + کیبورد باز کرد؛ تایپ `vc1` ۱۰ نتیجه با نویسنده، زمان و هایلایت `vc1` نشان داد.
- تایپ `e` ۲۵ نتیجه و دکمهٔ «Load more» را نشان داد؛ لمس «Load more» نتیجه‌های قدیمی‌تر را اضافه کرد و دکمه حذف شد (چون کمتر از ۵۰ نتیجه بود).
- لمس نتیجهٔ قدیمی (`QUEUED-4`) شیت را بست و با بارگذاری تاریخچهٔ قدیمی‌تر (`loadOlder`) و `scrollToMessage` به همان پیام قدیمی در بالای صفحه پرش کرد (auto-scroll به پایین برنگشت).
- query بی‌تطبیق (`zzzz`) حالت «No matches» را نشان داد.
- منوی سه‌نقطه شیت «Agent actions» با ردیف‌های Files / Edit agent را باز کرد؛ ناوبری به صفحه‌های فایل‌ها و ویرایش و بازگشت درست بود.
- در پایان، پیامی ارسال نشد، هاست/Metro متوقف و Expo Go force-stop شد، `tsconfig.json`/`expo-env.d.ts` بازگردانی شد و دادهٔ تستی باقی نماند.

- [x] endpoint جست‌وجو با نرمال‌سازی حروف عربی/فارسی، lowercase ASCII، literal بودن `%`/`_`/`\`، فشرده‌سازی فاصله/خط جدید، فیلتر پیام‌های نهایی کاربر/دستیار/part متنی و جداسازی عامل‌ها (تست هاست).
- [x] صفحه‌بندی جدیدترین‌اول با cursor `rowid`، `hasMore`/`nextCursor` و سقف/پیش‌فرض limit؛ اعتبارسنجی `q` خالی/بیش از ۲۰۰ کاراکتر، cursor نامعتبر و `404` عامل ناموجود (تست هاست).
- [x] snippet محدود حول اولین تطبیق، `…` در برش و عدم شکستن surrogate pair ایموجی (تست هاست).
- [x] نرمال‌سازی query و `splitSearchHighlight` روی دستگاه/دو زبان با تست‌های خالص `search.test.ts`.
- [x] باز شدن شیت جست‌وجو، حالت راهنما، فوکوس ورودی و نمایش نتیجه‌ها با نویسنده/زمان/هایلایت. (Expo Go)
- [x] دکمهٔ «نتایج بیشتر» و بارگذاری صفحهٔ بعد با cursor. (Expo Go)
- [x] پرش از نتیجه به پیام قدیمی خارج از پیام‌های بارگذاری‌شده با `loadOlder` و بازماندن موقعیت اسکرول. (Expo Go)
- [x] حالت «نتیجه‌ای پیدا نشد» و بستن/پاک‌شدن state شیت. (Expo Go)
- [x] منوی سه‌نقطه (Files/Edit agent) و حفظ دسترسی به فایل‌ها/ویرایش بدون شلوغی هدر. (Expo Go)
- [ ] حالت خطا/شبکه و دکمهٔ «تلاش دوباره» در UI روی دستگاه.
- [ ] ظاهر RTL/فارسی شیت، هایلایت و snippet ترکیبی روی دستگاه (منطق نرمال‌سازی/هایلایت خودکار تست شده).
- [ ] Toast «پیام در تاریخچه پیدا نشد» وقتی پیام پس از ۲۰ صفحه `loadOlder` یا با حذف/تغییر تاریخچه در دسترس نیست.
- [x] تست جست‌وجو در APK منتشرشدهٔ `0.2.3` با هاست هم‌نسخه (2026-12-24؛ جزئیات پایین).

**انتشار نهایی `v0.2.3` (vc15، commit `b7e087ff838b6272c53288d39130810549eb29d7`):** workflow `51572055982` (`publish=true`) سبز (شروع `2026-12-24T11:07:24Z`، پایان job در `11:25:56Z`)؛ Release «Openbot Mobile 0.2.3» در `2026-12-24T11:25:51Z` منتشر شد: tag `v0.2.3`، non-draft، non-prerelease، Latest، با ۸ asset. دانلود کامل هر ۸ فایل و `sha256sum -c SHA256SUMS.txt` سبز؛ `check-apk-compat.py --version 0.2.3 --version-code 15` روی هر پنج APK سبز (بسته/نسخه/SDK/manifest/هم‌راستایی ۱۶KB و ۴KB/گواهی V2 `86214ba8…bf73f`)؛ بررسی ABIها: هر APK معماری فقط ABI خودش و `universal` شامل هر چهار ABI:
- `openbot-mobile-0.2.3-vc15-arm64-v8a.apk` — 23,006,226 بایت — `d8fd3d4fa8d959230467d1456fdeec47f3c91f173d788f026b044fcedc2e8399`
- `openbot-mobile-0.2.3-vc15-armeabi-v7a.apk` — 21,854,962 بایت — `2467bc28e88d44a270dc0ed8dd55eb2437e0f1dcda545c0de9c8b93b7d0380d8`
- `openbot-mobile-0.2.3-vc15-x86.apk` — 23,843,094 بایت — `d47470f8239e0deb6de83feb64ab57f8cbb59a8995402ff71552cae56fd6b2e2`
- `openbot-mobile-0.2.3-vc15-x86_64.apk` — 23,640,486 بایت — `572db056f02f36970e7e990c82ec30e4087fac1c3b7a8fc04d66c7c029e90d6d`
- `openbot-mobile-0.2.3-vc15-universal.apk` — 50,363,922 بایت — `c36dbfd5499881679cbcc26673a2c283d85231522bcded34609b2c4b8c1dba94`
- `host.js` — 189,378 بایت — `d959d8c033d3bb8f637c8e716639548046ea6191cfa2ac81ba913de6f7b18f4a`
- `install-host.sh` — 8,412 بایت — `8fdf34bbdca6026cc064f68329b359592230ca7947b028c1e3f16d9adda808a5`

**APK منتشرشده روی دستگاه (2026-12-24، `M2102J20SG`/Android 12):** `arm64-v8a` منتشرشده با `adb install -r` روی v0.2.2 (vc14) نصب شد (`versionCode=15`، `versionName=0.2.3`، `firstInstallTime=2026-12-17 15:30:43` حفظ شد، `lastUpdateTime=2026-12-24 15:30:23`)؛ «درباره» نسخه `0.2.3` را نشان داد. باندل `host.js` همین Release با `install-host.sh --no-prereqs` و `OPENBOT_HOST_BUNDLE` نصب و هاست از `0.2.1` به `0.2.3` ارتقا یافت (داده و توکن حفظ شد؛ اسکیما v2). اپ متصل شد و چت عامل «دستیار تست» باز شد: هدر سه آیکون جست‌وجو/سنجاق/سه‌نقطه داشت؛ جست‌وجوی `vc13` چهار نتیجه با نویسنده و snippet برگرداند؛ نگه‌داشتن پیام شیت Copy text / Quote / Pin message را نشان داد و Quote متن `> vc13-smoke-test` را با خط خالی در Composer درج کرد؛ منوی سه‌نقطه ردیف‌های Files/Edit agent و شیت سنجاق‌ها حالت خالی («پیامی سنجاق نشده») را نشان داد. هیچ پیامی ارسال و هیچ سنجاقی ساخته نشد؛ در پایان اپ force-stop و هاست متوقف شد.

### ۴.۱۵ روشن کردن خودکار/دستی هاست از داخل اپ (0.2.4)

ویژگی جدید هاست/API/اسکیما ندارد؛ فقط سمت اپ (`hostControl.ts`، `runHostStart`، `startHost`، `useHostStart`، `HostStartPill` و کلید `autoStartHost`) است. تست‌های خودکار: `bun run host:test` (۶۷ pass / ۳ skip / ۰ fail، ۷۱۵ expect)، `bun run mobile:test` (۳۹ pass / ۰ fail، ۱۸۶ expect)، `bun run typecheck` و `cd apps/mobile && bun run export:android` سبز.

**Build آزمایشی و نصب (2026-12-25، `M2102J20SG`/Android 12):** workflow `51670257113` (`workflow_dispatch` روی `main` با `publish=false`، head `9477698`) سبز؛ artifact `openbot-mobile-0.2.3-vc15` (۱۲۸٬۴۹۸٬۶۶۳ بایت شامل پنج APK + `host.js` + `install-host.sh` + `SHA256SUMS.txt`) دانلود و `arm64-v8a` با `adb install -r` روی نسخهٔ منتشرشدهٔ `0.2.3` (vc15) نصب شد (`versionCode=15`، `versionName=0.2.3`، `lastUpdateTime=2026-12-25 01:35:21`؛ Release `v0.2.3` بدون تغییر و همان ۸ asset). اپ با اتصال ذخیره‌شدهٔ `http://127.0.0.1:4780`، مجوز `RUN_COMMAND` فعال، `allow-external-apps = true` در Termux، زبان فارسی و همان دو عامل/دادهٔ واقعی (اسکیما v2) باز شد. در طول تست‌ها UI Termux باز نشد و هاست فقط از طریق `RUN_COMMAND`/اپ روشن شد.

- [x] `isLocalHostUrl` فقط `127.0.0.1`/`localhost`/`::1` را محلی می‌داند و شبه‌دامنه‌ها/شبکه/userinfo را رد می‌کند (تست خالص).
- [x] اسکریپت شروع فقط باندل نصب‌شده را با `start --no-qr` و در صورت شکست `restart --no-qr` اجرا می‌کند؛ هیچ `curl`/دانلود/نصب/`pair` ندارد و URI/توکن را در stdout/stderr چاپ نمی‌کند (اجرای واقعی با باندل ساختگی در تست).
- [x] خطاهای `bun_missing`/`host_not_installed`/`start_failed` و نشانگر موفقیت درست پارس می‌شوند؛ نگاشت خطاها به پیام و اقدام (`install-termux`/`app-settings`/`open-termux`) و کلیدهای fa/en پوشش داده شده‌اند.
- [x] دکمهٔ فشردهٔ «روشن کردن هاست»/`Start host` در بنر آفلاین تب عامل‌ها و نوار آفلاین چت و همچنین ردیف «روشن کردن هاست» در تنظیمات (وقتی قطع است) برای اتصال محلی دیده شد. برای اتصال غیرمحلی با تست‌های `isLocalHostUrl` و شرط `localHost` پنهان می‌ماند (تست دستگاه با اتصال ریموت انجام نشد تا جفت‌سازی فعلی از دست نرود).
- [x] **تنظیمات (لمس دستی):** با توقف هاست (`openbot-host stop`) ردیف «روشن کردن هاست» با زیرعنوان «اجرای هاست نصب‌شده روی همین گوشی بدون باز کردن Termux» ظاهر شد؛ لمس آن هاست را روشن کرد (PID جدید)، Toast «هاست روشن شد و اتصال برقرار شد.» نمایش داده شد، وضعیت به «متصل» رفت و ردیف ناپدید شد. (اسکرین‌شات صفحهٔ تنظیمات طبق رفتار امنیتی موجود `FLAG_SECURE` صفر بایت است؛ درخت UI بررسی شد.)
- [x] **بنر عامل‌ها (لمس دستی):** با توقف هاست، بنر «اتصال به هاست قطع شد؛ در حال تلاش مجدد…» + «تلاش مجدد» + دکمهٔ «روشن کردن هاست» نمایش داده شد؛ لمس دکمه هاست را روشن کرد (PID جدید)، Toast موفقیت آمد و بنر/دکمه برداشته شد.
- [x] **نوار آفلاین چت (لمس دستی):** در چت عامل «عامل تست دو» با توقف هاست نوار آفلاین با دکمهٔ «روشن کردن هاست» نمایش داده شد؛ لمس آن هاست را روشن کرد (PID جدید)، Toast موفقیت آمد و هدر به «آماده»/متصل برگشت.
- [x] **Termux در پس‌زمینه/بدون UI:** در تمام تست‌ها Termux فقط در پس‌زمینه/Recents بود و UI آن باز نشد؛ روشن‌کردن دستی و خودکار بارها موفق بود. (کشیدن کارت Termux از Recents MIUI با swipe شبیه‌سازی‌شده با `adb` انجام نشد چون گرید Recents اسکرول شد؛ Force-stop کردن Termux طبق محدودیت مستند اندروید تست زنده نشد تا سشن Termux تست مختل نشود — رفتار مورد انتظار: نیاز به یک بار باز کردن Termux.)
- [x] **خودکار هنگام بازگشت به foreground:** با روشن بودن کلید، اپ به Home رفت، هاست متوقف شد و با برگرداندن اپ به foreground هاست بدون لمس دکمه روشن (PID جدید) و UI «متصل» شد.
- [x] **خودکار هنگام باز شدن کامل اپ:** با کلید روشن، `adb shell am force-stop app.openbotmobile.mobile` و توقف هاست، اجرای دوبارهٔ اپ هاست را خودکار روشن کرد (PID جدید) و اتصال برقرار شد (همچنین در اولین اجرای بعد از نصب APK جدید با کلید پیش‌فرض روشن، هاست متوقف بدون لمس دکمه روشن شد).
- [x] **خاموش‌کردن خودکار و پایداری:** کلید در تنظیمات به خاموش تغییر کرد (`checked=false`)؛ پس از بازگشت به foreground و همچنین پس از force-stop و اجرای مجدد اپ، هاست متوقف ماند و خودکار روشن نشد؛ دکمهٔ دستی همچنان کار کرد و مقدار خاموش بعد از ری‌استارت حفظ شد. در پایان تست کلید به روشن برگردانده شد (`checked=true`).
- [x] **خطای نبود باندل (مسیر امن):** باندل موقتاً به `host.js.bak` تغییر نام یافت؛ با لمس دکمهٔ بنر عامل‌ها Alert «روشن کردن هاست ناموفق بود» با متن «هاست هنوز کامل روی این گوشی نصب نشده است. از صفحهٔ «اتصال» دکمهٔ «راه‌اندازی و اتصال خودکار» را بزن.» و دکمهٔ «باشه» نمایش داده شد؛ هیچ توکن/URI در Alert نبود؛ پس از بازگردانی `host.js` لمس بعدی هاست را روشن کرد (PID جدید) و Toast موفقیت آمد.
- [x] **جریان مجوز:** با `pm revoke ... RUN_COMMAND` (اپ kill شد) و کلید خودکار خاموش، اپ اجرا شد و هاست متوقف ماند؛ با لمس دکمهٔ «روشن کردن هاست» ابتدا دیالوگ توضیح فارسی «اجازه اجرای فرمان در Termux» (انصراف/اجازه می‌دهم) و سپس دیالوگ سیستمی انگلیسی Android («Allow Openbot Mobile to execute arbitrary commands within Termux environment and access files?» با ALLOW/DON'T ALLOW) نمایش داده شد؛ پس از ALLOW مجوز `granted=true` شد و جریان شروع ادامه یافت: هاست روشن شد (PID جدید)، اتصال برقرار شد و Toast موفقیت آمد.
- [x] **ظاهر فارسی/RTL و انگلیسی:** بنرها/دکمه‌ها/نوار آفلاین در فارسی راست‌به‌چپ بدون بریدگی یا هم‌پوشانی بودند (اسکرین‌شات‌های تب عامل‌ها و چت)؛ پس از تغییر زبان به English، بنر «Connection lost; trying to reconnect…» + «Retry» + دکمهٔ «Start host» در چیدمان LTR سالم بود و لمس آن هاست را روشن کرد (PID جدید) با Toast «Host started and connected.»؛ سپس زبان به فارسی برگشت. Alert فارسی و دیالوگ مجوز نیز بدون بریدگی بودند.

**جمع‌بندی ۴.۱۵:** همهٔ سناریوهای اصلی روی دستگاه واقعی Android 12 (باز شدن سرد/بازگشت به foreground با کلید روشن، عدم اجرا با کلید خاموش، دکمه‌های دستی در سه نقطه، خطای باندل نبود، جریان مجوز، ظاهر fa/en) موفق بودند و در پایان اپ متصل روی تب عامل‌ها، کلید خودکار روشن، مجوز فعال و هاست در حال اجرا ماند. محدودیت‌های پلتفرم (Force-stop Termux و نبود کنترل از راه دور برای اتصال غیرمحلی) طبق مستندات باقی است.

### ۴.۱۶ پیش‌نویس Composer (0.2.4)

ویژگی جدید هاست/API/اسکیما ندارد؛ فقط سمت اپ (`src/lib/drafts.ts`، توابع پیش‌نویس در `db.ts`، `Composer` و نتیجهٔ `sendMessage`) است. تست‌های خودکار: `bun run host:test` (۶۷ pass / ۳ skip / ۰ fail، ۷۱۵ expect)، `bun run mobile:test` (در زمان این مرحله ۵۰ pass / ۰ fail، ۲۲۴ expect شامل ۱۱ تست `drafts.test.ts`؛ اکنون با تست‌های A5 در مجموع ۷۴ pass / ۳۱۶ expect)، `bun run typecheck` و `cd apps/mobile && bun run export:android` سبز.

**Build آزمایشی و تست دستگاه (2026-12-25، `M2102J20SG`/Android 12):** workflow `51773104167` (`workflow_dispatch` روی `main` با `publish=false`، head `8b14781`، شامل A4+A5) در `2026-12-25T11:08:23Z` سبز شد؛ artifact `openbot-mobile-0.2.3-vc15` (۱۲۸٬۵۴۹٬۸۵۴ بایت) دانلود و `arm64-v8a` آن (`sha256 946e9b35…08115f4c`) با `adb install -r` روی نسخهٔ منتشرشدهٔ `0.2.3` (vc15) نصب شد (`versionCode=15`، `versionName=0.2.3`، `lastUpdateTime=2026-12-25 14:49:01`؛ Release `v0.2.3` بدون تغییر و همان ۸ asset). اپ با اتصال ذخیره‌شدهٔ `http://127.0.0.1:4780`، زبان فارسی، همان دو عامل و دادهٔ واقعی باز شد؛ هاست `0.2.3` در ابتدا PID `26077` بود و در پایان تست آفلاین با دکمهٔ «Start host» داخل نوار آفلاین چت به PID `32532` ارتقا/راه‌اندازی شد. چند پیام کوتاه تستی برای A4/A5 به تاریخچهٔ همان دو عامل اضافه شد (همه در پایان خوانده‌شده و بدون بج نخوانده؛ پیش‌نویس‌ها پس از ارسال پاک شدند).

**نتیجهٔ تست دستگاه A4:** در چت «عامل تست دو» متن `draft-B-123` و در چت «دستیار تست» متن `draft-A-456` تایپ شد؛ پس از خروج و بازگشت، هر چت پیش‌نویس خودش را دقیقاً بازیابی کرد و با هم قاطی نشد. force-stop و اجرای مجدد اپ هر دو پیش‌نویس را پس از اتصال برگرداند. ارسال آنلاین `draft-B-123` باعث خالی‌شدن فوری Composer شد و پس از خروج/بازگشت دوباره پر نشد (پاسخ مدل هم رسید). برای ارسال آفلاین، هاست با CLI متوقف شد؛ در چت «دستیار تست» پیش‌نویس `draft-A-456` با لمس Send به پیام `Queued to send (offline)` تبدیل شد و Composer خالی ماند و پس از خروج/بازگشت هم خالی بود (پیش‌نویس حذف شده بود). لمس «Start host» در نوار آفلاین چت هاست را روشن کرد (PID جدید)، outbox یک‌بار flush شد و پیام `draft-A-456` همراه پاسخ «draft-A-456 دریافت شد.» نمایش داده شد. «پاک‌کردن کش» در تنظیمات، `draft-A-456` را در چت عامل A حفظ کرد. ظاهر پیش‌نویس متنی در فارسی/RTL و انگلیسی/LTR سالم بود. پیوست پیش‌نویس، خطای قطعی ارسال، پاک‌شدن با قطع اتصال/تغییر هاست و بازگشت نقل‌قول به پیش‌نویس ذخیره‌شده در این دور تست دستگاه نشدند.

- [x] کلید نسخه‌دار `composer.draft.v1:<agentId>` و کلید قدیمی `composer.draft:<agentId>` جدا و پایدارند؛ `encodeDraft` برای متن خالی/فاصله‌ای بدون پیوست `null` می‌دهد و متن/پیوست معتبر را با پاکت `{version:1,text,attachments,updatedAt}` سریال می‌کند (تست خالص).
- [x] `decodeDraft`/`readDraftStorage` پاکت نسخه‌دار و شکل قدیمی بدون نسخه را می‌خوانند، نسخهٔ ناشناخته/JSON خراب/نوع اشتباه/پیلود خالی را رد می‌کنند و پیوست‌های نامعتبر را sanitize می‌کنند؛ کلید نسخه‌دار بر قدیمی اولویت دارد (تست خالص).
- [x] `draftsEqual` ترتیب و متادیتای پیوست‌ها (از جمله نبود `size` در برابر `0`) را مقایسه می‌کند تا حذف پس از ارسال فقط snapshot دقیق را پاک کند (تست خالص).
- [x] تایپ متن در چت عامل A، خروج به لیست عامل‌ها و بازگشت به همان چت → متن دقیقاً بازیابی شود؛ چت عامل B پیش‌نویس خودش را جدا نگه دارد. (دستگاه: `draft-A-456` و `draft-B-123` در دو چت جداگانه بازیابی شدند.)
- [ ] افزودن پیوست آپلودشده به پیش‌نویس، خروج/بازگشت → پیوست بازیابی شود و حذف پیوست هم در `kv` پایدار بماند.
- [x] force-stop و اجرای مجدد اپ → پیش‌نویس هر دو عامل پس از اتصال بازیابی شود. (دستگاه: هر دو متن پس از force-stop/اجرای مجدد بازیابی شدند.)
- [x] ارسال موفق آنلاین → Composer خالی و پس از خروج/بازگشت یا ری‌استارت دوباره پر نشود. (دستگاه: `draft-B-123` ارسال شد؛ Composer بلافاصله و پس از خروج/بازگشت خالی ماند؛ تکرار ری‌استارت جداگانه انجام نشد.)
- [x] ارسال آفلاین (هاست خاموش) → پیام در outbox قرار گیرد و پیش‌نویس پاک شود؛ با روشن‌شدن هاست پیام یک‌بار ارسال شود. (دستگاه: «Queued to send (offline)»، پاک‌شدن پیش‌نویس، سپس flush یک‌بار با «Start host» و دریافت پاسخ.)
- [ ] خطای قطعی ارسال (غیرشبکه) با نبود ویرایش جدید → پیش‌نویس متن/پیوست برگردد؛ اگر کاربر حین ارسال متن جدیدی نوشته باشد، متن جدید حفظ شود. (در این دور روی دستگاه تست نشد تا اتصال/عامل موجود دست‌کاری نشود.)
- [x] «پاک‌کردن کش» در تنظیمات پیش‌نویس‌ها را نگه دارد. (دستگاه: `draft-A-456` پس از پاک‌کردن کش در چت «دستیار تست» باقی ماند.)
- [ ] قطع اتصال/تغییر هاست پیش‌نویس‌ها را پاک کند. (در این دور روی دستگاه تست نشد؛ حذف کلیدهای پیش‌نویس در `clearHostData` پیاده‌سازی شده است.)
- [x] ظاهر فارسی/RTL و انگلیسی/LTR پیش‌نویس متنی در Composer و پس از بازیابی سالم باشد. (دستگاه: هر دو زبان بدون بریدگی/هم‌پوشانی.)
- [ ] ظاهر پیش‌نویس ترکیبی/پیوست‌دار و بازگشت نقل‌قول به پیش‌نویس ذخیره‌شده روی دستگاه.

### ۴.۱۷ نخوانده/آخرین پیام (0.2.4)

ویژگی جدید هاست/API/اسکیما ندارد؛ فقط سمت اپ (`src/lib/unread.ts`، `chatStates` در `store/data.ts`، `db.ts` کلید `chat.state.v1`، کارت عامل و صفحهٔ چت) است. تست‌های خودکار: `bun run host:test` (۶۷ pass / ۳ skip / ۰ fail، ۷۱۵ expect)، `bun run mobile:test` (۷۴ pass / ۰ fail، ۳۱۶ expect شامل ۲۴ تست `unread.test.ts`)، `bun run typecheck` و `cd apps/mobile && bun run export:android` سبز.

**نتیجهٔ تست دستگاه A5 (همان build آزمایشی `8b14781`، 2026-12-25):** برای شبیه‌سازی پیام از سمت دیگر، پیام‌های کوتاه با REST و توکن هاست به «عامل تست دو» فرستاده شد و رویدادهای WS زنده روی اپ (تب عامل‌ها/چت) بررسی شدند. با بسته بودن چت، ابتدا پیش‌نمایش «شما: …» و وضعیت «در حال پاسخ…» دیده شد و پس از تکمیل پاسخ، بج «۱ پیام نخوانده» و پیش‌نمایش متن پاسخ روی کارت همان عامل ظاهر شد و کارت عامل دیگر تغییر نکرد. سه پاسخ پشت‌سرهم با چت بسته، شمارنده را ۱→۲→۳ کرد و پیش‌نمایش آخرین پاسخ (لیست رنگ‌ها، کوتاه‌شده با `…`) را نشان داد؛ با باز کردن چت، بج فوراً پاک شد و نمایش به اولین پیام نخوانده (پاسخ `OK`، سپس در تست انگلیسی پاسخ دریا) پرش کرد و پس از بازگشت به لیست بج برنگشت. در تست «شروع پاسخ در چت و خروج پیش از تکمیل»، پیام «Write 12 short sentences about the sea.» ارسال و بلافاصله با دکمهٔ back از چت خارج شد؛ روی تب عامل‌ها ابتدا «شما: …» و «در حال پاسخ…» بدون بج و پس از تکمیل، بج ۱ و پیش‌نمایش پاسخ ظاهر شد؛ با بازگشت به چت بج پاک شد و پاسخ دریا بالای پاسخ بعدی دیده شد. force-stop و اجرای مجدد اپ، بج/پیش‌نمایش/خوانده‌شدن را از `kv` بازیابی کرد (بج ۱ حفظ شد؛ پس از خواندن، بج پاک ماند و پیش‌نمایش‌ها ماندند). در پس‌زمینه روی تب عامل‌ها (Home و ارسال پاسخ `AG-OK`)، اعلان محلی با عنوان «عامل تست دو» و متن `AG-OK` ثبت شد و با بازگشت به اپ بج ۱ روی کارت ماند؛ در پس‌زمینه روی چت همان عامل (Home و پاسخ `BG-OK`)، اعلان محلی ثبت شد و با بازگشت به اپ و سپس خروج از چت، بج پاک بود. «پاک‌کردن کش» در تنظیمات بج ۱ و پیش‌نمایش‌ها را حفظ کرد و پس از باز کردن چت بج پاک شد. ظاهر فارسی (بج «۱ پیام نخوانده»، «شما: …») و انگلیسی (`1 unread`/`2 unread`، `You: …`، `Responding…`) و کوتاه‌شدن متن بلند بدون بریدگی/هم‌پوشانی روی اسکرین‌شات‌های کارت و چت بررسی شد. در پایان همهٔ نخوانده‌ها خوانده شدند، پیش‌نویس‌ها پاک بودند و اپ متصل روی تب عامل‌ها (فارسی) ماند.

- [x] `recordChatMessage` با چت بسته فقط `message.completed` دستیار نهایی با زمان تکمیل جدیدتر از `lastReadAt` را نخوانده می‌کند؛ `created/streaming`، پیام کاربر و تکمیل‌های قدیمی/تکراری نخوانده نمی‌سازند؛ چند ارجاع به ترتیب قدیمی‌ترین مرتب و یکتا می‌شوند (تست خالص).
- [x] پاسخ دستیاری که پیش از خروج شروع شده و بعداً کامل شده با `completedAt` نخوانده می‌شود و تکرار همان `completed` پس از خوانده‌شدن دوباره نخوانده نمی‌شود؛ با چت باز، `lastReadAt` جلو می‌رود و همهٔ ارجاع‌های نخوانده پاک می‌شوند (تست خالص).
- [x] `messageReadStamp`/`latestMessageTimestamp` زمان تکمیل را فقط برای پاسخ‌های نهایی دستیار به‌کار می‌برند؛ `applySeenMessages` پیش‌نمایش را تازه می‌کند، خوانده‌شدن را جلو می‌برد، `lastReadAt` را هرگز عقب نمی‌برد و کش کهنه پیش‌نمایش زندهٔ جدیدتر را بازنویسی نمی‌کند (تست خالص).
- [x] `firstUnreadMessage`/`firstUnreadTargetId` قدیمی‌ترین ارجاع ذخیره‌شده را ترجیح می‌دهند و در نبود آن اولین پیام دستیار جدیدتر از `lastReadAt` را پیدا می‌کنند؛ موارد خالی/null/نامعتبر پوشش داده شده‌اند (تست خالص).
- [x] `decodeChatStateMap`/`sanitizeChatStateMap` JSON خراب، نوع اشتباه، ورودی‌های ناقص را رد و ارجاع‌های تکراری را حذف/مرتب می‌کنند؛ کلید `chat.state.v1` پایدار است (تست خالص).
- [x] با بسته بودن چت عامل A، پاسخ کامل‌شدهٔ جدید برسد → روی کارت A بج شمارندهٔ نخوانده و پیش‌نمایش متن پاسخ ظاهر شود؛ کارت عامل B تغییر نکند. با پیام کاربر (echo) پیش‌نمایش با «شما:» نمایش داده شود. (دستگاه: پاسخ‌های `OK`، `SECOND-UNREAD` و لیست رنگ‌ها؛ پیش‌نمایش «شما: …» هنگام پاسخ و سپس متن پاسخ.)
- [x] چند پاسخ پشت‌سرهم با چت بسته → شمارنده افزایش یابد و ارجاع تکراری ساخته نشود؛ با باز کردن چت، بج فوراً پاک شود و نمایش به اولین (قدیمی‌ترین) پیام نخوانده پرش کند. (دستگاه: شمارنده ۱→۲→۳؛ پرش به پاسخ `OK` و در تست انگلیسی به پاسخ دریا، بدون بج پس از بازگشت.)
- [x] شروع پاسخ در چت A و خروج پیش از کامل‌شدن → با کامل‌شدن پاسخ در حالی که چت بسته است، بج نخوانده ظاهر شود؛ با بازگشت به چت، بج پاک شود و پرش به همان پاسخ انجام شود. (دستگاه: پاسخ ۱۲ جمله‌ای دربارهٔ دریا؛ هنگام streaming بجی ساخته نشد و پس از تکمیل بج ۱ ظاهر شد.)
- [x] بستن/force-stop و اجرای مجدد اپ → بج/پیش‌نمایش/خوانده‌شدن از `kv` بازیابی شود؛ باز کردن چت بدون پرش دوباره به پیام‌های قبلی، بج را برای همیشه پاک نگه دارد. (دستگاه: بج ۱ پس از force-stop حفظ شد؛ پس از خواندن هم بج پاک ماند و پیش‌نمایش‌ها ماندند.)
- [x] اپ در پس‌زمینه روی تب عامل‌ها → با کامل‌شدن پاسخ، بج روی کارت ظاهر شود؛ اپ در پس‌زمینه روی چت همان عامل → اعلان محلی نمایش داده شود و با بازگشت به اپ، بج پاک باشد. (دستگاه: `AG-OK` و `BG-OK` با اعلان محلی؛ بج در تب عامل‌ها ماند و در چت باز با بازگشت پاک شد.)
- [x] «پاک‌کردن کش» در تنظیمات بج/پیش‌نمایش/خوانده‌شدن را نگه دارد. (دستگاه: بج ۱ و پیش‌نمایش‌ها پس از پاک‌کردن کش ماندند.)
- [ ] قطع اتصال یا تغییر هاست بج/پیش‌نمایش/خوانده‌شدن را پاک کند. (در این دور روی دستگاه تست نشد؛ حذف `chat.state.v1` در `clearHostData` پیاده‌سازی شده است.)
- [x] ظاهر فارسی/RTL و انگلیسی بج، پیش‌نمایش «شما:»/«You:» و کوتاه‌شدن متن بلند روی کارت عامل بدون بریدگی/هم‌پوشانی. (دستگاه: بج ۱/۲/۳ فارسی و `1 unread`/`2 unread` انگلیسی، متن بلند با `…`.)
- [ ] پیش‌نمایش پیوست (`📎 نام فایل‌ها`) روی کارت عامل در دستگاه. (منطق `messagePreview` در تست خالص پوشش داده شده است.)

**انتشار نهایی `v0.2.4` (vc16، commit `22dee94ebe6c20dddb2ffd4b6789b9c964103c82`):** workflow `51779792622` (`publish=true`، تریگر push تگ `v0.2.4`) سبز شد (شروع job در `2026-12-25T11:44:22Z`، پایان در `12:06:25Z`). Release «Openbot Mobile 0.2.4» در `2026-12-25T12:06:22Z` منتشر شد: tag `v0.2.4`، non-draft، non-prerelease، **Latest**، با ۸ asset. یادداشت انتشار سه قابلیت H1/A4/A5 را «فقط سمت اپ» معرفی می‌کند: `apiVersion` ۱ و اسکیمای v2 مثل `0.2.3` بدون تغییر؛ `host.js` نسخه‌دار `0.2.4` است ولی ارتقای هاست اختیاری است. همهٔ ۸ asset دانلود و `sha256sum -c SHA256SUMS.txt` سبز؛ `python3 scripts/check-apk-compat.py --version 0.2.4 --version-code 16` روی هر پنج APK سبز (بسته `app.openbotmobile.mobile`، vc16/`0.2.4`، `minSdk 24`، `targetSdk 36`، `compileSdk 37`، manifest سخت‌شده، هم‌راستایی ۱۶KB/۴KB و امضای V2)؛ بررسی ABIها: هر APK معماری فقط ABI خودش و `universal` شامل هر چهار ABI؛ `host.js` شامل `HOST_VERSION = "0.2.4"` است:
- `openbot-mobile-0.2.4-vc16-arm64-v8a.apk` — 23,043,346 بایت — `878c589c9f10f13d1fc3e203cedceb28b7e03b6d9a23e80f4fb22b34e3ddc275`
- `openbot-mobile-0.2.4-vc16-armeabi-v7a.apk` — 21,892,082 بایت — `cfc17d2a5c02dbc90b04bb96a3b32fc1c8e1c1e2c19d9eb508ee0161f9e6a8d2`
- `openbot-mobile-0.2.4-vc16-x86.apk` — 23,880,214 بایت — `a39855606d24514ffeda82174bb85c751de13fd087b11a4bdde9bff5d1526c14`
- `openbot-mobile-0.2.4-vc16-x86_64.apk` — 23,677,606 بایت — `b0e66932eb7bf76bd6dbb750b9be0ab1e519c811b7706e329d26bcb5b8fc1606`
- `openbot-mobile-0.2.4-vc16-universal.apk` — 50,401,042 بایت — `bc14f159cb6b3dc3ddd7af2e4693b3f12c77729df1b9627e46c5b3e11262f005`
- `host.js` — 189,378 بایت — `eabb3a1a72cb37f175e326b3f8e8ab604d7e45e415e691c25c4ac0d9788dcd36`
- `install-host.sh` — 8,412 بایت — `8fdf34bbdca6026cc064f68329b359592230ca7947b028c1e3f16d9adda808a5`
- `SHA256SUMS.txt` — 679 بایت — `6f49986b86ec815a8a71ac5021303fd2cb1f2e3855f4ae52d0267b7665d03622`

**APK منتشرشدهٔ `0.2.4` روی دستگاه (2026-12-25، `M2102J20SG`/Android 12):** `arm64-v8a` منتشرشده با `adb install -r` روی build آزمایشی vc15 (همان `8b14781` دارای A4/A5/H1) نصب شد (`versionCode=16`، `versionName=0.2.4`، `firstInstallTime=2026-12-17 15:30:43` حفظ شد، `lastUpdateTime=2026-12-25 16:06:35` به وقت دستگاه)؛ SHA-256 `base.apk` نصب‌شده روی دستگاه دقیقاً با asset منتشرشده (`878c589c…e3ddc275`) یکی بود. اپ با اتصال ذخیره‌شده به هاست `0.2.3` موجود (PID `32532`) خودکار وصل شد؛ هر دو عامل، پیش‌نمایش‌ها، تنظیمات و زبان فارسی حفظ شدند. **ارتقای داده و A4/A5:** پیش‌نویس `pre-upgrade-draft-024` در عامل A و بج نخواندهٔ `1` با پیش‌نمایش `UNREAD-UPGRADE-024` (ساخته‌شده با REST پیش از ارتقا) هر دو پس از نصب حفظ شدند؛ باز کردن چت عامل A بج را فوراً پاک کرد، به پیام `UNREAD-UPGRADE-024` پرش کرد و پیش‌نویس `pre-upgrade-draft-024` را در Composer بازیابی کرد؛ لمس «ارسال» پیش‌نویس را فرستاد، Composer خالی شد، پاسخ دستیار آمد و پیش‌نمایش کارت به `pre-upgrade-draft-024` به‌روز شد و بجی برنگشت. **H1 روی APK منتشرشده:** با `openbot-host stop` هاست متوقف شد و نوار آفلاین چت («اتصال به هاست قطع شد؛ در حال تلاش مجدد…» + «روشن کردن هاست») نمایش داده شد؛ لمس «روشن کردن هاست» هاست را روشن کرد (PID `26160`)، Toast «هاست روشن شد و اتصال برقرار شد.» آمد و هدر «آماده» شد. سپس با توقف هاست و `am force-stop app.openbotmobile.mobile` و اجرای دوبارهٔ اپ، کلید «روشن کردن خودکار هاست» (که از vc15 روشن بود) هاست را خودکار روشن کرد (PID `26489`) و اپ بدون لمس دکمه «متصل»/«آماده» شد. صفحهٔ تنظیمات (با `ui-dump` چون `FLAG_SECURE` دارد) ردیف‌های اتصال/کلید خودکار/امنیت و بخش «درباره» را نشان داد: «نسخه ⁨0.2.4⁩ — نرم‌افزار آزاد با مجوز ⁦MIT⁩…». **سازگاری هاست:** باندل هاست روی دستگاه در `0.2.3` ماند و اپ `0.2.4` در همهٔ این سناریوها بدون مشکل کار کرد (ارتقای هاست اختیاری است؛ `host.js` منتشرشدهٔ `0.2.4` هم فقط نسخه‌دار شده است). در پایان هاست با PID جدید در حال اجرا و اپ متصل روی چت عامل A بود. موارد باز A4/A5 در بخش‌های ۴.۱۶/۴.۱۷ همچنان باز هستند و در این انتشار هم تست نشدند.

## ۵. تست‌های عملکردی (اهداف PRD)

| معیار | هدف | روش اندازه‌گیری |
|---|---|---|
| شروع سرد اپ | < ۲ ثانیه | زمان تا نمایش اسپلش‌برد/لیست |
| باز شدن چت از کش | < ۳۰۰ms | نمایش پیام‌های کش‌شده پیش از پاسخ شبکه |
| تأخیر استریم محلی | < ۱۵۰ms | اختلاف زمان رویداد هاست/نمایش |
| توقف turn | < ۲ ثانیه | زمان تا رویداد `agent.status=idle` |
| اتصال مجدد | > ۹۵٪ موفق | ۲۰ بار قطع/وصل متوالی هاست |
| ارسال آفلاین | دقیقاً یک‌بار | ارسال ۵ پیام آفلاین، بررسی عدم تکرار پس از اتصال |

## ۶. معیار خروج از MVP

- همه تست‌های خودکار هاست سبز؛ typecheck هاست و اپ بدون خطا؛ export اندروید موفق.
- تست واقعی OpenCode سبز.
- چک‌لیست‌های بخش ۴ روی حداقل یک دستگاه Android 12+ (ترجیحاً ۲ دستگاه، یکی Android 14+) بدون نقص بحرانی تأیید شوند.
- هیچ ابزار خطرناکی در حالت پیش‌فرض بدون تصمیم کاربر اجرا نشود.
- نصب هاست و اتصال در < ۵ دقیقه برای کاربر جدید (0.2: راه‌اندازی خودکار یک‌ضربه‌ای در ~۳۰ ثانیه).
- APK انتشار بدون بخش‌های دیباگ، با حداقل مجوزها، امضاشده با کلید vc9 و قابل ارتقا از نسخه قبلی؛ Release با هشت asset (پنج APK: `arm64-v8a`، `armeabi-v7a`، `x86`، `x86_64`، `universal` + `host.js` + `install-host.sh` + `SHA256SUMS.txt`) و checksumهای معتبر؛ ABIهای هر APK مطابق نام variant.
- مستندات `README`/`PRD`/`ARCHITECTURE`/`PROTOCOL`/`DATA-MODEL`/`SECURITY`/`DESIGN`/`RELEASE`/`LICENSE-NOTES` همگام با پیاده‌سازی.
