const normalize = value => String(value || "").trim().replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/\s+/g, " ");

function cityDefault(cities, city) {
  const name = normalize(city);
  if (!name) return null;
  const [town,region]=name.split(" - ");
  if(region)cities=cities.filter(c=>!(c.province||normalize(c.name).split(" - ")[1])||normalize(c.province||normalize(c.name).split(" - ")[1])===region);
  const local=cities.filter(c=>normalize(c.name).split(" - ")[0]===town&&normalize(c.province)===region);
  if(local.length===1)return local[0];
  const exact = cities.filter(c => normalize(c.name) === name);
  const matches = exact.length ? exact : cities.filter(c => normalize(c.name).split(" - ")[0] === name.split(" - ")[0]);
  return matches.length === 1 ? matches[0] : null;
}

const parcelFields = { id: true, ambassadorCost: true, arrivalAmbassadorName: true, arrivalAmbassadorNote: true,
        receiverName: true, receiverCity: true, trackingCode: true, content: true, invoiceId: true,
        invoice: { select: { invoiceNumber: true } } };

async function list(db) {
  const [parcels, cities, payments] = await Promise.all([
    db.parcel.findMany({
      where: { ambassadorCost: { gt: 0 } },
      select: parcelFields,
      orderBy: { id: "desc" },
    }),
    db.baseCity.findMany({ select: { name: true, province:true, ambassador: true, ambassadorNote: true } }),
    db.pettyCashEntry.findMany({
      where: { source: { endsWith: ":ambassadorCost" } },
      select: { source: true, amount: true, createdAt: true, account: { select: { name: true } } },
      orderBy: { id: "desc" },
    }),
  ]);
  const history = new Map();
  for (const payment of payments) {
    if (!history.has(payment.source)) history.set(payment.source, []);
    history.get(payment.source).push({ date: payment.createdAt, amount: -Number(payment.amount), account: payment.account.name });
  }
  // Keep the cash history visible even after an expense has been cleared.
  const active = new Set(parcels.map(p => p.id));
  const cleared = [...history.keys()].map(source => Number(/^PARCEL:(\d+):ambassadorCost$/.exec(source)?.[1]))
    .filter(id => Number.isSafeInteger(id) && !active.has(id));
  for (let i = 0; i < cleared.length; i += 500) {
    parcels.push(...await db.parcel.findMany({
      where: { id: { in: cleared.slice(i, i + 500) } }, select: parcelFields,
    }));
  }
  return parcels.map(p => {
    const city = p.arrivalAmbassadorName == null ? cityDefault(cities, p.receiverCity) : null;
    return {
      id: p.id, name: normalize(p.arrivalAmbassadorName ?? city?.ambassador),
      inferred: Boolean(city?.ambassador), note: p.arrivalAmbassadorNote ?? city?.ambassadorNote,
      receiver: p.receiverName, city: p.receiverCity, code: p.trackingCode, goods: p.content,
      invoiceId: p.invoiceId, invoiceNumber: p.invoice.invoiceNumber, amount: p.ambassadorCost ?? 0,
      payments: history.get(`PARCEL:${p.id}:ambassadorCost`) || [],
    };
  }).sort((a,b) => (b.payments[0]?.date?.getTime() || 0) - (a.payments[0]?.date?.getTime() || 0));
}

module.exports = { list, cityDefault };
