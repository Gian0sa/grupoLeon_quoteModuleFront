import { useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchClientByCode, fetchDeliveryPoints , fetchClientByName , fetchClientProductHistory , fetchClientProductHistoryAdmin , fetchClientHistoryDates , fetchClientHistoryDateProducts , fetchPriceListByItemCodes , fetchPurchaseOrdersImportacion , fetchPurchaseOrderDetail, fetchNewClients, searchNewClients, updateNewClient} from "../../services/clientService";

export function useClientQueries(code) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["client", code],
    queryFn: () => fetchClientByCode(code),
    enabled: !!code,
    refetchOnWindowFocus: false,
    staleTime: 2 * 60 * 1000,
  });

  return {
    data,
    isLoading,
    error,
    refetch,
  };
}

export function useClientQueriesByName(name) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["clientByName", name],
    queryFn: () => fetchClientByName(name),
    enabled: !!name,
    refetchOnWindowFocus: false,
    staleTime: 30 * 1000,
    gcTime: 2 * 60 * 1000,
  });

  return {
    data,
    isLoading,
    error,
    refetch,
  };
}

export function useClientPointsDelivery(id){
  const { data , isLoading , error } = useQuery({
    queryKey: ["deliveryPoints" , id],
    queryFn: () => fetchDeliveryPoints(id),
    enabled: !!id,
  });
  return{
    dataDeliveryPoints: data,
    isLoadingDeliveryPoints: isLoading,
    errorDeliveryPoints: error,
  }
}

export function useClientProductHistory(clientQuery, slpCode) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["clientHistory", clientQuery, slpCode],
    queryFn: () => fetchClientProductHistory({ clientQuery, slpCode }),
    enabled: !!clientQuery,
    refetchOnWindowFocus: false,
    retry: 1,
    retryDelay: 1000,
    staleTime: 5 * 60 * 1000,
  });

  return {
    dataProductHistory: data,
    isLoadingProductHistory: isLoading,
    errorProductHistory: error,
    refetchProductHistory: refetch,
  };
}

export function useClientProductHistoryAdmin(clientQuery) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["clientHistory", clientQuery],
    queryFn: () => fetchClientProductHistoryAdmin({ clientQuery }),
    enabled: !!clientQuery,
    refetchOnWindowFocus: false,
    retry: 1,
    retryDelay: 1000,
    staleTime: 5 * 60 * 1000,
  });

  return {
    dataProductHistory: data,
    isLoadingProductHistory: isLoading,
    errorProductHistory: error,
    refetchProductHistory: refetch,
  };
}

export function usePriceListByItemCodes(itemCodes) {
  const itemCodesKey = Array.isArray(itemCodes)
    ? itemCodes.join(',')
    : itemCodes;

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['priceListByItems', itemCodesKey],
    queryFn: () =>
      fetchPriceListByItemCodes({ itemCodes }),
    enabled: !!itemCodesKey && itemCodesKey.length > 0,
    refetchOnWindowFocus: false,
    retry: 1,
    retryDelay: 1000,
    staleTime: 5 * 60 * 1000,
  });

  return {
    dataPriceList: data,
    isLoadingPriceList: isLoading,
    errorPriceList: error,
    refetchPriceList: refetch,
  };
}

export function usePurchaseOrdersImportacion() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['purchaseOrdersImportacion'],
    queryFn: () => fetchPurchaseOrdersImportacion(1, 20),
    enabled: true,
    refetchOnWindowFocus: false,
    retry: 1,
    retryDelay: 1000,
    staleTime: 5 * 60 * 1000,
  });

  return {
    dataPurchaseOrdersImportacion: data,
    isLoadingPurchaseOrdersImportacion: isLoading,
    errorPurchaseOrdersImportacion: error,
    refetchPurchaseOrdersImportacion: refetch,
  };
}

export function usePurchaseOrderDetail(docEntry) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['purchaseOrderDetail', docEntry],
    queryFn: () => fetchPurchaseOrderDetail(docEntry),
    enabled: !!docEntry,
    refetchOnWindowFocus: false,
    retry: 1,
    retryDelay: 1000,
    staleTime: 5 * 60 * 1000,
  });

  return {
    dataPurchaseOrderDetail: data,
    isLoadingPurchaseOrderDetail: isLoading,
    errorPurchaseOrderDetail: error,
    refetchPurchaseOrderDetail: refetch,
  };
}

export function useNewClientsQuery(vendorCode, username) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["newClients", vendorCode, username],
    queryFn: () => fetchNewClients({ vendorCode, username }),
    refetchOnWindowFocus: false,
  });

  return {
    dataNewClients: data || [],
    isLoadingNewClients: isLoading,
    errorNewClients: error,
    refetchNewClients: refetch,
  };
}

export function useSearchNewClientsQuery(searchTerm) {
  const cleanTerm = searchTerm && typeof searchTerm === "string" ? searchTerm.trim() : "";
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["searchNewClients", cleanTerm],
    queryFn: () => searchNewClients(cleanTerm),
    enabled: !!cleanTerm,
    refetchOnWindowFocus: false,
    staleTime: 30 * 1000,
  });

  return {
    dataNewClients: data || [],
    isLoadingNewClients: isLoading,
    errorNewClients: error,
    refetchNewClients: refetch,
  };
}

export function useUpdateNewClientMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateNewClient,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["newClients"] });
    },
  });
}

export function useClientHistoryDates({
  clientQuery,
  page = 1,
  pageSize = 10,
  search = "",
} = {}) {
  const queryClient = useQueryClient();
  const forceRefreshRef = useRef(false);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["clientHistoryDates", clientQuery, page, pageSize, search],
    queryFn: () => {
      const shouldRefresh = forceRefreshRef.current;
      forceRefreshRef.current = false;
      return fetchClientHistoryDates({
        clientQuery,
        page,
        pageSize,
        search,
        refresh: shouldRefresh,
      });
    },
    enabled: !!clientQuery,
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey?.[1] === clientQuery ? previousData : undefined,
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const refresh = async () => {
    if (!clientQuery) return;
    forceRefreshRef.current = true;
    await refetch();
    queryClient.invalidateQueries({
      queryKey: ["clientHistoryDates", clientQuery],
      refetchType: "none",
    });
    await queryClient.invalidateQueries({
      queryKey: ["clientHistoryDateProducts"],
    });
  };

  return {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
    refresh,
  };
}

export function useClientHistoryDateProducts({
  cardCode,
  date,
  docEntries = [],
  enabled = false,
} = {}) {
  const docEntriesKey = Array.isArray(docEntries)
    ? [...docEntries]
        .map((e) => Number(e))
        .filter((e) => Number.isFinite(e) && e > 0)
        .sort((a, b) => a - b)
        .join(",")
    : "";

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["clientHistoryDateProducts", cardCode, date, docEntriesKey],
    queryFn: () =>
      fetchClientHistoryDateProducts({
        cardCode,
        date,
        docEntries,
      }),
    enabled: Boolean(enabled && cardCode && date),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  return {
    data,
    isLoading,
    isFetching,
    error,
    refetch,
  };
}

export function useClientCommercialStatus(sapCode, { enabled = true } = {}) {
  const cleanCode = String(sapCode || "").trim();
  const isTemp = cleanCode.toUpperCase().startsWith("CL-TEMP");

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["clientCommercialStatus", cleanCode],
    queryFn: () =>
      fetchClientHistoryDates({
        clientQuery: cleanCode,
        page: 1,
        pageSize: 1,
      }),
    enabled: Boolean(enabled && cleanCode && !isTemp),
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
    select: (res) => res?.commercialStatus || null,
  });

  return {
    commercialStatus: data || null,
    isLoading,
    isFetching,
    error,
  };
}


