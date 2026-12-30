/**
 * Utilidades para empaquetado, compresión y decodificación URL-safe del Estado de Cuenta
 * Permite compartir un enlace único que el cliente puede abrir directamente en su navegador
 * sin requerir autenticación previa.
 */

// Codificación Base64 segura para URLs compatible con UTF-8
export const encodeStatementToken = (data) => {
  try {
    const jsonStr = JSON.stringify(data);
    // Codificar UTF-8 a Base64 URL-safe
    const encoded = btoa(unescape(encodeURIComponent(jsonStr)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    return encoded;
  } catch (error) {
    console.error("Error al codificar token de estado de cuenta:", error);
    return null;
  }
};

// Decodificación Base64 URL-safe compatible con UTF-8
export const decodeStatementToken = (token) => {
  try {
    if (!token) return null;
    let base64 = token.replace(/-/g, "+").replace(/_/g, "/");
    // Rellenar padding de Base64 si falta
    while (base64.length % 4) {
      base64 += "=";
    }
    const jsonStr = decodeURIComponent(escape(atob(base64)));
    return JSON.parse(jsonStr);
  } catch (error) {
    console.error("Error al decodificar token de estado de cuenta:", error);
    return null;
  }
};

// Cálculo de días de vencimiento (VD)
export const calculateVD = (venceDateStr) => {
  if (!venceDateStr) return { days: 0, label: "—", status: "NORMAL" };
  
  let d;
  if (typeof venceDateStr === "string" && venceDateStr.includes("-") && venceDateStr.split("-")[0].length <= 2) {
    const [day, month, year] = venceDateStr.split("-");
    d = new Date(year, month - 1, day);
  } else if (typeof venceDateStr === "string" && venceDateStr.includes("/") && venceDateStr.split("/")[0].length <= 2) {
    const [day, month, year] = venceDateStr.split("/");
    d = new Date(year, month - 1, day);
  } else if (typeof venceDateStr === "string" && venceDateStr.match(/^\d{4}-\d{2}-\d{2}/)) {
    const [year, month, day] = venceDateStr.split("T")[0].split("-");
    d = new Date(year, month - 1, day);
  } else {
    d = new Date(venceDateStr);
  }

  if (isNaN(d.getTime())) return { days: 0, label: "—", status: "NORMAL" };

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);

  const diffTime = today.getTime() - d.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays > 0) {
    return {
      days: diffDays,
      label: `VD +${diffDays}d`,
      fullLabel: `Vencido hace ${diffDays} días`,
      status: "VENCIDO"
    };
  } else if (diffDays === 0) {
    return {
      days: 0,
      label: "VENCE HOY",
      fullLabel: "Vence hoy",
      status: "HOY"
    };
  } else {
    return {
      days: Math.abs(diffDays),
      label: `${Math.abs(diffDays)}d`,
      fullLabel: `Vence en ${Math.abs(diffDays)} días`,
      status: "POR_VENCER"
    };
  }
};

import { axiosInstance } from "../../../shared/lib/axiosInstance";

// Estructurar payload estándar de Estado de Cuenta
export const buildStatementPayload = (debtData) => {
  if (!debtData) return null;

  const allDocs = debtData.documents || debtData.documentos || [];
  const rawDocs = allDocs.filter((d) => {
    const info = (d?.INFORMACION_DETALLADA || d?.detalle || '').toLowerCase();
    const tipo = (d?.tipoDocumento || d?.TIPO_DOC || '').toLowerCase();
    const num = (d?.numeroDocumento || d?.NRO_DOC || '').trim();
    if (!num || num === '—' || num === '-' || num.toLowerCase() === 'null') return false;
    if (tipo.includes('otro')) return false;
    if (info.includes('dif. cambio') || info.includes('diferencia de cambio')) return false;
    return true;
  });
  const clientName = debtData.nombre || debtData.clientName || rawDocs[0]?.CARDNAME || allDocs[0]?.CARDNAME || "CLIENTE";
  const rawCode = debtData.clientCode || debtData.ruc || rawDocs[0]?.CARDCODE || allDocs[0]?.CARDCODE || "";
  const clientCode = rawCode ? `CL${rawCode.replace(/^CL/i, "")}` : "";
  const salesperson = debtData.vendedor || rawDocs.find(d => d?.NOMBVENDEDOR && d.NOMBVENDEDOR.trim())?.NOMBVENDEDOR || allDocs.find(d => d?.NOMBVENDEDOR && d.NOMBVENDEDOR.trim())?.NOMBVENDEDOR || "Asesor Comercial";

  const simplifiedDocs = rawDocs.map((d) => {
    const vdInfo = calculateVD(d.REFDATE || d.fechaContable || d.fechaVencimiento);
    const numDocUpper = (d.numeroDocumento || d.NRO_DOC || "").toUpperCase();
    const isLetra = Boolean(
      d.esLetra ||
      (d.tipoDocumento || "").toLowerCase().includes("letra") ||
      numDocUpper.startsWith("LC-") ||
      numDocUpper.startsWith("LT-")
    );
    
    // Identificar si la letra está en Cartera (Vía Directa = VD), De Camino al Banco (1 / Cartilla) o en el Banco (3)
    const idUnico = (d.idUnico || d.ID_UNICO || d.letraSAP || "").trim();
    const ubicacionRaw = String(d.ubicacion || d.UBICACION || d.ESTADO || "").trim().toUpperCase();
    const condicion = String(d.condicionPago || d.CONDICION || "").toUpperCase();

    const isDeCaminoAlBanco = isLetra && Boolean(
      ubicacionRaw === "1" ||
      ubicacionRaw.includes("CAMINO") ||
      ubicacionRaw.includes("TRANSITO") ||
      ubicacionRaw.includes("TRÁNSITO")
    );
    
    const enBanco = isLetra && !isDeCaminoAlBanco && Boolean(
      ubicacionRaw === "3" ||
      ubicacionRaw.includes("BANCO") ||
      ubicacionRaw.includes("COBRANZA") ||
      condicion.includes("BANCO")
    );

    const isVD = isLetra && !enBanco && !isDeCaminoAlBanco && Boolean(
      ubicacionRaw === "0" ||
      ubicacionRaw === "VD" ||
      ubicacionRaw.includes("CARTERA") ||
      ubicacionRaw.includes("VD") ||
      condicion.includes("VD") ||
      condicion.includes("CARTERA") ||
      !idUnico ||
      d.VD === "VD" ||
      d.isVD
    );

    const isCredit = numDocUpper.startsWith("NC-") ||
      numDocUpper.startsWith("ABO-") ||
      numDocUpper.startsWith("AB0-") ||
      numDocUpper.startsWith("07F") ||
      numDocUpper.startsWith("07-") ||
      numDocUpper.includes("07F") ||
      (d.tipoDocumento || "").toLowerCase().includes("credito") ||
      (d.tipoDocumento || "").toLowerCase().includes("abono") ||
      Number(d.saldoPendiente?.PEN ?? d.SALDO_PEN ?? d.sPen ?? 0) < 0 ||
      Number(d.saldoPendiente?.USD ?? d.SALDO_USD ?? d.sUsd ?? 0) < 0;

    const isPEN = (d.moneda || d.TIPOCAMBIO || "USD").toUpperCase().includes("PEN") ||
      (d.moneda || d.TIPOCAMBIO || "USD").toUpperCase().includes("SOL") ||
      (d.moneda || d.TIPOCAMBIO || "USD").toUpperCase().includes("S/");

    let rawPen = isPEN ? Number(d.saldoPendiente?.PEN ?? d.SALDO_PEN ?? d.sPen ?? d.totalDocumento ?? d.TOTAL_DOC ?? 0) : 0;
    let rawUsd = !isPEN ? Number(d.saldoPendiente?.USD ?? d.SALDO_USD ?? d.sUsd ?? d.totalDocumento ?? d.TOTAL_DOC ?? 0) : 0;

    if (isCredit) {
      if (isPEN) rawPen = -Math.abs(rawPen || d.totalDocumento || d.TOTAL_DOC || 0);
      else rawUsd = -Math.abs(rawUsd || d.totalDocumento || d.TOTAL_DOC || 0);
    }

    return {
      num: d.numeroDocumento || d.NRO_DOC || "",
      ref: d.facturaOrigen || (Array.isArray(d.referencia) ? d.referencia[0] : "") || "",
      fol: d.folioNum || d.FOLIONUM || d.docEntry || d.DOCENTRY || "",
      emi: d.TAXDATE || d.fechaImpuesto || d.FECHA_DOC || d.fechaDocumento || "",
      ven: d.REFDATE || d.fechaContable || d.fechaVencimiento || "",
      con: d.condicionPago || d.CONDICION || "—",
      uni: idUnico,
      mon: (d.moneda || d.TIPOCAMBIO || "USD").toUpperCase(),
      tot: Number(d.totalDocumento || d.TOTAL_DOC || 0),
      sPen: rawPen,
      sUsd: rawUsd,
      docRate: d.docRate || null,
      saldoUsdEquivalente: d.saldoUsdEquivalente != null ? Number(d.saldoUsdEquivalente) : null,
      SALDO_SYS: d.SALDO_SYS != null ? Number(d.SALDO_SYS) : null,
      vd: vdInfo.days,
      vdStatus: isCredit ? "POR_VENCER" : (d.isVenceHoy || d.categoriaVencimiento === "HOY" ? "HOY" : vdInfo.status),
      isVD: Boolean(isVD),
      esLetra: Boolean(isLetra),
      enBanco: Boolean(enBanco),
    };
  });

  return {
    cName: clientName,
    cCode: clientCode,
    sales: salesperson,
    docs: simplifiedDocs,
    createdAt: new Date().toISOString(),
    phone: debtData.telefono || debtData.cellular || debtData.Cellular || debtData.Phone1 || "",
    email: debtData.email || debtData.E_Mail || "",
    resumenSapCrystal: debtData.resumenSapCrystal || null,
    totalConsolidadoUSD: debtData.totalConsolidadoUSD || debtData.resumenSapCrystal?.totalConsolidadoUSD || null,
  };
};

// Generar código corto único con 96 bits de entropía criptográfica (24 chars hex)
export const generateShortCode = (debtData) => {
  const rawCode = debtData?.clientCode || debtData?.ruc || debtData?.documents?.[0]?.CARDCODE || "0000";
  const clean = String(rawCode).replace(/\D/g, "") || "0000";
  const suffix = clean.slice(-4) || "0000";
  const bytes = new Uint8Array(12);
  window.crypto.getRandomValues(bytes);
  const randomPart = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `s-${suffix}-${randomPart}`;
};

// Almacenar localmente en localStorage (para fallback instantáneo y offline)
export const saveLocalStatement = (code, payload) => {
  try {
    if (!code || !payload) return;
    const key = `statement_share_${code}`;
    localStorage.setItem(key, JSON.stringify({ ...payload, code }));

    const indexKey = "statement_share_index";
    const existing = JSON.parse(localStorage.getItem(indexKey) || "[]");
    if (!existing.includes(code)) {
      existing.unshift(code);
      if (existing.length > 50) existing.pop();
      localStorage.setItem(indexKey, JSON.stringify(existing));
    }
  } catch (err) {
    console.warn("No se pudo guardar estado de cuenta en localStorage:", err);
  }
};

// Obtener estado de cuenta de localStorage
export const getLocalStatement = (code) => {
  try {
    if (!code) return null;
    const key = `statement_share_${code}`;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

/**
 * Genera un enlace corto público (ej. http://dominio/s/s-6415-a8f2)
 * Nunca genera enlaces largos; si no hay internet, guarda el snapshot localmente
 */
export const createShortStatementUrl = async (debtData) => {
  const payload = buildStatementPayload(debtData);
  if (!payload) return "";

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  const code = generateShortCode(debtData);
  saveLocalStatement(code, payload);

  try {
    const response = await axiosInstance.post("/reportModule/statement/share", {
      ...payload,
      code,
    });
    if (response.data?.code) {
      saveLocalStatement(response.data.code, payload);
      return `${baseUrl}/s/${response.data.code}`;
    }
  } catch (error) {
    // Si no hay conexión o falla el backend, se mantiene el enlace corto localmente
    console.warn("Backend offline, preservando enlace corto en almacenamiento local:", error?.message);
  }

  return `${baseUrl}/s/${code}`;
};

/**
 * Consulta un estado de cuenta compartido públicamente por su código corto
 */
export const fetchPublicStatementByCode = async (code) => {
  if (!code) return null;
  
  // 1. Intentar desde el backend con timestamp para forzar siempre lectura fresca
  try {
    const response = await axiosInstance.get(`/reportModule/statement/share/${encodeURIComponent(code)}?_t=${Date.now()}`, {
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
    });
    if (response.data) {
      saveLocalStatement(code, response.data);
      return response.data;
    }
  } catch (error) {
    console.warn("No se pudo consultar al backend, verificando almacenamiento local:", error?.message);
  }

  // 2. Fallback a almacenamiento local si no hay internet
  return getLocalStatement(code);
};

// Generar URL pública corta síncrona inmediata (Siempre corta)
export const generateStatementUrl = (debtData) => {
  const payload = buildStatementPayload(debtData);
  if (!payload) return "";

  const code = generateShortCode(debtData);
  saveLocalStatement(code, payload);

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  return `${baseUrl}/s/${code}`;
};

/**
 * Clasifica y diferencia las etiquetas de una Letra de Cambio:
 * 1. N° Único Bancario: Si tiene ~7 dígitos (>= 6 numérico) y/o está en Banco.
 * 2. Cartilla: Si tiene un número corto (ej. 4236) o está en Cartera / VD.
 * 3. Falta Recoger (VD): Si está en Cartera / VD y no tiene número asignado.
 */
export const getLetraBadgeInfo = (doc) => {
  if (!doc) return { type: "UNKNOWN", badgeText: "—", valueText: "—", ubicacionLabel: "", ubicacionColor: "gray" };

  const rawNum = String(doc.idUnico || doc.ID_UNICO || doc.letraSAP || doc.uni || "").trim();
  const loc = String(doc.ubicacion || doc.UBICACION || doc.ESTADO || "").trim().toUpperCase();
  const cond = String(doc.condicionPago || doc.CONDICION || doc.con || "").toUpperCase();

  // 1 = De Camino al Banco (En Tránsito al banco con Cartilla física enviada, todavía sin N° Único)
  const isDeCaminoAlBanco = Boolean(
    loc === "1" ||
    loc.includes("CAMINO") ||
    loc.includes("TRANSITO") ||
    loc.includes("TRÁNSITO")
  );

  // 3 o explícito BANCO / COBRANZA = Procesada en Banco (con N° Único Bancario asignado)
  const isEnBanco = Boolean(
    !isDeCaminoAlBanco && (
      loc === "3" ||
      loc.includes("BANCO") ||
      loc.includes("COBRANZA") ||
      cond.includes("BANCO")
    )
  );

  const isEnCustodia = Boolean(loc === "2" || loc.includes("CUSTODIA"));
  const isVDExplicit = Boolean(
    loc === "0" ||
    loc === "VD" ||
    loc.includes("CARTERA") ||
    loc.includes("VD") ||
    cond.includes("VD") ||
    cond.includes("CARTERA")
  );

  let ubicacionLabel = "";
  let ubicacionColor = "blue";
  if (isDeCaminoAlBanco) {
    ubicacionLabel = "De Camino al Banco";
    ubicacionColor = "blue";
  } else if (isEnBanco) {
    ubicacionLabel = "Banco";
    ubicacionColor = "purple";
  } else if (isEnCustodia) {
    ubicacionLabel = "Custodia";
    ubicacionColor = "teal";
  } else if (isVDExplicit) {
    ubicacionLabel = "VD";
    ubicacionColor = "blue";
  }

  // Un número único bancario real suele tener alrededor de 7-8 dígitos (ej: >= 7 dígitos numéricos o >= 6 si está formalmente en Banco/Custodia)
  const isNumericOnly = /^\d+$/.test(rawNum);
  const isBankUnique = isNumericOnly && (rawNum.length >= 7 || (rawNum.length >= 6 && (isEnBanco || isEnCustodia)));

  // ── ESTADO 2 / 3: En Banco (Procesada / Custodia) con N° Único Bancario ──
  if (isBankUnique) {
    const uLabel = isEnCustodia ? "Custodia" : (ubicacionLabel || "Banco");
    const uColor = isEnCustodia ? "teal" : "purple";
    return {
      type: "NUMERO_UNICO",
      badgeText: `🏛️ N° Único: ${rawNum}`,
      mobileTitle: "N° Único Bancario:",
      valueText: rawNum,
      colorScheme: "purple",
      bg: "purple.700",
      color: "white",
      ubicacionLabel: uLabel,
      ubicacionColor: uColor,
      isBankUnique: true,
      isVD: false,
    };
  }

  // ── ESTADO 1: De Camino al Banco (En Tránsito con Cartilla) ──
  if (rawNum && rawNum !== "0" && rawNum.toLowerCase() !== "null" && rawNum !== "—") {
    const uLabel = isVDExplicit ? "VD" : (ubicacionLabel || "De Camino al Banco");
    const uColor = isVDExplicit ? "orange" : "blue";
    return {
      type: "CARTILLA",
      badgeText: `📋 Cartilla: ${rawNum}`,
      mobileTitle: "Cartilla:",
      valueText: rawNum,
      colorScheme: isVDExplicit ? "orange" : "blue",
      bg: isVDExplicit ? "orange.700" : "blue.700",
      color: "white",
      ubicacionLabel: uLabel,
      ubicacionColor: uColor,
      isBankUnique: false,
      isVD: isVDExplicit,
    };
  }

  // ── ESTADO 0: En Cartera / VD (Falta Recoger) ──
  return {
    type: "FALTA_RECOGER",
    badgeText: "📂 VD / Falta Recoger",
    mobileTitle: "Estado Letra:",
    valueText: "VD / Falta Recoger",
    colorScheme: "orange",
    bg: "orange.600",
    color: "white",
    ubicacionLabel: "VD",
    ubicacionColor: "orange",
    isBankUnique: false,
    isVD: true,
  };
};

