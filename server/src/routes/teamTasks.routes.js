const files = require("../services/taskFiles");
const router = require("express").Router();
const prisma = require("../config/prisma");
const { verifyToken, requireRole } = require("../middleware/auth");
const { emitTopics } = require("../realtime");
const { teams, roles, memberTeams, validTeam, access, transition, text, fail } = require("../services/teamTasks");

router.use(verifyToken, requireRole(...roles));
const active = { isActive: true, role: { in: roles } };
async function directory(db) {
  const users = await db.user.findMany({ where: active, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } });
  const links = await db.taskMember.findMany();
  return users.map(u => ({ ...u, teams: memberTeams({ ...u, teams: links.filter(l => l.userId === u.id).map(l => l.team) }) }));
}
const handle = fn => async (req, res, next) => {
  try {
    const users = await directory(prisma);
    const me = users.find(u => u.id === req.user.id);
    if (!me) fail("دسترسی ندارید.", 403);
    const result = await fn(req, me, users, res);
    if (req.method !== "GET") emitTopics(["tasks", "notifications"]);
    if (!res.headersSent) res.json(result);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
};
const idOf = value => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > 2147483647) fail("شناسه نامعتبر است.");
  return n;
};
const recipients = (task, users) => users.filter(u => access(task, u).recipient);
async function notify(db, people, task, title) {
  if (!people.length) return;
  await db.notification.createMany({ data: people.map(u => ({
    userId: u.id, title, body: task.title, link: "/tasks?id=" + task.id,
  })) });
}
router.get("/unanswered", handle(async (req,me)=>{
  const tasks=await prisma.teamTask.findMany({where:{status:"OPEN",OR:[
    {assigneeId:me.id},{toTeam:{in:me.teams},assigneeId:null,senderId:{not:me.id}}
  ]},select:{id:true,title:true,toTeam:true,senderId:true,assigneeId:true,
    events:{where:{action:{in:["REOPEN","COMMENT"]}},orderBy:{id:"desc"},select:{authorId:true,action:true}}},
    orderBy:{updatedAt:"desc"}});
  return {tasks:tasks.filter(t=>{
    if(!access(t,me).recipient)return false;
    for(const e of t.events){
      if(e.action==="REOPEN")break;
      if(e.authorId===me.id)return false;
    }
    return true;
  })
    .map(({id,title})=>({id,title}))};
}));
router.get("/", handle(async (req, me, users) => {
  const where = me.role === "ADMIN" ? {} : { OR: [
    { senderId: me.id },
    { toTeam: { in: me.teams }, OR: [{ assigneeId: null }, { assigneeId: me.id }] },
  ] };
  const tasks = await prisma.teamTask.findMany({ where, orderBy: { updatedAt: "desc" },
    include: { events: { orderBy: { id: "asc" } } } });
  const attachments = await files.list();
  return { teams, users, me, tasks: tasks.map(({trackingCode, ...t}) => ({
    ...t, ...access(t, me), attachment: attachments.get(files.key(t))?.name
  })) };
}));
router.get("/:id/attachment", handle(async (req, me, users, res) => {
  const task = await prisma.teamTask.findUnique({where:{id:idOf(req.params.id)}});
  if (!task || !access(task, me).visible) fail("پیوست پیدا نشد.",404);
  const file = (await files.list()).get(files.key(task));
  if (!file) fail("پیوست پیدا نشد.",404);
  res.set({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Type":"application/octet-stream"});
  await new Promise((resolve,reject) => res.download(file.path,file.name,err => err ? reject(err) : resolve()));
}));
router.put("/members/:id", requireRole("ADMIN"), handle(async (req, me, users) => {
  const userId = idOf(req.params.id);
  const target = users.find(u => u.id === userId);
  const keys = req.body.teams;
  if (me.role !== "ADMIN" || !target || !Array.isArray(keys) || !keys.every(validTeam))
    fail("عضویت معتبر نیست.");
  const assigned = memberTeams({ ...target, teams: keys });
  await prisma.$transaction(async db => {
    const pending = await db.teamTask.findMany({ where: { assigneeId: userId, status: { not: "CLOSED" } }, select: { toTeam: true } });
    if (pending.some(t => t.toTeam!=="PERSONAL" && !assigned.includes(t.toTeam))) fail("این کاربر در تیم، تسک مستقیم باز دارد.");
    await db.taskMember.deleteMany({ where: { userId } });
    if (assigned.length) await db.taskMember.createMany({ data: assigned.map(team => ({ userId, team })) });
  });
  return { ok: true };
}));
router.post("/", files.upload, handle(async (req, me, users) => {
  const personal = req.body.personal === "true";
  const fromTeam = me.role === "ADMIN" ? "MANAGEMENT" : me.role === "WAREHOUSE" ? "WAREHOUSE"
    : Object.keys(teams).find(team => me.teams.includes(team));
  const toTeam = personal ? "PERSONAL" : req.body.toTeam;
  const dueAt = req.body.dueAt ? new Date(req.body.dueAt) : null;
  const repeatMinutes = req.body.repeatMinutes ? Number(req.body.repeatMinutes) : null;
  if (dueAt && !(dueAt > new Date())) fail("زمان اولین هشدار باید در آینده باشد.");
  if (repeatMinutes !== null && (!Number.isInteger(repeatMinutes) || repeatMinutes<1 || repeatMinutes>525600)) fail("فاصله یادآوری نامعتبر است.");
  const nextAlarm = dueAt || (repeatMinutes ? new Date(Date.now()+repeatMinutes*60000) : null);
  const title = text(req.body.title, 180);
  if (!title || (!personal && (!me.teams.includes(fromTeam) || !validTeam(toTeam)))) fail("عنوان و تیم مقصد را مشخص کنید.");
  const assigneeId = personal ? me.id : req.body.assigneeId ? idOf(req.body.assigneeId) : null;
  if (!personal && assigneeId === me.id) fail("برای ارجاع به خودتان، تسک شخصی را انتخاب کنید.");
  const data = { dueAt, nextAlarm, repeatMinutes, fromTeam:fromTeam||"PERSONAL", toTeam, senderId: me.id, senderName: me.name, assigneeId, title,
    description: text(req.body.description, 5000) };
  const people = recipients(data, users);
  if (!people.length) fail("تیم مقصد عضو دریافت‌کننده ندارد. عضویت تیم را بررسی کنید.");
  if (assigneeId) data.assigneeName = people[0].name;
  let saved;
  try {
    return await prisma.$transaction(async db => {
      const task = await db.teamTask.create({ data });
      if (req.file) saved = await files.save(task, req.file);
      await notify(db, people, task, "تسک جدید از " + me.name);
      return { id: task.id };
    });
  } catch (error) {
    if (saved) await files.discard(saved).catch(console.error);
    throw error;
  }
}));
router.post("/:id/events", handle(async (req, me, users) => {
  const id = idOf(req.params.id);
  const { action, version } = req.body;
  const message = text(req.body.text, 5000);
  return prisma.$transaction(async db => {
    const task = await db.teamTask.findUnique({ where: { id } });
    if (!task || !access(task, me).visible) fail("تسک پیدا نشد.", 404);
    const status = transition(task, me, action, message);
    const stale = () => fail("تسک تغییر کرده است. فهرست را به‌روز کنید.", 409);
    if (version !== task.version) stale();
    const update = await db.teamTask.updateMany({ where: { id, version }, data: { status, ...(action==="COMMENT"?{}:{nextAlarm:status==="OPEN" ? (task.repeatMinutes?new Date(Date.now()+task.repeatMinutes*60000):null) : null}), version: { increment: 1 } } });
    if (!update.count) stale();
    await db.taskEvent.create({ data: { taskId: id, authorId: me.id, authorName: me.name, action, text: message } });
    const labels = { COMMENT: "بازخورد جدید", DONE: "انجام شد، منتظر تأیید شما", APPROVE: "تسک تأیید و بسته شد", REOPEN: "تسک برای اصلاح برگشت" };
    await notify(db, task.senderId === me.id ? recipients(task, users) : [{ id: task.senderId }], task, labels[action]);
    return { status };
  });
}));
module.exports = router;
