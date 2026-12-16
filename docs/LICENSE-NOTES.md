# مجوز و یادداشت‌های حقوقی — Openbot Mobile

## ۱. مجوز پروژه

کد این مخزن (اپ موبایل، هاست، بسته contracts، اسکریپت‌ها و مستندات) تحت **MIT License** منتشر می‌شود. متن کامل در فایل [`LICENSE`](../LICENSE) در ریشه مخزن قرار دارد:

```text
MIT License

Copyright (c) 2026 Openbot_mobile contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## ۲. رابطه با پروژه OpenBot

- این پروژه **از صفر و به‌صورت اصلی** نوشته شده است و هیچ کد، فایل، آیکون، فونت، متن یا دارایی دیگری از مخزن `openbot-hub/openbot` (یا هر پروژه مرتبط با OpenBot) کپی یا اقتباس نشده است.
- پروژه OpenBot دسکتاپ تحت مجوز **PolyForm Noncommercial** منتشر می‌شود که اجازه استفاده تجاری/بازتوزیع با شرایط خاص می‌دهد و سازگار با MIT نیست؛ به همین دلیل هیچ کدی از آن استفاده نشده است. صرفاً ایده محصولی «مدیریت عامل‌های هوش مصنوعی» الهام‌بخش بوده است.
- `Openbot Mobile` یک پروژه مستقل است و وابسته به، مورد تأیید یا وابسته به تیم OpenBot نیست.

## ۳. علامت تجاری و نام

- پیش از انتشار عمومی در Google Play یا هر فروشگاه دیگر، وضعیت **علامت تجاری نام «OpenBot»** (و نام‌های مشابه/confusingly similar) در حوزه نرم‌افزار باید توسط مالک پروژه از طریق جستجوی USPTO/EUIPO/WIPO و قوانین محلی بررسی شود.
- نام «Openbot Mobile» و نام بسته `app.openbotmobile.mobile` انتخاب شده‌اند تا مستقل بودن پروژه مشخص باشد؛ با این حال در صورت وجود تعارض علامت تجاری، ممکن است نیاز به تغییر نام نمایشی/شناسه بسته پیش از انتشار تجاری باشد.
- مجوز MIT هیچ حق استفاده از نام یا علامت تجاری خاصی اعطا نمی‌کند (بندهای استاندارد مجوز).

## ۴. وابستگی‌های شخص ثالث

همه وابستگی‌ها با مجوزهای سازگار با انتشار رایگان استفاده می‌شوند؛ بسته‌های اصلی:

| وابستگی | مجوز | توضیح |
|---|---|---|
| Expo / React Native / Expo Router / ماژول‌های `expo-*` | MIT | چارچوب اپ و ماژول‌های بومی |
| React | MIT | کتابخانه UI |
| Zustand | MIT | مدیریت state |
| marked | MIT | پارس Markdown |
| `@expo/vector-icons` (Ionicons و ...) | MIT (کد) / مجوز فونت‌های همراه (Apache 2.0 / OFL / MIT بسته به خانواده) | آیکون‌های رابط |
| `@expo-google-fonts/vazirmatn` | SIL Open Font License 1.1 | فونت وزیرمتن (توسط صابر راستی‌کرد / Google Fonts) |
| `@expo-google-fonts/inter` | SIL Open Font License 1.1 | فونت Inter (Rasmus Andersson) |
| `qrcode-terminal` | MIT | نمایش QR در CLI هاست |
| Bun (ابزار ساخت/اجرا، همراه بسته توزیع نمی‌شود) | MIT | runtime هاست |
| OpenCode (ابزار جداگانه روی گوشی کاربر، همراه بسته توزیع نمی‌شود) | طبق مجوز خود OpenCode | CLI عامل؛ کاربر آن را جداگانه نصب می‌کند |

هنگام انتشار باینری/بسته، فایل‌های مجوز و اطلاعیه‌های حق نشر وابستگی‌ها (از جمله متن OFL فونت‌ها در صورت توزیع مجدد فونت‌ها) باید مطابق مجوزهایشان حفظ شوند. ابزار `expo` در build نهایی فایل‌های مجوز لازم را در APK/AAB قرار می‌دهد؛ برای اطمینان می‌توان صفحه «درباره» یا فایل `THIRD-PARTY-NOTICES.md` را نیز اضافه کرد.

## ۵. دارایی‌های گرافیکی

- آیکون، آیکون تطبیقی، اسپلش و favicon با اسکریپت اصلی `scripts/generate-assets.ts` (TypeScript خالص + `zlib`، بدون کتابخانه تصویری خارجی) تولید شده‌اند و بخشی از دارایی‌های اصلی این پروژه تحت MIT هستند.
- هیچ آیکون یا تصویری از OpenBot یا منابع دیگر کپی نشده است. ایموجی‌های آواتار عامل‌ها، کاراکترهای استاندارد یونیکد هستند و توسط فونت سیستم/اپ رندر می‌شوند.

## ۶. داده و حریم خصوصی

- پروژه هیچ داده‌ای جمع‌آوری، ارسال یا تحلیل نمی‌کند (بدون آنالیتیکس/تبلیغات).
- مسئولیت محتوای ارسال‌شده به مدل‌های ارائه‌دهنده (OpenCode و ارائه‌دهنده مدل انتخابی کاربر) تابع شرایط همان سرویس‌هاست؛ این موضوع باید در Privacy Policy انتشار Play Store شفاف ذکر شود.

## ۷. مشارکت‌ها

با ارسال مشارکت (Pull Request) در این مخزن، مشارکت‌کننده موافقت می‌کند که مشارکت او تحت مجوز MIT منتشر شود. کد ارسالی باید اصلی باشد یا مجوز سازگار با MIT داشته باشد و نباید از منابع با مجوز ناسازگار (از جمله PolyForm Noncommercial) کپی شده باشد.
