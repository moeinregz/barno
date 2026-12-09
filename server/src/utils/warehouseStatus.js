// A shipment counts as "خارج شده از انبار" (left the warehouse) once it has
// a carrier, a receipt number, and a dispatch date - regardless of price.
function isLeftWarehouse(shipment) {
  return Boolean(shipment.carrierName && shipment.receiptNumber && shipment.dispatchDate);
}

// Builds the Prisma where-clause fragment for the leftWarehouse filter.
function leftWarehouseWhere(value) {
  if (value === "true") {
    return {
      AND: [
        { carrierName: { not: null } },
        { receiptNumber: { not: null } },
        { dispatchDate: { not: null } },
      ],
    };
  }
  if (value === "false") {
    return {
      OR: [
        { carrierName: null },
        { receiptNumber: null },
        { dispatchDate: null },
      ],
    };
  }
  return null;
}

module.exports = { isLeftWarehouse, leftWarehouseWhere };
