const prisma = require("../config/prisma");

// آخرین نوتیف‌های کاربر لاگین‌شده (برای زنگوله‌ی داخل پنل) - جدیدترین‌ها اول.
async function listMyNotifications(req, res) {
  const items = await prisma.notification.findMany({
    where: { userId: req.user.id },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  const unreadCount = await prisma.notification.count({
    where: { userId: req.user.id, isRead: false },
  });
  res.json({ items, unreadCount });
}

async function markNotificationRead(req, res) {
  const id = Number(req.params.id);
  const notif = await prisma.notification.findUnique({ where: { id } });
  if (!notif || notif.userId !== req.user.id) {
    return res.status(404).json({ error: "نوتیفیکیشن پیدا نشد." });
  }
  const updated = await prisma.notification.update({ where: { id }, data: { isRead: true } });
  res.json({ notification: updated });
}

async function markAllNotificationsRead(req, res) {
  await prisma.notification.updateMany({
    where: { userId: req.user.id, isRead: false },
    data: { isRead: true },
  });
  res.json({ ok: true });
}

module.exports = { listMyNotifications, markNotificationRead, markAllNotificationsRead };
