const { withDamageDetails } = require("../services/damageDetails.service");
const prisma = require("../config/prisma");
const { invoiceTotals } = require("../utils/invoiceTotals");

// مانده‌ی فعلی صندوق یک شرکت = مجموع مبلغ همه‌ی تراکنش‌های آن (واریزی‌ها
// مثبت، مبالغ مصرف‌شده بابت فاکتور منفی هستند).
async function getFundBalance(partnerCompanyId) {
  const result = await prisma.fundTransaction.aggregate({
    where: { partnerCompanyId, status: "APPROVED" },
    _sum: { amount: true },
  });
  return result._sum.amount || 0;
}

// جمع بدهی جاری یک شرکت: فاکتورهای تایید‌شده و پرداخت‌نشده‌اش.
async function getCompanyDebt(partnerCompanyId) {
  const invoices = await prisma.invoice.findMany({
    where: { partnerCompanyId, approvalStatus: "APPROVED", paymentStatus: "UNPAID" },
    include: { parcels: true },
    orderBy: { registeredAt: "asc" },
  });
  const total = invoices.reduce((sum, inv) => sum + invoiceTotals(inv.parcels).totalAmount, 0);
  return { unpaidInvoices: invoices.filter(i=>invoiceTotals(i.parcels).totalAmount>0), debtTotal: total };
}

// هسته‌ی اصلی صندوق مالی: با مانده‌ی فعلی شرکت، فاکتورهای پرداخت‌نشده‌ش را
// از قدیمی‌ترین شروع می‌کند و تا جایی که مانده کفاف می‌دهد، هرکدام را
// به‌طور کامل «پرداخت‌شده» می‌زند (این سیستم پرداخت جزئی/نصفه‌ی یک فاکتور
// را پشتیبانی نمی‌کند - هر فاکتور یا کامل پرداخت می‌شود یا دست‌نخورده
// می‌ماند برای دفعه‌ی بعد). این تابع خودکار صدا زده نمی‌شود - فقط وقتی
// ادمین دکمه‌ی «تخصیص مانده به فاکتورها» را می‌زند اجرا می‌شود
// (settleCompanyFundRoute).
async function settleCompanyFund(partnerCompanyId, userId) {
  let balance = await getFundBalance(partnerCompanyId);
  if (balance <= 0) return { settledCount: 0, remainingBalance: balance };

  const { unpaidInvoices } = await getCompanyDebt(partnerCompanyId);

  let settledCount = 0;
  for (const invoice of unpaidInvoices) {
    const { totalAmount } = invoiceTotals(invoice.parcels);
    if (totalAmount <= 0 || totalAmount > balance) continue;

    await prisma.$transaction([
      prisma.invoice.update({
        where: { id: invoice.id },
        data: { paymentStatus: "PAID", paidAt: new Date(), paidByUserId: userId || null, paymentRequestedAt: null },
      }),
      prisma.fundTransaction.create({
        data: {
          partnerCompanyId,
          type: "SETTLEMENT",
          amount: -totalAmount,
          invoiceId: invoice.id,
          note: `پرداخت خودکار از محل صندوق مالی برای فاکتور ${invoice.invoiceNumber}`,
          createdByUserId: userId || null,
        },
      }),
    ]);

    balance -= totalAmount;
    settledCount += 1;
  }

  return { settledCount, remainingBalance: balance };
}

async function extraCharges(partnerCompanyId){
  return prisma.parcel.findMany({
    where:{invoice:{partnerCompanyId,approvalStatus:"APPROVED"},OR:[{waitingNote:{not:null}},{outOfCityExtraFreightCost:{gt:0}},{waitingCost:{gt:0}},{unloadCarryToTrip:{gt:0}}]},
    select:{id:true,trackingCode:true,receiverName:true,outOfCityExtraFreightCost:true,waitingCost:true,unloadCarryToTrip:true,waitingNote:true,invoice:{select:{invoiceNumber:true,paymentStatus:true}}},
    orderBy:{id:"desc"}
  });
}
async function buildFundSummary(partnerCompanyId) {
  const [balance, { debtTotal, unpaidInvoices }, depositAgg, settlementAgg, damageAgg] = await Promise.all([
    getFundBalance(partnerCompanyId),
    getCompanyDebt(partnerCompanyId),
    prisma.fundTransaction.aggregate({ where: { partnerCompanyId, type: "DEPOSIT", status: "APPROVED" }, _sum: { amount: true } }),
    prisma.fundTransaction.aggregate({ where: { partnerCompanyId, type: "SETTLEMENT", status: "APPROVED" }, _sum: { amount: true } }),
    prisma.fundTransaction.aggregate({ where: { partnerCompanyId, type: "DAMAGE", status: "APPROVED" }, _sum: { amount: true } }),
  ]);

  return {
    balance,
    totalDeposited: depositAgg._sum.amount || 0,
    totalUsed: Math.abs(settlementAgg._sum.amount || 0),
    totalDamage: Math.abs(damageAgg._sum.amount || 0),
    debtTotal,
    unpaidInvoiceCount: unpaidInvoices.length,
  };
}

// شرکت طرف قرارداد صندوق مالی خودش را می‌بیند.
async function getMyFundSummary(req, res) {
  if (!req.user.partnerCompanyId) {
    return res.status(400).json({ error: "این حساب کاربری به هیچ شرکتی متصل نیست." });
  }
  const summary = await buildFundSummary(req.user.partnerCompanyId);
  summary.extraCharges=await extraCharges(req.user.partnerCompanyId);
  res.json(summary);
}

// ادمین صندوق یک شرکت مشخص را می‌بیند.
async function getCompanyFundSummary(req, res) {
  const partnerCompanyId = Number(req.params.partnerCompanyId);
  const partner = await prisma.partnerCompany.findUnique({ where: { id: partnerCompanyId } });
  if (!partner) return res.status(404).json({ error: "شرکت پیدا نشد." });

  const summary = await buildFundSummary(partnerCompanyId);
  summary.extraCharges=await extraCharges(partnerCompanyId);
  res.json({ partner, ...summary });
}

// فهرست خلاصه‌ی صندوق همه‌ی شرکت‌ها - برای صفحه‌ی «صندوق مالی» ادمین که
// باید یکی را برای مشاهده/واریز جدید انتخاب کند.
async function listCompanyFunds(req, res) {
  const partners = await prisma.partnerCompany.findMany({ orderBy: { name: "asc" } });
  const summaries = await Promise.all(
    partners.map(async (partner) => ({ partner, ...(await buildFundSummary(partner.id)) }))
  );
  res.json({ items: summaries });
}

// تاریخچه‌ی تراکنش‌های صندوق (واریزی‌ها + پرداخت‌های خودکار) - هم برای
// خودِ شرکت (روی صندوق خودش) و هم ادمین (با پارامتر partnerCompanyId).
async function listFundTransactions(req, res) {
  const partnerCompanyId = req.user.role === "COMPANY" ? req.user.partnerCompanyId : Number(req.query.partnerCompanyId);
  if (!partnerCompanyId) {
    return res.status(400).json({ error: "شرکت مشخص نشده است." });
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const pageSize = Math.min(Number(req.query.pageSize) || 20, 100);
  const search = (req.query.search || "").trim();
  const where = {
    partnerCompanyId,
    status: "APPROVED",
    ...(search
      ? {
          OR: [
            { note: { contains: search } },
            { invoice: { invoiceNumber: { contains: search } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.fundTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { invoice: { select: { invoiceNumber: true } } },
    }),
    prisma.fundTransaction.count({ where }),
  ]);

  const transactions = req.user.role === "ADMIN" ? await withDamageDetails(items, (entry) =>
    entry.type === "DAMAGE" ? Number(/^خسارت مرسوله #(\d+) · /.exec(entry.note || "")?.[1]) : null) : items;
  res.json({ items: transactions, total, page, pageSize, totalPages: Math.ceil(total / pageSize) });
}

// ادمین یک واریزی جدید برای یک شرکت ثبت می‌کند - بلافاصله بعدش تا جایی
// که این مانده کفاف بدهد، فاکتورهای پرداخت‌نشده‌ی همان شرکت پرداخت می‌شوند.
async function addDeposit(req, res) {
  const { partnerCompanyId, amount, note } = req.body;
  const id = Number(partnerCompanyId);
  const amountNum = Number(amount);

  if (!id) return res.status(400).json({ error: "شرکت الزامی است." });
  if (!amountNum || amountNum <= 0) return res.status(400).json({ error: "مبلغ واریزی باید بزرگ‌تر از صفر باشد." });

  const partner = await prisma.partnerCompany.findUnique({ where: { id } });
  if (!partner) return res.status(404).json({ error: "شرکت پیدا نشد." });

  await prisma.fundTransaction.create({
    data: {
      partnerCompanyId: id,
      type: "DEPOSIT",
      amount: amountNum,
      note: note || null,
      createdByUserId: req.user.id,
    },
  });

  // به محض ثبت واریزی، بلافاصله تا جایی که این مانده کفاف بدهد، خودکار
  // روی فاکتورهای پرداخت‌نشده‌ی همین شرکت (از قدیمی‌ترین) اعمال می‌شود.
  // دکمه‌ی «تخصیص مانده به فاکتورها» هم برای مواقعی که بعداً فاکتور تازه‌ای
  // تایید شود و بخواهند بدون واریز جدید دوباره اعمالش کنند، همچنان می‌ماند.
  const settleResult = await settleCompanyFund(id, req.user.id);
  const summary = await buildFundSummary(id);
  res.status(201).json({ ...summary, ...settleResult });
}

// دکمه‌ی دستی «تخصیص دوباره‌ی مانده به فاکتورها» - برای مواقعی که مانده‌ای
// از قبل مانده و ادمین می‌خواهد بدون واریز جدید، دوباره روی فاکتورهای تازه‌
// تایید‌شده اعمالش کند.
async function settleCompanyFundRoute(req, res) {
  const id = Number(req.params.partnerCompanyId);
  const partner = await prisma.partnerCompany.findUnique({ where: { id } });
  if (!partner) return res.status(404).json({ error: "شرکت پیدا نشد." });

  const settleResult = await settleCompanyFund(id, req.user.id);
  const summary = await buildFundSummary(id);
  res.json({ ...summary, ...settleResult });
}

// شرکت همکار از داخل صندوق مالی خودش اعلام می‌کند «فلان مبلغ رو واریز
// کردم» - این فقط یک درخواست است (status=PENDING)، توی مانده/خلاصه‌ی
// صندوقش حساب نمی‌شود تا وقتی ادمین تایید کند (approveDepositRequest).
async function requestDeposit(req, res) {
  if (!req.user.partnerCompanyId) {
    return res.status(400).json({ error: "این حساب کاربری به هیچ شرکتی متصل نیست." });
  }
  const amountNum = Number(req.body.amount);
  if (!amountNum || amountNum <= 0) {
    return res.status(400).json({ error: "مبلغ واریزی باید بزرگ‌تر از صفر باشد." });
  }
  const tx = await prisma.fundTransaction.create({
    data: {
      partnerCompanyId: req.user.partnerCompanyId,
      type: "DEPOSIT",
      amount: amountNum,
      note: req.body.note || null,
      createdByUserId: req.user.id,
      status: "PENDING",
    },
  });
  res.status(201).json({ transaction: tx });
}

// درخواست‌های واریزِ خودِ همین شرکت که هنوز در انتظار تایید ادمین‌اند -
// برای تب «در انتظار تایید» توی «درخواست‌های من».
async function listMyPendingDeposits(req, res) {
  if (!req.user.partnerCompanyId) {
    return res.status(400).json({ error: "این حساب کاربری به هیچ شرکتی متصل نیست." });
  }
  const items = await prisma.fundTransaction.findMany({
    where: { partnerCompanyId: req.user.partnerCompanyId, type: "DEPOSIT", status: "PENDING" },
    orderBy: { createdAt: "asc" },
  });
  res.json({ items });
}

// همه‌ی درخواست‌های واریزِ در انتظار (همه‌ی شرکت‌ها) - صف کاری ادمین.
async function listPendingDeposits(req, res) {
  const items = await prisma.fundTransaction.findMany({
    where: { type: "DEPOSIT", status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: { partnerCompany: { select: { name: true } } },
  });
  res.json({ items });
}

// تایید یک درخواست واریز: به APPROVED تغییر می‌کند و بلافاصله - دقیقاً مثل
// addDeposit - تا جایی که مانده کفاف بدهد روی فاکتورهای پرداخت‌نشده‌ی همان
// شرکت اعمال می‌شود.
async function approveDepositRequest(req, res) {
  const id = Number(req.params.id);
  const tx = await prisma.fundTransaction.findUnique({ where: { id } });
  if (!tx || tx.type !== "DEPOSIT" || tx.status !== "PENDING") {
    return res.status(404).json({ error: "درخواست واریز پیدا نشد." });
  }
  await prisma.fundTransaction.update({ where: { id }, data: { status: "APPROVED" } });
  const settleResult = await settleCompanyFund(tx.partnerCompanyId, req.user.id);
  const summary = await buildFundSummary(tx.partnerCompanyId);
  res.json({ ...summary, ...settleResult });
}

async function rejectDepositRequest(req, res) {
  const id = Number(req.params.id);
  const tx = await prisma.fundTransaction.findUnique({ where: { id } });
  if (!tx || tx.type !== "DEPOSIT" || tx.status !== "PENDING") {
    return res.status(404).json({ error: "درخواست واریز پیدا نشد." });
  }
  const updated = await prisma.fundTransaction.update({
    where: { id },
    data: { status: "REJECTED", note: req.body.rejectionReason ? `رد شد: ${req.body.rejectionReason}` : tx.note },
  });
  res.json({ transaction: updated });
}

module.exports = {
  settleCompanyFund,
  getFundBalance,
  buildFundSummary,
  getMyFundSummary,
  getCompanyFundSummary,
  listCompanyFunds,
  listFundTransactions,
  addDeposit,
  settleCompanyFundRoute,
  requestDeposit,
  listMyPendingDeposits,
  listPendingDeposits,
  approveDepositRequest,
  rejectDepositRequest,
};
