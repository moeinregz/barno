const router = require("express").Router();
const { rateLimit, clientIpKey } = require("../middleware/rateLimit");
const { getConfirm, postConfirm } = require("../controllers/publicConfirm.controller");

const win = 10 * 60_000;
router.get("/:code/:sig", rateLimit({ windowMs: win, max: 60, keyFn: clientIpKey }), getConfirm);
router.post("/:code/:sig", rateLimit({ windowMs: win, max: 15, keyFn: clientIpKey }), postConfirm);

module.exports = router;
