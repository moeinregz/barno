const select = {defaultCarrier:{select:{name:true}}};
async function defaultCarrierName(db, parcel) {
  const hub = parcel.destinationHub?.trim();
  const destination = hub || parcel.receiverCity?.trim();
  if (destination) {
    const [a,b] = destination.split(/\s+-\s+/);
    const where = b ? {OR:[{city:a,province:b},{city:b,province:a}]} : {city:a};
    const warehouses = await db.unloadingWarehouse.findMany({where:{...where,active:true},select:{...select,id:true,city:true,defaultForCity:true},orderBy:[{defaultForCity:"desc"},{id:"asc"}]});
    const selected=warehouses.find(w=>parcel.unloadingWarehouseId&&w.id===parcel.unloadingWarehouseId)||warehouses.find(w=>w.defaultForCity)||(warehouses.length===1?warehouses[0]:null);
    const name = selected?.defaultCarrier?.name;
    if(parcel.unloadingWarehouseId)return name || (await db.appSettings.findUnique({where:{id:1}}))?.defaultCarrierName;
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
