const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const {
  listWarehouses,
  updateWarehouse,
  regeocodeWarehouse,
  findNearestWarehouseRoute,
  geocodeSearch,
  getDefaultCarrierName,
  setDefaultCarrierName,
  getFoxproAutoRoute,
  setFoxproAutoRoute,
} = require("../controllers/warehouse.controller");

// COMPANY هم لازم است بتواند نزدیک‌ترین انبار را در فرم «ثبت درخواست بار
// جدید» ببیند، پس نشستن‌ها/lookup برای هر سه نقش باز است؛ ویرایش لیست
// انبارها فقط با ادمین است.
router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE", "COMPANY"));

router.get("/routing-status",async(req,res,next)=>{
  try{const row=await require("../config/prisma").appSettings.findUnique({where:{id:1},select:{routingEnabled:true}});
    res.json({enabled:row?.routingEnabled!==false});
  }catch(e){next(e)}
});
router.get("/", requireRole("ADMIN", "EMPLOYEE"), listWarehouses);
router.get("/default-carrier-name", requireRole("ADMIN", "EMPLOYEE"), getDefaultCarrierName);
router.put("/default-carrier-name", requireRole("ADMIN"), setDefaultCarrierName);
router.get("/foxpro-auto-route", requireRole("ADMIN", "EMPLOYEE"), getFoxproAutoRoute);
router.put("/foxpro-auto-route", requireRole("ADMIN"), setFoxproAutoRoute);
router.get("/nearest", findNearestWarehouseRoute);
router.get("/geocode-search", geocodeSearch);
const assignments = require("../services/warehouseAssignments");
const db = require("../config/prisma");
const handler = fn => async (req, res, next) => {
  try {
    const current=await db.user.findUnique({where:{id:req.user.id},select:{role:true,isActive:true}});
    if(!current?.isActive||current.role!=="ADMIN")return res.status(403).json({error:"دسترسی مدیریت انبار معتبر نیست."});
    const id = Number(req.params.id);
    if (req.params.id != null && (!Number.isInteger(id) || id < 1 || id > 2147483647)) {
      return res.status(400).json({ error: "شناسهٔ انبار معتبر نیست." });
    }
    return res.json(await fn(id, req.body));
  } catch (e) {
    if (e.status === 400 || e.status === 404) return res.status(e.status).json({ error: e.message });
    next(e);
  }
};
router.get("/assignment-options", requireRole("ADMIN"), handler(() => assignments.options(db)));
router.get("/:id/assignments", requireRole("ADMIN"), handler(id => assignments.read(db, id)));
router.put("/:id/assignments", requireRole("ADMIN"), handler((id, body) => assignments.save(db, id, body)));
router.patch("/:id", requireRole("ADMIN"), updateWarehouse);
router.post("/:id/regeocode", requireRole("ADMIN"), regeocodeWarehouse);

module.exports = router;
