import { io } from "socket.io-client";
import { getDeviceDetails } from "../../features/admin/services/presenceService";
import { axiosInstance } from "./axiosInstance";

const resolveSocketUrl = () => {
  if (import.meta.env.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL.replace(/\/$/, "");
  }
  const apiUrl = import.meta.env.VITE_API_URL || "";
  if (apiUrl.startsWith("http")) {
    try {
      const parsed = new URL(apiUrl);
      // Si apunta al servidor remoto o dominio público, conectar al mismo origin
      if (!parsed.hostname.includes("localhost") && !parsed.hostname.includes("127.0.0.1")) {
        return parsed.origin;
      }
    } catch (e) {
      console.warn("Error parseando VITE_API_URL:", e.message);
    }
  }
  return "http://localhost:3002";
};

const SOCKET_URL = resolveSocketUrl();
const isLocal = SOCKET_URL.includes("localhost") || SOCKET_URL.includes("127.0.0.1");
const SOCKET_PATH = import.meta.env.VITE_WS_PATH || (isLocal ? "/socket.io" : "/api/socket.io");

const PUBLIC_SHARED_ROUTE_PREFIXES = [
  "/c/",
  "/cotizacion/",
  "/s/",
  "/statement/",
  "/estado-cuenta/",
];

const isPublicSharedRoute = () => {
  if (typeof window === "undefined") return false;
  const normalized = String(window.location?.pathname || "").trim().toLowerCase();
  return PUBLIC_SHARED_ROUTE_PREFIXES.some((prefix) => normalized.startsWith(prefix));
};

const hasActiveLocalSession = () => {
  try {
    if (typeof localStorage === "undefined") return false;
    const rawUser = localStorage.getItem("userId");
    return Boolean(
      rawUser &&
      rawUser !== "null" &&
      rawUser !== "undefined" &&
      !Number.isNaN(Number(rawUser)) &&
      Number(rawUser) > 0
    );
  } catch {
    return false;
  }
};

export const getCurrentSocketAuth = () => {
  try {
    const rawUser = localStorage.getItem("userId");
    const validUserId =
      rawUser && rawUser !== "null" && rawUser !== "undefined" && Number(rawUser) > 0
        ? Number(rawUser)
        : null;
    const username = localStorage.getItem("username");
    const endpoints = JSON.parse(localStorage.getItem("endpoints") || "[]");
    const salesEmployeeCode = localStorage.getItem("salesEmployeeCode");
    const device = typeof window !== "undefined" ? getDeviceDetails() : null;
    return {
      userId: validUserId,
      username: username || null,
      permissions: endpoints,
      salesEmployeeCode: salesEmployeeCode ? Number(salesEmployeeCode) : null,
      device,
    };
  } catch {
    return {};
  }
};

const isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;

let isRefreshingSocketAuth = false;
let hasAttemptedSocketRefresh = false;

export const socket = io(SOCKET_URL, {
  path: SOCKET_PATH,
  transports: ["websocket", "polling"],
  upgrade: true,
  autoConnect: isOnline() && hasActiveLocalSession() && !isPublicSharedRoute(),
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 2500,
  reconnectionDelayMax: 10000,
  withCredentials: true,
  auth: (cb) => {
    cb(getCurrentSocketAuth());
  },
});

export const updateSocketAuth = () => {
  try {
    const authData = getCurrentSocketAuth();
    socket.auth = authData;

    // Si NO hay sesión autenticada (ej. en Login o tras logout) o está en enlace público compartido, desconectar
    if (!authData.userId || isPublicSharedRoute()) {
      hasAttemptedSocketRefresh = false;
      if (socket.connected) {
        socket.disconnect();
      }
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      // Si el dispositivo está sin conexión, no forzar conexión
      return;
    }

    hasAttemptedSocketRefresh = false;
    if (socket.connected) {
      const page = typeof window !== "undefined" ? window.location.pathname : "/";
      socket.emit("presence:identify", {
        user: authData,
        device: authData.device,
        page,
        timestamp: Date.now(),
      });
    } else {
      socket.connect();
    }
  } catch (e) {
    console.warn("⚠️ [WS] Error actualizando auth de socket:", e);
  }
};

socket.on("connect", () => {
  hasAttemptedSocketRefresh = false;
  console.log("⚡ [WS] Conectado en tiempo real con Socket.io a:", SOCKET_URL);
  const currentAuth = getCurrentSocketAuth();
  if (currentAuth.userId) {
    const page = typeof window !== "undefined" ? window.location.pathname : "/";
    socket.emit("presence:identify", {
      user: currentAuth,
      device: currentAuth.device,
      page,
      timestamp: Date.now(),
    });
  }
});

socket.on("disconnect", (reason) => {
  console.log("🔌 [WS] Desconectado de Socket.io:", reason);
});

socket.on("connect_error", async (err) => {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    // Si estamos sin conexión a internet, pausar intentos para evitar spam de ERR_INTERNET_DISCONNECTED
    socket.disconnect();
    return;
  }

  if (!hasActiveLocalSession() || isPublicSharedRoute()) {
    socket.disconnect();
    return;
  }

  const errMsg = String(err?.message || "");
  const errStatus = Number(err?.description ?? err?.context?.status ?? err?.data?.status ?? 0);
  const isSocketAuthError =
    errStatus === 401 ||
    errMsg.includes("AUTH_REQUIRED") ||
    /jwt/i.test(errMsg) ||
    /Unauthorized/i.test(errMsg) ||
    (!hasAttemptedSocketRefresh && /xhr poll error|websocket error/i.test(errMsg));

  if (isSocketAuthError) {
    if (!isRefreshingSocketAuth && !hasAttemptedSocketRefresh) {
      isRefreshingSocketAuth = true;
      hasAttemptedSocketRefresh = true;
      try {
        await axiosInstance.post("/authModule/refresh-token", {}, { withCredentials: true });
        if (hasActiveLocalSession() && !isPublicSharedRoute()) {
          socket.auth = getCurrentSocketAuth();
          socket.connect();
        }
      } catch (refreshErr) {
        console.warn("⚠️ [WS] No se pudo refrescar cookie de sesión para Socket.io:", refreshErr?.message);
        socket.disconnect();
      } finally {
        isRefreshingSocketAuth = false;
      }
      return;
    }

    if (hasAttemptedSocketRefresh && !isRefreshingSocketAuth) {
      socket.disconnect();
    }
    return;
  }

  console.warn("⚠️ [WS] Reconectando Socket.io en tiempo real...", errMsg);
});

// 🌐 Ciclo de vida Offline / Online en el navegador
if (typeof window !== "undefined") {
  window.addEventListener("offline", () => {
    console.log("📶 [WS] Sin conexión a internet. Pausando Socket.io para preservar batería y ancho de banda.");
    socket.disconnect();
  });

  window.addEventListener("online", () => {
    if (hasActiveLocalSession() && !isPublicSharedRoute()) {
      console.log("📶 [WS] Conexión a internet restablecida. Reconectando Socket.io en tiempo real...");
      updateSocketAuth();
    }
  });

  window.addEventListener("beforeunload", () => {
    try {
      socket.disconnect();
    } catch (_) {}
  });
}

