const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const { readSingleUpload, handleUpload } = require("../controllers/upload.controller");

router.post("/", verifyToken, requireRole("ADMIN", "EMPLOYEE", "COMPANY"), readSingleUpload, handleUpload);

module.exports = router;
