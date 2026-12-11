const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const sanitizerUrl = pathToFileURL(
  path.resolve(__dirname, '../src/features/quotes/utils/quotePayloadSanitizer.js')
).href;

function buildBloatedClient() {
  const bpAddresses = Array.from({ length: 12 }, (_, idx) => ({
    AddressName: idx === 0 ? 'FISCAL' : `SUCURSAL-${idx}`,
    Street: `AV. INDUSTRIAL ${100 + idx} URB. LA AURORA SECTOR ${idx} LOTE ${idx + 10}`,
    Block: `MZ ${String.fromCharCode(65 + (idx % 10))}`,
    ZipCode: '15001',
    City: 'LIMA',
    County: 'ATE',
    Country: 'PE',
    State: '15',
    AddressType: idx === 0 ? 'bo_BillTo' : 'bo_ShipTo',
    GlobalLocationNumber: '150103',
    TaxCode: 'I18',
    BuildingFloorRoom: `PISO ${idx + 1} OFICINA ${100 + idx} EDIFICIO CORPORATIVO`,
  }));

  const contactEmployees = Array.from({ length: 10 }, (_, idx) => ({
    InternalCode: 1000 + idx,
    Name: `CONTACTO COMERCIAL ${idx + 1}`,
    Position: 'JEFE DE LOGISTICA Y COMPRAS CORPORATIVAS',
    Phone1: `01-44500${idx}`,
    MobilePhone: `9998887${String(idx).padStart(2, '0')}`,
    E_Mail: `compras.contacto${idx + 1}@clientecorporativo.com.pe`,
    Remarks1: 'AUTORIZADO PARA RECEPCION DE MERCADERIA Y CONFORMIDAD DE GUIAS',
    Active: 'tYES',
  }));

  const fullSapBp = {
    CardCode: 'CL20604174563',
    CardName: 'DISTRIBUIDORA AUTOMOTRIZ CORPORATIVA S.A.C.',
    CardType: 'cCustomer',
    GroupCode: 100,
    Address: 'AV. INDUSTRIAL 100 URB. LA AURORA',
    ZipCode: '15001',
    MailAddress: 'AV. INDUSTRIAL 100 URB. LA AURORA',
    Phone1: '01-4450000',
    Phone2: '01-4450001',
    Fax: '',
    ContactPerson: 'CONTACTO COMERCIAL 1',
    Notes: 'CLIENTE CORPORATIVO CON MULTIPLES SUCURSALES Y LINEA DE CREDITO',
    PayTermsGrpCode: 2,
    CreditLimit: 25000,
    MaxCommitment: 85000,
    DiscountPercent: 0,
    VatLiable: 'vLiable',
    FederalTaxID: '20604174563',
    LicTradNum: '20604174563',
    City: 'LIMA',
    County: 'ATE',
    Country: 'PE',
    State: '15',
    SalesPersonCode: 6,
    Currency: '##',
    CurrentAccountBalance: 4250.5,
    OpenDeliveryNotesBalance: 1200,
    OpenOrdersBalance: 3100,
    U_TQC_LMCRED: 25000,
    BPAddresses: bpAddresses,
    ContactEmployees: contactEmployees,
    BPBankAccounts: Array.from({ length: 6 }, (_, i) => ({
      BankCode: `00${i + 1}`,
      AccountNo: `191-00000000${i}-0-11`,
      Branch: 'LIMA PRINCIPAL',
      BICSwiftCode: 'BCPLPEPL',
    })),
    BPFiscalTaxIDCollection: [{ Address: 'FISCAL', TaxId0: '20604174563', TaxId1: '20604174563' }],
    BPWithholdingTaxCollection: [{ WTCode: 'R01' }, { WTCode: 'P01' }],
    DiscountGroups: Array.from({ length: 8 }, (_, i) => ({
      ObjectEntry: i + 1,
      DiscountPercentage: 43.3,
      BPCode: 'CL20604174563',
    })),
    BPPaymentMethods: [{ PaymentMethodCode: '001' }, { PaymentMethodCode: '003' }],
    FreeText: 'OBSERVACIONES EXTENSAS DEL SOCIO DE NEGOCIO '.repeat(12),
  };

  return {
    ...fullSapBp,
    cardCode: 'CL20604174563',
    cardName: fullSapBp.CardName,
    clientName: fullSapBp.CardName,
    name: fullSapBp.CardName,
    clientRuc: '20604174563',
    clientDocument: '20604174563',
    clientAddress: fullSapBp.Address,
    fullAddress: `${fullSapBp.Address} - ATE - LIMA`,
    creditLimit: 25000,
    creditChecked: true,
    raw: fullSapBp,
  };
}

function buildBloatedItem(index) {
  const code = `3011020030${String(index + 1).padStart(2, '0')}`;
  const isSpecial = index === 1;
  const isPromo = index === 2;
  const isTaxOnly = index === 3;

  const rawSapItem = {
    ITEM_CODE: code,
    ITEM_NAME: `FILTRO AUTOMOTRIZ DARUMA SERIE ${index + 1} APLICACION PESADA Y LIVIANA`,
    SIGLA: `DL-${3001 + index}`,
    U_TQC_SIGLA: `DL-${3001 + index}`,
    MARCA: 'DARUMA',
    TIPO: 'FILTROS',
    ITEMS_GROUP_CODE: 105,
    STOCK_DISPONIBLE: 48,
    PRECIO_LISTA: 14.34,
    PRECIO_LISTA_CON_IGV: 16.92,
    PRECIO_DESCUENTO: 8.13,
    PRECIO_VENTA: 14.34,
    DESCUENTO_PCT: 43.3,
    WHS_CODE: '014',
    SAP_COMPANYDB: 'SBO_AJUSTES_2025',
    EXTRA_METADATA: 'CATALOGO TECNICO COMPLETO APLICACIONES COMPATIBILIDADES '.repeat(8),
  };

  return {
    id: code,
    code,
    productCode: code,
    itemCode: code,
    name: rawSapItem.ITEM_NAME,
    productName: rawSapItem.ITEM_NAME,
    description: rawSapItem.ITEM_NAME,
    sigla: rawSapItem.SIGLA,
    U_TQC_SIGLA: rawSapItem.SIGLA,
    price: 14.34,
    unitPrice: 14.34,
    quantity: 5,
    discount: isSpecial ? 59.35 : 43.3,
    sapDiscount: isSpecial ? 59.35 : 43.3,
    baseListDiscount: 43.3,
    promoDiscount: isPromo ? 12.5 : 0,
    promoPrice: isPromo ? 5.93 : null,
    promoPriceNeto: isPromo ? 5.93 : null,
    promoPriceConIGV: isPromo ? 7.0 : null,
    U_US_PROMO: isPromo ? 7.0 : null,
    lineDiscount: isTaxOnly ? 100 : 0,
    discountPercent: isSpecial ? 59.35 : 43.3,
    discountedUnitPrice: isSpecial ? 5.83 : 8.13,
    isSpecialPrice: isSpecial,
    specialDiscount: isSpecial ? 59.35 : 0,
    specialPrice: isSpecial ? 5.83 : null,
    specialPriceConIGV: isSpecial ? 6.88 : null,
    ...(isTaxOnly ? { isTaxOnly: true, taxOnly: true, TaxOnly: 'tYES', taxCode: 'I18' } : {}),
    stock: 48,
    stockChecked: true,
    isAgotado: false,
    whsCode: '014',
    raw: rawSapItem,
    _spData: { itemCode: code, discountPercent: isSpecial ? 59.35 : 43.3, notes: 'cached' },
  };
}

test('sanitizeQuotePayloadForApi shrinks a 21-item bloated payload by >60% while preserving 100% of business data and leaving input unmutated', async (t) => {
  const {
    sanitizeQuotePayloadForApi,
    sanitizeQuoteClientForPayload,
    sanitizeQuoteItemForPayload,
  } = await import(sanitizerUrl);

  const client = buildBloatedClient();
  const items = Array.from({ length: 21 }, (_, idx) => buildBloatedItem(idx));
  const bloatedPayload = {
    id: 501,
    docNumber: 'COT-WEB-000501',
    currency: 'USD',
    DocCurrency: 'USD',
    DocRate: 3.47,
    saleCondition: 'CREDITO',
    documentType: 'FACTURA',
    creditLimit: 25000,
    clientDocument: 'CL20604174563',
    clientName: client.CardName,
    client,
    products: items,
    items: items.map((it) => ({ ...it })),
    inStockProducts: items.map((it) => ({ ...it })),
    backOrderProducts: [],
    backOrderItems: [],
    totals: {
      grandTotalUSD: 1024.5,
      subtotalUSD: 868.22,
      igvUSD: 156.28,
      tc: 3.47,
      saleCondition: 'CREDITO',
      documentType: 'FACTURA',
      creditLimit: 25000,
      normalizedProducts: items.map((it) => ({ ...it, lineTotal: 40.65, totalPrice: 40.65 })),
      products: items.map((it) => ({ ...it })),
      inStockProducts: items.map((it) => ({ ...it })),
      backOrderProducts: [],
      backOrderItems: [],
    },
  };

  const beforeBytes = Buffer.byteLength(JSON.stringify(bloatedPayload), 'utf8');
  const sanitizedSap = sanitizeQuotePayloadForApi(bloatedPayload, { mode: 'sapOrder' });
  const sanitizedQuote = sanitizeQuotePayloadForApi(bloatedPayload, { mode: 'quote' });
  const afterSapBytes = Buffer.byteLength(JSON.stringify(sanitizedSap), 'utf8');
  const afterQuoteBytes = Buffer.byteLength(JSON.stringify(sanitizedQuote), 'utf8');

  t.diagnostic(`Payload bytes before=${beforeBytes}, after(sapOrder)=${afterSapBytes}, after(quote)=${afterQuoteBytes}`);

  assert.ok(beforeBytes > 100 * 1024, `Expected realistic bloated payload > 100 KB, got ${beforeBytes}`);
  assert.ok(afterSapBytes < beforeBytes * 0.4, `Expected >60% reduction, got ${beforeBytes} -> ${afterSapBytes}`);
  assert.ok(afterSapBytes < 45 * 1024, `Expected sapOrder payload well below 100 KB, got ${afterSapBytes}`);
  assert.ok(afterQuoteBytes < 45 * 1024, `Expected quote payload well below 100 KB, got ${afterQuoteBytes}`);

  // Verify zero mutation of original React state / localStorage input
  assert.ok(Array.isArray(bloatedPayload.client.BPAddresses) && bloatedPayload.client.BPAddresses.length === 12);
  assert.ok(Array.isArray(bloatedPayload.client.ContactEmployees) && bloatedPayload.client.ContactEmployees.length === 10);
  assert.ok(bloatedPayload.client.raw && bloatedPayload.client.raw.CardCode === 'CL20604174563');
  assert.ok(bloatedPayload.products[0].raw && bloatedPayload.products[0].raw.ITEM_CODE);
  assert.equal(bloatedPayload.items.length, 21);
  assert.equal(bloatedPayload.totals.products.length, 21);

  // Verify client sanitization preserves essential fields & drops heavy SAP subcollections
  const cleanClient = sanitizedSap.client;
  assert.equal(cleanClient.CardCode, 'CL20604174563');
  assert.equal(cleanClient.CardName, 'DISTRIBUIDORA AUTOMOTRIZ CORPORATIVA S.A.C.');
  assert.equal(cleanClient.LicTradNum, '20604174563');
  assert.equal(cleanClient.Address, 'AV. INDUSTRIAL 100 URB. LA AURORA');
  assert.equal(cleanClient.U_TQC_LMCRED, 25000);
  assert.equal(cleanClient.CreditLimit, 25000);
  assert.equal(cleanClient.MaxCommitment, 85000);
  assert.equal(cleanClient.CurrentAccountBalance, 4250.5);
  assert.equal(cleanClient.OpenOrdersBalance, 3100);
  assert.equal(cleanClient.OpenDeliveryNotesBalance, 1200);
  assert.equal(cleanClient.PayTermsGrpCode, 2);
  assert.equal(cleanClient.creditChecked, true);

  for (const forbidden of [
    'raw',
    'BPAddresses',
    'ContactEmployees',
    'contactEmployees',
    'BPBankAccounts',
    'BPFiscalTaxIDCollection',
    'BPWithholdingTaxCollection',
    'DiscountGroups',
    'BPPaymentMethods',
    'FreeText',
  ]) {
    assert.equal(Object.prototype.hasOwnProperty.call(cleanClient, forbidden), false, `Client must exclude ${forbidden}`);
  }

  // Verify duplicate arrays are omitted while products + totals.normalizedProducts remain clean
  assert.equal(Object.prototype.hasOwnProperty.call(sanitizedSap, 'items'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitizedSap, 'inStockProducts'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitizedSap.totals, 'products'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitizedSap.totals, 'inStockProducts'), false);

  assert.equal(sanitizedSap.products.length, 21);
  assert.equal(sanitizedSap.totals.normalizedProducts.length, 21);
  assert.equal(sanitizedSap.totals.grandTotalUSD, 1024.5);
  assert.equal(sanitizedSap.totals.subtotalUSD, 868.22);
  assert.equal(sanitizedSap.totals.igvUSD, 156.28);
  assert.equal(sanitizedSap.totals.tc, 3.47);
  assert.equal(sanitizedSap.totals.saleCondition, 'CREDITO');
  assert.equal(sanitizedSap.totals.documentType, 'FACTURA');
  assert.equal(sanitizedSap.totals.creditLimit, 25000);

  // Verify item business fields & backfilled metadata from raw
  for (const line of [...sanitizedSap.products, ...sanitizedSap.totals.normalizedProducts]) {
    assert.equal(Object.prototype.hasOwnProperty.call(line, 'raw'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(line, '_spData'), false);
    assert.equal(line.itemsGroupCode, 105);
    assert.equal(line.tipo, 'FILTROS');
    assert.equal(line.marca, 'DARUMA');
  }

  // Verify specialPrice, promo, taxOnly preserved
  assert.equal(sanitizedSap.products[1].isSpecialPrice, true);
  assert.equal(sanitizedSap.products[1].specialPrice, 5.83);
  assert.equal(sanitizedSap.products[1].specialDiscount, 59.35);
  assert.equal(sanitizedSap.products[2].promoPriceConIGV, 7.0);
  assert.equal(sanitizedSap.products[2].U_US_PROMO, 7.0);
  assert.equal(sanitizedSap.products[3].isTaxOnly, true);
  assert.equal(sanitizedSap.products[3].TaxOnly, 'tYES');
  assert.equal(sanitizedSap.products[3].taxCode, 'I18');

  // Null/undefined boundary safety
  assert.equal(sanitizeQuoteClientForPayload(null), null);
  assert.equal(sanitizeQuoteClientForPayload(undefined), undefined);
  assert.equal(sanitizeQuoteItemForPayload(null), null);
  assert.equal(sanitizeQuotePayloadForApi(null), null);
});

test('sanitizeQuotePayloadForApi preserves fallback items when products is empty, and totals.inStockProducts when both products and items are empty', async () => {
  const { sanitizeQuotePayloadForApi } = await import(sanitizerUrl);
  const item = buildBloatedItem(0);

  const fallbackWithItems = {
    client: buildBloatedClient(),
    products: [],
    items: [item],
    totals: {
      inStockProducts: [{ ...item }],
      normalizedProducts: [],
    },
  };

  const outItems = sanitizeQuotePayloadForApi(fallbackWithItems, { mode: 'sapOrder' });
  assert.equal(outItems.items.length, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(outItems.items[0], 'raw'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(outItems.totals, 'inStockProducts'), false);

  const fallbackTotalsOnly = {
    client: buildBloatedClient(),
    products: [],
    items: [],
    totals: {
      inStockProducts: [{ ...item }],
      normalizedProducts: [],
    },
  };

  const outTotals = sanitizeQuotePayloadForApi(fallbackTotalsOnly, { mode: 'sapOrder' });
  assert.equal(outTotals.totals.inStockProducts.length, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(outTotals.totals.inStockProducts[0], 'raw'), false);
});

test('formatApiErrorMessage sanitizes Express HTML PayloadTooLargeError and preserves JSON/SAP messages', async () => {
  const { formatApiErrorMessage } = await import(sanitizerUrl);

  const html413Err = {
    message: 'Request failed with status code 413',
    response: {
      status: 413,
      data: [
        '<!DOCTYPE html>',
        '<html lang="en">',
        '<head><meta charset="utf-8"><title>Error</title></head>',
        '<body>',
        '<pre>PayloadTooLargeError: request entity too large<br> &nbsp; &nbsp;at readStream (/app/node_modules/raw-body/index.js:163:17)<br> &nbsp; &nbsp;at getRawBody (/app/node_modules/raw-body/index.js:116:12)</pre>',
        '</body>',
        '</html>',
      ].join('\n'),
    },
  };

  const formattedHtml413 = formatApiErrorMessage(html413Err, 'Error fallback');
  assert.ok(formattedHtml413.includes('PayloadTooLargeError: request entity too large'));
  assert.ok(!/<[^>]+>/.test(formattedHtml413), `Must not contain raw HTML tags: ${formattedHtml413}`);
  assert.ok(!formattedHtml413.includes('<!DOCTYPE'), 'Must not contain <!DOCTYPE');
  assert.ok(!formattedHtml413.includes('/app/node_modules'), 'Must not leak stack file paths');

  const json413Err = {
    message: 'Request failed with status code 413',
    response: {
      status: 413,
      data: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'El tamaño de la cotización excede el límite permitido (1MB).',
      },
    },
  };
  assert.equal(
    formatApiErrorMessage(json413Err, 'Error fallback'),
    'El tamaño de la cotización excede el límite permitido (1MB).'
  );

  const sapRateErr = {
    response: {
      status: 500,
      data: {
        error: {
          message: {
            value: "10000123 - Update the exchange rate , 'USD'",
          },
        },
      },
    },
  };
  assert.equal(
    formatApiErrorMessage(sapRateErr, 'Error fallback'),
    "10000123 - Update the exchange rate , 'USD'"
  );

  const nginxHtml502 = {
    response: {
      status: 502,
      data: '<html><head><title>502 Bad Gateway</title></head><body><center><h1>502 Bad Gateway</h1></center></body></html>',
    },
  };
  const formatted502 = formatApiErrorMessage(nginxHtml502, 'Error fallback');
  assert.equal(formatted502, '502 Bad Gateway');
  assert.ok(!/<[^>]+>/.test(formatted502));

  assert.equal(formatApiErrorMessage(null, 'Error fallback'), 'Error fallback');
});

test('sanitizeQuoteItemForPayload and sanitizeQuotePayloadForApi handle empty marca, prototype keys, and stringified totals safely', async () => {
  const { sanitizeQuoteItemForPayload, sanitizeQuotePayloadForApi } = await import(sanitizerUrl);

  const itemEmptyMarca = {
    itemCode: '301102003001',
    marca: '',
    raw: { MARCA: 'DARUMA', ITEMS_GROUP_CODE: 105, TIPO: 'FILTROS', STOCK_DISPONIBLE: 12 },
  };
  const cleanEmptyMarca = sanitizeQuoteItemForPayload(itemEmptyMarca);
  assert.equal(cleanEmptyMarca.marca, 'DARUMA');
  assert.equal(cleanEmptyMarca.itemsGroupCode, 105);
  assert.equal(cleanEmptyMarca.tipo, 'FILTROS');
  assert.equal(cleanEmptyMarca.stock, 12);

  const itemNullMarca = {
    itemCode: '301102003002',
    marca: null,
    raw: { Marca: 'FILPOWER' },
  };
  assert.equal(sanitizeQuoteItemForPayload(itemNullMarca).marca, 'FILPOWER');

  const protoPayload = JSON.parse(
    '{"id":99,"__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"bad":2},"products":[{"itemCode":"A","__proto__":{"x":1},"constructor":"bad","prototype":"bad"}],"totals":"{\\"grandTotalUSD\\":120,\\"__proto__\\":{\\"y\\":1},\\"normalizedProducts\\":[{\\"itemCode\\":\\"A\\",\\"raw\\":{\\"EXTRA\\":\\"BLOB\\"}}],\\"products\\":[{\\"itemCode\\":\\"A\\"}],\\"inStockProducts\\":[{\\"itemCode\\":\\"A\\"}]}"}'
  );

  const sanitized = sanitizeQuotePayloadForApi(protoPayload, { mode: 'quote' });
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized, 'prototype'), false);
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized.products[0], '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized.products[0], 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized.products[0], 'prototype'), false);

  assert.equal(typeof sanitized.totals, 'object');
  assert.equal(sanitized.totals.grandTotalUSD, 120);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized.totals, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized.totals, 'products'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized.totals, 'inStockProducts'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized.totals.normalizedProducts[0], 'raw'), false);

  const invalidStringTotals = sanitizeQuotePayloadForApi({
    id: 100,
    products: [{ itemCode: 'A' }],
    totals: '{not-valid-json',
  });
  assert.equal(invalidStringTotals.totals, '{not-valid-json');
});

test('formatApiErrorMessage strips script/style tags, encoded XSS, h3 headings, and standalone script tags', async () => {
  const { formatApiErrorMessage } = await import(sanitizerUrl);

  const scriptInsidePre = {
    response: {
      status: 500,
      data: '<html><body><pre><script>alert(1)</script>Error interno SAP</pre></body></html>',
    },
  };
  const resPre = formatApiErrorMessage(scriptInsidePre, 'Fallback');
  assert.equal(resPre, 'Error interno SAP');
  assert.ok(!/<script/i.test(resPre));

  const scriptInsideH1 = {
    response: {
      status: 502,
      data: '<html><body><h1><script>evil()</script>502 Bad Gateway</h1></body></html>',
    },
  };
  assert.equal(formatApiErrorMessage(scriptInsideH1, 'Fallback'), '502 Bad Gateway');

  const encodedXss = {
    response: {
      status: 500,
      data: '<html><body><pre>Error: &lt;script&gt;alert(1)&lt;/script&gt; invalido</pre></body></html>',
    },
  };
  const resEncoded = formatApiErrorMessage(encodedXss, 'Fallback');
  assert.ok(!/<script/i.test(resEncoded));
  assert.ok(!/alert\(1\)/i.test(resEncoded));
  assert.ok(resEncoded.includes('invalido'));

  const h3Error = {
    response: {
      status: 503,
      data: '<html><body><h3>503 Service Unavailable</h3></body></html>',
    },
  };
  assert.equal(formatApiErrorMessage(h3Error, 'Fallback'), '503 Service Unavailable');

  const standaloneScript = {
    response: {
      status: 500,
      data: '<script>window.location="http://evil.test"</script>',
    },
  };
  const resStandalone = formatApiErrorMessage(standaloneScript, 'Error controlado');
  assert.equal(resStandalone, 'Error controlado');
  assert.ok(!/<script/i.test(resStandalone));
});

test('updateQuote validates args/docId, rethrows HTTP >= 400, and falls back to localStorage only on network errors', async () => {
  const moduleApi = require('node:module');
  const putCalls = [];
  let nextPutBehavior = async (url, body) => ({ data: { ok: true, url, body } });

  globalThis.__TEST_AXIOS_MOCK__ = {
    put: (...args) => nextPutBehavior(...args),
    post: async () => ({ data: {} }),
    get: async () => ({ data: {} }),
    delete: async () => ({ data: {} }),
  };

  const memoryStorage = {
    grupoLeon_local_quotes: JSON.stringify([{ id: 430, docNumber: 'COT-WEB-000430', status: 'ENVIADO' }]),
  };
  globalThis.localStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(memoryStorage, k) ? memoryStorage[k] : null),
    setItem: (k, v) => {
      memoryStorage[k] = String(v);
    },
    removeItem: (k) => {
      delete memoryStorage[k];
    },
  };

  if (typeof moduleApi.registerHooks === 'function') {
    moduleApi.registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier.includes('axiosInstance')) {
          return { shortCircuit: true, url: 'data:text/javascript,export const axiosInstance = globalThis.__TEST_AXIOS_MOCK__;' };
        }
        if (specifier.includes('useAuthStore')) {
          return { shortCircuit: true, url: 'data:text/javascript,export const useAuthStore = { getState: () => ({ token: "test" }) };' };
        }
        if (specifier === 'axios') {
          return { shortCircuit: true, url: 'data:text/javascript,export default {};' };
        }
        if (specifier.includes('sapTransportsCatalog')) {
          return { shortCircuit: true, url: 'data:text/javascript,export const SAP_TRANSPORTS_CATALOG = [];' };
        }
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

  const quoteServiceUrl = pathToFileURL(
    path.resolve(__dirname, '../src/features/quotes/services/quoteService.js')
  ).href;
  const { updateQuote } = await import(quoteServiceUrl);

  await assert.rejects(() => updateQuote(430, null), /inválidos/i);
  await assert.rejects(() => updateQuote(430, ['bad']), /inválidos/i);
  await assert.rejects(() => updateQuote({ status: 'APROBADO' }), /Identificador/i);
  assert.equal(putCalls.length, 0);

  // HTTP 400 error MUST rethrow and NOT fall back to localStorage
  nextPutBehavior = async () => {
    const err = new Error('Bad Request');
    err.response = { status: 400, data: { message: 'Regla de campaña violada' } };
    throw err;
  };
  await assert.rejects(() => updateQuote(430, { status: 'PENDIENTE_GERENCIA' }), (e) => e.response?.status === 400);
  const storedAfter400 = JSON.parse(memoryStorage.grupoLeon_local_quotes);
  assert.equal(storedAfter400[0].status, 'ENVIADO');

  // Network error (no err.response) falls back to localStorage
  nextPutBehavior = async () => {
    throw new Error('Network Error');
  };
  const offlineRes = await updateQuote(430, { status: 'PENDIENTE_GERENCIA' });
  assert.equal(offlineRes.status, 'PENDIENTE_GERENCIA');
  const storedAfterOffline = JSON.parse(memoryStorage.grupoLeon_local_quotes);
  assert.equal(storedAfterOffline[0].status, 'PENDIENTE_GERENCIA');

  // Normal HTTP 200 sanitizes outbound payload
  nextPutBehavior = async (url, body) => {
    putCalls.push({ url, body });
    return { data: { id: 430, ok: true } };
  };
  const bloatedPatch = {
    status: 'PENDIENTE_GERENCIA',
    totals: {
      normalizedProducts: [buildBloatedItem(0)],
      products: [buildBloatedItem(0)],
      inStockProducts: [buildBloatedItem(0)],
    },
  };
  await updateQuote(430, bloatedPatch);
  assert.equal(putCalls.length, 1);
  assert.equal(putCalls[0].url, '/quoteModule/quotes/430');
  assert.equal(Object.prototype.hasOwnProperty.call(putCalls[0].body.totals, 'products'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(putCalls[0].body.totals, 'inStockProducts'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(putCalls[0].body.totals.normalizedProducts[0], 'raw'), false);
});

test('quoteService, SapQuotationForm, QuoteDetailDrawer, and quoteTokenUtils wire payload sanitization and guards', () => {
  const quoteServiceSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/features/quotes/services/quoteService.js'),
    'utf8'
  );
  const formSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/features/quotes/components/SapQuotationForm.jsx'),
    'utf8'
  );
  const drawerSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/features/quotes/components/QuoteDetailDrawer.jsx'),
    'utf8'
  );
  const tokenUtilsSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/features/quotes/utils/quoteTokenUtils.js'),
    'utf8'
  );

  assert.ok(quoteServiceSrc.includes('sanitizeQuotePayloadForApi('), 'quoteService must sanitize payloads');
  assert.ok(quoteServiceSrc.includes('formatApiErrorMessage('), 'quoteService must format API errors');
  assert.ok(formSrc.includes('sanitizeQuotePayloadForApi(quotePayload, { mode: "sapOrder" })'), 'SapQuotationForm must sanitize sap/order payload');
  assert.ok(formSrc.includes('formatApiErrorMessage(err,'), 'SapQuotationForm must format API errors');
  assert.ok(drawerSrc.includes('sanitizeQuotePayloadForApi(quotePayload, { mode: "sapOrder" })'), 'QuoteDetailDrawer must sanitize sap/order payload');
  assert.ok(drawerSrc.includes('formatApiErrorMessage(err,'), 'QuoteDetailDrawer must format API errors');
  assert.ok(drawerSrc.includes('if (inStockSanitized.length === 0)'), 'QuoteDetailDrawer must guard against empty inStockSanitized before SAP emission');
  assert.ok(tokenUtilsSrc.includes('sanitizeQuotePayloadForApi(quote, { mode: "quote" })'), 'quoteTokenUtils must sanitize quote before /quotes/share');
});
