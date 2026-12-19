const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const c = require("../controllers/finance.controller");

// طلب و بدهی مشتریان/باربری‌ها/تخلیه بارها - فقط ادمین
router.use(verifyToken, requireRole("ADMIN"));
router.get("/ambassadors/fund", async (req, res, next) => {
  try {
    const rows = await require("../services/ambassadorFund").list(require("../config/prisma"));
    res.json({ rows });
  } catch (error) { next(error); }
});
router.get("/ledger", c.ledger); // دفتر حساب (گزارشات مالی)
router.get("/parties/:kind", c.parties);
router.get("/:kind", c.summary); // kind: customers | carriers | unloadings
router.get("/:kind/entries", c.listEntries);
router.post("/:kind/entries", c.addEntry);
router.delete("/:kind/entries/:id", c.removeEntry);

module.exports = router;
