import { useQuery, keepPreviousData } from "@tanstack/react-query";
import {
  getProducts,
  getFilterMetadata,
  getProductEquivalents,
  getProductApplications,
  getTraceEquivalence
} from "../../services/catalogServices";
import {
  getKodoAlternatives,
  searchKodoByCode,
  getKodoVehicleBrands,
  getKodoVehicleVisual,
  getKodoVehicleModels,
  searchKodoByVehicle,
  getKodoDimensionFacets,
  searchKodoByDimensions,
  getKodoProductDetail
} from "../../services/kodoBridgeServices";

export const useProducts = (page, limit, filters) => {
  return useQuery({
    queryKey: ["products", page, limit, filters],
    queryFn: () => getProducts(page, limit, filters),
  });
};

export const useFilterMetadata = () => {
  return useQuery({
    queryKey: ["filterMetadata"],
    queryFn: getFilterMetadata,
  });
};

export const useProductEquivalents = (slug, page, limit, tipoId, documentoOrigenId, searchCode, mode = 'deep') => {
  return useQuery({
    queryKey: ["productEquivalents", slug, page, limit, tipoId, documentoOrigenId, searchCode, mode],
    queryFn: () => getProductEquivalents(slug, page, limit, tipoId, documentoOrigenId, searchCode, mode),
    enabled: !!slug,
  });
};

export const useProductApplications = (slug, page, limit) => {
  return useQuery({
    queryKey: ["productApplications", slug, page, limit],
    queryFn: () => getProductApplications(slug, page, limit),
    enabled: !!slug,
  });
};

export const useTraceEquivalence = (slugA, slugB) => {
  return useQuery({
    queryKey: ["traceEquivalence", slugA, slugB],
    queryFn: () => getTraceEquivalence(slugA, slugB),
    enabled: !!slugA && !!slugB,
  });
};

// Stub for legacy form page
export const useProductById = () => {
  return useQuery({
    queryKey: ["productByIdStub"],
    queryFn: () => Promise.reject(new Error("Endpoint getById eliminado")),
    enabled: false
  });
};

// ===== PUENTE KODO EQUIVALENCIAS + STOCK SAP =====
const KODO_ALTERNATIVES_STALE_MS = 1000 * 60 * 5;
const KODO_GC_TIME_MS = 1000 * 60 * 15;

export const getKodoAlternativesQueryKey = ({
  code = "",
  sigla = "",
  marca = "",
  catalogoId = "",
} = {}) => ["kodoAlternatives", code, sigla, marca, catalogoId];

export const prefetchKodoAlternatives = (
  queryClient,
  { code = "", sigla = "", marca = "", itemName = "", catalogoId = "" } = {}
) => {
  const hasTarget = Boolean(String(sigla || code || catalogoId || "").trim());
  if (!queryClient || !hasTarget) return Promise.resolve();
  return queryClient.prefetchQuery({
    queryKey: getKodoAlternativesQueryKey({ code, sigla, marca, catalogoId }),
    queryFn: () => getKodoAlternatives({ code, sigla, marca, itemName, catalogoId }),
    staleTime: KODO_ALTERNATIVES_STALE_MS,
    gcTime: KODO_GC_TIME_MS,
  });
};

export const useKodoAlternatives = (
  { code = "", sigla = "", marca = "", itemName = "", catalogoId = "" } = {},
  enabled = false
) => {
  const hasTarget = Boolean(String(sigla || code || catalogoId || "").trim());
  return useQuery({
    queryKey: getKodoAlternativesQueryKey({ code, sigla, marca, catalogoId }),
    queryFn: () => getKodoAlternatives({ code, sigla, marca, itemName, catalogoId }),
    enabled: Boolean(enabled && hasTarget),
    staleTime: KODO_ALTERNATIVES_STALE_MS,
    gcTime: KODO_GC_TIME_MS,
    retry: 1,
  });
};

export const useKodoSearch = (q, { onlyActive = false, withStock = true } = {}, enabled = true) => {
  const clean = String(q || "").trim();
  return useQuery({
    queryKey: ["kodoSearch", clean, onlyActive, withStock],
    queryFn: () => searchKodoByCode({ q: clean, onlyActive, withStock }),
    enabled: Boolean(enabled && clean.length >= 2),
    staleTime: 1000 * 60 * 2,
    gcTime: KODO_GC_TIME_MS,
    retry: 1,
  });
};

export const useKodoVehicleBrands = () => {
  return useQuery({
    queryKey: ["kodoVehicleBrands"],
    queryFn: getKodoVehicleBrands,
    staleTime: 1000 * 60 * 30,
    retry: 1,
  });
};

export const useKodoVehicleVisual = (make, model, enabled = true) => {
  const cleanMake = String(make || "").trim();
  const cleanModel = String(model || "").trim();
  return useQuery({
    queryKey: ["kodoVehicleVisual", cleanMake.toUpperCase(), cleanModel.toUpperCase()],
    queryFn: () => getKodoVehicleVisual({ make: cleanMake, model: cleanModel }),
    enabled: Boolean(enabled && cleanMake.length >= 2),
    staleTime: 1000 * 60 * 30,
    retry: 1,
  });
};

export const useKodoVehicleModels = (make, enabled = true) => {
  const clean = String(make || "").trim();
  return useQuery({
    queryKey: ["kodoVehicleModels", clean],
    queryFn: () => getKodoVehicleModels(clean),
    enabled: Boolean(enabled && clean.length >= 2),
    staleTime: 1000 * 60 * 15,
    retry: 1,
  });
};

export const useKodoVehicleSearch = ({ make = "", model = "", year = "", motor = "", withStock = true } = {}, enabled = false) => {
  const hasMake = String(make || "").trim().length >= 2;
  return useQuery({
    queryKey: ["kodoVehicleSearch", make, model, year, motor, withStock],
    queryFn: () => searchKodoByVehicle({ make, model, year, motor, withStock }),
    enabled: Boolean(enabled && hasMake),
    staleTime: 1000 * 60 * 2,
    retry: 1,
  });
};

export const useKodoDimensionFacets = (params = {}, enabled = true) => {
  const cleanKey = {
    cat: String(params?.cat || "").trim(),
    alt: String(params?.alt || "").trim(),
    od: String(params?.od || "").trim(),
    id: String(params?.id || "").trim(),
    largo: String(params?.largo || "").trim(),
    ancho: String(params?.ancho || "").trim(),
    rosca: String(params?.rosca || "").trim(),
    tol: String(params?.tol ?? "2"),
  };
  return useQuery({
    queryKey: ["kodoDimensionFacets", cleanKey],
    queryFn: () => getKodoDimensionFacets(cleanKey),
    enabled: Boolean(enabled),
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 5,
    retry: 1,
  });
};

export const useKodoDimensionsSearch = (params = {}, enabled = false) => {
  const hasAnyDim = Boolean(
    params.cat || params.alt || params.od || params.id || params.largo || params.ancho || params.rosca
  );
  return useQuery({
    queryKey: ["kodoDimensionsSearch", params],
    queryFn: () => searchKodoByDimensions(params),
    enabled: Boolean(enabled && hasAnyDim),
    staleTime: 1000 * 60 * 2,
    retry: 1,
  });
};

export const useKodoProductDetail = (catalogoId, enabled = false) => {
  return useQuery({
    queryKey: ["kodoProductDetail", catalogoId],
    queryFn: () => getKodoProductDetail(catalogoId),
    enabled: Boolean(enabled && catalogoId),
    staleTime: 1000 * 60 * 5,
    retry: 1,
  });
};
