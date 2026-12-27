const {isPakshomaInvoice}=require("../utils/pakshomaInvoice");
const {normalizeIranMobile}=require("../utils/phone");
const {normalizeCode}=require("../utils/refs");
const {generateOtpCode}=require("../utils/otp");
const {createHmac,timingSafeEqual}=require("node:crypto");
const {stat}=require("node:fs/promises");
const path=require("node:path");

const modes=["MANUAL","RECEIPT","CODE"];
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
function parseModes(value){
  if(!value)return null;
  const parts=value.split(",");
  if(parts.some(m=>!modes.includes(m)))fail(400,"روش تأیید تحویل معتبر نیست.");
  return [...new Set(parts)];
}
async function policy(db,invoice){
  const name=invoice.partnerCompany?.name||invoice.companyName||invoice.senderName;
  let rows=name?await db.baseCustomer.findMany({where:{name},select:{deliveryProofMethods:true}}):[];
  if(name&&!rows.length){
    const {customerKey}=require("./tariffs");
    const configuredRows=await db.baseCustomer.findMany({where:{deliveryProofMethods:{not:null}},select:{name:true,deliveryProofMethods:true}});
    rows=configuredRows.filter(c=>customerKey(c.name)===customerKey(name));
  }
  const pakshoma=isPakshomaInvoice(invoice);
  const configured=rows.map(r=>parseModes(r.deliveryProofMethods)).filter(Boolean);
  const allowed=configured.length?modes.filter(m=>configured.every(list=>list.includes(m))):pakshoma?["RECEIPT"]:modes;
  return {allowed,pakshoma,configured:configured.length>0};
}
function digest(id,phone,code){
  return createHmac("sha256",process.env.JWT_SECRET).update(`delivery:${id}:${phone}:${code}`).digest("hex");
}
async function issue(db,p,send){
  const phone=normalizeIranMobile(p.receiverPhone);
  if(!phone)fail(400,"شماره همراه گیرنده معتبر نیست.");
  const code=generateOtpCode(), now=new Date(), hash=digest(p.id,phone,code);
  try {
    await db.$transaction(async tx=>{
      const old=await tx.deliveryOtp.findUnique({where:{parcelId:p.id}});
      if(old && now-old.sentAt<60000)fail(429,"برای ارسال دوباره یک دقیقه صبر کنید.");
      const data={hash,phone,sentAt:now,attempts:0};
      await tx.deliveryOtp.upsert({where:{parcelId:p.id},create:{parcelId:p.id,...data},update:data});
    },{isolationLevel:"Serializable"});
  }catch(e){
    if(["P2002","P2034"].includes(e.code))fail(429,"ارسال کد قبلاً درخواست شده است.");
    throw e;
  }
  const result=await send(phone,`بارنو | کد تحویل مرسوله ${p.trackingCode} برابر ${code} است. اعتبار ۵ دقیقه. فقط پس از دریافت کالا کد را اعلام کنید.`);
  if(!result?.sent){
    await db.deliveryOtp.deleteMany({where:{parcelId:p.id,hash}});
    fail(503,"کد ارسال نشد. تنظیمات و اعتبار پنل پیامک را بررسی کنید.");
  }
}
async function verifyOtp(db,p,raw){
  const phone=normalizeIranMobile(p.receiverPhone);
  const code=normalizeCode(raw);
  if(!phone||!/^\d{6}$/.test(code))fail(400,"کد شش‌رقمی گیرنده را وارد کنید.");
  const otp=await db.deliveryOtp.findUnique({where:{parcelId:p.id}});
  if(!otp||otp.phone!==phone||Date.now()-otp.sentAt>=300000)fail(400,"کد منقضی شده یا ارسال نشده است.");
  const where={parcelId:p.id,hash:otp.hash,sentAt:otp.sentAt,attempts:{lt:5}};
  const good=timingSafeEqual(Buffer.from(otp.hash),Buffer.from(digest(p.id,phone,code)));
  if(!good){
    const attempt=await db.deliveryOtp.updateMany({where,data:{attempts:{increment:1}}});
    fail(400,attempt.count?"کد تحویل اشتباه است.":"کد جدید درخواست کنید.");
  }
  if(!(await db.deliveryOtp.deleteMany({where})).count)fail(409,"کد مصرف شده یا تعداد تلاش‌ها تمام شده است.");
}
async function validateProof(db,p,b,user,dir){
  const {allowed,pakshoma}=await policy(db,p.invoice);
  const method=b.proofMethod||(b.deliveryProofPhotoUrl?"RECEIPT":"MANUAL");
  if(!allowed.includes(method))fail(400,"روش تأیید تحویل برای این شرکت مجاز نیست.");
  if(method==="RECEIPT"){
    const url=b.deliveryProofPhotoUrl;
    const filename=typeof url==="string" && /^\/uploads\/([\w-]+\.(?:jpe?g|png|gif|webp|pdf))$/i.exec(url)?.[1];
    const file=filename && await stat(path.join(dir,filename)).catch(()=>null);
    if(!file?.isFile()||!file.size||file.size>5*1024*1024)fail(400,"رسید تحویل معتبر تا ۵ مگابایت بارگذاری کنید.");
    return {deliveryProofPhotoUrl:url};
  }
  if(method==="CODE"){
    if(pakshoma){
      if(p.deliveryCodeStatus==="CONFIRMED")return {};
      const updated=await require("./deliveryCode.service").submitCode(p,b.code,user.name);
      if(updated.deliveryCodeStatus!=="CONFIRMED")fail(400,updated.deliveryCodeStatus==="REJECTED"?"کد توسط پاکشوما رد شد.":"تأیید پاکشوما دریافت نشد. تحویل ثبت نشد.");
    }else await verifyOtp(db,p,b.code);
  }
  return {};
}
module.exports={policy,parseModes,validateProof,issue,verifyOtp};
