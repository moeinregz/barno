# وب‌سرویس اطلاعات بیجک با شماره حواله (شرکت‌های همکار)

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
      "companyName": "شرکت نمونه",
      "registeredAt": "2026-10-04T00:00:00.000Z",
      "sender": { "name": "شرکت نمونه", "phone": "021...", "city": "تهران", "address": "..." },
      "receiver": {
        "name": "علی احمدی",
        "phone": "0915...",
        "city": "مشهد",
        "address": "خراسان رضوی، مشهد، بلوار وکیل‌آباد، ..."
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
          { "name": "یخچال", "quantity": 1, "value": null },
          { "name": "کولر گازی", "quantity": 2, "value": null }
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
| `items[]` | فهرست اقلام: `name` نام کالا، `quantity` تعداد، `value` ارزش (در صورت وجود) |
| `content` | خلاصه‌ی نام کالاها |
| `itemCount` / `totalQuantity` | تعداد ردیف‌های کالا / جمع تعداد |
| `totalValue` | ارزش کل کالا (ریال) |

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
