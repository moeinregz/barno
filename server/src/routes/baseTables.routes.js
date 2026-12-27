const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const multer = require("multer");
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const c = require("../controllers/baseTables.controller");

// اطلاعات پایه - فقط ادمین
router.use(verifyToken, requireRole("ADMIN"));
router.use("/maintenance",require("./maintenance"));
const db=require("../config/prisma");
router.get("/options",async(req,res,next)=>{
  try{res.json(await require("../services/catalog").options(db));}catch(e){next(e)}
});
router.put("/routing/enabled",async(req,res,next)=>{
  const routingEnabled=req.body.enabled;
  if(typeof routingEnabled!=="boolean")return res.sendStatus(400);
  try{await db.appSettings.upsert({where:{id:1},create:{id:1,routingEnabled},update:{routingEnabled}});res.json({routingEnabled})}catch(e){next(e)}
});
router.get("/meta", c.meta);
router.get("/person-options", c.personOptions);
router.get("/:table/template", c.template);
router.get("/:table/export", c.exportRows);
router.post("/:table/import", upload.single("file"), c.importExcel);
router.get("/:table", c.list);
router.post("/:table", c.create);
router.put("/:table/:id", c.update);
router.delete("/:table/:id", c.remove);

// خطای multer (مثلاً حجم بیش از ۵ مگابایت) به‌جای ۵۰۰ عمومی پیام روشن بدهد.
router.use((err, req, res, next) => {
  if (err.code === "LIMIT_FILE_SIZE") return res.status(400).json({ error: "حجم فایل نباید بیشتر از ۵ مگابایت باشد." });
  next(err);
});

module.exports = router;
