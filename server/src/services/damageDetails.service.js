const prisma = require("../config/prisma");
const { parseItems } = require("../utils/parcelItems");

async function withDamageDetails(entries, parcelIdOf) {
  const ids = [...new Set(entries.map(parcelIdOf).filter((id) => Number.isSafeInteger(id) && id > 0))];
  if (!ids.length) return entries;
  const parcels = await prisma.parcel.findMany({
    where: { id: { in: ids } },
    select: {
      id: true, receiptNumber:true, content: true, items: true, issueDescription: true,
      issues: { select: { text: true }, orderBy: { issueDate: "desc" } },
      calls: { where: { text: { not: null } }, orderBy: { callDate: "desc" }, take: 1, select: { text: true } },
    },
  });
  const details = new Map(parcels.map((p) => [p.id, {
    receiptNumber:p.receiptNumber,
    goods: (parseItems(p.items) || []).map((item) => item.title).filter(Boolean).join("، ") || p.content,
    issueText: [...new Set([p.issueDescription, ...p.issues.map((issue) => issue.text)].filter(Boolean))].join(" · ") || p.calls[0]?.text,
  }]));
  return entries.map((entry) => ({ ...entry, damageDetail: details.get(parcelIdOf(entry)) }));
}

module.exports = { withDamageDetails };
