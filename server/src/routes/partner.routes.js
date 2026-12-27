const router = require("express").Router();
const { rateLimit } = require("../middleware/rateLimit");
const {
  createPartnerShipment, listPartnerShipments, requestPartnerInvoicePayment, syncShipmentUpdates, syncShipmentDeletions,
  getBijakByHavale, getBijakBatch, pakshomaProducts, pakshomaGeo,
  getPartnerLabel, getPartnerInvoiceLabels,
} = require("../controllers/partner.controller");
const { autoProvisionPartner, fixSenders } = require("../controllers/partnerAdmin.controller");
const { apiKeyAuth } = require("../middleware/apiKeyAuth");
const { verifyProvisionSecret } = require("../middleware/provisionSecret");

// Used for automatic invoice registration and lookup from an external
// system (e.g. a bridge script on top of Visual FoxPro), authenticated via
// the X-API-Key header instead of a JWT. Companies also browse their own
// invoices, receipts, and tickets by logging in normally at /login with a
// COMPANY-role account.
router.post("/shipments", apiKeyAuth, createPartnerShipment);
router.get("/shipments", apiKeyAuth, listPartnerShipments);
router.post("/invoices/:invoiceNumber/request-payment", apiKeyAuth, requestPartnerInvoicePayment);

// وب‌سرویس بیجک با شماره حواله (محدودیت: ۱۲۰ درخواست در دقیقه برای هر شرکت)
const bijakLimiter = rateLimit({ max: 120, keyFn: (req) => `partner:${req.partnerCompany?.id}` });
router.get("/bijak/:havale", apiKeyAuth, bijakLimiter, getBijakByHavale);
router.post("/bijak/batch", apiKeyAuth, bijakLimiter, getBijakBatch);

// اطلاعات حمل / برچسب بیجک هر گیرنده (فقط شرکت‌هایی که ادمین فعال کرده)
router.get("/labels/:ref", apiKeyAuth, getPartnerLabel);
// جدول‌های مرجع کد محصول و کد استان/شهر (فقط پاکشوما)
router.get("/pakshoma/products", apiKeyAuth, pakshomaProducts);
router.get("/pakshoma/geo", apiKeyAuth, pakshomaGeo);
router.get("/invoices/:invoiceNumber/labels", apiKeyAuth, getPartnerInvoiceLabels);

// کد تحویل (فقط شرکت‌هایی که ادمین فعال کرده، مثل پاکشوما)

// فقط توسط foxpro-sync-agent صدا زده می‌شوند: وقتی گیرنده‌ای که قبلاً
// sync شده توی VFP ویرایش یا حذف شده باشد - نگاه کنید به reconcileOnce
// در foxpro-sync-agent/index.js.
router.patch("/shipments/sync", apiKeyAuth, syncShipmentUpdates);
router.delete("/shipments/sync", apiKeyAuth, syncShipmentDeletions);

// Used only by the foxpro-sync-agent to auto-create (or fetch) a partner
// company + its API key for a given external customer code, so hundreds of
// customers don't need to be created by hand in the admin panel. Protected
// by a separate shared secret (X-Provision-Secret), not a per-company API
// key, since the company doesn't exist yet on the first call.
router.post("/companies/auto", verifyProvisionSecret, autoProvisionPartner);
// اصلاح گروهی فرستنده/شرکت فاکتورهای فاکس‌پرو (فقط عامل همگام‌سازی): node index.js --fix-senders [--apply]
router.post("/invoices/fix-senders", verifyProvisionSecret, fixSenders);

router.post("/sync-present",verifyProvisionSecret,async(req,res,next)=>{
  try{
    const ids=req.body.ids;
    if(!Array.isArray(ids)||ids.length>500||!ids.every(id=>Number.isSafeInteger(id)&&id>0&&id<=2147483647))return res.sendStatus(400);
    const rows=await require("../config/prisma").parcel.findMany({where:{foxproRowId:{in:ids}},select:{foxproRowId:true}});
    res.json({ids:rows.map(r=>r.foxproRowId)});
  }catch(e){next(e)}
});

router.get("/sync-revision",verifyProvisionSecret,async(req,res,next)=>{
  try{
    const info=await require("../config/prisma").appSettings.findUnique({where:{id:1},select:{syncRevision:true,shipmentRevision:true}});
    res.set("Cache-Control","no-store").json(info||{});
  }catch(e){next(e)}
});

module.exports = router;
