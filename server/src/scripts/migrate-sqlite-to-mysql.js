// انتقال یک‌بارهٔ همه‌ی داده‌ها از دیتابیس قدیمی SQLite به MySQL.
//
// پیش‌نیازها (دقیقاً به این ترتیب - راهنمای کامل در README):
//   1) توی .env:  DATABASE_URL="mysql://USER:PASS@localhost:3306/DBNAME"
//                 SQLITE_DATABASE_URL="file:..."   (همان مقدار قدیمیِ DATABASE_URL)
//   2) npx prisma generate --schema prisma/schema.sqlite.prisma   (کلاینت خواندن SQLite)
//   3) npx prisma db push                                         (ساخت جدول‌ها در MySQL)
//
// اجرا (از پوشه‌ی server):
//   node src/scripts/migrate-sqlite-to-mysql.js           # انتقال (اگر MySQL خالی نباشد، متوقف می‌شود)
//   node src/scripts/migrate-sqlite-to-mysql.js --wipe    # اول MySQL را خالی می‌کند، بعد منتقل می‌کند
//
// فایل SQLite فقط خوانده می‌شود و هیچ تغییری در آن داده نمی‌شود؛ هر وقت خواستید
// می‌توانید با برگرداندن DATABASE_URL به همان فایل، به دیتابیس قبلی برگردید.

require("dotenv").config();
const path = require("path");

const BATCH = 200;

// ترتیب جدول‌ها: هر جدولی که کلید خارجی به جدول دیگری دارد، بعد از آن می‌آید.
function orderModels(models) {
  const byName = new Map(models.map((m) => [m.name, m]));
  const deps = new Map();
  for (const m of models) {
    const d = new Set();
    for (const f of m.fields) {
      if (f.relationFromFields && f.relationFromFields.length && f.type !== m.name && byName.has(f.type)) d.add(f.type);
    }
    deps.set(m.name, d);
  }
  const ordered = [];
  const done = new Set();
  while (ordered.length < models.length) {
    const ready = models.filter((m) => !done.has(m.name) && [...deps.get(m.name)].every((x) => done.has(x)));
    if (!ready.length) throw new Error("وابستگی حلقه‌ای بین جدول‌ها پیدا شد.");
    for (const m of ready) {
      ordered.push(m);
      done.add(m.name);
    }
  }
  return ordered;
}

const delegateName = (modelName) => modelName[0].toLowerCase() + modelName.slice(1);

async function main() {
  const wipe = process.argv.includes("--wipe");

  if (!/^mysql:/.test(process.env.DATABASE_URL || "")) {
    console.error("❌ DATABASE_URL باید به MySQL اشاره کند (mysql://...).");
    process.exit(1);
  }
  if (!process.env.SQLITE_DATABASE_URL) {
    console.error("❌ SQLITE_DATABASE_URL در .env تنظیم نشده (همان مقدار قدیمیِ DATABASE_URL، مثلاً file:./dev.db).");
    process.exit(1);
  }

  const { Prisma, PrismaClient } = require("@prisma/client");
  let OldClient;
  try {
    OldClient = require(path.join(__dirname, "..", "..", "node_modules", ".prisma", "client-sqlite")).PrismaClient;
  } catch (err) {
    console.error("❌ کلاینت خواندن SQLite ساخته نشده. اول این را بزنید:\n   npx prisma generate --schema prisma/schema.sqlite.prisma");
    process.exit(1);
  }

  const mysql = new PrismaClient();
  const sqlite = new OldClient();

  try {
    const models = orderModels(Prisma.dmmf.datamodel.models);

    // ۱) MySQL باید خالی باشد (یا --wipe)
    let existing = 0;
    for (const m of models) existing += await mysql[delegateName(m.name)].count();
    if (existing > 0) {
      if (!wipe) {
        console.error(`❌ دیتابیس MySQL خالی نیست (${existing} ردیف). اگر مطمئنید، با --wipe اجرا کنید تا اول خالی شود.`);
        process.exit(1);
      }
      console.log("🧹 خالی‌کردن MySQL (--wipe)...");
      for (const m of [...models].reverse()) await mysql[delegateName(m.name)].deleteMany({});
    }

    // ۲) کپی جدول‌ها به ترتیب وابستگی، با حفظ شناسه‌ها
    const report = [];
    for (const m of models) {
      const key = delegateName(m.name);
      const hasId = m.fields.some((f) => f.name === "id");
      let copied = 0;
      let lastId = 0;
      for (;;) {
        const rows = await sqlite[key].findMany({
          where: hasId ? { id: { gt: lastId } } : undefined,
          orderBy: hasId ? { id: "asc" } : undefined,
          take: BATCH,
        });
        if (!rows.length) break;
        try {
          await mysql[key].createMany({ data: rows });
        } catch (err) {
          console.error(`\n❌ خطا هنگام کپی جدول ${m.name} (شناسه‌های ${rows[0].id}..${rows[rows.length - 1].id}):\n${err.message}`);
          process.exit(1);
        }
        copied += rows.length;
        if (!hasId) break;
        lastId = rows[rows.length - 1].id;
        process.stdout.write(`\r  ${m.name}: ${copied}`);
      }
      console.log(`\r✅ ${m.name}: ${copied} ردیف کپی شد.        `);
      report.push({ name: m.name, key });
    }

    // ۳) راستی‌آزمایی: تعداد ردیف‌های هر جدول در دو دیتابیس باید برابر باشد
    console.log("\nبررسی نهایی:");
    let ok = true;
    for (const { name, key } of report) {
      const [a, b] = [await sqlite[key].count(), await mysql[key].count()];
      const same = a === b;
      if (!same) ok = false;
      console.log(`  ${same ? "✅" : "❌"} ${name.padEnd(22)} SQLite=${a}  MySQL=${b}`);
    }
    console.log(ok ? "\n🎉 انتقال کامل و بدون اختلاف انجام شد." : "\n⚠️ بعضی جدول‌ها اختلاف دارند؛ اپ را روشن نکنید و خروجی را بفرستید.");
    process.exitCode = ok ? 0 : 1;
  } finally {
    await mysql.$disconnect();
    await sqlite.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { orderModels, delegateName };
