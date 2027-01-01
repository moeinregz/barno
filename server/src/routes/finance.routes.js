const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const c = require("../controllers/finance.controller");

// طلب و بدهی مشتریان/باربری‌ها/تخلیه بارها - فقط ادمین
router.use(verifyToken, requireRole("ADMIN"), async (req,res,next)=>{
  // This release is independent of the pending global session hardening.
  // Sensitive finance operations still check the live account on every call.
  try{
    const current=await require("../config/prisma").user.findUnique({where:{id:req.user.id},select:{role:true,isActive:true}});
    if(!current?.isActive||current.role!=="ADMIN")return res.status(403).json({error:"دسترسی مالی معتبر نیست."});
    next();
  }catch(e){next(e);}
});
const settlement = require("../config/prisma").fundSettlement;
router.use("/settlements/:kind", (req,res,next) => {
  if (!["customers","carriers","unloadings","receivers","ambassadors"].includes(req.params.kind))
    return res.status(400).json({error:"صندوق نامعتبر است."});
  next();
});
router.get("/settlements/:kind", async (req,res) => {
  res.json({ rows: await settlement.findMany({ where: {kind:req.params.kind}, select:{partyKey:true, scheduledAt:true} }) });
});
router.put("/settlements/:kind", async (req,res) => {
  const { partyKey, value } = req.body;
  const kind = req.params.kind;
  if (typeof partyKey !== "string" || !partyKey.trim() || partyKey.length > 120)
    return res.status(400).json({error:"حساب نامعتبر است."});
  if (value === null) await settlement.deleteMany({where:{kind,partyKey}});
  else {
    const scheduledAt = new Date(value + ":00+03:30");
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !Number.isFinite(+scheduledAt) ||
        new Date(+scheduledAt + 210*60000).toISOString().slice(0,16) !== value)
      return res.status(400).json({error:"تاریخ یا ساعت نامعتبر است."});
    const fields = { scheduledAt, updatedBy:req.user.id };
    await settlement.upsert({where:{kind_partyKey:{kind,partyKey}}, create:{kind,partyKey,...fields}, update:fields});
  }
  res.json({ok:true});
});
router.get("/ambassadors/fund", async (req, res, next) => {
  try {
    const rows = await require("../services/ambassadorFund").list(require("../config/prisma"));
    res.json({ rows });
  } catch (error) { next(error); }
});
router.get("/ledger", c.ledger); // دفتر حساب (گزارشات مالی)
router.get("/parties/:kind", c.parties);
router.get("/:kind/groups", c.groupedSummary);
router.get("/:kind/receipts", c.receiptRows);
router.patch("/:kind/receipts/:id", c.receiptEdit);
router.post("/:kind/receipts/:id/payment", c.receiptPayment);
router.post("/:kind/receipts/:id/pay", c.receiptPayment);
router.get("/:kind", c.summary); // kind: customers | carriers | unloadings
router.get("/:kind/entries", c.listEntries);
router.post("/:kind/entries", c.addEntry);
router.delete("/:kind/entries/:id", c.removeEntry);

module.exports = router;
