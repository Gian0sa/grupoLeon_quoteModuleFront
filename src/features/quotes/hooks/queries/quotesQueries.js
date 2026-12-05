import {
    getQuote,
    getQuotes,
    getQuoteById,
    getTransports,
    getPaymentType,
    getDeliveryForms,
    getWarehouses,
    getNotifications,
    getSapStatusService,
} from "../../services/quoteService"
import { useQuery } from "@tanstack/react-query"

export const useSapStatus = (options = {}) => {
    return useQuery({
        queryKey: ["sapStatus"],
        queryFn: getSapStatusService,
        staleTime: 30000,
        refetchOnWindowFocus: true,
        ...options,
    });
};

export const useGetQuotes = (filters = {}) => {
    const { viewerUserId, viewerUsername, ...apiFilters } = filters || {};
    const query = useQuery({
        queryKey: ["quotes", apiFilters, viewerUserId || null, viewerUsername || null],
        queryFn: () => getQuotes(apiFilters),
        staleTime: 10000, // 10s de caché; Socket.io actualiza en tiempo real y refresca al volver a la pestaña
        refetchOnWindowFocus: true,
        placeholderData: (previousData) => previousData,
    })
    const safeData = Array.isArray(query.data) ? query.data : (query.data?.quotes || []);
    return { ...query, data: safeData, pagination: !Array.isArray(query.data) ? query.data : null, isLoading: query.isLoading, isFetching: query.isFetching, error: query.error }
}

export const useQuotes = useGetQuotes;

const EMPTY_NOTIFS = [];

export const useNotifications = (targetRole, targetUsername) => {
    const query = useQuery({
        queryKey: ["notifications", targetRole, targetUsername],
        queryFn: () => getNotifications(targetRole, targetUsername),
        staleTime: 5 * 1000,
        refetchOnMount: true,
        refetchOnWindowFocus: true,
    })
    return { ...query, data: query.data || EMPTY_NOTIFS, isLoading: query.isLoading, isFetching: query.isFetching, error: query.error }
}

export const useGetQuoteById = (id, { enabled = true } = {}) => {
    const { data, isLoading, error } = useQuery({
        queryKey: ["quoteById", id],
        queryFn:  () => getQuoteById(id),
        enabled: enabled && !!id,
        staleTime: 0,
        refetchOnMount: "always",
        retry: false,
    })
    return { data, isLoading, error }
}

export const useGetTransports = () => {
    const { data, isLoading, error } = useQuery({
        queryKey: ["transports"],
        queryFn: () => getTransports(),
    })
    return { dataTransports: data, isLoadingTransports: isLoading, errorTransports: error }
}

export const useGetPaymentType = () => {
    const { data, isLoading, error } = useQuery({
        queryKey: ["paymentType"],
        queryFn: () => getPaymentType(),
        select: (data) => {
            if (data && data.value) {
                return data.value;
            }
            return data || [];
        },
    })
    return { dataPaymentTypes: data, isLoadingPaymentTypes: isLoading, errorPaymentTypes: error }
}

export const useGetDeliveryForms = () => {
    const { data, isLoading, error } = useQuery({
        queryKey: ["deliveryForms"],
        queryFn: () => getDeliveryForms(),
    })
    return { dataDeliveryForms: data, isLoadingDeliveryForms: isLoading, errorDeliveryForms: error }
}

export const useGetWarehouses = () => {
    const { data, isLoading, error } = useQuery({
        queryKey: ["warehouses"],
        queryFn: () => getWarehouses(),
    })
    return { warehouses: data || [], isLoading, error };
};


export const useIgvRate = () => {
    return { igvRate: 0.18, isLoading: false };
};

import { fetchActivePromotions, getCachedPromotions } from "../../services/promotionService";
import { fetchClientSpecialPrices } from "../../services/clientService";

export const useClientSpecialPrices = (cardCode) => {
    const cleanCardCode = typeof cardCode === "string" ? cardCode.trim() : (cardCode ? String(cardCode).trim() : "");

    const query = useQuery({
        queryKey: ["clientSpecialPrices", cleanCardCode],
        queryFn: () => fetchClientSpecialPrices(cleanCardCode),
        enabled: Boolean(cleanCardCode),
        staleTime: 10 * 1000,
        retry: 1,
        refetchOnMount: "always",
        refetchOnWindowFocus: true,
    });

    return {
        data: query.data,
        specialPricesList: query.data?.list || [],
        specialPricesMap: query.data?.map || {},
        specialPricesCount: query.data?.count || (query.data?.list?.length || 0),
        isLoading: query.isLoading,
        isFetching: query.isFetching,
        error: query.error,
        refetch: query.refetch,
    };
};

export const useGetPromotions = () => {
    const { data, isLoading, isFetching, refetch } = useQuery({
        queryKey: ["productPromotions"],
        queryFn: () => fetchActivePromotions(false),
        initialData: getCachedPromotions,
        initialDataUpdatedAt: 0,
        staleTime: 5 * 1000,
        gcTime: 15 * 60 * 1000,
        refetchInterval: 60 * 1000,
        refetchOnMount: "always",
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
    });

    const list = data?.list || [];
    const activePromotions = data?.activeList || list.filter(p => {
        if (p.isExpired) return false;
        if (!p.validUntil) return true;
        const end = new Date(p.validUntil);
        if (isNaN(end.getTime())) return true;
        const endOfDay = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59, 999);
        return endOfDay.getTime() >= Date.now();
    });

    const expiredPromotions = data?.expiredList || list.filter(p => !activePromotions.includes(p));

    return {
        promotions: list,
        activePromotions,
        expiredPromotions,
        activeCount: activePromotions.length,
        expiredCount: expiredPromotions.length,
        promotionsMap: data?.map || {},
        promotionsSapDb: data?.sapCompanyDb || null,
        isLoading,
        isFetching,
        refetch,
    };
};
