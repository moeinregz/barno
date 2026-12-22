const { isSqlServer } = require("../utils/sqlDialect");
const { normalizeRef } = require("./refs");
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const trim = (v) => String(v ?? "").trim();
const tri = (v) => (v === "1" || v === "true" ? true : v === "0" || v === "false" ? false : null);

function shipmentFilters(q) {
  const AND = [];
  if (tri(q.settleByUnloader)!==null) AND.push({settleByUnloader:tri(q.settleByUnloader)});
  const inv = {};
  if (ISO.test(q.from || "")) inv.registeredAt = { ...(inv.registeredAt || {}), gte: new Date(`${q.from}T00:00:00+03:30`) };
  if (ISO.test(q.to || "")) inv.registeredAt = { ...(inv.registeredAt || {}), lte: new Date(`${q.to}T23:59:59+03:30`) };
  if (trim(q.invoiceFrom) && Number.isFinite(Number(q.invoiceFrom))) inv.invoiceSeq = { ...(inv.invoiceSeq || {}), gte: Number(q.invoiceFrom) };
  if (trim(q.invoiceTo) && Number.isFinite(Number(q.invoiceTo))) inv.invoiceSeq = { ...(inv.invoiceSeq || {}), lte: Number(q.invoiceTo) };
  if (trim(q.sender)) inv.senderName = { contains: trim(q.sender) };
  if (Object.keys(inv).length) AND.push({ invoice: inv });

  if (trim(q.receiver)) AND.push({ receiverName: { contains: trim(q.receiver) } });
  if (trim(q.city)) AND.push({ OR: [{ receiverCity: { contains: trim(q.city) } }, { destinationHub: { contains: trim(q.city) } }] });
  if (trim(q.carrier)) AND.push({ carrierName: { contains: trim(q.carrier) } });
  if (trim(q.phone)) AND.push({ OR: [{ receiverPhone: { contains: trim(q.phone) } }, { receiverTel: { contains: trim(q.phone) } }] });
  if (trim(q.havale)) AND.push({ havaleNumber: { contains: normalizeRef(q.havale) || trim(q.havale) } });
  for (const [key, field] of [["sent", "isSend"], ["arrived", "arrivedAtDestination"], ["delivered", "isTahvil"], ["returnLoad", "isReturnLoad"], ["fromReceiver", "receivedFromReceiver"]]) {
    const v = tri(q[key]);
    if (v !== null) AND.push({ [field]: v });
  }
  if (tri(q.fromReceiver) !== null) AND.push({ isReturnLoad: true });
  if (q.payment === "PREPAID" || q.payment === "POSTPAID") AND.push({ paymentMethod: q.payment });
  if (q.includeReturns === "1") AND.push({ isReturnLoad: true });
  if (q.includeReturns === "0") AND.push({ isReturnLoad: false });
  if (q.transport === "POST") AND.push({ carrierName: { contains: "پست" } });
  if (q.transport === "DIRECT") AND.push({ OR: [{ carrierName: { contains: "دربستی" } }, { warehouseExitMode: "DIRECT" }] });
  if (trim(q.search)) {
    const s = trim(q.search);
    AND.push({ OR: [{ trackingCode: { contains: s } }, { receiverName: { contains: s } }, { receiverPhone: { contains: s } }, { receiptNumber: { contains: normalizeRef(s) || s } }, { invoice: { invoiceNumber: { contains: s } } }] });
  }
  return AND;
}

async function receiptRangeFilter(db, q) {
  const from = trim(q.receiptFrom) ? Number(normalizeRef(q.receiptFrom)) : null;
  const to = trim(q.receiptTo) ? Number(normalizeRef(q.receiptTo)) : null;
  if (from === null && to === null) return [];
  if ((from !== null && !Number.isSafeInteger(from)) || (to !== null && !Number.isSafeInteger(to))) return [{ id: 0 }];
  const rows = isSqlServer() ? await db.$queryRaw`
    SELECT id FROM [barno].[Parcel]
    WHERE LEN(LTRIM(RTRIM(receiptNumber))) BETWEEN 1 AND 16
      AND LTRIM(RTRIM(receiptNumber)) COLLATE Latin1_General_BIN2 NOT LIKE '%[^0-9]%'
      AND TRY_CONVERT(DECIMAL(16,0),receiptNumber) BETWEEN ${from ?? 0} AND ${to ?? Number.MAX_SAFE_INTEGER}
  ` : await db.$queryRaw`
    SELECT id FROM Parcel
    WHERE CASE WHEN TRIM(receiptNumber) REGEXP '^[0-9]{1,16}$'
      THEN CAST(TRIM(receiptNumber) AS DECIMAL(16, 0)) END
      BETWEEN ${from ?? 0} AND ${to ?? Number.MAX_SAFE_INTEGER}
  `;
  if (!rows.length) return [{ id: 0 }];
  const ranges = [];
  for (let index = 0; index < rows.length; index += 1000) ranges.push({ id: { in: rows.slice(index, index + 1000).map((row) => row.id) } });
  return [{ OR: ranges }];
}

module.exports = { shipmentFilters, receiptRangeFilter };
