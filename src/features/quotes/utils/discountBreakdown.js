/**
 * Utilidades puras y compartidas para detectar artículos con Convenio Cliente (OSPP)
 * y calcular los campos UDF de descuento SAP (U_TQC_DESL, U_TQC_DELP, U_TQC_DESV).
 */

/**
 * Convierte un valor opcional a número finito o null si es vacío/inválido.
 */
export function parseOptionalFiniteNumber(value) {
  if (value === undefined || value === null || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/**
 * Determina si una línea corresponde a un artículo con Convenio Cliente (OSPP).
 * Si `spItem` está presente (catálogo OSPP del cliente), siempre es Convenio.
 * Si el ítem fue marcado explícitamente como `isSpecialPrice === false` o tiene
 * promoción (`U_US_PROMO` / `Oferta del Mes`), NO debe reclasificarse por el %.
 */
export function isSpecialAgreementItem(item, spItem = null) {
  if (spItem) return true;
  if (!item || typeof item !== "object") return false;
  const specialPrice = Number(item.specialPrice ?? 0);
  const specialDiscount = Number(item.specialDiscount ?? 0);

  if (
    item.isSpecialPrice === true ||
    item.campaignName === "Convenio Cliente" ||
    (Number.isFinite(specialPrice) && specialPrice > 0) ||
    (Number.isFinite(specialDiscount) && specialDiscount > 0)
  ) {
    return true;
  }

  if (item.isSpecialPrice === false) return false;

  const hasPromoSignal = Boolean(
    Number(item.promoDiscount ?? item.PromoDiscount ?? 0) > 0 ||
      item.promoPrice ||
      item.promoPriceConIGV ||
      item.U_US_PROMO ||
      item.campaignName === "Oferta del Mes"
  );
  if (hasPromoSignal) return false;

  const sapDisc = Number(item.sapDiscount ?? item.discount ?? item.Discount ?? 0);
  return Number.isFinite(sapDisc) && sapDisc > 55.0;
}

/**
 * Resuelve el porcentaje efectivo de Convenio Cliente sin caer en la trampa `0 ?? fallback`.
 */
export function resolveSpecialDiscountPct(item, spItem = null) {
  if (!isSpecialAgreementItem(item, spItem)) return 0;
  const candidates = [
    item?.specialDiscount,
    spItem?.discountPercent,
    item?.discount,
    item?.Discount,
    item?.sapDiscount,
  ];
  for (const candidate of candidates) {
    const num = Number(candidate);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return 0;
}

/**
 * Calcula los porcentajes y valores TQC para una línea de documento SAP.
 *
 * Regla anti-legado:
 * Si el ítem es de Convenio (OSPP) y `baseListDiscount` coincide con `totalDisc`
 * y `sapDisc === totalDisc` (> 0), se asume que proviene de un registro legado que
 * copió el descuento total del convenio como descuento de lista, por lo que se
 * retorna `null` para que el backend resuelva el descuento real de lista (*1) en SAP.
 */
export function computeSapTqcBreakdown({ item, sapUnitPrice, sapDisc, totalDisc }) {
  const isSpecial = isSpecialAgreementItem(item);
  const rawBaseList = parseOptionalFiniteNumber(item?.baseListDiscount);
  const normalizedSapDisc = Number(Number(sapDisc || 0).toFixed(2));
  const normalizedTotalDisc = Number(Number(totalDisc || 0).toFixed(2));

  const isLegacyCopiedBaseList =
    isSpecial &&
    rawBaseList !== null &&
    normalizedTotalDisc > 0 &&
    Math.abs(Number(rawBaseList.toFixed(2)) - normalizedTotalDisc) < 0.001 &&
    Math.abs(normalizedSapDisc - normalizedTotalDisc) < 0.001;

  const descListaPct = isSpecial
    ? (rawBaseList !== null && !isLegacyCopiedBaseList ? Number(rawBaseList.toFixed(2)) : null)
    : normalizedSapDisc;

  if (descListaPct === null) {
    return {
      descListaPct: null,
      valorDescLista: null,
      descVenta: null,
    };
  }

  const unit = Number(sapUnitPrice || 0);
  const valorDescLista = Number((unit * (1 - descListaPct / 100)).toFixed(2));
  const descVenta = Number((Number(totalDisc || 0) - descListaPct).toFixed(2));

  return {
    descListaPct,
    valorDescLista,
    descVenta,
  };
}

/**
 * Resuelve la promoción vigente de un artículo priorizando el dato verificado en vivo en SAP (`_promoChecked` / `U_US_PROMO`)
 * sobre el mapa global de promociones (`promotionsMap`), evitando que promociones viejas o de otra BD pisen a SAP.
 */
export function resolveLiveSapPromo(record, promotionsMap = {}, promotionsSapDb = null) {
  if (!record || typeof record !== "object") return null;

  const itemCode = String(record.ITEM_CODE || record.itemCode || record.productCode || record.code || record.id || "").trim();
  const siglaKey = String(record.SIGLA || record.U_TQC_SIGLA || record.sigla || "").trim().toUpperCase();
  const recordDb = record.SAP_COMPANYDB || record.raw?.SAP_COMPANYDB || null;
  const isSamePromoDb = !promotionsSapDb || !recordDb || promotionsSapDb === recordDb;

  const promoFromMap = isSamePromoDb && promotionsMap
    ? (promotionsMap[itemCode] || (siglaKey ? promotionsMap[siglaKey] : null) || null)
    : null;

  const rawPromoConIgv = Number(record.U_US_PROMO ?? record.promoPriceConIGV ?? 0);
  const rawPromoNeto = Number(record.promoPriceNeto || record.promoPrice || 0);
  const promoChecked = Boolean(record._promoChecked || record.promoChecked);

  if (promoChecked) {
    if (!(rawPromoConIgv > 0 || rawPromoNeto > 0)) {
      return null;
    }
    const finalConIgv = rawPromoConIgv > 0
      ? rawPromoConIgv
      : Number((rawPromoNeto * 1.18).toFixed(2));
    const listConIgv = Number(
      record.PRECIO_LISTA_CON_IGV ||
      record.U_TQC_PRVT ||
      (Number(record.PRECIO_LISTA || record.price || record.unitPrice || 0) * 1.18) ||
      0
    );
    const baseDiscPct = Number(record.DESCUENTO_PCT ?? record.discount ?? record.sapDiscount ?? 0);
    const totalDisc = listConIgv > 0
      ? Number((((listConIgv - finalConIgv) / listConIgv) * 100).toFixed(2))
      : Number(record.totalDiscountPct || promoFromMap?.totalDiscountPct || 0);
    const extraDisc = totalDisc > baseDiscPct ? Number((totalDisc - baseDiscPct).toFixed(2)) : 0;
    const samePriceAsMap = promoFromMap && Math.abs(Number(promoFromMap.promoPriceConIGV || promoFromMap.U_US_PROMO || 0) - finalConIgv) < 0.01;

    return {
      ...(samePriceAsMap ? promoFromMap : {}),
      promoPriceConIGV: finalConIgv,
      U_US_PROMO: finalConIgv,
      promoPrice: Number((finalConIgv / 1.18).toFixed(6)),
      promoPriceNeto: Number((finalConIgv / 1.18).toFixed(6)),
      discountPct: extraDisc,
      totalDiscountPct: totalDisc,
      campaignName: (samePriceAsMap && promoFromMap?.campaignName) || record.campaignName || "Oferta del Mes",
    };
  }

  if (rawPromoConIgv > 0) {
    if (promoFromMap && Math.abs(Number(promoFromMap.promoPriceConIGV || promoFromMap.U_US_PROMO || 0) - rawPromoConIgv) < 0.01) {
      return promoFromMap;
    }
    const listConIgv = Number(
      record.PRECIO_LISTA_CON_IGV ||
      record.U_TQC_PRVT ||
      (Number(record.PRECIO_LISTA || record.price || record.unitPrice || 0) * 1.18) ||
      0
    );
    const baseDiscPct = Number(record.DESCUENTO_PCT ?? record.discount ?? record.sapDiscount ?? 0);
    const totalDisc = listConIgv > 0
      ? Number((((listConIgv - rawPromoConIgv) / listConIgv) * 100).toFixed(2))
      : 0;
    const extraDisc = totalDisc > baseDiscPct ? Number((totalDisc - baseDiscPct).toFixed(2)) : 0;
    return {
      promoPriceConIGV: rawPromoConIgv,
      U_US_PROMO: rawPromoConIgv,
      promoPrice: Number((rawPromoConIgv / 1.18).toFixed(6)),
      promoPriceNeto: Number((rawPromoConIgv / 1.18).toFixed(6)),
      discountPct: extraDisc,
      totalDiscountPct: totalDisc,
      campaignName: record.campaignName || "Oferta del Mes",
    };
  }

  return promoFromMap;
}
