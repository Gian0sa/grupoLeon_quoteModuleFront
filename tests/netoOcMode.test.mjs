import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateQuoteTotals,
  computeQuoteLinePricing,
  resolveOfficialDocumentTotals,
} from "../src/shared/utils/quoteCalculator.js";
import {
  computeSolLineFromUsdLine,
  getQuoteDisplayTotal,
} from "../src/shared/utils/quoteCurrency.js";
import { buildCanonicalSapPayload } from "../src/features/quotes/utils/sapPayloadGuide.js";

test("1. MITSUI OC en SOL (36.50 × 20 + 7.65 × 20) -> 883.00 + 158.94 = 1,041.94 exacto", () => {
  const tc = 3.52;
  const items = [
    {
      id: "1",
      itemCode: "ART-1",
      price: 20,
      sapDiscount: 48.14,
      customPriceNeto: Number((36.5 / tc).toFixed(6)),
      customPriceNetoSOL: 36.5,
      quantity: 20,
      stock: 100,
    },
    {
      id: "2",
      itemCode: "ART-2",
      price: 5,
      sapDiscount: 56.61,
      customPriceNeto: Number((7.65 / tc).toFixed(6)),
      customPriceNetoSOL: 7.65,
      quantity: 20,
      stock: 100,
    },
  ];

  const calc = calculateQuoteTotals(items, tc, { currency: "SOL" });

  assert.equal(calc.normalizedProducts[0].isDirectNeto, true);
  assert.equal(calc.normalizedProducts[0].isDirectConIGV, false);
  assert.equal(calc.normalizedProducts[0].displayNetUnitSOL, 36.5);
  assert.equal(calc.normalizedProducts[0].lineNetSOL, 730.0);
  assert.equal(calc.normalizedProducts[0].lineTaxSOL, 131.4);
  assert.equal(calc.normalizedProducts[0].lineTotalConIGVSOL, 861.4);

  assert.equal(calc.normalizedProducts[1].isDirectNeto, true);
  assert.equal(calc.normalizedProducts[1].isDirectConIGV, false);
  assert.equal(calc.normalizedProducts[1].displayNetUnitSOL, 7.65);
  assert.equal(calc.normalizedProducts[1].lineNetSOL, 153.0);
  assert.equal(calc.normalizedProducts[1].lineTaxSOL, 27.54);
  assert.equal(calc.normalizedProducts[1].lineTotalConIGVSOL, 180.54);

  assert.equal(calc.subtotalSOL, 883.0);
  assert.equal(calc.igvSOL, 158.94);
  assert.equal(calc.grandTotalSOL, 1041.94);

  const quote = { currency: "SOL", totals: { tc }, products: items };
  const disp = getQuoteDisplayTotal(quote, tc);
  assert.equal(disp.amount, 1041.94);
  assert.equal(disp.formatted, "S/ 1,041.94");

  const official = resolveOfficialDocumentTotals(quote, calc, { isSol: true, tc, isEmittedToSap: false });
  assert.equal(official.subtotalSOL, 883.0);
  assert.equal(official.igvSOL, 158.94);
  assert.equal(official.grandTotalSOL, 1041.94);
});

test("2. USD Neto (OC) (10.35 × 20, bruto 3 dec 12.213) -> 207.00 + 37.26 = 244.26 exacto", () => {
  const items = [
    {
      id: "1",
      itemCode: "ART-USD",
      price: 20,
      sapDiscount: 40,
      customPriceNeto: 10.35,
      customPriceNetoSOL: null,
      quantity: 20,
      stock: 50,
    },
  ];

  const line = computeQuoteLinePricing(items[0]);
  assert.equal(line.isDirectNeto, true);
  assert.equal(line.isDirectConIGV, false);
  assert.equal(line.finalUnitPrice, 10.35);
  assert.equal(line.unitPriceConIGV, 12.21);
  assert.equal(line.lineTotal, 207.0);
  assert.equal(line.taxTotal, 37.26);
  assert.equal(line.lineTotalConIGV, 244.26);

  const calc = calculateQuoteTotals(items, 3.52, { currency: "USD" });
  assert.equal(calc.subtotalUSD, 207.0);
  assert.equal(calc.igvUSD, 37.26);
  assert.equal(calc.grandTotalUSD, 244.26);
});

test("3. Orden mixta (1 línea estándar c/IGV + 1 línea Neto OC) en SOL y USD sin mutar Neto OC", () => {
  const tc = 3.52;
  const mixedUsdItems = [
    {
      id: "STD",
      price: 20,
      sapDiscount: 48.14,
      customPriceConIGV: 12.24,
      quantity: 20,
      stock: 100,
    },
    {
      id: "NET",
      price: 20,
      sapDiscount: 40,
      customPriceNeto: 10.35,
      quantity: 20,
      stock: 100,
    },
  ];

  const calcUsd = calculateQuoteTotals(mixedUsdItems, tc, { currency: "USD" });
  const stdUsdLine = calcUsd.normalizedProducts[0];
  const netUsdLine = calcUsd.normalizedProducts[1];

  // La línea Neto OC NO debe ser tocada por reconcileLineTotalsWithSap
  assert.equal(stdUsdLine.isDirectConIGV, true);
  assert.equal(netUsdLine.isDirectConIGV, false);
  assert.equal(netUsdLine.isDirectNeto, true);
  assert.equal(netUsdLine.lineTotal, 207.0);
  assert.equal(netUsdLine.taxTotal, 37.26);
  assert.equal(netUsdLine.lineTotalConIGV, 244.26);
  assert.equal(calcUsd.subtotalUSD, Number((stdUsdLine.lineTotal + 207.0).toFixed(2)));
  assert.equal(calcUsd.igvUSD, Number((stdUsdLine.taxTotal + 37.26).toFixed(2)));
  assert.equal(calcUsd.grandTotalUSD, Number((calcUsd.subtotalUSD + calcUsd.igvUSD).toFixed(2)));

  // Orden mixta en SOL: 1 línea estándar (43.08 × 20 = 861.60) + 1 línea Neto OC (7.65 × 20 = 180.54)
  const mixedSolItems = [
    {
      id: "STD-SOL",
      price: 20,
      sapDiscount: 48.14,
      customPriceConIGV: 12.24,
      quantity: 20,
      stock: 100,
    },
    {
      id: "NET-SOL",
      price: 5,
      sapDiscount: 56.61,
      customPriceNeto: Number((7.65 / tc).toFixed(6)),
      customPriceNetoSOL: 7.65,
      quantity: 20,
      stock: 100,
    },
  ];
  const calcSol = calculateQuoteTotals(mixedSolItems, tc, { currency: "SOL" });
  assert.equal(calcSol.normalizedProducts[0].lineNetSOL, 730.17);
  assert.equal(calcSol.normalizedProducts[0].lineTaxSOL, 131.43);
  assert.equal(calcSol.normalizedProducts[0].lineTotalConIGVSOL, 861.6);
  assert.equal(calcSol.normalizedProducts[1].lineNetSOL, 153.0);
  assert.equal(calcSol.normalizedProducts[1].lineTaxSOL, 27.54);
  assert.equal(calcSol.normalizedProducts[1].lineTotalConIGVSOL, 180.54);
  assert.equal(calcSol.subtotalSOL, 883.17);
  assert.equal(calcSol.igvSOL, 158.97);
  assert.equal(calcSol.grandTotalSOL, 1042.14);
});

test("4. TaxOnly + Neto (OC) en SOL y USD cobra únicamente IGV 18% y conserva base referencial", () => {
  const tc = 3.52;
  const taxOnlyUsd = [
    {
      id: "FREE-USD",
      price: 20,
      sapDiscount: 40,
      customPriceNeto: 10.35,
      quantity: 20,
      stock: 50,
      isTaxOnly: true,
    },
  ];
  const calcUsd = calculateQuoteTotals(taxOnlyUsd, tc, { currency: "USD" });
  assert.equal(calcUsd.subtotalUSD, 0);
  assert.equal(calcUsd.igvUSD, 37.26);
  assert.equal(calcUsd.grandTotalUSD, 37.26);
  assert.equal(calcUsd.taxOnlyBaseRefUSD, 207.0);

  const solFree = computeSolLineFromUsdLine(
    {
      customPriceNeto: Number((7.65 / tc).toFixed(6)),
      customPriceNetoSOL: 7.65,
      quantity: 20,
      isTaxOnly: true,
      isOutOfStock: false,
    },
    tc
  );
  assert.equal(solFree.lineNetSOL, 0);
  assert.equal(solFree.lineTaxSOL, 27.54);
  assert.equal(solFree.lineTotalConIGVSOL, 27.54);
  assert.equal(solFree.referentialNetSOL, 153.0);
  assert.equal(solFree.isDirectNeto, true);
});

test("5. Regresión c/IGV estándar en USD y SOL + sapPayloadGuide preview Neto OC", () => {
  const tc = 3.52;
  const standardItems = [
    { id: "1", price: 20, sapDiscount: 48.14, customPriceConIGV: 12.24, quantity: 20, stock: 100 },
    { id: "2", price: 5, sapDiscount: 56.61, customPriceConIGV: 2.56, quantity: 20, stock: 100 },
  ];
  const calc = calculateQuoteTotals(standardItems, tc, { currency: "SOL" });
  assert.equal(calc.subtotalUSD, 250.85);
  assert.equal(calc.igvUSD, 45.15);
  assert.equal(calc.grandTotalUSD, 296.0);
  assert.equal(calc.subtotalSOL, 882.88);
  assert.equal(calc.igvSOL, 158.92);
  assert.equal(calc.grandTotalSOL, 1041.8);

  // Preview SAP JSON en modo Neto (OC) SOL
  const preview = buildCanonicalSapPayload({
    currency: "SOL",
    totals: { tc },
    products: [
      { itemCode: "M-1", price: 20, sapDiscount: 48.14, customPriceNetoSOL: 36.5, quantity: 20 },
    ],
  });
  assert.equal(preview.DocCurrency, "SOL");
  assert.equal(preview.DocumentLines[0].UnitPrice, 36.5);
  assert.equal(preview.DocumentLines[0].Price, 36.5);
  assert.equal(preview.DocumentLines[0].DiscountPercent, 0);
  assert.equal(preview.DocumentLines[0].LineTotal, 730.0);
  assert.equal(preview.DocumentLines[0].TaxTotal, 131.4);
  assert.equal(preview.DocumentLines[0].LineTaxJurisdictions[0].TaxAmount, 131.4);
});
