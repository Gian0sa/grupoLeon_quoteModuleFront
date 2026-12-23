// Utilidades centralizadas de moneda (USD / SOL) con paridad exacta a 2 decimales de SAP B1 (OADM.PriceAccuracy = 2)
import {
  calculateQuoteTotals,
  formatThousands,
  getQuoteTotalUSD,
} from "./quoteCalculator.js";

const SOL_TOKENS = new Set(["SOL", "PEN", "S/", "S/.", "SOLES"]);

export function normalizeCurrency(raw) {
  if (raw === null || raw === undefined) return "USD";
  const token = String(raw).trim().toUpperCase();
  if (!token) return "USD";
  return SOL_TOKENS.has(token) ? "SOL" : "USD";
}

export function resolveQuoteCurrency(quote) {
  if (!quote) return "USD";
  if (typeof quote === "string") return normalizeCurrency(quote);

  const candidates = [
    quote?.currency,
    quote?.DocCurrency,
    quote?.docCurrency,
    quote?.moneda,
    quote?.totals?.currency,
    quote?.totals?.DocCurrency,
    quote?.totals?.docCurrency,
  ];

  for (const cand of candidates) {
    if (cand !== null && cand !== undefined && String(cand).trim() !== "") {
      return normalizeCurrency(cand);
    }
  }
  return "USD";
}

export function isQuoteSol(quote) {
  return resolveQuoteCurrency(quote) === "SOL";
}

export function getCurrencySymbol(currency) {
  return normalizeCurrency(currency) === "SOL" ? "S/ " : "$";
}

export function getCurrencyLabel(currency) {
  return normalizeCurrency(currency) === "SOL" ? "SOL" : "USD";
}

export function getCurrencyShortPrefix(currency) {
  return normalizeCurrency(currency) === "SOL" ? "S/ " : "$";
}

/**
 * Resuelve el tipo de cambio USD <-> PEN de una cotización.
 * IMPORTANTE: SAP B1 guarda DocRate = 1 en documentos emitidos en SOL (moneda local),
 * por lo que se exige estrictamente > 1 para nunca usar 1 como tipo de cambio.
 */
export function resolveQuoteExchangeRate(quote, fallback = 3.45) {
  const safeFallback = Number.isFinite(Number(fallback)) && Number(fallback) > 1 ? Number(fallback) : 3.45;
  if (!quote || typeof quote !== "object") return safeFallback;

  const candidates = [
    quote?.totals?.tc,
    quote?.totals?.exchangeRate,
    quote?.tc,
    quote?.exchangeRate,
    quote?.DocRate,
    quote?.docRate,
  ];

  for (const cand of candidates) {
    const num = Number(cand);
    if (Number.isFinite(num) && num > 1) {
      return num;
    }
  }
  return safeFallback;
}

/**
 * Calcula los importes exactos en Soles (SOL) de una línea a partir de su precio unitario USD con IGV,
 * replicando la lógica línea-por-línea a 2 decimales de SAP B1 (OADM.PriceAccuracy = 2).
 *
 * Precedencia:
 * 1) Líneas autoritativas en Soles provenientes directo de SAP (`priceCurrency === "SOL"`): nunca se vuelven a multiplicar por TC.
 * 2) Modo `Neto (OC)` explícito (`customPriceNetoSOL > 0` o `customPriceNeto > 0`): calcula neto primero (`netUnit * qty`) + IGV 18%.
 * 3) Precio objetivo explícito c/IGV en Soles editado por usuario (`customPriceConIGVSOL > 0`): cero deriva de redondeo.
 * 4) Conversión estándar línea-por-línea `round2(unitPriceConIGV * tc)`.
 */
export function computeSolLineFromUsdLine(line = {}, tc = 3.45) {
  const {
    unitPriceConIGV = 0,
    quantity = 0,
    isTaxOnly = false,
    isOutOfStock = false,
    priceCurrency = null,
    customPriceConIGVSOL = null,
    customPriceNeto = null,
    customPriceNetoSOL = null,
  } = line || {};

  const qty = Number(quantity || 0);
  const isAuthoritativeSapSol =
    String(priceCurrency || "").trim() !== "" &&
    normalizeCurrency(priceCurrency) === "SOL" &&
    ((Number.isFinite(Number(line?.unitPriceConIGVSOL)) && Number(line?.unitPriceConIGVSOL) > 0) ||
      (line?.lineTotalConIGVSOL !== undefined &&
        line?.lineTotalConIGVSOL !== null &&
        Number.isFinite(Number(line?.lineTotalConIGVSOL))) ||
      (Number.isFinite(Number(unitPriceConIGV)) && Number(unitPriceConIGV) > 0));

  if (isAuthoritativeSapSol) {
    const authUnitConIGV =
      Number.isFinite(Number(line?.unitPriceConIGVSOL)) && Number(line?.unitPriceConIGVSOL) > 0
        ? Number(Number(line.unitPriceConIGVSOL).toFixed(2))
        : Number(Number(unitPriceConIGV || 0).toFixed(2));
    const netUnitPriceSOL =
      Number.isFinite(Number(line?.netUnitPriceSOL)) && Number(line?.netUnitPriceSOL) > 0
        ? Number(Number(line.netUnitPriceSOL).toFixed(6))
        : Number((authUnitConIGV / 1.18).toFixed(6));
    const displayNetUnitSOL =
      Number.isFinite(Number(line?.displayNetUnitSOL)) && Number(line?.displayNetUnitSOL) > 0
        ? Number(Number(line.displayNetUnitSOL).toFixed(2))
        : Number(netUnitPriceSOL.toFixed(2));

    if (isOutOfStock) {
      return {
        unitPriceConIGVSOL: authUnitConIGV,
        netUnitPriceSOL,
        displayNetUnitSOL,
        lineNetSOL: 0,
        lineTaxSOL: 0,
        lineTotalConIGVSOL: 0,
        referentialNetSOL: 0,
      };
    }

    const rawGrossSOL =
      line?.lineTotalConIGVSOL !== undefined &&
      line?.lineTotalConIGVSOL !== null &&
      Number.isFinite(Number(line?.lineTotalConIGVSOL))
        ? Number(Number(line.lineTotalConIGVSOL).toFixed(2))
        : Number((authUnitConIGV * qty).toFixed(2));
    const refNetSOL =
      line?.referentialNetSOL !== undefined &&
      line?.referentialNetSOL !== null &&
      Number.isFinite(Number(line?.referentialNetSOL))
        ? Number(Number(line.referentialNetSOL).toFixed(2))
        : Number((netUnitPriceSOL * qty).toFixed(2));
    const rawNetSOL =
      line?.lineNetSOL !== undefined &&
      line?.lineNetSOL !== null &&
      Number.isFinite(Number(line?.lineNetSOL)) &&
      (!isTaxOnly || Number(line.lineNetSOL) === 0)
        ? Number(Number(line.lineNetSOL).toFixed(2))
        : Number((netUnitPriceSOL * qty).toFixed(2));
    const lineTaxSOL =
      line?.lineTaxSOL !== undefined &&
      line?.lineTaxSOL !== null &&
      Number.isFinite(Number(line?.lineTaxSOL))
        ? Number(Number(line.lineTaxSOL).toFixed(2))
        : Number(Math.max(0, rawGrossSOL - (isTaxOnly ? refNetSOL : rawNetSOL)).toFixed(2));

    if (isTaxOnly) {
      return {
        unitPriceConIGVSOL: authUnitConIGV,
        netUnitPriceSOL,
        displayNetUnitSOL,
        lineNetSOL: 0,
        lineTaxSOL,
        lineTotalConIGVSOL: lineTaxSOL,
        referentialNetSOL: refNetSOL,
      };
    }

    return {
      unitPriceConIGVSOL: authUnitConIGV,
      netUnitPriceSOL,
      displayNetUnitSOL,
      lineNetSOL: rawNetSOL,
      lineTaxSOL,
      lineTotalConIGVSOL: rawGrossSOL,
      referentialNetSOL: refNetSOL,
    };
  }

  const rate = Number.isFinite(Number(tc)) && Number(tc) > 0 ? Number(tc) : 3.45;

  // 2. Modo Neto (OC): precio unitario neto exacto -> Net = netUnit * qty, Tax = round2(Net * 0.18), Gross = Net + Tax
  const hasExplicitNetoSOL =
    customPriceNetoSOL !== null &&
    customPriceNetoSOL !== undefined &&
    customPriceNetoSOL !== "" &&
    Number.isFinite(Number(customPriceNetoSOL)) &&
    Number(customPriceNetoSOL) > 0;
  const hasExplicitNetoUSD =
    customPriceNeto !== null &&
    customPriceNeto !== undefined &&
    customPriceNeto !== "" &&
    Number.isFinite(Number(customPriceNeto)) &&
    Number(customPriceNeto) > 0;

  if (hasExplicitNetoSOL || hasExplicitNetoUSD) {
    const netUnitSOL = hasExplicitNetoSOL
      ? Number(Number(customPriceNetoSOL).toFixed(2))
      : Number((Number(customPriceNeto) * rate).toFixed(2));
    const unitPriceConIGVSOL = Number((netUnitSOL * 1.18).toFixed(2));

    if (isOutOfStock) {
      return {
        unitPriceConIGVSOL,
        netUnitPriceSOL: netUnitSOL,
        displayNetUnitSOL: netUnitSOL,
        lineNetSOL: 0,
        lineTaxSOL: 0,
        lineTotalConIGVSOL: 0,
        referentialNetSOL: 0,
        isDirectNeto: true,
      };
    }

    const rawNetSOL = Number((netUnitSOL * qty).toFixed(2));
    const lineTaxSOL = Number((rawNetSOL * 0.18).toFixed(2));
    const rawGrossSOL = Number((rawNetSOL + lineTaxSOL).toFixed(2));

    if (isTaxOnly) {
      return {
        unitPriceConIGVSOL,
        netUnitPriceSOL: netUnitSOL,
        displayNetUnitSOL: netUnitSOL,
        lineNetSOL: 0,
        lineTaxSOL,
        lineTotalConIGVSOL: lineTaxSOL,
        referentialNetSOL: rawNetSOL,
        isDirectNeto: true,
      };
    }

    return {
      unitPriceConIGVSOL,
      netUnitPriceSOL: netUnitSOL,
      displayNetUnitSOL: netUnitSOL,
      lineNetSOL: rawNetSOL,
      lineTaxSOL,
      lineTotalConIGVSOL: rawGrossSOL,
      referentialNetSOL: rawNetSOL,
      isDirectNeto: true,
    };
  }

  // 3 y 4. Modo c/IGV estándar (customPriceConIGVSOL explícito o conversión USD -> SOL a 2 decimales)
  const hasExplicitSolPrice =
    customPriceConIGVSOL !== null &&
    customPriceConIGVSOL !== undefined &&
    customPriceConIGVSOL !== "" &&
    Number.isFinite(Number(customPriceConIGVSOL)) &&
    Number(customPriceConIGVSOL) > 0;
  const unitPriceConIGVSOL = hasExplicitSolPrice
    ? Number(Number(customPriceConIGVSOL).toFixed(2))
    : Number((Number(unitPriceConIGV || 0) * rate).toFixed(2));
  const netUnitPriceSOL = Number((unitPriceConIGVSOL / 1.18).toFixed(6));
  const displayNetUnitSOL = Number(netUnitPriceSOL.toFixed(2));
  const rawGrossSOL = Number((unitPriceConIGVSOL * qty).toFixed(2));
  const rawNetSOL = Number((netUnitPriceSOL * qty).toFixed(2));
  const lineTaxSOL = Number(Math.max(0, rawGrossSOL - rawNetSOL).toFixed(2));

  if (isOutOfStock) {
    return {
      unitPriceConIGVSOL,
      netUnitPriceSOL,
      displayNetUnitSOL,
      lineNetSOL: 0,
      lineTaxSOL: 0,
      lineTotalConIGVSOL: 0,
      referentialNetSOL: 0,
    };
  }

  if (isTaxOnly) {
    return {
      unitPriceConIGVSOL,
      netUnitPriceSOL,
      displayNetUnitSOL,
      lineNetSOL: 0,
      lineTaxSOL,
      lineTotalConIGVSOL: lineTaxSOL,
      referentialNetSOL: rawNetSOL,
    };
  }

  return {
    unitPriceConIGVSOL,
    netUnitPriceSOL,
    displayNetUnitSOL,
    lineNetSOL: rawNetSOL,
    lineTaxSOL,
    lineTotalConIGVSOL: rawGrossSOL,
    referentialNetSOL: rawNetSOL,
  };
}

export function formatMoneyByCurrency(amount, currency = "USD") {
  const isSol = normalizeCurrency(currency) === "SOL";
  return isSol ? `S/ ${formatThousands(amount)}` : `$${formatThousands(amount)}`;
}

export function getQuoteDisplayTotal(quote, fallbackTc = 3.45) {
  const currency = resolveQuoteCurrency(quote);
  const isSol = currency === "SOL";
  const symbol = isSol ? "S/ " : "$";
  const code = isSol ? "SOL" : "USD";

  let amount = 0;

  if (!isSol) {
    amount = getQuoteTotalUSD(quote, fallbackTc);
  } else {
    const tc = resolveQuoteExchangeRate(quote, fallbackTc);
    const isSapEmittedSol =
      Boolean(quote?.isSapDirect || quote?.sapDocNum || quote?.DocEntry) &&
      normalizeCurrency(quote?.DocCurrency || quote?.docCurrency || currency) === "SOL";
    const officialSapSol = Number(
      quote?.DocTotal ||
        quote?.grandTotalSOL ||
        quote?.totals?.grandTotalSOL ||
        quote?.grandTotalPEN ||
        quote?.totals?.grandTotalPEN ||
        0
    );

    if (isSapEmittedSol && Number.isFinite(officialSapSol) && officialSapSol > 0) {
      amount = Number(officialSapSol.toFixed(2));
    } else {
      const prods = quote?.products || quote?.items || [];
      const calcSol =
        Array.isArray(prods) && prods.length > 0
          ? Number(
              calculateQuoteTotals(prods, tc, {
                currency: "SOL",
                isSapDirect: Boolean(quote?.isSapDirect),
              }).grandTotalSOL || 0
            )
          : 0;

      const storedSol = Number(
        quote?.grandTotalSOL ??
          quote?.totals?.grandTotalSOL ??
          quote?.grandTotalPEN ??
          quote?.totals?.grandTotalPEN ??
          0
      );

      if (calcSol > 0) {
        amount = Number(calcSol.toFixed(2));
      } else if (Number.isFinite(storedSol) && storedSol > 0) {
        amount = Number(storedSol.toFixed(2));
      } else if (Number(quote?.DocTotal || 0) > 0 && normalizeCurrency(quote?.DocCurrency || quote?.docCurrency) === "SOL") {
        amount = Number(Number(quote.DocTotal).toFixed(2));
      } else {
        amount = Number((getQuoteTotalUSD(quote, tc) * tc).toFixed(2));
      }
    }
  }

  return {
    currency,
    isSol,
    symbol,
    code,
    amount,
    formatted: formatMoneyByCurrency(amount, currency),
  };
}
