const { isSqlServer } = require("../utils/sqlDialect");
const prisma = require("../config/prisma");
const { generateTicketCode } = require("../utils/ticketCode");
const { priorityLabel, statusLabel, isValidStatus, isValidPriority } = require("../utils/ticketMeta");
const { notifyStaffNewTicket, notifyCompanyTicketAnswered } = require("../services/sms.service");
const { emitToUser } = require("../realtime");
const {
  cityFieldsFromText, ticketScopeOf, ticketScopeWhere, ticketMatchesScope, eligibleStaffForTicket,
} = require("../utils/ticketCities");

// کارمندِ حذف‌شده با توکنِ هنوز معتبر: هیچ تیکتی نمی‌بیند.
const NO_ACCESS = { cities: [{ cityKey: "\u0000none", provinceKey: null }], includeNoCity: false };

// محدودیت شهرِ این کاربر (null = بدون محدودیت). از دیتابیس خوانده می‌شود نه توکن، تا تغییر شهرها فوری اعمال شود.
async function loadScope(req) {
  if (req.user.role !== "EMPLOYEE") return null;
  const u = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { role: true, ticketCities: true, ticketIncludeNoCity: true },
  });
  return u ? ticketScopeOf(u) : NO_ACCESS;
}

const FORBIDDEN_CITY = "این تیکت مربوط به شهرهای شما نیست.";

// پیامک + هشدار آنی (صدا و پاپ‌آپ) فقط برای ادمین‌ها و کارمندانی که شهر این تیکت را می‌بینند.
async function alertStaffAboutTicket(ticket, companyName) {
  try {
    const staff = await eligibleStaffForTicket(prisma, ticket);
    notifyStaffNewTicket(prisma, { companyName, title: ticket.title, ticketCode: ticket.ticketCode, staff }).catch(() => {});
    for (const u of staff) emitToUser(u.id, "ticket:new", { ticketCode: ticket.ticketCode, title: ticket.title });
  } catch (err) {
    console.error("خطا در هشدار تیکت به کارکنان:", err.message);
  }
}

// متن خودکاری که موقع بستن تیکت توسط پشتیبانی برای مشتری ثبت می‌شود.
const CLOSING_MESSAGE =
  "با تشکر تیکت شما بسته شد امیدوارم از خدمات ما راضی باشید. در صورت بروز مشکل تیکت مجددا تیکت دهید.";

const MESSAGE_ORDER = [{ createdAt: "asc" }, { id: "asc" }];

function decorate(ticket) {
  return {
    ...ticket,
    priorityLabel: priorityLabel(ticket.priority),
    statusLabel: statusLabel(ticket.status),
  };
}

async function listTickets(req, res) {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = Math.min(Number(req.query.pageSize) || 20, 100);
  const { search, status, priority, partnerCompanyId, parcelId } = req.query;

  const where = { AND: [] };
  if (parcelId !== undefined) {
    const id = Number(parcelId);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "گیرنده معتبر نیست." });
    where.AND.push({ parcelId: id });
  }

  if (req.user.role === "COMPANY") {
    where.AND.push({ partnerCompanyId: req.user.partnerCompanyId });
  } else if (partnerCompanyId) {
    where.AND.push({ partnerCompanyId: Number(partnerCompanyId) });
  }

  // کارمندِ محدودشده به چند شهر فقط تیکت‌های همان شهرها را می‌بیند
  const scopeWhere = ticketScopeWhere(await loadScope(req));
  if (scopeWhere) where.AND.push(scopeWhere);

  // Only the opening message determines who created a ticket.
  const fromSender = req.query.origin === "sender";
  const urgentStatuses = ["OPEN", "IN_PROGRESS"];
  if (fromSender && req.query.followup === "urgent") {
    where.AND.push({ priority: "HIGH", status: { in: urgentStatuses } });
  }
  if (fromSender) {
    const ids = isSqlServer() ? await prisma.$queryRaw`
      SELECT m.ticketId FROM [barno].[TicketMessage] m
      JOIN (SELECT MIN(id) AS firstId FROM [barno].[TicketMessage] GROUP BY ticketId) firstMessages
        ON m.id = firstMessages.firstId
      WHERE m.senderType = 'COMPANY'
    ` : await prisma.$queryRaw`
      SELECT m.ticketId FROM TicketMessage m
      JOIN (SELECT MIN(id) AS firstId FROM TicketMessage GROUP BY ticketId) firstMessages
        ON m.id = firstMessages.firstId
      WHERE m.senderType = 'COMPANY'
    `;
    where.AND.push({ id: { in: ids.map(row => row.ticketId) } });
  }

  if (search) {
    where.AND.push({
      OR: [
        { ticketCode: { contains: search } },
        { title: { contains: search } },
        { receiverName: { contains: search } },
        { receiverPhone: { contains: search } },
      ],
    });
  }
  if (status) where.AND.push({ status });
  if (priority) where.AND.push({ priority });

  const finalWhere = where.AND.length ? where : {};
  if (fromSender && req.query.summary === "1") {
    const groups = await prisma.ticket.groupBy({
      by: ["status", "priority"], where: finalWhere, _count: { _all: true },
    });
    return res.json({
      total: groups.reduce((sum, group) => sum + group._count._all, 0),
      open: groups.filter(group => group.status === "OPEN").reduce((n, group) => n + group._count._all, 0),
      urgent: groups.filter(group => group.priority === "HIGH" && urgentStatuses.includes(group.status))
        .reduce((n, group) => n + group._count._all, 0),
    });
  }

  if (req.query.summaryIds !== undefined) {
    const ids = String(req.query.summaryIds).split(",").map(Number);
    if (ids.length > 200 || ids.some(id => !Number.isSafeInteger(id) || id < 1 || id > 2147483647))
      return res.status(400).json({ error: "فهرست گیرندگان معتبر نیست." });
    const counts = await prisma.ticket.groupBy({
      by: ["parcelId", "status"], where: { ...finalWhere, parcelId: { in: ids } },
      _count: { _all: true }, _max: { id: true },
    });
    const summary = Object.fromEntries(ids.map(id => [id, { total: 0, active: 0, latest: null }]));
    for (const row of counts) {
      const item = summary[row.parcelId];
      item.total += row._count._all;
      if (["OPEN", "IN_PROGRESS"].includes(row.status)) item.active += row._count._all;
      if (row.status === "OPEN") item.latest = row._max.id;
    }
    return res.json({ summary });
  }

  const [items, total, activeCount] = await Promise.all([
    prisma.ticket.findMany({
      where: finalWhere,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        partnerCompany: { select: { name: true } },
        parcel: { select: { id: true, trackingCode: true, invoice: { select: { id: true, invoiceNumber: true } } } },
      },
    }),
    prisma.ticket.count({ where: finalWhere }),
    parcelId !== undefined ? prisma.ticket.count({ where: { AND: [finalWhere, { status: { in: ["OPEN", "IN_PROGRESS"] } }] } }) : undefined,
  ]);

  res.json({
    items: items.map(decorate),
    total,
    activeCount,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  });
}

async function getTicket(req, res) {
  const id = Number(req.params.id);
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: {
      partnerCompany: { select: { name: true } },
      parcel: { include: { invoice: true } },
      messages: { orderBy: MESSAGE_ORDER },
    },
  });
  if (!ticket) return res.status(404).json({ error: "تیکت پیدا نشد." });
  if (req.user.role === "COMPANY" && ticket.partnerCompanyId !== req.user.partnerCompanyId) {
    return res.status(403).json({ error: "شما اجازه دسترسی به این تیکت را ندارید." });
  }
  if (!ticketMatchesScope(ticket, await loadScope(req))) return res.status(403).json({ error: FORBIDDEN_CITY });
  res.json({ ticket: decorate(ticket) });
}

async function createTicket(req, res) {
  const { title, priority, message, parcelId, receiverName, receiverPhone, destinationCity, attachmentUrl } = req.body;
  const isCompany = req.user.role === "COMPANY";

  // مرسوله (اگر انتخاب شده). ادمین/کارمند می‌توانند برای مرسوله‌ی هر شرکتی تیکت بزنند؛
  // شرکت فقط برای مرسوله‌های خودش.
  let parcel = null;
  if (parcelId) {
    parcel = await prisma.parcel.findFirst({
      where: {
        id: Number(parcelId),
        ...(isCompany ? { invoice: { partnerCompanyId: req.user.partnerCompanyId } } : {}),
      },
      include: { invoice: { select: { partnerCompanyId: true } } },
    });
    if (!parcel) return res.status(404).json({ error: "مرسوله انتخاب‌شده پیدا نشد." });
  }

  // شرکتِ تیکت: برای شرکت = شرکت خودش؛ برای ادمین/کارمند = شرکتِ فرستاده‌شده، وگرنه شرکتِ صاحبِ فاکتورِ مرسوله.
  const partnerCompanyId = isCompany
    ? req.user.partnerCompanyId
    : Number(req.body.partnerCompanyId) || parcel?.invoice?.partnerCompanyId || null;

  if (!partnerCompanyId) return res.status(400).json({ error: "شرکت مشخص نشده است. تیکت را از روی یک مرسوله بزنید یا شرکت را انتخاب کنید." });
  if (!title?.trim() || !message?.trim()) {
    return res.status(400).json({ error: "عنوان و توضیحات تیکت الزامی است." });
  }
  if (parcel && parcel.invoice?.partnerCompanyId && parcel.invoice.partnerCompanyId !== partnerCompanyId) {
    return res.status(400).json({ error: "مرسوله‌ی انتخاب‌شده متعلق به این شرکت نیست." });
  }
  const company = await prisma.partnerCompany.findUnique({ where: { id: partnerCompanyId }, select: { id: true } });
  if (!company) return res.status(404).json({ error: "شرکت انتخاب‌شده پیدا نشد." });

  const ticketCode = await generateTicketCode();

  const ticket = await prisma.ticket.create({
    data: {
      ticketCode,
      title: title.trim(),
      priority: isValidPriority(priority) ? priority : "MEDIUM",
      status: "OPEN",
      partnerCompanyId,
      parcelId: parcel?.id || null,
      receiverName: receiverName || parcel?.receiverName || null,
      receiverPhone: receiverPhone || parcel?.receiverPhone || null,
      destinationCity: destinationCity || parcel?.receiverCity || null,
      ...cityFieldsFromText(destinationCity || parcel?.receiverCity),
      messages: {
        create: {
          senderType: req.user.role === "COMPANY" ? "COMPANY" : "ADMIN",
          senderName: req.user.name,
          message: message.trim(),
          attachmentUrl: attachmentUrl || null,
        },
      },
    },
    include: { messages: true, parcel: { include: { invoice: true } }, partnerCompany: { select: { name: true } } },
  });

  // پیامک + هشدار آنی (صدا + پاپ‌آپ) فقط برای ادمین‌ها و کارمندانی که این شهر را می‌بینند
  alertStaffAboutTicket(ticket, ticket.partnerCompany?.name || "شرکت همکار");

  res.status(201).json({ ticket: decorate(ticket) });
}

async function replyToTicket(req, res) {
  const id = Number(req.params.id);
  const { message, attachmentUrl, remindInMinutes, afterStatus } = req.body;
  if (!message?.trim()) return res.status(400).json({ error: "متن پیام الزامی است." });

  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) return res.status(404).json({ error: "تیکت پیدا نشد." });

  const isCompanyReply = req.user.role === "COMPANY";
  const repeat = req.body.repeatMinutes ?? null;
  const first = req.body.remindAt ? new Date(req.body.remindAt) : null;
  const validMinutes=n=>Number.isSafeInteger(n)&&n>=1&&n<=525600;
  if (!isCompanyReply && ((first && !(first > new Date())) || (repeat!==null&&!validMinutes(repeat)) || (remindInMinutes && !validMinutes(Number(remindInMinutes)))))
    return res.status(400).json({error:"زمان یادآوری در آینده و فاصله به دقیقه باشد."});
  if (isCompanyReply && ticket.partnerCompanyId !== req.user.partnerCompanyId) {
    return res.status(403).json({ error: "شما اجازه دسترسی به این تیکت را ندارید." });
  }
  if (!isCompanyReply && !ticketMatchesScope(ticket, await loadScope(req))) {
    return res.status(403).json({ error: FORBIDDEN_CITY });
  }
  if (ticket.status === "CLOSED") {
    return res.status(400).json({ error: "این تیکت بسته شده است." });
  }

  // ادمین/کارمند بعد از زدن «ارسال» انتخاب می‌کند تیکت بعد از این پاسخ
  // «بسته» شود یا «در حال بررسی» بماند. اگر چیزی نفرستد (مثلاً کلاینت
  // قدیمی) همان رفتار قبلی، یعنی «پاسخ داده‌شده».
  let nextStatus = isCompanyReply ? "OPEN" : "ANSWERED";
  // «بستن» توسط پشتیبانی یعنی منتظر تایید کاربر: تیکت تا وقتی خودِ شرکت
  // «تایید و بستن» را نزند به‌طور کامل بسته نمی‌شود (با پاسخ شرکت دوباره باز می‌شود).
  if (!isCompanyReply && afterStatus === "CLOSED") nextStatus = "PENDING_CLOSE";
  else if (!isCompanyReply && afterStatus === "IN_PROGRESS") nextStatus = "IN_PROGRESS";

  await prisma.ticketMessage.create({
    data: {
      ticketId: id,
      senderType: isCompanyReply ? "COMPANY" : "ADMIN",
      senderName: req.user.name || "پشتیبانی",
      message: message.trim(),
      attachmentUrl: attachmentUrl || null,
    },
  });

  // اگر تیکت با همین پاسخ بسته می‌شود، پیام تشکر خودکار هم برای مشتری ثبت می‌شود.
  if (nextStatus === "PENDING_CLOSE") {
    await prisma.ticketMessage.create({
      data: {
        ticketId: id,
        senderType: "ADMIN",
        senderName: req.user.name || "پشتیبانی",
        message: CLOSING_MESSAGE,
      },
    });
  }

  const updated = await prisma.ticket.update({
    where: { id },
    data: { status: nextStatus },
    include: {
      messages: { orderBy: MESSAGE_ORDER },
      partnerCompany: { select: { name: true, contactPhone: true } },
      parcel: { include: { invoice: true } },
    },
  });

  if (isCompanyReply) {
    alertStaffAboutTicket(updated, updated.partnerCompany?.name || "شرکت همکار");
  } else {
    // اطلاع «تیکت پاسخ داده شد» فقط به شماره‌ی تماس خودِ شرکت (که در پنل
    // شرکت‌ها ثبت می‌شود) می‌رود؛ دیگر به شماره‌ی گیرنده‌ی بار برگشت نمی‌خورد،
    // چون پیام پشتیبانی به گیرنده‌ی کالا ربطی ندارد.
    notifyCompanyTicketAnswered(updated.partnerCompany?.contactPhone, { ticketCode: updated.ticketCode }).catch(() => {});

    // فقط برای جواب کارمند/ادمین (نه شرکت همکار) - اگه موقع جواب یادآوری
    // انتخاب کرده باشد، یه ردیف TicketReminder ثبت می‌شود که job پس‌زمینه
    // (server/src/index.js) بعد از گذشت همون دقیقه‌ها تبدیلش می‌کند به
    // یه نوتیف داخل پنل برای همون کارمند.
    const minutes = Number(remindInMinutes || repeat);
    if ((first || minutes > 0) && nextStatus !== "PENDING_CLOSE") {
      await prisma.ticketReminder.updateMany({where:{ticketId:id,userId:req.user.id,sent:false},data:{sent:true}});
      await prisma.ticketReminder.create({
        data: {
          ticketId: id,
          userId: req.user.id,
          remindAt: first || new Date(Date.now() + minutes * 60 * 1000), repeatMinutes:repeat,
        },
      });
    }
  }

  res.status(201).json({ ticket: decorate(updated) });
}

async function updateTicketStatus(req, res) {
  const id = Number(req.params.id);
  const { status } = req.body;
  if (!isValidStatus(status)) return res.status(400).json({ error: "وضعیت نامعتبر است." });

  const current = await prisma.ticket.findUnique({ where: { id } });
  if (!current) return res.status(404).json({ error: "تیکت پیدا نشد." });
  if (!ticketMatchesScope(current, await loadScope(req))) return res.status(403).json({ error: FORBIDDEN_CITY });

  const ticket = await prisma.ticket.update({ where: { id }, data: { status } });
  res.json({ ticket: decorate(ticket) });
}

// تایید بسته‌شدن تیکت توسط خودِ شرکت (فقط وقتی پشتیبانی درخواست بستن داده)
async function confirmCloseTicket(req, res) {
  const id = Number(req.params.id);
  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) return res.status(404).json({ error: "تیکت پیدا نشد." });
  if (req.user.role !== "COMPANY" || ticket.partnerCompanyId !== req.user.partnerCompanyId) {
    return res.status(403).json({ error: "فقط شرکت صاحب تیکت می‌تواند بسته‌شدن را تایید کند." });
  }
  if (ticket.status !== "PENDING_CLOSE") {
    return res.status(400).json({ error: "این تیکت در انتظار تایید بسته‌شدن نیست." });
  }
  await prisma.ticketMessage.create({
    data: {
      ticketId: id,
      senderType: "COMPANY",
      senderName: req.user.name || "شرکت",
      message: "بسته‌شدن تیکت را تایید کردم.",
    },
  });
  const updated = await prisma.ticket.update({
    where: { id },
    data: { status: "CLOSED" },
    include: { messages: { orderBy: MESSAGE_ORDER }, partnerCompany: { select: { name: true } } },
  });
  res.json({ ticket: decorate(updated) });
}

module.exports = {
  confirmCloseTicket, listTickets, getTicket, createTicket, replyToTicket, updateTicketStatus };
