const jwt = require("jsonwebtoken");

async function verifyToken(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: "توکن ارسال نشده است. لطفاً وارد شوید." });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if(payload.role==="COMPANY"){
      const account=await require("../config/prisma").user.findUnique({where:{id:payload.id},select:{role:true,isActive:true,partnerCompanyId:true}});
      if(!account?.isActive||account.role!=="COMPANY"||!account.partnerCompanyId||account.partnerCompanyId!==payload.partnerCompanyId)return res.sendStatus(401);
    }
    req.user = payload; // { id, role, name, username, phone }
    next();
  } catch (err) {
    return res.status(401).json({ error: "توکن نامعتبر یا منقضی شده است." });
  }
}

// Usage: requireRole("ADMIN") or requireRole("ADMIN", "EMPLOYEE")
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "شما اجازه دسترسی به این بخش را ندارید." });
    }
    next();
  };
}

module.exports = { verifyToken, requireRole };
