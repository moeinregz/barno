function returnFields(input) {
  if (input.isReturnLoad === false) return { returnKind: null, returnDetail: null, receivedFromReceiver: false };
  if (input.returnKind === undefined) return {};
  const kind = input.returnKind;
  if (!kind) return { returnKind: null, returnDetail: null };
  const detail = String(input.returnDetail || "").trim();
  if (!["EXTERNAL","EXCHANGE","WRONG_CITY","RETURN"].includes(kind) || detail.length > 191 ||
    (kind === "EXCHANGE" && !detail) ||
    (kind === "WRONG_CITY" && (!detail || !input.receiverCity?.trim() || detail === input.receiverCity.trim())))
    throw Object.assign(new Error("نوع یا مشخصات برگشتی معتبر نیست."), { status: 400 });
  return { isReturnLoad: true, returnKind: kind, returnDetail: kind === "RETURN" ? null : detail || null };
}
module.exports = { returnFields };
