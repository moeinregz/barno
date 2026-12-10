// Shared helpers for the dynamic "عنوان محصول / تعداد محصول" list used on
// the order-registration forms (InvoiceForm, CompanyInvoiceForm) and on the
// per-parcel edit modal (ParcelFormModal).
//
// Each parcel can now hold several product lines: [{ title, quantity }].
// For backward compatibility with every other page (dashboard table, excel
// export, receipt, invoice detail table) that still reads the old single
// `content` / `goodsQuantity` fields, we auto-derive a summary from the
// items list right before the parcel is submitted to the API.

export function emptyItem() {
  return { title: "", quantity: "", receiptNumber: "", goodsValue: "" };
}

// Builds the initial items list for a parcel form: use the saved items if
// present, otherwise fall back to the legacy single content/goodsQuantity
// pair so older records still show up correctly when edited.
export function itemsFromParcel(parcel) {
  if (Array.isArray(parcel?.items) && parcel.items.length) {
    return parcel.items.map(({ pakshomaCode, pakshomaGroupCode, pakshomaMatch, ...it }) => ({
      ...it,
      title: it.title || "",
      quantity: it.quantity ?? "",
      receiptNumber: it.receiptNumber || "",
      goodsValue: it.goodsValue ?? "",
      productCode: it.productCode ?? "", // کد محصول (پاکشوما) - هنگام ویرایش نباید از بین برود
    }));
  }
  if (parcel?.content || parcel?.goodsQuantity) {
    return [{ title: parcel.content || "", quantity: parcel.goodsQuantity ?? "", receiptNumber: "", goodsValue: parcel.goodsValue ?? "" }];
  }
  return [emptyItem()];
}

// Auto-generates the legacy summary fields from the items list - شامل جمع
// ارزش کالا از روی همه‌ی اقلام. ارزش هر قلم، ارزش کل همان قلم است (نه ارزش
// واحد)؛ پس جمع کل مرسوله فقط جمع ساده‌ی ارزش اقلام است، بدون ضرب در تعداد.
export function summarizeItems(items) {
  const valid = (items || []).filter((it) => it.title && it.title.trim());
  return {
    content: valid.map((it) => it.title.trim()).join("، "),
    goodsQuantity: valid.length
      ? valid.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0)
      : "",
    goodsValue: valid.length
      ? valid.reduce((sum, it) => sum + (Number(it.goodsValue) || 0), 0)
      : "",
  };
}

// Merges a parcel's items into it right before submitting: content/quantity
// are always re-derived from the items list, but goodsValue only falls back
// to the auto-computed sum when the person hasn't typed a total themselves -
// a manually-entered "مجموع ارزش مرسوله" always wins and is treated as the
// authoritative value (e.g. for insurance calculation), even if the items
// below it don't have a per-item price filled in.
export function applyItemsSummary(parcel, items) {
  const summary = summarizeItems(items);
  const hasManualValue = parcel.goodsValue !== "" && parcel.goodsValue != null;
  return {
    ...parcel,
    items,
    content: summary.content,
    goodsQuantity: summary.goodsQuantity,
    goodsValue: hasManualValue ? parcel.goodsValue : summary.goodsValue,
  };
}

// Strips fully-empty rows and normalizes quantity/goodsValue to numbers before saving.
export function cleanItems(items) {
  return (items || [])
    .filter((it) => it.title && it.title.trim())
    .map(({ productCode, ...it }) => ({
      ...it,
      title: it.title.trim(),
      quantity: it.quantity === "" ? null : Number(it.quantity),
      receiptNumber: it.receiptNumber && it.receiptNumber.trim() ? it.receiptNumber.trim() : null,
      goodsValue: it.goodsValue === "" ? null : Number(it.goodsValue),
      ...(productCode != null && String(productCode).trim() !== "" ? { productCode: String(productCode).trim() } : {}),
    }));
}
