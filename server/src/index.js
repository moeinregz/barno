require("dotenv").config();
const app = require("./app");

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`✅ Cargo tracking API running on http://localhost:${PORT}`);
});
