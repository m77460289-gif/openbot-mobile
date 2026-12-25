# معماری — Openbot Mobile

## ۱. نمای کلی

```text
┌────────────────────────────── گوشی اندروید ──────────────────────────────┐
│                                                                          │
│  ┌──────────────────────────── اپ Openbot Mobile ──────────────────────┐  │
│  │ Expo SDK 58 / React Native 0.88 / Expo Router                     │  │
│  │  app/            صفحات و ناوبری                                   │  │
│  │  src/components  دیزاین سیستم، Markdown، حباب پیام، Composer،     │  │
│  │                  AutoHostSetup                                    │  │
│  │  src/store       zustand: settings / session / data               │  │
│  │  src/lib         ApiClient، HostSocket، db (expo-sqlite)، i18n،   │  │
│  │                  build، hostSetup/hostControl (نصب و شروع هاست)   │  │
│  │  modules/termux-runner  ماژول بومی: اجرای دستور در Termux         │  │
│  │  plugins/        config pluginها (proxy bypass، hardening، signing،  │  │
│  │                  abi splits)                                      │  │
│  │  SecureStore     آدرس + توکن هاست                                 │  │
│  │  SQLite          کش عامل/پیام/تأییدیه + outbox + kv               │  │
│  └───────────────┬───────────────────────────────┬───────────────────┘  │
│                  │ HTTP REST + WebSocket          │ RUN_COMMAND intent   │
│                  │ (127.0.0.1:4780) + Bearer      │ (نصب/اجرا/start)     │
│                  ▼                               ▼                       │
│  ┌──────────────────────────── هاست محلی (Termux) ────────────────────┐  │
│  │ Bun + TypeScript                                                  │  │
│  │  server.ts   Bun.serve: REST، WS hub، auth، throttle، CORS       │  │
│  │  runtime.ts  HostEngine: عامل‌ها، صف FIFO، turn، تأییدیه، recovery │  │
│  │  store.ts    لایه SQLite (bun:sqlite)                             │  │
│  │  events.ts   EventBus: seq، event log، broadcast به WS            │  │
│  │  acp/        AcpClient (JSON-RPC روی stdio) + OpenCodeProvider    │  │
│  │  files.ts    مرور/خواندن/نوشتن/آپلود امن در workspace هر عامل     │  │
│  │  cli.ts      openbot-host start|stop|restart|status|pair|logs|... │  │
│  │  SQLite      ~/.local/share/openbot-mobile/host.db                │  │
│  │  Workspaces  ~/Openbot_mobile/agents/<id>/                        │  │
│  └───────────────┬───────────────────────────────────────────────────┘  │
│                  │ ACP (JSON-RPC 2.0, newline-delimited JSON) روی stdio  │
│                  ▼                                                       │
│  ┌──────────────────────── opencode acp ──────────────────────────────┐  │
│  │ پروسه CLI به‌ازای هر عامل فعال؛ مدل ابری/انتخابی کاربر            │  │
│  └───────────────────────────────────────────────────────────────────┘  │
│                                                                          │
│  فقط اتصال خروجی: درخواست‌های مدل از سمت OpenCode (و دانلود بسته       │
│  انتشار از GitHub هنگام راه‌اندازی خودکار هاست)                        │
└──────────────────────────────────────────────────────────────────────────┘
```

هیچ سروری در اینترنت واسط نیست؛ هاست فقط روی `127.0.0.1` گوش می‌دهد و اپ روی همان گوشی به آن وصل می‌شود. (در V2 همان پروتکل می‌تواند برای هاست ریموت با TLS استفاده شود.)

**انتشار:** GitHub Actions (`.github/workflows/android-release.yml`) روی runner اوبونتو APK امضاشده (کلید EAS نسخه vc9)، `host.js`، `install-host.sh` و `SHA256SUMS.txt` را می‌سازد و در GitHub Release منتشر می‌کند؛ اپ هنگام راه‌اندازی خودکار همین بسته‌ها را از Release دانلود و با SHA-256 بررسی می‌کند.

---

## ۲. اپ موبایل (`apps/mobile`)

### ۲.۱ ساختار

```text
apps/mobile/
  app/
    _layout.tsx            fonts، bootstrap تنظیمات/نشست، AppState، deep link، اعلان، Toasts
    index.tsx              redirect: متصل → tabs/agents، وگرنه onboarding
    onboarding.tsx         راه‌اندازی خودکار هاست (AutoHostSetup) + بررسی/نصب OpenCode (OpenCodeSetup) + راهنمای دستی Termux
    connect.tsx            اتصال سریع (URI/JSON) یا دستی (URL/Token/Name) + راهنما
    (tabs)/_layout.tsx     تب‌های عامل‌ها و تنظیمات
    (tabs)/agents.tsx      لیست/جستجو/فیلتر فعال-آرشیو، بنر تأییدیه/آفلاین (+ دکمهٔ روشن کردن هاست)، FAB، منوی عامل
    (tabs)/settings.tsx    اتصال (+ روشن کردن خودکار/دستی هاست)، OpenCode در Termux، ظاهر/زبان/تم، پیش‌فرض‌ها، اعلان‌ها، امنیت و داده‌ها، (عیب‌یابی فقط dev)، درباره
    agent/new.tsx          فرم ساخت عامل
    agent/[id]/index.tsx   چت (استریم، صف، تأییدیه، سنجاق پیام، جست‌وجوی چت، منوی فایل‌ها/ویرایش، نوار آفلاین + شروع هاست)
    agent/[id]/edit.tsx    فرم ویرایش
    agent/[id]/files.tsx   مرورگر فایل‌های workspace
    agent/[id]/file.tsx    نمایش/ویرایش متن، پیش‌نمایش تصویر، اشتراک‌گذاری
    approvals.tsx          تأییدیه‌های در انتظار
    logs.tsx               عیب‌یابی + گزارش قابل کپی (فقط dev؛ در غیر dev → Redirect به تنظیمات)
  src/
    components/            Text، Screen، ui، Header، Toasts، Markdown، MessageBubble، ApprovalCard، Composer، ChatSearchSheet، AgentForm، AutoHostSetup، OpenCodeSetup، HostStartPill
    lib/                   api، client، ws، connection، db، notifications، i18n، theme، status، files، types، build، hostSetup، hostControl، useHostStart، opencodeScripts، opencodeSetup، quotes، search، drafts، unread، bidi
    store/                 settings، session، data
  modules/termux-runner/   ماژول بومی محلی (Kotlin): runTermuxCommand(script, timeoutMs, label?, description?)، isTermuxInstalled، hasTermuxPermission، openTermux، openAppSettings
  plugins/
    with-local-proxy-bypass.js   ساخت LocalProxyBypass.kt و نصب ProxySelector در MainApplication.onCreate
    with-security-hardening.js   network_security_config، backup/data extraction rules، مجوزها، <queries> Termux
    with-release-signing.js      تزریق signingConfigs.release از متغیرهای محیطی (CI)
    with-abi-splits.js           تزریق splits.abi (چهار ABI + universalApk) در build.gradle
  babel.config.js          حذف console.*/debugger در باندل‌های غیرتوسعه
```

> صفحه `scan.tsx` و وابستگی‌های دوربین/هاپتیک/لینک/لوکالایزیشن در 0.2 حذف شدند. `Screen` با prop `secure` روی صفحات حساس `FLAG_SECURE` را فعال می‌کند (از طریق `setSecureFlag` در ماژول `termux-runner`).

### ۲.۲ استورها (Zustand)

| استور | مسئولیت |
|---|---|
| `settings` | زبان (`fa`/`en`، پیش‌فرض `fa`)، تم (`system`/`light`/`dark`)، اعلان‌ها، `defaultApprovalMode`؛ ذخیره در `kv` با کلید `settings.v1` |
| `session` | `connection` (از SecureStore)، `status` (`idle/connecting/connected/reconnecting/offline`)، `statusDetail`، `info` (پاسخ `/v1/info`)، چرخه عمر `HostSocket`؛ `connect()`، `bootstrap()`، `disconnect()`، `reconnect()`، `refreshInfo()` |
| `data` | `agents`، `statuses` (وضعیت زنده هر عامل)، `messages` به‌ازای عامل، `hasMore`، `messagesLoaded`، `pins`/`pinsVersion` به‌ازای عامل، `queue`، `approvals`، `outbox`، `events`، `lastSeq`، `toasts`، `chatStates` (خوانده‌شدن/پیش‌نمایش آخرین پیام/نخوانده‌های هر عامل)؛ reducer رویدادها، همگام‌سازی snapshot سنجاق‌ها، ارسال خوش‌بینانه (`sendMessage` نتیجهٔ `sent`/`queued`/`failed` برمی‌گرداند)، `markAgentRead`، flush outbox |

### ۲.۳ جریان داده

1. **اتصال:** `connect(input)` → `GET /v1/info` با توکن → ذخیره در SecureStore → ساخت `ApiClient` و `HostSocket` → وضعیت `connected`.
2. **رویدادها:** `HostSocket` پیام‌های JSON را به `data.handleEvent` می‌دهد. رویداد `hello` گذرا است (بدون seq). سرور پس از `hello` برای همه عامل‌ها `agent.status` (snapshot با `seq`) منتشر می‌کند تا وضعیت کهنه پس از ری‌استارت هاست همگرا شود. رویدادهای پایدار `seq` دارند؛ اگر `seq > lastSeq + 1` باشد، `catchUp()` با `GET /v1/events?since=lastSeq` شکاف را پر می‌کند. رویدادهای با `seq <= lastSeq` نادیده گرفته می‌شوند (idempotent). رویداد `message-pins-changed` یک snapshot کامل `{agentId, pins}` دارد؛ reducer آن را روی پیام‌های همان عامل اعمال و در `cached_pins` ذخیره می‌کند. درخواست‌های REST سنجاق هر عامل در اپ سریال می‌شوند و یک شمارندهٔ نسخهٔ سنجاق برای هر عامل تضمین می‌کند پاسخ REST دیررس snapshot جدیدترِ WS را بازنویسی نکند؛ پس از حذف عامل هم snapshot دیررس نادیده گرفته می‌شود.
3. **قطعی و اتصال مجدد:** `HostSocket` با backoff نمایی تا ۱۵ ثانیه دوباره وصل می‌شود؛ heartbeat با `ping`/`pong` هر ۲۰ ثانیه و تشخیص staleness پس از ۵۵ ثانیه. پس از `onOpen`، `session` دستور `catchUp()` → `flushOutbox()` → `refreshAgents()` → `refreshApprovals()` را اجرا می‌کند. `AppState` در بازگشت به foreground اتصال را تازه می‌کند.
4. **ارسال پیام:** اپ ابتدا پیام کاربر را خوش‌بینانه با `id = local:<clientMessageId>` و وضعیت `pending` نمایش می‌دهد.
   - آنلاین: `POST /v1/agents/:id/messages` با `clientMessageId`. پاسخ سرور (یا رویداد `message.created`) پیام محلی را با پیام سرور (تطبیق `clientMessageId`) جایگزین می‌کند. وضعیت پیام کاربر آینه وضعیت turn است: هنگام اجرا `sent`، در پایان `completed`/`failed`/`cancelled`.
   - آفلاین (`ApiError.isNetworkError`): پیام در جدول `outbox` ذخیره می‌شود؛ در اولین اتصال به ترتیب `created_at` ارسال و پس از تأیید حذف می‌شود. `clientMessageId` تضمین تحویل دقیقاً یک‌بار را در سرور فراهم می‌کند (`duplicate: true`).
   - Retry: فقط پیام‌های کاربر با وضعیت `failed`/`cancelled` (یا پیام‌های local در outbox) قابل ارسال مجدد هستند؛ سرور همان پیام کاربر را دوباره در صف می‌گذارد و پیام دستیار جدید می‌سازد. اگر پیام سنجاق‌شده باشد، سنجاقش پاک و snapshot جدید منتشر می‌شود.
5. **کش:** عامل‌ها، تا ۶۰ پیام آخر هر عامل (نمایش ۵۰)، تأییدیه‌ها و snapshot سنجاق‌های هر عامل (`cached_pins`) در SQLite اپ کش می‌شوند. `loadMessages` ابتدا کش را نشان می‌دهد و در صورت آنلاین بودن از سرور تازه می‌کند؛ پیام‌های `local:` که هنوز echo نشده‌اند حفظ می‌شوند.
6. **پیش‌نویس Composer:** `src/lib/drafts.ts` توابع خالص کلید نسخه‌دار (`composer.draft.v1:<agentId>`)، کلید قدیمی (`composer.draft:<agentId>`)، کدگذاری/رمزگشایی JSON (`{version:1,text,attachments,updatedAt}`) و sanitize پیوست‌ها را دارد؛ `db.ts` با `loadComposerDraft`/`saveComposerDraft`/`deleteComposerDraft`/`deleteComposerDraftIfMatches` روی جدول `kv` کار می‌کند و کلید قدیمی را در اولین خواندن به کلید نسخه‌دار مهاجرت می‌دهد. `Composer` پیش‌نویس هر عامل را با debounce ۲۰۰ms ذخیره می‌کند، در تغییر عامل/خروج pending را flush و در mount بازیابی می‌کند و اگر کاربر قبل از پاسخ `kv` تایپ کرده باشد متن او را نگه می‌دارد. هنگام ارسال، snapshot پیش از پاک‌کردن UI در `kv` می‌ماند: نتیجهٔ `sent`/`queued` فقط همان snapshot را حذف می‌کند (با مقایسهٔ `deleteComposerDraftIfMatches` تا ویرایش جدیدتر پاک نشود) و نتیجهٔ `failed` در صورت نبود ویرایش جدیدتر پیش‌نویس را برمی‌گرداند. نوشتن‌ها با یک زنجیرهٔ promise در هر Composer سریال می‌شوند. `clearHostData` (تغییر/قطع اتصال هاست) کلیدهای پیش‌نویس را پاک می‌کند، اما «پاک‌کردن کش» در تنظیمات پیش‌نویس‌ها را نگه می‌دارد.
7. **نخوانده و آخرین پیام:** `src/lib/unread.ts` توابع خالص `recordChatMessage`، `applySeenMessages`، `markChatRead`، `messageReadStamp`، `firstUnreadTargetId`/`firstUnreadMessage` و sanitize/decode نقشهٔ وضعیت را دارد. `data.chatStates` به‌ازای هر عامل `{lastReadAt, lastMessage, unread}` را نگه می‌دارد و با debounce ۲۰۰ms در `kv` تحت کلید `chat.state.v1` ذخیره می‌شود؛ نوشتن‌ها با زنجیرهٔ promise سریال و با شمارندهٔ epoch پس از `reset` بی‌اعتبار می‌شوند و هنگام خروج از چت یا رفتن اپ به پس‌زمینه flush می‌شوند. با رویدادهای `message.created/updated/completed` خلاصهٔ آخرین پیام به‌روز می‌شود؛ اگر چت همان عامل باز و اپ فعال باشد `lastReadAt` جلو می‌رود و `unread` پاک می‌شود، وگرنه هر `message.completed` دستیار نهایی که زمان تکمیل آن (`completedAt` یا `createdAt`) از `lastReadAt` جدیدتر باشد یک ارجاع نخوانده اضافه می‌کند. `loadMessages` پس از بارگذاری کش/سرور اگر چت باز باشد `markAgentRead` را صدا می‌زند تا پیش‌نمایش و زمان خوانده‌شدن با تاریخچه همگرا شوند؛ `setCurrentAgent(id)` و بازگشت اپ به foreground نیز خوانده‌شدن را ثبت می‌کنند. صفحهٔ چت پیش از پاک‌شدن بج، اولین هدف نخوانده را از `firstUnreadTargetId` (و در نبود ارجاع، با مقایسهٔ `lastReadAt` قبلی و پیام‌های بارگذاری‌شده) می‌گیرد و پس از `messagesLoaded` با همان مسیر `jumpToMessage`/`loadOlder` به آن پرش می‌کند. حذف عامل وضعیتش را حذف می‌کند؛ `clearHostData` کلید `chat.state.v1` را پاک می‌کند، اما «پاک‌کردن کش» در تنظیمات آن را نگه می‌دارد.
8. **اعلان‌ها:** وقتی اپ فعال نیست (`appActive === false`) و تنظیم اعلان روشن است، برای پایان پاسخ دستیار، خطای آن، درخواست تأیید و شکست outbox اعلان محلی نمایش داده می‌شود؛ لمس اعلان به `/agent/[id]` می‌رود.

### ۲.۴ لایه شبکه

- `ApiClient` (`src/lib/api.ts`): `fetch` با هدر `Authorization: Bearer <token>`، timeout با `AbortController`، خطاها به `ApiError { status, code, isNetworkError }` نرمال می‌شوند. `describeApiError` کد خطا را به کلید i18n نگاشت می‌کند. `uploadFile` پیش از ارسال `size > MAX_UPLOAD_BYTES` را با `ApiError('File is too large', 413, 'too_large')` رد می‌کند؛ بدنه multipart با `FormData` و part سازگار با Expo fetch (`{ name, type, bytes: () => new ExpoFile(uri).bytes() }`) ساخته می‌شود و DocumentPicker با `copyToCacheDirectory: false` مسیر مستقیم `content://` می‌دهد (کپی به کش در Expo Go با خطای مجوز فایل رد می‌شد).
- `HostSocket` (`src/lib/ws.ts`): WebSocket با `?token=` (چون پیاده‌سازی‌های WebSocket در RN در پشتیبانی هدر متفاوت‌اند؛ سرور هر دو را می‌پذیرد).
- **جست‌وجوی چت:** `ApiClient.searchMessages(agentId, query, { limit, before })` درخواست `GET /v1/agents/:id/messages/search` را با `URLSearchParams` می‌سازد و `MessageSearchResponse` را برمی‌گرداند. `ChatSearchSheet` وضعیت query/نتایج/cursor/خطا را محلی نگه می‌دارد (بدون کش SQLite) و هایلایت را با `splitSearchHighlight` از `src/lib/search.ts` روی توابع مشترک `packages/contracts/src/search.ts` انجام می‌دهد. چون endpoint فقط‌خواندنی است، رویداد WS یا مهاجرت اسکیما ندارد و پرش به پیام از همان مسیر `loadOlder` + `scrollToMessage` سنجاق‌ها استفاده می‌کند.
- **عبور از پروکسی VPN برای ترافیک محلی:** پلاگین Expo `apps/mobile/plugins/with-local-proxy-bypass.js` (ثبت‌شده در `app.json`) در prebuild فایل `LocalProxyBypass.kt` را کنار `MainApplication.kt` می‌سازد و در `MainApplication.onCreate()` (قبل از `loadReactNative`) `LocalProxyBypass.install()` را صدا می‌زند. این متد `ProxySelector.setDefault` را با یک selector جایگزین می‌کند که `localhost`، `127.0.0.0/8`، `::1`، `0.0.0.0`، `10/8`، `172.16/12`، `192.168/16`، `169.254/16` و `*.local` را بدون پروکسی (`Proxy.NO_PROXY`) و بقیه آدرس‌ها را با selector پیش‌فرض قبلی سیستم می‌فرستد؛ چون همه کلاینت‌های OkHttp (fetch، WebSocket، ماژول‌های Expo) در ساخت از `ProxySelector.getDefault()` استفاده می‌کنند، این کار جلوی شکستن WebSocket محلی توسط پروکسی HTTP برخی VPNها (مثل `127.0.0.1:10808` در pattng/v2rayNG) را می‌گیرد. نکته: در RN 0.88 اندروید از آرتیفکت آماده `com.facebook.react:react-android` استفاده می‌شود و پچ‌کردن سورس `node_modules/react-native` در APK اثری ندارد (در vc8 تأیید شد)؛ به همین دلیل از پلاگین استفاده می‌شود.
- `getApiClient()`/`setApiClient()` در `src/lib/client.ts` نمونه singleton را با `connection` همگام نگه می‌دارند. `fileUrl()` برای تصاویر/دانلود با همان هدر استفاده می‌شود.

### ۲.۵ کانال build و حذف بخش‌های دیباگ

- `src/lib/build.ts`: `BUILD_CHANNEL` از `EXPO_PUBLIC_BUILD_CHANNEL` (`dev` | `preview` | `release`) یا پیش‌فرض `__DEV__ ? 'dev' : 'release'`؛ `IS_DEV_BUILD`، `DIAGNOSTICS_ENABLED = IS_DEV_BUILD` و `APP_VERSION` از `Constants.expoConfig.version`.
- در buildهای `preview`/`release`: بخش «عیب‌یابی» در تنظیمات رندر نمی‌شود، مسیر `/logs` با `<Redirect href="/settings" />` به تنظیمات برمی‌گردد و «چرخش توکن»/«پاک‌کردن کش» در بخش همیشه‌نمایان «امنیت و داده‌ها» هستند.
- پلاگین Babel داخلی (`babel.config.js`) در باندل‌های غیرتوسعه (`caller.isDev !== true` و `NODE_ENV`/`BABEL_ENV` غیر development) تمام `console.*` را حذف/به `void 0` تبدیل و `debugger` را حذف می‌کند؛ `node_modules` دست‌نخورده می‌ماند.

### ۲.۶ راه‌اندازی خودکار هاست (`modules/termux-runner` + `lib/hostSetup.ts`)

- ماژول بومی محلی `modules/termux-runner` (Expo autolinking) توابع `runTermuxCommand(script, timeoutMs?, label?, description?)`، `isTermuxInstalled()`، `hasTermuxPermission()`، `setSecureFlag(enabled)`، `openTermux()` و `openAppSettings()` را در اختیار JS می‌گذارد.
- `runTermuxCommand` یک `Intent` با اکشن `com.termux.RUN_COMMAND` و کلاس `com.termux.app.RunCommandService` می‌سازد (`RUN_COMMAND_PATH`، `RUN_COMMAND_ARGUMENTS`، `RUN_COMMAND_BACKGROUND=true`، `RUN_COMMAND_SESSION_ACTION=0`، `RUN_COMMAND_COMMAND_LABEL`، `RUN_COMMAND_COMMAND_DESCRIPTION`، `RUN_COMMAND_PENDING_INTENT` mutable/one-shot) و آن را با `startService` به Termux می‌فرستد. Termux باید `allow-external-apps = true` داشته باشد و مجوز `com.termux.permission.RUN_COMMAND` (تعریف‌شده توسط Termux) granted باشد. برچسب/توضیح اعلان از فراخوان‌کننده می‌آید (`Openbot host setup`، `Openbot OpenCode check`، `Openbot OpenCode install`).
- نتیجه (stdout/stderr/exitCode/err/errmsg) از طریق `PendingIntent` به سرویس **غیرصادرشده** `TermuxResultService` (`android:exported="false"`) در همان اپ برمی‌گردد؛ `EXTRA_EXECUTION_ID` پاسخ را به Promise متناظر در `TermuxRunnerState` نگاشت می‌کند. timeout سمت ماژول (پیش‌فرض ۱۰ دقیقه) Promise را در صورت بی‌پاسخی reject می‌کند؛ راه‌اندازی هاست و نصب OpenCode timeout سی دقیقه‌ای و بررسی OpenCode ۱۲۰ ثانیه‌ای می‌فرستد.
- `buildSetupScript(releaseBase)` در `hostSetup.ts` اسکریپت ثابت Termux را می‌سازد: `PATH="$HOME/.bun/bin:$PREFIX/bin:$HOME/.opencode/bin:$PATH"` (بسته رسمی Termux جلوتر از باینری احتمالی خراب `~/.opencode/bin`)؛ نصب `curl` (و در صورت نیاز `unzip`) با `pkg`؛ نصب Bun از `https://bun.sh/install` در صورت نبود؛ دانلود `SHA256SUMS.txt` و `install-host.sh` از `BASE`؛ بررسی SHA-256 نصب‌کننده با Bun؛ اجرای نصب‌کننده با `OPENBOT_RELEASE_BASE="$BASE"` (خروجی به stderr)؛ `bun "$HOME/.local/share/openbot-mobile/app/host.js" restart --no-qr`؛ خواندن `pair --no-qr` و چاپ `OPENBOT_SETUP_OK=1` + `OPENBOT_PAIRING=<uri>` روی stdout. خطاها با `OPENBOT_SETUP_ERROR=<code>` روی stderr و کد خروج غیرصفر گزارش می‌شوند.
- `AutoHostSetup.tsx`: بررسی `checkHostSetup()` (پشتیبانی بومی، نصب بودن Termux، مجوز RUN_COMMAND) → درخواست مجوز با `PermissionsAndroid.request` یا نمایش راهنما/باز کردن تنظیمات → تأیید کاربر → `runHostSetup()` → `parseSetupResult()` → `session.connect()` (بررسی `/v1/info` پیش از ذخیره) → تازه‌سازی عامل‌ها/تأییدیه‌ها → `router.replace('/(tabs)/agents')`. خطاها به کدهای `termux_missing`، `termux_permission_missing`، `termux_external_apps`، `ERR_TERMUX_TIMEOUT`، `host_pairing_missing`، `host_setup_failed` و... نگاشت می‌شوند و خروجی نمایشی با `redactSetupOutput`/`tailLines` (۸ خط آخر، حداکثر ۱۲۰۰ کاراکتر) پاک‌سازی می‌شود.
- `HOST_RELEASE_BASE` پیش‌فرض `https://github.com/m77460289-gif/openbot-mobile/releases/latest/download` است و در CI با `EXPO_PUBLIC_HOST_RELEASE_BASE` روی URL همان تگ انتشار تنظیم می‌شود تا نسخه‌های Pre-release هم قابل راه‌اندازی خودکار باشند. راهنمای دستی در `onboarding.tsx` از همین `HOST_RELEASE_BASE` برای دانلود و `OPENBOT_RELEASE_BASE` استفاده می‌کند.
- نصب‌کننده‌های `install-host-remote.sh`/`install-host.sh` نیز `$PREFIX/bin` را جلوتر از `~/.opencode/bin` در `PATH` می‌گذارند، OpenCode را با همان نشانه‌های `--version`/`--help` اعتبارسنجی می‌کنند و در صورت نبود روی Termux بسته رسمی را با `pkg update -y` + `pkg install -y opencode` نصب می‌کنند (نصب‌کننده curl فقط برای لینوکس غیر Termux).
- **کنترل هاست (`lib/hostControl.ts`، `lib/hostSetup.ts`، `lib/useHostStart.ts`، `components/HostStartPill.tsx`):** پس از بسته‌شدن اپ/Termux یا توقف هاست، اپ می‌تواند هاستِ نصب‌شده را بدون باز کردن Termux و بدون دانلود دوباره روشن کند:
  - `hostControl.ts` ماژول خالص (بدون React Native/Expo) است: `isLocalHostUrl(url)` فقط loopback (`127.0.0.1`، `localhost`، `::1`) را محلی می‌داند؛ `buildHostStartScript()` اسکریپت ثابت Termux را می‌سازد که `bun "$HOME/.local/share/openbot-mobile/app/host.js" start --no-qr` را اجرا می‌کند و اگر هاست پاسخ ندهد به `restart --no-qr` برمی‌گردد. اسکریپت هیچ ورودی کاربر/شبکه‌ای ندارد، هیچ URI/توکنی چاپ نمی‌کند و فقط `OPENBOT_HOST_STARTED=1` (موفق) یا `OPENBOT_START_ERROR=<code>` (`bun_missing`، `host_not_installed`، `start_failed`) برمی‌گرداند؛ `describeHostStartError(code)` کدها را به کلیدهای i18n و اقدام بعدی (`install-termux`/`app-settings`/`open-termux` + دستورهای `allow-external-apps`) نگاشت می‌کند.
  - `runHostStart()` در `hostSetup.ts` آمادگی Termux/مجوز را با `checkHostSetup()` بررسی و اسکریپت را با `runTermuxCommand` و timeout ۶۰ ثانیه و برچسب `Openbot host start` اجرا می‌کند؛ خطاها به `HostSetupError` با کد نشانگر یا `termux_external_apps`/`ERR_TERMUX_*` نگاشت و `detail` با `tailLines` redact می‌شود.
  - `session.startHost({ auto? })` فقط برای اتصال‌های loopback کار می‌کند: در حالت `auto` (فقط اگر تنظیم `autoStartHost` روشن باشد و `checkHostSetup().ok` باشد، بدون دیالوگ مجوز) ابتدا با `/v1/info` بررسی می‌کند شاید هاست واقعاً بالا باشد و در غیر این صورت اسکریپت را اجرا، `refreshInfo()` و `reconnect()` را صدا می‌زند؛ `hostStarting` از فراخوانی هم‌زمان جلوگیری و cooldown ۲۰ ثانیه‌ای (ریست با اتصال موفق) از تلاش‌های پشت‌سرهم جلوگیری می‌کند. `bootstrap()` در صورت خطای اولیهٔ `/v1/info` و `_layout.tsx` هنگام بازگشت اپ به foreground (وقتی متصل نیست) `startHost({ auto: true })` را صدا می‌زنند. `startHost` دستی همان مسیر را بدون شرط تنظیم/cooldown طی می‌کند.
  - `useHostStart()` جریان دستی مشترک است: بررسی/درخواست مجوز `RUN_COMMAND`، هشدار برای نبود Termux/مجوز، اجرای `startHost()`، Toast موفقیت و Alert خطای ترجمه‌شده با دکمه‌های اقدام (`باز کردن Termux`، `تنظیمات اپ`، `دریافت Termux`) و خروجی فنی redactشده. `HostStartPill` (دکمهٔ فشردهٔ «روشن کردن هاست» یا Spinner «در حال روشن کردن…») در بنر آفلاین تب عامل‌ها و نوار آفلاین چت (فقط اتصال محلی) و ردیف «روشن کردن هاست» + کلید «روشن کردن خودکار هاست» در کارت اتصال تنظیمات استفاده می‌شود.
  - **محدودیت‌های اندروید/Termux:** روشن‌کردن خودکار/دستی به همان پیش‌نیازهای `RUN_COMMAND` وابسته است (Termux نصب، `allow-external-apps=true`، مجوز `RUN_COMMAND`، و نصب‌بودن باندل هاست). اگر کاربر Termux را از تنظیمات اندروید Force stop کند، اندروید تحویل Intent تا باز کردن دوبارهٔ Termux را مسدود می‌کند؛ بستن/سوایپ Termux از Recents یا نبودن UI آن مانع نیست. اگر هاست نصب نشده باشد خطای `host_not_installed` کاربر را به «راه‌اندازی و اتصال خودکار» در صفحهٔ اتصال هدایت می‌کند. برای پایدار ماندن هاست در پس‌زمینه، wake-lock و معافیت باتری Termux توصیه می‌شود.

### ۲.۷ بررسی و نصب OpenCode (`lib/opencodeScripts.ts` + `lib/opencodeSetup.ts` + `components/OpenCodeSetup.tsx`)

- `opencodeScripts.ts` ماژول خالص (بدون وابستگی React Native/Expo) است: `buildOpenCodeDetectScript()`، `buildOpenCodeInstallScript()`، `parseOpenCodeDetection()`، `parseOpenCodeInstallOutput()` و ثابت‌های `OPENCODE_SCAN_TIMEOUT_MS=120000` و `OPENCODE_INSTALL_TIMEOUT_MS=30*60*1000`. همین builders/parsers در `apps/host/test/opencode-setup.test.ts` تست می‌شوند.
- **اسکریپت تشخیص (فقط‌خواندنی):** در bash با `PREFIX`/`HOME` امن و `PATH="$PREFIX/bin:$HOME/.bun/bin:$HOME/.local/bin:$HOME/.opencode/bin:$PATH"` اجرا می‌شود؛ `dpkg-query` وضعیت/نسخه بسته `opencode` را می‌خواند؛ نامزدها را از `command -v opencode`، باینری بسته `$PREFIX/bin/opencode`، و `find "$HOME" "$PREFIX" -xdev \( -name 'opencode' -o -name 'opencode.exe' -o -name 'opencode-*' \) \( -type f -o -type l \) -perm /111` جمع می‌کند؛ بر اساس `readlink -f` تکراری‌ها را حذف می‌کند. هر نامزد با `timeout 8` آزمون می‌شود: `--version` باید exit 0 و الگوی مرزدار `opencode v?<semver>` را داشته باشد و `--help` باید exit 0 و «OpenCode command line interface» + («Agent Client Protocol» یا خط `acp`) را داشته باشد. خروجی ANSI حذف می‌شود.
- **نشانگرها:** `OPENBOT_OPENCODE_FOUND`، `_CHECKED`، `_REJECTED`، `_PATH`، `_VERSION`، `_METHOD` (`termux-pkg` اگر realpath با باینری بسته یکی باشد، `path` اگر از `command -v` آمده باشد، وگرنه `filesystem`)، `_PKG_STATUS`، `_PKG_VERSION`، `_REJECTED_ITEM=<path>|<reason>` (تکرارشونده)، `_SCAN_DONE=1`.
- **اسکریپت نصب:** ابتدا همان اسکن را اجرا می‌کند؛ اگر معتبر بود `ALREADY=1`، `INSTALL_METHOD=<method>`، `INSTALL_OK=1` و exit 0 (بدون نصب دوباره). اگر `pkg` نبود `ERROR=pkg-not-found`. وگرنه `STEP=update` → `pkg update -y || true`، `STEP=install` → `DEBIAN_FRONTEND=noninteractive APT_LISTCHANGES_FRONTEND=none pkg install -y opencode`، `hash -r`، `STEP=verify` → اسکن دوباره؛ در صورت موفقیت `ALREADY=0`/`INSTALL_METHOD=termux-pkg`/`INSTALL_OK=1`، وگرنه `INSTALL_OK=0` با `ERROR=pkg-install-failed-exit-N` یا `verify-failed-after-install`، حداکثر ۱۲ خط `LOG` (۲۰KB آخر لاگ، بدون ANSI). اسکریپت همیشه exit 0 می‌دهد تا اپ نشانگرها را بخواند.
- `opencodeSetup.ts`: `runOpenCodeCheck()`/`runOpenCodeInstall()` آمادگی Termux/مجوز را با `checkHostSetup`/`requestTermuxPermission` بررسی و `runTermuxCommand` را با برچسب مناسب صدا می‌زنند؛ خطاها به `OpenCodeSetupError` با کدهای `termux_missing`، `termux_permission_missing`، `termux_external_apps`، `ERR_TERMUX_TIMEOUT`، خطاهای نشانگر (`pkg-not-found`، ...) نگاشت و detail با `tailLines` redact می‌شود.
- `OpenCodeSetup.tsx`: کارت در تنظیمات (بخش «OpenCode در Termux») و صفحه خوش‌آمد (زیر `AutoHostSetup`)؛ دکمه‌های «بررسی OpenCode در Termux» و «نصب خودکار OpenCode» با تأیید/مجوز، وضعیت مشغول، جعبه نتیجه (نسخه/مسیر/روش/بسته/شمارش بررسی و ردشده + فهرست دلایل ردشده ترجمه‌شده)، جعبه خطا با دستورهای رفع `allow-external-apps`، و فهرست همیشه‌نمایان سه روش آزمایش‌شده با دکمه کپی و یادآوری کارنکردن `curl`/npm/bun روی Termux. در Expo Go پیام «فقط در نسخه نصب‌شده اندروید» نمایش می‌دهد.

---

## ۳. هاست (`apps/host`)

### ۳.۱ ماژول‌ها

| فایل | مسئولیت |
|---|---|
| `cli.ts` | CLI `openbot-host`: `start` (daemon + لاگ + pid + QR)، `serve`، `stop`، `restart`، `status`، `logs`، `pair`، `token [rotate]`، `doctor` (از جمله بررسی هویت OpenCode با `resolveOpenCodeCli` روی همه ورودی‌های `PATH`)، `uninstall` |
| `config.ts` | مسیرهای داده/workspace/لاگ/pid، ساخت و اعتبارسنجی `host.json` (پورت، توکن ۲۵۶ بیتی base64url، نام، hostId)، نوشتن اتمیک با مجوز `0600` |
| `db.ts` | `bun:sqlite`، PRAGMAها (`WAL`, `foreign_keys`, `busy_timeout`, `synchronous=NORMAL`) و مهاجرت‌های نسخه‌دار با `user_version` (نسخه ۲: `messages.pinned_at` + ایندکس) |
| `store.ts` | CRUD عامل/نشست/پیام/part/تأییدیه/صف/رویداد/تنظیمات، snapshot و تغییر idempotent سنجاق‌ها (`listPinnedMessages`/`setMessagePinned`)، جست‌وجوی پیام‌ها (`searchMessages` با `LIKE` نرمال‌شده روی partهای `text` و cursor `rowid`) + بازیابی کارهای نیمه‌تمام (`recoverInterrupted`) |
| `search.ts` | ساخت عبارت SQL نرمال‌سازی متن (هم‌ارز `normalizeSearchText` در contracts) و `escapeLikePattern`/`buildSearchLikePattern` برای جست‌وجوی literal |
| `events.ts` | `EventBus`: نوشتن رویداد با `seq` افزایشی و انتشار به مشترک‌ها |
| `runtime.ts` | `HostEngine`: صف FIFO هر عامل، سقف هم‌زمانی، turn، ترجمه رویدادهای ACP به part/رویداد، تأییدیه‌ها، توقف/لغو، retry (شامل پاک‌کردن سنجاق و انتشار snapshot)، حذف عامل، بازیابی پس از crash |
| `acp/client.ts` | `AcpClient`: JSON-RPC 2.0 روی stdio (newline-delimited)، درخواست/پاسخ با timeout، handler برای درخواست‌های ورودی (permission)، مدیریت خروج پروسه |
| `acp/opencode.ts` | `OpencodeProvider`: اعتبارسنجی هویت OpenCode (`inspectOpenCodeCli`: `--version` با نشانه OpenCode+semver و `--help` با نشانه‌های CLI/ACP)، `resolveOpenCodeCli` برای پیمایش همه ورودی‌های `PATH` و رد کردن نامزدهای هم‌نام/خراب، `initialize`، `session/new`/`session/load`، `session/prompt`، `session/cancel`، اعمال مدل/Effort/حالت، نوشتن `opencode.json` مدیریت‌شده در workspace برای سیاست تأیید، کشف مدل‌ها، ترجمه `session/update` |
| `files.ts` | resolve امن مسیر داخل workspace (رد `..`، مسیر مطلق، symlink خارج از ریشه)، لیست/خواندن/نوشتن متن/ذخیره آپلود/حذف |
| `auth.ts` | مقایسه constant-time توکن، `AuthThrottle` برای تلاش‌های ناموفق (۳۰ خطا در ۶۰ ثانیه → بلاک ۳۰ ثانیه) |
| `logger.ts` | لاگ ساخت‌یافته با redact توکن/secret/query params حساس |
| `server.ts` | `Bun.serve`: مسیرهای REST (شامل `GET/POST /v1/agents/:id/pins` و `GET /v1/agents/:id/messages/search`)، ارتقای WebSocket `/v1/ws`، CORS، مدیریت خطا، همگام‌سازی همگام‌نماهای recovery |

### ۳.۲ چرخه عمر هاست

- `openbot-host start` یک پروسه فرزند `serve --daemon` با `stdin=ignore` و stdout/stderr به `host.log` اجرا می‌کند (با `termux-wake-lock` در صورت وجود)، pid را در `host.pid` می‌نویسد و تا ۸ ثانیه `/v1/health` را poll می‌کند، سپس URI و QR اتصال را چاپ می‌کند. لاگ بزرگ‌تر از ۲MB به `host.log.1` می‌چرخد.
- `serve` در شروع: باز کردن DB و مهاجرت، `createHost`، گوش دادن روی `127.0.0.1`، سپس `engine.resumePending()`.
- سیگنال‌های `SIGINT`/`SIGTERM`: `host.stop()` (بستن WSها، kill پروسه‌های ACP، بستن DB) و حذف pid file.
- `uninstall`: توقف هاست، حذف wrapper فقط اگر نشانگر `Openbot Mobile host wrapper` داشته باشد؛ داده‌ها با `--purge` و workspaceها با `--purge-workspaces` حذف می‌شوند.

### ۳.۳ اجرای یک Turn

1. `POST /v1/agents/:id/messages` با `clientMessageId` اجباری. اگر پیام با همان `clientMessageId` برای آن عامل وجود داشته باشد، همان پیام با `duplicate: true` و وضعیت ۲۰۰ برمی‌گردد. در غیر این صورت پیام کاربر (`status: 'queued'`)، پیام‌های پیوست (parts از نوع `file`) و آیتم صف ساخته می‌شوند و رویدادهای `message.created`/`queue.updated` منتشر می‌شوند.
2. `HostEngine.pump(agentId)`: اگر turn فعال نباشد و سقف هم‌زمانی جهانی (`OPENBOT_MAX_CONCURRENT_TURNS`، پیش‌فرض ۲) پر نباشد، اولین آیتم `queued` را برمی‌دارد (`running`)، پیام کاربر را `sent` می‌کند و پیام دستیار (`streaming`) می‌سازد.
3. `OpencodeProvider` ابتدا با `resolveOpenCodeCli` همه ورودی‌های `PATH` را برای یافتن باینری معتبر OpenCode می‌گردد و فقط مسیر تأییدشده را اجرا می‌کند؛ سپس پروسه `opencode acp` را در workspace عامل با محیط تمیز اجرا می‌کند (متغیرهای `OPENBOT_*` حذف می‌شوند)، `initialize` و سپس `session/load` (نشست ذخیره‌شده) یا `session/new` را صدا می‌زند. دستورالعمل عامل به‌صورت بخش سیستمی/پرامپت اولیه نشست اعمال می‌شود؛ پیکربندی مدل/Effort/حالت روی نشست اعمال می‌گردد.
4. `session/prompt` ارسال می‌شود. اعلان‌های `session/update` (متن، thinking، tool_call، tool_call_update، usage) به partها و رویدادهای `part.created`/`part.updated`/`message.delta` ترجمه می‌شوند. `message.delta` فقط برای استریم متن/thinking است و reducer اپ همان را به part اضافه می‌کند.
5. درخواست `session/request_permission` از سمت agent:
   - در حالت `auto` یا وقتی سیاست خودکار workspace اجازه می‌دهد، بدون دخالت کاربر پاسخ داده می‌شود.
   - در حالت `ask`، یک ردیف `approvals` با وضعیت `pending` ساخته و رویداد `approval.requested` منتشر می‌شود؛ پاسخ به `session/prompt` تا تصمیم کاربر معلق می‌ماند. `POST /v1/approvals/:id` با `allow_once` | `allow_always` | `deny` پاسخ ACP را می‌فرستد و `approval.resolved` منتشر می‌کند. `allow_always` سیاست workspace را برای آن ابزار/الگو به‌روز می‌کند.
   - تغییر `approvalMode` به `auto` هنگام turn فعال، تأییدیه‌های pending را `allow_once` می‌کند.
6. پایان turn: پیام کاربر به `completed`/`failed`/`cancelled`، پیام دستیار به `completed`/`failed`/`cancelled` (با usage در صورت وجود) به‌روزرسانی می‌شود؛ آیتم صف `done`/`failed`/`cancelled`؛ رویدادهای `message.completed`/`message.updated`/`queue.updated`/`agent.status` منتشر و `pump` برای آیتم بعدی صدا زده می‌شود.
7. تایمر idle (پیش‌فرض ۱۵ دقیقه) پروسه ACP عامل بیکار را می‌بندد؛ نشست در DB می‌ماند و در turn بعدی با `session/load` ادامه می‌یابد.

### ۳.۴ توقف، لغو و Retry

- `POST /v1/agents/:id/stop` با `{clearQueue?: boolean}`: turn فعال لغو می‌شود (`session/cancel` + علامت `cancelled`؛ در صورت عدم پاسخ در مهلت، پروسه kill می‌شود)، تأییدیه‌های pending آن `cancelled` می‌شوند، پیام دستیار `cancelled` و پیام کاربر آینه آن می‌شود. با `clearQueue=true` همه آیتم‌های `queued` هم `cancelled` می‌شوند.
- `DELETE /v1/queue/:id`: فقط آیتم `queued` را لغو می‌کند (پیام کاربر `cancelled`).
- `POST /v1/agents/:id/messages/:mid/retry`: فقط پیام کاربر با وضعیت `failed`/`cancelled`. پیام دوباره `queued` و آیتم صف جدید ساخته می‌شود؛ turn بعدی پیام دستیار جدید می‌سازد. اگر پیام سنجاق‌شده باشد، قبل از `queued` سنجاق پاک و `message-pins-changed` منتشر می‌شود تا پیام در حال جریان سنجاق‌شده نماند.
- **بازیابی پس از crash:** در شروع هاست، `recoverInterrupted()` انجام می‌شود:
  - آیتم‌های `running` → `failed` با خطای `Host restarted while processing` و پیام کاربر متناظر → `failed` با همان خطا.
  - پیام‌های دستیار `streaming` → `failed` با خطای `Host restarted while generating` + یک part از نوع `error` (اگر نبود).
  - همه تأییدیه‌های `pending` → `cancelled`.
  - رویدادهای به‌روزرسانی برای پیام‌های بازیابی‌شده منتشر می‌شوند: `HostEngine` پس از بازیابی برای هر پیام `failed` با خطای `Host restarted…` (پیام کاربرِ turn قطع‌شده و پیام دستیارِ نیمه‌کاره) رویداد `message.completed` با `seq` جدید منتشر می‌کند تا کلاینت‌ها وضعیت درست و دکمه Retry را ببینند.

### ۳.۵ آداپتور و توسعه‌پذیری

`OpencodeProvider` رابط ارائه‌دهنده را پیاده می‌کند (آماده‌سازی workspace، اجرای turn با callbackهای به‌روزرسانی/permission، لغو، کشف مدل‌ها، dispose). برای V1 (Codex/Claude) کافی است یک provider جدید با همان قرارداد اضافه و در `runtime.ts` بر اساس `agent.provider` انتخاب شود؛ در MVP فقط `opencode` پذیرفته می‌شود.

---

## ۴. بسته Contracts (`packages/contracts`)

منبع واحد حقیقت برای تایپ‌های مشترک اپ و هاست: `Agent`، `Message`، `MessagePart` (`text`/`thinking`/`tool_call`/`file`/`error`)، `Approval`، `QueueItem`، `HostEvent` و انواع رویداد، پاسخ‌های API (شامل `MessageSearchResponse`/`MessageSearchResult`)، ثابت‌ها (`MAX_UPLOAD_BYTES = 10MB`، `MAX_TEXT_FILE_BYTES = 5MB`، رنگ‌ها/ایموجی‌های عامل، `EFFORT_VALUES`، `MODE_VALUES`، `MESSAGE_SEARCH_*`) و توابع `normalizeHostUrl`، `buildPairingUri`، `parsePairingPayload`، `isTextLikeMime` و توابع جست‌وجو (`normalizeSearchQuery`/`normalizeSearchText`/`findSearchMatchRanges`/`buildSearchSnippet`) در `src/search.ts`.

---

## ۵. تصمیمات معماری و چرایی

| تصمیم | دلیل |
|---|---|
| هاست جدا از اپ در Termux | دسترسی به CLIهای بومی (OpenCode) و پروسه‌های بلندمدت بدون wrapper بومی پیچیده؛ امکان توسعه با Expo Go |
| Bun به‌جای Node | `Bun.serve` یکپارچه HTTP+WS، `bun:sqlite` داخلی، `Bun.spawn`، bundle تک‌فایلی؛ مصرف کمتر روی گوشی |
| یک پروسه ACP به‌ازای هر عامل فعال | جداسازی نشست‌ها/workspaceها و جلوگیری از پیچیدگی multiplexing؛ با idle timeout و سقف هم‌زمانی کنترل می‌شود |
| SQLite در دو طرف | هاست: منبع حقیقت؛ اپ: cache/outbox/تنظیمات برای آفلاین و شروع سریع |
| رویدادهای `seq`دار + catch-up | بازیابی شکاف پس از قطعی بدون از دست رفتن یا تکرار رویداد |
| `clientMessageId` اجباری | idempotency در ارسال مجدد/outbox و جلوگیری از پیام تکراری |
| کامپوننت‌های داخلی + Vazirmatn/Inter | کنترل کامل RTL، وزن کم، بدون وابستگی به UI Kit ناپایدار |
| راه‌اندازی خودکار هاست از داخل اپ با `RUN_COMMAND` | حذف کلون مخزن و اسکن QR برای کاربر عادی؛ استفاده از همان نصب‌کننده رسمی و بررسی SHA-256؛ ماژول بومی کوچک و محلی بدون وابستگی خارجی |
| روشن‌کردن خودکار/دستی هاست نصب‌شده از داخل اپ | کاربر برای هر بار خاموش‌شدن هاست مجبور به باز کردن Termux نیست؛ فقط اتصال‌های loopback، اسکریپت ثابت و بدون شبکه/ورودی، محدود به باندل نصب‌شده، با تنظیم قابل خاموش‌کردن و دکمهٔ دستی در بنر آفلاین/تنظیمات |
| بررسی/نصب OpenCode از داخل اپ | اسکن کامل Termux + اعتبارسنجی هویت باینری (`--version`+`--help`) و نصب فقط از بسته رسمی Termux با `pkg`؛ رد کردن هم‌نام‌ها/باینری‌های glibc-musl؛ بدون وابستگی به نصب‌کننده‌های لینوکسی روی اندروید |
| حذف QR/دوربین و وابستگی‌های بلااستفاده | کاهش شدید حجم APK (~۱۳۶MB → ~۲۳MB برای arm64) و سطح مجوزها؛ اتصال با کد اتصال/دستی کافی است |
| ABI splits + APK universal | هر معماری APK جدا و کم‌حجم می‌گیرد (`arm64-v8a`، `armeabi-v7a`، `x86`، `x86_64`)؛ `universal` برای وقتی معماری دستگاه معلوم نیست؛ همه هم‌نسخه، هم‌versionCode و هم‌امضا |
| حذف `console.*`/`debugger` و بخش عیب‌یابی در buildهای غیر `dev` | جلوگیری از نشت اطلاعات و کاهش سطح حمله در نسخه‌های عمومی؛ حفظ قابلیت عیب‌یابی در توسعه |
| config pluginهای امنیتی/امضا به‌جای ویرایش دستی `android/` | `android/` تولیدشده و gitignored است؛ prebuild در CI و EAS همان تغییرات را بازتولید می‌کند |
| GitHub Actions با امضای release (کلید vc9) | build/انتشار تکرارپذیر و خودکار بدون وابستگی به EAS؛ ارتقای مستقیم از v0.1.0؛ کلید فقط در Secrets |
