const prisma = require("../config/prisma");
const { minutesLater } = require("../services/parcelReminders.service");

const validId = (id) => Number.isSafeInteger(id) && id > 0 && id <= 2147483647;
const keyOf = (req) => ({ userId: req.user.id, parcelId: Number(req.params.id) });

async function get(req, res) {
  const key = keyOf(req);
  if (!validId(key.parcelId)) return res.status(400).json({ error: "گیرنده معتبر نیست." });
  const reminder = await prisma.parcelReminder.findUnique({ where: { userId_parcelId: key } });
  res.json({ reminder });
}

async function save(req, res) {
  const key = keyOf(req);
  const intervalMinutes = req.body?.intervalMinutes;
  if (!validId(key.parcelId) || !validId(intervalMinutes)) {
    return res.status(400).json({ error: "فاصلهٔ یادآوری را به دقیقه و به‌صورت عدد صحیح وارد کنید." });
  }
  const nextAt = req.body.startAt ? new Date(req.body.startAt) : minutesLater(new Date(), intervalMinutes);
  if (!(nextAt > new Date()) || intervalMinutes>525600) return res.status(400).json({error:"زمان آینده و فاصله حداکثر یک سال انتخاب کنید."});
  try {
    const reminder = await prisma.parcelReminder.upsert({
      where: { userId_parcelId: key },
      create: { ...key, intervalMinutes, nextAt },
      update: { intervalMinutes, nextAt },
    });
    res.json({ reminder });
  } catch (error) {
    if (error.code === "P2003") return res.status(404).json({ error: "گیرنده پیدا نشد." });
    throw error;
  }
}

async function remove(req, res) {
  const key = keyOf(req);
  if (!validId(key.parcelId)) return res.status(400).json({ error: "گیرنده معتبر نیست." });
  await prisma.parcelReminder.deleteMany({ where: key });
  res.json({ reminder: null });
}

module.exports = { get, save, remove };
