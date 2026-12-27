// افزودن گیرنده‌های جدید به «فاکتورِ از قبل ثبت‌شده» (برای عامل همگام‌سازی فاکس‌پرو).
//
// مشکل قبلی: createPartnerShipment برای فاکتور موجود 409 می‌داد و عامل آن را «تکراری» حساب می‌کرد؛
// پس هر گیرنده‌ای که بعد از اولین sync به همان فاکتور اضافه می‌شد (مثلاً ۱۵۰ گیرنده که کارمند
// کم‌کم وارد می‌کند، یا فاکتوری که از مرز ۲۰۰ تایی هر دور sync رد می‌شود) برای همیشه گم می‌شد.
//
// قواعد (همه idempotent؛ چند بار فرستادنِ یک گیرنده هیچ‌وقت تکراری نمی‌سازد):
//  1) foxproRowId قبلاً در همین فاکتور هست          -> موجود، رد می‌شود.
//  2) foxproRowId در فاکتور دیگری هست               -> conflict، رد می‌شود (دست‌نخورده).
//  3) گیرنده‌ی orphan (بدون FactorsGir) و همان شماره رسید در فاکتور هست -> موجود، رد می‌شود.
//  4) گیرنده‌ی واقعی (شناسه‌ی FactorsGir) و مرسوله‌ای با همان شماره رسید و شناسه‌ی مصنوعی هست
//     -> «تصاحب»: همان مرسوله با شناسه‌ی واقعی و اطلاعات کامل به‌روز می‌شود.
//  5) در غیر این صورت -> مرسوله‌ی جدید ساخته می‌شود.
// تطبیق با «شماره رسید» عمداً فقط وقتی انجام می‌شود که یک طرف orphan باشد، تا دو گیرنده‌ی واقعیِ
// متفاوت با شماره رسید یکسان هیچ‌وقت یکی نشوند.
const { ORPHAN_ROW_ID_BASE, isOrphanRowId, nextOrphanRowIds } = require("../utils/orphanRows");

const describe = (p) => ({ id: p.id, trackingCode: p.trackingCode, foxproRowId: p.foxproRowId ?? null, receiptNumber: p.receiptNumber ?? null, receiverName: p.receiverName });
const receiptOf = (r) => (r.receiptNumber !== undefined && r.receiptNumber !== null && String(r.receiptNumber).trim() ? String(r.receiptNumber).trim() : null);

// deps: { prisma, buildParcelCreateData, buildParcelUpdateData, upsertReceiver, notifyRegistered, generateTrackingCode }
async function mergeReceiversIntoInvoice({ deps, invoice, receivers, registeredAtDate, notify = true, senderPhone = null, partnerCompanyId }) {
  const { prisma } = deps;
  const rowIds = receivers.map((r) => Number(r.foxproRowId)).filter((n) => Number.isInteger(n) && n > 0);

  const inInvoice = await prisma.parcel.findMany({
    where: { invoiceId: invoice.id },
    select: { id: true, foxproRowId: true, receiptNumber: true, trackingCode: true, receiverName: true, receiverPhone:true, havaleNumber:true,updatedAt:true },
  });
  const elsewhere = rowIds.length
    ? await prisma.parcel.findMany({ where: { foxproRowId: { in: rowIds }, invoiceId: { not: invoice.id } }, select: { foxproRowId: true } })
    : [];
  const byRow = new Map(inInvoice.filter((p) => p.foxproRowId != null).map((p) => [Number(p.foxproRowId), p]));
  const byReceipt = new Map(inInvoice.filter((p) => p.receiptNumber).map((p) => [String(p.receiptNumber), p]));
  const elsewhereSet = new Set(elsewhere.map((p) => Number(p.foxproRowId)));

  const result = { added: 0, existing: 0, adopted: 0, invalid: 0, conflicts: [], failed: [], parcels: [] };
  const toCreate = [];

  for (const r of receivers) {
    const rowId = Number(r.foxproRowId) || null;
    const receipt = receiptOf(r);
    const orphan = r.orphan === true;
    if (!r.receiverName) { result.invalid++; continue; }

    if (rowId && byRow.has(rowId)) { result.parcels.push(describe(byRow.get(rowId))); result.existing++; continue; }
    if (rowId && elsewhereSet.has(rowId)) { result.conflicts.push(rowId); continue; }

    const sameReceipt = receipt ? byReceipt.get(receipt) : null;
    // Distinct real FoxPro rows can share the same receipt. Only deduplicate
    // synthetic rows, or explicitly link a uniquely identified web receiver.
    if(!orphan&&rowId&&rowId<ORPHAN_ROW_ID_BASE){
      const digits=value=>String(value||"").replace(/[^0-9]/g,"").slice(-10);
      const phone=digits(r.receiverPhone);
      const manual=inInvoice.filter(p=>p.foxproRowId==null&&(
        (receipt&&receipt===receiptOf(p))||
        (r.havaleNumber&&String(r.havaleNumber)===p.havaleNumber&&phone.length===10&&phone===digits(p.receiverPhone))
      ));
      if(manual.length){
        const p=manual[0];
        if(manual.length!==1||phone&&digits(p.receiverPhone)&&phone!==digits(p.receiverPhone)){
          result.conflicts.push(rowId);continue;
        }
        const data={foxproRowId:rowId};
        const full=await prisma.parcel.findUnique({where:{id:p.id}});
        if(!full||full.foxproRowId!=null){result.conflicts.push(rowId);continue}
        const locks={};
        for(const [key,value] of Object.entries(full))if(value!=null&&value!=="")locks[key]=value;
        require("./manualFields").record({},locks);
        data.manualFields=locks.manualFields;
        const linked=await prisma.parcel.update({where:{id:p.id,foxproRowId:null,updatedAt:full.updatedAt},data});
        Object.assign(p,linked);byRow.set(rowId,p);result.parcels.push(describe(p));result.adopted++;continue;
      }
    }
    if (sameReceipt && (orphan||isOrphanRowId(sameReceipt.foxproRowId))) {
      const existingIsSynthetic = isOrphanRowId(sameReceipt.foxproRowId);
      if (!orphan && rowId && rowId < ORPHAN_ROW_ID_BASE && existingIsSynthetic) {
        try {
          const full = await prisma.parcel.findUnique({ where: { id: sameReceipt.id } });
          const data = await deps.buildParcelUpdateData(r, full);
          data.foxproRowId = rowId;
          const wanted = String(rowId);
          const taken = await prisma.parcel.findUnique({ where: { trackingCode: wanted }, select: { id: true } });
          if (!taken) data.trackingCode = wanted;
          require("./manualFields").protect(full,data);
          const updated = await prisma.parcel.update({ where: { id: sameReceipt.id,updatedAt:full.updatedAt }, data });
          await deps.upsertReceiver(updated);
          byRow.set(rowId, updated);
          result.parcels.push(describe(updated));
          result.adopted++;
        } catch (err) {
          result.failed.push({ foxproRowId: rowId, error: String(err.message || err).slice(0, 200) });
        }
      } else {
        result.parcels.push(describe(sameReceipt));
        result.existing++;
      }
      continue;
    }
    toCreate.push(r);
  }

  const orphanIds = await nextOrphanRowIds(prisma, toCreate.filter((r) => r.orphan === true).length);
  const created = [];
  for (const r of toCreate) {
    try {
      const rowId = r.orphan === true ? orphanIds.shift() : Number(r.foxproRowId) || null;
      const payload = { ...r, foxproRowId: rowId ?? undefined };
      const trackingCode = rowId ? String(rowId) : await deps.generateTrackingCode();
      const pd = await deps.buildParcelCreateData(payload, trackingCode);
      if (registeredAtDate) pd.createdAt = registeredAtDate;
      const parcel = await prisma.parcel.create({ data: { ...pd, invoice: { connect: { id: invoice.id } } } });
      await deps.upsertReceiver(parcel);
      created.push(parcel);
      result.parcels.push(describe(parcel));
      result.added++;
    } catch (err) {
      result.failed.push({ foxproRowId: Number(r.foxproRowId) || null, receiptNumber: receiptOf(r), error: String(err.message || err).slice(0, 200) });
    }
  }

  if (created.length && notify && registeredAtDate) {
    deps.notifyRegistered(prisma, created.map((p) => ({ ...p, invoice: { partnerCompanyId, senderPhone } })));
  }
  return result;
}

module.exports = { mergeReceiversIntoInvoice };
