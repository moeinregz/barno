const router = require("express").Router();
const {
  listInvoices, getInvoice, createInvoice, createOwnInvoice, updateInvoice, updateInvoiceEntry, searchInvoiceNumbers, nextInvoiceNumber, deleteInvoice,
  listPendingInvoices, listPendingFoxproInvoices, dismissPendingFoxproEntry,
  listPaymentRequests,
  approveInvoice, rejectInvoice, approveInvoicesBulk,
  markInvoicesPaid, requestInvoicePayment, getInvoiceSummary,
} = require("../controllers/invoice.controller");
const { exportInvoicesExcel, listExportColumns } = require("../controllers/export.controller");
const { invoiceLookups } = require("../controllers/invoiceLookups.controller");
const { listCarrierNames } = require("../controllers/parcel.controller");
const { verifyToken, requireRole } = require("../middleware/auth");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE", "COMPANY"));

router.get("/", listInvoices);
router.get("/summary", requireRole("ADMIN", "COMPANY"), getInvoiceSummary); // خلاصه‌ی مالی: کارمند دسترسی ندارد
router.get("/export", exportInvoicesExcel);
router.get("/export/columns", listExportColumns);
router.get("/meta/carriers", listCarrierNames);
router.get("/meta/search-number", requireRole("ADMIN", "EMPLOYEE"), searchInvoiceNumbers);
router.get("/meta/next-number", requireRole("ADMIN", "EMPLOYEE"), nextInvoiceNumber);
router.get("/meta/lookups", requireRole("ADMIN", "EMPLOYEE"), invoiceLookups);

router.get("/pending", requireRole("ADMIN", "EMPLOYEE"), listPendingInvoices);
router.get("/pending-foxpro", requireRole("ADMIN", "EMPLOYEE"), listPendingFoxproInvoices);
router.post("/:id/dismiss-pending-foxpro", requireRole("ADMIN"), dismissPendingFoxproEntry);
router.post("/pending/approve", requireRole("ADMIN", "EMPLOYEE"), approveInvoicesBulk);
router.post("/:id/approve", requireRole("ADMIN", "EMPLOYEE"), approveInvoice);
router.post("/:id/reject", requireRole("ADMIN", "EMPLOYEE"), rejectInvoice);
router.post("/pay", requireRole("ADMIN"), markInvoicesPaid);
router.get("/payment-requests", requireRole("ADMIN"), listPaymentRequests);
router.post("/:id/request-payment", requireRole("COMPANY"), requestInvoicePayment);

router.post("/:id/labels/claim", require("../controllers/labels.controller").claimInvoiceLabels);
router.get("/:id", getInvoice);

router.post("/", requireRole("ADMIN", "EMPLOYEE"), createInvoice); // فرم کامل ثبت فاکتور؛ مبالغ فقط از ادمین پذیرفته می‌شود
router.post("/mine", requireRole("COMPANY"), createOwnInvoice);
router.put("/:id/entry", requireRole("ADMIN", "EMPLOYEE"), updateInvoiceEntry); // ویرایش از صفحه‌ی ثبت فاکتور (بدون مبالغ)
router.put("/:id", requireRole("ADMIN"), updateInvoice);
router.delete("/:id", requireRole("ADMIN"), deleteInvoice);

module.exports = router;
