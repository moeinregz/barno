import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build } from "esbuild";

const compiled = await build({
  entryPoints:[fileURLToPath(new URL("../src/components/TaskDetail.jsx",import.meta.url))],
  bundle:true,write:false,format:"cjs",platform:"node",jsx:"automatic",external:["react","lucide-react"],
});
const module = {exports:{}};
new Function("require","module","exports",compiled.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
const TaskDetail=module.exports.default;
const common={id:7,title:"تسک نمونه",description:"شرح نمونه",senderName:"فرستنده نمونه",fromTeam:"MANAGEMENT",toTeam:"REGISTRATION",assigneeName:"گیرنده نمونه",createdAt:"2026-12-19T08:10:00Z",events:[
  {id:1,action:"DONE",authorName:"کارمند آزمایشی",createdAt:"2026-12-19T10:00:00Z",text:""},
  {id:2,action:"COMMENT",authorName:"کارمند آزمایشی",createdAt:"2026-12-19T10:05:00Z",text:"جزئیات بازخورد"},
  {id:3,action:"APPROVE",authorName:"مدیر آزمایشی",createdAt:"2026-12-19T10:10:00Z",text:""},
]};
const render=(item,message="")=>renderToStaticMarkup(React.createElement(TaskDetail,{item:{...common,...item},teams:{MANAGEMENT:"مدیریت",REGISTRATION:"ثبت"},message,setMessage(){},submit(){},onBack(){},onDownload(){},busy:false}));
test("closed task detail renders separate metadata, description, chronological event actions and closure",()=>{
  const html=render({status:"CLOSED",sender:true,recipient:true,attachment:"نمونه.pdf"});
  for (const label of ["تسک نمونه","فرستنده","تیم و گیرنده","زمان ثبت","شرح تسک","تاریخچه پیگیری","جزئیات بازخورد","تأیید و بستن","این تسک تکمیل و بسته شده است.","نمونه.pdf"]) assert.ok(html.includes(label),label);
  assert.ok(html.indexOf("انجام شد")<html.indexOf("جزئیات بازخورد"));
  assert.ok(html.indexOf("جزئیات بازخورد")<html.indexOf("تأیید و بستن"));
  assert.ok(!html.includes("task-response"));
});
test("task detail keeps actions restricted to recipient and sender at correct status",()=>{
  const open=render({status:"OPEN",recipient:true,events:[]},"تست");
  assert.match(open,/<button[^>]*>[^<]*(?:<svg[\s\S]*?<\/svg>)?انجام شد<\/button>/);
  assert.ok(open.includes("ارسال بازخورد"));
  assert.ok(!open.includes("تأیید و بستن"));
  const review=render({status:"REVIEW",sender:true,recipient:false,events:[]},"تست");
  assert.ok(review.includes("تأیید و بستن") && review.includes("بازگشت برای اصلاح"));
  const readOnly=render({status:"OPEN",sender:false,recipient:false,events:[]});
  assert.ok(!readOnly.includes("task-response"));
});
