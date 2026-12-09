// Both "چاپ بیجک" (per-shipment waybill) and "رسید خروج از انبار" (batch
// warehouse-exit manifest) must present fields in the same order. Add/rename
// fields here once and both print views stay in sync.
export const PRINT_FIELD_ORDER = [
  "companyName",
  "invoiceNumber",
  "registeredAt",
  "trackingCode",
  "receiverName",
  "receiverPhone",
  "receiverCity",
  "receiverAddress",
  "paymentMethodLabel",
  "destinationHub",
  "deliveryMethodLabel",
  "carrierName",
  "tehranAgentPhone",
  "receiptNumber",
  "dispatchDate",
  "goodsQuantity",
];

export const PRINT_FIELD_LABELS = {
  companyName: "نام شرکت",
  invoiceNumber: "شماره فاکتور",
  registeredAt: "تاریخ ثبت",
  trackingCode: "کد رهگیری",
  receiverName: "نام گیرنده",
  receiverPhone: "شماره گیرنده",
  receiverCity: "شهر مقصد",
  receiverAddress: "آدرس گیرنده",
  paymentMethodLabel: "شیوه پرداخت",
  destinationHub: "مقصد ارسالی به باربری",
  deliveryMethodLabel: "محل تحویل",
  carrierName: "نام باربری",
  tehranAgentPhone: "شماره متصدی تهران",
  receiptNumber: "شماره رسید",
  dispatchDate: "تاریخ ارسال",
  goodsQuantity: "تعداد مرسوله",
};
