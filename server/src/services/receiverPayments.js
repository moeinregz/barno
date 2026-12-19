const kind = "RECEIVER";
const partyKey = id => "parcel:" + id;
const signed = entry => entry.entryType === "EXTRA_REDUCE" ? -entry.amount : entry.amount;
const tehranDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tehran" });

async function balance(db, id) {
  const entries = await db.baseLedgerEntry.findMany({
    where: { kind, partyKey: partyKey(id) }, select: { amount: true, entryType: true },
  });
  return entries.reduce((sum, e) => sum + signed(e), 0);
}

// Called after the parcel update, while the transaction holds its row lock.
async function reconcile(db, parcel, amount, userId, expected) {
  const current = await balance(db, parcel.id);
  if (current === amount) return;
  if (current !== Number(expected ?? 0)) {
    throw Object.assign(new Error("مبلغ قبلی تغییر کرده است. اطلاعات تماس را دوباره باز کنید."), { status: 422 });
  }
  const delta = amount - current;
  await db.baseLedgerEntry.create({ data: {
    kind, partyKey: partyKey(parcel.id), partyName: parcel.receiverName,
    trackingCode: parcel.trackingCode, createdByUserId: userId,
    entryType: delta > 0 ? "EXTRA_PAYMENT" : "EXTRA_REDUCE",
    amount: Math.abs(delta), entryDate: tehranDay.format(new Date()),
    note: current ? "اصلاح پرداخت اضافی گیرنده" : "پرداخت اضافی گیرنده",
  } });
}

async function list(db) {
  const entries = await db.baseLedgerEntry.findMany({ where: { kind }, orderBy: { id: "desc" },
    select: { id: true, partyKey: true, partyName: true, amount: true, entryType: true, entryDate: true, trackingCode: true, note: true } });
  const ids = [...new Set(entries.map(e => Number(e.partyKey.slice(7))))];
  const parcels = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    const rows = await db.parcel.findMany({ where: { id: { in: ids.slice(i, i + 500) } },
      select: { id: true, receiverPhone: true, content: true, invoiceId: true, invoice: { select: { invoiceNumber: true } },
        issues: { select: { text: true }, orderBy: { issueDate: "desc" } } } });
    rows.forEach(p => parcels.set(partyKey(p.id), p));
  }
  return entries.map(e => {
    const p = parcels.get(e.partyKey);
    return { ...e, amount: signed(e), phone: p?.receiverPhone, goods: p?.content,
      invoiceId: p?.invoiceId, invoiceNumber: p?.invoice?.invoiceNumber, issues: p?.issues.map(i => i.text).join(" · ") };
  });
}
module.exports = { balance, reconcile, list };
