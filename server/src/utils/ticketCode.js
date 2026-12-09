const { customAlphabet } = require("nanoid");
const prisma = require("../config/prisma");

const nanoid = customAlphabet("23456789ABCDEFGHJKLMNPQRSTUVWXYZ", 8);

async function generateTicketCode() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = `TCK-${nanoid()}`;
    const existing = await prisma.ticket.findUnique({ where: { ticketCode: code } });
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique ticket code, please retry.");
}

module.exports = { generateTicketCode };
