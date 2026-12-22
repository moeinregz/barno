const test=require("node:test");
const assert=require("node:assert/strict");
const {goodsCategories}=require("../src/services/goodsCategories");

test("Catalog categories follow item order, legacy titles and Persian digits without changing exit fare data", async()=>{
  let queries=0;
  const get=await goodsCategories({baseGoods:{findMany:async()=>{
    queries++;
    return [{name:"کیسه بزرگ",category:"بسته‌بندی"},{name:"یخچال ۱۲",category:"لوازم خانگی"}];
  }}});
  const parcel={items:[{title:"يخچال 12 // 2"},{title:"یخچال ۱۲۰"},{name:"كيسه‌ بزرگ"}]};
  const before=JSON.stringify(parcel);
  assert.deepEqual(get(parcel),["لوازم خانگی",null,"بسته‌بندی"]);
  assert.deepEqual(get({items:JSON.stringify(parcel.items)}),get(parcel));
  assert.deepEqual(get({content:"یخچال ۱۲"}),["لوازم خانگی"]);
  assert.equal(JSON.stringify(parcel),before);
  assert.equal(queries,1);
});
test("No guessed category for conflicting names, absent categories or unrelated product numbers",async()=>{
  const get=await goodsCategories({baseGoods:{findMany:async()=>[
    {name:"کالا",category:"الف"},{name:"كالا",category:"ب"},{name:"بسته",category:" "},{name:"کیف",category:"پ",code:"123"}
  ]}});
  assert.deepEqual(get({items:[{title:"کالا"},{title:"بسته"},{title:"چمدان",productCode:"123"}]}),[null,null,null]);
});

test("Catalog changes cannot reset saved per-item exit fares",async()=>{
  const exits=require("../src/services/exitReports");
  const p={id:7,warehouseExitMode:"CARRIER",items:JSON.stringify([{title:"کت",quantity:1},{title:"کفش",quantity:2}])};
  const old={id:p.id,...exits.unpack(p),goodsCategories:["پوشاک","کفش"],fares:[12000,34000]};
  const [saved]=exits.prepare([p],{rows:[old]},false);
  p.exitReportData=JSON.stringify(saved.report);
  assert.equal("goodsCategories" in saved.report,false);
  const current=await goodsCategories({baseGoods:{findMany:async()=>[{name:"کت",category:"مردانه"}]}});
  const updated={id:p.id,...exits.unpack(p),goodsCategories:current(p)};
  assert.deepEqual(updated.goodsCategories,["مردانه",null]);
  assert.deepEqual(exits.prepare([p],{rows:[updated]},false)[0].report.fares,old.fares);
});
