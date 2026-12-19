const test = require("node:test");
const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");

test("warehouse import matches only unique tracking codes and resolves carrier and dates", async () => {
  const prismaPath = require.resolve("../src/config/prisma");
  const parcels = ["100", "101", "102", "103", "104"].map((trackingCode, i) => ({ id: i + 1, trackingCode }));
  require.cache[prismaPath] = { exports: {
    baseCarrier: { findMany: async () => [{ code: "53", name: "پست اداره" }] },
    parcel: { findMany: async ({ where }) => parcels.filter(p => where.trackingCode.in.includes(p.trackingCode)) },
  } };
  const { previewWarehouseSpreadsheet } = require("../src/controllers/warehouseSpreadsheet.controller");
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet("Stock").addRows([
    ["کد رهگیری", "کد باربری", "شماره رسید باربری", "ارسال شده به مقصد", "تاریخ به مقصد رسیده", "کرایه اعلامی باربری"],
    ["۱۰۰", "۵۳", "00123", "۱۴۰۵/۸/۹", "۱۴۰۵/۸/۱۱", "۱٬۰۰۰"],
    [101, null, "AB"],
    ["102", 53], ["۱۰۲", 53], ["999", 53], [103, 99], [104, 53, "", "1405/13/1"],
  ]);
  const file = { buffer: await workbook.xlsx.writeBuffer() };
  const run = async role => {
    let output;
    await previewWarehouseSpreadsheet({ params: {}, user: { role }, file },
      { json(value) { output = value; } }, err => { throw err; });
    return output.rows;
  };
  const rows = await run("ADMIN");
  assert.deepEqual(rows.filter(r => r.fields).map(r => r.id), [1, 2]);
  assert.deepEqual(rows[0].fields, { carrierName: "پست اداره", receiptNumber: "00123",
    dispatchDate: "2026-10-31", arrivedDate: "2026-11-02", declaredCarrierFreightCost: "1000" });
  assert.deepEqual(rows[1].fields, { receiptNumber: "AB" });
  assert.ok(rows.slice(2).every(r => r.error));
  assert.match((await run("EMPLOYEE"))[0].error, /مدیر/);
});
