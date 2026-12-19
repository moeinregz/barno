async function registerDriver(db, value) {
  const name = value?.trim().replace(/\s+/g, " ");
  if (!name) return;
  const person = await db.basePerson.findFirst({where:{name},select:{id:true}});
  if (!person) await db.basePerson.create({data:{name,role:"راننده",notes:"راننده دربستی خروج از انبار"}});
}

// Called once per group inside the serializable report transaction.
async function syncDirectFreight(db, first, report, userId) {
  if (first.warehouseExitMode !== "DIRECT") return;
  await registerDriver(db, first.warehouseExitDriver);
  const where = {
    kind:"CARRIER", entryType:"DIRECT_FREIGHT",
    receiptNo:"EXIT:" + (first.warehouseExitBatch || "legacy-" + first.id),
  };
  if (!report.truckFare) {
    await db.baseLedgerEntry.deleteMany({where});
    return;
  }
  const carrier = await db.baseCarrier.findUnique({where:{code:"58"}});
  if (!carrier) throw Object.assign(new Error("باربری کد ۵۸ در اطلاعات پایه پیدا نشد. گزارش ذخیره نشد."),{status:400});
  const data = {
    partyKey:"k:" + carrier.id, partyName:carrier.name, amount:report.truckFare,
    note:[first.warehouseExitDriver, report.plate && "پلاک " + report.plate,
      report.waybill && "بارنامه " + report.waybill, "خروج شماره " + first.id].filter(Boolean).join(" · "),
  };
  const existing = await db.baseLedgerEntry.findFirst({where});
  if (existing) {
    await db.baseLedgerEntry.update({where:{id:existing.id},data});
  } else {
    const entryDate = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tehran"}).format(first.warehouseExitAt || new Date());
    await db.baseLedgerEntry.create({data:{...where,...data,entryDate,createdByUserId:userId}});
  }
}
module.exports = {registerDriver,syncDirectFreight};
