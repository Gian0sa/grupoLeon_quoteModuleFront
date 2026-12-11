const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function loadDailyFilter() {
  const full = path.resolve(__dirname, '../src/features/quotes/utils/dailyOperationalFilter.js');
  return import(pathToFileURL(full).href);
}

async function loadHistoryUtils() {
  const full = path.resolve(__dirname, '../src/features/quotes/utils/quoteHistoryUtils.js');
  return import(pathToFileURL(full).href);
}

async function loadNotificationUtils() {
  const full = path.resolve(__dirname, '../src/features/quotes/utils/notificationUtils.js');
  return import(pathToFileURL(full).href);
}

test('isQuoteOperationalDaily muestra facturados el mismo día y los oculta automáticamente al día siguiente', async () => {
  const { isQuoteOperationalDaily } = await loadDailyFilter();

  const facturadoAyer = {
    id: 22253,
    docNumber: 'COT-022253',
    docDate: '2026-11-14',
    state: 'COMPLETADO',
    approvalStatus: 'COMPLETADO',
    sapDocNum: 22253,
    totals: {
      sapDocNum: 22253,
      invoicedAt: '2026-11-14T12:00:00.000-05:00',
    },
    historyLog: [
      { status: 'FACTURADO', timestamp: '2026-11-14T12:00:00.000-05:00', user: 'Sistema SAP B1' },
    ],
  };

  assert.equal(isQuoteOperationalDaily(facturadoAyer, '2026-11-14'), true);
  assert.equal(isQuoteOperationalDaily(facturadoAyer, '2026-11-20'), false);

  const pendienteAyerAprobadoHoy = {
    id: 22309,
    docNumber: 'COT-022309',
    docDate: '2026-11-19',
    state: 'COMPLETADO',
    approvalStatus: 'COMPLETADO',
    sapDocNum: 22309,
    approvedAt: '2026-11-20T08:30:00.000-05:00',
    totals: {
      sapDocNum: 22309,
      approvedAt: '2026-11-20T08:30:00.000-05:00',
      invoicedAt: '2026-11-20T09:15:00.000-05:00',
    },
  };
  // Aprobado/emitido hoy SÍ debe mostrarse hoy; mañana desaparece
  assert.equal(isQuoteOperationalDaily(pendienteAyerAprobadoHoy, '2026-11-20'), true);
  assert.equal(isQuoteOperationalDaily(pendienteAyerAprobadoHoy, '2026-11-21'), false);

  const emitidoAyerFacturadoHoy = {
    id: 22310,
    docNumber: 'COT-022310',
    docDate: '2026-11-19',
    state: 'COMPLETADO',
    approvalStatus: 'COMPLETADO',
    sapDocNum: 22310,
    approvedAt: '2026-11-19T17:00:00.000-05:00',
    totals: {
      sapDocNum: 22310,
      approvedAt: '2026-11-19T17:00:00.000-05:00',
      invoicedAt: '2026-11-20T09:15:00.000-05:00',
    },
  };

  // Emitido ayer ya se limpia hoy de la vista diaria aunque SAP lo facture hoy (sigue visible al buscar)
  assert.equal(isQuoteOperationalDaily(emitidoAyerFacturadoHoy, '2026-11-19'), true);
  assert.equal(isQuoteOperationalDaily(emitidoAyerFacturadoHoy, '2026-11-20'), false);

  const pendienteAntiguo = {
    id: 901,
    docNumber: 'COT-WEB-000901',
    docDate: '2026-11-01',
    state: 'ENVIADO',
    approvalStatus: 'ENVIADO',
  };
  assert.equal(isQuoteOperationalDaily(pendienteAntiguo, '2026-11-20'), true);

  const borradorAntiguo = {
    id: 902,
    docNumber: 'COT-WEB-000902',
    docDate: '2026-11-01',
    state: 'BORRADOR',
    approvalStatus: 'BORRADOR',
  };
  assert.equal(isQuoteOperationalDaily(borradorAntiguo, '2026-11-20'), true);

  const anuladoAyer = {
    id: 903,
    docNumber: 'COT-WEB-000903',
    docDate: '2026-11-19',
    state: 'CANCELADO',
    approvalStatus: 'CANCELADO',
    totals: { cancelledAt: '2026-11-19T18:00:00.000-05:00' },
  };
  assert.equal(isQuoteOperationalDaily(anuladoAyer, '2026-11-19'), true);
  assert.equal(isQuoteOperationalDaily(anuladoAyer, '2026-11-20'), false);
});

test('extractQuoteApprovalAudit ignora Sistema SAP B1 como aprobador y respeta auditoría humana', async () => {
  const { extractQuoteApprovalAudit } = await loadHistoryUtils();

  const legacyAudit = extractQuoteApprovalAudit({
    state: 'COMPLETADO',
    sapDocNum: 21861,
    historyLog: [
      { status: 'FACTURADO', timestamp: '2026-11-20T07:40:00.000-05:00', user: 'Sistema SAP B1' },
    ],
  });
  assert.equal(legacyAudit.approvedBy, null);
  assert.equal(legacyAudit.emittedBy, null);
  assert.equal(legacyAudit.isLegacySapOnly, true);

  const realAudit = extractQuoteApprovalAudit({
    state: 'COMPLETADO',
    sapDocNum: 22310,
    totals: { approvedBy: 'Juan', emittedBy: 'Juan' },
    historyLog: [
      { status: 'EMITIDO', timestamp: '2026-11-20T08:00:00.000-05:00', user: 'Juan' },
      { status: 'FACTURADO', timestamp: '2026-11-20T09:15:00.000-05:00', user: 'Sistema SAP B1' },
    ],
  });
  assert.equal(realAudit.approvedBy, 'Juan');
  assert.equal(realAudit.emittedBy, 'Juan');
});

test('mergeServerAndLocalNotifications purga alertas locales ya emitidas en servidor y distingue Hoy vs Ayer', async () => {
  const { mergeServerAndLocalNotifications, formatNotificationTimeAgo } = await loadNotificationUtils();
  const nowMs = new Date('2026-11-20T08:35:00.000-05:00').getTime();

  const rawLocal = [
    { id: 'N-80', quoteId: 'COT-WEB-000080', createdAt: '2026-11-19T12:45:00.000-05:00' },
    { id: 'N-81', quoteId: 'COT-WEB-000081', createdAt: '2026-11-20T08:19:00.000-05:00' },
    { id: 'N-82', quoteId: 'COT-WEB-000082', createdAt: '2026-11-20T08:34:55.000-05:00' }, // recién llegada (5s)
  ];
  // Servidor solo devuelve COT-WEB-000081 porque COT-WEB-000080 ya se emitió como COT-022428
  const serverNotifs = [
    { id: 810, quoteId: 'COT-WEB-000081', createdAt: '2026-11-20T08:19:00.000-05:00' },
  ];

  const { freshLocal, didPruneLocal } = mergeServerAndLocalNotifications(rawLocal, serverNotifs, { nowMs });
  assert.equal(didPruneLocal, true);
  assert.deepEqual(
    freshLocal.map((n) => n.quoteId),
    ['COT-WEB-000081', 'COT-WEB-000082']
  );

  const nowDate = new Date('2026-11-20T08:35:00.000-05:00');
  const yesterdayLabel = formatNotificationTimeAgo('2026-11-19T12:45:00.000-05:00', nowDate);
  assert.ok(yesterdayLabel.startsWith('Ayer a las'));

  const todayLabel = formatNotificationTimeAgo('2026-11-20T07:20:00.000-05:00', nowDate);
  assert.ok(todayLabel.startsWith('Hoy a las'));
});

test('isQuoteOperationalDaily y badges distinguen CERRADO (sin factura) de COMPLETADO (Facturado en SAP)', async () => {
  const { isQuoteOperationalDaily } = await loadDailyFilter();
  const fs = require('node:fs');
  const path = require('node:path');

  const closedOrder = {
    id: 20001,
    docNumber: 'COT-020001',
    docDate: '2026-12-10',
    state: 'CERRADO',
    approvalStatus: 'CERRADO',
    sapDocNum: 20001,
    totals: { sapDocNum: 20001, sapClosedAt: '2026-12-10T14:42:00.000-05:00', hasInvoice: false },
  };
  assert.equal(isQuoteOperationalDaily(closedOrder, '2026-12-10'), true);
  assert.equal(isQuoteOperationalDaily(closedOrder, '2026-12-11'), false);

  const approvalSrc = fs.readFileSync(
    path.resolve('src/features/quotes/pages/QuoteApprovalPage.jsx'),
    'utf8'
  );
  const drawerSrc = fs.readFileSync(
    path.resolve('src/features/quotes/components/QuoteDetailDrawer.jsx'),
    'utf8'
  );
  assert.match(approvalSrc, /case "CERRADO":/);
  assert.match(approvalSrc, /Cerrado en SAP \(Sin Factura\)/);
  assert.match(drawerSrc, /case "CERRADO":/);
  assert.match(drawerSrc, /CERRADO EN SAP \(SIN FACTURA\)/);
});

test('getTodayPeruDateString y addDaysPeruDateString usan America/Lima incluso después de las 19:00 Lima (00:00+ UTC)', async () => {
  const { getTodayPeruDateString, addDaysPeruDateString, toPeruDateString } = await loadDailyFilter();

  const lateLimaInstant = new Date('2026-12-11T01:28:32Z'); // 2026-12-10 20:28:32-05:00
  assert.equal(getTodayPeruDateString(lateLimaInstant), '2026-12-10');
  assert.equal(addDaysPeruDateString(15, lateLimaInstant), '2026-12-25');
  assert.equal(toPeruDateString(lateLimaInstant), '2026-12-10');

  // Medianoche UTC exacta preserva fecha calendario sin retroceder -1 día
  assert.equal(toPeruDateString(new Date('2026-12-10T00:00:00.000Z')), '2026-12-10');
  assert.equal(toPeruDateString('2026-12-10'), '2026-12-10');
});

test('COT-023041: historial FACTURADO de ayer oculta la cotización hoy pese a sapClosedAt o invoicedAt no verificado de hoy', async () => {
  const { isQuoteOperationalDaily, getQuoteInvoicedDateString } = await loadDailyFilter();

  const cot023041StaleClosed = {
    id: 23041,
    docNumber: 'COT-023041',
    docDate: '2026-12-10',
    state: 'COMPLETADO',
    approvalStatus: 'COMPLETADO',
    sapDocNum: 23041,
    sapClosedAt: '2026-12-11T08:15:00.000-05:00',
    totals: {
      sapDocNum: 23041,
      sapClosedAt: '2026-12-11T08:15:00.000-05:00',
    },
    historyLog: [
      { status: 'EMITIDO', timestamp: '2026-12-10T15:00:00.000Z', user: 'Admin' },
      { status: 'FACTURADO', timestamp: '2026-12-10T21:41:00.000Z', user: 'Sistema SAP B1' },
    ],
  };

  assert.equal(getQuoteInvoicedDateString(cot023041StaleClosed), '2026-12-10');
  assert.equal(isQuoteOperationalDaily(cot023041StaleClosed, '2026-12-10'), true);
  assert.equal(isQuoteOperationalDaily(cot023041StaleClosed, '2026-12-11'), false);

  const cot023041UnverifiedInvoicedAt = {
    id: 23041,
    docNumber: 'COT-023041',
    docDate: '2026-12-10',
    state: 'COMPLETADO',
    approvalStatus: 'COMPLETADO',
    sapDocNum: 23041,
    invoicedAt: '2026-12-11T08:15:00.000-05:00',
    totals: {
      sapDocNum: 23041,
      invoicedAt: '2026-12-11T08:15:00.000-05:00',
      sapInvoiceVerified: false,
    },
    historyLog: [
      { status: 'FACTURADO', timestamp: '2026-12-10T21:41:00.000Z', user: 'Sistema SAP B1' },
    ],
  };

  assert.equal(getQuoteInvoicedDateString(cot023041UnverifiedInvoicedAt), '2026-12-10');
  assert.equal(isQuoteOperationalDaily(cot023041UnverifiedInvoicedAt, '2026-12-11'), false);
});

test('COT-023041 en produccion: factura SAP postdatada hoy NO revive pedido emitido ayer en la vista diaria', async () => {
  const { isQuoteOperationalDaily, getQuoteInvoicedDateString } = await loadDailyFilter();

  const prodCot023041 = {
    id: 23041,
    docNumber: 'COT-023041',
    docDate: '2026-12-10',
    state: 'COMPLETADO',
    approvalStatus: 'COMPLETADO',
    sapDocNum: 23041,
    invoicedAt: '2026-12-11T12:00:00.000-05:00',
    sapClosedAt: '2026-12-10T12:00:00.000-05:00',
    sapInvoiceVerified: true,
    totals: {
      sapDocNum: 23041,
      invoicedAt: '2026-12-11T12:00:00.000-05:00',
      sapClosedAt: '2026-12-10T12:00:00.000-05:00',
      sapInvoiceVerified: true,
    },
    historyLog: [
      { status: 'VISTO', timestamp: '2026-12-11T13:14:59.659Z', user: 'Misael Cumapa' },
      { status: 'EMITIDO', timestamp: '2026-12-10T19:49:49.637Z', user: 'Celia Salazar [SAP: ADM002]' },
      { status: 'FACTURADO', timestamp: '2026-12-10T21:41:52.453Z', user: 'Sistema SAP B1' },
    ],
  };

  assert.equal(getQuoteInvoicedDateString(prodCot023041), '2026-12-11');
  assert.equal(isQuoteOperationalDaily(prodCot023041, '2026-12-10'), true);
  assert.equal(isQuoteOperationalDaily(prodCot023041, '2026-12-11'), false);
});

test('cotizaciones emitidas, cerradas, facturadas y anuladas de ayer desaparecen limpiamente al cambio de día', async () => {
  const { isQuoteOperationalDaily } = await loadDailyFilter();

  const emittedYesterday = {
    id: 23101,
    docNumber: 'COT-023101',
    docDate: '2026-12-10',
    state: 'EMITIDO',
    approvalStatus: 'EMITIDO',
    sapDocNum: 23101,
    emittedAt: '2026-12-10T16:00:00.000-05:00',
  };
  const closedYesterday = {
    id: 23102,
    docNumber: 'COT-023102',
    docDate: '2026-12-10',
    state: 'CERRADO',
    approvalStatus: 'CERRADO',
    sapDocNum: 23102,
    sapClosedAt: '2026-12-10T18:30:00.000-05:00',
  };
  const invoicedYesterday = {
    id: 23103,
    docNumber: 'COT-023103',
    docDate: '2026-12-10',
    state: 'FACTURADO',
    approvalStatus: 'FACTURADO',
    sapDocNum: 23103,
    sapInvoiceDocDate: '2026-12-10',
    sapInvoiceVerified: true,
  };
  const cancelledYesterday = {
    id: 23104,
    docNumber: 'COT-WEB-023104',
    docDate: '2026-12-10',
    state: 'ANULADO',
    approvalStatus: 'ANULADO',
    cancelledAt: '2026-12-10T19:00:00.000-05:00',
  };

  for (const q of [emittedYesterday, closedYesterday, invoicedYesterday, cancelledYesterday]) {
    assert.equal(isQuoteOperationalDaily(q, '2026-12-10'), true);
    assert.equal(isQuoteOperationalDaily(q, '2026-12-11'), false);
  }
});
