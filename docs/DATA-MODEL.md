# مدل داده — Openbot Mobile

دو پایگاه داده SQLite مستقل وجود دارد:

1. **دیتابیس هاست** (`~/.local/share/openbot-mobile/host.db`): منبع حقیقت — عامل‌ها، نشست‌ها، پیام‌ها، صف، تأییدیه‌ها، رویدادها. با `bun:sqlite` و حالت WAL.
2. **دیتابیس اپ** (`openbot-mobile.db` در فضای اپ): کش آفلاین، outbox، تنظیمات محلی، پیش‌نویس‌های Composer و وضعیت نخوانده/آخرین پیام. با `expo-sqlite` و حالت WAL.

اتصال (آدرس + توکن) در `expo-secure-store` با کلید `openbot.connection.v1` نگهداری می‌شود و در SQLite اپ ذخیره نمی‌شود.

---

## ۱. دیتابیس هاست

### PRAGMAها

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = NORMAL;
```

### مهاجرت‌ها

مهاجرت‌ها در `apps/host/src/db.ts` به‌صورت آرایه‌ای از اسکریپت‌های SQL هستند. هر مهاجرت `PRAGMA user_version` را یک واحد افزایش می‌دهد و در تراکنش اجرا می‌شود. نسخه فعلی اسکیما: **v2** (v2 ستون `messages.pinned_at` و ایندکس سنجاق را اضافه می‌کند).

### جدول `agents`

| ستون | نوع | توضیح |
|---|---|---|
| `id` | TEXT PK | `ag_<12 hex>` |
| `name` | TEXT NOT NULL | نام نمایشی |
| `emoji`, `color` | TEXT NOT NULL | آواتار |
| `description` | TEXT NOT NULL DEFAULT '' | توضیح کوتاه |
| `instructions` | TEXT NOT NULL DEFAULT '' | دستورالعمل عامل |
| `provider` | TEXT NOT NULL DEFAULT 'opencode' | شناسه ارائه‌دهنده |
| `model`, `effort`, `mode` | TEXT NULL | تنظیمات مدل/Effort/حالت |
| `approval_mode` | TEXT NOT NULL DEFAULT 'ask' | `ask` یا `auto` |
| `workspace` | TEXT NOT NULL | مسیر مطلق پوشه عامل |
| `pinned` | INTEGER (bool) | سنجاق |
| `archived` | INTEGER (bool) | آرشیو |
| `created_at`, `updated_at` | TEXT (ISO) | زمان‌ها |

### جدول `sessions`

| ستون | نوع | توضیح |
|---|---|---|
| `id` | TEXT PK | `ses_…` |
| `agent_id` | TEXT NOT NULL UNIQUE FK→agents ON DELETE CASCADE | یک نشست به‌ازای عامل |
| `provider` | TEXT NOT NULL | `opencode` |
| `provider_session_id` | TEXT NOT NULL | شناسه نشست ACP برای `session/load` |
| `cwd` | TEXT NOT NULL | پوشه کاری نشست |
| `created_at`, `last_used_at` | TEXT | زمان‌ها |

### جدول `messages`

| ستون | نوع | توضیح |
|---|---|---|
| `id` | TEXT PK | `msg_…` |
| `agent_id` | TEXT NOT NULL FK→agents ON DELETE CASCADE | |
| `session_id` | TEXT NULL | نشست ACP |
| `role` | TEXT CHECK(`user`,`assistant`,`system`) | نقش |
| `status` | TEXT | `queued` \| `sent` \| `streaming` \| `completed` \| `failed` \| `cancelled` |
| `client_message_id` | TEXT NULL | برای idempotency |
| `error` | TEXT NULL | پیام خطا |
| `usage_json` | TEXT NULL | توکن‌های مصرفی |
| `created_at`, `completed_at` | TEXT | زمان‌ها |
| `pinned_at` | TEXT NULL | زمان سنجاق؛ `NULL` یعنی سنجاق‌نشده (v2) |

ایندکس‌ها:
- `UNIQUE idx_messages_client (agent_id, client_message_id) WHERE client_message_id IS NOT NULL` — تضمین یکتایی ارسال.
- `idx_messages_agent (agent_id)`.
- `idx_messages_agent_pinned (agent_id, pinned_at) WHERE pinned_at IS NOT NULL` — فهرست سنجاق‌های هر عامل.

**قواعد سنجاق:** فقط پیام‌های `user`/`assistant` با وضعیت `completed`/`failed`/`cancelled` قابل سنجاق‌اند (در API با `isMessagePinnable` بررسی می‌شود)؛ سقف ۵۰ سنجاق برای هر عامل. متن snapshot از partهای `text` (join با newline) و در نبود متن از نام پیوست‌ها (join با `, `) ساخته، trim و به ۱۰۰۰ کاراکتر محدود می‌شود. ترتیب snapshot: `pinned_at DESC, rowid DESC`. Retry پیام کاربر سنجاق‌شده قبل از بازگشت به `queued` مقدار `pinned_at` را پاک می‌کند. حذف عامل با FK cascade پیام‌ها و در نتیجه سنجاق‌ها را حذف می‌کند؛ سنجاق‌ها جدول جداگانه ندارند.

### جدول `parts`

| ستون | نوع | توضیح |
|---|---|---|
| `id` | TEXT PK | `prt_…` |
| `message_id` | TEXT NOT NULL FK→messages ON DELETE CASCADE | |
| `idx` | INTEGER NOT NULL | ترتیب در پیام |
| `type` | TEXT | `text` \| `thinking` \| `tool_call` \| `file` \| `error` |
| `payload_json` | TEXT NOT NULL | محتوای part (متن، tool call، FileRef، خطا) |
| `created_at`, `updated_at` | TEXT | |

ایندکس: `idx_parts_message (message_id, idx)`.

### جدول `approvals`

| ستون | نوع | توضیح |
|---|---|---|
| `id` | TEXT PK | `apr_…` |
| `agent_id` | TEXT NOT NULL FK→agents ON DELETE CASCADE | |
| `message_id` | TEXT NULL | پیام دستیار مرتبط |
| `tool_call_id` | TEXT NOT NULL | شناسه tool call در ACP |
| `title`, `kind` | TEXT | عنوان و نوع ابزار |
| `detail_json` | TEXT DEFAULT '{}' | `rawInput`، `locations`، `options` |
| `status` | TEXT DEFAULT 'pending' | `pending` \| `resolved` \| `cancelled` |
| `decision` | TEXT NULL | `allow_once` \| `allow_always` \| `deny` |
| `created_at`, `resolved_at` | TEXT | |

ایندکس: `idx_approvals_agent (agent_id, status)`.

### جدول `queue`

| ستون | نوع | توضیح |
|---|---|---|
| `id` | TEXT PK | `que_…` |
| `agent_id` | TEXT NOT NULL FK→agents ON DELETE CASCADE | |
| `message_id` | TEXT NOT NULL FK→messages ON DELETE CASCADE | پیام کاربر |
| `text` | TEXT DEFAULT '' | متن (برای نمایش در صف) |
| `attachments_json` | TEXT DEFAULT '[]' | FileRefها |
| `state` | TEXT DEFAULT 'queued' | `queued` \| `running` \| `done` \| `failed` \| `cancelled` |
| `created_at`, `started_at`, `finished_at` | TEXT | |
| `error` | TEXT NULL | |

ایندکس: `idx_queue_agent (agent_id, state)`.

### جدول `events`

| ستون | نوع | توضیح |
|---|---|---|
| `seq` | INTEGER PK AUTOINCREMENT | ترتیب جهانی رویدادها |
| `type` | TEXT NOT NULL | نوع رویداد |
| `agent_id` | TEXT NULL | عامل مرتبط |
| `data_json` | TEXT NOT NULL | payload |
| `ts` | TEXT NOT NULL | زمان ISO |

### جدول `settings`

`key TEXT PRIMARY KEY, value TEXT NOT NULL` — تنظیمات سطح هاست (رزرو برای استفاده آینده).

### بازیابی پس از crash (بدون تغییر اسکیما)

هنگام شروع هاست، `store.recoverInterrupted()` اجرا می‌شود:

- `queue.state = 'running'` → `failed`، `error = 'Host restarted while processing'`؛ پیام کاربر متناظر با وضعیت `queued`/`sent` → `failed` با همان خطا.
- پیام‌های دستیار با `status = 'streaming'` → `failed`، `error = 'Host restarted while generating'` + یک part از نوع `error`.
- `approvals.status = 'pending'` → `cancelled`.

### نگهداری و پشتیبان‌گیری

- دیتابیس + فایل‌های WAL در `$OPENBOT_MOBILE_DATA` (`~/.local/share/openbot-mobile`). پشتیبان‌گیری: توقف هاست و کپی پوشه داده + پوشه `agents`.
- `host.json` (پورت، توکن، نام، hostId) با مجوز `0600` نوشته می‌شود.
- لاگ‌ها در `host.log` (چرخش در ۲MB) و `host.log.1`.

---

## ۲. دیتابیس اپ

فایل `openbot-mobile.db` (expo-sqlite). جداول:

### `kv`

`key TEXT PRIMARY KEY, value TEXT NOT NULL` — مقادیر JSON:

| کلید | محتوا |
|---|---|
| `settings.v1` | `{ language: 'fa'\|'en', theme: 'system'\|'light'\|'dark', notifications: boolean, defaultApprovalMode: 'ask'\|'auto', autoStartHost: boolean }` |
| `events.lastSeq.v1` | آخرین `seq` پردازش‌شده رویدادها (برای catch-up) |
| `composer.draft.v1:<agentId>` | پیش‌نویس Composer همان عامل: `{ version: 1, text, attachments: FileRef[], updatedAt }`؛ فقط متن/پیوست‌های آپلودشده (نه آپلودهای در حال انجام). کلید قدیمی `composer.draft:<agentId>` در اولین خواندن به این کلید مهاجرت می‌کند. پس از ارسال موفق (سرور یا صف آفلاین) حذف می‌شود، در «پاک‌کردن کش» می‌ماند و با قطع اتصال/تغییر هاست پاک می‌شود. |
| `chat.state.v1` | نقشهٔ `agentId -> { lastReadAt, lastMessage, unread: string[] }` برای بج نخوانده، پیش‌نمایش آخرین پیام و پرش به اولین پاسخ نخوانده؛ `lastMessage` خلاصهٔ یک‌خطی آخرین پیام و `unread` فهرست ارجاع پیام‌های نهایی دستیار است. با حذف عامل حذف می‌شود، در «پاک‌کردن کش» می‌ماند و با قطع اتصال/تغییر هاست پاک می‌شود. |
| سایر کلیدهای آینده | — |

### `cached_agents`

`id TEXT PRIMARY KEY, json TEXT NOT NULL` — آخرین لیست کامل عامل‌ها (شامل آرشیو‌شده‌ها؛ فیلتر در UI). با هر `refreshAgents` بازنویسی می‌شود.

### `cached_messages`

`id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, created_at TEXT NOT NULL, json TEXT NOT NULL` — حداکثر ۶۰ پیام آخر هر عامل (در `cacheMessages`) ذخیره و در بارگذاری حداکثر ۵۰ پیام اخیر خوانده می‌شود. ایندکس روی `agent_id`.

### `cached_approvals`

`id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, json TEXT NOT NULL` — کش تأییدیه‌های در انتظار/اخیر برای نمایش آفلاین.

### `cached_pins`

`agent_id TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL` — آخرین snapshot سنجاق‌های هر عامل (`PinnedMessage[]`). با هر پاسخ REST یا رویداد `message-pins-changed` بازنویسی می‌شود، هنگام باز شدن چت برای نمایش آفلاین خوانده می‌شود و با حذف عامل یا پاک‌سازی کش حذف می‌گردد.

### `outbox`

| ستون | نوع | توضیح |
|---|---|---|
| `client_message_id` | TEXT PK | شناسه یکتا (`cm_<time>_<random>`) |
| `agent_id` | TEXT NOT NULL | عامل مقصد |
| `created_at` | TEXT NOT NULL | زمان ارسال اولیه |
| `json` | TEXT NOT NULL | `OutboxItem`: `{ clientMessageId, agentId, text, attachments: FileRef[], createdAt, state: 'pending'\|'sending', error? }` |

رفتار outbox:
- پیام آفلاین به‌صورت `pending` ذخیره و به‌صورت پیام محلی `local:<clientMessageId>` با وضعیت `pending` نمایش داده می‌شود.
- `flushOutbox()` موارد `pending` را به ترتیب `created_at` می‌فرستد؛ در حین ارسال `sending` می‌شوند تا ارسال هم‌زمان رخ ندهد؛ پس از موفقیت حذف می‌شوند و پیام محلی با پاسخ سرور جایگزین می‌شود. خطای شبکه‌ای → برگشت به `pending` با `error`؛ خطای دائمی (مثلاً 404/409) → پیام با خطا علامت می‌خورد و از outbox خارج می‌شود.
- `clientMessageId` باعث می‌شود اگر پاسخ سرور گم شود و ارسال تکرار شود، سرور پیام تکراری نسازد (`duplicate: true`).
- پیام‌های local قابل حذف/retry دستی هستند (`retryLocalMessage`: دوباره `pending` و flush).

### پاک‌سازی کش

`clearAllCache()` (تنظیمات → امنیت و داده‌ها → پاک‌کردن کش) جداول کش/outbox (شامل `cached_pins`) را خالی می‌کند و state استور `data` را reset می‌کند؛ اتصال و تنظیمات حفظ می‌شوند.

---

## ۳. فایل‌های workspace

```text
$OPENBOT_MOBILE_WORKSPACES/            # پیش‌فرض ~/Openbot_mobile/agents
  <workspaceName>/                     # پیش‌فرض = id عامل (ag_…)
    opencode.json                      # پیکربندی مدیریت‌شده توسط هاست (سیاست permission)
    uploads/                           # پیوست‌های آپلودشده از اپ
    …                                  # فایل‌های ساخته‌شده توسط عامل/کاربر
```

- مسیرها همیشه نسبت به ریشه workspace نرمال و بررسی می‌شوند؛ هر مسیر خارج از ریشه (مطلق، `..`، symlink) رد می‌شود.
- حذف عامل به‌صورت پیش‌فرض فایل‌ها را نگه می‌دارد؛ `?deleteFiles=1` پوشه را حذف می‌کند.
- `workspaceName` فقط در ساخت عامل قابل تعیین است و در ویرایش تغییرناپذیر است.
- سقف‌ها: آپلود ۱۰MB، نوشتن متن ۵MB، خواندن خام فایل ۲۵MB.

---

## ۴. قراردادهای داده مشترک (`packages/contracts`)

- `FileRef`: `{ path, name, mime, size? }` — `path` نسبی به workspace.
- `MessagePart` discriminated union با `type`: `text` (`text`)، `thinking` (`text`)، `tool_call` (`toolCallId`, `title`, `kind`, `status`, `input`, `output`, `locations`)، `file` (FileRef)، `error` (`message`).
- `MessageUsage`: `{ inputTokens?, outputTokens?, totalTokens?, cost? }` (اختیاری).
- `Message.pinned: boolean` و `Message.pinnedAt: string | null` — آینهٔ `messages.pinned_at` در snapshotهای REST/WS.
- `PinnedMessage`: `{ messageId, author: 'user' | 'assistant', text, createdAt, pinnedAt }`؛ `PinnedMessagesResponse`: `{ agentId, pins }`؛ `SetMessagePinnedInput`: `{ messageId, pinned }`.
- `MESSAGE_PINS_LIMIT = 50`، `MESSAGE_PINS_LIST_LIMIT = 200`، `MESSAGE_PIN_TEXT_LIMIT = 1000`.
- `MessageSearchResult`: `{ messageId, author: 'user' | 'assistant', snippet, createdAt }`؛ `MessageSearchResponse`: `{ agentId, query, results, hasMore, nextCursor }`؛ `SearchMatchRange`: `{ start, end }` (اندیس‌های UTF-16 در متن اصلی).
- `MESSAGE_SEARCH_QUERY_MAX = 200`، `MESSAGE_SEARCH_DEFAULT_LIMIT = 25`، `MESSAGE_SEARCH_LIMIT_MAX = 50`، `MESSAGE_SEARCH_SNIPPET_LENGTH = 300`، `MESSAGE_SEARCH_SNIPPET_CONTEXT = 60`.
- `SEARCH_CHAR_REPLACEMENTS`: نگاشت یک‌به‌یک حروف عربی/فارسی (`ي`/`ى`→`ی`، `ك`→`ک`، `ة`→`ه`، `أ`/`إ`/`آ`→`ا`)؛ `normalizeSearchQuery`/`normalizeSearchText`/`normalizeSearchWithMap`/`findSearchMatchRanges`/`buildSearchSnippet` در `packages/contracts/src/search.ts`.
- جست‌وجوی پیام در هاست با `LIKE ... ESCAPE '\'` روی عبارت نرمال‌شدهٔ `json_extract(payload_json, '$.text')` برای partهای `text` پیام‌های نهایی کاربر/دستیار همان عامل انجام می‌شود؛ جدول/ستون/ایندکس جدیدی لازم نیست و اسکیما همچنان **v2** است. متن نرمال‌شده در SQL هم‌ارز `normalizeSearchText` است (حروف عربی/فارسی، فاصله/تب/خط جدید و فشرده‌سازی فاصله‌ها) و حساسیت ASCII به بزرگی/کوچکی را خود `LIKE` اعمال می‌کند.
- `HostEvent<T>`: `{ seq?, type, agentId?, data, ts? }`؛ رویداد `message-pins-changed` دادهٔ `PinnedMessagesResponse` دارد.
- `ApprovalDecision`: `allow_once` | `allow_always` | `deny`.
- `AgentStatus`: `idle` | `queued` | `running` | `waiting_approval` | `error`.
