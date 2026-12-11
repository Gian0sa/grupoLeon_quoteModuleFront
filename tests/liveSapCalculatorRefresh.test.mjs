import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import module from 'node:module';
import { pathToFileURL } from 'node:url';

// Mock browser globals required by zustand persist/store modules before dynamic imports
const memoryStorage = {};
globalThis.localStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(memoryStorage, k) ? memoryStorage[k] : null),
  setItem: (k, v) => {
    memoryStorage[k] = String(v);
  },
  removeItem: (k) => {
    delete memoryStorage[k];
  },
};
globalThis.window = globalThis;

// Synchronous resolve hook so Vite extensionless imports inside quoteStore.js resolve cleanly in Node
if (typeof module.registerHooks === 'function') {
  module.registerHooks({
    resolve(specifier, context, nextResolve) {
      if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier) && context.parentURL) {
        const parentPath = new URL(context.parentURL).pathname;
        const candidateJs = path.resolve(path.dirname(process.platform === 'win32' ? parentPath.replace(/^\/([A-Za-z]:)/, '$1') : parentPath), `${specifier}.js`);
        if (fs.existsSync(candidateJs)) {
          return nextResolve(pathToFileURL(candidateJs).href, context);
        }
      }
      return nextResolve(specifier, context);
    },
  });
}

const {
  calculateQuoteTotals,
  computeQuoteLinePricing,
  resolveOfficialDocumentTotals,
} = await import('../src/shared/utils/quoteCalculator.js');

const { resolveLiveSapPromo } = await import('../src/features/quotes/utils/discountBreakdown.js');
const { useQuoteStore, normalizeQuoteItem } = await import('../src/features/quotes/stores/quoteStore.js');

// Tipo de cambio SBS 3.472 -> TC comercial Grupo León (3.472 + 0.04 = 3.512 -> 3.51)
const SBS_RATE = 3.472;
const COMMERCIAL_RATE_3472 = Math.round((SBS_RATE + 0.04 + 1e-8) * 100) / 100;

test('Regla centavos intacta con TC 3.472 (3.51) y SBO_AJUSTES_2025: normal, promo U_US_PROMO, convenio OSPP, TaxOnly y mixta', () => {
  assert.equal(COMMERCIAL_RATE_3472, 3.51);

  const items = [
    // Normal SAP (*1 = 43.3%)
    {
      id: '64020000158',
      code: '64020000158',
      price: 14.34,
      unitPrice: 14.34,
      discount: 43.3,
      sapDiscount: 43.3,
      quantity: 10,
      stock: 24,
      stockChecked: true,
    },
    // Promoción U_US_PROMO = 4.65 c/IGV (lógica inversa SUNAT exactos 6 decimales)
    {
      id: '28000100H1915',
      code: '28000100H1915',
      price: 9.21,
      unitPrice: 9.21,
      discount: 43.3,
      sapDiscount: 43.3,
      U_US_PROMO: 4.65,
      promoPriceConIGV: 4.65,
      promoChecked: true,
      quantity: 5,
      stock: 30,
      stockChecked: true,
    },
    // Convenio Cliente OSPP 59.35% ($80.70 c/IGV exactos)
    {
      id: '660100S85B60L',
      code: '660100S85B60L',
      price: 168.24,
      unitPrice: 168.24,
      discount: 59.35,
      sapDiscount: 59.35,
      specialDiscount: 59.35,
      specialPrice: 68.39,
      specialPriceConIGV: 80.70,
      isSpecialPrice: true,
      campaignName: 'Convenio Cliente',
      quantity: 2,
      stock: 15,
      stockChecked: true,
    },
    // Gratuita TaxOnly
    {
      id: 'FREE-001',
      code: 'FREE-001',
      price: 20.0,
      unitPrice: 20.0,
      discount: 0,
      sapDiscount: 0,
      isTaxOnly: true,
      taxOnly: true,
      quantity: 1,
      stock: 10,
      stockChecked: true,
    },
    // Sin stock (Back Order - excluido de totales)
    {
      id: 'BACK-001',
      code: 'BACK-001',
      price: 50.0,
      unitPrice: 50.0,
      discount: 43.3,
      sapDiscount: 43.3,
      quantity: 3,
      stock: 0,
      isAgotado: true,
      stockChecked: true,
    },
  ];

  const pass1 = calculateQuoteTotals(items, COMMERCIAL_RATE_3472);
  // 2da pasada pasando normalizedProducts NO debe variar ni 1 centavo ni en USD ni en SOL
  const pass2 = calculateQuoteTotals(pass1.normalizedProducts, COMMERCIAL_RATE_3472);

  assert.equal(pass2.subtotalUSD, pass1.subtotalUSD);
  assert.equal(pass2.igvUSD, pass1.igvUSD);
  assert.equal(pass2.grandTotalUSD, pass1.grandTotalUSD);
  assert.equal(pass2.subtotalSOL, pass1.subtotalSOL);
  assert.equal(pass2.igvSOL, pass1.igvSOL);
  assert.equal(pass2.grandTotalSOL, pass1.grandTotalSOL);
  assert.equal(pass1.normalizedProducts[0].customPriceConIGV, null);
  assert.equal(pass1.normalizedProducts[1].customPriceConIGV, null);
  assert.equal(pass1.normalizedProducts[2].customPriceConIGV, null);
  // Verificación puntual del convenio $80.70 x 2 = $161.40 exactos
  assert.equal(pass1.normalizedProducts[2].unitPriceConIGV, 80.7);
  assert.equal(pass1.normalizedProducts[2].lineTotalConIGV, 161.4);
  // Promoción U_US_PROMO 4.65 x 5 = 23.25 exactos
  assert.equal(pass1.normalizedProducts[1].unitPriceConIGV, 4.65);
  assert.equal(pass1.normalizedProducts[1].lineTotalConIGV, 23.25);
});

test('Actualización real de precio o descuento *1 en SAP NUNCA se queda cacheada en unitPriceConIGV / PriceAfterVAT / totalPrice', () => {
  const initial = {
    id: '280001003080',
    code: '280001003080',
    price: 11.73,
    unitPrice: 11.73,
    discount: 43.3,
    sapDiscount: 43.3,
    quantity: 10,
    stock: 73,
    stockChecked: true,
  };

  const savedTotals = calculateQuoteTotals([initial], COMMERCIAL_RATE_3472);
  assert.equal(savedTotals.normalizedProducts[0].unitPriceConIGV, 7.85);
  assert.equal(savedTotals.normalizedProducts[0].lineTotalConIGV, 78.5);
  assert.equal(savedTotals.grandTotalUSD, 78.5); // 10 × $7.85 = $78.50 exacto SAP GrossFC

  // Cargar borrador guardado via loadQuote (trae totals.normalizedProducts con unitPriceConIGV previo)
  useQuoteStore.getState().loadQuote({
    docNumber: 'COT-WEB-000888',
    client: { CardCode: 'CL20100000001', CardName: 'CLIENTE PRUEBA SAP' },
    products: savedTotals.normalizedProducts,
    totals: savedTotals,
  });

  // SAP actualiza precio lista (11.73 -> 14.00) y *1 (43.3 -> 35.0)
  useQuoteStore.getState().setProducts((prev) =>
    prev.map((p) => ({
      ...p,
      price: 14.0,
      unitPrice: 14.0,
      discount: 35.0,
      sapDiscount: 35.0,
      baseListDiscount: 35.0,
      isPriceFromSap: true,
    }))
  );

  const liveProducts = useQuoteStore.getState().products;
  assert.equal(liveProducts[0].unitPriceConIGV, undefined);
  assert.equal(liveProducts[0].PriceAfterVAT, undefined);

  const recalcAfterSapUpdate = calculateQuoteTotals(liveProducts, COMMERCIAL_RATE_3472);
  const freshExpected = calculateQuoteTotals(
    [
      {
        id: '280001003080',
        code: '280001003080',
        price: 14.0,
        unitPrice: 14.0,
        discount: 35.0,
        sapDiscount: 35.0,
        quantity: 10,
        stock: 73,
        stockChecked: true,
      },
    ],
    COMMERCIAL_RATE_3472
  );

  assert.equal(recalcAfterSapUpdate.subtotalUSD, freshExpected.subtotalUSD);
  assert.equal(recalcAfterSapUpdate.igvUSD, freshExpected.igvUSD);
  assert.equal(recalcAfterSapUpdate.grandTotalUSD, freshExpected.grandTotalUSD);
  assert.equal(recalcAfterSapUpdate.grandTotalSOL, freshExpected.grandTotalSOL);
  assert.notEqual(recalcAfterSapUpdate.grandTotalUSD, savedTotals.grandTotalUSD);
});

test('Actualización solo de descuento *1 mediante updateProduct invalida totales cacheados y sincroniza sapDiscount', () => {
  useQuoteStore.getState().clear();
  useQuoteStore.getState().addProduct({
    id: '64020000158',
    code: '64020000158',
    price: 14.34,
    discount: 43.3,
    sapDiscount: 43.3,
    quantity: 10,
    stock: 24,
    stockChecked: true,
  });

  const before = calculateQuoteTotals(useQuoteStore.getState().products, COMMERCIAL_RATE_3472);
  // Actualización parcial estilo grid/sync enviando solo `discount` sin pasar `sapDiscount` ni `totalPrice`
  useQuoteStore.getState().updateProduct('64020000158', { discount: 30.0 });

  const afterProduct = useQuoteStore.getState().products[0];
  assert.equal(afterProduct.sapDiscount, 30.0);
  const after = calculateQuoteTotals(useQuoteStore.getState().products, COMMERCIAL_RATE_3472);
  const expected = calculateQuoteTotals(
    [{ id: '64020000158', price: 14.34, discount: 30.0, sapDiscount: 30.0, quantity: 10, stock: 24, stockChecked: true }],
    COMMERCIAL_RATE_3472
  );
  assert.equal(after.grandTotalUSD, expected.grandTotalUSD);
  assert.notEqual(after.grandTotalUSD, before.grandTotalUSD);
});

test('resolveOfficialDocumentTotals protege centavos históricos (<= $0.10 / S/ 0.15) en PDFs guardados pero actualiza cambios reales mayores', () => {
  const beforeItem = {
    id: '64020000158',
    price: 14.34,
    discount: 43.3,
    sapDiscount: 43.3,
    quantity: 1,
    stock: 24,
    stockChecked: true,
  };
  const smallChangeItem = { ...beforeItem, price: 14.45 };
  const bigChangeItem = { ...beforeItem, price: 16.0 };

  const calcBefore = calculateQuoteTotals([beforeItem], 3.52, { currency: 'SOL' });
  const calcSmall = calculateQuoteTotals([smallChangeItem], COMMERCIAL_RATE_3472, { currency: 'SOL' });
  const calcBig = calculateQuoteTotals([bigChangeItem], COMMERCIAL_RATE_3472, { currency: 'SOL' });

  // El calculador en vivo sí refleja incluso variaciones mínimas de centavos o TC
  assert.notEqual(calcSmall.grandTotalUSD, calcBefore.grandTotalUSD);
  assert.ok(Math.abs(calcSmall.grandTotalUSD - calcBefore.grandTotalUSD) <= 0.1);

  // En documentos históricos ya guardados en BD, variaciones <= $0.10 / S/ 0.15 respetan totals guardado (cero descuadre de centavos en Producción)
  const resolvedCoherentUSD = resolveOfficialDocumentTotals(
    { totals: calcBefore },
    calcSmall,
    { isSol: false, tc: COMMERCIAL_RATE_3472, isEmittedToSap: false }
  );
  assert.equal(resolvedCoherentUSD.grandTotalUSD, calcBefore.grandTotalUSD);

  // Ante un cambio real de precio (> $0.10 USD o > S/ 0.15 SOL), sí adopta el nuevo cálculo
  assert.ok(Math.abs(calcBig.grandTotalUSD - calcBefore.grandTotalUSD) > 0.1);
  const resolvedBigUSD = resolveOfficialDocumentTotals(
    { totals: calcBefore },
    calcBig,
    { isSol: false, tc: COMMERCIAL_RATE_3472, isEmittedToSap: false }
  );
  assert.equal(resolvedBigUSD.grandTotalUSD, calcBig.grandTotalUSD);

  const resolvedBigSOL = resolveOfficialDocumentTotals(
    { totals: calcBefore },
    calcBig,
    { isSol: true, tc: COMMERCIAL_RATE_3472, isEmittedToSap: false }
  );
  assert.equal(resolvedBigSOL.grandTotalSOL, Number((calcBig.grandTotalUSD * COMMERCIAL_RATE_3472).toFixed(2)));

  // Cuando YA está emitida en SAP, el DocTotal oficial de SAP sigue teniendo prioridad absoluta
  const emittedResolved = resolveOfficialDocumentTotals(
    { DocTotalSys: 9.59, VatSumSys: 1.46, totals: calcBefore },
    calcBig,
    { isSol: false, tc: COMMERCIAL_RATE_3472, isEmittedToSap: true }
  );
  assert.equal(emittedResolved.grandTotalUSD, 9.59);
  assert.equal(emittedResolved.igvUSD, 1.46);
});

test('Precio manual customPriceConIGV explícito SÍ se preserva mientras campos derivados no bloquean SAP', () => {
  const manual = {
    id: '280001003080',
    price: 11.73,
    discount: 43.3,
    sapDiscount: 43.3,
    customPriceConIGV: 7.5,
    quantity: 4,
    stock: 73,
    stockChecked: true,
  };
  const norm = normalizeQuoteItem(manual);
  assert.equal(norm.customPriceConIGV, 7.5);
  const calc = calculateQuoteTotals([norm], COMMERCIAL_RATE_3472);
  assert.equal(calc.grandTotalUSD, 30.0);

  // Pero si vino un PriceAfterVAT residual de backend sin customPriceConIGV en cotización web, NO bloquea el nuevo precio
  const staleWebItem = {
    id: '280001003080',
    price: 15.0,
    discount: 43.3,
    sapDiscount: 43.3,
    PriceAfterVAT: 7.85,
    unitPriceConIGV: 7.85,
    quantity: 4,
    stock: 73,
    stockChecked: true,
  };
  const freshWebCalc = calculateQuoteTotals([staleWebItem], COMMERCIAL_RATE_3472);
  const cleanWebCalc = calculateQuoteTotals(
    [{ id: '280001003080', price: 15.0, discount: 43.3, sapDiscount: 43.3, quantity: 4, stock: 73, stockChecked: true }],
    COMMERCIAL_RATE_3472
  );
  assert.equal(freshWebCalc.grandTotalUSD, cleanWebCalc.grandTotalUSD);
});

test('Cambios en vivo de U_US_PROMO (alta, cambio o retiro) resuelven correctamente sobre caché antiguo', () => {
  const staleMap = {
    '28000100H1915': { promoPriceConIGV: 4.65, U_US_PROMO: 4.65, discountPct: 24.51 },
  };
  const sapRemovedPromo = {
    ITEM_CODE: '28000100H1915',
    PRECIO_LISTA: 10.5,
    DESCUENTO_PCT: 43.3,
    U_US_PROMO: null,
    _promoChecked: true,
  };
  assert.equal(resolveLiveSapPromo(sapRemovedPromo, staleMap), null);

  const sapUpdatedPromo = {
    ITEM_CODE: '28000100H1915',
    PRECIO_LISTA: 10.5,
    DESCUENTO_PCT: 43.3,
    U_US_PROMO: 5.2,
    _promoChecked: true,
  };
  const resolvedUpdated = resolveLiveSapPromo(sapUpdatedPromo, staleMap);
  assert.equal(resolvedUpdated.promoPriceConIGV, 5.2);
});

test('Verificación estática de hooks de actualización automática en SapQuotationForm y SapItemGrid', () => {
  const formSrc = fs.readFileSync(
    path.resolve('src/features/quotes/components/SapQuotationForm.jsx'),
    'utf8'
  );
  const gridSrc = fs.readFileSync(
    path.resolve('src/features/quotes/components/SapItemGrid.jsx'),
    'utf8'
  );

  assert.match(formSrc, /updatedFields\.sapDiscount\s*=\s*nextDiscPct/);
  assert.match(formSrc, /window\.addEventListener\("focus"/);
  assert.match(formSrc, /window\.addEventListener\("quoteSapRefreshRequested"/);
  assert.match(formSrc, /prices:watch_items/);
  assert.doesNotMatch(formSrc, /setInterval\s*\(/);
  assert.match(gridSrc, /needsSync\s*=/);
  assert.match(gridSrc, /item\.sapDiscount\s*\?\?\s*item\.discount\s*\?\?\s*0/);

  const socketSrc = fs.readFileSync(
    path.resolve('src/features/quotes/hooks/useQuoteSocket.js'),
    'utf8'
  );
  const queriesSrc = fs.readFileSync(
    path.resolve('src/features/quotes/hooks/queries/quotesQueries.js'),
    'utf8'
  );
  assert.match(socketSrc, /socket\.on\("sap:prices_updated"/);
  assert.match(socketSrc, /quoteSapRefreshRequested/);
  assert.match(queriesSrc, /refetchInterval:\s*false/);
});

test('Paridad exacta al centavo (unitPriceConIGV * qty === lineTotalConIGV === SAP GrossTotalFC) en artículos regulares *1', () => {
  const cases = [
    { code: 'DA-2002', price: 5.04, discount: 43.3, qty: 2, expectedUnit: 3.37, expectedLine: 6.74 },
    { code: 'DA-270', price: 3.99, discount: 43.3, qty: 2, expectedUnit: 2.67, expectedLine: 5.34 },
    { code: 'DA-675C', price: 5.25, discount: 43.3, qty: 2, expectedUnit: 3.52, expectedLine: 7.04 },
    { code: 'DA-9012', price: 6.60, discount: 43.3, qty: 2, expectedUnit: 4.41, expectedLine: 8.82 },
    { code: 'DA-789C', price: 4.08, discount: 43.3, qty: 3, expectedUnit: 2.73, expectedLine: 8.19 },
    { code: 'DP-1007', price: 18.75, discount: 43.3, qty: 2, expectedUnit: 12.54, expectedLine: 25.08 },
    { code: '280001003080', price: 11.73, discount: 43.3, qty: 10, expectedUnit: 7.85, expectedLine: 78.5 },
    { code: '64020000158', price: 14.34, discount: 43.3, qty: 10, expectedUnit: 9.59, expectedLine: 95.9 },
  ];

  for (const c of cases) {
    const rawItem = {
      id: c.code,
      code: c.code,
      price: c.price,
      unitPrice: c.price,
      discount: c.discount,
      sapDiscount: c.discount,
      quantity: c.qty,
      stock: 50,
      stockChecked: true,
    };

    const linePricing = computeQuoteLinePricing(rawItem);
    assert.equal(linePricing.unitPriceConIGV, c.expectedUnit, `${c.code} computeQuoteLinePricing unitPriceConIGV`);
    assert.equal(linePricing.lineTotalConIGV, c.expectedLine, `${c.code} computeQuoteLinePricing lineTotalConIGV`);
    assert.equal(
      Number((linePricing.unitPriceConIGV * c.qty).toFixed(2)),
      linePricing.lineTotalConIGV,
      `${c.code} unit * qty parity`
    );

    const pass1 = calculateQuoteTotals([rawItem], COMMERCIAL_RATE_3472);
    assert.equal(pass1.normalizedProducts[0].unitPriceConIGV, c.expectedUnit, `${c.code} calculateQuoteTotals unit`);
    assert.equal(pass1.normalizedProducts[0].lineTotalConIGV, c.expectedLine, `${c.code} calculateQuoteTotals line`);
    assert.equal(pass1.grandTotalUSD, c.expectedLine, `${c.code} calculateQuoteTotals grandTotalUSD`);
    assert.equal(
      Number((pass1.subtotalUSD + pass1.igvUSD).toFixed(2)),
      pass1.grandTotalUSD,
      `${c.code} subtotal + igv === grandTotal`
    );

    const pass2 = calculateQuoteTotals(pass1.normalizedProducts, COMMERCIAL_RATE_3472);
    assert.equal(pass2.subtotalUSD, pass1.subtotalUSD, `${c.code} idempotency subtotalUSD`);
    assert.equal(pass2.igvUSD, pass1.igvUSD, `${c.code} idempotency igvUSD`);
    assert.equal(pass2.grandTotalUSD, pass1.grandTotalUSD, `${c.code} idempotency grandTotalUSD`);
    assert.equal(pass2.grandTotalSOL, pass1.grandTotalSOL, `${c.code} idempotency grandTotalSOL`);
  }

  // Documento combinado con todas las líneas anteriores + TaxOnly + BackOrder
  const mixedItems = [
    ...cases.map((c) => ({
      id: c.code,
      code: c.code,
      price: c.price,
      unitPrice: c.price,
      discount: c.discount,
      sapDiscount: c.discount,
      quantity: c.qty,
      stock: 50,
      stockChecked: true,
    })),
    {
      id: 'FREE-002',
      code: 'FREE-002',
      price: 10.0,
      unitPrice: 10.0,
      discount: 0,
      sapDiscount: 0,
      isTaxOnly: true,
      taxOnly: true,
      quantity: 2,
      stock: 10,
      stockChecked: true,
    },
    {
      id: 'BACK-002',
      code: 'BACK-002',
      price: 30.0,
      unitPrice: 30.0,
      discount: 43.3,
      sapDiscount: 43.3,
      quantity: 4,
      stock: 0,
      isAgotado: true,
      stockChecked: true,
    },
  ];

  const mixedPass1 = calculateQuoteTotals(mixedItems, COMMERCIAL_RATE_3472);
  const mixedPass2 = calculateQuoteTotals(mixedPass1.normalizedProducts, COMMERCIAL_RATE_3472);
  assert.equal(mixedPass2.subtotalUSD, mixedPass1.subtotalUSD);
  assert.equal(mixedPass2.igvUSD, mixedPass1.igvUSD);
  assert.equal(mixedPass2.grandTotalUSD, mixedPass1.grandTotalUSD);
  assert.equal(mixedPass2.grandTotalSOL, mixedPass1.grandTotalSOL);

  const expectedTaxableGrossSum = Number(cases.reduce((acc, c) => acc + c.expectedLine, 0).toFixed(2));
  const expectedTaxOnlySum = 3.6; // 2 * 10.0 * 0.18
  assert.equal(mixedPass1.grandTotalUSD, Number((expectedTaxableGrossSum + expectedTaxOnlySum).toFixed(2)));
  assert.equal(Number((mixedPass1.subtotalUSD + mixedPass1.igvUSD).toFixed(2)), mixedPass1.grandTotalUSD);
});

test('Paridad exacta en calculateQuoteTotals para Promo + addDisc y Convenio + mayor margen', () => {
  for (const promoPrice of [1.77, 2.17, 6.49]) {
    const promoWithAddDisc = {
      id: `PROMO-${promoPrice}`,
      code: `PROMO-${promoPrice}`,
      price: 10.0,
      unitPrice: 10.0,
      discount: 43.3,
      sapDiscount: 43.3,
      U_US_PROMO: promoPrice,
      promoPriceConIGV: promoPrice,
      lineDiscount: 5,
      quantity: 3,
      stock: 20,
      stockChecked: true,
    };
    const calc = calculateQuoteTotals([promoWithAddDisc], COMMERCIAL_RATE_3472);
    assert.equal(
      Number((calc.normalizedProducts[0].unitPriceConIGV * 3).toFixed(2)),
      calc.normalizedProducts[0].lineTotalConIGV,
      `Promo ${promoPrice} unit * qty parity`
    );
  }

  const convenioHigherMargin = {
    id: '660100S85B60L',
    code: '660100S85B60L',
    price: 168.24,
    unitPrice: 168.24,
    discount: 59.35,
    sapDiscount: 59.35,
    specialDiscount: 59.35,
    specialPrice: 68.39,
    specialPriceConIGV: 80.7,
    isSpecialPrice: true,
    campaignName: 'Convenio Cliente',
    lineDiscount: -5,
    quantity: 2,
    stock: 15,
    stockChecked: true,
  };
  const calcConv = calculateQuoteTotals([convenioHigherMargin], COMMERCIAL_RATE_3472);
  assert.equal(calcConv.normalizedProducts[0].unitPriceConIGV, 84.74);
  assert.equal(calcConv.normalizedProducts[0].lineTotalConIGV, 169.48);
});
