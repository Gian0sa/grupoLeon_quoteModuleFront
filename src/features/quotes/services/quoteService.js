import { axiosInstance } from "../../../shared/lib/axiosInstance"
import { useAuthStore } from "../../auth/stores/useAuthStore"
import axios from "axios"
import { sanitizeQuotePayloadForApi, formatApiErrorMessage } from "../utils/quotePayloadSanitizer"

export const getQuotes = async (filters = {}) => {
    try {
        const response = await axiosInstance.get('/quoteModule/quotes', { params: filters });
        return response.data;
    } catch (err) {
        console.warn("ℹ️ Aviso al consultar cotizaciones del servidor:", err?.message || err);
        return filters.paginate ? { quotes: [], total: 0 } : [];
    }
};

export const getQuote = getQuotes;

export const getNextDocNumber = async () => {
    try {
        const response = await axiosInstance.get('/quoteModule/quotes/next-number');
        return response.data?.docNumber || null;
    } catch (err) {
        console.error("Error obteniendo el correlativo de cotización:", err);
        return null;
    }
};

export const getQuoteById = async (id) => {
    if (!id) return null;
    try {
        const response = await axiosInstance.get(`/quoteModule/quotes/${id}`);
        return response.data;
    } catch (error) {
        if (error?.response?.status === 404) {
            return null;
        }
        console.warn("No se pudo obtener la cotización del servidor:", error.message);
        return null;
    }
};

export const createQuote = async (quote) => {
    try {
        const outboundPayload = sanitizeQuotePayloadForApi(quote, { mode: "quote" });
        const response = await axiosInstance.post('/quoteModule/quotes', outboundPayload);
        return response.data;
    } catch (err) {
        const currentSt = String(quote?.approvalStatus || quote?.state || quote?.status || "").toUpperCase();
        const isSubmitted = currentSt === "ENVIADO" || currentSt === "PENDIENTE_APROBACION" || currentSt === "PENDIENTE";
        console.error("❌ Error persistiendo cotización en backend MySQL:", err.message);

        try {
          const localQuotes = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
          const docId = quote.docNumber || quote.id || `LOCAL-${Date.now()}`;
          const normalized = { ...quote, id: docId, docNumber: docId, isLocalFallback: true };
          const quoteRuc = String(quote.clientRuc || quote.clientDocument || quote.client?.LicTradNum || "").replace(/\D/g, "");
          const quoteTotal = Number(quote.totals?.grandTotalUSD || quote.grandTotalUSD || 0);

          const existsIdx = localQuotes.findIndex(q => {
            return String(q.id || q.docNumber) === String(docId);
          });
          if (existsIdx >= 0) {
            localQuotes[existsIdx] = normalized;
          } else {
            localQuotes.unshift(normalized);
          }
          localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(localQuotes.slice(0, 80)));
        } catch (e) {}

        if (isSubmitted) {
          throw new Error(formatApiErrorMessage(err, "Error al conectar con el servidor central para registrar la cotización"));
        }
        return quote;
    }
};

export const createSapQuotation = async (quoteData) => {
    const outboundPayload = sanitizeQuotePayloadForApi(quoteData, { mode: "sapOrder" });
    const response = await axiosInstance.post('/quoteModule/quotes/sap/create', outboundPayload);
    return response.data;
};

export const createSapOrder = async (quoteData) => {
    const outboundPayload = sanitizeQuotePayloadForApi(quoteData, { mode: "sapOrder" });
    const response = await axiosInstance.post('/quoteModule/quotes/sap/order', outboundPayload);
    return response.data;
};

export const updateQuote = async (quoteOrId, maybePatch = null) => {
    const isIdArg = typeof quoteOrId === "string" || typeof quoteOrId === "number";
    const isValidPatch = Boolean(maybePatch) && typeof maybePatch === "object" && !Array.isArray(maybePatch);
    const isIdAndPatch = isIdArg && isValidPatch;

    if (isIdArg && !isValidPatch) {
        throw new Error("Datos de actualización de cotización inválidos.");
    }
    if (!isIdAndPatch && (!quoteOrId || typeof quoteOrId !== "object" || Array.isArray(quoteOrId))) {
        throw new Error("Cotización inválida para actualizar.");
    }

    const quote = isIdAndPatch ? { id: quoteOrId, ...maybePatch } : quoteOrId;
    const docId = isIdAndPatch ? quoteOrId : (quote?.docNumber || quote?.id);

    if (
        docId === undefined ||
        docId === null ||
        String(docId).trim() === "" ||
        String(docId) === "undefined" ||
        String(docId) === "null"
    ) {
        throw new Error("Identificador de cotización requerido para actualizar.");
    }

    try {
        const outboundPayload = sanitizeQuotePayloadForApi(quote, { mode: "quote" });
        const response = await axiosInstance.put(`/quoteModule/quotes/${docId}`, outboundPayload);
        return response.data;
    } catch (err) {
        if (err?.response && (err.response.status === undefined || err.response.status >= 400)) {
            throw err;
        }
        console.warn("ℹ️ Actualización guardada en almacenamiento local seguro.", err?.message);
        try {
          const localQuotes = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
          const existsIdx = localQuotes.findIndex(q => String(q.id || q.docNumber) === String(docId));
          if (existsIdx >= 0) {
            localQuotes[existsIdx] = { ...localQuotes[existsIdx], ...quote };
            localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(localQuotes));
          }
        } catch (e) {}
        return quote;
    }
};

export const deleteQuote = async (id, isHard = false) => {
    try {
        const response = await axiosInstance.delete(`/quoteModule/quotes/${id}`, {
            params: { hard: isHard }
        });
        return response.data;
    } catch (err) {
        console.error("❌ Error eliminando cotización en servidor:", err?.response?.status, err?.response?.data || err?.message);
        throw err;
    }
};

export const getNotifications = async (targetRole, targetUsername) => {
    try {
        const response = await axiosInstance.get('/quoteModule/notifications', {
            params: { targetRole, targetUsername }
        });
        return response.data || [];
    } catch (err) {
        // Silently catch unauthenticated/network errors to prevent console spamming
        return [];
    }
};

export const markNotificationAsRead = async (id, quoteId) => {
    try {
        const response = await axiosInstance.post(`/quoteModule/notifications/${id || 0}/read`, { quoteId });
        return response.data;
    } catch (err) {
        console.error("Error marking notification read:", err);
        return null;
    }
};

export const deleteNotification = async (id, quoteId) => {
    try {
        const response = await axiosInstance.delete(`/quoteModule/notifications/${id || 0}`, {
            params: { quoteId }
        });
        return response.data;
    } catch (err) {
        console.error("Error deleting notification:", err);
        return { success: false };
    }
};

export const clearNotifications = async (targetRole, targetUsername) => {
    try {
        const response = await axiosInstance.post('/quoteModule/notifications/clear', {
            targetRole,
            targetUsername
        });
        return response.data;
    } catch (err) {
        console.error("Error clearing notifications:", err);
        return { success: false };
    }
};

import { SAP_TRANSPORTS_CATALOG } from "../constants/sapTransportsCatalog";

export const getTransports = async () => {
    try {
        const response = await axiosInstance.get(`/quoteModule/clients/transports`);
        const list = response.data || [];
        if (Array.isArray(list) && list.length > 0) {
            return list;
        }
        return SAP_TRANSPORTS_CATALOG;
    } catch (err) {
        console.warn("Uso de catálogo completo SAP integrado (293 transportistas):", err?.message);
        return SAP_TRANSPORTS_CATALOG;
    }
};

export const getPaymentType = async () => {
    try {
        const response = await axiosInstance.get(`/quoteModule/clients/payment-terms`);
        const list = response.data?.value || response.data || [];
        if (Array.isArray(list) && list.length > 0) {
            return list.map(item => ({
                GroupNum: item.GroupNum ?? item.GroupNumber ?? item.value,
                GroupNumber: item.GroupNumber ?? item.GroupNum ?? item.value,
                PymntGroup: item.PymntGroup || item.PaymentTermsGroupName || item.label || "",
                PaymentTermsGroupName: item.PaymentTermsGroupName || item.PymntGroup || item.label || ""
            }));
        }
        return [];
    } catch (err) {
        console.warn("⚠️ Aviso al obtener condiciones de pago de SAP:", err?.message);
        return [];
    }
};

export const getDeliveryForms = async () => {
    try {
        const response = await axiosInstance.get(`/quoteModule/clients/delivery-forms`);
        return response.data || [];
    } catch (err) {
        console.warn("⚠️ Aviso al consultar formas de despacho de SAP:", err?.message);
        return [];
    }
};

export const getWarehouses = async () => {
    try {
        const response = await axiosInstance.get(`/quoteModule/clients/warehouses`);
        return response.data || [];
    } catch (err) {
        console.warn("⚠️ Aviso obteniendo almacenes de SAP:", err?.message);
        return [];
    }
};

export const getIgvRate = async () => {
    try {
        const response = await axiosInstance.get(`/quoteModule/igv`);
        return response.data;
    } catch (err) {
        return { rate: 0.18 };
    }
};

export const uploadImage = async (file) => {
    const formData = new FormData();
    formData.append("image", file);
  
    const token = useAuthStore.getState().token;
  
    const response = await axios.post(
      `${import.meta.env.VITE_API_URL}/quoteModule/images`,
      formData,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
  
    return response.data;
  };
  
  export const deleteImage = async (imagePath) => {
    const response = await axiosInstance.delete(`/quoteModule/images`, {
      data: { imagePath },
    });
    return response.data;
  };

export const getSapRelationshipMap = async (docNum) => {
  if (!docNum) return null;
  const cleanNum = String(docNum).replace(/\D/g, "");
  if (!cleanNum) return null;
  try {
    const response = await axiosInstance.get(`/quoteModule/quotes/sap/relationship-map/${cleanNum}`);
    return response.data?.data || null;
  } catch (err) {
    console.warn("⚠️ Aviso al obtener mapa de relaciones SAP:", err.message);
    return null;
  }
};

export const getSapStatusService = async () => {
  try {
    const response = await axiosInstance.get('/quoteModule/sap-status');
    return response.data;
  } catch (err) {
    console.warn("⚠️ [SAP Status] No se pudo obtener ambiente SAP:", err?.message);
    return { success: false, companyDB: "SBO", environment: "PRUEBAS", isProd: false };
  }
};

const sapWarmupLastTriggeredByUser = new Map();
const SAP_WARMUP_CLIENT_THROTTLE_MS = 10 * 60 * 1000;

export const warmUpUserSapSession = async (userKey = "default") => {
  const normalizedKey = String(userKey || "default").trim().toLowerCase() || "default";
  const now = Date.now();
  const lastTriggeredAt = sapWarmupLastTriggeredByUser.get(normalizedKey) || 0;
  if (now - lastTriggeredAt < SAP_WARMUP_CLIENT_THROTTLE_MS) {
    return { skipped: true, throttled: true };
  }
  sapWarmupLastTriggeredByUser.set(normalizedKey, now);
  try {
    const response = await axiosInstance.post('/quoteModule/quotes/sap/warmup');
    return response.data;
  } catch (err) {
    // No bloquear la UI si el warm-up de respaldo falla; se reintentará al siguiente ingreso tras limpiar throttle si fue red
    sapWarmupLastTriggeredByUser.delete(normalizedKey);
    return { success: false, error: err?.message };
  }
};

  