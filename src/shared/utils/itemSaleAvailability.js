/**
 * Determina si un producto/artículo de SAP está habilitado para la venta.
 * Centraliza la lectura de banderas de reportModule (IS_ACTIVE_FOR_SALE, SAP_VALID, SAP_FROZEN, SAP_SALES_ITEM)
 * y de SAP Service Layer directo (Valid, Frozen, SalesItem).
 */
export function getItemSaleAvailability(product) {
  if (!product || typeof product !== "object") {
    return {
      isAvailableForSale: true,
      reasonCode: null,
      reasonLabel: null,
      badgeText: "",
      shortBadgeText: "",
    };
  }

  const raw = product.raw && typeof product.raw === "object" ? product.raw : {};

  const explicitFlag =
    product.IS_ACTIVE_FOR_SALE !== undefined
      ? product.IS_ACTIVE_FOR_SALE
      : product.isActiveForSale !== undefined
        ? product.isActiveForSale
        : raw.IS_ACTIVE_FOR_SALE !== undefined
          ? raw.IS_ACTIVE_FOR_SALE
          : raw.isActiveForSale;

  const validFlag = String(
    product.SAP_VALID ?? product.Valid ?? raw.SAP_VALID ?? raw.Valid ?? "tYES"
  )
    .trim()
    .toUpperCase();
  const frozenFlag = String(
    product.SAP_FROZEN ?? product.Frozen ?? raw.SAP_FROZEN ?? raw.Frozen ?? "tNO"
  )
    .trim()
    .toUpperCase();
  const salesFlag = String(
    product.SAP_SALES_ITEM ?? product.SalesItem ?? raw.SAP_SALES_ITEM ?? raw.SalesItem ?? "tYES"
  )
    .trim()
    .toUpperCase();

  const isInvalid = validFlag === "TNO" || validFlag === "N" || validFlag === "FALSE";
  const isFrozen = frozenFlag === "TYES" || frozenFlag === "Y" || frozenFlag === "TRUE";
  const isNotSales = salesFlag === "TNO" || salesFlag === "N" || salesFlag === "FALSE";

  const isAvailableForSale =
    explicitFlag === false ? false : !(isInvalid || isFrozen || isNotSales);

  if (!isAvailableForSale) {
    const reasonCode =
      product.INACTIVE_REASON_CODE ||
      raw.INACTIVE_REASON_CODE ||
      (isNotSales && !isInvalid && !isFrozen ? "SAP_NOT_SALES_ITEM" : "SAP_ITEM_INACTIVE");
    const reasonLabel =
      product.INACTIVE_REASON ||
      raw.INACTIVE_REASON ||
      "Código no disponible para venta (desactivado en SAP)";
    return {
      isAvailableForSale: false,
      reasonCode,
      reasonLabel,
      badgeText: "Código no disponible para venta",
      shortBadgeText: "NO DISPONIBLE PARA VENTA",
    };
  }

  return {
    isAvailableForSale: true,
    reasonCode: null,
    reasonLabel: null,
    badgeText: "",
    shortBadgeText: "",
  };
}
