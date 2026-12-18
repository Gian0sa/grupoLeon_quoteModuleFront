import { axiosInstance } from "../../../shared/lib/axiosInstance";

export const fetchClientByCode = async (code) => {
  const response = await axiosInstance.get(`/quoteModule/clients/${code}`);
  return response.data;
}

export const fetchClientByName = async (name) => {
  const response = await axiosInstance.get(`/quoteModule/clients/name/${name}`);
  return response.data;
}

export const fetchDeliveryPoints = async (id) => {
  const response = await axiosInstance.get(`/quoteModule/clients/${id}/delivery-points`);
  return response.data;
}

export const createClient = async (client) => {
  const response = await axiosInstance.post(`/quoteModule/clients`, client);
  return response.data;
}

export const addClientContact = async (cardCode, contactData) => {
  const response = await axiosInstance.post(
    `/quoteModule/clients/${encodeURIComponent(cardCode)}/contacts`,
    contactData
  );
  return response.data;
}

export const fetchSapStates = async () => {
  try {
    const response = await axiosInstance.get(`/quoteModule/clients/states`);
    return response.data || [];
  } catch (err) {
    console.warn("⚠️ No se pudieron obtener departamentos desde SAP:", err.message);
    return [];
  }
}

/**
 * Obtiene el catálogo completo de Ubigeos (Departamentos, Provincias, Distritos y GLN)
 * directamente desde la tabla oficial @VS_CE13 + OCST de SAP Business One.
 */
export const fetchSapUbigeoCatalog = async () => {
  const response = await axiosInstance.get(`/quoteModule/clients/ubigeos`);
  return response.data;
}


export const checkClientExists = async (documentNumber) => {
  const cleanDoc = String(documentNumber || "").trim().replace(/\D/g, "");
  if (!cleanDoc) return { exists: false, client: null };
  const response = await axiosInstance.get(`/quoteModule/clients/check-exists/${cleanDoc}`);
  return response.data;
};

export const consultSunatRuc = async (ruc) => {
  const cleanRuc = String(ruc || "").trim().replace(/\D/g, "");
  if (!cleanRuc || cleanRuc.length !== 11) return null;
  const response = await axiosInstance.get(`/quoteModule/clients/sunat/ruc/${cleanRuc}`);
  return response.data;
};

/**
 * Consulta DNI vía RENIEC / SUNAT RUC 10
 */
export const consultSunatDni = async (dni) => {
  const cleanDni = String(dni || "").trim().replace(/\D/g, "");
  if (!cleanDni || cleanDni.length !== 8) return null;

  try {
    const response = await axiosInstance.get(`/quoteModule/clients/sunat/dni/${cleanDni}`);
    return response.data;
  } catch (err) {
    console.warn(`[DNI] Error en consulta para DNI ${cleanDni}:`, err.message);
    return {
      success: false,
      message: err?.response?.data?.message || "No se pudo consultar el DNI. Puedes ingresar los datos manualmente.",
    };
  }
};

export const updateClient = async (client) => {
  const response = await axiosInstance.put(`/quoteModule/clients/${client.id}`, client);
  return response.data;
}

export const fetchClientProductHistory = async (params = {}) => {
    const clientQuery = typeof params === 'string' ? params : (params?.clientQuery || params?.code || params?.CardCode || "");
    const slpCode = typeof params === 'object' ? (params?.slpCode || "") : "";
    if (!clientQuery) return [];
    try {
        const encodedEndpoint = `/reportModule/historyClient?clientQuery=${encodeURIComponent(clientQuery)}&slpCode=${slpCode}`;
        const response = await axiosInstance.get(encodedEndpoint);
        return response.data || [];
    } catch (err) {
        console.warn("ℹ️ No se pudo obtener el historial del cliente:", err.message);
        return [];
    }
}

export const fetchClientProductHistoryAdmin = async (params = {}) => {
    const clientQuery = typeof params === 'string' ? params : (params?.clientQuery || params?.code || params?.CardCode || "");
    if (!clientQuery) return [];
    try {
        const encodedEndpoint = `/reportModule/historyClientAdmin?clientQuery=${encodeURIComponent(clientQuery)}`;
        const response = await axiosInstance.get(encodedEndpoint);
        return response.data || [];
    } catch (err) {
        console.warn("ℹ️ No se pudo obtener el historial admin del cliente:", err.message);
        return [];
    }
}

export const fetchClientHistoryDates = async ({
    clientQuery,
    page = 1,
    pageSize = 10,
    search = "",
    refresh = false,
} = {}) => {
    const cleanQuery = String(clientQuery || "").trim();
    if (!cleanQuery) {
        return {
            client: null,
            dates: [],
            pagination: {
                page: 1,
                pageSize,
                totalDates: 0,
                totalInvoices: 0,
                totalPages: 0,
            },
        };
    }

    const cleanSearch = String(search || "").trim();
    const params = {
        clientQuery: cleanQuery,
        page,
        pageSize,
        ...(cleanSearch ? { search: cleanSearch } : {}),
        ...(refresh ? { refresh: "true" } : {}),
    };

    const response = await axiosInstance.get(`/reportModule/historyClientAdmin/dates`, { params });
    return response.data;
};

export const fetchClientHistoryDateProducts = async ({
    cardCode,
    date,
    docEntries = [],
} = {}) => {
    const cleanCardCode = String(cardCode || "").trim();
    const cleanDate = String(date || "").trim();
    if (!cleanCardCode || !cleanDate) {
        return {
            cardCode: cleanCardCode,
            date: cleanDate,
            products: [],
            totalProducts: 0,
            totalQuantity: 0,
        };
    }

    const cleanDocEntries = Array.isArray(docEntries)
        ? docEntries.map((entry) => String(entry).trim()).filter(Boolean)
        : [];

    const params = {
        cardCode: cleanCardCode,
        date: cleanDate,
        ...(cleanDocEntries.length ? { docEntries: cleanDocEntries.join(",") } : {}),
    };

    const response = await axiosInstance.get(`/reportModule/historyClientAdmin/date-products`, { params });
    return response.data;
};

export const fetchPriceListByItemCodes = async ({ itemCodes }) => {
    if (!itemCodes || (Array.isArray(itemCodes) && itemCodes.length === 0)) {
        throw new Error('itemCodes es requerido');
    }

    const itemCodesCsv = Array.isArray(itemCodes)
        ? itemCodes.join(',')
        : itemCodes;
    
    const encodedItemCodes = encodeURIComponent(itemCodesCsv);

    const endpoint = `/reportModule/priceListByItemCodes?itemCodes=${encodedItemCodes}`;

    const response = await axiosInstance.get(endpoint);
    return response.data;
};

export const fetchPurchaseOrdersImportacion = async (page = 1, pageSize = 20) => {
    const endpoint = `/reportModule/purchaseOrdersImportacion`;

    console.log(`Fetching Purchase Orders - Page: ${page}, PageSize: ${pageSize}`);

    const response = await axiosInstance.get(endpoint, {
        params: {
            page,
            pageSize
        }
    });
    
    return response.data;
};

export const fetchPurchaseOrderDetail = async (docEntry) => {
    const endpoint = `/reportModule/purchaseOrdersImportacion/${docEntry}`;

    console.log(`Fetching Purchase Order Detail - DocEntry: ${docEntry}`);

    const response = await axiosInstance.get(endpoint);
    return response.data;
};

export const fetchNewClients = async ({ vendorCode, username }) => {
    const response = await axiosInstance.get(`/reportModule/new-clients`, {
        params: { vendorCode, username }
    });
    return response.data;
};

export const searchNewClients = async (searchTerm) => {
    if (!searchTerm || typeof searchTerm !== "string" || !searchTerm.trim()) {
        return [];
    }
    const response = await axiosInstance.get(`/reportModule/new-clients`, {
        params: { search: searchTerm.trim(), all: "true" }
    });
    return response.data || [];
};

export const updateNewClient = async ({ id, ...clientData }) => {
    const response = await axiosInstance.put(`/reportModule/new-clients/${id}`, clientData);
    return response.data;
};

/**
 * Obtiene la ficha completa en vivo de un Socio de Negocio desde SAP B1
 * junto con sus solicitudes de actualización pendientes e historial reciente.
 */
export const fetchClientSapProfile = async (cardCode) => {
    const cleanCode = String(cardCode || "").trim();
    if (!cleanCode) {
        throw new Error("El código de cliente (CardCode) es obligatorio.");
    }
    const response = await axiosInstance.get(
        `/quoteModule/clients/${encodeURIComponent(cleanCode)}/profile`
    );
    return response.data;
};

/**
 * Crea una solicitud de actualización de cliente/contacto (o aplica directamente
 * en SAP si el usuario tiene rol aprobador y envía applyImmediately: true).
 */
export const createClientUpdateRequest = async (cardCode, payload) => {
    const cleanCode = String(cardCode || "").trim();
    if (!cleanCode) {
        throw new Error("El código de cliente (CardCode) es obligatorio.");
    }
    const response = await axiosInstance.post(
        `/quoteModule/clients/${encodeURIComponent(cleanCode)}/update-requests`,
        payload
    );
    return response.data;
};

/**
 * Lista las solicitudes de actualización de clientes (cola de aprobación / mis solicitudes).
 */
export const fetchClientUpdateRequests = async ({ status, cardCode } = {}) => {
    const params = {};
    if (status && String(status).toUpperCase() !== "TODAS") {
        params.status = String(status).toUpperCase();
    }
    if (cardCode && String(cardCode).trim()) {
        params.cardCode = String(cardCode).trim();
    }
    const response = await axiosInstance.get(`/quoteModule/clients/update-requests`, { params });
    return response.data;
};

/**
 * Aprueba una solicitud pendiente y la sincroniza contra SAP B1 Service Layer.
 */
export const approveClientUpdateRequest = async (id, reviewComment = "") => {
    const response = await axiosInstance.post(
        `/quoteModule/clients/update-requests/${encodeURIComponent(id)}/approve`,
        { reviewComment: String(reviewComment || "").trim() }
    );
    return response.data;
};

/**
 * Rechaza una solicitud pendiente con comentario obligatorio.
 */
export const rejectClientUpdateRequest = async (id, reviewComment) => {
    const response = await axiosInstance.post(
        `/quoteModule/clients/update-requests/${encodeURIComponent(id)}/reject`,
        { reviewComment: String(reviewComment || "").trim() }
    );
    return response.data;
};
