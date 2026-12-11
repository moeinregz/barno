const { toEnglishDigits } = require("../utils/refs");

const clean = (v) => String(v ?? "").trim();
const name = (v) => toEnglishDigits(clean(v)).replace(/[يى]/g,"ی").replace(/ك/g,"ک").replace(/[\s\u200c\u200f]+/g," ");
const cityMatches = (a,b) => {
  const x = name(a);
  const y = name(b);
  const split = (v) => v.split(/\s+[-–—]\s+|\s*،\s*/);
  return Boolean(x && y && (x === y || split(x).includes(y) || split(y).includes(x)));
};
const reference = (id) => `CRM-DAMAGE:${id}`;
const invalid = (message) => Object.assign(new Error(message), { status: 422 });

async function accountChoices(db, p, roles) {
  const result = {};
  if (roles.includes("CARRIER")) {
    const carrier = name(p.carrierName);
    const rows = carrier ? await db.baseCarrier.findMany({ select: { id: true, name: true, cityName: true }, orderBy: { id: "asc" } }) : [];
    const exact = rows.filter((row) => name(row.name) === carrier);
    const local = exact.filter((row) => cityMatches(row.cityName,p.receiverCity) || cityMatches(row.cityName,p.destinationHub));
    result.CARRIER = (local.length ? local : exact).map((row) => ({
      key: `k:${row.id}`, name: row.name, label: [row.name,row.cityName].filter(Boolean).join(" — "),
    }));
    if (carrier && !exact.length) result.CARRIER.push({key:`n:${carrier.slice(0,118)}`,name:clean(p.carrierName),label:clean(p.carrierName)});
  }
  if (roles.includes("UNLOADER")) {
    const hub = name(p.destinationHub);
    const carrier = name(p.carrierName);
    const rows = await db.baseUnloading.findMany({ select: { id: true, unloadName: true, destCity: true, originCarrier: true, unloadCarrierName: true }, orderBy: { id: "asc" } });
    const exact = rows.filter((row) => hub && [row.unloadName,row.unloadCarrierName].some((v) => name(v) === hub));
    const hubCity = rows.filter((row) => cityMatches(row.destCity,hub));
    const destination = exact.length ? exact : hubCity.length ? hubCity : rows.filter((row) => cityMatches(row.destCity,p.receiverCity));
    const routed = destination.filter((row) => carrier && name(row.originCarrier) === carrier);
    result.UNLOADER = (routed.length ? routed : destination).map((row) => ({
      key: `u:${row.id}`, name: row.unloadName, label: [row.unloadName,row.destCity,row.originCarrier].filter(Boolean).join(" — "),
    }));
  }
  return result;
}

async function syncDamage(db, parcel, roles, selected, amount, userId) {
  const prefix = `خسارت مرسوله #${parcel.id} · `;
  const key = reference(parcel.id);
  const fundFilter = { type: "DAMAGE", note: { startsWith: prefix } };
  const ledgerFilter = { entryType: "DAMAGE", receiptNo: key };
  const shares = roles.map((role, i) => ({ role, amount: Math.floor(amount / roles.length) + (i < amount % roles.length ? 1 : 0) }))
    .filter((share) => share.amount > 0 && share.role !== "BARNO");
  const options = await accountChoices(db, parcel, shares.map(({role}) => role));
  const [fund, ledger] = await Promise.all([
    db.fundTransaction.findFirst({ where: fundFilter, orderBy: { id: "asc" } }),
    db.baseLedgerEntry.findMany({ where: ledgerFilter, orderBy: { id: "asc" } }),
  ]);
  const note = `${prefix}فاکتور ${parcel.invoice.invoiceNumber}${parcel.trackingCode ? ` · رهگیری ${parcel.trackingCode}` : ""}`;
  let fundId;
  const ledgerIds = [];
  for (const share of shares) {
    if (share.role === "SENDER") {
      let partnerCompanyId = parcel.invoice.partnerCompanyId;
      if (!partnerCompanyId) {
        const sender = name(parcel.invoice.senderName);
        const possible = sender ? await db.partnerCompany.findMany({ select: { id: true, name: true } }) : [];
        const matches = possible.filter((company) => name(company.name) === sender);
        if (matches.length === 1) partnerCompanyId = matches[0].id;
      }
      if (!partnerCompanyId) throw invalid("شرکت همکار فرستنده مشخص نیست؛ ابتدا شرکت همکار را روی فاکتور ثبت کنید.");
      const data = { partnerCompanyId, type:"DAMAGE", amount:-share.amount, note, status:"APPROVED" };
      const entry = fund ? await db.fundTransaction.update({where:{id:fund.id},data}) :
        await db.fundTransaction.create({data:{...data,createdByUserId:userId}});
      fundId = entry.id;
      continue;
    }
    const kind = share.role === "CARRIER" ? "CARRIER" : "UNLOADING";
    const title = kind === "CARRIER" ? "باربری" : "تخلیه بار";
    const matches = options[share.role];
    const account = matches.length === 1 ? matches[0] : matches.find((entry) => entry.key === selected?.[share.role]);
    if (!account) throw invalid(matches.length ? `حساب ${title} را از فهرست مشخص کنید.` : `حساب ${title} مشخص نیست؛ اطلاعات طرف حساب این مرسوله را تکمیل کنید.`);
    const data = {
      kind, partyKey: account.key, partyName: account.name, entryType: "DAMAGE", amount: share.amount, receiptNo: key,
      trackingCode: clean(parcel.trackingCode).slice(0,60) || null, note,
    };
    const previous = ledger.find((entry) => entry.kind === kind);
    const entry = previous ? await db.baseLedgerEntry.update({where:{id:previous.id},data}) :
      await db.baseLedgerEntry.create({data:{
        ...data, entryDate: new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tehran"}).format(new Date()),createdByUserId:userId,
      }});
    ledgerIds.push(entry.id);
  }
  await db.fundTransaction.deleteMany({where:{...fundFilter,...(fundId ? {id:{not:fundId}} : {})}});
  await db.baseLedgerEntry.deleteMany({where:{...ledgerFilter,...(ledgerIds.length ? {id:{notIn:ledgerIds}} : {})}});
}

module.exports = { accountChoices, reference, syncDamage };
