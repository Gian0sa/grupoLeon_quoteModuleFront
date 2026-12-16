import { useMemo, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchSapUbigeoCatalog } from "../services/clientService";
import {
  SAP_PERU_DEPARTMENTS,
  PERU_PROVINCES_BY_DEPT,
  UBIGEO_DISTRICTS,
  normalizeString,
} from "../../../shared/utils/ubigeoData";

const LS_CACHE_KEY = "sap_ubigeo_catalog_v1";
const LS_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// Alias comerciales/SUNAT frecuentes que apuntan al nombre oficial en @VS_CE13
const COMMON_DISTRICT_ALIASES = {
  SURCO: "SANTIAGO DE SURCO",
  SJL: "SAN JUAN DE LURIGANCHO",
  SJM: "SAN JUAN DE MIRAFLORES",
  VES: "VILLA EL SALVADOR",
  VMT: "VILLA MARIA DEL TRIUNFO",
  SMP: "SAN MARTIN DE PORRES",
  "ATE VITARTE": "ATE",
  VITARTE: "ATE",
  "CERCADO DE LIMA": "LIMA",
  "LIMA CERCADO": "LIMA",
  CERCADO: "LIMA",
  CHOSICA: "LURIGANCHO",
  "LURIGANCHO CHOSICA": "LURIGANCHO",
  "LURIGANCHO-CHOSICA": "LURIGANCHO",
  "MAGDALENA VIEJA": "PUEBLO LIBRE",
  MAGDALENA: "MAGDALENA DEL MAR",
  "CARMEN DE LA LEGUA": "CARMEN DE LA LEGUA REYNOSO",
  CUZCO: "CUSCO",
  MOLINA: "LA MOLINA",
  VICTORIA: "LA VICTORIA",
  OLIVOS: "LOS OLIVOS",
  AGUSTINO: "EL AGUSTINO",
};

function readLocalCachedCatalog() {
  try {
    const raw = localStorage.getItem(LS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      Array.isArray(parsed.items) &&
      parsed.items.length > 0 &&
      Date.now() - Number(parsed.savedAt || 0) < LS_CACHE_MAX_AGE_MS
    ) {
      return parsed;
    }
  } catch {
    // Ignorar errores de almacenamiento local
  }
  return null;
}

function saveLocalCachedCatalog(catalog) {
  try {
    if (catalog && Array.isArray(catalog.items) && catalog.items.length > 0) {
      localStorage.setItem(
        LS_CACHE_KEY,
        JSON.stringify({
          source: catalog.source || "SAP_VS_CE13",
          total: catalog.items.length,
          departments: catalog.departments || [],
          items: catalog.items,
          savedAt: Date.now(),
        })
      );
    }
  } catch {
    // Ignorar si quota excedida
  }
}

function buildFallbackItems() {
  return UBIGEO_DISTRICTS.map((d) => ({
    ubigeo: String(d.ubigeo || ""),
    departmentCode: String(d.ubigeo || "15").slice(0, 2),
    department: String(d.department || "").toUpperCase(),
    province: String(d.province || "").toUpperCase(),
    district: String(d.district || "").toUpperCase(),
  }));
}

/**
 * Hook compartido que consume la tabla oficial @VS_CE13 + OCST de SAP Business One
 * (vía GET /quoteModule/clients/ubigeos) con caché React Query + localStorage
 * y replica las búsquedas formateadas TQC.Provincia, TQC.Distrito y TQC.OCRD.Ubigeo.
 */
export function useSapUbigeoCatalog({ enabled = true } = {}) {
  const initialCached = useMemo(() => readLocalCachedCatalog(), []);

  const { data: queryData, isLoading, isFetching } = useQuery({
    queryKey: ["sapUbigeoCatalog"],
    queryFn: async () => {
      const res = await fetchSapUbigeoCatalog();
      if (res && Array.isArray(res.items) && res.items.length > 0) {
        saveLocalCachedCatalog(res);
      }
      return res;
    },
    enabled,
    staleTime: 6 * 60 * 60 * 1000,
    gcTime: 12 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
    initialData: initialCached || undefined,
    initialDataUpdatedAt: initialCached?.savedAt || undefined,
  });

  const catalogIndex = useMemo(() => {
    const hasSapItems = Array.isArray(queryData?.items) && queryData.items.length > 0;
    const source = hasSapItems ? (queryData.source || "SAP_VS_CE13") : "FALLBACK";
    const items = hasSapItems ? queryData.items : buildFallbackItems();

    const departments =
      Array.isArray(queryData?.departments) && queryData.departments.length > 0
        ? queryData.departments
        : SAP_PERU_DEPARTMENTS.map((d) => ({
            code: d.code,
            name: d.name,
            ce13Name: d.cleanName || normalizeString(d.name),
          }));

    const deptByCode = new Map();
    const deptCodeByNormName = new Map();
    for (const d of departments) {
      const code = String(d.code || "").trim().padStart(2, "0");
      const entry = {
        code,
        name: String(d.name || "").trim().toUpperCase(),
        ce13Name: String(d.ce13Name || normalizeString(d.name)).trim().toUpperCase(),
      };
      deptByCode.set(code, entry);
      deptCodeByNormName.set(normalizeString(entry.name), code);
      deptCodeByNormName.set(normalizeString(entry.ce13Name), code);
    }

    const provincesByDeptCode = new Map();
    const districtsByDeptProv = new Map();
    const districtsByDeptCode = new Map();
    const byUbigeo = new Map();

    for (const raw of items) {
      const ubigeo = String(raw.ubigeo || "").trim();
      const departmentCode = String(raw.departmentCode || ubigeo.slice(0, 2)).trim().padStart(2, "0");
      const deptEntry = deptByCode.get(departmentCode);
      const item = {
        ubigeo,
        departmentCode,
        department: deptEntry?.name || String(raw.department || "").trim().toUpperCase(),
        ce13Department: String(raw.department || deptEntry?.ce13Name || "").trim().toUpperCase(),
        province: String(raw.province || "").trim().toUpperCase(),
        district: String(raw.district || "").trim().toUpperCase(),
        normProvince: normalizeString(raw.province),
        normDistrict: normalizeString(raw.district),
      };

      if (ubigeo) byUbigeo.set(ubigeo, item);

      if (!provincesByDeptCode.has(departmentCode)) {
        provincesByDeptCode.set(departmentCode, new Set());
      }
      if (item.province) {
        provincesByDeptCode.get(departmentCode).add(item.province);
      }

      if (!districtsByDeptCode.has(departmentCode)) {
        districtsByDeptCode.set(departmentCode, []);
      }
      districtsByDeptCode.get(departmentCode).push(item);

      const dpKey = `${departmentCode}|${item.normProvince}`;
      if (!districtsByDeptProv.has(dpKey)) {
        districtsByDeptProv.set(dpKey, []);
      }
      districtsByDeptProv.get(dpKey).push(item);
    }

    const sortedProvincesByDeptCode = new Map();
    for (const [code, provSet] of provincesByDeptCode.entries()) {
      sortedProvincesByDeptCode.set(
        code,
        Array.from(provSet).sort((a, b) => a.localeCompare(b, "es"))
      );
    }

    for (const list of districtsByDeptProv.values()) {
      list.sort((a, b) => a.district.localeCompare(b.district, "es"));
    }
    for (const list of districtsByDeptCode.values()) {
      list.sort((a, b) => a.district.localeCompare(b.district, "es"));
    }

    return {
      source,
      isSapLoaded: hasSapItems,
      total: items.length,
      departments: Array.from(deptByCode.values()).sort((a, b) => a.code.localeCompare(b.code)),
      deptByCode,
      deptCodeByNormName,
      provincesByDeptCode: sortedProvincesByDeptCode,
      districtsByDeptProv,
      districtsByDeptCode,
      byUbigeo,
      allItems: Array.from(byUbigeo.values()),
    };
  }, [queryData]);

  const resolveDepartmentCode = useCallback(
    (codeOrName) => {
      if (!codeOrName) return "";
      const raw = String(codeOrName).trim();
      if (/^\d{1,2}$/.test(raw)) {
        const padded = raw.padStart(2, "0");
        return catalogIndex.deptByCode.has(padded) ? padded : "";
      }
      const norm = normalizeString(raw);
      if (catalogIndex.deptCodeByNormName.has(norm)) {
        return catalogIndex.deptCodeByNormName.get(norm);
      }
      for (const [nameKey, code] of catalogIndex.deptCodeByNormName.entries()) {
        if (norm.includes(nameKey) || nameKey.includes(norm)) {
          return code;
        }
      }
      return "";
    },
    [catalogIndex]
  );

  const getDepartmentByCode = useCallback(
    (code) => {
      const resolved = resolveDepartmentCode(code);
      return resolved ? catalogIndex.deptByCode.get(resolved) || null : null;
    },
    [catalogIndex, resolveDepartmentCode]
  );

  /** Replica exacta de TQC.Provincia: SELECT DISTINCT U_VS_PROVINCIA FROM @VS_CE13 WHERE LEFT(Name,2) = State */
  const getProvinces = useCallback(
    (deptCodeOrName) => {
      const code = resolveDepartmentCode(deptCodeOrName);
      if (!code) return [];
      const fromIndex = catalogIndex.provincesByDeptCode.get(code);
      if (fromIndex && fromIndex.length > 0) return fromIndex;
      const dept = catalogIndex.deptByCode.get(code);
      const fbKey = dept ? normalizeString(dept.ce13Name || dept.name) : "";
      for (const [k, provs] of Object.entries(PERU_PROVINCES_BY_DEPT)) {
        if (normalizeString(k) === fbKey) return provs;
      }
      return [];
    },
    [catalogIndex, resolveDepartmentCode]
  );

  /** Replica exacta de TQC.Distrito: SELECT DISTINCT U_VS_DISTRITO FROM @VS_CE13 WHERE LEFT(Name,2) = State AND U_VS_PROVINCIA = City */
  const getDistricts = useCallback(
    (deptCodeOrName, province) => {
      const code = resolveDepartmentCode(deptCodeOrName);
      if (!code) return [];
      const normProv = normalizeString(province);
      if (normProv) {
        return catalogIndex.districtsByDeptProv.get(`${code}|${normProv}`) || [];
      }
      return catalogIndex.districtsByDeptCode.get(code) || [];
    },
    [catalogIndex, resolveDepartmentCode]
  );

  const findByUbigeo = useCallback(
    (ubigeo) => {
      const clean = String(ubigeo || "").replace(/\D/g, "");
      if (clean.length !== 6) return null;
      return catalogIndex.byUbigeo.get(clean) || null;
    },
    [catalogIndex]
  );

  /** Replica de TQC.OCRD.Ubigeo + soporte de tildes y alias SUNAT */
  const findByLocation = useCallback(
    ({ ubigeo, departmentCode, department, province, district } = {}) => {
      if (ubigeo) {
        const byCode = findByUbigeo(ubigeo);
        if (byCode) return byCode;
      }

      const rawNormDist = normalizeString(district);
      if (!rawNormDist) return null;
      const canonicalNormDist = normalizeString(COMMON_DISTRICT_ALIASES[rawNormDist] || rawNormDist);

      const deptCode = resolveDepartmentCode(departmentCode || department);
      const normProv = normalizeString(province);

      const matchesDist = (it) =>
        it.normDistrict === rawNormDist || it.normDistrict === canonicalNormDist;

      // 1. Exacto por Departamento + Provincia + Distrito
      if (deptCode && normProv) {
        const list = catalogIndex.districtsByDeptProv.get(`${deptCode}|${normProv}`) || [];
        const hit = list.find(matchesDist);
        if (hit) return hit;
      }

      // 2. Exacto por Departamento + Distrito
      if (deptCode) {
        const list = catalogIndex.districtsByDeptCode.get(deptCode) || [];
        const hit = list.find(matchesDist);
        if (hit) return hit;
      }

      // 3. Exacto por Provincia + Distrito
      if (normProv) {
        const hit = catalogIndex.allItems.find(
          (it) => it.normProvince === normProv && matchesDist(it)
        );
        if (hit) return hit;
      }

      // 4. Búsqueda global por Distrito (prioriza Lima/Callao si hay homónimos sin contexto)
      const allHits = catalogIndex.allItems.filter(matchesDist);
      if (allHits.length === 1) return allHits[0];
      if (allHits.length > 1) {
        const limaHit = allHits.find((it) => it.departmentCode === "15" || it.departmentCode === "07");
        if (limaHit) return limaHit;
        return allHits[0];
      }

      return null;
    },
    [catalogIndex, findByUbigeo, resolveDepartmentCode]
  );

  const searchDistricts = useCallback(
    (query, deptCodeOrName, province, limit = 80) => {
      const qRaw = normalizeString(query);
      const qAlias = normalizeString(COMMON_DISTRICT_ALIASES[qRaw] || "");
      const deptCode = resolveDepartmentCode(deptCodeOrName);
      const normProv = normalizeString(province);

      // Sin texto de búsqueda: mostrar TODOS los distritos exactos de la provincia/departamento (TQC.Distrito)
      if (!qRaw) {
        const scoped = getDistricts(deptCode, normProv);
        if (scoped.length > 0) return scoped.slice(0, limit);
        return catalogIndex.allItems.slice(0, limit);
      }

      const pool =
        deptCode && normProv
          ? catalogIndex.districtsByDeptProv.get(`${deptCode}|${normProv}`) || []
          : deptCode
            ? catalogIndex.districtsByDeptCode.get(deptCode) || []
            : catalogIndex.allItems;

      const matchItem = (it) =>
        it.normDistrict.includes(qRaw) ||
        (qAlias && it.normDistrict.includes(qAlias)) ||
        it.ubigeo.startsWith(qRaw);

      // Primero buscar dentro de la provincia/departamento actual
      const scopedHits = pool.filter(matchItem);
      if (scopedHits.length > 0) {
        return scopedHits
          .sort((a, b) => {
            const aStarts = a.normDistrict.startsWith(qRaw) ? 0 : 1;
            const bStarts = b.normDistrict.startsWith(qRaw) ? 0 : 1;
            if (aStarts !== bStarts) return aStarts - bStarts;
            return a.district.localeCompare(b.district, "es");
          })
          .slice(0, limit);
      }

      // Si no hay coincidencia en la provincia actual, buscar en todo el Perú (1,875 ubigeos SAP)
      return catalogIndex.allItems
        .filter(
          (it) =>
            matchItem(it) ||
            it.normProvince.includes(qRaw)
        )
        .sort((a, b) => {
          const aSameDept = deptCode && a.departmentCode === deptCode ? 0 : 1;
          const bSameDept = deptCode && b.departmentCode === deptCode ? 0 : 1;
          if (aSameDept !== bSameDept) return aSameDept - bSameDept;
          const aStarts = a.normDistrict.startsWith(qRaw) ? 0 : 1;
          const bStarts = b.normDistrict.startsWith(qRaw) ? 0 : 1;
          if (aStarts !== bStarts) return aStarts - bStarts;
          return a.district.localeCompare(b.district, "es");
        })
        .slice(0, limit);
    },
    [catalogIndex, getDistricts, resolveDepartmentCode]
  );

  return {
    source: catalogIndex.source,
    isSapLoaded: catalogIndex.isSapLoaded,
    isLoading: isLoading && !catalogIndex.isSapLoaded,
    isFetching,
    totalUbigeos: catalogIndex.total,
    departments: catalogIndex.departments,
    resolveDepartmentCode,
    getDepartmentByCode,
    getProvinces,
    getDistricts,
    searchDistricts,
    findByUbigeo,
    findByLocation,
  };
}

export default useSapUbigeoCatalog;
