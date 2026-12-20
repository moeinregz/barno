const teams = {
  REGISTRATION: "ثبت", SUPPORT: "پشتیبانی", FINANCE: "مالی",
  WAREHOUSE: "انبار", MARKETING: "بازاریابی", DISTRIBUTION: "پخش", MANAGEMENT: "مدیریت",
};
const roles = ["ADMIN", "EMPLOYEE", "WAREHOUSE"];
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const validTeam = key => typeof key === "string" && Object.hasOwn(teams, key);
const text = (value, limit) => {
  if (value == null) return "";
  if (typeof value !== "string" || value.trim().length > limit) fail("طول یا قالب متن معتبر نیست.");
  return value.trim();
};
const memberTeams = user => [...new Set([...(user.role === "ADMIN" ? ["MANAGEMENT"] : user.role === "WAREHOUSE" ? ["WAREHOUSE"] : []), ...user.teams])];
function access(task, user) {
  const sender = task.senderId === user.id;
  const recipient = (task.assigneeId === user.id && sender) || !sender && memberTeams(user).includes(task.toTeam) &&
    (task.assigneeId == null || task.assigneeId === user.id);
  return { sender, recipient, visible: sender || recipient || user.role === "ADMIN" };
}
function transition(task, user, action, message) {
  const { sender, recipient } = access(task, user);
  if (!sender && !recipient) fail("اجازه تغییر این تسک را ندارید.", 403);
  if (task.status === "CLOSED") fail("تسک بسته شده است.", 409);
  if (action === "COMMENT" && message) return task.status;
  if (recipient && action === "DONE" && task.status === "OPEN") return sender ? "CLOSED" : "REVIEW";
  if (sender && task.status === "REVIEW") {
    if (action === "APPROVE") return "CLOSED";
    if (action === "REOPEN" && message) return "OPEN";
  }
  fail("درخواست معتبر نیست. برای بازخورد یا بازگشت به تیم، متن وارد کنید.");
}
module.exports = { teams, roles, memberTeams, validTeam, access, transition, text, fail };
