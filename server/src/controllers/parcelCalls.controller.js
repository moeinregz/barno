// «اطلاعات تماس‌های گرفته‌شده» روی هر گیرنده (معادل فرم CRM/ERM در فاکس‌پرو): تماس‌ها، اشکال‌ها، علت و مقصر و مبلغ خسارت.
const prisma = require("../config/prisma");

const RESULTS = ["ANSWERED", "NO_ANSWER", "NOT_RECEIVED", "WRONG_NUMBER"];
const PARTIES = ["RECEIVER", "UNLOADER"];
const CAUSES = ["DAMAGED", "WRONG_SEND", "REGISTRATION", "DELAY", "NO_UNLOAD_RESPONSE", "EXTRA_PAYMENT", "RETURN_TEHRAN", "MISSING_GOODS", "MISC"];
const BLAMES = ["SENDER", "CARRIER", "UNLOADER", "BARNO"];

const json = (v) => { try { return v ? JSON.parse(v) : []; } catch { return []; } };
const pid = (req) => Number(req.params.parcelId);
const ok = (res, data) => res.json(data);
const fail = (res, err) => { console.error("parcelCalls:", err.message); res.status(500).json({ error: "خطا در ثبت اطلاعات تماس." }); };

async function overview(parcelId) {
  const parcel = await prisma.parcel.findUnique({
    where: { id: parcelId },
    select: {
      id: true, trackingCode: true, receiverName: true, receiverPhone: true, receiverCity: true, issueCauses: true, issueBlames: true, damageAmount: true, issueResolved: true,
      calls: { orderBy: { callDate: "desc" } }, issues: { orderBy: { issueDate: "desc" } },
    },
  });
  if (!parcel) return null;
  return {
    parcel: { id: parcel.id, trackingCode: parcel.trackingCode, receiverName: parcel.receiverName, receiverPhone: parcel.receiverPhone, receiverCity: parcel.receiverCity },
    calls: parcel.calls, issues: parcel.issues,
    info: { causes: json(parcel.issueCauses), blames: json(parcel.issueBlames), damageAmount: parcel.damageAmount, resolved: parcel.issueResolved },
  };
}

async function get(req, res) {
  try {
    const data = await overview(pid(req));
    if (!data) return res.status(404).json({ error: "مرسوله پیدا نشد." });
    ok(res, data);
  } catch (err) { fail(res, err); }
}

async function addCall(req, res) {
  try {
    const b = req.body || {};
    const text = String(b.text || "").trim();
    if (!text) return res.status(400).json({ error: "متن تماس را بنویسید." });
    const result = RESULTS.includes(b.result) ? b.result : "ANSWERED";
    const flags = result === "ANSWERED" ? { delivered: Boolean(b.delivered), hasReturn: Boolean(b.hasReturn), hasRefund: Boolean(b.hasRefund) } : { delivered: false, hasReturn: false, hasRefund: false };
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const call = await prisma.parcelCall.create({
      data: {
        parcelId: pid(req),
        callDate: b.callDate ? new Date(b.callDate) : now,
        callTime: String(b.callTime || hhmm).slice(0, 8),
        caller: req.user?.name || req.user?.username || null,
        party: PARTIES.includes(b.party) ? b.party : "RECEIVER",
        result,
        text,
        ...flags,
      },
    });
    res.status(201).json({ call });
  } catch (err) { fail(res, err); }
}

async function removeCall(req, res) {
  try { await prisma.parcelCall.delete({ where: { id: Number(req.params.id) } }); ok(res, { ok: true }); } catch (err) { fail(res, err); }
}

async function addIssue(req, res) {
  try {
    const text = String(req.body?.text || "").trim();
    if (!text) return res.status(400).json({ error: "متن اشکال را بنویسید." });
    const issue = await prisma.parcelIssue.create({ data: { parcelId: pid(req), text, issueDate: req.body.issueDate ? new Date(req.body.issueDate) : new Date() } });
    await prisma.parcel.update({ where: { id: pid(req) }, data: { hasIssue: true } });
    res.status(201).json({ issue });
  } catch (err) { fail(res, err); }
}

async function removeIssue(req, res) {
  try {
    const issue = await prisma.parcelIssue.delete({ where: { id: Number(req.params.id) } });
    const left = await prisma.parcelIssue.count({ where: { parcelId: issue.parcelId } });
    if (!left) await prisma.parcel.update({ where: { id: issue.parcelId }, data: { hasIssue: false } });
    ok(res, { ok: true });
  } catch (err) { fail(res, err); }
}

// علت‌ها، مقصران، مبلغ خسارت و «مشکل برطرف شده است»
async function saveInfo(req, res) {
  try {
    const b = req.body || {};
    const dmg = b.damageAmount === "" || b.damageAmount == null ? null : Number(b.damageAmount);
    await prisma.parcel.update({
      where: { id: pid(req) },
      data: {
        issueCauses: JSON.stringify((b.causes || []).filter((c) => CAUSES.includes(c))),
        issueBlames: JSON.stringify((b.blames || []).filter((c) => BLAMES.includes(c))),
        damageAmount: Number.isFinite(dmg) ? dmg : null,
        issueResolved: Boolean(b.resolved),
      },
    });
    ok(res, await overview(pid(req)));
  } catch (err) { fail(res, err); }
}

module.exports = { get, addCall, removeCall, addIssue, removeIssue, saveInfo };
