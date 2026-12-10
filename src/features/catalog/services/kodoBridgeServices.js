import { axiosInstance } from "../../../shared/lib/axiosInstance";

export const getKodoHealth = async () => {
  const { data } = await axiosInstance.get("/catalogModule/kodo/health");
  return data;
};

export const getKodoSuggestions = async (q) => {
  const clean = String(q || "").trim();
  if (clean.length < 2) return { success: true, items: [] };
  const { data } = await axiosInstance.get("/catalogModule/kodo/sugerencias", {
    params: { q: clean },
  });
  return data;
};

export const searchKodoByCode = async ({ q, onlyActive = false, withStock = true }) => {
  const clean = String(q || "").trim();
  if (!clean) return { success: true, total: 0, inStockCount: 0, productos: [] };
  const { data } = await axiosInstance.get("/catalogModule/kodo/buscar", {
    params: {
      q: clean,
      onlyActive: onlyActive ? "1" : "0",
      withStock: withStock ? "1" : "0",
    },
  });
  return data;
};

export const getKodoAlternatives = async ({
  code = "",
  sigla = "",
  marca = "",
  itemName = "",
  catalogoId = "",
}) => {
  const params = { code, sigla, marca, itemName };
  if (catalogoId) params.catalogoId = catalogoId;
  const { data } = await axiosInstance.get("/catalogModule/kodo/alternatives", {
    params,
  });
  return data;
};

export const getKodoProductDetail = async (catalogoId) => {
  const encoded = encodeURIComponent(String(catalogoId || ""));
  const { data } = await axiosInstance.get(`/catalogModule/kodo/producto/${encoded}`);
  return data;
};

export const getKodoVehicleBrands = async () => {
  const { data } = await axiosInstance.get("/catalogModule/kodo/vehiculos/marcas");
  return data;
};

export const getKodoVehicleVisual = async ({ make = "", model = "" }) => {
  const cleanMake = String(make || "").trim();
  if (!cleanMake) return null;
  const { data } = await axiosInstance.get("/catalogModule/kodo/vehiculos/visual", {
    params: {
      make: cleanMake,
      model: String(model || "").trim(),
    },
  });
  return data;
};

export const getKodoVehicleModels = async (make) => {
  const clean = String(make || "").trim();
  if (!clean) return { success: true, modelos: [] };
  const { data } = await axiosInstance.get("/catalogModule/kodo/vehiculos/modelos", {
    params: { make: clean },
  });
  return data;
};

export const searchKodoByVehicle = async ({ make = "", model = "", year = "", motor = "", withStock = true }) => {
  const params = {
    make: String(make || "").trim(),
    model: String(model || "").trim(),
    year: String(year || "").trim(),
    withStock: withStock ? "1" : "0",
  };
  const cleanMotor = String(motor || "").trim();
  if (cleanMotor) params.motor = cleanMotor;
  const { data } = await axiosInstance.get("/catalogModule/kodo/vehiculos/buscar", {
    params,
  });
  return data;
};

export const getKodoDimensionFacets = async ({
  cat = "",
  alt = "",
  od = "",
  id = "",
  largo = "",
  ancho = "",
  rosca = "",
  tol = 2,
} = {}) => {
  const params = { tol: String(tol ?? 2) };
  if (cat) params.cat = cat;
  if (alt) params.alt = alt;
  if (od) params.od = od;
  if (id) params.id = id;
  if (largo) params.largo = largo;
  if (ancho) params.ancho = ancho;
  if (rosca) params.rosca = rosca;

  const { data } = await axiosInstance.get("/catalogModule/kodo/medidas/facets", {
    params,
    timeout: 30000,
  });
  return data;
};

export const searchKodoByDimensions = async ({
  cat = "",
  alt = "",
  od = "",
  id = "",
  largo = "",
  ancho = "",
  rosca = "",
  tol = 2,
  withStock = true,
}) => {
  const params = {
    tol: String(tol ?? 2),
    withStock: withStock ? "1" : "0",
  };
  if (cat) params.cat = cat;
  if (alt) params.alt = alt;
  if (od) params.od = od;
  if (id) params.id = id;
  if (largo) params.largo = largo;
  if (ancho) params.ancho = ancho;
  if (rosca) params.rosca = rosca;

  const { data } = await axiosInstance.get("/catalogModule/kodo/medidas", {
    params,
    timeout: 35000,
  });
  return data;
};

export const searchKodoKits = async ({ q = "", offset = 0 }) => {
  const { data } = await axiosInstance.get("/catalogModule/kodo/kits", {
    params: { q: String(q || "").trim(), offset },
  });
  return data;
};

export const lookupKodoPlate = async (placa, { skipExternalProvider = false } = {}) => {
  const clean = String(placa || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const { data } = await axiosInstance.get(`/catalogModule/kodo/placa/${encodeURIComponent(clean)}`, {
    params: skipExternalProvider ? { skipExternalProvider: "true" } : undefined,
    timeout: 65000,
  });
  return data;
};

export const ocrKodoPlateDocument = async (file) => {
  const formData = new FormData();
  formData.append("image", file);
  const { data } = await axiosInstance.post("/catalogModule/kodo/placa/ocr", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 30000,
  });
  return data;
};

export const linkKodoPlateMapping = async ({ placa, marca, modelo = "", anio = "", motor = "", combustible = "" }) => {
  const { data } = await axiosInstance.post("/catalogModule/kodo/placa/vincular", {
    placa,
    marca,
    modelo,
    anio,
    motor,
    combustible,
  });
  return data;
};

export const linkSunarpPlateModel = async ({ placa, marca, modelo }) => {
  const { data } = await axiosInstance.post("/catalogModule/kodo/placa/sunarp-model", {
    placa,
    marca,
    modelo,
  });
  return data;
};

/**
 * Convierte un sapMatch (devuelto por el puente Kodo+SAP) al formato exacto que consume useQuoteStore.addProduct
 */
export const buildQuoteItemFromSapMatch = (sapMatch, fallbackQty = 1, kodoFallback = null) => {
  if (!sapMatch) return null;
  const raw = sapMatch.rawSapProduct || {};
  const itemCode = String(sapMatch.itemCode || raw.ITEM_CODE || "").trim();
  if (!itemCode) return null;

  const precioLista = Number(sapMatch.precioLista ?? raw.PRECIO_LISTA ?? 0);
  const descuentoPct = Number(sapMatch.descuentoPct ?? raw.DESCUENTO_PCT ?? 0);
  const stockDisponible = Number(sapMatch.stockDisponible ?? raw.STOCK_DISPONIBLE ?? 0);
  const promoConIgv = sapMatch.promoPriceConIgv ? Number(sapMatch.promoPriceConIgv) : null;
  const itemName =
    sapMatch.itemName ||
    raw.ITEM_NAME ||
    kodoFallback?.descripcion ||
    `${sapMatch.marca || kodoFallback?.marca || ""} ${sapMatch.sigla || kodoFallback?.codigo || itemCode}`.trim();

  return {
    id: itemCode,
    code: itemCode,
    productCode: itemCode,
    itemCode,
    name: itemName,
    productName: itemName,
    description: itemName,
    ItemName: itemName,
    ItemDescription: itemName,
    sigla: sapMatch.sigla || raw.SIGLA || kodoFallback?.codigo || "",
    marca: sapMatch.marca || raw.MARCA || kodoFallback?.marca || "",
    price: precioLista,
    unitPrice: precioLista,
    discount: descuentoPct,
    sapDiscount: descuentoPct,
    baseListDiscount: descuentoPct,
    lineDiscount: 0,
    ...(promoConIgv && promoConIgv > 0
      ? {
          customPriceConIGV: promoConIgv,
          U_US_PROMO: promoConIgv,
        }
      : {}),
    quantity: Math.max(1, Number(fallbackQty) || 1),
    stock: stockDisponible,
    stockChecked: true,
    isAgotado: stockDisponible <= 0,
    whsCode: "014",
    raw,
  };
};
