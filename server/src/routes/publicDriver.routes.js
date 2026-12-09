const router = require("express").Router();
const { rateLimit, clientIpKey } = require("../middleware/rateLimit");
const { requirePin, getConfig, checkPin, lookup, submit } = require("../controllers/publicDriver.controller");

// محدودیت به‌ازای هر آی‌پی در ۱۰ دقیقه. تلاش رمز سخت‌گیرانه‌تر است.
const win = 10 * 60_000;
const lookupLimit = rateLimit({ windowMs: win, max: 40, keyFn: clientIpKey });
const submitLimit = rateLimit({ windowMs: win, max: 20, keyFn: clientIpKey });
const pinLimit = rateLimit({ windowMs: win, max: 10, keyFn: clientIpKey });

router.get("/config", getConfig);
router.post("/check", pinLimit, checkPin);
router.get("/lookup", lookupLimit, requirePin, lookup);
router.post("/submit", submitLimit, requirePin, submit);

module.exports = router;
