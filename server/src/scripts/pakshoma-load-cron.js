require("dotenv").config();
const prisma = require("../config/prisma");
const { runDueSchedule } = require("../services/pakshomaLoadSync.service");

runDueSchedule().catch((error) => {
  console.error("Pakshoma load schedule:", error.message);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
