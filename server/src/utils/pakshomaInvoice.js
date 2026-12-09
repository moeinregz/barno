const { isPakshomaPartner } = require("../services/pakshoma.service");

function isPakshomaInvoice(invoice) {
  return isPakshomaPartner(invoice?.partnerCompanyId) ||
    [invoice?.senderName, invoice?.companyName, invoice?.partnerCompany?.name].some((name) =>
      /پاکشوما|pakshoma/i.test(String(name || "").replace(/ك/g, "ک").replace(/[\s\u200c\u200f-]/g, ""))
    );
}

module.exports = { isPakshomaInvoice };
