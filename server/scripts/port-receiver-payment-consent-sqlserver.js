const fs=require("node:fs");
const fields=["receiverConsentedDeliveryFee","receiverConsentedUnloadingFee"];

// Port just these additive fields to the prior BarnoLAN SQLServer-adapted
// Prisma schema. Never derive the LAN schema from the MySQL schema blindly.
function portConsentSchema(source) {
  if (!/provider\s*=\s*"sqlserver"/.test(source)) throw new Error("Expected existing SQL Server Prisma schema");
  const model=/^model Parcel\s*\{[\s\S]*?^\}/m;
  if (!model.test(source)) throw new Error("Missing existing Parcel model");
  return source.replace(model,parcel=>{
    if (!/^\s*unloadCarryToSite\s+Float\?/m.test(parcel)) throw new Error("Unexpected Parcel schema: missing unloadCarryToSite");
    const missing=[];
    for(const field of fields) {
      const line=parcel.match(new RegExp("^\\s*"+field+"\\s+[^\\n]+","m"));
      if(!line)missing.push("  "+field+" Boolean @default(false)");
      else if(!new RegExp("^\\s*"+field+"\\s+Boolean\\s+@default\\(false\\)\\s*(?://[^\\n]*)?$","m").test(line[0]))
        throw new Error("Incompatible existing field: "+field);
    }
    if(!missing.length)return parcel;
    return parcel.replace(/^(\s*unloadCarryToSite\s+Float\?[^\n]*)/m,(_,line)=>line+"\n"+missing.join("\n"));
  });
}
if(require.main===module){
  const [input,output]=process.argv.slice(2);
  if(!input||!output)throw new Error("Usage: node port-receiver-payment-consent-sqlserver.js input-schema.prisma output-schema.prisma");
  fs.writeFileSync(output,portConsentSchema(fs.readFileSync(input,"utf8")),{flag:"wx"});
}
module.exports={portConsentSchema};
