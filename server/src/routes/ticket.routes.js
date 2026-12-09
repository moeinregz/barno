const router = require("express").Router();
const { verifyToken, requireRole } = require("../middleware/auth");
const { listTickets, getTicket, createTicket, replyToTicket, updateTicketStatus, confirmCloseTicket } = require("../controllers/ticket.controller");

router.use(verifyToken, requireRole("ADMIN", "EMPLOYEE", "COMPANY"));

router.get("/", listTickets);
router.get("/:id", getTicket);
router.post("/:id/messages", replyToTicket);
router.post("/:id/confirm-close", requireRole("COMPANY"), confirmCloseTicket);
router.post("/", requireRole("COMPANY", "ADMIN", "EMPLOYEE"), createTicket);
router.patch("/:id/status", requireRole("ADMIN", "EMPLOYEE"), updateTicketStatus);

module.exports = router;
