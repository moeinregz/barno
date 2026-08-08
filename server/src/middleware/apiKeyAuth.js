const prisma = require("../config/prisma");

// Authenticates external sender-company requests (e.g. the bridge you write
// on top of Visual FoxPro) using a per-company API key instead of a JWT.
async function apiKeyAuth(req, res, next) {
  const key = req.headers["x-api-key"];

  if (!key) {
    return res.status(401).json({ error: "هدر X-API-Key ارسال نشده است." });
  }

  const company = await prisma.partnerCompany.findUnique({ where: { apiKey: key } });

  if (!company || !company.isActive) {
    return res.status(401).json({ error: "کلید API نامعتبر یا غیرفعال است." });
  }

  req.partnerCompany = company;
  next();
}

module.exports = { apiKeyAuth };
