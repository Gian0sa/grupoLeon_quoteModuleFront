/**
 * Helpers puros para reducir el tamaño del payload HTTP de cotizaciones/órdenes SAP
 * sin mutar el estado local de React (useQuoteStore) ni localStorage,
 * y para sanitizar errores HTML de Express/Proxy antes de mostrarlos en toasts.
 */

const ALLOWED_CLIENT_KEYS = [
  "CardCode",
  "cardCode",
  "sapCode",
  "id",
  "CardName",
  "cardName",
  "clientName",
  "name",
  "LicTradNum",
  "licTradNum",
  "clientRuc",
  "clientDocument",
  "FederalTaxID",
  "Address",
  "address",
  "clientAddress",
  "fullAddress",
  "City",
  "city",
  "County",
  "county",
  "State",
  "state",
  "Country",
  "PayTermsGrpCode",
  "GroupNum",
  "U_TQC_LMCRED",
  "CreditLimit",
  "creditLimit",
  "MaxCommitment",
  "CurrentAccountBalance",
  "OpenOrdersBalance",
  "OpenDeliveryNotesBalance",
  "creditChecked",
];

const HTML_DOC_REGEX = /^\s*(?:<!DOCTYPE\b|<html\b|<head\b|<body\b|<pre\b|<title\b)/i;
const HTML_TAG_MARKER_REGEX = /<\/?(?:!DOCTYPE|html|head|body|pre|title|h[1-6]|p|div|span|br|script|style|img|svg|iframe|center|table)\b/i;

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const ITEM_EXCLUDED_KEYS = new Set(["raw", "_spData", "rawSapProduct"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function copySafeObject(source, excludedKeys = null) {
  const out = {};
  for (const key of Object.keys(source)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    if (excludedKeys && excludedKeys.has(key)) continue;
    out[key] = source[key];
  }
  return out;
}

/**
 * Genera una copia ligera del cliente para envío HTTP, conservando únicamente
 * los campos escalares requeridos por MySQL y SAP Service Layer y omitiendo
 * arreglos pesados (BPAddresses, ContactEmployees, BPBankAccounts, raw, etc.).
 */
export function sanitizeQuoteClientForPayload(client) {
  if (client === undefined) return undefined;
  if (client === null || typeof client !== "object" || Array.isArray(client)) {
    return client;
  }

  const raw = isPlainObject(client.raw) ? client.raw : null;
  const cleanClient = {};

  for (const key of ALLOWED_CLIENT_KEYS) {
    const val = client[key] !== undefined ? client[key] : raw?.[key];
    if (val !== undefined && (typeof val !== "object" || val === null)) {
      cleanClient[key] = val;
    }
  }

  return cleanClient;
}

/**
 * Genera una copia ligera de una línea de producto para envío HTTP,
 * preservando campos de precios, descuentos, convenios, promociones,
 * campañas, TaxOnly, stock y almacén, pero eliminando blobs de búsqueda (raw, _spData).
 */
export function sanitizeQuoteItemForPayload(item) {
  if (!isPlainObject(item)) return item;

  const { raw } = item;
  const rest = copySafeObject(item, ITEM_EXCLUDED_KEYS);

  if (isPlainObject(raw)) {
    if (
      (rest.itemsGroupCode === undefined || rest.itemsGroupCode === null) &&
      (raw.ITEMS_GROUP_CODE !== undefined || raw.ItemsGroupCode !== undefined)
    ) {
      rest.itemsGroupCode = raw.ITEMS_GROUP_CODE ?? raw.ItemsGroupCode;
    }
    if (
      (rest.tipo === undefined || rest.tipo === null) &&
      (raw.TIPO !== undefined || raw.Tipo !== undefined)
    ) {
      rest.tipo = raw.TIPO ?? raw.Tipo;
    }
    if (
      (rest.marca === undefined || rest.marca === null || rest.marca === "") &&
      (raw.MARCA !== undefined || raw.Marca !== undefined)
    ) {
      rest.marca = raw.MARCA ?? raw.Marca;
    }
    if (rest.stock === undefined || rest.stock === null) {
      const candidateStock = raw.STOCK_DISPONIBLE ?? raw.Stock ?? raw.OnHand;
      if (candidateStock !== undefined && candidateStock !== null && candidateStock !== "" && !Number.isNaN(Number(candidateStock))) {
        rest.stock = Number(candidateStock);
      }
    }
  }

  return rest;
}

/**
 * Construye una copia limpia del payload de cotización/orden antes de enviarlo por HTTP.
 * No muta el objeto original recibido.
 *
 * @param {object} payload
 * @param {{ mode?: 'quote' | 'sapOrder' }} [options]
 * @returns {object}
 */
export function sanitizeQuotePayloadForApi(payload, { mode = "quote" } = {}) {
  if (!isPlainObject(payload)) return payload;

  const sanitized = copySafeObject(payload);

  if (sanitized.client && typeof sanitized.client === "object") {
    sanitized.client = sanitizeQuoteClientForPayload(sanitized.client);
  }

  const hasProducts = Array.isArray(sanitized.products) && sanitized.products.length > 0;
  if (Array.isArray(sanitized.products)) {
    sanitized.products = sanitized.products.map(sanitizeQuoteItemForPayload);
  }

  if (hasProducts) {
    delete sanitized.items;
    delete sanitized.inStockProducts;
  } else {
    if (Array.isArray(sanitized.items)) {
      sanitized.items = sanitized.items.map(sanitizeQuoteItemForPayload);
    }
    if (Array.isArray(sanitized.inStockProducts)) {
      sanitized.inStockProducts = sanitized.inStockProducts.map(sanitizeQuoteItemForPayload);
    }
  }

  if (Array.isArray(sanitized.canonicalProducts)) {
    sanitized.canonicalProducts = sanitized.canonicalProducts.map(sanitizeQuoteItemForPayload);
  }
  if (Array.isArray(sanitized.backOrderProducts)) {
    sanitized.backOrderProducts = sanitized.backOrderProducts.map(sanitizeQuoteItemForPayload);
  }
  if (Array.isArray(sanitized.backOrderItems)) {
    sanitized.backOrderItems = sanitized.backOrderItems.map(sanitizeQuoteItemForPayload);
  }
  if (Array.isArray(sanitized.DocumentLines)) {
    sanitized.DocumentLines = sanitized.DocumentLines.map(sanitizeQuoteItemForPayload);
  }

  if (typeof sanitized.totals === "string" && sanitized.totals.trim().startsWith("{")) {
    try {
      const parsedTotals = JSON.parse(sanitized.totals);
      if (isPlainObject(parsedTotals)) {
        sanitized.totals = parsedTotals;
      }
    } catch (_) {}
  }

  const hasPrimaryLines = hasProducts || (Array.isArray(sanitized.items) && sanitized.items.length > 0);

  if (isPlainObject(sanitized.totals)) {
    const cleanTotals = copySafeObject(sanitized.totals);

    if (cleanTotals.client && typeof cleanTotals.client === "object") {
      cleanTotals.client = sanitizeQuoteClientForPayload(cleanTotals.client);
    }
    if (Array.isArray(cleanTotals.normalizedProducts)) {
      cleanTotals.normalizedProducts = cleanTotals.normalizedProducts.map(sanitizeQuoteItemForPayload);
    }
    if (Array.isArray(cleanTotals.backOrderProducts)) {
      cleanTotals.backOrderProducts = cleanTotals.backOrderProducts.map(sanitizeQuoteItemForPayload);
    }
    if (Array.isArray(cleanTotals.backOrderItems)) {
      cleanTotals.backOrderItems = cleanTotals.backOrderItems.map(sanitizeQuoteItemForPayload);
    }

    const hasNormalizedInTotals =
      Array.isArray(cleanTotals.normalizedProducts) && cleanTotals.normalizedProducts.length > 0;

    if (hasPrimaryLines || (mode === "quote" && hasNormalizedInTotals)) {
      delete cleanTotals.products;
      delete cleanTotals.inStockProducts;
    } else {
      if (Array.isArray(cleanTotals.products)) {
        cleanTotals.products = cleanTotals.products.map(sanitizeQuoteItemForPayload);
      }
      if (Array.isArray(cleanTotals.inStockProducts)) {
        cleanTotals.inStockProducts = cleanTotals.inStockProducts.map(sanitizeQuoteItemForPayload);
      }
    }

    sanitized.totals = cleanTotals;
  }

  return sanitized;
}

function decodeBasicHtmlEntities(text) {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function stripAllHtmlTagsCleanly(fragment) {
  let clean = String(fragment || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  clean = decodeBasicHtmlEntities(clean);

  // Volver a limpiar por si el servidor devolvió etiquetas codificadas (&lt;script&gt;...&lt;/script&gt;)
  return clean
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/?[a-z!][^>]*>?/gi, " ");
}

function extractTextFromHtmlError(htmlStr) {
  const rawWithoutScripts = String(htmlStr || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");

  const preMatch = rawWithoutScripts.match(/<pre\b[^>]*>([\s\S]*?)<\/pre>/i);
  if (preMatch && preMatch[1]) {
    const preClean = stripAllHtmlTagsCleanly(preMatch[1]);
    const firstLine = preClean
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .find((line) => line && !/^at\s+/i.test(line));
    if (firstLine) return firstLine;
  }

  const headingMatch = rawWithoutScripts.match(/<(?:h[1-6]|title)\b[^>]*>([\s\S]*?)<\/(?:h[1-6]|title)>/i);
  if (headingMatch && headingMatch[1]) {
    const headingClean = stripAllHtmlTagsCleanly(headingMatch[1])
      .replace(/\s+/g, " ")
      .trim();
    if (headingClean && headingClean.toLowerCase() !== "error") {
      return headingClean;
    }
  }

  const stripped = stripAllHtmlTagsCleanly(rawWithoutScripts);

  return (
    stripped
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .find((line) => line && !/^at\s+/i.test(line) && line.toLowerCase() !== "error") || ""
  );
}

/**
 * Extrae un mensaje legible de errores Axios / SAP / Express / Proxy,
 * evitando mostrar documentos HTML crudos (como PayloadTooLargeError) en los toasts.
 */
export function formatApiErrorMessage(err, fallbackMsg = "Error al comunicarse con el servidor") {
  if (!err) return fallbackMsg;

  const status = err?.response?.status ?? err?.status;
  const data = err?.response?.data;
  const code = data?.code || err?.code;

  let candidate = null;
  if (typeof err === "string") {
    candidate = err;
  } else {
    candidate =
      data?.error?.message?.value ||
      (typeof data?.error?.message === "string" ? data.error.message : null) ||
      (typeof data?.message === "string" ? data.message : null) ||
      (typeof data?.error === "string" ? data.error : null) ||
      (typeof data === "string" ? data : null) ||
      (typeof err?.message === "string" ? err.message : null);

    if (!candidate && data?.error?.message && typeof data.error.message === "object") {
      candidate = data.error.message.value || JSON.stringify(data.error.message);
    } else if (!candidate && isPlainObject(data)) {
      candidate = data.detail || data.msg || null;
    }
  }

  const rawText = typeof candidate === "string" ? candidate.trim() : "";

  if (rawText && (HTML_DOC_REGEX.test(rawText) || HTML_TAG_MARKER_REGEX.test(rawText))) {
    const extracted = extractTextFromHtmlError(rawText);
    const isPayloadTooLarge =
      status === 413 ||
      code === "PAYLOAD_TOO_LARGE" ||
      /PayloadTooLargeError|request entity too large|entity too large|413\b/i.test(extracted || rawText);

    if (isPayloadTooLarge) {
      return extracted
        ? `La solicitud excede el tamaño máximo permitido por el servidor (${extracted}). Recargue e intente nuevamente.`
        : "La solicitud excede el tamaño máximo permitido por el servidor (413).";
    }
    if (extracted) {
      return extracted.length > 280 ? `${extracted.slice(0, 277)}...` : extracted;
    }
    return status === 413
      ? "La solicitud excede el tamaño máximo permitido por el servidor (413)."
      : fallbackMsg;
  }

  if (status === 413 || code === "PAYLOAD_TOO_LARGE") {
    if (rawText && !/^Request failed with status code 413$/i.test(rawText)) {
      return rawText;
    }
    return "La solicitud excede el tamaño máximo permitido por el servidor (413).";
  }

  return rawText || fallbackMsg;
}
