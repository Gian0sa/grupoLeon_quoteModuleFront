import { useQuery } from "@tanstack/react-query";
import { 
  getTopProducts, 
  getPromotions, 
  getHistory, 
  getQuotesSellers,
  getQuotesSellersAdmin,
  getExchangeRate,
  getDashboardMotives,
  getOrdersCancelated,
  getTopCanceledProducts,
  getTopSelledProducts
} from "../../services/dashboardService";
import { 
  adaptTopProducts, 
  adaptPromotions, 
  adaptHistory
} from "../../adapters/dashboardAdapter";

import {
  getNotifications,
  getNotificationById,
} from "../../services/notificationService";
import { getPushStats, getAnnouncementMetaMap } from "../../../../shared/services/pushNotificationService";

// Limpieza de claves antiguas de cache local si existieran
try {
  localStorage.removeItem("antigravity_dashboard_summary_cache");
} catch (e) {
  // Ignore
}

// ✅ Hook para Top Products
export const useTopProducts = () => {
  return useQuery({
    queryKey: ['topProducts'],
    queryFn: async () => {
      const data = await getTopProducts();
      return adaptTopProducts(data);
    },
  });
};

// ✅ Hook para Promotions
export const usePromotions = () => {
  return useQuery({
    queryKey: ['promotions'],
    queryFn: async () => {
      const data = await getPromotions();
      return adaptPromotions(data);
    },
  });
};

// ✅ Hook para History
export const useHistory = () => {
  return useQuery({
    queryKey: ['history'],
    queryFn: async () => {
      const data = await getHistory();
      return adaptHistory(data);
    },
  });
};

// ✅ Hook para Quotes by Seller (V3) - Consulta directa a backend con caché ligera de 1 min
export const useQuotesSellers = ({ slpCode, yearFrom, monthFrom, monthTo }, options = {}) => {
  const { enabled: enabledOption = true, ...restOptions } = options;
  return useQuery({
    queryKey: ['quotesSellers', slpCode, yearFrom, monthFrom, monthTo],
    queryFn: () => getQuotesSellers({ slpCode, yearFrom, monthFrom, monthTo }),
    enabled:
      !!enabledOption &&
      slpCode != null && yearFrom != null && monthFrom != null && monthTo != null,
    staleTime: 60 * 1000, // 1 minuto de datos frescos sin saturar peticiones
    refetchOnWindowFocus: false,
    ...restOptions,
  });
};

// ✅ Hook para Quotes by Seller (Admin) (V3) - Consulta directa a backend con caché ligera de 1 min
export const useQuotesSellersAdmin = ({ slpCode, yearFrom, monthFrom, monthTo }, options = {}) => {
  const { enabled: enabledOption = true, ...restOptions } = options;
  return useQuery({
    queryKey: ['quotesSellersAdmin', slpCode, yearFrom, monthFrom, monthTo],
    queryFn: () => getQuotesSellersAdmin({ slpCode, yearFrom, monthFrom, monthTo }),
    enabled:
      !!enabledOption &&
      slpCode != null && yearFrom != null && monthFrom != null && monthTo != null,
    staleTime: 60 * 1000, // 1 minuto de datos frescos sin saturar peticiones
    refetchOnWindowFocus: false,
    ...restOptions,
  });
};

// ✅ Obtener todas las notificaciones / comunicados globales
export const useNotifications = () => {
  return useQuery({
    queryKey: ["systemAnnouncements"],
    queryFn: getNotifications,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
  });
};

// ✅ Estadísticas de dispositivos suscritos a Web Push (solo Admin)
export const usePushStats = (enabled = true) => {
  return useQuery({
    queryKey: ["pushStats"],
    queryFn: getPushStats,
    enabled,
    staleTime: 20 * 1000,
    retry: false,
  });
};

// ✅ Metadatos de audiencia de comunicados (para filtrar Dashboard/Campanita por rol)
export const useAnnouncementMeta = () => {
  return useQuery({
    queryKey: ["announcementMeta"],
    queryFn: getAnnouncementMetaMap,
    staleTime: 30 * 1000,
    retry: false,
  });
};

// ✅ Obtener una notificación por ID
export const useNotificationById = (id) => {
  return useQuery({
    queryKey: ["notification", id],
    queryFn: () => getNotificationById(id),
    enabled: !!id,
  });
};

// ✅ Obtener tipo de cambio en tiempo real desde SAP (respetando options.enabled para no consultar en rutas que no lo muestran)
export const useExchangeRate = ({ currency, date } = {}, options = {}) => {
    const isExplicitlyEnabled = options?.enabled !== undefined ? Boolean(options.enabled) : true;
    return useQuery({
        queryKey: ['exchangeRate', currency, date],
        queryFn: () => getExchangeRate({ currency, date }),
        enabled: Boolean(currency && date) && isExplicitlyEnabled,
        staleTime: 60 * 1000,
        refetchOnMount: isExplicitlyEnabled ? "always" : false,
        refetchOnWindowFocus: isExplicitlyEnabled,
        refetchOnReconnect: isExplicitlyEnabled,
    });
};

// ✅ Motivos de anulación
export const useDashboardMotives = ({ yearFrom, monthFrom, monthTo, slpCode } = {}) => {
  return useQuery({
    queryKey: ['dashboardMotives', yearFrom, monthFrom, monthTo, slpCode],
    queryFn: () => getDashboardMotives({ yearFrom, monthFrom, monthTo, slpCode }),
    enabled: yearFrom != null && monthFrom != null && monthTo != null,
  });
};

// ✅ Pedidos cancelados
export const useOrdersCancelated = ({ yearFrom, monthFrom, monthTo, slpCode } = {}) => {
  return useQuery({
    queryKey: ['ordersCancelated', yearFrom, monthFrom, monthTo, slpCode],
    queryFn: () => getOrdersCancelated({ yearFrom, monthFrom, monthTo, slpCode }),
    enabled: yearFrom != null && monthFrom != null && monthTo != null,
  });
};

// ✅ Top productos cancelados
export const useTopCanceledProducts = ({ yearFrom, monthFrom, monthTo, slpCode } = {}) => {
  return useQuery({
    queryKey: ['topCanceledProducts', yearFrom, monthFrom, monthTo, slpCode],
    queryFn: () => getTopCanceledProducts({ yearFrom, monthFrom, monthTo, slpCode }),
    enabled: yearFrom != null && monthFrom != null && monthTo != null,
  });
};
export const useTopCanceled = useTopCanceledProducts;

// ✅ Top productos vendidos
export const useTopSelledProducts = ({ yearFrom, monthFrom, monthTo, slpCode } = {}) => {
  const normalizedSlpCode = Number(slpCode) || 0;
  return useQuery({
    queryKey: ['topSelledProducts', yearFrom, monthFrom, monthTo, normalizedSlpCode],
    queryFn: () => getTopSelledProducts({ yearFrom, monthFrom, monthTo, slpCode: normalizedSlpCode }),
    enabled: yearFrom != null && monthFrom != null && monthTo != null,
    staleTime: 5 * 60 * 1000, // 5 minutos de caché para evitar consultas masivas repetitivas
    refetchOnWindowFocus: false,
  });
};
export const useTopSelled = useTopSelledProducts;