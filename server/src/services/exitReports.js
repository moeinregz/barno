const { toLatin } = require("../middleware/normalizeDigits");
const { parseItems } = require("../utils/parcelItems");
const { usesPayerLabels } = require("../utils/freightLabels");
const problem = msg => { throw Object.assign(new Error(msg), {status:400}); };
const clean = (s, max=191) => {
  if (s == null) return "";
  if (typeof s !== "string" || s.length > max) problem("طول یا قالب اطلاعات گزارش معتبر نیست.");
  return s.trim();
};
function goods(p) {
  const items = parseItems(p.items);
  return (items?.length ? items : [{title:p.content,quantity:p.goodsQuantity}]).map(it => ({
    title: it.title || it.name || "کالا", quantity: it.quantity ?? 1, productCode: it.productCode || "", trackingNo: it.trackingNo || "",
  }));
}
function unpack(p) {
  const saved = p.exitReportData ? JSON.parse(p.exitReportData) : {};
  const items = goods(p);
  const same = JSON.stringify(saved.items) === JSON.stringify(items);
  return { ...saved, items, fares: same ? saved.fares : items.map(() => ""),
    revision: saved.revision || 0 };
}
function price(input) {
  const amount = Number(input);
  return /^\d+$/.test(String(input)) && Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
}
function prepare(parcels, body, print) {
  const direct = parcels[0].warehouseExitMode === "DIRECT";
  const meta = {
    plate: clean(body.plate,50), waybill: clean(body.waybill), truckFare: price(body.truckFare),
    carrier: clean(body.carrier) || "دربستی", terms: clean(body.terms,5000),
  };
  if (direct && body.truckFare !== "" && !meta.truckFare) problem("کرایه ماشین باید عدد صحیح مثبت باشد.");
  if (direct && print && (!meta.plate || !meta.truckFare || !meta.waybill))
    problem("شماره پلاک، شماره بارنامه و کرایه ماشین را وارد کنید.");
  if (!Array.isArray(body.rows) || body.rows.length !== parcels.length) problem("فهرست محموله‌ها تغییر کرده است.");
  return parcels.map(p => {
    const row = body.rows.find(r => r.id === p.id);
    const prev = unpack(p);
    if (!row || row.revision !== prev.revision || !Array.isArray(row.items) || toLatin(JSON.stringify(row.items)) !== toLatin(JSON.stringify(prev.items)) ||
        !Array.isArray(row.fares) || row.fares.length !== prev.items.length)
      problem("اطلاعات یا اقلام این خروج تغییر کرده است. گزارش را دوباره باز کنید.");
    const fares = row.fares.map((f,i) => {
      const n = price(f);
      if (!n && (print || f)) problem(`کالای «${prev.items[i].title}» ردیف ${i+1} گیرنده ${p.receiverName} با رهگیری ${p.trackingCode} کرایه معتبر ندارد.`);
      return n || "";
    });
    const sum = fares.reduce((v,n) => v+Number(n),0);
    if (!Number.isSafeInteger(sum)) problem("جمع کرایه معتبر نیست.");
    const report = { ...meta, items:prev.items, fares, revision:prev.revision+1,
      address:clean(row.address,2000), phone:clean(row.phone,250) };
    const data = { exitReportData:JSON.stringify(report) };
    if (print && direct) Object.assign(data, {
      carrierFreightCost: sum, carrierName:meta.carrier, receiptNumber:p.trackingCode, vehiclePlate:meta.plate,
    });
    return { id:p.id, data, report };
  });
}
async function group(db, id) {
  const p = await db.parcel.findUnique({where:{id}});
  if (!p || p.exitReportHidden || !(p.warehouseExitAt || p.warehouseExitMode || p.warehouseExitDriver)) problem("گزارش خروج پیدا نشد.");
  const filter = p.warehouseExitBatch ? {warehouseExitBatch:p.warehouseExitBatch} :
    p.warehouseExitAt ? {warehouseExitBatch:null, warehouseExitAt:p.warehouseExitAt, warehouseExitDriver:p.warehouseExitDriver, warehouseExitMode:p.warehouseExitMode} : {id};
  return db.parcel.findMany({where:{...filter,exitReportHidden:false},orderBy:{id:"asc"},
    include:{invoice:{select:{senderName:true,companyName:true,partnerCompanyId:true,approvalStatus:true,pendingFoxproEntry:true}}}});
}
function receipt(p) {
  const { receiverName, receiverPhone, receiverAddress, receiverCity, trackingCode, createdAt, checkinTime, paymentMethod, deliveryMethod, bijakNumber } = p;
  return { id:p.id,receiverName,receiverPhone,receiverAddress,receiverCity,trackingCode,createdAt,checkinTime,paymentMethod,deliveryMethod,bijakNumber,
    payerLabels:usesPayerLabels(p.invoice.partnerCompanyId),items:goods(p), invoice:{senderName:p.pickupSender || p.invoice.senderName || p.invoice.companyName} };
}
async function defaults(db, rows) {
  const warehouses = await db.unloadingWarehouse.findMany({select:{city:true,province:true,address:true,phone:true}});
  const locations = await db.baseUnloading.findMany({select:{destCity:true,defaultForCity:true,address:true,phone:true}});
  const norm = s => (s || "").trim().replace(/ي/g,"ی").replace(/ك/g,"ک");
  const result = {};
  for (const p of rows) {
    for (const value of [p.destinationHub,p.receiverCity].filter(Boolean)) {
      const cityRows = locations.filter(w => norm(w.destCity) === norm(value));
      const preferred = cityRows.filter(w => w.defaultForCity);
      const contacts = preferred.length === 1 ? preferred : cityRows;
      const matches = warehouses.filter(w => [w.city,w.city+" - "+w.province,w.province+" - "+w.city].some(n => norm(n)===norm(value)));
      const location = contacts.length === 1 && (contacts[0].address || contacts[0].phone)
        ? contacts[0] : matches.length === 1 ? matches[0] : null;
      if (location && (location.address || location.phone)) {
        result[p.id] = {address:location.address || "",phone:location.phone || ""};
        break;
      }
    }
  }
  return result;
}
function canPrintPending(p) {
  if (p.warehouseExitMode === "DIRECT") return false;
  if (p.warehouseExitMode === "CARRIER" && p.exitReportData) return unpack(p).fares.every(f=>price(f)>0);
  return goods(p).length === 1 && price(p.carrierFreightCost) > 0;
}
module.exports = { canPrintPending, prepare, unpack, group, receipt, defaults };
