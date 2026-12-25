# امنیت و حریم خصوصی — Openbot Mobile

> این سند بر پایه OWASP MASVS (دسته‌های STORAGE، CRYPTO، AUTH، NETWORK، PLATFORM، CODE، RESILIENCE و PRIVACY) و مدل تهدید اپ محلی اندروید نوشته شده است. نگاشت MASVS در بخش ۱۰ آمده است.

## ۱. اصول

- **حریم خصوصی به‌صورت پیش‌فرض:** داده‌ها (عامل‌ها، پیام‌ها، فایل‌ها، تنظیمات) روی همان گوشی می‌مانند. هیچ آنالیتیکس، تبلیغات، تلمتری یا سرور واسطی وجود ندارد. تنها ارتباط خارجی، درخواست‌های مدل از سمت OpenCode به ارائه‌دهنده انتخابی کاربر است.
- **سطح حمله کم:** هاست فقط روی `127.0.0.1` گوش می‌دهد (`host` در `host.json` همیشه `127.0.0.1` نرمال می‌شود و با گزینه‌های `createHost` تغییرناپذیر است). هیچ پورتی به Wi-Fi/داده باز نمی‌شود.
- **کنترل کاربر روی ابزارها:** سیاست پیش‌فرض `ask` است؛ هیچ ابزار حساسی بدون تأیید کاربر اجرا نمی‌شود.
- **حداقل دسترسی:** اپ فقط مجوزهای لازم را می‌خواهد (اعلان، اینترنت، اجرای فرمان Termux)؛ دوربین، میکروفون، مخاطبین، موقعیت، پیامک، تماس، حافظه خارجی و سایر مجوزهای حساس در manifest با `blockedPermissions` حذف شده‌اند.
- **نسخه انتشار بدون بخش‌های دیباگ:** صفحه عیب‌یابی/لاگ‌ها فقط در buildهای داخلی (`dev`) وجود دارد؛ در buildهای `preview`/`release` بخش «عیب‌یابی» در تنظیمات پنهان است، مسیر `/logs` به تنظیمات هدایت می‌شود و `console.*`/`debugger` در زمان باندل از کد اپ حذف می‌شوند.
- **شفافیت:** در buildهای داخلی، لاگ‌ها و گزارش تشخیصی قابل مشاهده و کپی هستند و توکن/رازها در آن‌ها redact می‌شوند.

## ۲. مدل تهدید

| تهدید | سطح | کاهش |
|---|---|---|
| اپ مخرب دیگر روی همان گوشی که به loopback وصل شود | متوسط | توکن ۲۵۶ بیتی Bearer (base64url از `crypto.randomBytes(32)`)، مقایسه constant-time، throttle در برابر brute-force، ذخیره توکن در SecureStore، امکان چرخش توکن |
| خواندن فایل‌های حساس توسط اپ دیگر (داده هاست) | متوسط | داده در خانه Termux (خصوصی اپ Termux)؛ `host.json` با `0600`، پوشه داده با `0700`، لاگ‌ها با `0600` |
| Path traversal / خواندن فایل خارج از workspace از طریق API | بالا اگر آسیب‌پذیر باشد | `files.ts` همه مسیرها را resolve و بررسی می‌کند: رد مسیر مطلق، `..`، NUL و هر symlink زیر ریشه workspace؛ محدودیت اندازه (خواندن ۲۵MB، نوشتن متن ۵MB، آپلود ۱۰MB) |
| تزریق فرمان از طریق محتوای فایل/پیام به agent | متوسط | مسئولیت OpenCode/مدل + سیاست permission؛ حالت `ask` پیش‌فرض؛ `opencode.json` مدیریت‌شده توسط هاست |
| نشت توکن در لاگ‌ها/URLها/پیام‌های خطا | متوسط | `logger.ts` الگوهای `token/password/secret/key` را redact می‌کند و مقادیر secret ثبت‌شده (`addSecret`) را با `***` جایگزین می‌کند؛ `token` هرگز در پاسخ‌های `/v1/info` یا رویدادها نیست؛ در اپ توکن ذخیره‌شده فقط به‌صورت ماسک‌شده نمایش داده می‌شود؛ خروجی خطای راه‌اندازی خودکار (`redactSetupOutput`/`tailLines`) توکن‌ها و URIهای `openbotmobile://pair?...` را redact می‌کند |
| دسترسی فیزیکی به گوشی قفل‌شده | متوسط | توکن در SecureStore (Keystore)؛ داده هاست در حافظه خصوصی Termux؛ کاربر می‌تواند توکن را rotate کند (`openbot-host token rotate` بعد از `stop`)؛ بکاپ/انتقال داده اندروید غیرفعال است (`allowBackup=false`، `dataExtractionRules`/`fullBackupContent` همه دامنه‌ها را exclude می‌کنند) |
| نشت محتوای صفحه در پیش‌نمایش اپ‌سوئیچر/اسکرین‌شات | متوسط | `FLAG_SECURE` از طریق `Screen secure` روی صفحات اتصال، تنظیمات و لاگ‌ها فعال می‌شود (`TermuxRunner.setSecureFlag`) |
| شنود/دستکاری ترافیک loopback توسط اپ عادی دیگر | کم | ترافیک از حافظه گوشی خارج نمی‌شود؛ فقط اپ‌های root/privileged به سوکت‌های دیگر اپ‌ها دسترسی دارند (ریسک باقی‌مانده) |
| ترافیک cleartext به مقصد غیرمحلی | متوسط | `network_security_config.xml`: `cleartextTrafficPermitted="false"` به‌صورت پیش‌فرض و فقط `localhost` و `127.0.0.1` مجاز به HTTP هستند؛ `android:usesCleartextTraffic="false"` نیز در manifest ست شده است |
| پروکسی HTTP شبکه VPN روی ترافیک loopback | متوسط (اختلال/نشت به پروکسی محلی VPN) | پلاگین `with-local-proxy-bypass.js` در `MainApplication.onCreate()` یک `ProxySelector` سراسری نصب می‌کند که `localhost`، `127.0.0.0/8`، `::1`، `0.0.0.0`، RFC1918 و `*.local` را مستقیم (`Proxy.NO_PROXY`) و بقیه را با selector پیش‌فرض سیستم می‌فرستد؛ در نتیجه ترافیک هاست محلی از پروکسی VPN (مثل `127.0.0.1:10808`) عبور نمی‌کند |
| Deep link مخرب `openbotmobile://pair?...` از اپ دیگر | کم | لینک فقط فرم اتصال را از پیش پر می‌کند (`/connect` با `payload`) و اتصال فقط با لمس دکمه «اتصال و بررسی هاست» انجام می‌شود؛ `connect()` قبل از ذخیره، `/v1/info` را با توکن بررسی می‌کند؛ توکن/آدرس در لاگ‌ها redact می‌شوند |
| اپ مخرب که سرویس/Activity صادرشده اپ را صدا بزند | کم | تنها `MainActivity` صادرشده است (لانچر + scheme `openbotmobile`)؛ `TermuxResultService` با `android:exported="false"` فقط از `PendingIntent` خود اپ (mutable، یک‌بارمصرف) نتیجه می‌گیرد؛ ماژول بومی هیچ Intent صادرشده اضافه‌ای ندارد |
| دستکاری بسته هاست هنگام راه‌اندازی خودکار | متوسط | راه‌اندازی خودکار فقط از HTTPS مخزن رسمی GitHub دانلود می‌کند؛ `SHA256SUMS.txt` و `install-host.sh` دانلود و SHA-256 نصب‌کننده پیش از اجرا با `bun` بررسی می‌شود؛ نصب‌کننده هم `host.js` را با SHA-256 بررسی می‌کند. ریسک باقی‌مانده: اعتماد به HTTPS و حساب GitHub (امضای دیجیتال بسته/انتشار در آینده) |
| تزریق فرمان در اسکریپت راه‌اندازی خودکار | کم | اسکریپت یک قالب ثابت است؛ تنها ورودی، `EXPO_PUBLIC_HOST_RELEASE_BASE` زمان build است که با نقل‌قول تک‌رشته‌ای امن (escape شده) در اسکریپت قرار می‌گیرد؛ خروجی خطا فقط ۸ خط آخر و redactشده نمایش داده می‌شود |
| جعل/باینری هم‌نام OpenCode یا آلودگی `PATH` | متوسط | اسکریپت‌های ثابت بررسی/نصب و `OpencodeProvider`/`doctor`/نصب‌کننده‌ها فقط باینری‌ای را می‌پذیرند که `--version` (نشانه OpenCode + semver) و `--help` (عنوان CLI + نشانه ACP) را با exit 0 برگرداند؛ موارد ردشده گزارش می‌شوند؛ `$PREFIX/bin` جلوتر از `~/.opencode/bin`؛ روی Termux نصب فقط از بسته رسمی مخزن Termux با `pkg` (بدون `curl \| bash`/npm/bun) |
| DoS با فایل/پیام بزرگ | کم | سقف آپلود ۱۰MB (بررسی `content-length` و اندازه واقعی)، سقف متن ۵MB، سقف طول دستورالعمل ۲۰k، طول نام/توضیح، سقف هم‌زمانی turn (۲) و صف |
| پروسه ACP مخرب/خرابکار | کم | پروسه فرزند در workspace عامل با محیط پاک‌سازی‌شده از متغیرهای `OPENBOT_*`؛ timeout برای initialize/مدل/prompt؛ kill در cancel/stop/shutdown |
| MITM روی loopback | کم | ترافیک از حافظه گوشی خارج نمی‌شود؛ cleartext فقط برای `localhost`/`127.0.0.1` مجاز است |

## ۳. احراز هویت و توکن

- **تولید:** `randomBytes(32).toString('base64url')` (۲۵۶ بیت آنتروپی، ۴۳ کاراکتر). در `host.json` با مجوز `0600` و نوشتن اتمیک (فایل موقت + rename) ذخیره می‌شود.
- **انتقال:** هدر `Authorization: Bearer <token>` در REST. برای `GET /v1/ws` و `GET .../files/content` (تصاویر با `expo-image` و دانلود) پارامتر `?token=` هم پذیرفته می‌شود چون هدرهای WebSocket در RN قابل اتکا نیستند؛ این URLها در اپ ساخته می‌شوند و در لاگ هاست (redact) ثبت نمی‌شوند.
- **مقایسه:** `safeEqual` در `auth.ts` با `timingSafeEqual` (بدون short-circuit روی طول).
- **Throttle:** `AuthThrottle` — ۳۰ خطای احراز هویت در ۶۰ ثانیه از یک IP → بلاک ۳۰ ثانیه با پاسخ `429` و `retry-after`.
- **چرخش:** `openbot-host stop && openbot-host token rotate` → توکن قبلی باطل و همه دستگاه‌ها باید دوباره pair شوند.
- **سمت اپ:** توکن + آدرس در `expo-secure-store` (Android Keystore)؛ هرگز در AsyncStorage/SQLite/لاگ اپ نوشته نمی‌شود. در `settings.tsx` فقط `maskToken` نمایش داده می‌شود. `disconnect` اتصال را از SecureStore پاک می‌کند.
- **Endpoint سلامت:** `/v1/health` عمومی است اما فقط `ok`, نام هاست، نسخه و زمان را برمی‌گرداند (برای تشخیص در دسترس بودن و poll در CLI).
- **CORS:** `*` برای سازگاری ابزارها؛ چون احراز هویت با توکن است، دامنه‌های وب بدون توکن دسترسی ندارند. در نسخه‌های بعدی در صورت افزودن حالت ریموت باید محدود شود.

## ۴. دسترسی فایل‌ها (workspace sandbox)

پیاده‌سازی در `apps/host/src/files.ts`:

- ورودی‌های نسبی با `/` یا `\` نرمال می‌شوند؛ هر بخش `..` یا خالی/`.` نامعتبر رد می‌شود؛ مسیر مطلق و کاراکتر NUL رد می‌شوند.
- مسیر نهایی با `path.resolve(workspace, rel)` محاسبه و بررسی می‌شود زیر `workspace + sep` باشد.
- هر symlink در مسیر (حتی اگر به داخل ریشه اشاره کند) با `lstat`/`realpath` رد می‌شود؛ مسیرهای مطلق، `..`، NUL و نام‌های نامعتبر خطای `invalid_path` می‌گیرند.
- نام فایل‌های آپلودی sanitize می‌شود (حذف جداکننده مسیر و کاراکترهای کنترلی، محدودیت طول).
- خطاها با کدهای `path_forbidden` / `path_invalid` / `not_found` / `too_large` برگردانده می‌شوند.
- پاسخ دانلود فایل با `cache-control: no-store` و `x-content-type-options: nosniff` ارسال می‌شود؛ نوع محتوا از پسوند حدس زده می‌شود.
- `DELETE /v1/agents/:id` به‌صورت پیش‌فرض فایل‌ها را نگه می‌دارد؛ حذف فایل‌ها فقط با `deleteFiles=1` صریح انجام می‌شود.

## ۵. تأییدیه ابزار و سیاست OpenCode

- پیش‌فرض عامل‌ها `approvalMode: 'ask'` است.
- هاست در هر workspace فایل `opencode.json` مدیریت‌شده می‌نویسد (`OpencodeProvider.prepareWorkspace`): در حالت `ask` قوانین permission را طوری تنظیم می‌کند که درخواست‌های مجوز از agent به هاست برسند و به کارت تأیید اپ تبدیل شوند؛ در حالت `auto` سیاست خودکار اعمال می‌شود.
- وقتی agent درخواست `session/request_permission` می‌فرستد، هاست آن را به ردیف `approvals` و رویداد `approval.requested` تبدیل می‌کند و منتظر تصمیم کاربر می‌ماند. تصمیم‌ها: `allow_once` (فقط این بار)، `allow_always` (به‌روزرسانی سیاست workspace برای آن ابزار/الگو)، `deny`.
- در حالت `auto` نیز تأییدیه‌های pending با تغییر حالت به `auto` به‌صورت `allow_once` آزاد می‌شوند.
- توقف/لغو turn یا crash هاست، همه تأییدیه‌های pending را `cancelled` می‌کند تا هیچ مجوزی معلق نماند.
- API اجازه تصمیم‌گیری فقط برای تأییدیه‌های `pending` می‌دهد.

## ۶. محیط پروسه ACP

- پروسه با `Bun.spawn(['opencode','acp'])` در پوشه کاری عامل اجرا می‌شود.
- متغیرهای محیطی `OPENBOT_*` پیش از ارسال به فرزند حذف می‌شوند تا توکن/تنظیمات هاست به پروسه agent نشت نکند؛ سایر متغیرها (از جمله کلیدهای API ارائه‌دهنده که کاربر در محیط Termux تنظیم کرده) حفظ می‌شوند.
- ورودی/خروجی JSON-RPC با محدودیت بافر خط و timeout برای درخواست‌ها؛ خروج غیرمنتظره پروسه باعث fail شدن پیام‌های در حال اجرا با خطای واضح و انتشار رویداد می‌شود.
- `session/cancel` هنگام stop؛ در صورت عدم پاسخ در مهلت، پروسه kill می‌شود. هنگام خاموشی هاست همه پروسه‌های ACP بسته می‌شوند.

## ۷. لاگ‌ها، گزارش تشخیصی و کانال‌های build

- `logger.ts` خطوط ساخت‌یافته با سطح (`debug/info/warn/error`) در `host.log` (چرخش در ۲MB، مجوز `0600`) می‌نویسد.
- `redactSecrets` الگوهای `token=…`, `password=…`, `secret=…`, `key=…`, `"authorization"` و مقادیر secret ثبت‌شده با `addSecret` (توکن هاست) را با `***` جایگزین می‌کند.
- لاگ debug فقط با `OPENBOT_LOG_LEVEL=debug` فعال می‌شود و مسیرها/روش‌ها را بدون بدنه پیام‌ها ثبت می‌کند.
- **کانال build (`apps/mobile/src/lib/build.ts`):** `EXPO_PUBLIC_BUILD_CHANNEL` یکی از `dev`/`preview`/`release` است؛ در نبود آن، `__DEV__ ? 'dev' : 'release'`. `DIAGNOSTICS_ENABLED = IS_DEV_BUILD` است.
  - **build داخلی (`dev` / Expo Go / dev client):** صفحه `/logs` و بخش «عیب‌یابی» در تنظیمات فعال است؛ گزارش تشخیصی شامل وضعیت اتصال، اطلاعات هاست (بدون توکن)، آمار کش/outbox و ۲۵ رویداد آخر است؛ توکن در آن درج نمی‌شود (فقط `url` و `name`).
  - **build تست/انتشار (`preview`/`release`):** بخش «عیب‌یابی» در تنظیمات نمایش داده نمی‌شود و مسیر `/logs` با `<Redirect>` به تنظیمات برمی‌گردد؛ «چرخش توکن» و «پاک‌کردن کش» در بخش همیشه‌نمایان «امنیت و داده‌ها» قرار دارند.
  - **حذف لاگ‌های دیباگ:** پلاگین Babel داخلی در `apps/mobile/babel.config.js` در باندل‌های غیرتوسعه (`caller.isDev !== true` و `NODE_ENV`/`BABEL_ENV` غیر development) تمام فراخوانی‌های `console.*` (به‌صورت statement حذف یا با `void 0` جایگزین) و `debugger` را از سورس اپ strip می‌کند؛ فایل‌های `node_modules` دست‌نخورده می‌مانند.

## ۸. اپ موبایل و سخت‌سازی اندروید

- **مجوزهای اعلام‌شده:** `INTERNET`، `POST_NOTIFICATIONS` (اندروید ۱۳+)، `VIBRATE` (از expo-notifications) و `com.termux.permission.RUN_COMMAND` (برای راه‌اندازی خودکار هاست در Termux؛ در زمان اجرا با `PermissionsAndroid.request` درخواست می‌شود). `CAMERA` دیگر اعلام نمی‌شود چون اسکن QR و عکس‌برداری دوربین در ۰.۲ حذف شدند.
- **مجوزهای بلاک‌شده (`blockedPermissions` در `app.json`):** `CAMERA`، `RECORD_AUDIO`، `READ_MEDIA_IMAGES/VIDEO/AUDIO/VISUAL_USER_SELECTED`، `READ/WRITE_EXTERNAL_STORAGE`، `READ/WRITE_CONTACTS`، `ACCESS_FINE/COARSE/BACKGROUND_LOCATION`، `READ/WRITE_CALENDAR`، `READ/SEND/RECEIVE_SMS`، `CALL_PHONE`، `READ_PHONE_STATE`، `READ/WRITE_CALL_LOG`، `SYSTEM_ALERT_WINDOW`، `REQUEST_INSTALL_PACKAGES`، `BODY_SENSORS`، `ACTIVITY_RECOGNITION`.
- **انتخاب فایل/عکس:** فقط با انتخاب‌گر سیستمی (Photo Picker / Document Picker) و بدون مجوز گسترده ذخیره‌سازی؛ `expo-image-picker` با `cameraPermission: false` و `microphonePermission: false`.
- **ذخیره‌سازی:** تنظیمات، کش، پیش‌نویس‌های Composer و وضعیت نخوانده/آخرین پیام در SQLite خصوصی اپ؛ اتصال در SecureStore. بکاپ ابری/انتقال دستگاه غیرفعال است (`android:allowBackup="false"`، `android:fullBackupContent="@xml/backup_rules"`، `android:dataExtractionRules="@xml/data_extraction_rules"`). پیش‌نویس‌ها و وضعیت نخوانده فقط محلی‌اند و هیچ درخواست شبکه‌ای/نوشتنی روی هاست ندارند.
- **شبکه:** `apps/mobile/plugins/with-security-hardening.js` فایل `network_security_config.xml` را می‌سازد: `base-config` با `cleartextTrafficPermitted="false"` و trust anchor سیستمی؛ `domain-config` فقط `localhost` و `127.0.0.1` را برای HTTP محلی مجاز می‌کند. manifest هم `usesCleartextTraffic="false"` و `networkSecurityConfig` را ست می‌کند. ترافیک فقط به آدرس هاستی که کاربر وارد کرده ارسال می‌شود؛ اپ هیچ درخواست شبکه‌ای به سرورهای شخص ثالث ندارد (فونت‌ها در باندل اپ هستند).
- **صفحه‌های حساس:** `FLAG_SECURE` روی صفحات اتصال (`connect.tsx`)، تنظیمات (`settings.tsx`) و لاگ‌ها (`logs.tsx`) با `Screen secure` فعال می‌شود تا اسکرین‌شات/ضبط صفحه و پیش‌نمایش اپ‌سوئیچر مسدود شود.
- **قابلیت مشاهده بسته‌ها:** `<queries><package android:name="com.termux"/></queries>` برای تشخیص/باز کردن Termux در اندروید ۱۱+.
- **اعلان‌ها:** اعلان‌ها محلی‌اند (`expo-notifications`) و محتوایشان فقط عنوان/متن کوتاه و `agentId` است.
- **ورودی نامعتمد:** Markdown پاسخ مدل با `marked` به عناصر بومی نگاشت می‌شود؛ HTML خام رندر نمی‌شود. لینک‌ها با `Linking` باز می‌شوند.

### ۸.۱ راه‌اندازی خودکار هاست (Termux RUN_COMMAND)

- ماژول بومی محلی `apps/mobile/modules/termux-runner` (Expo autolinking) دستور `runTermuxCommand(script, timeoutMs?, label?, description?)` را از طریق سرویس `com.termux.app.RunCommandService` با اکشن `com.termux.RUN_COMMAND` و مجوز `com.termux.permission.RUN_COMMAND` اجرا می‌کند. `label`/`description` فقط برچسب و توضیح اعلان Termux را تعیین می‌کنند (`Openbot host setup`، `Openbot host start`، `Openbot OpenCode check`، `Openbot OpenCode install`) و مقدار پیش‌فرضشان ثابت است.
- Termux باید `allow-external-apps = true` در `~/.termux/termux.properties` داشته باشد؛ در غیر این صورت خطای Termux به کد `termux_external_apps` نگاشت و دستورهای رفع آن نمایش داده می‌شود.
- نتیجه دستور از طریق یک `PendingIntent` **mutable و یک‌بارمصرف** (`FLAG_ONE_SHOT | FLAG_MUTABLE`) به سرویس **غیرصادرشده** `TermuxResultService` (در manifest ماژول با `android:exported="false"`) تحویل می‌شود؛ اپ‌های دیگر نمی‌توانند نتیجه جعل کنند. `EXTRA_EXECUTION_ID` برای تطبیق پاسخ با Promise درخواست استفاده می‌شود و timeout سمت ماژول (پیش‌فرض ۱۰ دقیقه، راه‌اندازی هاست ۳۰ دقیقه، شروع هاست ۶۰ ثانیه، نصب OpenCode ۳۰ دقیقه، بررسی OpenCode ۱۲۰ ثانیه) Promise را در صورت بی‌پاسخی reject می‌کند.
- اسکریپت (`apps/mobile/src/lib/hostSetup.ts`): `PATH="$HOME/.bun/bin:$PREFIX/bin:$HOME/.opencode/bin:$PATH"` (بسته رسمی Termux جلوتر از باینری احتمالی خراب `~/.opencode/bin`)؛ در صورت نیاز `curl`/`unzip`/Bun را نصب می‌کند، `SHA256SUMS.txt` و `install-host.sh` را از `HOST_RELEASE_BASE` (پیش‌فرض `https://github.com/m77460289-gif/openbot-mobile/releases/latest/download`، قابل بازنویسی با `EXPO_PUBLIC_HOST_RELEASE_BASE` در زمان build) دانلود می‌کند، SHA-256 نصب‌کننده را با Bun بررسی می‌کند، سپس نصب‌کننده را با `OPENBOT_RELEASE_BASE="$BASE"` اجرا می‌کند. نصب‌کننده `host.js` را دانلود و SHA-256 آن را بررسی می‌کند، wrapper را می‌سازد، OpenCode را با نشانه‌های `--version`/`--help` اعتبارسنجی می‌کند و در صورت نبود روی Termux بسته رسمی `opencode` را با `pkg` نصب می‌کند، سپس اسکریپت هاست را با `restart --no-qr` ری‌استارت می‌کند تا باندل تازه فعال شود. در پایان URI جفت‌شدن با `pair --no-qr` خوانده و با نشانگرهای `OPENBOT_SETUP_OK=1`/`OPENBOT_PAIRING=...` روی stdout برگردانده می‌شود؛ خروجی نصب‌کننده به stderr می‌رود.
- اپ فقط نشانگر `OPENBOT_PAIRING=` را پارس می‌کند (`parsePairingPayload`)، سپس `session.connect()` را صدا می‌زند که قبل از ذخیره توکن، `/v1/info` را بررسی می‌کند. در صورت خطا، `tailLines`/`redactSetupOutput` توکن‌ها و URIهای جفت‌شدن را از خروجی نمایشی حذف می‌کنند.
- **شروع هاست نصب‌شده (`lib/hostControl.ts` + `runHostStart`):** اسکریپت ثابت `buildHostStartScript()` هیچ ورودی کاربر، آدرس، شبکه یا دانلودی ندارد و فقط باندل نصب‌شدهٔ `$HOME/.local/share/openbot-mobile/app/host.js` را با `start --no-qr` (و در صورت شکست `restart --no-qr`) اجرا می‌کند؛ PATH فقط مسیرهای ثابت Bun/`$PREFIX`/OpenCode را جلو می‌اندازد. خروجی CLI در متغیر پوسته گرفته می‌شود و هرگز به stdout/stderr برنمی‌گردد (نه URI جفت‌شدن و نه توکن)؛ stdout فقط نشانگر `OPENBOT_HOST_STARTED=1` و stderr فقط `OPENBOT_START_ERROR=<code>` است. خطاهای نمایشی با `tailLines`/`redactSetupOutput` پاک‌سازی می‌شوند. این قابلیت فقط برای اتصال‌های loopback (`127.0.0.1`/`localhost`/`::1`) فعال است، تنظیم `autoStartHost` (پیش‌فرض روشن، قابل خاموش‌کردن) دارد و شروع خودکار فقط وقتی انجام می‌شود که Termux نصب و مجوز `RUN_COMMAND` قبلاً داده شده باشد و `checkHostSetup().ok` باشد؛ در غیر این صورت هیچ Intent یا درخواست مجوزی بی‌تعامل ارسال نمی‌شود. دکمهٔ دستی از همان مجوز موجود استفاده می‌کند و در صورت نبود مجوز آن را با تعامل کاربر درخواست می‌کند. محدودیت‌های اندروید: Force stop کردن Termux از تنظیمات، دریافت Intent را تا باز کردن دوبارهٔ Termux مسدود می‌کند؛ بستن/سوایپ از Recents یا نبودن UI مانع نیست (جزئیات در `docs/ARCHITECTURE.md`).

### ۸.۲ بررسی و نصب OpenCode در Termux

- اسکریپت‌های `buildOpenCodeDetectScript`/`buildOpenCodeInstallScript` در `apps/mobile/src/lib/opencodeScripts.ts` قالب‌های ثابت و بدون ورودی کاربر هستند؛ اپ فقط آن‌ها را از طریق `runTermuxCommand` به Termux می‌فرستد.
- **بررسی (فقط‌خواندنی):** بدون `pkg`/نصب/تغییر فایل اجرا می‌شود؛ `PATH` را می‌گردد، وضعیت/نسخه بسته `opencode` را از `dpkg-query` می‌خواند و فایل‌های اجرایی `opencode`/`opencode.exe`/`opencode-*` را در `$HOME`/`$PREFIX` با `find -xdev` پیدا می‌کند. هر نامزد با `timeout 8` اجرا می‌شود و فقط در صورت exit 0 و وجود نشانه‌های هویت (`opencode` + semver با مرز توکن در `--version`، و عنوان OpenCode CLI + نشانه ACP در `--help`) پذیرفته می‌شود؛ در غیر این صورت با دلیل رد ثبت می‌شود. خروجی ANSI حذف و خروجی اسکریپت همیشه با کد ۰ و نشانگرهای `OPENBOT_OPENCODE_*` برگردانده می‌شود تا خطای ابزار به خطای اپ تبدیل نشود.
- **نصب:** ابتدا همان بررسی را اجرا می‌کند؛ اگر OpenCode واقعی موجود باشد `ALREADY=1`/`INSTALL_OK=1` و بدون هیچ تغییری خارج می‌شود. در غیر این صورت فقط `pkg update -y || true` و `pkg install -y opencode` (با `DEBIAN_FRONTEND=noninteractive` و `APT_LISTCHANGES_FRONTEND=none`) را اجرا می‌کند؛ هیچ دانلود/اجرای اسکریپت نصب شخص ثالث (`curl | bash`، npm یا bun) انجام نمی‌شود. سپس با همان معیارهای هویت دوباره بررسی می‌کند و فقط در صورت تأیید، `INSTALL_OK=1` می‌دهد.
- خروجی خطای provided (`LOG`، حداکثر ۱۲ خط، ۲۰KB آخر لاگ) و `detail` خطاهای اپ با `tailLines`/`redactSetupOutput` پاک‌سازی و حداکثر ۸ خط نمایش داده می‌شود؛ توکن/URI جفت‌شدن/الگوهای راز redact می‌شوند. در Expo Go یا بدون ماژول بومی هیچ اسکریپتی اجرا نمی‌شود و فقط پیام «فقط در نسخه نصب‌شده اندروید» نمایش داده می‌شود.
- **پذیرش:** باینری‌های هم‌نام یا خراب (مثل `opencode-pty-*` یا باینری glibc/musl باقی‌مانده در `~/.opencode/bin` که روی اندروید با خطای مفسر/کتابخانه متوقف می‌شوند) نباید به‌عنوان OpenCode پذیرفته شوند و `$PREFIX/bin` باید جلوتر از `~/.opencode/bin` در `PATH` باشد.

## ۹. حریم خصوصی و حذف داده

- حذف عامل: از منوی عامل → «حذف» (فایل‌ها می‌مانند) یا «حذف با فایل‌ها» (پاک‌شدن کامل پوشه workspace).
- حذف داده هاست: `openbot-host uninstall --purge --purge-workspaces` (wrapper، دیتابیس، کانفیگ و workspaceها را حذف می‌کند).
- حذف کش اپ: تنظیمات → امنیت و داده‌ها → پاک‌کردن کش (outbox هم پاک می‌شود؛ پیام‌های ارسال‌نشده از دست می‌روند؛ پیش‌نویس‌های Composer و وضعیت نخوانده/آخرین پیام حفظ می‌شوند).
- قطع اتصال یا تغییر هاست: توکن از SecureStore حذف می‌شود و `clearHostData` کش هاست، پیش‌نویس‌های Composer (`composer.draft.v1:<agentId>` و کلید قدیمی) و وضعیت نخوانده (`chat.state.v1`) را پاک می‌کند.
- داده‌ای برای بازیابی/تحلیل به بیرون ارسال نمی‌شود؛ برای Play Store باید سیاست حریم خصوصی متناظر منتشر شود (به `RELEASE.md` نگاه کن).

## ۱۰. نگاشت OWASP MASVS و زنجیره انتشار

| دسته MASVS | وضعیت | شواهد/کنترل‌ها | ریسک باقی‌مانده |
|---|---|---|---|
| MASVS-STORAGE | ✅ عمدتاً پوشش‌داده‌شده | توکن در SecureStore (Keystore)؛ SQLite خصوصی اپ؛ بکاپ/انتقال داده غیرفعال (`allowBackup=false` + قوانین exclude)؛ لاگ‌های هاست `0600`؛ `FLAG_SECURE` روی صفحات حساس | دیتابیس‌های SQLite/فایل‌های workspace هاست رمزنگاری at-rest ندارند و به FBE اندروید و جداسازی UID تکیه دارند |
| MASVS-CRYPTO | ✅ | توکن ۲۵۶ بیتی تصادفی با `crypto.randomBytes`؛ SecureStore از Keystore استفاده می‌کند؛ هیچ رمزنگاری خودساخته‌ای وجود ندارد | مدیریت کلید/رمز عبور ارائه‌دهنده مدل در محیط Termux بر عهده کاربر است |
| MASVS-AUTH | ✅ | Bearer token با مقایسه constant-time، throttle، چرخش توکن، بررسی `/v1/info` پیش از ذخیره اتصال؛ اتصال remote/حساب کاربری وجود ندارد | توکن در حافظه اپ هنگام اتصال فعال است (مثل هر کلاینت محلی) |
| MASVS-NETWORK | ✅ | `network_security_config` با cleartext خاموش به‌جز `localhost`/`127.0.0.1`؛ `usesCleartextTraffic=false`؛ `ProxySelector` بومی loopback/RFC1918/`.local` را از پروکسی VPN مستثنی می‌کند | در حالت remote آینده باید TLS/محدودسازی CORS/پین‌کردن گواهی اضافه شود؛ loopback در برابر اپ‌های root/privileged محافظت کامل ندارد |
| MASVS-PLATFORM | ✅ | حداقل مجوزها + `blockedPermissions` گسترده؛ سرویس نتیجه Termux غیرصادرشده؛ `PendingIntent` یک‌بارمصرف؛ deep link فقط فرم را پر می‌کند؛ انتخاب‌گر سیستمی فایل؛ `<queries>` محدود به Termux | `MainActivity` طبق نیاز لانچر/scheme صادرشده است؛ `RUN_COMMAND` به Termux با `allow-external-apps` وابسته است |
| MASVS-CODE | ✅ | R8 minify + resource shrinking + `useLegacyPackaging`؛ ABI splits (هر APK فقط یک ABI؛ `universal` هر چهار ABI)؛ حذف `expo-camera`/`expo-haptics`/`expo-intent-launcher`/`expo-localization`؛ حذف صفحات/کد اسکن QR و عکس‌برداری دوربین؛ حذف `console.*`/`debugger` در باندل غیرتوسعه؛ پنهان‌سازی عیب‌یابی/لاگ‌ها در `preview`/`release`؛ امضای release با کلید EAS و بررسی گواهی/ABI در CI | باندل JS قابل استخراج/دیکامپایل است (اپ محلی است و راز سمت کلاینت ندارد)؛ تست خودکار UI هنوز اضافه نشده |
| MASVS-RESILIENCE | ⚠️ حداقلی (خارج از هدف اصلی) | R8 obfuscation؛ بدون بخش‌های دیباگ در release | anti-tamper/anti-root/anti-debug/تشخیص emulator پیاده نشده است؛ برای ابزار محلی متن‌باز اولویت نیست |
| MASVS-PRIVACY | ✅ | بدون آنالیتیکس/تبلیغات/تلمتری؛ داده‌ها فقط روی دستگاه؛ حذف کش/قطع اتصال/حذف عامل و uninstall پاک‌سازی؛ بدون مجوزهای حساس | ارائه‌دهنده مدل انتخابی کاربر داده را طبق سیاست خودش پردازش می‌کند |

### زنجیره انتشار و امضا

- build و انتشار release به‌صورت خودکار با `.github/workflows/android-release.yml` روی GitHub Actions انجام می‌شود (Node 22، Bun 1.4.5، JDK 17، Android SDK/NDK/CMake). workflow روی tagهای `v*` یا `workflow_dispatch` اجرا می‌شود.
- کلید امضای release همان کلید EAS (vc9) است و فقط در GitHub Actions Secrets نگهداری می‌شود: `ANDROID_KEYSTORE_BASE64`، `ANDROID_KEYSTORE_PASSWORD`، `ANDROID_KEY_ALIAS`، `ANDROID_KEY_PASSWORD`. فایل keystore هرگز در مخزن نیست و پلاگین `with-release-signing.js` فقط زمانی `signingConfigs.release` را به `app/build.gradle` تزریق می‌کند که `ANDROID_KEYSTORE_PATH` در محیط build ست شده باشد (buildهای EAS/local بدون این متغیر دست‌نخورده می‌مانند).
- در CI پس از build، `apksigner verify --print-certs` اجرا می‌شود و گواهی باید با SHA-256 کلید `86214ba8…f73f` (vc9) یکسان باشد تا ارتقای مستقیم از v0.1.0 بدون حذف اپ ممکن باشد.
- خروجی هر انتشار: پنج APK (چهار ABI + `universal`)، `host.js`، `install-host.sh` و `SHA256SUMS.txt` (شامل checksum هر هشت فایل). buildهای تست با نسخه حاوی `-` (مثل `0.2.0-rc.1`) به‌صورت GitHub Pre-release منتشر می‌شوند و release نهایی فقط برای نسخه پایدار است.
- نسخه‌های debug/internal منتشر نمی‌شوند؛ buildهای تست از کانال `release` با `EXPO_PUBLIC_BUILD_CHANNEL=release` ساخته می‌شوند تا دقیقاً همان رفتار نسخه نهایی (بدون عیب‌یابی/لاگ) تست شود.

## ۱۱. موارد باقی‌مانده برای سخت‌سازی (V1+)

- محدود کردن CORS به مبدأهای مشخص در صورت پشتیبانی از حالت ریموت/TLS.
- رمزنگاری at-rest دیتابیس هاست (در حال حاضر متکی به رمزنگاری فایل‌سیستم اندروید و حافظه خصوصی Termux است).
- rate limit دقیق‌تر per-token و ادامه throttle پس از restart.
- امضای دیجیتال بسته‌های انتشار (مثلاً sigstore/cosign یا امضای detached با کلید release) علاوه بر SHA-256، برای کاهش وابستگی به امنیت حساب GitHub.
- تست نفوذ مسیرهای فایل و fuzzing پارسر ACP.
- در صورت افزودن حالت remote: TLS اجباری، certificate pinning، حذف `?token=` از URLها با جایگزینی مکانیزم امن WebSocket.
