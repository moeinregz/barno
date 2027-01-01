const { record } = require("./manualFields");
const fields = ["receiverConsentedDeliveryFee", "receiverConsentedUnloadingFee"];
const error = (status,message) => Object.assign(new Error(message),{status});
const staff = role => ["ADMIN","EMPLOYEE"].includes(role);
const values = row => Object.fromEntries(fields.map(key => [key,row[key] === true]));

// An explicit, independent manual statement about the recipient's payment.
// This does not edit amounts, settle accounts, charge cash, or send an SMS.
async function updateReceiverPaymentConsent(db,id,body,user) {
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw error(400,"شناسه گیرنده معتبر نیست.");
  if (!user || !Number.isSafeInteger(user.id) || !staff(user.role)) throw error(403,"شما اجازه تغییر این اطلاعات را ندارید.");
  const current = await db.user.findUnique({where:{id:user.id},select:{role:true,isActive:true}});
  if (!current?.isActive || current.role !== user.role || !staff(current.role)) throw error(403,"شما اجازه تغییر این اطلاعات را ندارید.");
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      !Object.keys(body).length || Object.keys(body).some(key => !fields.includes(key) || typeof body[key] !== "boolean"))
    throw error(400,"فقط تیک‌های رضایت پرداخت با مقدار بله/خیر پذیرفته می‌شوند.");

  // Compare and retry if the user, the other drawer, or FoxPro writes in
  // between. Do not overwrite unrelated amounts or either other consent flag.
  for (let attempt=0;attempt<4;attempt++) {
    const previous = await db.parcel.findUnique({where:{id},select:{id:true,updatedAt:true,manualFields:true,
      receiverConsentedDeliveryFee:true,receiverConsentedUnloadingFee:true}});
    if (!previous) throw error(404,"گیرنده پیدا نشد.");
    const data = Object.fromEntries(Object.entries(body).filter(([key,value])=>previous[key]!==value));
    if (!Object.keys(data).length) return values(previous);
    record(previous,data); // mark local fields so automated reconcile won't erase them
    const updated = await db.parcel.updateMany({
      where:{id,updatedAt:previous.updatedAt,manualFields:previous.manualFields},
      data,
    });
    if (updated.count===1) return values({...previous,...data});
  }
  throw error(409,"اطلاعات گیرنده همزمان تغییر کرده است. دوباره تلاش کنید.");
}
module.exports = {updateReceiverPaymentConsent,fields,values};
