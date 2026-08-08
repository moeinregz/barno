const router = require("express").Router();
const { createPartnerShipment } = require("../controllers/partner.controller");
const { apiKeyAuth } = require("../middleware/apiKeyAuth");

router.post("/shipments", apiKeyAuth, createPartnerShipment);

module.exports = router;
