// «اطلاعات حمل» / برچسب بیجک هر گیرنده: همان فیلدهایی که روی «چاپ بیجک» می‌آیند
// (client/src/printFields.js)، به‌صورت JSON تمیز برای API. هزینه‌ها عمداً نیستند.
const { stageLabel, stageCountFor } = require("./stages");
const { resolveCity, resolveItem } = require("./pakshomaCodes");

const PAYMENT_LABEL = { PREPAID: "پیش‌کرایه", POSTPAID: "پس‌کرایه" };
const DELIVERY_LABEL = { AT_TERMINAL: "تحویل در باربری", AT_ADDRESS: "تحویل در محل" };

// داده‌ی فاکس‌پرو با فاصله‌ی اضافه‌ی انتها (فیلد char) و حروف عربی (ي ك) ذخیره می‌شود؛ در خروجی API تمیز می‌کنیم.
function tidy(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[\u200e\u200f]/g, "").replace(/\s+/g, " ").trim();
  return s || null;
}

function parseItems(raw) {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// opts.pakshomaCodes: کدهای شهر/استان و گروه کالای پاکشوما فقط وقتی در خروجی می‌آیند که true باشد
// (فقط برای شرکت پاکشوما؛ برای بقیه‌ی شرکت‌ها و چاپ داخلی نمی‌آید).
function buildLabel(parcel, invoice, opts = {}) {
  const inv = invoice || parcel.invoice || {};
  return {
    trackingCode: parcel.trackingCode,
    havaleNumber: parcel.havaleNumber || null,
    bijakNumber: parcel.bijakNumber || null,
    receiptNumber: parcel.receiptNumber || null,
    invoiceNumber: inv.invoiceNumber || null,
    companyName: tidy(inv.companyName),
    registeredAt: inv.registeredAt || parcel.createdAt || null,
    sender: {
      name: tidy(parcel.pickupSender || inv.senderName),
      phone: tidy(inv.senderPhone),
      city: tidy(inv.senderCity),
      address: tidy(inv.senderAddress),
    },
    receiver: {
      name: tidy(parcel.receiverName),
      phone: tidy(parcel.receiverPhone),
      city: tidy(parcel.receiverCity),
      address: tidy(parcel.receiverAddress),
      // کد شهر/استان طبق «گروه مناطق جغرافیایی» پاکشوما (تطبیق بر اساس نام شهر؛ نگاه کنید به match).
      // customerCode = کد مشتری ؛ provinceCode / cityCode = شناسه استان و شهر در فایل پاکشوما (null اگر مطمئن نبودیم).
      ...(opts.pakshomaCodes ? (() => {
        const city = resolveCity(parcel.receiverCity) || {};
        return { pakshoma: { customerCode: tidy(parcel.customerCode), provinceCode: city.provinceId ?? null, cityCode: city.cityId ?? null, ...city } };
      })() : {}),
    },
    shipping: {
      paymentMethod: parcel.paymentMethod || null,
      paymentMethodLabel: PAYMENT_LABEL[parcel.paymentMethod] || null,
      deliveryMethod: parcel.deliveryMethod || null,
      deliveryMethodLabel: DELIVERY_LABEL[parcel.deliveryMethod] || null,
      destinationHub: parcel.destinationHub || null,
      carrierName: parcel.carrierName || null,
      tehranAgentPhone: parcel.tehranAgentPhone || null,
      dispatchDate: parcel.dispatchDate || null,
      vehiclePlate: parcel.vehiclePlate || null,
    },
    // کالا: فهرست اقلام (نام + تعداد) + خلاصه. برای اقلامی که ارزش دارند، value هم می‌آید.
    goods: (() => {
      const items = parseItems(parcel.items)
        .map((it) => ({
          name: tidy(it.title ?? it.name),
          quantity: it.quantity ?? null,
          value: it.goodsValue === undefined || it.goodsValue === "" ? null : it.goodsValue,
          _raw: it,
        }))
        // کد گروه/زیرگروه کالا طبق «گروه‌بندی محصول» پاکشوما (تطبیق بر اساس نام کالا؛ نگاه کنید به match).
        // productCode = کد زیرگروه (کد گروه اگر زیرگروه نداشت) ؛ productName = نام کالا. اگر قلم کد محصول ذخیره‌شده دارد
        // (از فاکس‌پرو/دستی) اول همان در «گروه‌بندی محصول» پیدا می‌شود، وگرنه تطبیق بر اساس نام.
        .map((it) => {
          const { _raw, ...rest } = it;
          if (!opts.pakshomaCodes) return rest;
          const r = resolveItem(_raw);
          return { ...rest, productCode: r.productCode, productName: r.productName, pakshoma: r.pakshoma };
        })
        .filter((it) => it.name || it.quantity);
      return {
        content: tidy(parcel.content) || (items.length ? items.map((i) => i.name).filter(Boolean).join("، ") : null),
        quantity: parcel.goodsQuantity ?? null,
        itemCount: items.length,
        totalQuantity: items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0) || null,
        totalValue: parcel.goodsValue ?? null,
        items,
      };
    })(),
    // بار برگشتی ۵ مرحله دارد (۱ ثبت، ۲ بار تحویل گرفته شد، ۳ ارسال، ۴ رسید به مقصد، ۵ تحویل)؛ عادی ۴ مرحله.
    isReturnLoad: Boolean(parcel.isReturnLoad),
    stage: parcel.stage,
    stageLabel: stageLabel(parcel.stage, parcel.isReturnLoad),
    stageCount: stageCountFor(parcel.isReturnLoad),
  };
}

module.exports = { buildLabel };
