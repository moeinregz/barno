// SQLite (via Prisma) has no native Json column type, so Parcel.items is
// stored as a plain JSON string. These helpers keep that serialization in
// one place: stringify before writing, parse before sending to the client.

function stringifyItems(items) {
  if (items === undefined) return undefined;
  if (items === null || items === "") return null;
  if (typeof items === "string") return items; // already a JSON string
  try {
    return JSON.stringify(items);
  } catch {
    return null;
  }
}

function parseItems(raw) {
  if (!raw) return null;
  if (Array.isArray(raw)) return raw; // already parsed
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// Returns a shallow copy of a parcel with `items` parsed back into an array,
// safe to call on any parcel-shaped object (including nested in an invoice).
function withParsedItems(parcel) {
  if (!parcel) return parcel;
  return { ...parcel, items: parseItems(parcel.items) };
}

module.exports = { stringifyItems, parseItems, withParsedItems };
