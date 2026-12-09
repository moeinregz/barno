// گزارش «چه شهرها و کالاهایی هنوز به کد پاکشوما تطبیق نخورده‌اند؟» روی داده‌ی واقعی دیتابیس.
// فقط می‌خواند، چیزی تغییر نمی‌دهد.
//   node src/scripts/pakshomaMappingReport.js          (فقط شرکت‌های PAKSHOMA_PARTNER_IDS؛ اگر خالی بود همه)
//   node src/scripts/pakshomaMappingReport.js --all    (همه‌ی مرسوله‌ها)
// خروجی: فهرست نام شهر / نام کالایی که match آن none یا ambiguous (شهر) / group یا none (کالا) است،
// همراه تعداد تکرار؛ از روی آن‌ها pakshomaCityOverrides.json را کامل کنید یا از پاکشوما کد کالا بخواهید.
require("dotenv").config();
const prisma = require("../config/prisma");
const { resolveCity, resolveProduct, candidateSubGroups } = require("../utils/pakshomaCodes");
const { parseItems } = require("../utils/parcelItems");

const ids = (process.env.PAKSHOMA_PARTNER_IDS || "").split(",").map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n > 0);
const all = process.argv.includes("--all") || ids.length === 0;

const top = (map, n = 40) => [...map.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, n);

(async () => {
  const parcels = await prisma.parcel.findMany({
    where: all ? {} : { invoice: { partnerCompanyId: { in: ids } } },
    select: { receiverCity: true, items: true },
  });
  console.log(`مرسوله‌های بررسی‌شده: ${parcels.length} ${all ? "(همه)" : `(شرکت‌های ${ids.join(",")})`}`);

  const cityStat = new Map(); // نام -> { count, match }
  const itemStat = new Map();
  const cityMatches = {};
  const itemMatches = {};
  for (const p of parcels) {
    const c = resolveCity(p.receiverCity);
    if (c) {
      cityMatches[c.match] = (cityMatches[c.match] || 0) + 1;
      if (c.match === "none" || c.match === "ambiguous") {
        const e = cityStat.get(p.receiverCity) || { count: 0, match: c.match };
        e.count++; cityStat.set(p.receiverCity, e);
      }
    }
    for (const it of parseItems(p.items) || []) {
      const name = String(it.title ?? it.name ?? "").trim();
      if (!name) continue;
      const r = resolveProduct(name);
      itemMatches[r.match] = (itemMatches[r.match] || 0) + 1;
      if (r.match === "none" || r.match === "group") {
        const e = itemStat.get(name) || { count: 0, match: r.match };
        e.count++; itemStat.set(name, e);
      }
    }
  }
  console.log("\nنتیجه‌ی تطبیق شهر:", JSON.stringify(cityMatches));
  console.log("نتیجه‌ی تطبیق کالا (به تفکیک قلم):", JSON.stringify(itemMatches));
  console.log("\n--- شهرهای بدون کد (پرتکرارترین‌ها) ---");
  top(cityStat).forEach(([n, e]) => console.log(`${e.count}\t${e.match}\t${n}`));
  console.log("\n--- کالاهای بدون کد زیرگروه (پرتکرارترین‌ها) ---");
  top(itemStat).forEach(([n, e]) => {
    console.log(`${e.count}\t${e.match}\t${n}`);
    const c = candidateSubGroups(n);
    if (c.length) console.log(`\t   گزینه‌های هم‌نام: ${c.map((x) => `${x.subGroupCode} ${x.subGroupTitle}`).join(" | ")}`);
  });
  console.log('\nبرای تطبیق دستی، در src/data/pakshomaProductOverrides.json بنویسید: [{ "name": "نام کالا", "subGroupCode": 10402 }]');
  await prisma.$disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
