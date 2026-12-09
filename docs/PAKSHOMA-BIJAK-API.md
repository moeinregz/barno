# وب‌سرویس اطلاعات بیجک با شماره حواله

این وب‌سرویس به شما اجازه می‌دهد با **شماره حواله**، اطلاعات بیجک هر گیرنده را (شامل **کالا**) از بارنو بگیرید.

- **آدرس پایه:** `https://www.barnoexpress.ir/api/partner`
- **احراز هویت:** هدر `X-API-Key` (کلیدی که بارنو به شما داده است)
- **قالب:** JSON (UTF-8)
- **سقف درخواست:** ۱۲۰ درخواست در دقیقه (بیشتر از آن: `429` همراه با هدر `Retry-After`)
- فقط به مرسوله‌های **خودِ شما** دسترسی دارید.

## ۱) دریافت بیجک یک حواله

```
GET /api/partner/bijak/{شماره-حواله}
```

```bash
curl -H "X-API-Key: YOUR_KEY" "https://www.barnoexpress.ir/api/partner/bijak/123456"
```

یک حواله ممکن است چند گیرنده داشته باشد؛ برای هر گیرنده یک بیجک برگردانده می‌شود.

### نمونه‌ی پاسخ (۲۰۰)

```json
{
  "havaleNumber": "123456",
  "count": 1,
  "receivers": [
    {
      "trackingCode": "123456",
      "havaleNumber": "123456",
      "bijakNumber": "88231",
      "receiptNumber": "4410",
      "invoiceNumber": "1405-664",
      "companyName": "پاکشوما",
      "registeredAt": "2026-10-04T00:00:00.000Z",
      "sender": { "name": "پاکشوما", "phone": "021...", "city": "تهران", "address": "..." },
      "receiver": {
        "name": "علی احمدی",
        "phone": "0915...",
        "city": "مشهد",
        "address": "خراسان رضوی، مشهد، بلوار وکیل‌آباد، ...",
        "pakshoma": { "cityId": 16, "cityName": "مشهد", "provinceId": 15, "provinceName": "خراسان رضوی", "match": "exact" }
      },
      "shipping": {
        "paymentMethod": "PREPAID",
        "paymentMethodLabel": "پیش‌کرایه",
        "deliveryMethod": "AT_ADDRESS",
        "deliveryMethodLabel": "تحویل در محل",
        "destinationHub": "خراسان رضوی - مشهد",
        "carrierName": "باربری ...",
        "tehranAgentPhone": null,
        "dispatchDate": "2026-10-05T00:00:00.000Z",
        "vehiclePlate": "6755-661ع"
      },
      "goods": {
        "content": "یخچال، کولر گازی",
        "quantity": 2,
        "itemCount": 2,
        "totalQuantity": 3,
        "totalValue": 90000000,
        "items": [
          { "name": "یخچال ساید پاکشوما مدل X", "quantity": 1, "value": null,
            "pakshoma": { "groupCode": 104, "groupTitle": "یخچال و فریزر پاکشوما", "subGroupCode": 10401, "subGroupTitle": "یخچال ساید پاکشوما", "match": "contains" } },
          { "name": "کولر گازی", "quantity": 2, "value": null,
            "pakshoma": { "groupCode": null, "groupTitle": null, "subGroupCode": null, "subGroupTitle": null, "match": "none" } }
        ]
      },
      "isReturnLoad": false,
      "stage": 2,
      "stageLabel": "ارسال شده",
      "stageCount": 4
    }
  ]
}
```

### فیلد «کالا» (`goods`)

| فیلد | توضیح |
|---|---|
| `items[]` | فهرست اقلام: `name` نام کالا، `quantity` تعداد، `value` ارزش (در صورت وجود)، `pakshoma` کد گروه/زیرگروه کالا (پایین‌تر) |
| `content` | خلاصه‌ی نام کالاها |
| `itemCount` / `totalQuantity` | تعداد ردیف‌های کالا / جمع تعداد |
| `totalValue` | ارزش کل کالا (ریال) |

### کدهای پاکشوما (`receiver.pakshoma` و `goods.items[].pakshoma`)

> این فیلدها فقط در پاسخِ شرکت پاکشوما می‌آیند.

این کدها طبق دو فایل مرجعی است که پاکشوما داده («گروه مناطق جغرافیایی» و «گروه‌بندی محصول»). در دیتابیس ما کد پاکشوما ثبت نشده، پس **تطبیق بر اساس نام** است؛ فیلد `match` می‌گوید چقدر مطمئن هستیم. وقتی مطمئن نباشیم کدها `null` می‌مانند (حدس نمی‌زنیم).

**شهر مقصد** (`receiver.pakshoma`): `cityId` شناسه شهر، `provinceId` شناسه استان، به‌همراه `cityName`/`provinceName` به‌نام پاکشوما.

| `match` | معنی |
|---|---|
| `exact` | نام شهر دقیقاً یکی است |
| `normalized` | فقط املا/فاصله فرق دارد (مثل «آذرشهر» و «آذر شهر») |
| `override` | با جدول تطبیق دستی ما پیدا شد (مثل «مشگین شهر» ← «مشکین شهر») |
| `via-warehouse-province` | نام شهر در چند استان هست؛ از روی استان همان شهر در فهرست انبارهای ما انتخاب شد (کمی کم‌اطمینان‌تر) |
| `ambiguous` | نام شهر در چند استان هست و تشخیص نداد؛ کدها `null`، `candidates` تعداد گزینه‌ها |
| `none` | شهر در فایل پاکشوما پیدا نشد؛ کدها `null` |

**کالا** (`goods.items[].pakshoma`): `groupCode`/`groupTitle` گروه اصلی (مثل ۱۰۴)، `subGroupCode`/`subGroupTitle` زیرگروه (مثل ۱۰۴۰۱).

| `match` | معنی |
|---|---|
| `exact` | نام کالا دقیقاً عنوان یک زیرگروه است |
| `contains` | نام کالا شامل کامل عنوان یک زیرگروه است (مثلاً با ظرفیت یا مدل اضافه) |
| `group` | فقط گروه اصلی پیدا شد؛ `subGroupCode` برابر `null` |
| `none` | تطبیق نخورد؛ همه‌ی کدها `null` |

> نکته برای پاکشوما: در فایل گروه‌بندی محصول، کد `60404` برای دو محصول آمده («فریزر پایین کمبی کندی» و «فریزر دوقلو کندی»)، و ردیفی با کد زیرگروه «5» و عنوان «205» زیر گروه ۲۰۱ هست که نادیده گرفته شد. لطفاً اصلاح و دوباره ارسال کنید.

## کد مشتری، کد محصول، کد استان و شهر (فقط پاکشوما)

در پاسخ بیجک هر گیرنده، این فیلدها اضافه شده‌اند:

| فیلد | توضیح |
|---|---|
| `receiver.pakshoma.customerCode` | کد مشتری (از فاکس‌پرو یا ثبت دستی؛ در صورت نبودن `null`) |
| `receiver.pakshoma.provinceCode` / `cityCode` | شناسه استان و شهر مقصد (مثلاً جلفا: `cityCode` ۲۱۳ در استان آذربایجان شرقی `provinceCode` ۱۳) |
| `goods.items[].productCode` | کد محصول = کد زیرگروه ۵ رقمی (مثل `10101`)؛ اگر فقط گروه شناخته شد کد گروه ۳ رقمی (مثل `101`) |
| `goods.items[].productName` | نام محصول |
| `goods.items[].pakshoma` | `groupCode`/`groupTitle` (گروه اول) و `subGroupCode`/`subGroupTitle` (زیرگروه دوم، زیرمجموعه‌ی گروه اول) |

اگر برای قلم، کد محصول ثبت شده باشد، همان کد اول در «گروه‌بندی محصول» جستجو می‌شود (`match: "code"` یا `"group-code"`)؛ وگرنه تطبیق بر اساس نام کالاست.

### جدول‌های مرجع
- `GET /api/partner/pakshoma/products` ← فهرست گروه‌ها و زیرگروه‌هایشان (`groups[].subGroups[]`)
- `GET /api/partner/pakshoma/geo` ← فهرست استان‌ها و شهرهایشان (`provinces[].cities[]`)

هر دو با هدر `X-API-Key` و فقط برای شرکت پاکشوما.

### مرحله (`stage`) و بار برگشتی (`isReturnLoad`)
مرسوله‌ی **عادی** (`isReturnLoad: false`) ۴ مرحله دارد:
۱ ثبت فاکتور · ۲ ارسال شده · ۳ رسید به مقصد · ۴ تحویل گیرنده

**بار برگشتی** (`isReturnLoad: true`) ۵ مرحله دارد:
۱ ثبت فاکتور · ۲ بار تحویل گرفته شد · ۳ ارسال شد · ۴ رسید به مقصد · ۵ تحویل داده شد

شماره‌ی `stage` فقط همراه `isReturnLoad` معنی دارد (مثلاً `stage: 3` در بار برگشتی یعنی «ارسال شد» ولی در عادی یعنی «رسید به مقصد»). `stageLabel` متن درست را می‌دهد و `stageCount` تعداد کل مرحله‌ها (۴ یا ۵) است.

## ۲) دریافت دسته‌ای (تا ۱۰۰ حواله)

```
POST /api/partner/bijak/batch
Content-Type: application/json

{ "havaleNumbers": ["123456", "123457", "999"] }
```

```json
{
  "requested": 3,
  "found": 2,
  "results": {
    "123456": { "havaleNumber": "123456", "count": 1, "receivers": [ ... ] },
    "123457": { "havaleNumber": "123457", "count": 2, "receivers": [ ... ] },
    "999":    { "havaleNumber": "999", "count": 0, "receivers": [], "error": "NOT_FOUND" }
  }
}
```

## کدهای خطا

| کد | معنی |
|---|---|
| 400 | شماره حواله خالی است / `havaleNumbers` معتبر نیست (۱ تا ۱۰۰ مورد) |
| 401 | کلید API نامعتبر یا ارسال نشده |
| 403 | این وب‌سرویس برای شرکت شما فعال نشده است |
| 404 | برای این شماره حواله گیرنده‌ای پیدا نشد |
| 429 | تعداد درخواست‌ها بیش از حد مجاز است |

## سایر وب‌سرویس‌های همین کلید
- `GET /api/partner/labels/{کد رهگیری | حواله | شماره رسید | شماره بیجک}` — همان بیجک با مرجع‌های دیگر
- `GET /api/partner/invoices/{شماره فاکتور}/labels` — بیجک همه‌ی گیرنده‌های یک فاکتور
