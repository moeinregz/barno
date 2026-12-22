const { parseItems } = require("../utils/parcelItems");

// FoxPro sometimes appends "// quantity". Product numbers from partners
// have a different namespace from BaseGoods.code, so do not join on them.
function key(value) {
  return String(value ?? "").split("//")[0].normalize("NFKC")
    .replace(/[يى]/g,"ی").replace(/ك/g,"ک")
    .replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)&15))
    .replace(/[\s\u200c-\u200f]/g,"").toLowerCase();
}

async function goodsCategories(db) {
  const rows = await db.baseGoods.findMany({
    select:{name:true, category:true}, where:{category:{not:null}}
  });
  const index = new Map();
  for (const row of rows) {
    const name = key(row.name), category = row.category?.trim();
    if (!name || !category) continue;
    if (!index.has(name)) index.set(name,category);
    else if (key(index.get(name)) !== key(category)) index.set(name,null);
  }
  // Keep display metadata separate from the stored items. Exit report fare
  // reconciliation compares items byte for byte and must survive catalog edits.
  return parcel => {
    const items = parseItems(parcel.items);
    const titles = items?.length ? items.map(it=>it?.title || it?.name) : [parcel.content];
    return titles.map(title=>index.get(key(title)) || null);
  };
}

module.exports = {goodsCategories};
