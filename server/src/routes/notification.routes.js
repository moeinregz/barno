const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const {
  listMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} = require("../controllers/notification.controller");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE", "COMPANY", "WAREHOUSE"));

router.get("/", listMyNotifications);
router.patch("/:id/read", markNotificationRead);
router.patch("/read-all", markAllNotificationsRead);

module.exports = router;
