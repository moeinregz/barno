const router = require("express").Router();
const {
  getMyFundSummary, getCompanyFundSummary, listCompanyFunds,
  listFundTransactions, addDeposit, settleCompanyFundRoute,
  requestDeposit, listMyPendingDeposits, listPendingDeposits,
  approveDepositRequest, rejectDepositRequest,
} = require("../controllers/fund.controller");
const { verifyToken, requireRole } = require("../middleware/auth");

router.use(verifyToken, requireRole("ADMIN", "COMPANY"));

// شرکت طرف قرارداد فقط صندوق خودش را می‌بیند.
router.get("/mine", requireRole("COMPANY"), getMyFundSummary);
router.get("/transactions", listFundTransactions); // COMPANY: خودش | ADMIN: با ?partnerCompanyId=

// درخواست واریز از طرف خودِ شرکت همکار - تا تایید ادمین در انتظار می‌ماند.
router.post("/deposit-request", requireRole("COMPANY"), requestDeposit);
router.get("/deposit-requests/mine", requireRole("COMPANY"), listMyPendingDeposits);
router.get("/deposit-requests", requireRole("ADMIN"), listPendingDeposits);
router.post("/deposit-requests/:id/approve", requireRole("ADMIN"), approveDepositRequest);
router.post("/deposit-requests/:id/reject", requireRole("ADMIN"), rejectDepositRequest);

// فقط ادمین: مدیریت صندوق همه‌ی شرکت‌ها.
router.get("/companies", requireRole("ADMIN"), listCompanyFunds);
router.get("/companies/:partnerCompanyId", requireRole("ADMIN"), getCompanyFundSummary);
router.post("/deposit", requireRole("ADMIN"), addDeposit);
router.post("/companies/:partnerCompanyId/settle", requireRole("ADMIN"), settleCompanyFundRoute);

module.exports = router;
