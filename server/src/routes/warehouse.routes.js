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
router.patch("/:id", requireRole("ADMIN"), updateWarehouse);
router.post("/:id/regeocode", requireRole("ADMIN"), regeocodeWarehouse);

module.exports = router;
