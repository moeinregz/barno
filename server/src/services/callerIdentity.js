const { toEnglishDigits } = require("../utils/refs");

// Strict Iranian mobile/landline normalization; never match using a partial
// suffix, a short extension, or a concatenation of multiple phone numbers.
function normalizeCallerPhone(raw) {
  if (typeof raw !== "string" || raw.length > 64) return null;
  let s = toEnglishDigits(raw).trim();
  if (!/^[+\d()\s\u200e\u200f-]+$/.test(s)) return null;
  s = s.replace(/[()\s\u200e\u200f-]/g, "");
  const national = s.match(/^(?:(?:\+98|0098|98|0))?([1-9]\d{9})$/);
  return national ? "0" + national[1] : null;
}

function exactPhoneVariants(phone) {
  const tail = phone.slice(1);
  const values = new Set([phone, tail, "+98" + tail, "0098" + tail, "98" + tail]);
  // Common legacy formatted values (including Persian and Arabic numerals).
  const prefixes = [["0", tail], ["", tail], ["+98", tail], ["0098", tail], ["98", tail]];
  for (const [prefix, rest] of prefixes) {
    for (const sep of [" ", "-"]) {
      const first = rest.slice(0, 3), middle = rest.slice(3, 6), end = rest.slice(6);
      values.add(prefix + first + sep + middle + sep + end);
      values.add(prefix + first + sep + middle + end);
      if (prefix) values.add(prefix + sep + rest);
      if (prefix && prefix !== "0") values.add(prefix + sep + first + sep + middle + sep + end);
      if (prefix === "0" && !tail.startsWith("9")) {
        values.add("(" + prefix + rest.slice(0, 2) + ")" + sep + rest.slice(2));
        values.add(prefix + rest.slice(0, 2) + sep + rest.slice(2));
      }
    }
  }
  return [...new Set([...values].flatMap(s => [s,
    s.replace(/\d/g, d => String.fromCharCode(0x06f0 + Number(d))),
    s.replace(/\d/g, d => String.fromCharCode(0x0660 + Number(d)))]))];
}

function cleanName(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").normalize("NFC") : "";
}

// Only return a name when the account is still active and every retrieved
// exact match agrees. An old/stolen employee JWT cannot bypass this check.
async function lookupCallerIdentity(db, user, raw) {
  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0 || !["ADMIN", "EMPLOYEE"].includes(user.role)) {
    return { status: 403 };
  }
  const current = await db.user.findUnique({ where: { id: user.id }, select: { role: true, isActive: true } });
  if (!current?.isActive || current.role !== user.role || !["ADMIN", "EMPLOYEE"].includes(current.role)) {
    return { status: 403 };
  }
  const phone = normalizeCallerPhone(raw);
  if (!phone) return { status: 200, body: { name: null, ambiguous: false } };
  const variants = exactPhoneVariants(phone);
  // Group in the DB to avoid returning historical parcel rows. If the
  // conservative cap is filled, don't claim identity: additional names may
  // exist. No address, shipment details, or record IDs leave the server.
  const [parcels, profiles] = await Promise.all([
    db.parcel.groupBy({
      by: ["receiverName"],
      where: { receiverName: { not: "" }, OR: [{ receiverPhone: { in: variants } }, { receiverTel: { in: variants } }] },
      orderBy: { receiverName: "asc" }, take: 3,
    }),
    db.receiverProfile.groupBy({
      by: ["name"], where: { name: { not: "" }, phone: { in: variants } },
      orderBy: { name: "asc" }, take: 3,
    }),
  ]);
  const names = [...new Set([...parcels.map(x => cleanName(x.receiverName)), ...profiles.map(x => cleanName(x.name))].filter(Boolean))];
  const ambiguous = names.length > 1 || parcels.length >= 3 || profiles.length >= 3;
  return { status: 200, body: { name: !ambiguous && names.length === 1 ? names[0].slice(0,160) : null, ambiguous } };
}

module.exports = { normalizeCallerPhone, exactPhoneVariants, lookupCallerIdentity };
