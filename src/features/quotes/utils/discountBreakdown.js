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

export const IGV_FACTOR = 1.18;

/**
 * Redondea un precio neto unitario a 2 decimales replicando el criterio oficial de SAP B1
 * (OADM.PriceDec = 2, p. ej. U_US_PROMO 1.50 / 1.18 = 1.271186... -> 1.27) para derivar
 * el % de descuento exactamente igual que el motor de documentos de SAP (54.48%).
 */
export function roundSapNetUnitPrice(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Resuelve un monto neto sin IGV con precisión completa (mínimo 6 decimales en memoria).
 * Si solo se dispone de un monto con IGV, lo divide entre 1.18 sin redondeo intermedio.
 */
export function resolveNetAmount({ net, gross, taxFactor = IGV_FACTOR } = {}) {
  const netNum = Number(net);
  if (Number.isFinite(netNum) && netNum > 0) return netNum;
  const grossNum = Number(gross);
  if (Number.isFinite(grossNum) && grossNum > 0 && Number.isFinite(taxFactor) && taxFactor > 0) {
    return grossNum / taxFactor;
  }
  return 0;
}

/**
 * Calcula el porcentaje unitario (margen/descuento) siempre sobre valores netos sin IGV:
 * ((precioSinIgv - costoSinIgv) / precioSinIgv) * 100.
 * Mantiene precisión de 6 decimales en memoria y deja el redondeo a 2 decimales solo para la UI.
 */
export function computeNetUnitPercentage({
  precioSinIgv,
  costoSinIgv,
  precioConIgv,
  costoConIgv,
  taxFactor = IGV_FACTOR,
} = {}) {
  const netPrice = resolveNetAmount({ net: precioSinIgv, gross: precioConIgv, taxFactor });
  const netCost = resolveNetAmount({ net: costoSinIgv, gross: costoConIgv, taxFactor });
  if (!(netPrice > 0) || !(netCost >= 0)) return 0;
  return Number((((netPrice - netCost) / netPrice) * 100).toFixed(6));
}

/**
 * Redondea un número a 2 decimales únicamente en el punto final de renderizado en UI.
 */
export function formatUiDecimal2(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0.00";
  return (Math.round((num + Number.EPSILON) * 100) / 100).toFixed(2);
}

/**
 * Calcula métricas unitarias del modal/tarjeta de Lista de Precios manteniendo precisión interna
 * en valores netos sin IGV y conservando el precio con IGV (ej. 2.79 * 1.18 -> 3.29) para pantalla.
 */
export function computeProductPriceModalMetrics(product = {}, promo = null, taxFactor = IGV_FACTOR) {
  const rawListaNet = Number(product.PRECIO_LISTA ?? product.precioSinIgv ?? product.price ?? 0);
  const prvtVal = Number(product.PRECIO_LISTA_CON_IGV ?? product.U_TQC_PRVT ?? 0);
  const precioSinIgv = resolveNetAmount({ net: rawListaNet, gross: prvtVal, taxFactor });
  const precioListaConIgv = prvtVal > 0 ? prvtVal : (precioSinIgv > 0 ? precioSinIgv * taxFactor : 0);

  const rawDescNet = Number(product.PRECIO_DESCUENTO ?? 0);
  const prvtDescVal = Number(product.PRECIO_DESCUENTO_CON_IGV ?? 0);
  const descSinIgv = resolveNetAmount({ net: rawDescNet, gross: prvtDescVal, taxFactor });
  const precioDescConIgv = prvtDescVal > 0 ? prvtDescVal : (descSinIgv > 0 ? descSinIgv * taxFactor : 0);

  const descuentoPct = Number(product.DESCUENTO_PCT || 0);
  const hasDiscount = descuentoPct > 0;
  const regularPriceConIgv = hasDiscount ? precioDescConIgv : precioListaConIgv;

  const rawPromoConIgv = Number(promo?.promoPriceConIGV ?? promo?.U_US_PROMO ?? product.U_US_PROMO ?? 0);
  const explicitPromoNet = Number(
    product.costoSinIgv ??
      product.COSTO_SIN_IGV ??
      product.promoPriceNeto ??
      product.promoPrice ??
      promo?.promoPriceNeto ??
      promo?.promoPrice ??
      0
  );
  const hasPromo = Boolean(promo && (rawPromoConIgv > 0 || explicitPromoNet > 0));
  const promoSinIgvRaw = hasPromo
    ? resolveNetAmount({ net: explicitPromoNet, gross: rawPromoConIgv, taxFactor })
    : 0;
  // Replicar redondeo de precio neto a 2 decimales de SAP B1 (PriceDec=2) al calcular el % promocional:
  // p. ej. U_US_PROMO = 1.50 -> 1.50 / 1.18 = 1.271186... -> 1.27 -> (2.79 - 1.27) / 2.79 = 54.48%
  const promoSinIgv = hasPromo
    ? (explicitPromoNet > 0 && rawPromoConIgv <= 0 ? promoSinIgvRaw : roundSapNetUnitPrice(promoSinIgvRaw))
    : 0;
  const promoPriceConIgv = hasPromo
    ? (rawPromoConIgv > 0 ? rawPromoConIgv : (promoSinIgvRaw > 0 ? promoSinIgvRaw * taxFactor : 0))
    : null;

  const totalDiscountPct = hasPromo
    ? (precioSinIgv > 0 && promoSinIgv > 0
        ? computeNetUnitPercentage({
            precioSinIgv,
            costoSinIgv: promoSinIgv,
            precioConIgv: precioListaConIgv,
            costoConIgv: promoPriceConIgv,
            taxFactor,
          })
        : Number(promo?.totalDiscountPct || 0))
    : descuentoPct;

  const baseDiscountPct = descuentoPct > 0
    ? descuentoPct
    : (promo?.discountPct ? Math.max(0, totalDiscountPct - Number(promo.discountPct)) : 43.3);

  const anteriorPriceConIgv = prvtDescVal > 0
    ? prvtDescVal
    : (precioListaConIgv > 0 ? precioListaConIgv * (1 - baseDiscountPct / 100) : regularPriceConIgv);

  return {
    precioSinIgv,
    promoSinIgv,
    precioListaConIgv,
    precioDescConIgv,
    regularPriceConIgv,
    hasPromo,
    promoPriceConIgv,
    totalDiscountPct,
    baseDiscountPct,
    anteriorPriceConIgv,
    effectiveRegularPrice: Number(anteriorPriceConIgv || regularPriceConIgv || 0),
    displayPromoDiscountPct: formatUiDecimal2(totalDiscountPct),
    displayBaseDiscountPct: formatUiDecimal2(baseDiscountPct),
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
  const rawPromoNeto = Number(record.costoSinIgv ?? record.COSTO_SIN_IGV ?? record.promoPriceNeto ?? record.promoPrice ?? 0);
  const promoChecked = Boolean(record._promoChecked || record.promoChecked);

  if (promoChecked) {
    if (!(rawPromoConIgv > 0 || rawPromoNeto > 0)) {
      return null;
    }
    const finalConIgv = rawPromoConIgv > 0
      ? rawPromoConIgv
      : Number((rawPromoNeto * IGV_FACTOR).toFixed(6));
    const listSinIgv = resolveNetAmount({
      net: record.PRECIO_LISTA || record.precioSinIgv || record.price || record.unitPrice,
      gross: record.PRECIO_LISTA_CON_IGV || record.U_TQC_PRVT,
    });
    const promoSinIgvRaw = resolveNetAmount({ net: rawPromoNeto, gross: finalConIgv });
    const promoSinIgvSap = roundSapNetUnitPrice(promoSinIgvRaw);
    const baseDiscPct = Number(record.DESCUENTO_PCT ?? record.discount ?? record.sapDiscount ?? 0);
    const totalDisc = listSinIgv > 0
      ? computeNetUnitPercentage({ precioSinIgv: listSinIgv, costoSinIgv: promoSinIgvSap })
      : Number(record.totalDiscountPct || promoFromMap?.totalDiscountPct || 0);
    const extraDisc = totalDisc > baseDiscPct ? Number((totalDisc - baseDiscPct).toFixed(6)) : 0;
    const samePriceAsMap = promoFromMap && Math.abs(Number(promoFromMap.promoPriceConIGV || promoFromMap.U_US_PROMO || 0) - finalConIgv) < 0.01;
    const persistedPromoNeto = Number(promoSinIgvRaw.toFixed(6));

    return {
      ...(samePriceAsMap ? promoFromMap : {}),
      promoPriceConIGV: finalConIgv,
      U_US_PROMO: finalConIgv,
      promoPrice: persistedPromoNeto,
      promoPriceNeto: persistedPromoNeto,
      discountPct: extraDisc,
      totalDiscountPct: totalDisc,
      campaignName: (samePriceAsMap && promoFromMap?.campaignName) || record.campaignName || "Oferta del Mes",
    };
  }

  if (rawPromoConIgv > 0 || rawPromoNeto > 0) {
    const finalConIgv = rawPromoConIgv > 0 ? rawPromoConIgv : Number((rawPromoNeto * IGV_FACTOR).toFixed(6));
    const baseDiscPct = Number(record.DESCUENTO_PCT ?? record.discount ?? record.sapDiscount ?? 0);
    if (promoFromMap && Math.abs(Number(promoFromMap.promoPriceConIGV || promoFromMap.U_US_PROMO || 0) - finalConIgv) < 0.01) {
      const mapTotal = Number(promoFromMap.totalDiscountPct || 0);
      if (baseDiscPct > 0 && mapTotal > baseDiscPct) {
        return {
          ...promoFromMap,
          discountPct: Number((mapTotal - baseDiscPct).toFixed(6)),
        };
      }
      return promoFromMap;
    }
    const listSinIgv = resolveNetAmount({
      net: record.PRECIO_LISTA || record.precioSinIgv || record.price || record.unitPrice,
      gross: record.PRECIO_LISTA_CON_IGV || record.U_TQC_PRVT,
    });
    const promoSinIgvRaw = resolveNetAmount({ net: rawPromoNeto, gross: finalConIgv });
    const promoSinIgvSap = roundSapNetUnitPrice(promoSinIgvRaw);
    const totalDisc = listSinIgv > 0
      ? computeNetUnitPercentage({ precioSinIgv: listSinIgv, costoSinIgv: promoSinIgvSap })
      : 0;
    const extraDisc = totalDisc > baseDiscPct ? Number((totalDisc - baseDiscPct).toFixed(6)) : 0;
    const persistedPromoNeto = Number(promoSinIgvRaw.toFixed(6));
    return {
      promoPriceConIGV: finalConIgv,
      U_US_PROMO: finalConIgv,
      promoPrice: persistedPromoNeto,
      promoPriceNeto: persistedPromoNeto,
      discountPct: extraDisc,
      totalDiscountPct: totalDisc,
      campaignName: record.campaignName || "Oferta del Mes",
    };
  }

  if (promoFromMap) {
    const baseDiscPct = Number(record.DESCUENTO_PCT ?? record.discount ?? record.sapDiscount ?? 0);
    const mapTotal = Number(promoFromMap.totalDiscountPct || 0);
    if (baseDiscPct > 0 && mapTotal > baseDiscPct) {
      return {
        ...promoFromMap,
        discountPct: Number((mapTotal - baseDiscPct).toFixed(6)),
      };
    }
  }
  return promoFromMap;
}
