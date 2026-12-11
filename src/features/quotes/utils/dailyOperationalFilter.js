const PENDING_STATES = new Set([
  "PENDIENTE",
  "PENDIENTE_APROBACION",
  "ENVIADO",
  "EN_PROCESO",
  "PENDIENTE_FACTURACION",
  "EN_FACTURACION",
  "PENDIENTE_GERENCIA",
  "OBSERVADO",
  "EN_EDICION",
]);

const DRAFT_STATES = new Set(["BORRADOR", "DRAFT", "GENERADO"]);
const INVOICED_STATES = new Set(["FACTURADO", "COMPLETADO"]);
const CLOSED_STATES = new Set(["CERRADO", "CERRADO_SAP"]);
const EMITTED_STATES = new Set([
  "EMITIDO",
  "EMITIDO_SAP",
  "PEDIDO_EMITIDO",
  "ORDEN_EMITIDA",
  "APROBADO",
  "APROBADO_COMERCIAL",
  "APROBADO_CREDITOS",
  "CERRADO",
  "CERRADO_SAP",
]);

function safeParseTotals(raw) {
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function safeParseHistory(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Obtiene la fecha actual (o de un objeto Date dado) en la zona horaria oficial del negocio
 * (Perú: America/Lima, UTC-5) en formato YYYY-MM-DD.
 */
export const getTodayPeruDateString = (date = new Date()) => {
  const target = date instanceof Date ? date : new Date(date);
  const safeDate = !isNaN(target.getTime()) ? target : new Date();
  try {
    return safeDate.toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  } catch {
    const peruShifted = new Date(safeDate.getTime() - 5 * 60 * 60 * 1000);
    return peruShifted.toISOString().split("T")[0];
  }
};

/**
 * Suma o resta días calendario sobre la fecha de referencia en zona horaria de Perú (America/Lima)
 * y retorna YYYY-MM-DD.
 */
export const addDaysPeruDateString = (days = 0, baseDate = new Date()) => {
  const todayStr = getTodayPeruDateString(baseDate);
  const [y, m, d] = todayStr.split("-").map(Number);
  const utcAnchor = new Date(Date.UTC(y, m - 1, d + Number(days || 0)));
  return utcAnchor.toISOString().split("T")[0];
};

/**
 * Convierte una fecha (Date o string ISO / YYYY-MM-DD) a YYYY-MM-DD en America/Lima.
 * Si recibe un Date en medianoche UTC exacta (00:00:00.000Z) o una cadena YYYY-MM-DD,
 * preserva la fecha calendario exacta sin desplazar -1 día.
 * Retorna "" si la entrada es vacía o inválida.
 */
export const toPeruDateString = (rawDate) => {
  if (!rawDate) return "";
  if (rawDate instanceof Date) {
    if (Number.isNaN(rawDate.getTime())) return "";
    if (
      rawDate.getUTCHours() === 0 &&
      rawDate.getUTCMinutes() === 0 &&
      rawDate.getUTCSeconds() === 0 &&
      rawDate.getUTCMilliseconds() === 0
    ) {
      return rawDate.toISOString().split("T")[0];
    }
    return getTodayPeruDateString(rawDate);
  }
  const str = String(rawDate).trim();
  if (!str) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  if (/^\d{4}-\d{2}-\d{2}T00:00:00(\.0+)?(Z)?$/i.test(str)) {
    return str.split("T")[0];
  }
  try {
    const d = new Date(str);
    if (!Number.isNaN(d.getTime())) {
      return getTodayPeruDateString(d);
    }
  } catch {}
  return str.split("T")[0] || "";
};

/**
 * Obtiene la fecha representativa de una cotización en formato YYYY-MM-DD
 * respetando la zona horaria de Perú si viene como ISO timestamp.
 */
export const getQuoteDateString = (q) => {
  if (!q) return "";
  return toPeruDateString(q.docDate || q.DocDate || q.createdAt || "");
};

function findHistoryDate(q, statuses, noteKeywords = []) {
  const totalsObj = safeParseTotals(q?.totals);
  const historyList = safeParseHistory(q?.history ?? q?.historyLog ?? totalsObj?.historyLog);
  for (let i = historyList.length - 1; i >= 0; i--) {
    const h = historyList[i];
    if (!h || typeof h !== "object") continue;
    const hStatus = String(h.status || h.state || "").toUpperCase().trim();
    const hNote = String(h.note || h.comment || "").toUpperCase();
    if (statuses.includes(hStatus) || noteKeywords.some((kw) => hNote.includes(kw))) {
      const resolved = toPeruDateString(h.timestamp || h.date || h.createdAt);
      if (resolved) return resolved;
    }
  }
  return "";
}

/**
 * Obtiene la fecha en que una cotización fue aprobada o emitida a SAP en formato YYYY-MM-DD (hora Perú).
 */
export const getQuoteApprovalOrUpdatedDateString = (q) => {
  if (!q) return "";
  const totalsObj = safeParseTotals(q.totals);
  const rawApproval =
    q.approvedAt ||
    q.emittedAt ||
    q.sapEmittedAt ||
    q.sapSyncDate ||
    totalsObj?.emittedAt ||
    totalsObj?.approvedAt;
  if (rawApproval) {
    const resolved = toPeruDateString(rawApproval);
    if (resolved) return resolved;
  }

  const fromHistory = findHistoryDate(
    q,
    ["EMITIDO", "EMITIDO_SAP", "APROBADO", "APROBADO_COMERCIAL", "APROBADO_CREDITOS", "PEDIDO_EMITIDO"],
    ["APROBADA", "EMITIDA", "ORDEN DE VENTA"]
  );
  if (fromHistory) return fromHistory;

  return getQuoteDateString(q);
};

export const getQuoteInvoicedDateString = (q) => {
  if (!q) return "";
  const totalsObj = safeParseTotals(q.totals);

  const explicitDocDate = q.sapInvoiceDocDate || totalsObj?.sapInvoiceDocDate;
  if (explicitDocDate) {
    const resolvedDocDate = toPeruDateString(explicitDocDate);
    if (resolvedDocDate) return resolvedDocDate;
  }

  const rawInvoiced = q.invoicedAt || totalsObj?.invoicedAt;
  const invoicedDate = rawInvoiced ? toPeruDateString(rawInvoiced) : "";
  const fromHistory = findHistoryDate(
    q,
    ["FACTURADO", "COMPLETADO"],
    ["FACTURADA", "CERRADA EN SAP"]
  );

  if (
    invoicedDate &&
    fromHistory &&
    totalsObj?.sapInvoiceVerified !== true &&
    q.sapInvoiceVerified !== true &&
    fromHistory < invoicedDate
  ) {
    return fromHistory;
  }

  if (invoicedDate || fromHistory) {
    return invoicedDate || fromHistory;
  }

  const rawClosed = q.sapClosedAt || totalsObj?.sapClosedAt;
  if (rawClosed) {
    const resolvedClosed = toPeruDateString(rawClosed);
    if (resolvedClosed) return resolvedClosed;
  }

  return getQuoteApprovalOrUpdatedDateString(q);
};

export const getQuoteCancelledDateString = (q) => {
  if (!q) return "";
  const totalsObj = safeParseTotals(q.totals);
  const rawCancelled = q.cancelledAt || totalsObj?.cancelledAt;
  if (rawCancelled) {
    const resolved = toPeruDateString(rawCancelled);
    if (resolved) return resolved;
  }

  const fromHistory = findHistoryDate(
    q,
    ["CANCELADO", "ANULADO", "RECHAZADO"],
    ["CANCELADA", "ANULADA", "RECHAZADA"]
  );
  if (fromHistory) return fromHistory;

  return getQuoteDateString(q);
};

function hasSapEmission(q) {
  if (!q) return false;
  const totalsObj = safeParseTotals(q.totals);
  const rawSap =
    q.sapDocNum ||
    totalsObj?.sapDocNum ||
    (q.DocNum && !String(q.DocNum).startsWith("COT-") ? q.DocNum : null) ||
    (totalsObj?.DocNum && !String(totalsObj.DocNum).startsWith("COT-") ? totalsObj.DocNum : null);
  return Boolean(
    (rawSap && !Number.isNaN(Number(rawSap)) && Number(rawSap) > 0) ||
      q.isSapDirect ||
      totalsObj?.isSapDirect
  );
}

function isCancelledStatus(status) {
  if (!status) return false;
  const s = String(status).toUpperCase().trim();
  return (
    s === "ANULADO" ||
    s === "CANCELADO" ||
    s === "RECHAZADO" ||
    s.includes("ANULADO") ||
    s.includes("CANCELADO") ||
    s.includes("RECHAZADO")
  );
}

/**
 * Determina si una cotización cumple la regla operativa de visualización diaria:
 * 1. Pendientes de aprobación: SIEMPRE se muestran hasta ser aprobadas o anuladas.
 * 2. Borradores: SIEMPRE elegibles según sus permisos de propiedad.
 * 3. Facturadas / Completadas en SAP: se muestran durante todo el día calendario (Perú) en que se facturaron; al día siguiente se ocultan.
 * 4. Emitidas / Aprobadas / Anuladas: se muestran durante todo el día calendario de su emisión/anulación; al día siguiente pasan al Histórico.
 */
export const isQuoteOperationalDaily = (q, todayDateStr) => {
  if (!q) return false;
  const today = todayDateStr || getTodayPeruDateString();
  const totalsObj = safeParseTotals(q.totals);
  const status = String(q.approvalStatus || q.state || q.status || "GENERADO")
    .toUpperCase()
    .trim();
  const hasSap = hasSapEmission(q);

  if (isCancelledStatus(status) || q.isCancelled || totalsObj?.isCancelled) {
    return getQuoteCancelledDateString(q) === today || getQuoteDateString(q) === today;
  }

  if (INVOICED_STATES.has(status)) {
    const invoicedDate = getQuoteInvoicedDateString(q);
    return invoicedDate ? invoicedDate === today : getQuoteDateString(q) === today;
  }

  if (CLOSED_STATES.has(status)) {
    const closedDate =
      toPeruDateString(q.sapClosedAt || totalsObj?.sapClosedAt) ||
      findHistoryDate(q, ["CERRADO", "CERRADO_SAP"], ["CERRADA EN SAP", "CERRADO EN SAP"]) ||
      getQuoteApprovalOrUpdatedDateString(q);
    return closedDate ? closedDate === today : getQuoteDateString(q) === today;
  }

  if (DRAFT_STATES.has(status) && !hasSap) {
    return true;
  }

  if (PENDING_STATES.has(status) && !hasSap) {
    return true;
  }

  if (EMITTED_STATES.has(status) || hasSap) {
    const approvalDate = getQuoteApprovalOrUpdatedDateString(q);
    if (approvalDate && approvalDate === today) {
      return true;
    }
    return getQuoteDateString(q) === today;
  }

  return true;
};
