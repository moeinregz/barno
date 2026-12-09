const router = require("express").Router();
const { trackShipment } = require("../controllers/track.controller");

router.get("/:code", trackShipment);

module.exports = router;
