# پروتکل ارتباطی — Openbot Mobile Host API v1

- **پایه:** `http://127.0.0.1:4780` (قابل تنظیم با `--port` یا `OPENBOT_MOBILE_PORT` در زمان اجرا/نصب)
- **فرمت:** JSON (UTF-8)؛ به‌جز دریافت محتوای فایل که بایت خام برمی‌گرداند
- **احراز هویت:** هدر `Authorization: Bearer <token>` برای همه مسیرها به‌جز `/v1/health`. برای WebSocket و دانلود فایل، `?token=<token>` هم پذیرفته می‌شود.
- **نسخه API:** `apiVersion = 1` (در `/v1/health` و `/v1/info`)
- **CORS:** `access-control-allow-origin: *`، متدهای `GET,POST,PUT,PATCH,DELETE,OPTIONS`، هدرهای `Authorization,Content-Type,X-File-Name` (برای سازگاری با کلاینت‌های وب/ابزارها؛ احراز هویت همیشه با توکن است)
- **قالب خطا:**

```json
{ "error": { "code": "not_found", "message": "Agent not found" } }
```

کدهای رایج: `bad_request`، `invalid_body`، `unauthorized` (401)، `rate_limited` (429 + هدر `retry-after`)، `not_found` (404)، `conflict` (409)، `workspace_taken` (409)، `workspace_cannot_be_changed`، `unsupported_provider`، `too_large` (413)، `path_forbidden` / `path_invalid`، `agent_error` (502)، `timeout` (502/504)، `internal_error` (500).

محدودیت نرخ: پس از ۳۰ تلاش ناموفق احراز هویت در ۶۰ ثانیه از یک IP، به مدت ۳۰ ثانیه پاسخ `429` برمی‌گردد (IP = آدرس اتصال؛ روی loopback عملاً یک کلاینت).

---

## ۱. سلامت و اطلاعات

### `GET /v1/health` (بدون توکن)

```json
{ "ok": true, "name": "Openbot Mobile Host", "version": "0.2.2", "apiVersion": 1, "time": "2026-12-16T18:00:00.000Z" }
```

### `GET /v1/info`

```json
{
  "hostId": "host_ab12cd34ef56",
  "name": "Openbot Mobile Host",
  "version": "0.2.2",
  "apiVersion": 1,
  "provider": {
    "id": "opencode",
    "name": "OpenCode",
    "available": true,
    "version": "2.5.1",
    "command": "opencode",
    "error": "optional message when unavailable"
  },
  "limits": { "maxUploadBytes": 10485760, "maxConcurrentTurns": 2 }
}
```

---

## ۲. عامل‌ها

### `GET /v1/agents?includeArchived=1`

پاسخ: `{ "agents": Agent[] }`؛ پیش‌فرض فقط عامل‌های غیرآرشیو.

### `POST /v1/agents`

ورودی (`CreateAgentInput`):

| فیلد | نوع | توضیح |
|---|---|---|
| `name` | string (الزامی) | ۱ تا ۸۰ کاراکتر |
| `emoji` | string | پیش‌فرض `🤖` (باید در `AGENT_EMOJIS` باشد) |
| `color` | string | پیش‌فرض `#6D5DF6` (باید در `AGENT_COLORS` باشد) |
| `description` | string | حداکثر ۵۰۰ کاراکتر |
| `instructions` | string | حداکثر ۲۰٬۰۰۰ کاراکتر |
| `provider` | `"opencode"` | پیش‌فرض `opencode`؛ مقدار دیگر → `unsupported_provider` |
| `model` | string \| null | شناسه مدل (مثلاً `opencode/deepseek-v4.1-flash-free`)؛ null = پیش‌فرض |
| `effort` | `"low" \| "high" \| "max"` \| null | پیش‌فرض/خودکار = null |
| `mode` | `"build" \| "plan"` \| null | حالت عامل |
| `approvalMode` | `"ask" \| "auto"` | پیش‌فرض `ask` |
| `pinned` | boolean | پیش‌فرض false |
| `workspaceName` | string | اختیاری، `^[A-Za-z0-9._-]{1,48}$`؛ پیش‌فرض = `id` عامل؛ workspace در `$OPENBOT_MOBILE_WORKSPACES/<workspaceName>` ساخته می‌شود |

پاسخ `201`: `{ "agent": Agent }`

```json
{
  "id": "ag_1a2b3c4d5e6f",
  "name": "دستیار کد",
  "emoji": "🤖",
  "color": "#6D5DF6",
  "description": "",
  "instructions": "…",
  "provider": "opencode",
  "model": null,
  "effort": null,
  "mode": null,
  "approvalMode": "ask",
  "workspace": "/data/data/com.termux/files/home/Openbot_mobile/agents/ag_1a2b3c4d5e6f",
  "workspaceName": "ag_1a2b3c4d5e6f",
  "pinned": false,
  "archived": false,
  "createdAt": "2026-12-16T18:00:00.000Z",
  "updatedAt": "2026-12-16T18:00:00.000Z"
}
```

### `GET /v1/agents/:id` → `{ "agent": Agent }`

### `PATCH /v1/agents/:id`

هر زیرمجموعه‌ای از `name, emoji, color, description, instructions, model, effort, mode, approvalMode, pinned, archived`. تغییر `workspaceName` یا `provider` مجاز نیست (`workspaceName cannot be changed`). تغییر `approvalMode` سیاست workspace را بازنویسی می‌کند (در `ask`→`auto` تأییدیه‌های pending آزاد می‌شوند)؛ تغییر `model/effort/mode` روی نشست فعال اعمال می‌شود.

پاسخ: `{ "agent": Agent }`

### `DELETE /v1/agents/:id?deleteFiles=1`

عامل، پیام‌ها، نشست، صف و تأییدیه‌ها حذف می‌شوند؛ turn فعال لغو و پروسه ACP بسته می‌شود. با `deleteFiles=1` (یا `true`) پوشه workspace هم حذف می‌شود؛ در غیر این صورت فایل‌ها روی دیسک می‌مانند. پاسخ: `{ "ok": true }`.

---

## ۳. پیام‌ها، صف و توقف

### `GET /v1/agents/:id/messages?limit=50&before=<rowId>`

- `limit`: ۱ تا ۲۰۰ (پیش‌فرض ۵۰)
- `before`: cursor عددی برگشتی `nextCursor` برای صفحه قدیمی‌تر

پاسخ:

```json
{
  "messages": [Message],
  "hasMore": true,
  "nextCursor": "1234"
}
```

پیام‌ها به ترتیب قدیمی→جدید برگردانده می‌شوند و هر کدام `parts` مرتب‌شده دارند.

```json
{
  "id": "msg_…",
  "agentId": "ag_…",
  "sessionId": "ses_…",
  "role": "assistant",
  "status": "completed",
  "clientMessageId": null,
  "error": null,
  "usage": { "inputTokens": 120, "outputTokens": 340 },
  "createdAt": "2026-12-16T18:00:01.000Z",
  "completedAt": "2026-12-16T18:00:09.000Z",
  "pinned": false,
  "pinnedAt": null,
  "parts": [
    { "id": "prt_…", "messageId": "msg_…", "idx": 0, "type": "text", "text": "سلام!", "createdAt": "…", "updatedAt": "…" },
    { "id": "prt_…", "idx": 1, "type": "thinking", "text": "…" },
    { "id": "prt_…", "idx": 2, "type": "tool_call", "toolCallId": "…", "title": "bash", "kind": "execute", "status": "completed", "input": {}, "output": "…", "locations": [] },
    { "id": "prt_…", "idx": 3, "type": "file", "path": "uploads/a.png", "name": "a.png", "mime": "image/png", "size": 1234 },
    { "id": "prt_…", "idx": 4, "type": "error", "message": "…" }
  ]
}
```

**وضعیت پیام‌ها:** `queued` → `sent` (پیام کاربر هنگام اجرای turn) → `completed` | `failed` | `cancelled`؛ پیام دستیار: `streaming` → `completed` | `failed` | `cancelled`. وضعیت پیام کاربر آینه نتیجه turn است.

### `GET /v1/agents/:id/messages/search?q=<query>&limit=25&before=<rowId>`

جست‌وجوی متنی در پیام‌های کاربر و دستیارِ نهایی (`completed`/`failed`/`cancelled`) یک عامل. جست‌وجو فقط در partهای `text` انجام می‌شود (thinking، پیام‌های سیستمی، پیام‌های در حال جریان و پیام‌های محلی `local:` شامل نمی‌شوند). نتیجه‌ها از جدیدترین به قدیمی‌ترین برگردانده می‌شوند و این endpoint هیچ رویداد WS یا تغییری در دیتابیس ایجاد نمی‌کند.

- `q`: الزامی؛ پس از trim حداکثر ۲۰۰ کاراکتر (`MESSAGE_SEARCH_QUERY_MAX`). جست‌وجو literal و substring است، نه regex؛ حروف ASCII بدون حساسیت به بزرگی/کوچکی و حروف عربی/فارسی هم‌ارز (`ي`/`ى`→`ی`، `ك`→`ک`، `ة`→`ه`، `أ`/`إ`/`آ`→`ا`) یکسان تطبیق داده می‌شوند و فاصله‌ها/خطوط جدید متوالی به یک فاصله تبدیل می‌شوند. `%`، `_` و `\` در query به‌صورت literal جست‌وجو می‌شوند.
- `limit`: ۱ تا ۵۰ (پیش‌فرض ۲۵، `MESSAGE_SEARCH_DEFAULT_LIMIT`/`MESSAGE_SEARCH_LIMIT_MAX`)؛ مقادیر خارج از بازه به نزدیک‌ترین مرز محدود می‌شوند.
- `before`: cursor عددی برگشتی `nextCursor` برای صفحه قدیمی‌تر (`rowid < before`).
- پاسخ `200` با `MessageSearchResponse`:

```json
{
  "agentId": "ag_…",
  "query": "سلام یار",
  "results": [
    {
      "messageId": "msg_…",
      "author": "user",
      "snippet": "…متن کوتاه‌شدهٔ پیام حول اولین تطبیق…",
      "createdAt": "2026-12-16T18:00:01.000Z"
    }
  ],
  "hasMore": true,
  "nextCursor": "1234"
}
```

- `query` همان query نرمال‌شده‌ای است که برای تطبیق استفاده شده؛ `author` یکی از `user` یا `assistant` است.
- `snippet`: متن partهای `text` (با `\n` بین partها)، حداکثر ۳۰۰ کاراکتر (`MESSAGE_SEARCH_SNIPPET_LENGTH`) با پنجره‌ای حول اولین تطبیق، `…` در ابتدا/انتها در صورت برش، و بدون شکستن surrogate pair (ایموجی).
- خطاها: `400 invalid_body` برای `q` خالی/فقط فاصله/بیش از ۲۰۰ کاراکتر یا `before` نامعتبر؛ `404 not_found` برای عامل ناموجود؛ `401` بدون توکن معتبر.

### `POST /v1/agents/:id/messages`

ورودی:

```json
{
  "clientMessageId": "cm_172…_abcd",
  "text": "متن پیام",
  "attachments": [{ "path": "uploads/a.png", "name": "a.png", "mime": "image/png", "size": 1234 }]
}
```

- `clientMessageId` الزامی (حداکثر ۱۲۰ کاراکتر)؛ برای idempotency.
- `text` و/یا `attachments` باید وجود داشته باشند (پیام خالی مجاز نیست).
- پاسخ: `202` با `{ "message": Message, "queued": true, "duplicate": false }`.
- اگر همان `(agentId, clientMessageId)` قبلاً ثبت شده باشد: `200` با `{ "message": <existing>, "queued": false, "duplicate": true }` و هیچ turn جدیدی ساخته نمی‌شود.
- پیام فوراً در صف قرار می‌گیرد؛ اگر turn فعالی نباشد و سقف هم‌زمانی اجازه دهد، همان لحظه شروع می‌شود.

### `POST /v1/agents/:id/messages/:mid/retry`

فقط برای پیام‌های **کاربر** با وضعیت `failed` یا `cancelled` (در غیر این صورت `409 conflict`). همان پیام کاربر دوباره `queued` و وارد صف می‌شود؛ turn بعدی یک پیام دستیار جدید می‌سازد. اگر پیام سنجاق شده باشد، سنجاق آن پاک می‌شود و رویداد `message-pins-changed` منتشر می‌گردد. پاسخ: `202` با `SendMessageResponse`.

### `GET /v1/agents/:id/pins`

Snapshot سنجاق‌های عامل، مرتب‌شده از جدیدترین سنجاق به قدیمی‌ترین:

```json
{
  "agentId": "ag_…",
  "pins": [
    {
      "messageId": "msg_…",
      "author": "user",
      "text": "متن کوتاه‌شدهٔ پیام",
      "createdAt": "2026-12-16T18:00:01.000Z",
      "pinnedAt": "2026-12-22T09:30:00.000Z"
    }
  ]
}
```

- `author`: `user` یا `assistant` (پیام سیستمی سنجاق نمی‌شود).
- `text`: متن partهای `text` با newline، یا در نبود متن، نام پیوست‌ها با `, `؛ trim و حداکثر ۱۰۰۰ کاراکتر.
- حداکثر ۲۰۰ مورد در snapshot (`MESSAGE_PINS_LIST_LIMIT`)، هرچند سقف واقعی هر عامل ۵۰ سنجاق است.

### `POST /v1/agents/:id/pins`

ورودی:

```json
{ "messageId": "msg_…", "pinned": true }
```

- سنجاق/برداشتن سنجاق idempotent است؛ تکرار همان وضعیت، `200` با همان snapshot برمی‌گرداند و رویداد جدیدی منتشر نمی‌کند.
- فقط پیام‌های `user`/`assistant` با وضعیت `completed`، `failed` یا `cancelled` قابل سنجاق‌اند. پیام ناموجود، متعلق به عامل دیگر، سیستمی یا در حال جریان (`queued`/`sent`/`streaming`) → `404 not_found`.
- سقف ۵۰ سنجاق برای هر عامل (`MESSAGE_PINS_LIMIT`)؛ سنجاق جدید در حالت پر بودن → `409` با کد `limit`.
- برداشتن سنجاقِ ناموجود موفق است و snapshot فعلی را برمی‌گرداند.
- پاسخ موفق: `200` با `PinnedMessagesResponse` (همان شکل `GET`). فقط وقتی وضعیت واقعاً تغییر کند، رویداد `message-pins-changed` با snapshot کامل منتشر می‌شود.

### `POST /v1/agents/:id/stop`

ورودی: `{ "clearQueue": false }` (اختیاری). turn فعال (در صورت وجود) لغو می‌شود، تأییدیه‌های pending آن `cancelled` می‌شوند و در صورت `clearQueue: true` آیتم‌های `queued` هم لغو می‌گردند. پاسخ: `{ "ok": true, "stopped": boolean, "cleared": number, "cancelledQueueIds": string[] }`.

### `GET /v1/agents/:id/queue`

فقط آیتم‌های با وضعیت `queued` (به ترتیب FIFO): `{ "items": QueueItem[] }`.

### `DELETE /v1/queue/:id`

لغو یک آیتم `queued` (پیام کاربر متناظر `cancelled` می‌شود). برای آیتم غیر `queued` → `409 conflict`. پاسخ: `{ "ok": true }`.

---

## ۴. تأییدیه‌ها

### `GET /v1/approvals?status=pending&agentId=<id>`

- `status`: `pending` (پیش‌فرض) | `resolved` | `cancelled` | `all`
- پاسخ: `{ "approvals": Approval[] }`

```json
{
  "id": "apr_…",
  "agentId": "ag_…",
  "messageId": "msg_…",
  "toolCallId": "call_…",
  "title": "اجازه اجرای دستور bash",
  "kind": "execute",
  "detail": {
    "rawInput": { "command": "ls -la" },
    "locations": [{ "path": "/…/workspace" }],
    "options": [{ "optionId": "allow_once", "kind": "allow_once", "name": "Allow once" }]
  },
  "status": "pending",
  "decision": null,
  "createdAt": "…",
  "resolvedAt": null
}
```

### `POST /v1/approvals/:id`

ورودی: `{ "decision": "allow_once" | "allow_always" | "deny" }`. تصمیم به agent می‌رسد، ردیف `resolved` می‌شود و پاسخ `{ "approval": Approval }` برمی‌گردد. اگر تأییدیه قبلاً حل شده باشد یا turn تمام شده باشد → `409`/`404` (approval not pending). `allow_always` سیاست workspace را برای آن ابزار/الگو به‌روز می‌کند.

---

## ۵. مدل‌های OpenCode

### `GET /v1/providers/opencode/models?refresh=1`

کشف مدل‌ها با اجرای پروسه کوتاه `opencode` (کش شده؛ `refresh=1` کش را دور می‌زند).

```json
{
  "provider": "opencode",
  "available": true,
  "error": "optional",
  "models": [{ "value": "opencode/deepseek-v4.1-flash-free", "name": "DeepSeek V4.1 Flash Free" }],
  "efforts": ["low", "high", "max", "default"],
  "modes": ["build", "plan"],
  "defaultModel": "opencode/deepseek-v4.1-flash-free",
  "defaultEffort": null,
  "defaultMode": null
}
```

---

## ۶. فایل‌ها

همه مسیرها نسبی به ریشه workspace عامل هستند؛ مسیرهای مطلق، `..` و symlinkهای خارج از ریشه رد می‌شوند (`path_forbidden` / `path_invalid`).

### `GET /v1/agents/:id/files?path=<dir>`

`path` اختیاری (پیش‌فرض ریشه). پاسخ:

```json
{
  "path": "",
  "entries": [
    { "name": "uploads", "path": "uploads", "type": "dir", "size": 4096, "mtime": 1765900000000 },
    { "name": "notes.md", "path": "notes.md", "type": "file", "size": 123, "mtime": 1765900000000 }
  ]
}
```

### `GET /v1/agents/:id/files/content?path=<file>&download=1`

بایت خام فایل با `content-type` حدسی از پسوند، `content-disposition` (`inline` یا `attachment` با `download=1`)، `cache-control: no-store` و `x-content-type-options: nosniff`. سقف خواندن فایل ۲۵ مگابایت (`MAX_FILE_READ_BYTES`) و سقف نوشتن متن ۵ مگابایت (`MAX_TEXT_FILE_BYTES`) است؛ فایل بزرگ‌تر → `413 too_large`.

### `PUT /v1/agents/:id/files/content`

ورودی: `{ "path": "notes.md", "content": "…" }` (متن UTF-8؛ حداکثر ۵ مگابایت). پوشه‌های والد ساخته می‌شوند. پاسخ:

```json
{ "file": { "path": "notes.md", "name": "notes.md", "size": 123, "mtime": 1765900000000 } }
```

### `POST /v1/agents/:id/files/upload?path=<dir>&name=<name>`

- بدنه می‌تواند `multipart/form-data` با فیلد `file` و فیلد اختیاری `path` (پوشه مقصد) باشد، یا بایت خام با هدر `content-type` و `X-File-Name`/`?name=`.
- پوشه مقصد پیش‌فرض: `uploads` (اپ همیشه `path=uploads` می‌فرستد؛ می‌توان پوشه دیگری داد).
- حداکثر حجم: ۱۰ مگابایت (`MAX_UPLOAD_BYTES`) → `413 too_large`.
- پاسخ `201`: `{ "file": { "path": "uploads/a.png", "name": "a.png", "mime": "image/png", "size": 1234 } }`

### `DELETE /v1/agents/:id/files?path=<path>`

حذف فایل یا پوشه (بازگشتی، با بررسی امن مسیر). پاسخ: `{ "ok": true }`.

---

## ۷. رویدادها و WebSocket

### اتصال `GET /v1/ws` (WebSocket upgrade)

- توکن از هدر `Authorization: Bearer` یا کوئری `?token=` (اپ از کوئری استفاده می‌کند).
- بلافاصله پس از اتصال، رویداد گذرای `hello` ارسال می‌شود (بدون `seq`):

```json
{ "type": "hello", "data": { "hostId": "host_…", "name": "Openbot Mobile Host", "version": "0.2.2", "apiVersion": 1, "serverTime": "…" } }
```

- بلافاصله پس از `hello`، سرور برای همه عامل‌ها یک رویداد `agent.status` با `seq` جدید (وضعیت فعلی و `activeMessageId`) منتشر می‌کند تا کلاینت تازه‌وصل یا پس از ری‌استارت هاست، وضعیت کهنه نداشته باشد.
- heartbeat: کلاینت `{ "type": "ping" }` می‌فرستد → سرور `{ "type": "pong" }` برمی‌گرداند (بدون `seq`).
- `idleTimeout` سوکت ۱۸۰ ثانیه و `maxPayloadLength` ۱ مگابایت است.

### `GET /v1/events?since=<seq>&limit=200`

برای catch-up: `{ "events": HostEvent[], "lastSeq": number }`؛ رویدادهای با `seq > since` به ترتیب صعودی (حداکثر `limit` تا ۱۰۰۰). لاگ رویداد در دیتابیس نگه داشته می‌شود.

### شکل رویداد

```json
{ "seq": 42, "type": "part.updated", "agentId": "ag_…", "data": { "messageId": "msg_…", "part": { … } }, "ts": "2026-12-16T18:00:05.000Z" }
```

رویدادهای پایدار `seq` جهانی و صعودی دارند (AUTOINCREMENT در جدول `events`). کلاینت باید:
- `seq <= lastSeq` را نادیده بگیرد (تکرار پس از catch-up).
- `seq > lastSeq + 1` را نشانه شکاف بداند و `/v1/events?since=lastSeq` را صدا بزند و رویدادهای زنده دریافتی را تا پایان catch-up بافر کند.

### انواع رویدادها

| type | data | توضیح |
|---|---|---|
| `hello` | `{hostId,name,version,apiVersion,serverTime}` | گذرا، بدون seq |
| `agent.created` | `{ agent }` | عامل جدید |
| `agent.updated` | `{ agent }` | ویرایش/سنجاق/آرشیو/تغییر مدل |
| `agent.deleted` | `{ id, deleteFiles }` | حذف عامل |
| `agent.status` | `{ status, activeMessageId? }` | `idle \| queued \| running \| waiting_approval \| error` (در هر اتصال WebSocket برای همه عامل‌ها snapshot هم منتشر می‌شود) |
| `message.created` | `{ message }` | پیام جدید (کاربر یا دستیار) |
| `message.updated` | `{ message }` | تغییر وضعیت/فیلدهای پیام |
| `message.completed` | `{ message }` | پایان پیام دستیار (completed/failed/cancelled) |
| `message-pins-changed` | `{ agentId, pins }` | snapshot کامل سنجاق‌های عامل پس از سنجاق/برداشتن سنجاق یا پاک‌شدن سنجاق در Retry |
| `message.delta` | `{ messageId, partId, channel: 'text'\|'thinking', delta }` | تکه استریم برای افزودن افزایشی به part |
| `part.created` | `{ messageId, part }` | part جدید |
| `part.updated` | `{ messageId, part }` | به‌روزرسانی کامل part (مثلاً وضعیت tool call) |
| `approval.requested` | `{ approval }` | درخواست تأیید ابزار |
| `approval.resolved` | `{ approval }` | تصمیم کاربر یا لغو |
| `queue.updated` | `{ items: QueueItem[] }` | فقط آیتم‌های `queued` عامل (پس از هر تغییر صف) |

> در اپ، reducer رویدادها در `apps/mobile/src/store/data.ts` پیاده شده است؛ `agentId` در سطح بالای رویداد (به‌جز `hello`) قرار دارد و برای رویدادهای مربوط به عامل مقدار دارد.
>
> هنگام شروع هاست پس از crash، برای پیام‌های بازیابی‌شده با وضعیت `failed` و خطای `Host restarted…` (هم پیام کاربر و هم پیام دستیار) رویداد `message.completed` دوباره با `seq` جدید منتشر می‌شود تا کلاینت‌ها پیام‌های قابل Retry و وضعیت نهایی را ببینند.

---

## ۸. اتصال (Pairing)

- URI: `openbotmobile://pair?url=<encoded>&token=<encoded>&name=<encoded>`
- همچنین JSON: `{"url":"http://127.0.0.1:4780","token":"…","name":"…"}` از ورودی «اتصال سریع» پارس می‌شود.
- `parsePairingPayload` در `packages/contracts` هر دو فرم را می‌پذیرد و `url` را با `normalizeHostUrl` نرمال می‌کند.
- اسکیم اپ در `app.json` با `"scheme": "openbotmobile"` ثبت شده؛ `_layout.tsx` لینک‌های `openbotmobile://pair...` را به صفحه `/connect` با پارامتر `payload` هدایت می‌کند.
