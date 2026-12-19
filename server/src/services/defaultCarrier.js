const select = {defaultCarrier:{select:{name:true}}};
async function defaultCarrierName(db, parcel) {
  const hub = parcel.destinationHub?.trim();
  const destination = hub || parcel.receiverCity?.trim();
  if (destination) {
    const [a,b] = destination.split(/\s+-\s+/);
    const where = b ? {OR:[{city:a,province:b},{city:b,province:a}]} : {city:a};
    const warehouses = await db.unloadingWarehouse.findMany({where,select:{...select,city:true},take:2});
    const name = warehouses.length === 1 && warehouses[0].defaultCarrier?.name;
    if (name) return name;
    const cities = [...new Set([destination, ...(b && warehouses.length === 1 ? [warehouses[0].city] : [])])];
    for (const destCity of cities) {
      const routes = await db.baseUnloading.findMany({where:{destCity},select:{...select,defaultForCity:true}});
      const preferred = routes.length === 1 ? routes : routes.filter(r => r.defaultForCity);
      if (preferred.length === 1 && preferred[0].defaultCarrier?.name) return preferred[0].defaultCarrier.name;
    }
  }
  return (await db.appSettings.findUnique({where:{id:1}}))?.defaultCarrierName;
}
module.exports = {defaultCarrierName};
