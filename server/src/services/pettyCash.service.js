const { cityDefault } = require("./ambassadorFund");
const fields = {
  declaredCarrierFreightCost:"کرایه اعلامی باربری",declaredCarrierOtherCosts:"سایر هزینه‌های اعلامی",declaredCarrierCityCost:"خرج شهری اعلامی",
  ambassadorCost: "هزینه سفیر",
  carrierFreightCost: "کرایه باربری", carrierOtherCosts: "سایر هزینه‌های باربری", carrierCityCost: "خرج شهری باربری",
  waitingCost: "هزینه معطلی", outOfCityExtraFreightCost: "هزینه اضافه خارج از شهر",
  loadingCost: "هزینه بارگیری", otherCosts: "سایر هزینه‌ها", extraFreightCost: "کرایه اضافه",
  unloadCarryToSite: "حمل تا محل", unloadCarryToTrip: "رفت و برگشت نیسان", unloadOutOfCityExtra: "اضافه خارج شهر تخلیه بار",
};
const problem = (message) => Object.assign(new Error(message), { status: 400 });

async function post(db, accountId, amount, details) {
  const account = await db.pettyCashAccount.updateMany({
    // A negative balance is outstanding debt. Deposits and refunds reduce it directly.
    where: { id: accountId },
    data: { balance: { increment: amount } },
  });
  if (!account.count) throw problem("تنخواه انتخاب‌شده پیدا نشد.");
  return db.pettyCashEntry.create({ data: { accountId, amount, ...details } });
}

// Call inside the same transaction as the parcel write. A parcel lock serializes retries and edits.
async function updateExpenses(db, parcelId, data, accountId, userId, include, { required = false, quoted=false, trackUnloadFee = false } = {}) {
  await db.$queryRaw`SELECT id FROM Parcel WHERE id = ${parcelId} FOR UPDATE`;
  const parcel = await db.parcel.findUnique({ where: { id: parcelId } });
  if (!parcel) throw problem("مرسوله پیدا نشد.");
  if (data.ambassadorCost > 0 && parcel.arrivalAmbassadorName == null && parcel.receiverCity) {
    const city = cityDefault(await db.baseCity.findMany({
      select: { name: true, province:true, ambassador: true, ambassadorNote: true },
    }), parcel.receiverCity);
    if (city?.ambassador) {
      data.arrivalAmbassadorName = city.ambassador;
      data.arrivalAmbassadorNote = parcel.arrivalAmbassadorNote ?? city.ambassadorNote;
    }
  }
  const paidFields = { ...fields, ...(trackUnloadFee ? { unloadFee: "هزینه تخلیه بار" } : {}) };
  const unloadFee = (percent) => Math.round((percent ?? 0) * (parcel.freightCost ?? 0) / 100);
  for (const [field, label] of Object.entries(paidFields)) {
    if(quoted&&field==="carrierFreightCost")continue;
    const derived = field === "unloadFee";
    const next = derived && data.unloadPercent !== undefined ? unloadFee(data.unloadPercent) : data[field];
    const previous = derived ? unloadFee(parcel.unloadPercent) : Number(parcel[field]) || 0;
    if (next === undefined || Number(next) === previous) continue;
    const value = Number(next);
    if (!Number.isSafeInteger(value) || value < 0) throw problem("مبلغ هزینه را به ریال و به‌صورت عدد صحیح وارد کنید.");
    const delta = value - previous;
    const source = `PARCEL:${parcelId}:${field}`;
    const details = { source, title: `${label} · ${parcel.receiverName} · ${parcel.trackingCode}`.slice(0, 185), location: parcel.receiverCity?.slice(0, 191), createdByUserId: userId };
    if (delta > 0 && required && accountId == null) throw problem("تنخواه پرداخت‌کننده را انتخاب کنید.");
    if (delta > 0 && accountId != null) {
      if (!Number.isSafeInteger(Number(accountId)) || Number(accountId) < 1) throw problem("تنخواه انتخاب‌شده نامعتبر است.");
      await post(db, Number(accountId), -delta, details);
    } else if (delta < 0) {
      // Refund only the amount previously drawn from a fund and only when still-funded
      // amounts would otherwise exceed the updated expense.
      const allocations = await db.pettyCashEntry.groupBy({
        by: ["accountId"], where: { source }, _sum: { amount: true }, _max: { id: true }, orderBy: { _max: { id: "desc" } },
      });
      const funded = allocations.reduce((sum, entry) => sum - Number(entry._sum.amount), 0);
      let refund = Math.max(0, funded - value);
      for (const entry of allocations) {
        const amount = Math.min(refund, -Number(entry._sum.amount));
        if (amount <= 0) continue;
        await post(db, entry.accountId, amount, { ...details, title: `برگشت ${details.title}` });
        refund -= amount;
      }
    }
  }
  return db.parcel.update({ where: { id: parcelId }, data, include });
}

module.exports = { fields, post, updateExpenses };
