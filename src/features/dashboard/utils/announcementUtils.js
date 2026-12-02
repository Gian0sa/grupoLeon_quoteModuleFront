/**
 * Utilidades compartidas para Comunicados y Alertas Globales (Push + Dashboard + Campanita)
 */

export const ANNOUNCEMENT_AUDIENCES = [
  { value: "ALL", label: "Todo el equipo", shortLabel: "Todos", iconKey: "globe", colorScheme: "green" },
  { value: "VENDEDORES", label: "Solo Vendedores", shortLabel: "Vendedores", iconKey: "briefcase", colorScheme: "blue" },
  { value: "FACTURACION", label: "Facturación y Supervisores", shortLabel: "Facturación", iconKey: "file", colorScheme: "purple" },
  { value: "ADMIN", label: "Gerencia y Administradores", shortLabel: "Gerencia", iconKey: "shield", colorScheme: "orange" },
];

export const ANNOUNCEMENT_TYPES = [
  {
    value: "info",
    label: "Informativo",
    shortLabel: "Info",
    iconKey: "info",
    colorScheme: "blue",
    accentHex: "#2563eb",
    bgHex: "#eff6ff",
    borderHex: "#bfdbfe",
  },
  {
    value: "warn",
    label: "Advertencia",
    shortLabel: "Aviso",
    iconKey: "warn",
    colorScheme: "orange",
    accentHex: "#d97706",
    bgHex: "#fffbeb",
    borderHex: "#fde68a",
  },
  {
    value: "alert",
    label: "Alerta Urgente",
    shortLabel: "Urgente",
    iconKey: "alert",
    colorScheme: "red",
    accentHex: "#dc2626",
    bgHex: "#fef2f2",
    borderHex: "#fecaca",
  },
];

export function getAudienceMeta(value) {
  const clean = String(value || "ALL").trim().toUpperCase();
  return ANNOUNCEMENT_AUDIENCES.find((a) => a.value === clean) || ANNOUNCEMENT_AUDIENCES[0];
}

export function getAnnouncementTypeMeta(value) {
  const clean = String(value || "info").trim().toLowerCase();
  return ANNOUNCEMENT_TYPES.find((t) => t.value === clean) || ANNOUNCEMENT_TYPES[0];
}

const DISMISSED_PREFIX = "grupoLeon_dismissed_announcements_";

export function getDismissedAnnouncementIds(username) {
  try {
    const cleanUser = String(username || "guest").trim().toLowerCase() || "guest";
    const raw = localStorage.getItem(`${DISMISSED_PREFIX}${cleanUser}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function dismissAnnouncementForUser(username, id) {
  if (!id) return [];
  try {
    const cleanUser = String(username || "guest").trim().toLowerCase() || "guest";
    const current = getDismissedAnnouncementIds(cleanUser);
    const next = Array.from(new Set([...current, String(id)])).slice(-150);
    localStorage.setItem(`${DISMISSED_PREFIX}${cleanUser}`, JSON.stringify(next));
    window.dispatchEvent(new Event("localAnnouncementsUpdated"));
    return next;
  } catch {
    return [];
  }
}

export function isAnnouncementForCurrentUser({ targetAudience = "ALL", targetUsername = null, role = "", username = "", isAdmin = false }) {
  const audience = String(targetAudience || "ALL").trim().toUpperCase();
  if (audience === "ALL") return true;

  const cleanMe = String(username || "").trim().toLowerCase();
  if (audience === "USER" && targetUsername) {
    return cleanMe && cleanMe === String(targetUsername).trim().toLowerCase();
  }

  const r = String(role || "").trim().toUpperCase();
  const isGerenciaOrAdmin =
    isAdmin &&
    (r === "ADMIN" || r === "ADMINISTRADOR" || r.startsWith("ADMIN") || r.includes("GERENC") || r.includes("SISTEM") || r === "MASTER");
  const isFacturacion =
    r === "FACTURACION" || r.includes("DIGIT") || r.includes("SUPERVIS") || r.includes("CREDIT") || r.includes("COBRAN") || isGerenciaOrAdmin;

  if (audience === "ADMIN") return Boolean(isGerenciaOrAdmin);
  if (audience === "FACTURACION") return Boolean(isFacturacion);
  if (audience === "VENDEDORES") return !isFacturacion;
  return true;
}

/**
 * Filtra comunicados vigentes (últimos 7 días) visibles para el usuario y no descartados personalmente
 */
export function filterVisibleAnnouncements({
  announcements = [],
  metaById = {},
  role = "",
  username = "",
  isAdmin = false,
  dismissedIds = [],
  maxAgeDays = 7,
}) {
  if (!Array.isArray(announcements) || announcements.length === 0) return [];
  const cutoffMs = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
  const dismissedSet = new Set((dismissedIds || []).map(String));

  return announcements
    .filter((item) => {
      if (!item || !item.id) return false;
      if (dismissedSet.has(String(item.id))) return false;
      const createdTime = item.createdAt ? new Date(item.createdAt).getTime() : Date.now();
      if (!isNaN(createdTime) && createdTime < cutoffMs) return false;

      const meta = metaById?.[String(item.id)] || {};
      const targetAudience = meta.targetAudience || item.targetAudience || "ALL";
      const targetUsername = meta.targetUsername || item.targetUsername || null;

      return isAnnouncementForCurrentUser({
        targetAudience,
        targetUsername,
        role,
        username,
        isAdmin,
      });
    })
    .map((item) => {
      const meta = metaById?.[String(item.id)] || {};
      return {
        ...item,
        targetAudience: meta.targetAudience || item.targetAudience || "ALL",
        deliveredCount: meta.deliveredCount ?? null,
        lastSentAt: meta.lastSentAt || null,
      };
    });
}
