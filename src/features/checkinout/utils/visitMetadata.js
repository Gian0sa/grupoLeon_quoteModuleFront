export const MIN_VALID_VISIT_SECONDS = 300;
export const INACTIVE_MONTHS_THRESHOLD = 6;
export const AUTO_CLOSE_CREATED_BY = "Sistema (Cierre Automático)";
export const AUTO_CLOSE_OUTCOME = "CIERRE_AUTOMATICO";
export const AUTO_CLOSE_HOUR_PERU = 19;
export const AUTO_CLOSE_MINUTE_PERU = 30;

export const VISIT_PURPOSE_OPTIONS = [
  {
    value: "VENTAS",
    label: "Ventas",
    shortLabel: "Ventas",
    description: "Toma de pedido, cotización o gestión comercial",
    colorScheme: "green",
    accentHex: "#15803d",
    softBg: "green.50",
    borderColor: "green.400",
  },
  {
    value: "COBRANZAS",
    label: "Cobranzas",
    shortLabel: "Cobranzas",
    description: "Cobro, recojo de pago o seguimiento de deuda",
    colorScheme: "blue",
    accentHex: "#1d4ed8",
    softBg: "blue.50",
    borderColor: "blue.400",
  },
];

const LEGACY_PURPOSE_OPTIONS = [
  {
    value: "VENTAS_Y_COBRANZAS",
    label: "Ventas y Cobranzas",
    shortLabel: "Ventas y Cobranzas",
    description: "Gestión comercial y cobranza en la misma visita",
    colorScheme: "teal",
    accentHex: "#0f766e",
    softBg: "teal.50",
    borderColor: "teal.400",
  },
];

export const VISIT_OUTCOME_OPTIONS = [
  {
    value: "CONCRETADO_VENTA",
    label: "Concretado con venta",
    shortLabel: "Concretado",
    description: "Se cerró pedido o cotización en esta visita",
    colorScheme: "green",
    accentHex: "#15803d",
    softBg: "green.50",
    borderColor: "green.400",
  },
  {
    value: "GESTION_COBRANZA",
    label: "Gestión de cobranza",
    shortLabel: "Cobranza",
    description: "Se gestionó cobro, pago o compromiso de pago",
    colorScheme: "blue",
    accentHex: "#1d4ed8",
    softBg: "blue.50",
    borderColor: "blue.400",
  },
  {
    value: "NO_CONCRETADO",
    label: "No concretado / Seguimiento",
    shortLabel: "Sin venta",
    description: "Cliente visitado sin venta por el momento",
    colorScheme: "orange",
    accentHex: "#c2410c",
    softBg: "orange.50",
    borderColor: "orange.400",
  },
  {
    value: "PROSPECTO_SIN_FACTURAR",
    label: "Prospecto sin facturar",
    shortLabel: "Prospecto",
    description: "Cliente nuevo o sin facturación en evaluación",
    colorScheme: "purple",
    accentHex: "#7e22ce",
    softBg: "purple.50",
    borderColor: "purple.400",
  },
];

export const CLIENT_SEGMENT_META = {
  ACTIVO: {
    code: "ACTIVO",
    label: "Cliente activo",
    shortLabel: "Activo",
    colorScheme: "green",
    softBg: "green.50",
    borderColor: "green.200",
    textColor: "green.800",
  },
  INACTIVO_6M: {
    code: "INACTIVO_6M",
    label: "Inactivo (+6 meses sin comprar)",
    shortLabel: "+6m sin comprar",
    colorScheme: "orange",
    softBg: "orange.50",
    borderColor: "orange.300",
    textColor: "orange.900",
  },
  PROSPECTO: {
    code: "PROSPECTO",
    label: "Prospecto sin facturar",
    shortLabel: "Prospecto",
    colorScheme: "purple",
    softBg: "purple.50",
    borderColor: "purple.300",
    textColor: "purple.900",
  },
};

const PURPOSE_MAP = new Map(
  [...VISIT_PURPOSE_OPTIONS, ...LEGACY_PURPOSE_OPTIONS].map((opt) => [opt.value, opt])
);
const OUTCOME_MAP = new Map([
  ...VISIT_OUTCOME_OPTIONS.map((opt) => [opt.value, opt]),
  [
    AUTO_CLOSE_OUTCOME,
    {
      value: AUTO_CLOSE_OUTCOME,
      label: "No cerró · Cierre automático (7:30 PM)",
      shortLabel: "Auto 7:30 PM",
      description: "El sistema cerró la visita automáticamente a las 7:30 PM por falta de Check-Out",
      colorScheme: "red",
      accentHex: "#dc2626",
      softBg: "red.50",
      borderColor: "red.400",
    },
  ],
]);

export function isAutoClosedVisit(outLog) {
  if (!outLog) return false;
  if (outLog.createdBy === AUTO_CLOSE_CREATED_BY) return true;
  if (outLog.visitOutcome === AUTO_CLOSE_OUTCOME) return true;
  if (typeof outLog.uuid === "string" && outLog.uuid.startsWith("auto-close-")) return true;
  return false;
}

export function isApproachingAutoClosePeru(nowMs = Date.now()) {
  const peruDate = new Date(nowMs - 5 * 60 * 60 * 1000);
  const hour = peruDate.getUTCHours();
  const minute = peruDate.getUTCMinutes();
  // Ventana de aviso preventivo: 7:00 PM a 7:29 PM hora Perú
  return hour === 19 && minute >= 0 && minute < 30;
}

function parseSafeDateValue(input) {
  if (!input) return null;
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? null : input;
  if (typeof input === "number") {
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const str = String(input).trim();
  if (!str) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(str) ? str.replace(" ", "T") : str;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function getVisitPurposeMeta(code) {
  if (!code) return null;
  const key = String(code).trim().toUpperCase();
  return PURPOSE_MAP.get(key === "AMBOS" ? "VENTAS_Y_COBRANZAS" : key) || null;
}

export function getVisitOutcomeMeta(code) {
  if (!code) return null;
  const key = String(code).trim().toUpperCase();
  return OUTCOME_MAP.get(key) || null;
}

export function getClientSegmentMeta(code) {
  if (!code) return null;
  const key = String(code).trim().toUpperCase();
  return CLIENT_SEGMENT_META[key] || null;
}

export function getElapsedSecondsSince(startIso, nowMs = Date.now()) {
  const startDate = parseSafeDateValue(startIso);
  if (!startDate) return 0;
  return Math.max(0, Math.floor((nowMs - startDate.getTime()) / 1000));
}

export function isShortVisitDuration(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(Number(seconds))) {
    return false;
  }
  return Number(seconds) < MIN_VALID_VISIT_SECONDS;
}

export function buildLocalProspectStatus() {
  return {
    segment: "PROSPECTO",
    label: "Prospecto sin facturar",
    isInactive6Months: false,
    isProspect: true,
    hasBilled: false,
    lastPurchaseDate: null,
    daysSinceLastPurchase: null,
    monthsSinceLastPurchase: null,
    remainingDaysAfterMonths: null,
    elapsedLabel: "Sin facturación",
    totalInvoices: 0,
    totalDates: 0,
    message: "Prospecto sin facturar: este cliente aún no registra facturas en SAP.",
  };
}

function formatDateDmyFromIso(isoDate) {
  if (!isoDate) return "";
  const clean = String(isoDate).slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function buildCommercialStatusFromVisit(visit) {
  if (!visit) return null;
  const segment = visit.clientSegment ? String(visit.clientSegment).trim().toUpperCase() : null;
  if (!segment) return null;
  if (segment === "PROSPECTO") {
    return buildLocalProspectStatus();
  }

  const lastDateIso = visit.lastPurchaseDate ? String(visit.lastPurchaseDate).slice(0, 10) : null;
  const days =
    visit.daysSinceLastPurchase !== null && visit.daysSinceLastPurchase !== undefined
      ? Number(visit.daysSinceLastPurchase)
      : null;
  const approxMonths = days !== null && Number.isFinite(days) ? Math.floor(days / 30) : null;
  const isInactive6Months = segment === "INACTIVO_6M";
  const lastDateDmy = formatDateDmyFromIso(lastDateIso);

  if (isInactive6Months) {
    const elapsedText =
      approxMonths !== null && approxMonths >= 6
        ? `${approxMonths} meses`
        : days !== null
          ? `${days} días`
          : "más de 6 meses";
    return {
      segment: "INACTIVO_6M",
      label: "Inactivo (+6 meses sin comprar)",
      isInactive6Months: true,
      isProspect: false,
      hasBilled: true,
      lastPurchaseDate: lastDateIso,
      daysSinceLastPurchase: days,
      monthsSinceLastPurchase: approxMonths,
      remainingDaysAfterMonths: null,
      elapsedLabel: elapsedText,
      totalInvoices: 0,
      totalDates: 0,
      message: lastDateDmy
        ? `Cliente dejó de comprar hace ${elapsedText} · Última compra: ${lastDateDmy}`
        : `Cliente inactivo (+6 meses sin comprar)`,
    };
  }

  return {
    segment: "ACTIVO",
    label: "Cliente activo",
    isInactive6Months: false,
    isProspect: false,
    hasBilled: true,
    lastPurchaseDate: lastDateIso,
    daysSinceLastPurchase: days,
    monthsSinceLastPurchase: approxMonths,
    remainingDaysAfterMonths: null,
    elapsedLabel: days !== null ? `${days} días` : "Reciente",
    totalInvoices: 0,
    totalDates: 0,
    message: lastDateDmy
      ? `Última compra registrada el ${lastDateDmy}`
      : "Cliente activo",
  };
}
