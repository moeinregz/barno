const today = () => new Date(Date.now() + 210 * 60000).toISOString().slice(0, 10);
const active = (r, day) => (!r.fromDate || r.fromDate <= day) && (!r.toDate || day <= r.toDate);
const amount = (base, percent) => Math.round(base * (10000 + Math.round(percent * 100)) / 10000);
const overlap = (start, end) => ({ fromDate: { lte: end }, toDate: { gte: start } });

function validate(input) {
  const {sender, fromDate, toDate, percent} = input;
  const valid = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
  const fail = error => { throw Object.assign(new Error(error), {status:400}); };
  if (typeof sender !== "string" || !sender.trim() || sender.length > 191) fail("شرکت را انتخاب کنید.");
  if (!valid(fromDate) || !valid(toDate) || fromDate > toDate) fail("بازه تاریخ معتبر نیست.");
  if (!Number.isFinite(percent) || percent <= 0 || percent > 1000 || Math.round(percent*100)/100 !== percent)
    fail("درصد افزایش باید مثبت و حداکثر ۱۰۰۰ با دو رقم اعشار باشد.");
  return {sender:sender.trim(),fromDate,toDate,percent};
}

async function saveIncrease(db,input,userId,id) {
  const data=validate(input);
  const {sender,fromDate,toDate}=data;
  const fail = message => { throw Object.assign(new Error(message),{status:409}); };
  try {
    return await db.$transaction(async tx=>{
      const count=await tx.baseFreightRate.count({where:{sender,AND:[
        {OR:[{fromDate:null},{fromDate:""},{fromDate:{lte:toDate}}]},
        {OR:[{toDate:null},{toDate:""},{toDate:{gte:fromDate}}]},
        {OR:["freight","postFreight","returnFreight"].map(key=>({[key]:{gt:0}}))}
      ]}});
      if (!count) fail("برای این شرکت در بازه انتخابی کرایه‌ای ثبت نشده است.");
      const conflict=await tx.freightIncrease.findFirst({where:{sender,...overlap(fromDate,toDate),...(id?{id:{not:id}}:{})}});
      if (conflict) fail("برای این شرکت در بخشی از این بازه افزایش ثبت شده است. بازه قبلی را ویرایش کنید.");
      if(id){
        const existing=await tx.freightIncrease.findUnique({where:{id}});
        if(!existing || existing.sender!==sender) fail("بازه انتخابی پیدا نشد.");
        await tx.freightIncrease.update({where:{id},data});
      }else{
        await tx.freightIncrease.create({data:{...data,createdBy:userId}});
      }
      // Retire the legacy company-wide setting only once its replacement is saved.
      await tx.baseCustomer.updateMany({where:{name:sender,freightRise:{not:null}},data:{freightRise:null}});
      return {count};
    },{isolationLevel:"Serializable"});
  } catch(e){
    if (["P2002","P2034","P2025"].includes(e.code)) fail("نرخ‌ها هم‌زمان تغییر کردند. فهرست را دوباره بررسی کنید.");
    throw e;
  }
}
module.exports={today,active,amount,validate,saveIncrease};
