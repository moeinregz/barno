require("express-async-errors");
const express = require("express");
const cors = require("cors");
const morgan = require("morgan");

const authRoutes = require("./routes/auth.routes");
const userRoutes = require("./routes/user.routes");
const shipmentRoutes = require("./routes/shipment.routes");
const partnerRoutes = require("./routes/partner.routes");
const partnerAdminRoutes = require("./routes/partnerAdmin.routes");
const trackRoutes = require("./routes/track.routes");

const app = express();

const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim());

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());
app.use(morgan("dev"));

app.get("/api/health", (req, res) => res.json({ ok: true }));

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/shipments", shipmentRoutes);
app.use("/api/partner", partnerRoutes); // external companies (API key)
app.use("/api/admin/partners", partnerAdminRoutes); // admin manages partner companies
app.use("/api/track", trackRoutes); // public tracking by code

// Central error handler - keeps error shape consistent across the API.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || "خطای داخلی سرور." });
});

module.exports = app;
