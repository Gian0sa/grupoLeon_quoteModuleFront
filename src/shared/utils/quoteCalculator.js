// Calculadora matemática unificada de totales de cotización/pedido para Grupo León / SAP B1
import { reconcileLineTotalsWithSap } from "../../features/quotes/utils/sapLineReconciliation.js";
import {
  isSpecialAgreementItem,
  resolveSpecialDiscountPct,
} from "../../features/quotes/utils/discountBreakdown.js";
import {
  normalizeCurrency,
  computeSolLineFromUsdLine,
} from "./quoteCurrency.js";
export const APPROVAL_DISCOUNT_THRESHOLD = 50.0; // Umbral a partir del cual requiere aprobación comercial (50.0%)
export const REGULAR_DISCOUNT_CEILING = 55.0;    // Tope comercial estándar para artículos regulares (55.0%)
export const STANDARD_DISCOUNT_CEILING = 55.0;   // Compatibilidad estándar (55.0%)
export const MAX_DISCOUNT_CEILING = 55.0;        // Tope regular base (55.0%)

export const getItemMaxDiscountCeiling = (item) => {
  if (!item) return REGULAR_DISCOUNT_CEILING;
  const isSpecial = isSpecialAgreementItem(item);
  if (isSpecial) {
    const specialDisc = resolveSpecialDiscountPct(item);
    return Math.max(REGULAR_DISCOUNT_CEILING, specialDisc);
  }
  const sapDisc = Math.max(0, Math.min(100, Number(item.sapDiscount ?? item.discount ?? 0)));
  const promoDisc = Math.max(0, Math.min(100, Number(item.promoDiscount ?? item.PromoDiscount ?? 0)));
  const hasPromo = Boolean(promoDisc > 0 || item.promoPrice || item.promoPriceConIGV || item.U_US_PROMO || item.totalDiscountPct);
  if (hasPromo) {
    const promoBaseDisc = Number(item.totalDiscountPct || (sapDisc + promoDisc).toFixed(2));
    return Math.max(REGULAR_DISCOUNT_CEILING, Math.max(80.0, promoBaseDisc));
  }
  return Math.max(REGULAR_DISCOUNT_CEILING, sapDisc);
};

export const isItemWithoutStock = (p) => Boolean(
  p && (
    p.isAgotado === true ||
    (p.stockChecked && typeof p.stock === "number" && p.stock <= 0) ||
    (p.stock !== undefined && p.stock !== null && Number(p.stock) === 0)
  )
);

export const isItemTaxOnly = (p) => Boolean(
  p && (
    p.isTaxOnly === true ||
    p.taxOnly === true ||
    p.taxOnly === "tYES" ||
    p.TaxOnly === "tYES" ||
    p.taxOnly === "Y" ||
    p.TaxOnly === "Y"
  )
);

/**
 * Calcula los precios, descuentos, IGV y totales de una sola línea de cotización
 * siguiendo la regla unificada 18% SUNAT / SAP B1 (Lógica Inversa por línea).
 * Toda línea gravada con stock (!isOutOfStock && !isTaxOnly) calcula:
 *   lineTotalConIGV = Number((unitPriceConIGV * qty).toFixed(2))
 * salvo líneas emitidas en SAP con GrossTotalFC / GrossTotal oficial explícito.
 */
export function computeQuoteLinePricing(p = {}, options = {}) {
  const item = p || {};
  const isSapDoc = Boolean(options.isSapDoc || options.isSapDirect);
  const spItem = options.spItem || null;
  const hasExplicitPromoInfo = Object.prototype.hasOwnProperty.call(options, "promoInfo");
  const promoInfo = hasExplicitPromoInfo ? options.promoInfo : null;

  const rawQty = (item.quantity === "" || item.quantity === undefined || item.quantity === null)
    ? (item.Quantity ?? 1)
    : item.quantity;
  const parsedQty = Number(rawQty);
  const qty = Number.isFinite(parsedQty) ? Math.max(0, parsedQty) : 1;

  const isOutOfStock = isItemWithoutStock(item);
  const isTaxOnly = !isOutOfStock && isItemTaxOnly(item);

  // Detección de artículo de Convenio de Precios Especiales (OSPP SAP)
  const isSpecial = !isOutOfStock && isSpecialAgreementItem(item, spItem);
  const specialDisc = isSpecial ? resolveSpecialDiscountPct(item, spItem) : 0;
  const targetSpecialNetoInput = isSpecial ? Number(item.specialPrice ?? spItem?.specialPrice ?? 0) : 0;

  // Si no tiene stock, no tiene precio ni descuento en el cálculo comercial (Demanda Back Order)
  const candidatePrice = Number(
    item.price ?? item.Price ?? item.unitPrice ?? item.UnitPrice ?? item.importe ?? item.itemPrice ?? (isSpecial ? (spItem?.listPrice ?? item.listPrice) : 0) ?? 0
  );
  const rawListPrice = Math.max(
    0,
    isSpecial && spItem?.listPrice && candidatePrice === 0 ? Number(spItem.listPrice) : candidatePrice
  );
  const listPrice = isOutOfStock ? 0 : rawListPrice;

  // Respetar precio de lista y lógica inversa del IGV para artículos de convenio
  const calculatedSpecialConIGV = isSpecial && listPrice > 0 && specialDisc > 0
    ? Number((Number((listPrice * 1.18).toFixed(2)) * (1 - specialDisc / 100)).toFixed(2))
    : null;
  const rawSpecialConIGV = calculatedSpecialConIGV || item.specialPriceConIGV || item.targetSpecialPriceConIGV || spItem?.specialPriceConIGV || 0;
  const targetSpecialPriceConIGV = isSpecial && Number(rawSpecialConIGV) > 0
    ? Number(rawSpecialConIGV)
    : null;
  const targetSpecialNeto = isSpecial
    ? (targetSpecialNetoInput > 0
        ? targetSpecialNetoInput
        : (targetSpecialPriceConIGV ? Number((targetSpecialPriceConIGV / 1.18).toFixed(6)) : null))
    : null;
  const hasSpecialPrice = Boolean(isSpecial && (targetSpecialNeto > 0 || targetSpecialPriceConIGV > 0 || specialDisc > 0));

  // Descuento base de SAP (%) - Priorizar siempre sapDiscount si existe
  const sapDisc = isOutOfStock
    ? 0
    : Math.max(0, Math.min(100, Number(item.sapDiscount ?? item.discount ?? 0)));
  // Descuento por Promoción / Oferta del Mes (%)
  const promoDisc = (isOutOfStock || isSpecial)
    ? 0
    : Math.max(
        0,
        Math.min(
          100,
          Number(hasExplicitPromoInfo ? (promoInfo?.discountPct || 0) : (item.promoDiscount ?? item.PromoDiscount ?? 0))
        )
      );
  // Descuento adicional o ajuste de margen (%)
  let addDisc = isOutOfStock
    ? 0
    : Number(Number(item.lineDiscount ?? item.LineDiscount ?? 0).toFixed(2));
  if (isNaN(addDisc)) addDisc = 0;

  const grossLine = qty * listPrice;

  // Detección de precio objetivo promocional (U_US_PROMO en SAP = precio final con IGV)
  const targetPromoPriceConIGV = (!isOutOfStock && !isSpecial)
    ? (hasExplicitPromoInfo
        ? (
            (promoInfo?.promoPriceConIGV && Number(promoInfo.promoPriceConIGV) > 0) ? Number(promoInfo.promoPriceConIGV) :
            (promoInfo?.U_US_PROMO && Number(promoInfo.U_US_PROMO) > 0) ? Number(promoInfo.U_US_PROMO) :
            (promoInfo?.promoPrice && Number(promoInfo.promoPrice) > 0 && !promoInfo?.promoPriceNeto) ? Number((Number(promoInfo.promoPrice) * 1.18).toFixed(2)) :
            null
          )
        : (
            (item.promoPriceConIGV && Number(item.promoPriceConIGV) > 0) ? Number(item.promoPriceConIGV) :
            (item.U_US_PROMO && Number(item.U_US_PROMO) > 0) ? Number(item.U_US_PROMO) :
            (item.promoPrice && Number(item.promoPrice) > 0 && !item.promoPriceNeto) ? Number((Number(item.promoPrice) * 1.18).toFixed(2)) :
            null
          ))
    : null;
  const targetPromoNeto = targetPromoPriceConIGV
    ? Number((targetPromoPriceConIGV / 1.18).toFixed(6))
    : ((!isOutOfStock && !isSpecial)
        ? (hasExplicitPromoInfo
            ? (promoInfo?.promoPriceNeto && Number(promoInfo.promoPriceNeto) > 0 ? Number(promoInfo.promoPriceNeto) : null)
            : (item.promoPriceNeto && Number(item.promoPriceNeto) > 0 ? Number(item.promoPriceNeto) : (item.promoPrice && Number(item.promoPrice) > 0 ? Number(item.promoPrice) : null)))
        : null);
  const hasPromoPrice = Boolean(!isOutOfStock && !isSpecial && (targetPromoNeto > 0 || targetPromoPriceConIGV > 0));
  const hasPromo = Boolean(hasPromoPrice || promoDisc > 0);

  // Si la línea proviene directamente de un documento emitido/registrado en SAP:
  // Respetar el total de descuento y montos oficiales aprobados en SAP sin recortarlos
  const isLineFromSap = isSapDoc || Boolean(item.isSapDirect || item.fromSap);

  // En cotizaciones web editables (!isLineFromSap), solo respetar precio bruto explícito (`customPriceConIGV`).
  // Nunca congelar valores derivados previos (`unitPriceConIGV` / `PriceAfterVAT`), ya que bloquearían
  // actualizaciones reales de precio, descuento (*1), promoción (U_US_PROMO) o convenio en SAP.
  const explicitCustomPrice =
    item.customPriceConIGV !== undefined &&
    item.customPriceConIGV !== null &&
    item.customPriceConIGV !== "" &&
    Number(item.customPriceConIGV) > 0
      ? Number(item.customPriceConIGV)
      : null;
  const explicitNetoUSD =
    item.customPriceNeto !== undefined &&
    item.customPriceNeto !== null &&
    item.customPriceNeto !== "" &&
    !isNaN(Number(item.customPriceNeto)) &&
    Number(item.customPriceNeto) > 0
      ? Number(item.customPriceNeto)
      : null;
  const explicitNetoSOL =
    item.customPriceNetoSOL !== undefined &&
    item.customPriceNetoSOL !== null &&
    item.customPriceNetoSOL !== "" &&
    !isNaN(Number(item.customPriceNetoSOL)) &&
    Number(item.customPriceNetoSOL) > 0
      ? Number(Number(item.customPriceNetoSOL).toFixed(2))
      : null;
  const hasExplicitNetoSOL = explicitNetoSOL !== null;
  const isDirectNeto = Boolean(
    !isOutOfStock &&
    !isLineFromSap &&
    !explicitCustomPrice &&
    (explicitNetoUSD !== null || hasExplicitNetoSOL)
  );
  const rawCustomPrice = explicitCustomPrice ?? (isLineFromSap ? (item.unitPriceConIGV || item.PriceAfterVAT) : null);
  const customPrice = !isOutOfStock && !isDirectNeto && rawCustomPrice && Number(rawCustomPrice) > 0
    ? Number(rawCustomPrice)
    : null;

  let totalDisc;
  let hasExceededDiscountCeiling = false;
  if (isOutOfStock) {
    totalDisc = 0;
  } else if (isLineFromSap && item.discountPercent !== undefined && item.discountPercent !== null) {
    totalDisc = Math.max(0, Math.min(100, Number(item.discountPercent)));
    // Si en SAP el descuento total difiere del descuento base y no había addDisc registrado
    if (addDisc === 0 && (sapDisc + promoDisc) > 0 && Math.abs(totalDisc - (sapDisc + promoDisc)) > 0.01) {
      addDisc = Number((totalDisc - (sapDisc + promoDisc)).toFixed(2));
    }
  } else if (hasSpecialPrice) {
    // Convenio oficial SAP: El descuento pactado en SAP (ej. 59.35%) es la base.
    // addDisc solo puede ser <= 0 ("hasta ahí nomás")
    const clampedAddDisc = Math.min(0, addDisc);
    totalDisc = Math.max(0, Math.min(specialDisc, Number((specialDisc + clampedAddDisc).toFixed(2))));
  } else if (hasPromoPrice && targetPromoNeto > 0) {
    // Si el artículo tiene precio de promoción definido, replicar el redondeo de precio neto a 2 decimales
    // de SAP B1 (PriceDec=2: ej. 1.50 / 1.18 = 1.271186 -> 1.27 -> 54.48%) al derivar el % total,
    // preservando abajo el precio promocional exacto con IGV ($1.50) para el cobro total.
    const promoNetWithAddDisc = Number((targetPromoNeto * (1 - addDisc / 100)).toFixed(6));
    const promoNetSap2 = Number((Math.round((promoNetWithAddDisc + Number.EPSILON) * 100) / 100).toFixed(2));
    totalDisc = listPrice > 0
      ? Math.min(100, Math.max(0, Number((((listPrice - promoNetSap2) / listPrice) * 100).toFixed(2))))
      : Number(item.totalDiscountPct || promoInfo?.totalDiscountPct || (sapDisc + promoDisc).toFixed(2));
  } else {
    const rawTotalDisc = sapDisc + promoDisc + addDisc;
    const applicableCeiling = getItemMaxDiscountCeiling({
      ...item,
      sapDiscount: sapDisc,
      promoDiscount: promoDisc,
      ...(hasPromoPrice ? { promoPriceConIGV: targetPromoPriceConIGV, promoPrice: targetPromoNeto } : {}),
    });
    totalDisc = Math.min(applicableCeiling, Math.max(0, rawTotalDisc));
    if (!customPrice && rawTotalDisc > applicableCeiling + 0.01) {
      hasExceededDiscountCeiling = true;
    }
  }

  // Regla de simulación matemática unificada 18% SUNAT / SAP B1 por línea (Lógica Inversa):
  let netUnitPrice;
  let unitTax;
  let unitPriceConIGV;
  let resolvedBaseSpecialConIGV = 0;

  if (isOutOfStock) {
    netUnitPrice = 0;
    unitTax = 0;
    unitPriceConIGV = 0;
  } else if (isDirectNeto && explicitNetoUSD !== null) {
    // Modo Neto (OC): precio unitario neto exacto -> base neta primero, luego IGV 18%
    const netUnitUSD = hasExplicitNetoSOL
      ? Number(explicitNetoUSD.toFixed(6))
      : Number(explicitNetoUSD.toFixed(2));
    netUnitPrice = netUnitUSD;
    unitPriceConIGV = Number((netUnitUSD * 1.18).toFixed(2));
    unitTax = Number(Math.max(0, unitPriceConIGV - Number(netUnitUSD.toFixed(2))).toFixed(2));
    if (listPrice > 0) {
      const rawNetoDisc = ((listPrice - netUnitUSD) / listPrice) * 100;
      totalDisc = Math.min(100, Math.max(0, Number(rawNetoDisc.toFixed(2))));
      const baseRefDisc = isSpecial ? specialDisc : (sapDisc + promoDisc);
      addDisc = Number((totalDisc - baseRefDisc).toFixed(2));
      const applicableCeiling = getItemMaxDiscountCeiling({
        ...item,
        isSpecialPrice: isSpecial,
        specialDiscount: specialDisc,
        sapDiscount: sapDisc,
        promoDiscount: promoDisc,
        ...(hasPromoPrice ? { promoPriceConIGV: targetPromoPriceConIGV, promoPrice: targetPromoNeto } : {}),
      });
      if (rawNetoDisc > applicableCeiling + 0.01) {
        hasExceededDiscountCeiling = true;
      }
    }
  } else if (isLineFromSap && item.finalPrice) {
    netUnitPrice = Number(Number(item.finalPrice).toFixed(6));
    unitTax = Number((netUnitPrice * 0.18).toFixed(6));
    const sapExplicitUnitConIGV = Number(item.unitPriceConIGV || item.PriceAfterVAT || 0);
    unitPriceConIGV = sapExplicitUnitConIGV > 0
      ? Number(sapExplicitUnitConIGV.toFixed(2))
      : Number((netUnitPrice + unitTax).toFixed(2));
  } else if (hasSpecialPrice && (targetSpecialNeto > 0 || targetSpecialPriceConIGV > 0 || specialDisc > 0)) {
    // Convenio Oficial SAP B1 (Lógica Inversa oficial)
    const baseSpecialNeto = targetSpecialNeto > 0
      ? targetSpecialNeto
      : (listPrice > 0 && specialDisc > 0 ? Number((listPrice * (1 - specialDisc / 100)).toFixed(6)) : Number((targetSpecialPriceConIGV / 1.18).toFixed(6)));
    const baseSpecialConIGV = targetSpecialPriceConIGV > 0
      ? targetSpecialPriceConIGV
      : (listPrice > 0 && specialDisc > 0 ? Number((Number((listPrice * 1.18).toFixed(2)) * (1 - specialDisc / 100)).toFixed(2)) : Number((baseSpecialNeto * 1.18).toFixed(2)));
    resolvedBaseSpecialConIGV = baseSpecialConIGV;
    const clampedAddDisc = Math.min(0, addDisc);
    if (customPrice && customPrice >= baseSpecialConIGV - 0.02) {
      unitPriceConIGV = Number(customPrice.toFixed(2));
      netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
      const finalNet2 = Number(netUnitPrice.toFixed(2));
      unitTax = Number((unitPriceConIGV - finalNet2).toFixed(2));
      if (listPrice > 0) {
        totalDisc = Math.min(specialDisc, Math.max(0, Number((((listPrice - netUnitPrice) / listPrice) * 100).toFixed(2))));
        addDisc = Number((totalDisc - specialDisc).toFixed(2));
      } else {
        totalDisc = specialDisc;
      }
    } else if (clampedAddDisc === 0) {
      unitPriceConIGV = Number(baseSpecialConIGV.toFixed(2));
      netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
      const finalNet2 = Number(netUnitPrice.toFixed(2));
      unitTax = Number((unitPriceConIGV - finalNet2).toFixed(2));
      if (listPrice > 0 && !isLineFromSap) {
        totalDisc = Math.min(specialDisc, Math.max(0, Number((((listPrice - netUnitPrice) / listPrice) * 100).toFixed(2))));
      }
    } else {
      netUnitPrice = Number((baseSpecialNeto * (1 - clampedAddDisc / 100)).toFixed(6));
      const finalNet2 = Number(netUnitPrice.toFixed(2));
      unitTax = Number((finalNet2 * 0.18).toFixed(2));
      unitPriceConIGV = Number((finalNet2 + unitTax).toFixed(2));
      if (listPrice > 0) {
        totalDisc = Math.min(specialDisc, Math.max(0, Number((((listPrice - netUnitPrice) / listPrice) * 100).toFixed(2))));
      }
    }
  } else if (customPrice) {
    // Lógica Inversa oficial con IGV
    unitPriceConIGV = Number(customPrice.toFixed(2));
    netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
    const finalNet2 = Number(netUnitPrice.toFixed(2));
    unitTax = Number((unitPriceConIGV - finalNet2).toFixed(2));
    if (!isLineFromSap && listPrice > 0) {
      totalDisc = Math.min(100, Math.max(0, Number((((listPrice - netUnitPrice) / listPrice) * 100).toFixed(2))));
    }
  } else if (hasPromoPrice && targetPromoNeto > 0) {
    if (targetPromoPriceConIGV > 0 && addDisc === 0) {
      // U_US_PROMO es el precio final CON IGV: se respeta exacto, igual que lo envía el
      // backend a SAP (PriceAfterVAT). Partir del neto daba 117.91 en vez de 117.90.
      unitPriceConIGV = Number(targetPromoPriceConIGV.toFixed(2));
      netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
      const finalNet2 = Number(netUnitPrice.toFixed(2));
      unitTax = Number((unitPriceConIGV - finalNet2).toFixed(2));
    } else {
      netUnitPrice = Number((targetPromoNeto * (1 - addDisc / 100)).toFixed(6));
      const finalNet2 = Number(netUnitPrice.toFixed(2));
      unitTax = Number((finalNet2 * 0.18).toFixed(2));
      unitPriceConIGV = Number((finalNet2 + unitTax).toFixed(2));
    }
  } else {
    netUnitPrice = Number((listPrice * (1 - totalDisc / 100)).toFixed(6));
    const finalNet2 = Number(netUnitPrice.toFixed(2));
    unitTax = Number((finalNet2 * 0.18).toFixed(2));
    unitPriceConIGV = Number((finalNet2 + unitTax).toFixed(2));
  }

  const finalUnitPrice = Number(netUnitPrice.toFixed(2));
  const isTaxableInStock = Boolean(!isOutOfStock && !isTaxOnly);
  const isDirectConIGV = isTaxableInStock && !isDirectNeto;

  const sapGrossTotal = isLineFromSap ? Number(item.GrossTotalFC ?? item.GrossTotal ?? 0) : 0;
  const sapExplicitNetTotal = isLineFromSap && (item.referentialNetTotal || (!isTaxOnly && (item.subtotal || item.lineTotal)))
    ? Number(item.referentialNetTotal || item.subtotal || item.lineTotal)
    : null;

  let referentialLineConIGV = 0;
  let lineTotalConIGV = 0;
  let referentialNetLine = 0;
  let lineTax = 0;
  let rawNetLineExact = 0;

  if (isOutOfStock) {
    referentialLineConIGV = 0;
    lineTotalConIGV = 0;
    referentialNetLine = 0;
    lineTax = 0;
    rawNetLineExact = 0;
  } else if (isDirectNeto && explicitNetoUSD !== null) {
    // Modo Neto (OC): Net = round2(netUnit * qty), Tax = round2(Net * 0.18), Gross = round2(Net + Tax)
    referentialNetLine = Number((netUnitPrice * qty).toFixed(2));
    lineTax = Number((referentialNetLine * 0.18).toFixed(2));
    referentialLineConIGV = Number((referentialNetLine + lineTax).toFixed(2));
    lineTotalConIGV = isTaxOnly ? lineTax : referentialLineConIGV;
    rawNetLineExact = isTaxOnly ? 0 : referentialNetLine;
  } else if (isTaxOnly) {
    referentialNetLine = sapExplicitNetTotal !== null
      ? Number(sapExplicitNetTotal.toFixed(2))
      : Number((qty * finalUnitPrice).toFixed(2));
    lineTax = (isLineFromSap && item.taxTotal !== undefined && Number(item.taxTotal) > 0)
      ? Number(Number(item.taxTotal).toFixed(2))
      : Number((referentialNetLine * 0.18).toFixed(2));
    referentialLineConIGV = Number((referentialNetLine + lineTax).toFixed(2));
    lineTotalConIGV = lineTax;
    rawNetLineExact = 0;
  } else {
    // Toda línea gravada con stock totaliza exactamente desde unitPriceConIGV * qty (igual que SAP GrossTotalFC)
    referentialLineConIGV = (isLineFromSap && sapGrossTotal > 0)
      ? Number(sapGrossTotal.toFixed(2))
      : Number((unitPriceConIGV * qty).toFixed(2));
    lineTotalConIGV = referentialLineConIGV;
    rawNetLineExact = sapExplicitNetTotal !== null
      ? sapExplicitNetTotal
      : (lineTotalConIGV / 1.18);
    referentialNetLine = Number(rawNetLineExact.toFixed(2));
    lineTax = Number((lineTotalConIGV - referentialNetLine).toFixed(2));
  }

  const netLine = (isOutOfStock || isTaxOnly) ? 0 : referentialNetLine;
  const discAmount = (isOutOfStock || isTaxOnly) ? 0 : Math.max(0, grossLine - netLine);

  const isVolumeLine = !isOutOfStock && !isTaxOnly && qty > 100 && totalDisc > APPROVAL_DISCOUNT_THRESHOLD + 0.01;

  const requiresApproval = !isOutOfStock && (
    isTaxOnly ||
    (hasSpecialPrice
      ? (addDisc > 0 || isVolumeLine)
      : (totalDisc > APPROVAL_DISCOUNT_THRESHOLD + 0.009 || isVolumeLine))
  );

  const resolvedCampaignName = !isOutOfStock
    ? (item.campaignName || (hasSpecialPrice ? "Convenio Cliente" : (promoDisc > 0 ? (promoInfo?.campaignName || "Oferta del Mes") : undefined)))
    : undefined;

  return {
    ...item,
    customPriceConIGV: isDirectNeto ? null : (explicitCustomPrice ?? (isLineFromSap ? customPrice : null)),
    customPriceNeto: explicitNetoUSD,
    customPriceNetoSOL: explicitNetoSOL,
    isDirectNeto,
    quantity: qty,
    price: listPrice,
    unitPrice: listPrice,
    sapDiscount: sapDisc,
    promoDiscount: promoDisc,
    campaignName: resolvedCampaignName,
    lineDiscount: addDisc,
    discountPercent: Number(totalDisc.toFixed(2)),
    discount: sapDisc,
    discountAmount: Number(discAmount.toFixed(2)),
    discountedUnitPrice: netUnitPrice,
    finalUnitPrice,
    unitPriceConIGV,
    isTaxOnly,
    taxOnly: isTaxOnly,
    referentialNetTotal: referentialNetLine,
    referentialLineConIGV,
    lineTotal: netLine,
    totalPrice: netLine,
    lineTotalConIGV,
    taxTotal: lineTax,
    igvLine: lineTax,
    requiresApproval,
    isHigherMargin: !isOutOfStock && !isTaxOnly && (addDisc < 0 || Boolean(hasSpecialPrice && customPrice && resolvedBaseSpecialConIGV > 0 && unitPriceConIGV > resolvedBaseSpecialConIGV + 0.009)),
    isVolumeDiscount: isVolumeLine,
    isExceedingCeiling: !isOutOfStock && !isTaxOnly && !isLineFromSap && !hasSpecialPrice && (sapDisc + promoDisc + addDisc > MAX_DISCOUNT_CEILING + 0.01),
    isDirectConIGV,
    rawNetLineExact,
    isOutOfStock,
    isBackOrder: isOutOfStock,
    isSpecial,
    hasSpecialPrice,
    specialDisc,
    hasPromoPrice,
    hasPromo,
    _meta: {
      grossLine,
      discAmount,
      netLine,
      referentialNetLine,
      isVolumeLine,
      hasAdditionalDiscount: !isOutOfStock && addDisc > 0,
      hasDiscountAboveThreshold: !isOutOfStock && !isTaxOnly && !hasSpecialPrice && totalDisc > APPROVAL_DISCOUNT_THRESHOLD + 0.009,
      hasExceededDiscountCeiling,
    },
  };
}

export function calculateQuoteTotals(products = [], exchangeRate = 3.45, options = {}) {
  const tc = Number(exchangeRate) || 3.45;
  const isSapDoc = Boolean(options.isSapDoc || options.isSapDirect);

  let grossSubtotalUSD = 0;   // Suma de (qty × precio de lista) antes de descuentos
  let totalDiscountUSD = 0;  // Suma de montos descontados
  let netSubtotalUSD = 0;    // Base imponible neta (Suma de líneas con descuento)
  let taxOnlyBaseRefUSD = 0; // Base referencial neta de líneas Transferencia Gratuita (solo para IGV)
  let taxOnlyCount = 0;
  let hasAdditionalDiscount = false;
  let hasVolumeDiscount = false; // Descuentos mayores a 50% hasta 55% por volumen (>100 uds)
  let hasDiscountAboveThreshold = false; // Descuentos mayores o iguales a 50%
  let hasExceededDiscountCeiling = false;

  const normalizedProducts = (products || []).map((p) => {
    const computed = computeQuoteLinePricing(p, { isSapDoc });
    const {
      _meta,
      finalUnitPrice: _finalUnitPrice,
      isSpecial: _isSpecial,
      hasSpecialPrice: _hasSpecialPrice,
      specialDisc: _specialDisc,
      hasPromoPrice: _hasPromoPrice,
      hasPromo: _hasPromo,
      ...normalizedLine
    } = computed;

    if (_meta.hasExceededDiscountCeiling) {
      hasExceededDiscountCeiling = true;
    }
    if (_meta.hasAdditionalDiscount) {
      hasAdditionalDiscount = true;
    }
    if (_meta.isVolumeLine) {
      hasVolumeDiscount = true;
    }
    if (_meta.hasDiscountAboveThreshold) {
      hasDiscountAboveThreshold = true;
    }

    if (!normalizedLine.isOutOfStock) {
      if (normalizedLine.isTaxOnly) {
        taxOnlyCount += 1;
        taxOnlyBaseRefUSD += _meta.referentialNetLine;
      } else {
        grossSubtotalUSD += _meta.grossLine;
        totalDiscountUSD += _meta.discAmount;
        netSubtotalUSD += _meta.netLine;
      }
    }

    const solPricing = computeSolLineFromUsdLine(
      {
        unitPriceConIGV: normalizedLine.unitPriceConIGV,
        quantity: normalizedLine.quantity,
        isTaxOnly: normalizedLine.isTaxOnly,
        isOutOfStock: normalizedLine.isOutOfStock,
        priceCurrency: p?.priceCurrency ?? normalizedLine.priceCurrency,
        customPriceConIGVSOL: p?.customPriceConIGVSOL ?? normalizedLine.customPriceConIGVSOL,
        customPriceNeto: p?.customPriceNeto ?? normalizedLine.customPriceNeto,
        customPriceNetoSOL: p?.customPriceNetoSOL ?? normalizedLine.customPriceNetoSOL,
        unitPriceConIGVSOL: p?.unitPriceConIGVSOL,
        netUnitPriceSOL: p?.netUnitPriceSOL,
        displayNetUnitSOL: p?.displayNetUnitSOL,
        lineNetSOL: p?.lineNetSOL,
        lineTaxSOL: p?.lineTaxSOL,
        lineTotalConIGVSOL: p?.lineTotalConIGVSOL,
        referentialNetSOL: p?.referentialNetSOL,
      },
      tc
    );

    return {
      ...normalizedLine,
      ...solPricing,
      isDirectNeto: Boolean(normalizedLine.isDirectNeto || solPricing.isDirectNeto),
    };
  });

  // Reconciliación dinámica por documento para líneas gravadas con precio c/IGV exacto:
  // SAP calcula el Neto del documento desde el Bruto total (Gross / 1.18) y el IGV como
  // diferencia, absorbiendo el ±0.01 en la línea más cercana a 0.5¢.
  const directLines = normalizedProducts.filter((p) => p.isDirectConIGV);
  if (directLines.length > 0) {
    const directGrossSum = Number(directLines.reduce((acc, it) => acc + (it.lineTotalConIGV || 0), 0).toFixed(2));
    const officialDirectNet = Number((directGrossSum / 1.18).toFixed(2));
    const reconciledDirectNets = reconcileLineTotalsWithSap(
      directLines.map((d) => ({ rawLineTotal: d.rawNetLineExact })),
      officialDirectNet
    );
    directLines.forEach((line, idx) => {
      const reconciledNet = reconciledDirectNets[idx];
      if (typeof reconciledNet === "number" && !isNaN(reconciledNet)) {
        line.lineTotal = reconciledNet;
        line.totalPrice = reconciledNet;
        line.taxTotal = Number((line.lineTotalConIGV - reconciledNet).toFixed(2));
        line.igvLine = line.taxTotal;
      }
    });
  }
  
  const inStockProducts = normalizedProducts.filter((p) => !p.isOutOfStock);
  const backOrderProducts = normalizedProducts.filter((p) => p.isOutOfStock);

  // Totales contables oficiales SUNAT / SAP B1:
  // Base Imponible = Suma exacta de bases netas de las líneas
  // IGV 18% = Suma exacta de impuestos de las líneas
  // Total General = Base Imponible + IGV (sin desfase de centavos ni descuentos ocultos)
  const rawNetSubtotal = inStockProducts.reduce((acc, it) => acc + (it.lineTotal || 0), 0);
  const rawTaxTotal = inStockProducts.reduce((acc, it) => acc + (it.taxTotal || 0), 0);

  const subtotalUSD = Number(rawNetSubtotal.toFixed(2));
  const igvUSD = Number(rawTaxTotal.toFixed(2));
  const grandTotalUSD = Number((subtotalUSD + igvUSD).toFixed(2));

  // Valores exactos en Soles (SOL) con paridad línea-por-línea a 2 decimales de SAP B1 (OADM.PriceAccuracy = 2):
  const rawNetSubtotalSOL = inStockProducts.reduce((acc, it) => acc + (it.lineNetSOL || 0), 0);
  const rawTaxTotalSOL = inStockProducts.reduce((acc, it) => acc + (it.lineTaxSOL || 0), 0);
  const taxOnlyBaseRefSOL = inStockProducts.reduce(
    (acc, it) => acc + (it.isTaxOnly ? (it.referentialNetSOL || 0) : 0),
    0
  );

  const subtotalSOL = Number(rawNetSubtotalSOL.toFixed(2));
  const igvSOL = Number(rawTaxTotalSOL.toFixed(2));
  const grandTotalSOL = Number((subtotalSOL + igvSOL).toFixed(2));
  const discPct = grossSubtotalUSD > 0 ? (totalDiscountUSD / grossSubtotalUSD) * 100 : 0;

  const selectedCurrency = normalizeCurrency(options.currency);
  const isSol = selectedCurrency === "SOL";
  const displayGrandTotal = isSol ? grandTotalSOL : grandTotalUSD;
  const displaySubtotal = isSol ? subtotalSOL : subtotalUSD;
  const displayIgv = isSol ? igvSOL : igvUSD;
  const currencySymbol = isSol ? "S/ " : "$";

  return {
    normalizedProducts,
    inStockProducts,
    backOrderProducts,
    hasBackOrder: backOrderProducts.length > 0,
    grossSubtotalUSD: Number(grossSubtotalUSD.toFixed(2)),
    totalDiscountUSD: Number(totalDiscountUSD.toFixed(2)),
    subtotalUSD, // Subtotal neto afectado
    netBaseUSD: subtotalUSD,
    igvUSD,      // IGV 18% exacto sobre la base neta
    grandTotalUSD, // Total general exacto (Subtotal + IGV)
    subtotalSOL,
    igvSOL,
    grandTotalSOL,
    currency: selectedCurrency,
    currencySymbol,
    displayGrandTotal,
    displaySubtotal,
    displayIgv,
    discPct: Number(discPct.toFixed(2)),
    tc,
    hasAdditionalDiscount,
    hasVolumeDiscount,
    hasDiscountAboveThreshold,
    hasExceededDiscountCeiling,
    hasTaxOnlyItems: taxOnlyCount > 0,
    taxOnlyCount,
    taxOnlyBaseRefUSD: Number(taxOnlyBaseRefUSD.toFixed(2)),
    taxOnlyBaseRefSOL: Number(taxOnlyBaseRefSOL.toFixed(2)),
    requiresDiscountApproval: hasVolumeDiscount || hasDiscountAboveThreshold || taxOnlyCount > 0,
    standardDiscountCeiling: STANDARD_DISCOUNT_CEILING,
    maxDiscountCeiling: MAX_DISCOUNT_CEILING,
    approvalDiscountThreshold: APPROVAL_DISCOUNT_THRESHOLD,
  };
}

/**
 * Obtiene el total en USD de una cotización de forma ultra-robusta
 * garantizando que nunca retorne $0.00 si existe un total o items guardados.
 */
export function getQuoteTotalUSD(quoteOrProducts, tc = 3.76) {
  if (!quoteOrProducts) return 0;

  if (typeof quoteOrProducts === "object" && !Array.isArray(quoteOrProducts)) {
    const q = quoteOrProducts;
    // Si la cotización ya fue emitida a SAP y tiene DocTotalFc oficial de SAP, priorizarlo
    const sapOfficialTotal = Number(q.DocTotalFc || q.DocTotalSys || (q.DocTotal && (q.DocCurrency === "USD" || !q.DocCurrency) ? q.DocTotal : null));
    if (q.sapDocNum && !isNaN(sapOfficialTotal) && sapOfficialTotal > 0) {
      return Number(sapOfficialTotal.toFixed(2));
    }

    // 1. Priorizar el total almacenado oficial y confirmado
    const stored = Number(
      q.totals?.grandTotalUSD ??
      q.grandTotalUSD ??
      q.totals?.grandTotal ??
      q.grandTotal ??
      q.totalUSD ??
      q.DocTotalFc ??
      (q.DocTotal && (q.DocCurrency === "USD" || !q.DocCurrency) ? q.DocTotal : null) ??
      q.totals?.netTotal ??
      q.totalAmount ??
      q.total ??
      q.amount ??
      0
    );
    if (!isNaN(stored) && stored > 0) {
      return Number(stored.toFixed(2));
    }

    // 2. Solo si no hay total oficial guardado, recalcular dinámicamente desde los productos
    const prods = q.products || q.items || [];
    if (Array.isArray(prods) && prods.length > 0) {
      const calc = calculateQuoteTotals(prods, q.totals?.tc || tc).grandTotalUSD;
      if (calc > 0) return calc;
    }
    return 0;
  }

  if (Array.isArray(quoteOrProducts)) {
    return calculateQuoteTotals(quoteOrProducts, tc).grandTotalUSD;
  }

  return 0;
}

/**
 * Formatea un número o monto con comas de miles y dos decimales (ej: 2,708.50)
 * Si el valor es nulo, indefinido o no numérico, devuelve "0.00".
 */
export function formatThousands(val, decimals = 2) {
  if (val === null || val === undefined || val === "") return (0).toFixed(decimals);
  const num = Number(val);
  if (isNaN(num)) return (0).toFixed(decimals);
  return num.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Convierte un Precio Objetivo Final (Con o Sin IGV) a descuento porcentual exacto sobre el precio lista de SAP.
 */
export function calculateDiscountFromTargetPrice({
  basePrice,
  baseFixedDisc = 0,
  targetPrice,
  isWithTax = true,
  taxRate = 0.18,
}) {
  const pLista = Number(basePrice) || 0;
  const pTarget = Number(targetPrice) || 0;
  if (pLista <= 0 || pTarget <= 0) {
    return {
      netTarget: 0,
      totalDiscPct: 0,
      additionalDisc: 0,
      priceWithTax: 0,
      taxAmount: 0,
    };
  }

  const netTarget = isWithTax ? pTarget / (1 + taxRate) : pTarget;
  const totalDiscPct = ((pLista - netTarget) / pLista) * 100;
  const additionalDisc = totalDiscPct - Number(baseFixedDisc || 0);

  return {
    netTarget: Number(netTarget.toFixed(6)),
    totalDiscPct: Number(totalDiscPct.toFixed(4)),
    additionalDisc: Number(additionalDisc.toFixed(4)),
    priceWithTax: Number((netTarget * (1 + taxRate)).toFixed(2)),
    taxAmount: Number((netTarget * taxRate).toFixed(2)),
  };
}

const SPANISH_MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Setiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

/**
 * Extrae día, mes y año calendario sin desplazamiento UTC (-1 día en Perú UTC-5)
 * para cadenas ISO como "2026-11-26" o "2026-11-26T00:00:00Z".
 */
export function parseCalendarDateParts(rawDate) {
  if (typeof rawDate === "string") {
    const clean = rawDate.trim().split("T")[0];
    const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      const year = Number(match[1]);
      const monthIdx = Number(match[2]) - 1;
      const dayNum = Number(match[3]);
      if (monthIdx >= 0 && monthIdx <= 11 && dayNum >= 1 && dayNum <= 31) {
        return {
          day: String(dayNum).padStart(2, "0"),
          monthIndex: monthIdx,
          monthName: SPANISH_MONTHS[monthIdx],
          fullYear: String(year),
          shortYear: String(year).slice(-2),
        };
      }
    }
  }

  const parsed = rawDate ? new Date(rawDate) : new Date();
  const dateObj = isNaN(parsed.getTime()) ? new Date() : parsed;
  const fullYear = String(dateObj.getFullYear());
  return {
    day: String(dateObj.getDate()).padStart(2, "0"),
    monthIndex: dateObj.getMonth(),
    monthName: SPANISH_MONTHS[dateObj.getMonth()],
    fullYear,
    shortYear: fullYear.slice(-2),
  };
}

/**
 * Resuelve los totales oficiales (Subtotal, IGV y Total) para vistas, drawer y talonario PDF.
 * Evita que totales obsoletos guardados en `quote.totals` (p. ej. antes de sincronizar promociones)
 * contradigan el total oficial de SAP (`DocTotalFc` / `DocTotalSys`) o la suma real de las líneas.
 */
export function resolveOfficialDocumentTotals(
  quote = {},
  calcRes = {},
  { isSol = false, tc = 3.45, isEmittedToSap = false } = {}
) {
  const rate = Number(tc) > 0 ? Number(tc) : 3.45;
  const hasTaxOnly = Boolean(
    quote?.totals?.hasTaxOnlyItems ||
      quote?.hasTaxOnlyItems ||
      calcRes?.hasTaxOnlyItems
  );
  const hasCalculatedProducts =
    Array.isArray(calcRes?.normalizedProducts) &&
    calcRes.normalizedProducts.length > 0;

  const calcSubUSD = Number(calcRes?.subtotalUSD || 0);
  const calcIgvUSD = Number(calcRes?.igvUSD || 0);
  const calcGrandUSD = Number(calcRes?.grandTotalUSD || 0);

  const docRate = Number(quote?.DocRate || quote?.docRate || 0);
  const rawDocCurrency = String(quote?.DocCurrency || quote?.docCurrency || "").trim();
  const isSapLocalSol = Boolean(rawDocCurrency) && normalizeCurrency(rawDocCurrency) === "SOL";

  const sapGrandUSD = Number(
    quote?.DocTotalSys && Number(quote.DocTotalSys) > 0
      ? Number(quote.DocTotalSys)
      : quote?.DocTotalFc && Number(quote.DocTotalFc) > 0
        ? Number(quote.DocTotalFc)
        : quote?.DocTotal && docRate > 0 && !isSapLocalSol
          ? Number((Number(quote.DocTotal) / docRate).toFixed(2))
          : 0
  );
  const sapIgvUSD = Number(
    quote?.VatSumSys && Number(quote.VatSumSys) > 0
      ? Number(quote.VatSumSys)
      : quote?.VatSumFc && Number(quote.VatSumFc) > 0
        ? Number(quote.VatSumFc)
        : quote?.VatSum && docRate > 0 && !isSapLocalSol
          ? Number((Number(quote.VatSum) / docRate).toFixed(2))
          : 0
  );

  const storedGrandUSD = Number(
    quote?.totals?.grandTotalUSD ??
      quote?.totals?.grandTotal ??
      quote?.grandTotalUSD ??
      0
  );
  const storedSubUSD = Number(
    quote?.totals?.subtotalUSD ??
      quote?.totals?.subTotalUSD ??
      quote?.subtotalUSD ??
      0
  );
  const storedIgvUSD = Number(
    quote?.totals?.igvUSD ?? quote?.totals?.igv ?? quote?.igvUSD ?? 0
  );
  const hasStoredSubUSD =
    quote?.totals?.subtotalUSD !== undefined ||
    quote?.totals?.subTotalUSD !== undefined ||
    quote?.subtotalUSD !== undefined;

  const isStoredCoherentWithCalc =
    storedGrandUSD > 0 &&
    Math.abs(storedGrandUSD - calcGrandUSD) <= 0.1 &&
    (storedSubUSD > 0 || (hasTaxOnly && hasStoredSubUSD)) &&
    Math.abs(storedSubUSD - calcSubUSD) <= 0.1 &&
    Math.abs(storedSubUSD + storedIgvUSD - storedGrandUSD) <= 0.05;

  let grandTotalUSD = 0;
  let subtotalUSD = 0;
  let igvUSD = 0;

  if (isEmittedToSap && sapGrandUSD > 0) {
    grandTotalUSD = Number(sapGrandUSD.toFixed(2));
    if (sapIgvUSD > 0) {
      igvUSD = Number(sapIgvUSD.toFixed(2));
      subtotalUSD =
        hasTaxOnly && calcSubUSD === 0
          ? 0
          : Number(Math.max(0, grandTotalUSD - igvUSD).toFixed(2));
    } else if (hasTaxOnly && calcSubUSD === 0) {
      subtotalUSD = 0;
      igvUSD = grandTotalUSD;
    } else {
      subtotalUSD = Number((grandTotalUSD / 1.18).toFixed(2));
      igvUSD = Number(Math.max(0, grandTotalUSD - subtotalUSD).toFixed(2));
    }
  } else if (hasCalculatedProducts && (calcGrandUSD > 0 || hasTaxOnly)) {
    if (isStoredCoherentWithCalc) {
      subtotalUSD = Number(storedSubUSD.toFixed(2));
      igvUSD = Number(storedIgvUSD.toFixed(2));
      grandTotalUSD = Number(storedGrandUSD.toFixed(2));
    } else {
      subtotalUSD = Number(calcSubUSD.toFixed(2));
      igvUSD = Number(calcIgvUSD.toFixed(2));
      grandTotalUSD = Number(calcGrandUSD.toFixed(2));
    }
  } else {
    grandTotalUSD =
      storedGrandUSD > 0
        ? Number(storedGrandUSD.toFixed(2))
        : Number((sapGrandUSD || calcGrandUSD || 0).toFixed(2));
    subtotalUSD =
      storedSubUSD > 0 || (hasTaxOnly && hasStoredSubUSD)
        ? Number(storedSubUSD.toFixed(2))
        : hasTaxOnly
          ? Number(calcSubUSD.toFixed(2))
          : Number((grandTotalUSD / 1.18).toFixed(2));
    igvUSD =
      storedIgvUSD > 0 && Math.abs(subtotalUSD + storedIgvUSD - grandTotalUSD) <= 0.05
        ? Number(storedIgvUSD.toFixed(2))
        : Number(Math.max(0, grandTotalUSD - subtotalUSD).toFixed(2));
  }

  const calcSubSOL = Number(calcRes?.subtotalSOL || 0);
  const calcIgvSOL = Number(calcRes?.igvSOL || 0);
  const calcGrandSOL = Number(calcRes?.grandTotalSOL || 0);

  let grandTotalSOL =
    hasCalculatedProducts && (calcGrandSOL > 0 || hasTaxOnly)
      ? Number(calcGrandSOL.toFixed(2))
      : Number((grandTotalUSD * rate).toFixed(2));
  let subtotalSOL =
    hasCalculatedProducts && (calcGrandSOL > 0 || hasTaxOnly)
      ? Number(calcSubSOL.toFixed(2))
      : Number((subtotalUSD * rate).toFixed(2));
  let igvSOL =
    hasCalculatedProducts && (calcGrandSOL > 0 || hasTaxOnly)
      ? Number(calcIgvSOL.toFixed(2))
      : Number(Math.max(0, grandTotalSOL - subtotalSOL).toFixed(2));

  const officialEmittedSolTotal = Number(
    (isSapLocalSol || !rawDocCurrency ? quote?.DocTotal : 0) ||
      quote?.grandTotalSOL ||
      quote?.totals?.grandTotalSOL ||
      quote?.totals?.grandTotalPEN ||
      0
  );

  if (isSol && isEmittedToSap && officialEmittedSolTotal > 0) {
    grandTotalSOL = Number(officialEmittedSolTotal.toFixed(2));
    const sapVatSol = Number(
      (isSapLocalSol || !rawDocCurrency ? quote?.VatSum : 0) ||
        quote?.igvSOL ||
        quote?.totals?.igvSOL ||
        0
    );
    if (sapVatSol > 0) {
      igvSOL = Number(sapVatSol.toFixed(2));
      subtotalSOL =
        hasTaxOnly && calcSubUSD === 0
          ? 0
          : Number(Math.max(0, grandTotalSOL - igvSOL).toFixed(2));
    } else {
      subtotalSOL = hasTaxOnly && calcSubUSD === 0 ? 0 : Number((grandTotalSOL / 1.18).toFixed(2));
      igvSOL = Number(Math.max(0, grandTotalSOL - subtotalSOL).toFixed(2));
    }
  } else if (isSol && !isEmittedToSap) {
    if (hasCalculatedProducts && (calcGrandSOL > 0 || hasTaxOnly)) {
      subtotalSOL = Number(calcSubSOL.toFixed(2));
      igvSOL = Number(calcIgvSOL.toFixed(2));
      grandTotalSOL = Number(calcGrandSOL.toFixed(2));
    } else {
      const storedGrandSOL = Number(
        quote?.totals?.grandTotalSOL ??
          quote?.totals?.grandTotalPEN ??
          quote?.grandTotalSOL ??
          0
      );
      const storedSubSOL = Number(
        quote?.totals?.subtotalSOL ??
          quote?.totals?.subtotalPEN ??
          quote?.subtotalSOL ??
          0
      );
      const storedIgvSOL = Number(quote?.totals?.igvSOL ?? quote?.igvSOL ?? 0);
      if (storedGrandSOL > 0) {
        grandTotalSOL = Number(storedGrandSOL.toFixed(2));
        if (storedSubSOL >= 0 && Math.abs(storedSubSOL + storedIgvSOL - storedGrandSOL) <= 0.05) {
          subtotalSOL = Number(storedSubSOL.toFixed(2));
          igvSOL = Number(storedIgvSOL.toFixed(2));
        } else {
          subtotalSOL = hasTaxOnly && calcSubUSD === 0 ? 0 : Number((grandTotalSOL / 1.18).toFixed(2));
          igvSOL = Number(Math.max(0, grandTotalSOL - subtotalSOL).toFixed(2));
        }
      }
    }
  } else if (isSol) {
    const storedGrandSOL = Number(
      quote?.totals?.grandTotalSOL ??
        quote?.totals?.grandTotalPEN ??
        quote?.grandTotalSOL ??
        0
    );
    const storedSubSOL = Number(
      quote?.totals?.subtotalSOL ??
        quote?.totals?.subtotalPEN ??
        quote?.subtotalSOL ??
        0
    );
    const storedIgvSOL = Number(quote?.totals?.igvSOL ?? quote?.igvSOL ?? 0);
    if (
      storedGrandSOL > 0 &&
      Math.abs(storedGrandSOL - grandTotalSOL) <= 0.15 &&
      Math.abs(storedSubSOL + storedIgvSOL - storedGrandSOL) <= 0.05
    ) {
      grandTotalSOL = Number(storedGrandSOL.toFixed(2));
      subtotalSOL = Number(storedSubSOL.toFixed(2));
      igvSOL = Number(storedIgvSOL.toFixed(2));
    }
  }

  return {
    subtotalUSD,
    igvUSD,
    grandTotalUSD,
    subtotalSOL,
    igvSOL,
    grandTotalSOL,
    subtotalDocNum: isSol ? subtotalSOL : subtotalUSD,
    igvDocNum: isSol ? igvSOL : igvUSD,
    documentTotalNum: isSol ? grandTotalSOL : grandTotalUSD,
    hasTaxOnly,
  };
}

