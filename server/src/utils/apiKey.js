const { customAlphabet } = require("nanoid");

const nanoid = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 32);

function generateApiKey() {
  return `pk_live_${nanoid()}`;
}

module.exports = { generateApiKey };
