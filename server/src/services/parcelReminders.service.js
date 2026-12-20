const prisma = require("../config/prisma");
const { emitTopics, emitToUser } = require("../realtime");

const minutesLater = (date, minutes) => new Date(date.getTime() + minutes * 60_000);

async function processDueParcelReminders(now = new Date()) {
  const due = await prisma.parcelReminder.findMany({
    where: { nextAt: { lte: now }, user: { isActive: true, role: { in: ["ADMIN", "EMPLOYEE"] } } },
    orderBy: { nextAt: "asc" },
    include: { parcel: { select: { receiverName: true, trackingCode: true } } },
    take: 100,
  });
  let emitted = false;
  for (const reminder of due) {
    const { parcel, ...schedule } = reminder;
    const notification = await prisma.$transaction(async (db) => {
      // Zero denotes a single alarm. Claim it atomically with notification creation.
      const claimed = schedule.intervalMinutes === 0
        ? await db.parcelReminder.deleteMany({ where: schedule })
        : await db.parcelReminder.updateMany({
        where: schedule,
        data: { nextAt: minutesLater(now, schedule.intervalMinutes) },
      });
      if (!claimed.count) return null;
      return db.notification.create({
        data: {
          userId: schedule.userId,
          title: `یادآوری پیگیری گیرنده · ${parcel.receiverName}`.slice(0, 191),
          body: `کد رهگیری ${parcel.trackingCode}`,
          link: `/crm?recipient=${schedule.parcelId}`,
        },
      });
    });
    if (notification) {
      emitted = true;
      emitToUser(schedule.userId, "notification:new", { ...notification, kind: "PARCEL_REMINDER" });
    }
  }
  if (emitted) emitTopics(["notifications"]);
}

module.exports = { minutesLater, processDueParcelReminders };
