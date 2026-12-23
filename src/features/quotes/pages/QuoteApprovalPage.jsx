import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Box,
  Flex,
  Grid,
  Text,
  Heading,
  Input,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  Button,
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  TableContainer,
  Badge,
  HStack,
  VStack,
  Tabs,
  TabList,
  Tab,
  useToast,
  IconButton,
  Tooltip,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  ModalFooter,
  Skeleton,
  Progress,
  Spinner,
  Select,
  Alert,
  AlertIcon,
  Icon as ChakraIcon,
  Menu,
  MenuButton,
  MenuList,
  MenuItem,
  Portal
} from "@chakra-ui/react";
import {
  Search,
  CheckCircle2,
  Send,
  Clock,
  Eye,
  RefreshCw,
  XCircle,
  FileCheck2,
  Check,
  Trash2,
  Edit3,
  Download,
  Undo2,
  MessageSquareWarning,
  FileText,
  MessageSquare,
  Share2,
  ChevronDown,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Zap,
  Lock
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuoteStore } from "../stores/quoteStore";
import { useHasAccess, useIsAdmin, useCanEmitTaxOnlyToSap, useCanForceUnlockQuote, isDraftOwnedByUser, useIsDraftMasterAdmin } from "../../../shared/utils/permissions";
import { isItemTaxOnly } from "../../../shared/utils/quoteCalculator";
import { TopHeaderBanner } from "../../../components/TopHeaderBanner";
import { QuoteStepper, getStageIndex } from "../components/QuoteStepper";
import { QuoteDetailDrawer } from "../components/QuoteDetailDrawer";
import QuotePdfModal from "../components/QuotePdfModal";
import WhatsAppQuoteModal from "../components/WhatsAppQuoteModal";
import { ObserveReasonModal } from "../components/ObserveReasonModal";
import { checkQuoteLock, acquireQuoteLock, releaseQuoteLock, forceUnlockQuote, getActiveQuoteLocks, syncActiveLocksFromRest } from "../services/quoteLockService";
import {
  syncDraftEditLocksFromRest,
  getActiveDraftEditLocks,
  checkDraftEditLock,
} from "../services/draftEditLockService";
import { calculateQuoteTotals, getQuoteTotalUSD, formatThousands } from "../../../shared/utils/quoteCalculator";
import { getQuoteDisplayTotal } from "../../../shared/utils/quoteCurrency";
import { useAuthStore } from "../../auth/stores/useAuthStore";
import { useQueryClient } from "@tanstack/react-query";
import { useGetQuotes } from "../hooks/queries/quotesQueries";
import { updateQuote, deleteQuote, getQuotes, warmUpUserSapSession } from "../services/quoteService";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { cleanSellerName, cleanClientName, formatQuoteSellerName, SALES_PERSONS_MAP } from "../../../shared/utils/quoteLogisticsFormatters";
import { useSellersData } from "../../auth/hooks/queries/authQueries";
import { isSpecialAgreementItem } from "../utils/discountBreakdown";
import {
  upsertViewHistoryLog,
  dedupeViewHistoryLogs,
  mergeHistoryLogs,
  extractQuoteApprovalAudit,
  hasGranularApprovalAuditAccess,
} from "../utils/quoteHistoryUtils";
import {
  getTodayPeruDateString,
  getQuoteDateString,
  getQuoteApprovalOrUpdatedDateString,
  isQuoteOperationalDaily,
} from "../utils/dailyOperationalFilter";

export {
  getTodayPeruDateString,
  getQuoteDateString,
  getQuoteApprovalOrUpdatedDateString,
  isQuoteOperationalDaily,
};

const QUOTE_PASTEL_BADGES = {
  sapOrder: {
    bg: "#ecfdf5",
    color: "#065f46",
    border: "1px solid",
    borderColor: "#a7f3d0",
  },
  taxOnly: {
    bg: "#fdf2f8",
    color: "#9d174d",
    border: "1px solid",
    borderColor: "#fbcfe8",
  },
  additionalDiscount: {
    bg: "#f5f3ff",
    color: "#6d28d9",
    border: "1px solid",
    borderColor: "#ddd6fe",
  },
  overdueDebt: {
    bg: "#fef2f2",
    color: "#b91c1c",
    border: "1px solid",
    borderColor: "#fecaca",
  },
  upToDateDebt: {
    bg: "#f0f9ff",
    color: "#0369a1",
    border: "1px solid",
    borderColor: "#bae6fd",
  },
  creditOverflow: {
    bg: "#fff1f2",
    color: "#9f1239",
    border: "1px solid",
    borderColor: "#fecdd3",
  },
  outOfStock: {
    bg: "#fff7ed",
    color: "#9a3412",
    border: "1px solid",
    borderColor: "#fed7aa",
  },
};

const isAutosaveState = (status) => {
  if (!status) return false;
  return String(status).toUpperCase().trim() === "AUTOGUARDADO";
};

const isDraftState = (status) => {
  if (!status) return true;
  const s = String(status).toUpperCase().trim();
  return ["BORRADOR", "DRAFT", "GENERADO", "AUTOGUARDADO"].includes(s);
};

export const isCancelledState = (status) => {
  if (!status) return false;
  const s = String(status).toUpperCase().trim();
  return (
    s === "ANULADO" ||
    s === "CANCELADO" ||
    s === "RECHAZADO" ||
    s === "ANULADO (APLICATIVO)" ||
    s === "CANCELADO EN SAP" ||
    s.includes("ANULADO") ||
    s.includes("CANCELADO") ||
    s.includes("RECHAZADO")
  );
};

export const checkHasTaxOnly = (q) => {
  if (!q) return false;
  const quoteProducts = q.products || q.items || q.totals?.products || q.totals?.normalizedProducts || [];
  if (quoteProducts.length > 0 && quoteProducts.some((it) => isItemTaxOnly(it))) {
    return true;
  }
  return Boolean(
    q.hasTaxOnlyItems ||
    q.totals?.hasTaxOnlyItems ||
    Number(q.taxOnlyCount || q.totals?.taxOnlyCount || 0) > 0
  );
};

export const checkHasAdditionalDiscount = (q) => {
  if (!q) return false;
  const quoteProducts = q.products || q.items || q.totals?.products || q.totals?.normalizedProducts || [];

  if (quoteProducts.length > 0) {
    const hasExplicitLineAdic = quoteProducts.some((it) => {
      if (isItemTaxOnly(it)) return false;
      const isSpecial = isSpecialAgreementItem(it);
      const adic = Number(
        it.lineDiscount ??
          it.LineDiscount ??
          it.additionalDiscount ??
          (isSpecial ? 0 : it.U_TQC_DESV) ??
          0
      );
      return adic > 0;
    });
    if (hasExplicitLineAdic) {
      return true;
    }

    if (Number(q.headerDiscount || q.DiscountPercent || q.totals?.headerDiscount || 0) > 0) {
      return true;
    }

    const hasLineApprovalNeeded = quoteProducts.some((it) => {
      if (isItemTaxOnly(it)) return false;
      const sapDisc = Number(it.sapDiscount ?? it.discount ?? 0);
      const totalDisc = Number(it.discountPercent ?? sapDisc);
      const adic = Number(it.lineDiscount ?? it.LineDiscount ?? it.additionalDiscount ?? 0);
      const isSpecial = isSpecialAgreementItem(it);
      if (isSpecial || sapDisc >= totalDisc) {
        return adic > 0;
      }
      if (
        q.hasAdditionalDiscount ||
        q.totals?.hasAdditionalDiscount ||
        q.totals?.requiresDiscountApproval ||
        Number(q.maxDiscount || q.totals?.maxDiscount || 0) > 0
      ) {
        return totalDisc > 50.009 || adic > 0;
      }
      return totalDisc > 50.009;
    });
    return hasLineApprovalNeeded;
  }

  if (Number(q.maxDiscount || q.totals?.maxDiscount || 0) > 0) {
    return true;
  }
  if (Number(q.headerDiscount || q.DiscountPercent || q.totals?.headerDiscount || 0) > 0) {
    return true;
  }
  const hasTaxOnlyFlag = Boolean(
    q.hasTaxOnlyItems ||
    q.totals?.hasTaxOnlyItems ||
    Number(q.taxOnlyCount || q.totals?.taxOnlyCount || 0) > 0
  );
  return Boolean(
    q.hasAdditionalDiscount ||
    q.totals?.hasAdditionalDiscount ||
    (q.totals?.requiresDiscountApproval && !hasTaxOnlyFlag)
  );
};

const cleanDeliveryForm = (df) => {
  if (!df) return null;
  const str = typeof df === "object"
    ? String(df.TrnspName || df.label || df.name || df.TrnspCode || "")
    : String(df);
  if (/cotizaci[oó]n|oferta|pedido|boleta|factura/i.test(str.trim())) {
    return null;
  }
  return df;
};

const isDraftOwnedByCurrentUser = (q, currentUsername, currentUserId, currentSalesCode, salesPrefix) => {
  if (!q) return false;
  // Aislamiento estricto: Si el usuario es un asesor de ventas, solo puede ver cotizaciones que le pertenecen
  const qCreator = String(q.createdByUsername || "").toLowerCase().trim();
  const qSeller = String(q.sellerName || "").toLowerCase().trim();
  const qUser = String(q.user || "").toLowerCase().trim();
  const qCreatorId = q.userId !== undefined && q.userId !== null ? String(q.userId) : (q.createdByUserId !== undefined && q.createdByUserId !== null ? String(q.createdByUserId) : "");
  const currentIdStr = currentUserId !== undefined && currentUserId !== null ? String(currentUserId) : "";
  const currentUsernameClean = String(currentUsername || "").toLowerCase().trim();
  const totals = typeof q.totals === "string" ? (() => { try { return JSON.parse(q.totals); } catch { return {}; } })() : (q.totals || {});
  const qSlp = Number(
    q.salesPersonCode ?? q.salesEmployeeCode ?? q.SlpCode ?? q.slpCode ??
    totals?.salesPersonCode ?? totals?.salesEmployeeCode ?? totals?.SlpCode ?? totals?.slpCode ?? 0
  );

  const salesCodeNum = currentSalesCode ? Number(currentSalesCode) : null;
  if (salesCodeNum && qSlp > 0 && salesCodeNum === qSlp) {
    return true;
  }

  // Coincidencia exacta por prefijo numérico de vendedor (ej: "7." o "541.") NUNCA includes suelto
  if (salesCodeNum && qSeller && (qSeller.startsWith(`${salesCodeNum}.`) || qSeller.startsWith(`${salesCodeNum} -`))) {
    return true;
  }

  if (salesPrefix && qSeller && (qSeller.startsWith(`${salesPrefix}.`) || qSeller.startsWith(`${salesPrefix} -`))) {
    return true;
  }

  // Consultar mapa oficial de vendedores para prefijo o nombre (ej: 7 -> 541 -> Manuel Zapata)
  if (salesCodeNum && SALES_PERSONS_MAP[salesCodeNum]) {
    const sInfo = SALES_PERSONS_MAP[salesCodeNum];
    if (sInfo.prefix && (qSeller.startsWith(`${sInfo.prefix}.`) || qSeller.startsWith(`${sInfo.prefix} -`) || qSeller.includes(sInfo.prefix))) {
      return true;
    }
    if (sInfo.name) {
      const normName = sInfo.name.toLowerCase();
      if (qSeller.includes(normName) || qCreator.includes(normName)) return true;
      const parts = normName.split(" ");
      for (const p of parts) {
        if (p.length > 3 && (qSeller.includes(p) || qCreator.includes(p))) return true;
      }
    }
  }

  if (currentUsernameClean) {
    if (qCreator && (qCreator === currentUsernameClean || qCreator.includes(currentUsernameClean) || currentUsernameClean.includes(qCreator))) return true;
    if (qSeller && (qSeller.includes(currentUsernameClean) || currentUsernameClean.includes(qSeller))) return true;
    if (qUser && (qUser === currentUsernameClean || qUser.includes(currentUsernameClean) || currentUsernameClean.includes(qUser))) return true;
  }

  if (currentIdStr && qCreatorId && qCreatorId === currentIdStr) {
    return true;
  }

  return false;
};

export const isQuoteFromSap = (q) => {
  if (!q) return false;
  const status = String(q.approvalStatus || q.state || q.status || "").toUpperCase().trim();
  if (["ENVIADO", "PENDIENTE_APROBACION", "EN_PROCESO", "PENDIENTE_FACTURACION", "PENDIENTE_GERENCIA", "BORRADOR", "AUTOGUARDADO", "GENERADO", "DRAFT", "draft", "OBSERVADO", "EN_EDICION", "RECHAZADO"].includes(status)) {
    return false;
  }
  const sapDocNum = q.sapDocNum || q.DocNum || q.totals?.DocNum || q.totals?.sapDocNum;
  
  if (q.isSapDirect || q.isSap || q.totals?.isSapDirect) return true;
  if (sapDocNum && Number(sapDocNum) > 0) return true;
  if (status === "CANCELADO" || status === "COMPLETADO" || status === "CERRADO" || status.includes("CANCELADO EN SAP")) return true;
  if (Array.isArray(q.historyLog)) {
    const hasSapLog = q.historyLog.some(h => h.note && (h.note.includes("SAP Service Layer") || h.note.includes("DocNum: #") || h.note.includes("Emitida en SAP")));
    if (hasSapLog) return true;
  }
  return false;
};

/**
 * Determina si una cotización ya fue emitida a SAP o aprobada formalmente
 */
export const isQuoteEmittedToSap = (q) => {
  if (!q) return false;
  const status = String(q.approvalStatus || q.state || q.status || "").toUpperCase().trim();
  if (["PENDIENTE", "ENVIADO", "PENDIENTE_APROBACION", "EN_PROCESO", "PENDIENTE_FACTURACION", "PENDIENTE_GERENCIA", "BORRADOR", "AUTOGUARDADO", "GENERADO", "DRAFT", "draft", "OBSERVADO", "EN_EDICION"].includes(status)) {
    return false;
  }
  const rawSap = q.sapDocNum || q.totals?.sapDocNum || (q.DocNum && !String(q.DocNum).startsWith("COT-") ? q.DocNum : null);
  if (rawSap && !isNaN(Number(rawSap)) && Number(rawSap) > 0) return true;
  if (["EMITIDO", "EMITIDO_SAP", "PEDIDO_EMITIDO", "FACTURADO", "COMPLETADO", "CERRADO"].includes(status)) return true;
  if (q.isSapDirect || q.totals?.isSapDirect) return true;
  return false;
};

/**
 * Determina si una cotización se encuentra pendiente de aprobación / verificación por administración
 */
export const isQuotePendingApproval = (q) => {
  if (!q) return false;
  const status = String(q.approvalStatus || q.state || q.status || "GENERADO").toUpperCase().trim();
  if (isCancelledState(status)) return false;
  if (isDraftState(status)) return false;
  if (isQuoteEmittedToSap(q) || Boolean(q.sapDocNum || q.totals?.sapDocNum || q.isSapDirect || q.totals?.isSapDirect || status === "EMITIDO" || status === "EMITIDO_SAP" || status === "PEDIDO_EMITIDO")) return false;
  if (["PENDIENTE", "PENDIENTE_APROBACION", "ENVIADO", "EN_PROCESO", "PENDIENTE_FACTURACION", "EN_FACTURACION", "PENDIENTE_GERENCIA", "OBSERVADO", "EN_EDICION"].includes(status)) {
    return true;
  }
  return !["APROBADO", "APROBADO_COMERCIAL", "APROBADO_CREDITOS", "EMITIDO", "EMITIDO_SAP"].includes(status);
};

/**
 * Suma o resta días a una fecha en formato YYYY-MM-DD de forma exacta,
 * manejando automáticamente meses de 31, 30, 28/29 días y años bisiestos.
 */
export const addDaysToDateString = (dateStr, days) => {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + days);
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/**
 * Calcula la diferencia en días enteros entre dos fechas YYYY-MM-DD (end - start).
 */
export const diffDaysBetweenDateStrings = (startStr, endStr) => {
  if (!startStr || !endStr || !/^\d{4}-\d{2}-\d{2}$/.test(startStr) || !/^\d{4}-\d{2}-\d{2}$/.test(endStr)) {
    return 0;
  }
  const [y1, m1, d1] = startStr.split("-").map(Number);
  const [y2, m2, d2] = endStr.split("-").map(Number);
  const dt1 = new Date(Date.UTC(y1, m1 - 1, d1, 12, 0, 0));
  const dt2 = new Date(Date.UTC(y2, m2 - 1, d2, 12, 0, 0));
  return Math.round((dt2 - dt1) / (1000 * 60 * 60 * 24));
};


/**
 * Retorna el puntaje de prioridad para ordenamiento:
 * 1 = PENDIENTES POR APROBAR (MÁXIMA PRIORIDAD - PRIMERO EN LA LISTA)
 * 2 = BORRADORES
 * 3 = EMITIDOS A SAP / APROBADOS (LUEGO DE LOS PENDIENTES)
 * 4 = CANCELADOS / RECHAZADOS / ANULADOS
 */
export const getQuotePriorityScore = (q) => {
  if (!q) return 99;
  const status = String(q.approvalStatus || q.state || q.status || "GENERADO").toUpperCase().trim();
  if (isCancelledState(status)) return 4;
  if (isQuotePendingApproval(q)) return 1;
  if (isDraftState(status)) return 2;
  if (isQuoteEmittedToSap(q) || ["APROBADO", "APROBADO_COMERCIAL", "APROBADO_CREDITOS"].includes(status)) return 3;
  return 2;
};

/**
 * Obtiene el valor numérico del documento o identificador para desempate
 */
export const getQuoteNumericIdentifier = (q) => {
  if (!q) return 0;
  const docDigits = String(q.docNumber || "").replace(/[^0-9]/g, "");
  if (docDigits && docDigits.length > 0) return parseInt(docDigits, 10);
  const sapDigits = String(q.sapDocNum || q.DocNum || "").replace(/[^0-9]/g, "");
  if (sapDigits && sapDigits.length > 0) return parseInt(sapDigits, 10);
  const idDigits = String(q.id || q._id || "").replace(/[^0-9]/g, "");
  if (idDigits && idDigits.length > 0) return parseInt(idDigits, 10);
  return 0;
};

/**
 * Obtiene la marca de tiempo (timestamp) más representativa para desempate cronológico
 */
export const getQuoteTimestamp = (q) => {
  if (!q) return 0;
  const rawDate = q.createdAt || q.docDate || q.updatedAt || q.DocDate || 0;
  if (!rawDate) return 0;
  const t = new Date(rawDate).getTime();
  return isNaN(t) ? 0 : t;
};

/**
 * Comparador de ordenamiento con PRIORIDAD:
 * 1° Pendientes de Aprobación
 * 2° Emitidos a SAP / Aprobados
 * Dentro de cada grupo: fecha más reciente primero (descendente) y número de documento descendente
 */
export const sortQuotesByPriority = (a, b) => {
  const scoreA = getQuotePriorityScore(a);
  const scoreB = getQuotePriorityScore(b);
  if (scoreA !== scoreB) {
    return scoreA - scoreB;
  }

  // Desempate 1: Fecha más reciente primero (descendente)
  const timeA = getQuoteTimestamp(a);
  const timeB = getQuoteTimestamp(b);
  if (timeA !== timeB) {
    return timeB - timeA;
  }

  // Desempate 2: Número de documento descendente
  const numA = getQuoteNumericIdentifier(a);
  const numB = getQuoteNumericIdentifier(b);
  return numB - numA;
};

const cleanNumFast = (str) => {
  if (!str) return null;
  const s = String(str)
    .replace(/^COT-(?:WEB-)?0*/i, "")
    .replace(/^0+/, "")
    .trim();
  return s && !isNaN(Number(s)) ? Number(s) : null;
};

export const isMatchingDoc = (a, b) => {
  if (!a || !b) return false;

  // Si uno de los dos es un valor primitivo (ID o docNumber en string)
  if (typeof a !== "object" || typeof b !== "object") {
    const strVal = String(typeof a !== "object" ? a : b).trim().toLowerCase();
    const objVal = typeof a === "object" ? a : b;
    if (!strVal || !objVal) return false;
    const ids = [
      objVal.docNumber,
      objVal.id,
      objVal.sapDocNum,
      objVal.DocNum,
      objVal.quoteId,
    ].filter(Boolean).map(x => String(x).trim().toLowerCase());
    if (ids.includes(strVal)) return true;

    // Normalización de números ("COT-WEB-000324" <-> "COT-000324" <-> 324)
    const strNum = cleanNumFast(strVal);
    if (strNum !== null) {
      for (const rawId of ids) {
        if (cleanNumFast(rawId) === strNum) return true;
      }
    }

    const cleanStrNoPrefix = strVal.replace(/^cot-web-|^cot-/, "");
    for (const rawId of ids) {
      const idNoPrefix = rawId.replace(/^cot-web-|^cot-/, "");
      if (cleanStrNoPrefix && idNoPrefix && cleanStrNoPrefix === idNoPrefix) return true;
    }

    return false;
  }

  // Si ambos son objetos:
  const aId = a.id !== undefined && a.id !== null ? String(a.id).trim() : "";
  const bId = b.id !== undefined && b.id !== null ? String(b.id).trim() : "";
  if (aId && bId && aId.toLowerCase() === bId.toLowerCase()) return true;

  // Comparar IDs numéricos estrictos si uno o ambos son números
  const aNumId = aId && !isNaN(Number(aId)) ? Number(aId) : null;
  const bNumId = bId && !isNaN(Number(bId)) ? Number(bId) : null;
  if (aNumId !== null && bNumId !== null && aNumId === bNumId) return true;

  const aDoc = a.docNumber ? String(a.docNumber).trim() : "";
  const bDoc = b.docNumber ? String(b.docNumber).trim() : "";
  if (aDoc && bDoc && aDoc.toLowerCase() === bDoc.toLowerCase()) return true;

  // Coincidencia por sapDocNum / DocNum de SAP
  const aSap = a.sapDocNum || a.DocNum || a.totals?.sapDocNum || a.totals?.DocNum || null;
  const bSap = b.sapDocNum || b.DocNum || b.totals?.sapDocNum || b.totals?.DocNum || null;
  if (aSap && bSap && String(aSap).trim() === String(bSap).trim()) return true;

  const aCleanNum = cleanNumFast(aDoc) || aNumId;
  const bCleanNum = cleanNumFast(bDoc) || bNumId;
  if (aCleanNum !== null && bCleanNum !== null && aCleanNum === bCleanNum) {
    return true;
  }

  // Extraer todos los identificadores posibles de cualquier entidad
  const getIdentifiers = (item) => {
    if (!item) return [];
    if (typeof item !== "object") {
      const s = String(item).trim();
      return s ? [s] : [];
    }
    const ids = [];
    if (item.docNumber) ids.push(String(item.docNumber).trim());
    if (item.id !== undefined && item.id !== null) ids.push(String(item.id).trim());
    if (item.sapDocNum) ids.push(String(item.sapDocNum).trim());
    if (item.DocNum) ids.push(String(item.DocNum).trim());
    if (item.quoteId) ids.push(String(item.quoteId).trim());
    return ids;
  };

  const aList = getIdentifiers(a);
  const bList = getIdentifiers(b);

  if (aList.length === 0 || bList.length === 0) return false;

  // Coincidencia directa insensible a mayúsculas
  for (const aVal of aList) {
    for (const bVal of bList) {
      if (aVal.toLowerCase() === bVal.toLowerCase()) return true;
    }
  }

  // Normalización de números quitando prefijos ("COT-", "COT-WEB-", ceros a la izquierda)
  const cleanNum = (str) => {
    if (!str) return "";
    return String(str)
      .replace(/^COT-(?:WEB-)?0*/i, "")
      .replace(/^0+/, "")
      .trim();
  };

  for (const aVal of aList) {
    const cleanA = cleanNum(aVal);
    if (!cleanA) continue;
    for (const bVal of bList) {
      const cleanB = cleanNum(bVal);
      if (cleanB && cleanA.toLowerCase() === cleanB.toLowerCase()) {
        return true;
      }
    }
  }

  return false;
};

const DELETED_QUOTES_STORAGE_KEY = "grupoLeon_deleted_quote_ids";
const deletedQuoteIdsMemory = new Set();

const loadDeletedQuoteIdsSet = () => {
  try {
    const raw = sessionStorage.getItem(DELETED_QUOTES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((id) => deletedQuoteIdsMemory.add(String(id).toUpperCase()));
      }
    }
  } catch {}
  return deletedQuoteIdsMemory;
};

export const markQuoteAsDeleted = (target) => {
  if (!target) return;
  const set = loadDeletedQuoteIdsSet();
  const addVal = (val) => {
    if (val === undefined || val === null) return;
    const s = String(val).trim().toUpperCase();
    if (!s) return;
    set.add(s);
    const m = s.match(/(\d+)$/);
    if (m) {
      const num = Number(m[1]);
      if (num > 0) {
        set.add(String(num));
        set.add(`COT-WEB-${String(num).padStart(6, "0")}`);
      }
    }
  };
  if (typeof target === "object") {
    addVal(target.id);
    addVal(target.docNumber);
    addVal(target.quoteId);
  } else {
    addVal(target);
  }
  try {
    sessionStorage.setItem(DELETED_QUOTES_STORAGE_KEY, JSON.stringify(Array.from(set).slice(-300)));
  } catch {}
};

export const isQuoteMarkedDeleted = (q) => {
  if (!q) return false;
  const set = loadDeletedQuoteIdsSet();
  if (set.size === 0) return false;
  const checkVal = (val) => {
    if (val === undefined || val === null) return false;
    const s = String(val).trim().toUpperCase();
    if (!s) return false;
    if (set.has(s)) return true;
    const m = s.match(/^COT-WEB-0*(\d+)$/i);
    if (m && set.has(String(Number(m[1])))) return true;
    return false;
  };
  if (typeof q === "object") {
    return checkVal(q.id) || checkVal(q.docNumber) || checkVal(q.quoteId);
  }
  return checkVal(q);
};

export const safeSetLocalQuotes = (quotesList) => {
  try {
    if (!quotesList) {
      localStorage.setItem("grupoLeon_local_quotes", "[]");
      return;
    }
    const rawList = typeof quotesList === "string" ? JSON.parse(quotesList) : quotesList;
    if (!Array.isArray(rawList)) {
      localStorage.setItem("grupoLeon_local_quotes", "[]");
      return;
    }

    // Deduplicar y excluir cualquier cotización marcada como eliminada para que JAMÁS reviva desde localStorage
    const deduped = [];
    for (const q of rawList) {
      if (isQuoteMarkedDeleted(q)) continue;
      if (!deduped.some(existing => isMatchingDoc(existing, q))) {
        deduped.push(q);
      }
    }

    const trimmed = deduped.slice(0, 80);
    localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(trimmed));
  } catch (err) {
    console.warn("⚠️ [localStorage] No se pudo persistir cotizaciones locales:", err?.message);
  }
};

export function QuoteApprovalPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const today = format(new Date(), "EEEE, d 'de' MMMM 'del' yyyy", { locale: es });
  const hasAccess = useHasAccess();
  const isAdmin = useIsAdmin();

  const { username: authUsername, userId: authUserId, role: authRole, salesEmployeeCode: authSalesCode } = useAuthStore();
  const localUser = (localStorage.getItem("username") || localStorage.getItem("userId") || "").toLowerCase();
  const localRole = (localStorage.getItem("role") || "").toUpperCase();
  const userRoleUpper = String(authRole || localRole || "").toUpperCase().trim();
  const isVerifierOrAdminRole =
    userRoleUpper.startsWith("ADMIN") ||
    userRoleUpper.includes("DIGIT") ||
    userRoleUpper.includes("FACTUR") ||
    userRoleUpper.includes("SUPERVIS") ||
    userRoleUpper.includes("CREDIT") ||
    userRoleUpper.includes("COBRAN") ||
    userRoleUpper.includes("GERENC") ||
    userRoleUpper.includes("SISTEMA") ||
    userRoleUpper.includes("JEFE");

  const hasApprovalPrivileges =
    hasAccess("POST /quotes/approval") ||
    hasAccess("POST /quotations/approve") ||
    hasAccess("POST /quotes/sap/order") ||
    hasAccess("POST:/quotes/approval") ||
    hasAccess("POST:/quotes/sap/order");

  const isMasterAdminId = [2, 10, 12, 15, 16, 17, 35, 42].includes(Number(authUserId || localStorage.getItem("userId")));
  const isRoleAdmin = isVerifierOrAdminRole || isAdmin;
  const isAdminUser = Boolean(isRoleAdmin || hasApprovalPrivileges || isMasterAdminId);
  const canApproveTaxOnlySap = useCanEmitTaxOnlyToSap();
  const canForceUnlock = useCanForceUnlockQuote();
  // Únicos Administradores Maestros para ver/gestionar borradores globales: Misael (12) y Enrique (10)
  const isMasterAdminUser = useIsDraftMasterAdmin();
  const isSellerUser = !isAdminUser;

  // 🛡️ Permiso granular para ver / gestionar la bandeja de borradores
  const canViewDrafts = Boolean(
    isMasterAdminUser ||
    isMasterAdminId ||
    hasAccess("GET /quotes/drafts") ||
    hasAccess("GET:/quotes/drafts") ||
    hasAccess("/quotes/drafts") ||
    hasAccess("GET /quotes/draft") ||
    hasAccess("GET:/quotes/draft")
  );

  // 🛡️ Permiso granular estricto para ver quién aprobó el proceso y/o envió el pedido a SAP
  // (Configurable por perfil sin bypass de administrador ni alteración al flujo de facturación)
  const authEndpoints = useAuthStore((state) => state.endpoints);
  const canViewApprovalAudit = Boolean(
    hasAccess("GET /quotes/approval-audit") &&
    hasGranularApprovalAuditAccess(authEndpoints)
  );
  const activeCurrentUsername = (authUsername || localStorage.getItem("username") || "").toLowerCase().trim();
  const activeCurrentUserId = authUserId || localStorage.getItem("userId");

  // 🔥 Precalienta la sesión personal SAP B1 apenas Facturación/Admin ingresa al módulo
  useEffect(() => {
    if (!isAdminUser) return;
    const warmKey = `${activeCurrentUserId || ""}:${activeCurrentUsername || ""}`;
    warmUpUserSapSession(warmKey);
  }, [isAdminUser, activeCurrentUserId, activeCurrentUsername]);

  const { data: serverQuotes, isLoading: isServerLoading, refetch: refetchServerQuotes } = useGetQuotes({
    limit: 50,
    viewerUserId: activeCurrentUserId || undefined,
    viewerUsername: activeCurrentUsername || undefined,
  });

  const handleLoadQuote = (q) => {
    const qStatus = q?.approvalStatus || q?.state || q?.status || "";
    if (isDraftState(qStatus)) {
      const lockPrimary = checkDraftEditLock(q?.docNumber || q?.id, activeCurrentUserId, activeCurrentUsername);
      const lockSecondary = q?.id ? checkDraftEditLock(q.id, activeCurrentUserId, activeCurrentUsername) : { isLockedByOther: false };
      const activeLock = lockPrimary.hasActiveLock ? lockPrimary : lockSecondary;
      if (activeLock.isLockedByOther) {
        toast({
          title: "✍️ Borrador en edición activa",
          description: `${activeLock.lockInfo?.lockedByUsername || "Otro usuario"} está editando este borrador ahora mismo. Ábrelo en detalle para verlo en solo lectura${isMasterAdminUser ? " o tomar control" : ""}.`,
          status: "warning",
          duration: 4500,
          isClosable: true,
        });
        return;
      }
    }
    if (typeof useQuoteStore.getState().loadQuote === "function") {
      useQuoteStore.getState().loadQuote(q);
    } else if (typeof useQuoteStore.getState().setQuoteData === "function") {
      useQuoteStore.getState().setQuoteData(q);
    } else {
      if (q.client) useQuoteStore.getState().setClient(q.client);
      if (q.products) useQuoteStore.getState().setProducts(q.products);
      if (q.comment || q.comments || q.Comments) useQuoteStore.getState().setComment(q.comment || q.comments || q.Comments);
    }
    navigate("/newquotes");
  };

  const [quotes, setQuotes] = useState(() => {
    try {
      const stored = localStorage.getItem("grupoLeon_local_quotes");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.filter((q) => {
            if (isQuoteMarkedDeleted(q)) return false;
            const qSt = q?.approvalStatus || q?.state || q?.status || "GENERADO";
            if (isAutosaveState(qSt)) {
              return isDraftOwnedByUser(q, { userId: activeCurrentUserId, username: activeCurrentUsername });
            }
            if (isDraftState(qSt)) {
              return isMasterAdminUser || isDraftOwnedByUser(q, { userId: activeCurrentUserId, username: activeCurrentUsername });
            }
            if (isAdminUser) return true;
            return isDraftOwnedByCurrentUser(q, activeCurrentUsername, activeCurrentUserId, authSalesCode);
          });
        }
      }
    } catch {}
    return [];
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [isDeepSearching, setIsDeepSearching] = useState(false);
  const [selectedTab, setSelectedTab] = useState("ALL");
  const [selectedQuote, setSelectedQuote] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [pdfQuote, setPdfQuote] = useState(null);
  const [whatsAppQuote, setWhatsAppQuote] = useState(null);
  const [deleteConfirmDoc, setDeleteConfirmDoc] = useState(null);
  const [observeQuoteTarget, setObserveQuoteTarget] = useState(null);
  const [quoteLocks, setQuoteLocks] = useState(() => getActiveQuoteLocks());
  const [draftEditLocks, setDraftEditLocks] = useState(() => getActiveDraftEditLocks());
  const [lockAlertTarget, setLockAlertTarget] = useState(null);

  useEffect(() => {
    syncActiveLocksFromRest();
    syncDraftEditLocksFromRest();
    const handleLocksUpdate = () => {
      setQuoteLocks(getActiveQuoteLocks());
    };
    const handleDraftLocksUpdate = () => {
      setDraftEditLocks(getActiveDraftEditLocks());
    };
    window.addEventListener("quoteLocksUpdated", handleLocksUpdate);
    window.addEventListener("draftEditLocksUpdated", handleDraftLocksUpdate);
    return () => {
      window.removeEventListener("quoteLocksUpdated", handleLocksUpdate);
      window.removeEventListener("draftEditLocksUpdated", handleDraftLocksUpdate);
    };
  }, []);

  // Si el usuario no tiene permiso de ver borradores y estaba en esa pestaña, regresar a 'ALL'
  useEffect(() => {
    if (!canViewDrafts && selectedTab === "GENERADO") {
      setSelectedTab("ALL");
    }
  }, [canViewDrafts, selectedTab]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(isAdminUser ? 10 : 10);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [highlightedDocId, setHighlightedDocId] = useState(null);
  const [autoOpenDocId, setAutoOpenDocId] = useState(null);
  const { data: sellersResponse } = useSellersData();
  const sellersList = useMemo(() => {
    if (!sellersResponse) return [];
    if (Array.isArray(sellersResponse)) return sellersResponse;
    if (Array.isArray(sellersResponse.sellers)) return sellersResponse.sellers;
    if (Array.isArray(sellersResponse.data)) return sellersResponse.data;
    return [];
  }, [sellersResponse]);

  const mySapSellerPrefix = useMemo(() => {
    if (!authSalesCode || !sellersResponse) return null;
    const list = Array.isArray(sellersResponse) ? sellersResponse : (sellersResponse?.sellers || []);
    const mySap = list.find(s => Number(s.SalesEmployeeCode ?? s.value) === Number(authSalesCode));
    const match = String(mySap?.SalesEmployeeName || mySap?.label || "").match(/^(\d+)\./);
    return match ? match[1] : null;
  }, [authSalesCode, sellersResponse]);
  
  // Sincronización automática de fecha diaria oficial de Perú (cambio de medianoche 11:59:59 PM -> 00:00:00 AM)
  const [currentPeruDate, setCurrentPeruDate] = useState(() => getTodayPeruDateString());

  useEffect(() => {
    const checkPeruDateChange = () => {
      const today = getTodayPeruDateString();
      if (today !== currentPeruDate) {
        setCurrentPeruDate(today);
        queryClient.invalidateQueries({ queryKey: ["quotes"] });
      }
    };

    checkPeruDateChange();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkPeruDateChange();
      }
    };

    const interval = setInterval(checkPeruDateChange, 30000);
    window.addEventListener("focus", checkPeruDateChange);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", checkPeruDateChange);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [currentPeruDate, queryClient]);

  const [processModal, setProcessModal] = useState({
    isOpen: false,
    title: "",
    sub: "",
    step: "",
    icon: Zap,
  });

  const [searchParams] = useSearchParams();
  const searchParamValue = searchParams.get("search");
  const autoOpenedTargetRef = useRef(null);

  // Sincronizar automáticamente el término de búsqueda solo si viene explícitamente en la URL (?search=...)
  useEffect(() => {
    if (searchParamValue) {
      const term = String(searchParamValue).trim();
      if (term) {
        setSearchQuery(term);
        setSelectedTab("ALL");
        setHighlightedDocId(term);
      }
    }
  }, [searchParamValue]);

  useEffect(() => {
    const handleHighlight = (e) => {
      const id = e?.detail?.docId || e?.detail?.id;
      const shouldOpenDetail = Boolean(e?.detail?.openDetail);
      if (id) {
        const idStr = String(id).trim();
        setHighlightedDocId(idStr);
        // Resaltar la fila temporalmente en la tabla (5.5s) sin abrir modal
        setTimeout(() => setHighlightedDocId(null), 5500);

        // SOLO abrir el drawer si el evento viene explícitamente con openDetail: true (ej: clic en notificación push)
        if (shouldOpenDetail) {
          autoOpenedTargetRef.current = null;
          setAutoOpenDocId(idStr);
        }
      }
    };
    window.addEventListener("quoteHighlight", handleHighlight);
    return () => window.removeEventListener("quoteHighlight", handleHighlight);
  }, []);

  // Búsqueda profunda en servidor/SAP cuando se especifique un término relevante (mínimo 3 letras o número específico)
  useEffect(() => {
    const queryTerm = searchQuery.trim();
    const cleanDigits = queryTerm.replace(/[^0-9]/g, "");
    // Si la búsqueda está vacía o es muy corta (<3 letras) y no es numérica, la búsqueda instantánea en memoria local es inmediata y suficiente
    if (!queryTerm || (queryTerm.length < 3 && cleanDigits.length < 3 && !queryTerm.startsWith("#"))) {
      setIsDeepSearching(false);
      return;
    }

    let isCurrent = true;
    const timer = setTimeout(async () => {
      try {
        if (isCurrent) setIsDeepSearching(true);
        const results = await getQuotes({ search: queryTerm });
        if (isCurrent && Array.isArray(results) && results.length > 0) {
          const filteredResults = results.filter((r) => {
            if (isQuoteMarkedDeleted(r)) return false;
            const rSt = r?.approvalStatus || r?.state || r?.status || "GENERADO";
            if (isAutosaveState(rSt)) {
              return isDraftOwnedByUser(r, { userId: activeCurrentUserId, username: activeCurrentUsername });
            }
            if (isDraftState(rSt)) {
              return isMasterAdminUser || isDraftOwnedByUser(r, { userId: activeCurrentUserId, username: activeCurrentUsername });
            }
            return true;
          });
          if (searchParamValue) {
            const term = String(searchParamValue).trim();
            const match = filteredResults.find(r =>
              isMatchingDoc(r, term) ||
              String(r.docNumber || "").toLowerCase().includes(term.toLowerCase()) ||
              String(r.id || "") === term
            );
            if (match) {
              autoOpenedTargetRef.current = term;
              setSelectedQuote(match);
              setIsDetailOpen(true);
            }
          }
          setQuotes(prev => {
            const seen = new Set(prev.map(q => String(q.docNumber || q.id)));
            const added = [];
            for (const r of filteredResults) {
              const k = String(r.docNumber || r.id);
              if (!seen.has(k)) {
                added.push(r);
                seen.add(k);
              }
            }
            if (added.length > 0) {
              return [...added, ...prev];
            }
            return prev;
          });
        }
      } catch (e) {
      } finally {
        if (isCurrent) setIsDeepSearching(false);
      }
    }, 550);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [searchQuery, isMasterAdminUser, activeCurrentUserId, activeCurrentUsername]);

  const handleRefresh = async (showToast = false) => {
    setIsRefreshing(true);
    try {
      await refetchServerQuotes();
      syncQuotes();
      if (showToast === true) {
        const toastId = "sync-quotes-toast";
        if (!toast.isActive(toastId)) {
          toast({
            id: toastId,
            title: "🔄 Sincronizado",
            description: "Lista de cotizaciones actualizada con el servidor y SAP.",
            status: "success",
            duration: 2000,
            isClosable: true,
            position: "top-right",
          });
        }
      }
    } catch (e) {
      syncQuotes();
    } finally {
      setTimeout(() => {
        setIsRefreshing(false);
      }, 400);
    }
  };

  // Jerarquía de estados: el mayor índice tiene mayor prioridad (más avanzado en el flujo)
  const STATUS_PRIORITY = [
    "AUTOGUARDADO", "BORRADOR", "GENERADO", "ENVIADO", "EN_PROCESO", "EN_EDICION",
    "OBSERVADO", "RECHAZADO", "PENDIENTE_GERENCIA", "APROBADO_COMERCIAL", "EN_FACTURACION", "ANULADO", "FACTURADO", "APROBADO", "EMITIDO", "EMITIDO_SAP", "PEDIDO_EMITIDO", "CERRADO"
  ];
  const getStatusPriority = (s) => STATUS_PRIORITY.indexOf(String(s || "BORRADOR").toUpperCase());

  const syncQuotes = () => {
    try {
      const stored = localStorage.getItem("grupoLeon_local_quotes");
      const local = stored ? JSON.parse(stored) : [];

      // Limpiar documentos fantasma vacíos (COT-000000 o sin items ni cliente)
      // y sanear cotizaciones no aprobadas que hayan arrastrado por error atributos de SAP
      // Limpiar documentos fantasma vacíos y cotizaciones ya emitidas a SAP de la memoria local
      let hadChanges = false;
      const cleanLocal = local.filter(q => {
        if (isQuoteMarkedDeleted(q)) {
          hadChanges = true;
          return false;
        }
        const isPhantom = String(q.docNumber || "").trim() === "COT-000000" && (!q.products || q.products.length === 0) && Number(q.totals?.grandTotalUSD || 0) === 0;
        if (isPhantom) return false;
        const qStatus = String(q.approvalStatus || q.state || q.status || "").toUpperCase().trim();
        const isEmitted = Boolean(q.sapDocNum || q.DocNum || q.isSapDirect || q.totals?.sapDocNum || q.totals?.DocNum || q.totals?.isSapDirect || qStatus === "EMITIDO" || qStatus === "PEDIDO_EMITIDO");
        // Purgar borradores locales viejos cuyos números ya hayan sido tomados oficialmente en SAP por otros clientes
        const isTakenInServer = Array.isArray(serverQuotes) && serverQuotes.some(sq => {
          const sqDoc = String(sq.docNumber || sq.id || "").toUpperCase().trim();
          const qDoc = String(q.docNumber || q.id || "").toUpperCase().trim();
          const sqIsOfficial = sq.isSapDirect || Boolean(sq.sapDocNum && Number(sq.sapDocNum) > 0) || sq.approvalStatus === "APROBADO" || sq.approvalStatus === "EMITIDO";
          if (!sqIsOfficial || sqDoc !== qDoc) return false;

          const sqClient = String(sq.clientDocument || sq.clientRuc || sq.clientName || "").toUpperCase().trim();
          const qClient = String(q.clientDocument || q.clientRuc || q.clientName || "").toUpperCase().trim();
          return sqClient && qClient && !sqClient.includes(qClient) && !qClient.includes(sqClient);
        });

        // Purgar borradores locales con COT-PENDIENTE / sin correlativo oficial:
        // 1) Si ya existe el borrador oficial en servidor (por draftSessionKey o mismo cliente/usuario, aunque haya cambiado el total al agregar ítems)
        // 2) O si el temporal sin número ya tiene > 15s de antigüedad y serverQuotes ya cargó (evita fantasmas COT-PENDIENTE heredados)
        const rawDocNorm = String(q.docNumber || "").toUpperCase().trim();
        const rawIdNorm = String(q.id || "").toUpperCase().trim();
        const isPlaceholder =
          !rawDocNorm ||
          ["COT-PENDIENTE", "COT-NUEVA", "COT-000000", "PENDIENTE"].includes(rawDocNorm) ||
          rawIdNorm.startsWith("DRAFT-");
        const qDraftKey = q.draftSessionKey || q._tempDraftKey || q.totals?.draftSessionKey || "";
        const qTs = new Date(q.updatedAt || q.createdAt || 0).getTime();
        const isExpiredPlaceholder =
          isPlaceholder &&
          Array.isArray(serverQuotes) &&
          (isNaN(qTs) || qTs <= 0 || Date.now() - qTs > 15000);

        const isStaleDraftLaunched = isPlaceholder && Array.isArray(serverQuotes) && serverQuotes.some(sq => {
          const sqDraftKey = sq.draftSessionKey || sq.totals?.draftSessionKey || "";
          if (qDraftKey && sqDraftKey && String(qDraftKey) === String(sqDraftKey)) {
            return true;
          }
          const sqClient = String(sq.clientDocument || sq.clientRuc || sq.clientName || "").toUpperCase().trim();
          const qClient = String(q.clientDocument || q.clientRuc || q.clientName || "").toUpperCase().trim();
          const sameClient = sqClient && qClient && (sqClient === qClient || sqClient.includes(qClient) || qClient.includes(sqClient));
          if (!sameClient) return false;
          const sqIsDraft = isDraftState(sq.approvalStatus || sq.state || sq.status);
          if (sqIsDraft) return true;
          const sameTotal = Math.abs(Number(sq.totals?.grandTotalUSD || sq.grandTotalUSD || 0) - Number(q.totals?.grandTotalUSD || q.grandTotalUSD || 0)) < 0.15;
          return sameTotal;
        });

        if (isEmitted || isTakenInServer || isStaleDraftLaunched || isExpiredPlaceholder) {
          hadChanges = true;
          return false;
        }
        return true;
      });

      // Deduplicar cleanLocal para que jamás existan dos borradores idénticos en memoria local
      const dedupedLocal = [];
      for (const q of cleanLocal) {
        if (!dedupedLocal.some(existing => isMatchingDoc(existing, q))) {
          dedupedLocal.push(q);
        } else {
          hadChanges = true;
        }
      }

      if (dedupedLocal.length !== local.length || hadChanges) {
        safeSetLocalQuotes(dedupedLocal);
      }

      if (serverQuotes && Array.isArray(serverQuotes)) {
        const validServerQuotes = serverQuotes.filter(q => {
          if (isQuoteMarkedDeleted(q)) return false;
          const isPhantom = String(q.docNumber || "").trim() === "COT-000000" && (!q.products || q.products.length === 0) && Number(q.totals?.grandTotalUSD || 0) === 0;
          if (isPhantom) return false;
          const qSt = q?.approvalStatus || q?.state || q?.status || "GENERADO";
          if (isDraftState(qSt) && !isMasterAdminUser && !isDraftOwnedByUser(q, { userId: activeCurrentUserId, username: activeCurrentUsername })) {
            return false;
          }
          return true;
        });

        // Solo preservar borradores locales que AÚN NO han sido sincronizados/eliminados en el servidor:
        // Si un borrador ya tiene correlativo oficial COT-WEB-XXXXXX (o id numérico de BD) y NO viene en serverQuotes,
        // significa que ya fue ELIMINADO en MySQL (a menos que acabe de crearse hace < 12s y siga en vuelo).
        const localDraftsOnly = dedupedLocal.filter(q => {
          if (isQuoteMarkedDeleted(q)) return false;
          const isDraft = isDraftState(q.approvalStatus || q.state || q.status);
          if (!isDraft) return false;
          const notInServer = !validServerQuotes.some(sq => {
            if (isMatchingDoc(sq, q)) return true;
            const qDraftKey = q.draftSessionKey || q._tempDraftKey || q.totals?.draftSessionKey || "";
            const sqDraftKey = sq.draftSessionKey || sq.totals?.draftSessionKey || "";
            if (qDraftKey && sqDraftKey && String(qDraftKey) === String(sqDraftKey)) return true;
            const isPlaceholderDoc =
              !q.docNumber ||
              ["COT-PENDIENTE", "COT-NUEVA", "COT-000000", "PENDIENTE"].includes(String(q.docNumber).toUpperCase().trim()) ||
              String(q.id || "").toUpperCase().trim().startsWith("DRAFT-");
            if (isPlaceholderDoc) {
              const sqClient = String(sq.clientDocument || sq.clientRuc || sq.clientName || "").toUpperCase().trim();
              const qClient = String(q.clientDocument || q.clientRuc || q.clientName || "").toUpperCase().trim();
              const sameClient = sqClient && qClient && (sqClient === qClient || sqClient.includes(qClient) || qClient.includes(sqClient));
              if (sameClient && isDraftState(sq.approvalStatus || sq.state || sq.status)) return true;
              const sameTotal = Math.abs(Number(sq.totals?.grandTotalUSD || sq.grandTotalUSD || 0) - Number(q.totals?.grandTotalUSD || q.grandTotalUSD || 0)) < 0.15;
              if (sameClient && sameTotal) return true;
            }
            return false;
          });
          if (!notInServer) return false;

          const docStr = String(q.docNumber || "").toUpperCase().trim();
          const hasServerWebCorrelative = /^COT-WEB-\d+$/i.test(docStr) || (q.id && !isNaN(Number(q.id)) && Number(q.id) > 0);
          if (hasServerWebCorrelative) {
            const lastTs = new Date(q.updatedAt || q.createdAt || 0).getTime();
            const isJustCreatedInFlight = !isNaN(lastTs) && (Date.now() - lastTs < 12000);
            if (!isJustCreatedInFlight) {
              // Fue eliminado en BD: no revivirlo desde localStorage
              return false;
            }
          }

          return !docStr.startsWith("TEST-") && isDraftOwnedByUser(q, { userId: activeCurrentUserId, username: activeCurrentUsername });
        });

        // Enriquecer cotizaciones del servidor con datos locales
        // REGLA DE PRIORIDAD DE ESTADO: si el localStorage tiene un estado más reciente
        // (por updatedAt) o más avanzado (por jerarquía de estados), el local prevalece.
        // Esto protege actualizaciones optimistas (OBSERVADO, RECHAZADO, etc.) del refresco del servidor.
        const enrichedServerQuotes = validServerQuotes.map(sq => {
          const matchedLocal = dedupedLocal.find(lq => isMatchingDoc(lq, sq));
          if (matchedLocal) {
            const sqItems = (sq.products && sq.products.length > 0) ? sq.products : (sq.items || []);
            const lqItems = (matchedLocal.products && matchedLocal.products.length > 0) ? matchedLocal.products : (matchedLocal.items || []);

            const sqStatus = sq.approvalStatus || sq.state || sq.status || "BORRADOR";
            const lqStatus = matchedLocal.approvalStatus || matchedLocal.state || matchedLocal.status || "BORRADOR";
            const sqUpdatedAt = sq.updatedAt ? new Date(sq.updatedAt).getTime() : 0;
            const lqUpdatedAt = matchedLocal.updatedAt ? new Date(matchedLocal.updatedAt).getTime() : 0;

            // REGLA DE MEZCLA DE ESTADO REALTIME:
            // 1. Si el servidor indica CANCELADO, ANULADO o COMPLETADO, SIEMPRE prevalece el servidor (estado oficial en SAP/BD).
            // 2. Si el usuario realizó una acción administrativa reciente (OBSERVADO, RECHAZADO, APROBADO) en los últimos 30s, el local prevalece firmemente sobre cualquier caché antiguo del servidor.
            // 3. Una cotización observada solo se considera "corregida" si el servidor tiene un timestamp POSTERIOR al momento en que se observó.
            const isCancelledOrClosedInServer = sqStatus === "CANCELADO" || sqStatus === "COMPLETADO" || sqStatus === "FACTURADO" || sqStatus === "CERRADO" || sqStatus === "CERRADO_SAP" || sqStatus === "ANULADO" || sqStatus === "RECHAZADO" || sq.isCancelled;
            const isObservationCorrected = lqStatus === "OBSERVADO" &&
              (sqStatus === "ENVIADO" || sqStatus === "APROBADO_COMERCIAL" || sqStatus === "APROBADO") &&
              sqUpdatedAt > (lqUpdatedAt + 2000);
            
            const isRecentAdminAction = (Date.now() - lqUpdatedAt < 30000) && (lqStatus === "OBSERVADO" || lqStatus === "RECHAZADO" || lqStatus === "APROBADO_COMERCIAL");
            const localIsMoreRecent = (lqUpdatedAt >= sqUpdatedAt) || isRecentAdminAction;
            
            const useLocalStatus = (localIsMoreRecent || isRecentAdminAction) && !isObservationCorrected && !isCancelledOrClosedInServer;
            const finalStatus = isCancelledOrClosedInServer ? sqStatus : (useLocalStatus ? lqStatus : sqStatus);

            return {
              ...matchedLocal,
              ...sq,
              docNumber: sq.docNumber || matchedLocal.docNumber || (sq.id ? `COT-WEB-${String(sq.id).padStart(6, '0')}` : null),
              // Estado: usa la fuente más reciente/confiable
              status: finalStatus,
              state: finalStatus,
              approvalStatus: finalStatus,
              isCancelled: sq.isCancelled || finalStatus === "CANCELADO" || finalStatus === "ANULADO",
              isSapDirect: (finalStatus === "ENVIADO" || finalStatus === "PENDIENTE_APROBACION" || finalStatus === "PENDIENTE_GERENCIA" || finalStatus === "BORRADOR" || finalStatus === "OBSERVADO" || finalStatus === "RECHAZADO")
                ? false
                : Boolean(sq.isSapDirect || sq.totals?.isSapDirect || matchedLocal.isSapDirect || matchedLocal.totals?.isSapDirect || sq.sapDocNum || matchedLocal.sapDocNum || finalStatus === "EMITIDO" || finalStatus === "EMITIDO_SAP"),
              sapDocNum: (finalStatus === "ENVIADO" || finalStatus === "PENDIENTE_APROBACION" || finalStatus === "PENDIENTE_GERENCIA" || finalStatus === "BORRADOR" || finalStatus === "OBSERVADO" || finalStatus === "RECHAZADO")
                ? null
                : (sq.sapDocNum || sq.totals?.sapDocNum || matchedLocal.sapDocNum || matchedLocal.totals?.sapDocNum || (sq.isSapDirect ? (sq.DocNum || sq.totals?.DocNum) : null)),
              DocNum: (finalStatus === "ENVIADO" || finalStatus === "PENDIENTE_APROBACION" || finalStatus === "PENDIENTE_GERENCIA" || finalStatus === "BORRADOR" || finalStatus === "OBSERVADO" || finalStatus === "RECHAZADO")
                ? null
                : ((sq.isSapDirect || sq.totals?.isSapDirect || matchedLocal.isSapDirect) ? (sq.DocNum || sq.totals?.DocNum || sq.sapDocNum || matchedLocal.DocNum || matchedLocal.sapDocNum) : (sq.DocNum || matchedLocal.DocNum || null)),
              // Campos de observación: si ya fue levantada (ENVIADO), limpiar la razón de observación antigua
              observationReason: (finalStatus === "ENVIADO" || finalStatus === "APROBADO_COMERCIAL" || finalStatus === "APROBADO" || finalStatus === "CANCELADO")
                ? null
                : (matchedLocal.observationReason || sq.observationReason || sq.rejectionReason),
              rejectionReason: (finalStatus === "ENVIADO" || finalStatus === "APROBADO_COMERCIAL" || finalStatus === "APROBADO" || finalStatus === "CANCELADO")
                ? null
                : (matchedLocal.rejectionReason || sq.rejectionReason),
              observedAt: (finalStatus === "ENVIADO" || finalStatus === "APROBADO_COMERCIAL" || finalStatus === "APROBADO" || finalStatus === "CANCELADO")
                ? null
                : (matchedLocal.observedAt || sq.observedAt),
              observedBy: (finalStatus === "ENVIADO" || finalStatus === "APROBADO_COMERCIAL" || finalStatus === "APROBADO" || finalStatus === "CANCELADO")
                ? null
                : (matchedLocal.observedBy || sq.observedBy),
              // Historial: combinar ambos orígenes preservando eventos y la hora VISTO más reciente por usuario
              historyLog: mergeHistoryLogs(sq.historyLog, matchedLocal.historyLog),
              viewedByAdmin: Boolean(sq.viewedByAdmin || matchedLocal.viewedByAdmin || sq.totals?.viewedByAdmin || matchedLocal.totals?.viewedByAdmin),
              viewedAt: sq.viewedAt || matchedLocal.viewedAt || sq.totals?.viewedAt || matchedLocal.totals?.viewedAt || null,
              lastViewedAt: (() => {
                const sqTs = sq.lastViewedAt || sq.totals?.lastViewedAt || "";
                const lqTs = matchedLocal.lastViewedAt || matchedLocal.totals?.lastViewedAt || "";
                return new Date(lqTs).getTime() > new Date(sqTs).getTime() ? lqTs : (sqTs || lqTs || null);
              })(),
              lastViewedBy: (() => {
                const sqTs = sq.lastViewedAt || sq.totals?.lastViewedAt || "";
                const lqTs = matchedLocal.lastViewedAt || matchedLocal.totals?.lastViewedAt || "";
                return new Date(lqTs).getTime() > new Date(sqTs).getTime()
                  ? (matchedLocal.lastViewedBy || matchedLocal.totals?.lastViewedBy || sq.lastViewedBy || null)
                  : (sq.lastViewedBy || sq.totals?.lastViewedBy || matchedLocal.lastViewedBy || null);
              })(),
              approvedBy: sq.approvedBy || matchedLocal.approvedBy || sq.totals?.approvedBy || matchedLocal.totals?.approvedBy || null,
              approvedByRole: sq.approvedByRole || matchedLocal.approvedByRole || sq.totals?.approvedByRole || matchedLocal.totals?.approvedByRole || null,
              approvedAt: sq.approvedAt || matchedLocal.approvedAt || sq.totals?.approvedAt || matchedLocal.totals?.approvedAt || null,
              emittedBy: sq.emittedBy || matchedLocal.emittedBy || sq.totals?.emittedBy || matchedLocal.totals?.emittedBy || null,
              emittedByRole: sq.emittedByRole || matchedLocal.emittedByRole || sq.totals?.emittedByRole || matchedLocal.totals?.emittedByRole || null,
              emittedAt: sq.emittedAt || matchedLocal.emittedAt || sq.totals?.emittedAt || matchedLocal.totals?.emittedAt || null,
              emittedSapUser: sq.emittedSapUser || matchedLocal.emittedSapUser || sq.totals?.emittedSapUser || matchedLocal.totals?.emittedSapUser || null,
              invoicedAt: (finalStatus === "CERRADO" || finalStatus === "CERRADO_SAP" || sq.hasInvoice === false)
                ? null
                : (sq.invoicedAt || sq.totals?.invoicedAt || matchedLocal.invoicedAt || matchedLocal.totals?.invoicedAt || null),
              sapClosedAt: sq.sapClosedAt || sq.totals?.sapClosedAt || matchedLocal.sapClosedAt || matchedLocal.totals?.sapClosedAt || null,
              cancelledAt: sq.cancelledAt || sq.totals?.cancelledAt || matchedLocal.cancelledAt || matchedLocal.totals?.cancelledAt || null,
              products: sqItems.length > 0 ? sqItems : lqItems,
              client: sq.client || matchedLocal.client,
              clientName: sq.clientName || matchedLocal.clientName,
              totals: (sq.totals && (sq.totals.grandTotalUSD || sq.totals.grandTotal || sq.totals.invoicedAt || sq.totals.sapUpdateDateVerified || sq.totals.sapInvoiceDocDate || sq.totals.sapInvoiceVerified || sq.totals.sapClosedAt || sq.totals.cancelledAt)) ? sq.totals : matchedLocal.totals,
              deliveryForm: cleanDeliveryForm(sq.deliveryForm || matchedLocal.deliveryForm || sq.selectedDeliveryForm || matchedLocal.selectedDeliveryForm || null),
              selectedDeliveryForm: cleanDeliveryForm(sq.selectedDeliveryForm || matchedLocal.selectedDeliveryForm || sq.deliveryForm || matchedLocal.deliveryForm || null),
              transport: sq.transport || matchedLocal.transport || sq.selectedTransport || matchedLocal.selectedTransport || null,
              selectedTransport: sq.selectedTransport || matchedLocal.selectedTransport || sq.transport || matchedLocal.transport || null,
              transportDirection: sq.transportDirection || matchedLocal.transportDirection || null,
              deliveryPoint: sq.deliveryPoint || matchedLocal.deliveryPoint || sq.selectedPoint || matchedLocal.selectedPoint || null,
              selectedPoint: sq.selectedPoint || matchedLocal.selectedPoint || sq.deliveryPoint || matchedLocal.deliveryPoint || null,
              paymentType: sq.paymentType || matchedLocal.paymentType || sq.selectedPaymentType || matchedLocal.selectedPaymentType || null,
              selectedPaymentType: sq.selectedPaymentType || matchedLocal.selectedPaymentType || sq.paymentType || matchedLocal.paymentType || null,
              saleCondition: sq.saleCondition || matchedLocal.saleCondition || sq.totals?.saleCondition || matchedLocal.totals?.saleCondition || null,
              documentType: sq.documentType || matchedLocal.documentType || sq.totals?.documentType || matchedLocal.totals?.documentType || null,
              isLetra: Boolean(sq.isLetra ?? matchedLocal.isLetra ?? sq.totals?.isLetra ?? matchedLocal.totals?.isLetra),
              creditTerm: sq.creditTerm || matchedLocal.creditTerm || sq.totals?.creditTerm || matchedLocal.totals?.creditTerm || null,
              comment: sq.comment || matchedLocal.comment || sq.comments || matchedLocal.comments || null,
              deliveryDate: sq.deliveryDate || matchedLocal.deliveryDate || null,
              opNum: sq.opNum || matchedLocal.opNum || sq.totals?.opNum || matchedLocal.totals?.opNum || null,
            };
          }
          return {
            ...sq,
            docNumber: sq.docNumber || (sq.id ? `COT-WEB-${String(sq.id).padStart(6, '0')}` : "COT-PENDIENTE"),
            historyLog: dedupeViewHistoryLogs(sq.historyLog),
          };
        });

        const merged = [];
        for (const item of [...enrichedServerQuotes, ...localDraftsOnly]) {
          const itemSt = item?.approvalStatus || item?.state || item?.status || "GENERADO";
          if (isDraftState(itemSt) && !isMasterAdminUser) {
            if (!isDraftOwnedByUser(item, { userId: activeCurrentUserId, username: activeCurrentUsername })) {
              continue;
            }
          } else if (!isAdminUser && !isDraftOwnedByCurrentUser(item, activeCurrentUsername, activeCurrentUserId, authSalesCode, mySapSellerPrefix)) {
            continue;
          }
          const hasDuplicate = merged.some(m => isMatchingDoc(m, item));
          if (!hasDuplicate) {
            merged.push(item);
          }
        }
        setQuotes(merged);
        safeSetLocalQuotes(merged);
      } else if (dedupedLocal.length > 0) {
        const validLocal = dedupedLocal.filter(q => {
          const notTest = !String(q.docNumber || "").startsWith("TEST-");
          if (!notTest) return false;
          const qSt = q?.approvalStatus || q?.state || q?.status || "GENERADO";
          if (isDraftState(qSt)) {
            return isMasterAdminUser || isDraftOwnedByUser(q, { userId: activeCurrentUserId, username: activeCurrentUsername });
          }
          return isAdminUser || isDraftOwnedByCurrentUser(q, activeCurrentUsername, activeCurrentUserId, authSalesCode, mySapSellerPrefix);
        });
        setQuotes(validLocal);
        safeSetLocalQuotes(validLocal);
      } else {
        setQuotes([]);
      }
    } catch (err) {
      console.error("Error sincronizando cotizaciones:", err);
    }
  };

  const loadQuotes = () => handleRefresh(false);

  useEffect(() => {
    syncQuotes();
  }, [serverQuotes, mySapSellerPrefix, isMasterAdminUser, activeCurrentUserId, activeCurrentUsername, isAdminUser]);

  // Escuchar eventos en vivo de actualización local (CERO necesidad de recargar / F5)
  useEffect(() => {
    const handleLocalUpdate = () => {
      try {
        const stored = localStorage.getItem("grupoLeon_local_quotes");
        const rawLocal = stored ? JSON.parse(stored) : [];
        const local = [];
        for (const q of (Array.isArray(rawLocal) ? rawLocal : [])) {
          if (isQuoteMarkedDeleted(q)) continue;
          if (!local.some(existing => isMatchingDoc(existing, q))) {
            local.push(q);
          }
        }

        if (serverQuotes && Array.isArray(serverQuotes)) {
          const activeServerQuotes = serverQuotes.filter(sq => {
            if (isQuoteMarkedDeleted(sq)) return false;
            const sqSt = sq?.approvalStatus || sq?.state || sq?.status || "GENERADO";
            if (isDraftState(sqSt) && !isMasterAdminUser && !isDraftOwnedByUser(sq, { userId: activeCurrentUserId, username: activeCurrentUsername })) {
              return false;
            }
            return true;
          });
          // CORRECCIÓN CRÍTICA: Cuando el localStorage se actualiza optimistamente,
          // el estado local DEBE prevalecer sobre el caché viejo del servidor.
          // Construir un mapa de datos locales para hacer el merge.
          const localMap = new Map();
          local.forEach(q => {
            if (q.docNumber) localMap.set(String(q.docNumber), q);
            if (q.id !== undefined && q.id !== null) localMap.set(String(q.id), q);
          });

          // Combinar: para cada cotización del servidor, si existe localmente, usar estado local (actualizado)
          const mergedWithLocal = activeServerQuotes.map(sq => {
            const localMatch = localMap.get(String(sq.docNumber || "")) || localMap.get(String(sq.id ?? ""));
            if (localMatch) {
              const isCancelledInServer = sq.approvalStatus === "CANCELADO" || sq.state === "CANCELADO" || sq.status === "CANCELADO" || sq.isCancelled;
              const finalStatus = isCancelledInServer ? "CANCELADO" : (localMatch.approvalStatus || localMatch.state || localMatch.status || sq.approvalStatus);
              return {
                ...localMatch,
                ...sq,
                docNumber: sq.docNumber || localMatch.docNumber || (sq.id ? `COT-WEB-${String(sq.id).padStart(6, '0')}` : null),
                status: finalStatus,
                state: finalStatus,
                approvalStatus: finalStatus,
                isCancelled: isCancelledInServer || Boolean(localMatch.isCancelled),
                isSapDirect: (finalStatus === "ENVIADO" || finalStatus === "PENDIENTE_APROBACION" || finalStatus === "PENDIENTE_GERENCIA" || finalStatus === "BORRADOR" || finalStatus === "OBSERVADO" || finalStatus === "RECHAZADO")
                  ? false
                  : Boolean(sq.isSapDirect || sq.totals?.isSapDirect),
                sapDocNum: (finalStatus === "ENVIADO" || finalStatus === "PENDIENTE_APROBACION" || finalStatus === "PENDIENTE_GERENCIA" || finalStatus === "BORRADOR" || finalStatus === "OBSERVADO" || finalStatus === "RECHAZADO")
                  ? null
                  : (sq.sapDocNum || sq.totals?.sapDocNum || (sq.isSapDirect ? (sq.DocNum || sq.totals?.DocNum) : null)),
                DocNum: (finalStatus === "ENVIADO" || finalStatus === "PENDIENTE_APROBACION" || finalStatus === "PENDIENTE_GERENCIA" || finalStatus === "BORRADOR" || finalStatus === "OBSERVADO" || finalStatus === "RECHAZADO")
                  ? null
                  : ((sq.isSapDirect || sq.totals?.isSapDirect) ? (sq.DocNum || sq.totals?.DocNum || sq.sapDocNum || sq.totals?.sapDocNum) : null),
                // Mantener datos ricos del servidor que no estén en local y preservar la hora VISTO más reciente
                historyLog: mergeHistoryLogs(sq.historyLog, localMatch.historyLog),
                viewedByAdmin: Boolean(sq.viewedByAdmin || localMatch.viewedByAdmin || sq.totals?.viewedByAdmin || localMatch.totals?.viewedByAdmin),
                viewedAt: sq.viewedAt || localMatch.viewedAt || sq.totals?.viewedAt || localMatch.totals?.viewedAt || null,
                lastViewedAt: (() => {
                  const sqTs = sq.lastViewedAt || sq.totals?.lastViewedAt || "";
                  const lqTs = localMatch.lastViewedAt || localMatch.totals?.lastViewedAt || "";
                  return new Date(lqTs).getTime() > new Date(sqTs).getTime() ? lqTs : (sqTs || lqTs || null);
                })(),
                lastViewedBy: (() => {
                  const sqTs = sq.lastViewedAt || sq.totals?.lastViewedAt || "";
                  const lqTs = localMatch.lastViewedAt || localMatch.totals?.lastViewedAt || "";
                  return new Date(lqTs).getTime() > new Date(sqTs).getTime()
                    ? (localMatch.lastViewedBy || localMatch.totals?.lastViewedBy || sq.lastViewedBy || null)
                    : (sq.lastViewedBy || sq.totals?.lastViewedBy || localMatch.lastViewedBy || null);
                })(),
                approvedBy: sq.approvedBy || localMatch.approvedBy || sq.totals?.approvedBy || localMatch.totals?.approvedBy || null,
                approvedByRole: sq.approvedByRole || localMatch.approvedByRole || sq.totals?.approvedByRole || localMatch.totals?.approvedByRole || null,
                approvedAt: sq.approvedAt || localMatch.approvedAt || sq.totals?.approvedAt || localMatch.totals?.approvedAt || null,
                emittedBy: sq.emittedBy || localMatch.emittedBy || sq.totals?.emittedBy || localMatch.totals?.emittedBy || null,
                emittedByRole: sq.emittedByRole || localMatch.emittedByRole || sq.totals?.emittedByRole || localMatch.totals?.emittedByRole || null,
                emittedAt: sq.emittedAt || localMatch.emittedAt || sq.totals?.emittedAt || localMatch.totals?.emittedAt || null,
                emittedSapUser: sq.emittedSapUser || localMatch.emittedSapUser || sq.totals?.emittedSapUser || localMatch.totals?.emittedSapUser || null,
                invoicedAt: (finalStatus === "CERRADO" || finalStatus === "CERRADO_SAP" || sq.hasInvoice === false)
                  ? null
                  : (sq.invoicedAt || sq.totals?.invoicedAt || localMatch.invoicedAt || localMatch.totals?.invoicedAt || null),
                sapClosedAt: sq.sapClosedAt || sq.totals?.sapClosedAt || localMatch.sapClosedAt || localMatch.totals?.sapClosedAt || null,
                cancelledAt: sq.cancelledAt || sq.totals?.cancelledAt || localMatch.cancelledAt || localMatch.totals?.cancelledAt || null,
                products: (sq.products && sq.products.length > 0) ? sq.products : (localMatch.products || localMatch.items || []),
                client: sq.client || localMatch.client,
                clientName: sq.clientName || localMatch.clientName,
                totals: (sq.totals && (sq.totals.grandTotalUSD || sq.totals.grandTotal || sq.totals.invoicedAt || sq.totals.sapUpdateDateVerified || sq.totals.sapInvoiceDocDate || sq.totals.sapInvoiceVerified || sq.totals.sapClosedAt || sq.totals.cancelledAt)) ? sq.totals : localMatch.totals,
                deliveryForm: cleanDeliveryForm(sq.deliveryForm || localMatch.deliveryForm || sq.selectedDeliveryForm || localMatch.selectedDeliveryForm || null),
                selectedDeliveryForm: cleanDeliveryForm(sq.selectedDeliveryForm || localMatch.selectedDeliveryForm || sq.deliveryForm || localMatch.deliveryForm || null),
                transport: sq.transport || localMatch.transport || sq.selectedTransport || localMatch.selectedTransport || null,
                selectedTransport: sq.selectedTransport || localMatch.selectedTransport || sq.transport || localMatch.transport || null,
                transportDirection: sq.transportDirection || localMatch.transportDirection || null,
                deliveryPoint: sq.deliveryPoint || localMatch.deliveryPoint || sq.selectedPoint || localMatch.selectedPoint || null,
                selectedPoint: sq.selectedPoint || localMatch.selectedPoint || sq.deliveryPoint || localMatch.deliveryPoint || null,
                paymentType: sq.paymentType || localMatch.paymentType || sq.selectedPaymentType || localMatch.selectedPaymentType || null,
                selectedPaymentType: sq.selectedPaymentType || localMatch.selectedPaymentType || sq.paymentType || localMatch.paymentType || null,
                saleCondition: sq.saleCondition || localMatch.saleCondition || sq.totals?.saleCondition || localMatch.totals?.saleCondition || null,
                documentType: sq.documentType || localMatch.documentType || sq.totals?.documentType || localMatch.totals?.documentType || null,
                isLetra: Boolean(sq.isLetra ?? localMatch.isLetra ?? sq.totals?.isLetra ?? localMatch.totals?.isLetra),
                creditTerm: sq.creditTerm || localMatch.creditTerm || sq.totals?.creditTerm || localMatch.totals?.creditTerm || null,
                comment: sq.comment || localMatch.comment || sq.comments || localMatch.comments || null,
                deliveryDate: sq.deliveryDate || localMatch.deliveryDate || null,
                opNum: sq.opNum || localMatch.opNum || sq.totals?.opNum || localMatch.totals?.opNum || null,
              };
            }
            return {
              ...sq,
              docNumber: sq.docNumber || (sq.id ? `COT-WEB-${String(sq.id).padStart(6, '0')}` : "COT-PENDIENTE"),
              historyLog: dedupeViewHistoryLogs(sq.historyLog),
            };
          });

          // Agregar docs locales que no estén en servidor (solo borradores nuevos en vuelo propios, nunca COT-PENDIENTE viejos ni borradores eliminados)
          const unsyncedLocal = local.filter(q => {
            if (isQuoteMarkedDeleted(q)) return false;
            const docStr = String(q.docNumber || "").toUpperCase().trim();
            const idStr = String(q.id || "").toUpperCase().trim();
            const isPlaceholderDoc =
              !docStr ||
              ["COT-PENDIENTE", "COT-NUEVA", "COT-000000", "PENDIENTE"].includes(docStr) ||
              idStr.startsWith("DRAFT-");
            const qDraftKey = q.draftSessionKey || q._tempDraftKey || q.totals?.draftSessionKey || "";

            const notInServer = !activeServerQuotes.some(sq => {
              if (isMatchingDoc(sq, q)) return true;
              const sqDraftKey = sq.draftSessionKey || sq.totals?.draftSessionKey || "";
              if (qDraftKey && sqDraftKey && String(qDraftKey) === String(sqDraftKey)) return true;
              if (isPlaceholderDoc) {
                const sqClient = String(sq.clientDocument || sq.clientRuc || sq.clientName || "").toUpperCase().trim();
                const qClient = String(q.clientDocument || q.clientRuc || q.clientName || "").toUpperCase().trim();
                const sameClient = sqClient && qClient && (sqClient === qClient || sqClient.includes(qClient) || qClient.includes(sqClient));
                if (sameClient && isDraftState(sq.approvalStatus || sq.state || sq.status)) return true;
              }
              return false;
            });
            if (!notInServer) return false;

            const lastTs = new Date(q.updatedAt || q.createdAt || 0).getTime();
            const isJustCreatedInFlight = !isNaN(lastTs) && (Date.now() - lastTs < 12000);
            const hasServerWebCorrelative = /^COT-WEB-\d+$/i.test(docStr) || (q.id && !isNaN(Number(q.id)) && Number(q.id) > 0);
            if ((hasServerWebCorrelative || isPlaceholderDoc) && !isJustCreatedInFlight) {
              return false;
            }
            const qSt = q?.approvalStatus || q?.state || q?.status || "GENERADO";
            if (isDraftState(qSt)) {
              return isDraftOwnedByUser(q, { userId: activeCurrentUserId, username: activeCurrentUsername });
            }
            return isAdminUser || isDraftOwnedByCurrentUser(q, activeCurrentUsername, activeCurrentUserId, authSalesCode, mySapSellerPrefix);
          });

          const merged = [];
          for (const item of [...mergedWithLocal, ...unsyncedLocal]) {
            const itemSt = item?.approvalStatus || item?.state || item?.status || "GENERADO";
            if (isDraftState(itemSt) && !isMasterAdminUser) {
              if (!isDraftOwnedByUser(item, { userId: activeCurrentUserId, username: activeCurrentUsername })) {
                continue;
              }
            } else if (!isAdminUser && !isDraftOwnedByCurrentUser(item, activeCurrentUsername, activeCurrentUserId, authSalesCode, mySapSellerPrefix)) {
              continue;
            }
            const hasDuplicate = merged.some(m => isMatchingDoc(m, item));
            if (!hasDuplicate) {
              merged.push(item);
            }
          }
          setQuotes(merged);
        } else {
          const validLocal = local.filter(q => {
            const qSt = q?.approvalStatus || q?.state || q?.status || "GENERADO";
            if (isDraftState(qSt)) {
              return isMasterAdminUser || isDraftOwnedByUser(q, { userId: activeCurrentUserId, username: activeCurrentUsername });
            }
            return isAdminUser || isDraftOwnedByCurrentUser(q, activeCurrentUsername, activeCurrentUserId, authSalesCode, mySapSellerPrefix);
          });
          setQuotes(validLocal);
        }
      } catch (err) {
        console.error("Error en listener localQuotesUpdated:", err);
      }
    };

    window.addEventListener("localQuotesUpdated", handleLocalUpdate);
    return () => window.removeEventListener("localQuotesUpdated", handleLocalUpdate);
  }, [serverQuotes, activeCurrentUsername, activeCurrentUserId, authSalesCode, mySapSellerPrefix, isAdminUser, isMasterAdminUser]);

  const DRAFT_STATUSES = ["BORRADOR", "GENERADO", "AUTOGUARDADO"];

  const handleDeleteQuote = async (id, currentStatus) => {
    const idStr = String(id);
    const isMatchingItem = (q) => {
      const qDocNum = q.docNumber ? String(q.docNumber) : "";
      const qId = q.id !== undefined && q.id !== null ? String(q.id) : "";
      return qDocNum === idStr || qId === idStr || isMatchingDoc(q, idStr);
    };

    // Si la cotización fue emitida a SAP, se retira de inmediato de la vista y almacenamiento local
    const targetQuote = quotes.find(isMatchingItem);
    const stUpper = String(currentStatus || targetQuote?.approvalStatus || targetQuote?.state || targetQuote?.status || "").toUpperCase();

    if (stUpper === "EMITIDO" || currentStatus === "EMITIDO") {
      setQuotes((prev) => prev.filter((q) => !isMatchingItem(q)));
      queryClient.setQueryData(["quotes"], (old) => (Array.isArray(old) ? old.filter((q) => !isMatchingItem(q)) : []));
      const saved = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
      const updated = saved.filter((q) => !isMatchingItem(q));
      localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(updated));
      window.dispatchEvent(new Event("localQuotesUpdated"));
      return;
    }

    if (isQuoteFromSap(targetQuote)) {
      toast({
        title: "⚠️ Acción no permitida",
        description: "Las cotizaciones de SAP Business One pertenecen a su propia base de datos y no pueden ser anuladas ni eliminadas desde el aplicativo.",
        status: "warning",
        duration: 4500,
        isClosable: true,
      });
      return;
    }

    if (
      targetQuote &&
      isDraftState(stUpper) &&
      !isMasterAdminUser &&
      !isDraftOwnedByUser(targetQuote, { userId: activeCurrentUserId, username: activeCurrentUsername })
    ) {
      toast({
        title: "🔒 Borrador protegido",
        description: "Solo el usuario que creó este borrador puede eliminarlo.",
        status: "warning",
        duration: 4500,
        isClosable: true,
      });
      return;
    }

    if (stUpper === "EMITIDO") {
      // ✅ Si la cotización fue EMITIDA a SAP, solo removerla de la vista de aprobaciones pendientes
      // SIN borrarla de la base de datos ni eliminar sus notificaciones
      setQuotes((prev) => prev.filter((q) => !isMatchingItem(q)));
      queryClient.setQueryData(["quotes"], (old) => {
        if (!Array.isArray(old)) return [];
        return old.filter((q) => !isMatchingItem(q));
      });
      queryClient.invalidateQueries({ queryKey: ["quotes"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      return;
    }

    const isAlreadyAnulado = stUpper === "ANULADO" || stUpper === "RECHAZADO" || stUpper.includes("ANULADO");
    const isDraft = !currentStatus || DRAFT_STATUSES.includes(currentStatus);
    // Si está APROBADO pero sin sapDocNum (nunca llegó a SAP), también es hard delete
    const isApprovedButNotInSap = (stUpper === "APROBADO" || stUpper === "APROBADO_COMERCIAL") && !targetQuote?.sapDocNum && !isQuoteFromSap(targetQuote);
    // Se borra físicamente si: era borrador, ya estaba anulada/rechazada, o está aprobada pero no emitida a SAP
    const isHardDelete = isDraft || isAlreadyAnulado || isApprovedButNotInSap;

    // Activar modal de carga únicamente si es anulación formal (en eliminación de borrador desaparece en 0ms)
    if (!isHardDelete) {
      setProcessModal({
        isOpen: true,
        title: "Anulando Cotización...",
        sub: `Documento ${id}`,
        step: "Cambiando a ANULADO en aplicativo...",
        icon: Trash2,
      });
    }

    // 1. ACTUALIZACIÓN OPTIMISTA INMEDIATA EN PANTALLA Y CACHÉ REACT QUERY (CERO F5)
    if (isHardDelete) {
      markQuoteAsDeleted(id);
      if (targetQuote) markQuoteAsDeleted(targetQuote);
      // 🛡️ Limpiar también si era un borrador activo sin quoteId o con el mismo cliente (evita que al eliminar el borrador quede en grupoLeon_active_draft)
      try {
        const storeState = useQuoteStore.getState();
        if (typeof storeState?.clearIfMatchesDeletedQuote === "function") {
          storeState.clearIfMatchesDeletedQuote(targetQuote || id);
          storeState.clearIfMatchesDeletedQuote(id);
        } else {
          const activeQId = storeState?.quoteId;
          const isDeletingDraft = isDraft || (targetQuote && isDraftState(targetQuote.approvalStatus || targetQuote.state || targetQuote.status));
          if (activeQId && (String(activeQId) === idStr || isMatchingDoc({ id: activeQId, docNumber: activeQId }, idStr) || (targetQuote && isMatchingDoc({ id: activeQId, docNumber: activeQId }, targetQuote)))) {
            storeState.clear();
          } else if (isDeletingDraft && !activeQId && storeState?.products?.length > 0) {
            storeState.clear();
          }
        }
      } catch (_) {}
      setQuotes((prev) => prev.filter((q) => !isMatchingItem(q) && !isQuoteMarkedDeleted(q)));
      queryClient.setQueriesData({ queryKey: ["quotes"] }, (old) => {
        if (!old) return old;
        if (Array.isArray(old)) return old.filter((q) => !isMatchingItem(q) && !isQuoteMarkedDeleted(q));
        if (Array.isArray(old.quotes)) return { ...old, quotes: old.quotes.filter((q) => !isMatchingItem(q) && !isQuoteMarkedDeleted(q)) };
        return old;
      });
    } else {
      const nowIso = new Date().toISOString();
      const adminName = authUsername || "Administrador";
      setQuotes((prev) =>
        prev.map((q) => {
          if (!isMatchingItem(q)) return q;
          const prevLogs = q.historyLog || [];
          return {
            ...q,
            status: "ANULADO",
            state: "ANULADO",
            approvalStatus: "ANULADO",
            cancelledAt: nowIso,
            cancelledBy: adminName,
            historyLog: [
              { status: "ANULADO", timestamp: nowIso, user: adminName, note: `❌ Cotización anulada por Administrador ${adminName}` },
              ...prevLogs,
            ],
          };
        })
      );
    }

    // 2. Persistir en localStorage
    const saved = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
    if (isHardDelete) {
      const updated = saved.filter((q) => !isMatchingItem(q) && !isQuoteMarkedDeleted(q));
      localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(updated));
      toast({
        title: "🗑️ Cotización Eliminada",
        description: `La cotización ${id} fue eliminada permanentemente del sistema al instante.`,
        status: "info",
        duration: 3000,
        isClosable: true,
      });
    } else {
      const nowIso = new Date().toISOString();
      const adminName = authUsername || "Administrador";
      const updated = saved.map((q) => {
        if (!isMatchingItem(q)) return q;
        const prevLogs = q.historyLog || [];
        return {
          ...q,
          status: "ANULADO",
          state: "ANULADO",
          approvalStatus: "ANULADO",
          cancelledAt: nowIso,
          cancelledBy: adminName,
          historyLog: [
            { status: "ANULADO", timestamp: nowIso, user: adminName, note: `❌ Cotización anulada por Administrador ${adminName}` },
            ...prevLogs,
          ],
        };
      });
      localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(updated));
      window.dispatchEvent(new Event("localQuotesUpdated"));
      toast({
        title: "❌ Cotización Anulada",
        description: `La cotización ${id} cambió su estado a ANULADO (APLICATIVO).`,
        status: "warning",
        duration: 4000,
        isClosable: true,
      });
    }

    // 2.5 Actualizar notificaciones asociadas a esta cotización en almacenamiento local
    try {
      const targetClient = (targetQuote?.clientName || "").trim().toUpperCase();
      const rawNotifs = localStorage.getItem("grupoLeon_notifications");
      const allNotifs = rawNotifs ? JSON.parse(rawNotifs) : [];
      const remainingNotifs = allNotifs.filter(n => {
        const nQuoteId = String(n.quoteId || "").trim().toUpperCase();
        const nId = String(n.id || "").trim().toUpperCase();
        const nTitle = String(n.title || "").toUpperCase();
        const nDesc = String(n.description || "").toUpperCase();
        const isMatchQuote = nQuoteId === idStr.toUpperCase() || nId === idStr.toUpperCase() || (idStr && nQuoteId.includes(idStr.toUpperCase()));
        const isMatchClient = targetClient && targetClient.length > 3 && (nDesc.includes(targetClient) || nTitle.includes(targetClient));
        const isInvalidOrNull = !n.quoteId || n.quoteId === "null" || nTitle.includes("- NULL");
        return !isMatchQuote && !isMatchClient && !isInvalidOrNull;
      });

      // Si es anulación, registrar la notificación para el vendedor
      if (!isHardDelete && targetQuote) {
        const sellerUser = targetQuote.createdByUsername || targetQuote.sellerName;
        const displayDocNumber = targetQuote.docNumber || `COT-WEB-${String(targetQuote.id).padStart(6, "0")}`;
        const nowIso = new Date().toISOString();
        const notifSellerObj = {
          id: `NOTIF-ANUL-${Date.now()}`,
          targetRole: "VENDEDOR",
          targetUsername: sellerUser,
          fromUsername: authUsername || "Administración / Facturación",
          fromUserId: null,
          quoteId: String(targetQuote.docNumber || targetQuote.id),
          title: `🚫 Cotización Anulada - ${displayDocNumber}`,
          description: `Tu cotización ${displayDocNumber} (${targetQuote.clientName || 'Cliente'}) fue anulada por ${authUsername || 'Administración'}.`,
          status: "ANULADO",
          read: false,
          createdAt: nowIso,
          timestamp: nowIso
        };
        remainingNotifs.unshift(notifSellerObj);
      }

      localStorage.setItem("grupoLeon_notifications", JSON.stringify(remainingNotifs));
      window.dispatchEvent(new Event("localNotificationsUpdated"));
    } catch (notifErr) {
      console.error("Error actualizando notificaciones locales:", notifErr);
    }

    // 3. Sincronizar en Backend (cierre inmediato del modal, sin pausa artificial)
    try {
      await deleteQuote(id, isHardDelete);
      queryClient.invalidateQueries({ queryKey: ["quotes"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    } catch (e) {
      console.error("Error eliminando cotización en el servidor:", e);
    } finally {
      if (!isHardDelete) {
        setProcessModal(prev => ({ ...prev, isOpen: false }));
      }
    }
  };

  const handleClearAll = () => {
    localStorage.setItem("grupoLeon_local_quotes", "[]");
    localStorage.setItem("grupoLeon_notifications", "[]");
    setQuotes([]);
    window.dispatchEvent(new Event("localQuotesUpdated"));
    window.dispatchEvent(new Event("localNotificationsUpdated"));
    queryClient.invalidateQueries({ queryKey: ["quotes"] });
    toast({
      title: "🧹 Historial Limpiado",
      description: "Se han eliminado todas las cotizaciones de prueba.",
      status: "info",
      duration: 3000,
      isClosable: true
    });
  };

  // ── RECALL: Vendedor retira solicitud que aún no fue abierta por administración ──
  const handleRecallQuote = async (quote) => {
    const docId = quote?.docNumber || quote?.id;
    if (!docId) return;

    const saved = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
    const target = quote || quotes.find(q => isMatchingDoc(q, docId)) || saved.find(q => isMatchingDoc(q, docId));

    // Regla Estricta: Si ya fue abierta por administración o está en revisión, el vendedor NO puede retirarla
    const lockCheck = checkQuoteLock(docId, authUserId, authUsername) || (target?.id ? checkQuoteLock(target.id, authUserId, authUsername) : { isLocked: false, isOwnLock: false, hasActiveLock: false });
    const isUnderReview = Boolean(lockCheck.isLocked) || Boolean(quoteLocks[String(docId)]) || Boolean(target?.id && quoteLocks[String(target.id)]);
    const hasAdminViewHistory = Array.isArray(target?.historyLog) && target.historyLog.some(h => 
      h.status === "VISTO" || (h.note && (h.note.includes("abierta y leída") || h.note.includes("👁️")))
    );
    const isViewed = Boolean(
      target?.viewedByAdmin ||
      target?.totals?.viewedByAdmin ||
      (target?.adminViewCount && Number(target.adminViewCount) > 0) ||
      (target?.totals?.adminViewCount && Number(target.totals.adminViewCount) > 0) ||
      target?.viewedAt ||
      target?.totals?.viewedAt ||
      hasAdminViewHistory
    );

    if (isUnderReview || isViewed) {
      toast({
        title: "No se puede retirar la cotización",
        description: "Esta cotización ya fue abierta o está en revisión por administración. Solo podrá editarse si recibe una observación.",
        status: "warning",
        duration: 5000,
        isClosable: true,
      });
      return;
    }

    const idStr = String(docId);
    setProcessModal({
      isOpen: true,
      title: "Retirando Solicitud...",
      sub: `Cotización ${idStr}`,
      step: "Abriendo editor comercial...",
      icon: Undo2,
    });

    const nowIso = new Date().toISOString();
    const recallUser = authUsername || "vendedor";
    const prevLogs = target?.historyLog || [];
    const version = (target?.quoteVersion || 1);
    const newLog = { status: "EN_EDICION", timestamp: nowIso, user: recallUser, note: `↩️ Solicitud retirada por el vendedor para corrección (v${version})` };
    const updatedHistory = [newLog, ...prevLogs];

    const recallFields = {
      status: "EN_EDICION",
      state: "EN_EDICION",
      approvalStatus: "EN_EDICION",
      quoteVersion: version,
      recalledAt: nowIso,
      recalledBy: recallUser,
      historyLog: updatedHistory
    };

    const isEmittedToSap = Boolean(target?.sapDocNum || target?.approvalStatus === "EMITIDO" || target?.state === "EMITIDO");
    const fallbackDocNum = isEmittedToSap
      ? (target?.docNumber && !String(target.docNumber).includes("WEB") && !String(target.docNumber).includes("PENDIENTE") ? target.docNumber : `COT-${String(target?.sapDocNum || docId).padStart(6, '0')}`)
      : (target?.docNumber && !String(target.docNumber).match(/^COT-0+\d+$/i) ? target.docNumber : (target?.id ? `COT-WEB-${String(target.id).padStart(6, '0')}` : null));

    const fullRecallDoc = {
      ...(target || {}),
      id: target?.id || docId,
      docNumber: fallbackDocNum,
      ...recallFields
    };

    try {
      await updateQuote(fullRecallDoc);
      queryClient.invalidateQueries({ queryKey: ["quotes"] });
    } catch (e) {
      console.error("Error retirando cotización:", e);
    } finally {
      setTimeout(() => setProcessModal(prev => ({ ...prev, isOpen: false })), 450);
    }

    const updated = saved.some(q => isMatchingDoc(q, docId))
      ? saved.map(q => (isMatchingDoc(q, docId) && !q.viewedByAdmin ? { ...q, ...recallFields } : q))
      : [fullRecallDoc, ...saved];

    localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(updated));
    window.dispatchEvent(new Event("localQuotesUpdated"));

    const recalledDoc = updated.find(q => isMatchingDoc(q, docId)) || fullRecallDoc;
    const tieneLineas = Boolean(recalledDoc?.products?.length || recalledDoc?.items?.length);

    if (!recalledDoc || !tieneLineas) {
      toast({
        title: "No se pudo cargar la cotización",
        description: `${idStr} quedó marcada como retirada, pero no se encontraron sus artículos para editar. Ábrela desde el historial.`,
        status: "warning",
        duration: 6000,
        isClosable: true
      });
      return;
    }

    useQuoteStore.getState().setQuoteData(recalledDoc);

    toast({
      title: "↩️ Cotización Retirada para Corrección",
      description: `La solicitud ${idStr} fue retirada antes de que el Administrador la abriera. Se cargó en tu formulario para corregir.`,
      status: "info",
      duration: 5000,
      isClosable: true
    });
    navigate("/newquotes");
  };

  // ── OBSERVE: Enrique abre modal para devolver con observación al vendedor ──
  const handleObserveQuote = (quoteOrDocId) => {
    let quoteObj = quoteOrDocId;
    if (typeof quoteOrDocId === "string") {
      const saved = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
      quoteObj = quotes.find(q => isMatchingDoc(q, quoteOrDocId)) ||
        saved.find(q => isMatchingDoc(q, quoteOrDocId)) ||
        (selectedQuote && isMatchingDoc(selectedQuote, quoteOrDocId) ? selectedQuote : null) ||
        { id: quoteOrDocId, docNumber: quoteOrDocId };
    }
    setObserveQuoteTarget(quoteObj);
  };

  const handleConfirmObserve = async (docIdOrQuote, reason) => {
    const saved = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
    const nowIso = new Date().toISOString();
    const adminName = authUsername || "Administrador";
    const reasonText = typeof reason === "string" && reason.trim() ? reason.trim() : (typeof docIdOrQuote === "string" && docIdOrQuote.trim() ? docIdOrQuote.trim() : "Cotización observada para corrección");
    
    const docId = typeof docIdOrQuote === "object" ? (docIdOrQuote.docNumber || docIdOrQuote.id) : docIdOrQuote;

    // Buscar la cotización completa objetivo en quotes, en saved o en observeQuoteTarget
    const target =
      (typeof docIdOrQuote === "object" && docIdOrQuote ? docIdOrQuote : null) ||
      (observeQuoteTarget && isMatchingDoc(observeQuoteTarget, docId) ? observeQuoteTarget : null) ||
      quotes.find(q => isMatchingDoc(q, docId)) ||
      saved.find(q => isMatchingDoc(q, docId)) ||
      (selectedQuote && isMatchingDoc(selectedQuote, docId) ? selectedQuote : null) ||
      observeQuoteTarget;

    const prevLogs = target?.historyLog || [];
    const newLog = {
      status: "OBSERVADO",
      timestamp: nowIso,
      user: adminName,
      note: `💬 Devuelto por ${adminName}: ${reasonText}`
    };
    const updatedHistory = [newLog, ...prevLogs];

    // Resolver ID numérico real o docNumber canónico
    const rawId = target?.id || (typeof docIdOrQuote === "object" ? docIdOrQuote?.id : null);
    const numericId = (rawId && !isNaN(Number(rawId)) && Number(rawId) > 0) ? Number(rawId) : null;
    
    let rawDoc = String(target?.docNumber || (typeof docIdOrQuote === "object" ? docIdOrQuote?.docNumber : "") || docId || "").trim();
    const isPlaceholderDoc = !rawDoc || ["COT-PENDIENTE", "COT-NUEVA", "COT-000000", "PENDIENTE"].includes(rawDoc.toUpperCase());

    const isEmittedToSap = Boolean(target?.sapDocNum || target?.approvalStatus === "EMITIDO" || target?.state === "EMITIDO");
    
    let finalDocNumber = rawDoc;
    if (isEmittedToSap) {
      finalDocNumber = (rawDoc && !rawDoc.includes("WEB") && !isPlaceholderDoc) ? rawDoc : `COT-${String(target?.sapDocNum || numericId || 0).padStart(6, '0')}`;
    } else if (isPlaceholderDoc || !rawDoc.startsWith("COT-WEB-")) {
      finalDocNumber = numericId ? `COT-WEB-${String(numericId).padStart(6, '0')}` : (rawDoc && !isPlaceholderDoc ? rawDoc : "COT-PENDIENTE");
    }

    const backendLookupId = numericId || (finalDocNumber && !finalDocNumber.includes("PENDIENTE") ? finalDocNumber : (rawDoc || docId));

    setProcessModal({
      isOpen: true,
      title: "Devolviendo con Observación...",
      sub: `Cotización ${finalDocNumber}`,
      step: "Notificando al vendedor en tiempo real...",
      icon: MessageSquareWarning,
    });

    const fullObservedDoc = {
      ...(target || {}),
      id: numericId || target?.id || docId,
      docNumber: finalDocNumber !== "COT-PENDIENTE" ? finalDocNumber : (target?.docNumber || null),
      status: "OBSERVADO",
      state: "OBSERVADO",
      approvalStatus: "OBSERVADO",
      updatedAt: nowIso,
      observedAt: nowIso,
      observedBy: adminName,
      observationReason: reasonText,
      rejectionReason: reasonText,
      observations: reasonText,
      historyLog: updatedHistory
    };

    // 1. Actualizar estado reactivo local de React inmediatamente (actualización optimista)
    setQuotes(prev => prev.map(q => isMatchingDoc(q, docId) ? fullObservedDoc : q));
    if (selectedQuote && isMatchingDoc(selectedQuote, docId)) {
      setSelectedQuote(fullObservedDoc);
    }

    // 2. Persistir en localStorage ANTES del backend (para que el listener local no sobrescriba)
    const updatedSaved = saved.some(q => isMatchingDoc(q, docId))
      ? saved.map(q => (isMatchingDoc(q, docId) ? fullObservedDoc : q))
      : [fullObservedDoc, ...saved];
    localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(updatedSaved));
    // Notificar a otros listeners locales (sin relanzar syncQuotes)
    window.dispatchEvent(new Event("localQuotesUpdated"));

    // 3. Notificación para el vendedor
    const sellerUser = fullObservedDoc.createdByUsername || fullObservedDoc.sellerName || "vendedor";
    const existingNotifs = JSON.parse(localStorage.getItem("grupoLeon_notifications") || "[]");
    const notifObj = {
      id: `NOTIF-OBS-${Date.now()}`,
      targetRole: "VENDEDOR",
      targetUsername: sellerUser,
      fromUsername: adminName,
      quoteId: finalDocNumber,
      quoteObj: fullObservedDoc,
      title: `💬 Cotización Observada - ${finalDocNumber}`,
      description: `${adminName} solicita corrección: ${reasonText}`,
      status: "OBSERVADO",
      createdAt: nowIso,
      timestamp: nowIso,
      read: false
    };
    localStorage.setItem(
      "grupoLeon_notifications",
      JSON.stringify([
        notifObj,
        ...existingNotifs.filter(n => !isMatchingDoc({ docNumber: n.quoteId, id: n.quoteId }, docId) || n.status !== "OBSERVADO")
      ])
    );
    setObserveQuoteTarget(null);
    releaseQuoteLock(docId, authUserId, target?.id || numericId);
    if (canForceUnlock) {
      forceUnlockQuote(docId);
      if (target?.id) forceUnlockQuote(target.id);
      if (numericId) forceUnlockQuote(numericId);
    }

    // 4. Persistir en Backend + actualizar caché de React Query optimistamente
    queryClient.setQueriesData({ queryKey: ["quotes"] }, (old) => {
      if (!Array.isArray(old)) return old;
      return old.map(q => isMatchingDoc(q, docId) ? { ...q, ...fullObservedDoc } : q);
    });

    try {
      await updateQuote({
        ...fullObservedDoc,
        id: backendLookupId,
        docNumber: finalDocNumber !== "COT-PENDIENTE" ? finalDocNumber : undefined
      });
      queryClient.invalidateQueries({ queryKey: ["quotes"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    } catch (e) {
      console.error("Error observando cotización en servidor:", e);
    } finally {
      setTimeout(() => setProcessModal(prev => ({ ...prev, isOpen: false })), 450);
    }

    toast({
      title: "💬 Cotización Devuelta con Observación",
      description: `Se notificó al vendedor (${sellerUser}) para que corrija: ${reason}`,
      status: "warning",
      duration: 5000,
      isClosable: true,
      position: "top-right"
    });
  };

  const handleConfirmReject = async (docId, reason) => {
    const saved = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
    const nowIso = new Date().toISOString();
    const adminName = authUsername || "Administrador";
    const target =
      quotes.find(q => isMatchingDoc(q, docId)) ||
      saved.find(q => isMatchingDoc(q, docId));

    const prevLogs = target?.historyLog || [];
    const newLog = {
      status: "RECHAZADO",
      timestamp: nowIso,
      user: adminName,
      note: `❌ Rechazado por ${adminName}: ${reason}`
    };
    const updatedHistory = [newLog, ...prevLogs];

    const rawId = target?.id;
    const numericId = (rawId && !isNaN(Number(rawId)) && Number(rawId) > 0) ? Number(rawId) : null;
    
    let rawDoc = String(target?.docNumber || docId || "").trim();
    const isPlaceholderDoc = !rawDoc || ["COT-PENDIENTE", "COT-NUEVA", "COT-000000", "PENDIENTE"].includes(rawDoc.toUpperCase());

    const isEmittedToSap = Boolean(target?.sapDocNum || target?.approvalStatus === "EMITIDO" || target?.state === "EMITIDO");
    
    let finalDocNumber = rawDoc;
    if (isEmittedToSap) {
      finalDocNumber = (rawDoc && !rawDoc.includes("WEB") && !isPlaceholderDoc) ? rawDoc : `COT-${String(target?.sapDocNum || numericId || 0).padStart(6, '0')}`;
    } else if (isPlaceholderDoc || !rawDoc.startsWith("COT-WEB-")) {
      finalDocNumber = numericId ? `COT-WEB-${String(numericId).padStart(6, '0')}` : (rawDoc && !isPlaceholderDoc ? rawDoc : "COT-PENDIENTE");
    }

    const backendLookupId = numericId || (finalDocNumber && !finalDocNumber.includes("PENDIENTE") ? finalDocNumber : (rawDoc || docId));

    setProcessModal({
      isOpen: true,
      title: "Registrando Rechazo...",
      sub: `Cotización ${finalDocNumber}`,
      step: "Actualizando estado en el sistema...",
      icon: XCircle,
    });

    const fullRejectedDoc = {
      ...(target || {}),
      id: numericId || target?.id || docId,
      docNumber: finalDocNumber !== "COT-PENDIENTE" ? finalDocNumber : (target?.docNumber || null),
      status: "RECHAZADO",
      state: "RECHAZADO",
      approvalStatus: "RECHAZADO",
      updatedAt: nowIso,
      rejectedAt: nowIso,
      rejectedBy: adminName,
      rejectionReason: reason,
      historyLog: updatedHistory
    };

    // Persistir en localStorage ANTES del backend
    const updatedSaved = saved.some(q => isMatchingDoc(q, docId))
      ? saved.map(q => (isMatchingDoc(q, docId) ? fullRejectedDoc : q))
      : [fullRejectedDoc, ...saved];
    localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(updatedSaved));
    // Notificar a otros listeners locales
    window.dispatchEvent(new Event("localQuotesUpdated"));

    const sellerUser = fullRejectedDoc.createdByUsername || fullRejectedDoc.sellerName || "vendedor";
    const existingNotifs = JSON.parse(localStorage.getItem("grupoLeon_notifications") || "[]");
    const notifObj = {
      id: `NOTIF-REJ-${Date.now()}`,
      targetRole: "VENDEDOR",
      targetUsername: sellerUser,
      fromUsername: adminName,
      quoteId: finalDocNumber,
      quoteObj: fullRejectedDoc,
      title: `❌ Cotización Rechazada - ${finalDocNumber}`,
      description: `Rechazada por ${adminName}: ${reason}`,
      status: "RECHAZADO",
      createdAt: nowIso,
      timestamp: nowIso,
      read: false
    };
    localStorage.setItem(
      "grupoLeon_notifications",
      JSON.stringify([
        notifObj,
        ...existingNotifs.filter(n => !isMatchingDoc({ docNumber: n.quoteId, id: n.quoteId }, docId) || n.status !== "RECHAZADO")
      ])
    );
    window.dispatchEvent(new Event("localNotificationsUpdated"));
    releaseQuoteLock(docId, authUserId, target?.id || numericId);
    if (canForceUnlock) {
      forceUnlockQuote(docId);
      if (target?.id) forceUnlockQuote(target.id);
      if (numericId) forceUnlockQuote(numericId);
    }

    // Actualizar caché de React Query optimistamente (antes de invalidar)
    queryClient.setQueriesData({ queryKey: ["quotes"] }, (old) => {
      if (!Array.isArray(old)) return old;
      return old.map(q => isMatchingDoc(q, docId) ? { ...q, ...fullRejectedDoc } : q);
    });

    // Persistir en Backend (NO llamar syncQuotes() — sobreescribiría el estado optimista)
    try {
      await updateQuote({
        ...fullRejectedDoc,
        id: backendLookupId,
        docNumber: finalDocNumber !== "COT-PENDIENTE" ? finalDocNumber : undefined
      });
      queryClient.invalidateQueries({ queryKey: ["quotes"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    } catch (e) {
      console.error("Error rechazando cotización en servidor:", e);
    } finally {
      setTimeout(() => setProcessModal(prev => ({ ...prev, isOpen: false })), 450);
    }

    toast({
      title: "❌ Cotización Rechazada",
      description: `Se registró el rechazo y se notificó al vendedor (${sellerUser}).`,
      status: "info",
      duration: 5000,
      isClosable: true,
      position: "top-right"
    });
  };

  const handleUpdateStatus = async (docIdOrQuote, nextStatus, note = "") => {
    // Normalizar: el Drawer puede pasar el objeto completo o un ID string
    const docId = typeof docIdOrQuote === "object" && docIdOrQuote !== null
      ? (docIdOrQuote.docNumber || docIdOrQuote.id)
      : docIdOrQuote;

    if (nextStatus === "OBSERVADO") {
      await handleConfirmObserve(docIdOrQuote, note);
      return;
    }
    if (nextStatus === "RECHAZADO") {
      await handleConfirmReject(docId, note);
      return;
    }
    const saved = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
    const nowIso = new Date().toISOString();
    const adminName = authUsername || "Administrador";
    const target =
      (typeof docIdOrQuote === "object" && docIdOrQuote ? docIdOrQuote : null) ||
      quotes.find(q => isMatchingDoc(q, docId)) ||
      saved.find(q => isMatchingDoc(q, docId));
    const prevLogs = target?.historyLog || [];
    const newLog = {
      status: nextStatus,
      timestamp: nowIso,
      user: adminName,
      note: note || `Estado actualizado a ${nextStatus}`
    };
    const updatedHistory = [newLog, ...prevLogs];
    const rawId = target?.id || (typeof docIdOrQuote === "object" ? docIdOrQuote?.id : null);
    const numericId = (rawId && !isNaN(Number(rawId)) && Number(rawId) > 0) ? Number(rawId) : null;
    
    let rawDoc = String(target?.docNumber || (typeof docIdOrQuote === "object" ? docIdOrQuote?.docNumber : "") || docId || "").trim();
    const isPlaceholderDoc = !rawDoc || ["COT-PENDIENTE", "COT-NUEVA", "COT-000000", "PENDIENTE"].includes(rawDoc.toUpperCase());

    const isEmittedToSap = Boolean(target?.sapDocNum || target?.approvalStatus === "EMITIDO" || target?.state === "EMITIDO" || nextStatus === "EMITIDO");
    
    let finalDocNumber = rawDoc;
    if (isEmittedToSap) {
      finalDocNumber = (rawDoc && !rawDoc.includes("WEB") && !isPlaceholderDoc) ? rawDoc : `COT-${String(target?.sapDocNum || numericId || 0).padStart(6, '0')}`;
    } else if (isPlaceholderDoc || !rawDoc.startsWith("COT-WEB-")) {
      finalDocNumber = numericId ? `COT-WEB-${String(numericId).padStart(6, '0')}` : (rawDoc && !isPlaceholderDoc ? rawDoc : "COT-PENDIENTE");
    }

    const backendLookupId = numericId || (finalDocNumber && !finalDocNumber.includes("PENDIENTE") ? finalDocNumber : (rawDoc || docId));

    const isApproval = nextStatus === "APROBADO_COMERCIAL" || nextStatus === "APROBADO" || nextStatus === "EN_FACTURACION";
    setProcessModal({
      isOpen: true,
      title: isApproval ? "Procesando Aprobación..." : "Actualizando Estado...",
      sub: `Cotización ${finalDocNumber}`,
      step: `Transición a ${nextStatus}...`,
      icon: isApproval ? CheckCircle2 : Zap,
    });

    const isApprovalStatus = nextStatus === "APROBADO_COMERCIAL" || nextStatus === "APROBADO";
    const prevTargetStatus = String(target?.approvalStatus || target?.state || target?.status || "").toUpperCase().trim();
    const wasAlreadyApproved = ["APROBADO", "APROBADO_COMERCIAL"].includes(prevTargetStatus);
    const resolvedApprovedBy = wasAlreadyApproved
      ? (target?.approvedBy || target?.totals?.approvedBy || adminName)
      : adminName;
    const resolvedApprovedAt = wasAlreadyApproved
      ? (target?.approvedAt || target?.totals?.approvedAt || nowIso)
      : nowIso;
    const resolvedApprovedRole = wasAlreadyApproved
      ? (target?.approvedByRole || target?.totals?.approvedByRole || authRole || null)
      : (authRole || null);

    const fullDoc = {
      ...(target || {}),
      id: numericId || target?.id || docId,
      docNumber: finalDocNumber !== "COT-PENDIENTE" ? finalDocNumber : (target?.docNumber || null),
      status: nextStatus,
      state: nextStatus,
      approvalStatus: nextStatus,
      updatedAt: nowIso,
      historyLog: dedupeViewHistoryLogs(updatedHistory),
      ...(isApprovalStatus ? {
        approvedBy: resolvedApprovedBy,
        approvedAt: resolvedApprovedAt,
        approvedByRole: resolvedApprovedRole,
        totals: {
          ...(target?.totals || {}),
          approvedBy: resolvedApprovedBy,
          approvedAt: resolvedApprovedAt,
          approvedByRole: resolvedApprovedRole,
        }
      } : {}),
    };

    // Actualizar estado reactivo optimistamente
    setQuotes(prev => prev.map(q => isMatchingDoc(q, docId) ? fullDoc : q));
    if (selectedQuote && isMatchingDoc(selectedQuote, docId)) {
      setSelectedQuote(fullDoc);
    }

    // Persistir en localStorage ANTES del backend
    const updatedSaved = saved.some(q => isMatchingDoc(q, docId))
      ? saved.map(q => (isMatchingDoc(q, docId) ? fullDoc : q))
      : [fullDoc, ...saved];
    localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(updatedSaved));
    // Notificar a otros listeners locales
    window.dispatchEvent(new Event("localQuotesUpdated"));

    // Actualizar caché de React Query optimistamente ANTES de invalidar
    // Esto garantiza que syncQuotes() vea el estado correcto cuando serverQuotes cambie
    queryClient.setQueriesData({ queryKey: ["quotes"] }, (old) => {
      if (!Array.isArray(old)) return old;
      return old.map(q => isMatchingDoc(q, docId) ? { ...q, ...fullDoc } : q);
    });

    // Persistir en Backend (NO llamar syncQuotes() — sobreescribiría el estado optimista)
    try {
      await updateQuote({
        ...fullDoc,
        id: backendLookupId,
        docNumber: finalDocNumber !== "COT-PENDIENTE" ? finalDocNumber : undefined
      });
      queryClient.invalidateQueries({ queryKey: ["quotes"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    } catch (e) {
      console.error("Error actualizando cotización:", e);
    } finally {
      setTimeout(() => setProcessModal(prev => ({ ...prev, isOpen: false })), 450);
    }
  };

  const markAsViewedByAdmin = (q) => {
    if (!isAdminUser || !q) return;
    const docId = q.docNumber || q.id;
    const nowIso = new Date().toISOString();
    const viewerName = authUsername || "Administrador";

    const currentCount = Number(q.adminViewCount || q.totals?.adminViewCount || 0);
    const updatedHistory = upsertViewHistoryLog(q.historyLog, viewerName, nowIso);

    const viewFields = {
      viewedByAdmin: true,
      lastViewedBy: viewerName,
      viewedAt: q.viewedAt || q.totals?.viewedAt || nowIso,
      lastViewedAt: nowIso,
      adminViewCount: currentCount + 1,
      historyLog: updatedHistory,
    };

    const saved = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
    const updated = saved.map(item => {
      if (isMatchingDoc(item, docId) || (q.id && item.id === q.id)) {
        return {
          ...item,
          ...viewFields,
          totals: {
            ...(item.totals || {}),
            ...viewFields
          }
        };
      }
      return item;
    });

    localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(updated));
    window.dispatchEvent(new Event("localQuotesUpdated"));

    // Actualizar estado local y caché de React Query optimistamente
    setQuotes(prev => prev.map(item => isMatchingDoc(item, docId) ? { ...item, ...viewFields, totals: { ...(item.totals || {}), ...viewFields } } : item));
    queryClient.setQueriesData({ queryKey: ["quotes"] }, (old) => {
      if (!Array.isArray(old)) return old;
      return old.map(item => isMatchingDoc(item, docId) ? { ...item, ...viewFields, totals: { ...(item.totals || {}), ...viewFields } } : item);
    });

    const targetQuote = updated.find(i => isMatchingDoc(i, docId)) || {
      ...q,
      ...viewFields,
      totals: {
        ...(q.totals || {}),
        ...viewFields
      }
    };
    setSelectedQuote(targetQuote);

    // Persistir en backend API para sincronización multiusuario (WebSocket broadcast a vendedores)
    updateQuote({
      id: q.id,
      docNumber: q.docNumber,
      ...viewFields
    }).catch(err => {
      console.warn("⚠️ Aviso sincronizando estado de vista con backend:", err.message);
    });
  };

  useEffect(() => {
    loadQuotes();
  }, []);


  const isQuoteOwnedByCurrentUser = (q) => {
    if (!q) return false;
    const qUser = String(q.createdByUsername || q.username || "").toLowerCase().trim();
    const qSeller = String(q.sellerName || "").toLowerCase().trim();
    const qUserId = q.userId || q.createdByUserId;
    const totals = typeof q.totals === "string" ? (() => { try { return JSON.parse(q.totals); } catch { return {}; } })() : (q.totals || {});
    const qSlp = Number(
      q.salesPersonCode ?? q.salesEmployeeCode ?? q.SlpCode ?? q.slpCode ??
      totals?.salesPersonCode ?? totals?.salesEmployeeCode ?? totals?.SlpCode ?? totals?.slpCode ?? 0
    );

    const salesCodeNum = authSalesCode ? Number(authSalesCode) : null;
    if (salesCodeNum && qSlp > 0 && salesCodeNum === qSlp) {
      return true;
    }

    if (salesCodeNum && qSeller && (qSeller.startsWith(`${salesCodeNum}.`) || qSeller.startsWith(`${salesCodeNum} -`))) {
      return true;
    }

    if (mySapSellerPrefix && qSeller && (qSeller.startsWith(`${mySapSellerPrefix}.`) || qSeller.startsWith(`${mySapSellerPrefix} -`))) {
      return true;
    }

    // Consultar mapa oficial de vendedores para prefijo o nombre (ej: 7 -> 541 -> Manuel Zapata)
    if (salesCodeNum && SALES_PERSONS_MAP[salesCodeNum]) {
      const sInfo = SALES_PERSONS_MAP[salesCodeNum];
      if (sInfo.prefix && (qSeller.startsWith(`${sInfo.prefix}.`) || qSeller.startsWith(`${sInfo.prefix} -`) || qSeller.includes(sInfo.prefix))) {
        return true;
      }
      if (sInfo.name) {
        const normName = sInfo.name.toLowerCase();
        if (qSeller.includes(normName) || qUser.includes(normName)) return true;
        const parts = normName.split(" ");
        for (const p of parts) {
          if (p.length > 3 && (qSeller.includes(p) || qUser.includes(p))) return true;
        }
      }
    }

    if (activeCurrentUsername) {
      if (qUser === activeCurrentUsername || qSeller === activeCurrentUsername) return true;
      if (qSeller && (qSeller.includes(activeCurrentUsername) || activeCurrentUsername.includes(qSeller))) return true;
      if (qUser && (qUser.includes(activeCurrentUsername) || activeCurrentUsername.includes(qUser))) return true;
    }

    if (authSalesCode && sellersResponse) {
      const list = Array.isArray(sellersResponse) ? sellersResponse : (sellersResponse?.sellers || []);
      const mySapSeller = list.find(s => Number(s.SalesEmployeeCode ?? s.value) === Number(authSalesCode));
      if (mySapSeller?.label || mySapSeller?.SalesEmployeeName) {
        const fullLabel = String(mySapSeller.label || mySapSeller.SalesEmployeeName).toLowerCase();
        const tokens = fullLabel.split(/\s+/).filter(t => t.length >= 3 && !/^\d+$/.test(t) && !t.includes("."));
        if (tokens.length > 0 && tokens.every(t => qSeller.includes(t) || qUser.includes(t))) {
          return true;
        }
      }
    }

    if (activeCurrentUserId && qUserId && String(qUserId) === String(activeCurrentUserId)) {
      return true;
    }
    return false;
  };

  // Resetear a página 1 cuando cambia la pestaña, la búsqueda o el tamaño de página
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedTab, searchQuery, pageSize]);

  // Proteger pestañas exclusivas de administrador: Vendedores solo ven flujo operativo estándar
  useEffect(() => {
    if (!isAdminUser && selectedTab === "ANULADO") {
      setSelectedTab("ALL");
    }
  }, [isAdminUser, selectedTab]);

  const isMyDraft = (q) =>
    isDraftOwnedByUser(q, {
      userId: activeCurrentUserId,
      username: activeCurrentUsername,
    });

  // Filtrado de la lista por Pestañas, Buscador y Filtros Avanzados de Histórico
  const filteredQuotes = useMemo(() => {
    // 1. Filtrar por rol y acceso
    const visibleQuotes = quotes.filter((q) => {
      const qStatus = q?.approvalStatus || q?.state || q?.status || "GENERADO";
      // 🛡️ AUTOGUARDADO es privado del creador (ni Admin Maestro lo ve hasta que pulse "Guardar como Borrador")
      if (isAutosaveState(qStatus)) {
        return isMyDraft(q);
      }
      // 🛡️ Aislamiento estricto de BORRADORES por usuario creador para Facturación y Vendedores:
      // Únicamente los Administradores Maestros (Enrique id: 10 y Misael id: 12) ven todos los borradores para auditoría;
      // Facturación (Angela, Celia) y Vendedores solo ven SUS propios borradores.
      if (isDraftState(qStatus) && !isMasterAdminUser) {
        return isMyDraft(q);
      }
      if (!isAdminUser && !isQuoteOwnedByCurrentUser(q)) {
        return false;
      }
      return true;
    });

    // 1.1 Deduplicación estricta de documentos visibles (garantiza cero duplicados en pantalla)
    const dedupedVisibleQuotes = [];
    for (const q of visibleQuotes) {
      if (!dedupedVisibleQuotes.some(existing => isMatchingDoc(existing, q))) {
        dedupedVisibleQuotes.push(q);
      }
    }

    const isSearching = searchQuery.trim().length > 0;
    const rawQuery = searchQuery.trim().toLowerCase();
    const cleanNumericQuery = rawQuery.replace(/[^0-9]/g, "");

    const matchesSearch = (q) => {
      if (!isSearching) return true;
      const docNum = String(q.docNumber || q.id || "").toLowerCase();
      const sapDocNum = String(q.sapDocNum || q.DocNum || q.totals?.DocNum || q.totals?.sapDocNum || "").toLowerCase();
      const clientName = String(q.clientName || q.client?.CardName || q.CardName || "").toLowerCase();
      const clientDoc = String(q.clientDocument || q.client?.CardCode || q.CardCode || "").toLowerCase();
      const sellerStr = String(q.sellerName || q.createdByUsername || "").toLowerCase();
      const opNum = String(q.opNum || "").toLowerCase();

      const cleanRawQuery = rawQuery.replace(/[^a-z0-9]/g, "");
      const cleanDocNum = docNum.replace(/[^a-z0-9]/g, "");
      const cleanClientDoc = clientDoc.replace(/[^a-z0-9]/g, "");
      const cleanClientName = clientName.replace(/[^a-z0-9]/g, "");

      if (
        docNum.includes(rawQuery) ||
        clientName.includes(rawQuery) ||
        clientDoc.includes(rawQuery) ||
        sellerStr.includes(rawQuery) ||
        opNum.includes(rawQuery)
      ) {
        return true;
      }
      if (sapDocNum && (sapDocNum === rawQuery || `#${sapDocNum}` === rawQuery || `sap #${sapDocNum}`.includes(rawQuery))) {
        return true;
      }

      // Coincidencia normalizada sin símbolos (ej: "COT019830" <-> "COT-019830", "DL1A" <-> "DL-1A")
      if (cleanRawQuery && cleanRawQuery.length >= 2) {
        if (cleanDocNum.includes(cleanRawQuery)) return true;
        if (cleanClientDoc.includes(cleanRawQuery)) return true;
        if (cleanClientName.includes(cleanRawQuery)) return true;
        if (sapDocNum && String(sapDocNum).includes(cleanRawQuery)) return true;
      }

      if (cleanNumericQuery) {
        if (cleanClientDoc && (cleanClientDoc === cleanNumericQuery || cleanClientDoc.includes(cleanNumericQuery))) return true;
        if (sapDocNum === cleanNumericQuery) return true;
        if (docNum.replace(/[^0-9]/g, "").endsWith(cleanNumericQuery) || docNum.includes(cleanNumericQuery)) return true;
      }

      // Buscar por código o nombre de producto dentro de los ítems de la cotización
      const items = q.products || q.items || [];
      if (items.length > 0) {
        const matchesProduct = items.some((item) => {
          const pCode = String(item.productCode || item.itemCode || item.ItemCode || item.code || item.id || "").toLowerCase();
          const pName = String(item.productName || item.description || item.name || item.ItemDescription || "").toLowerCase();
          const cleanPCode = pCode.replace(/[^a-z0-9]/g, "");
          const cleanPName = pName.replace(/[^a-z0-9]/g, "");

          if (pCode.includes(rawQuery) || pName.includes(rawQuery)) return true;
          if (cleanRawQuery && cleanRawQuery.length >= 2) {
            if (cleanPCode.includes(cleanRawQuery) || cleanPName.includes(cleanRawQuery)) return true;
          }
          return false;
        });
        if (matchesProduct) return true;
      }

      return false;
    };

    // Si el usuario está buscando algo específico en la barra de búsqueda (sin restringir por fecha):
    if (isSearching) {
      return dedupedVisibleQuotes
        .filter((q) => matchesSearch(q))
        .sort(sortQuotesByPriority);
    }

    // Pestañas Operativas del Día a Día (Carga Rápida)
    const result = dedupedVisibleQuotes.filter((q) => {
      // Regla de optimización operativa: solo cotizaciones de todo el día de hoy si ya están emitidas en SAP.
      // Las pendientes de aprobación NUNCA se ocultan ni se borran por fecha; permanecen hasta ser aprobadas.
      if (!isQuoteOperationalDaily(q, currentPeruDate)) {
        return false;
      }

      const currentStatus = q.approvalStatus || q.state || q.status || "GENERADO";
      const isDraft = isDraftState(currentStatus);
      const isCancelled = isCancelledState(currentStatus);

      // Si el usuario no tiene permiso para ver borradores, excluirlos siempre
      if (!canViewDrafts && isDraft) {
        return false;
      }

      // Filtro por pestaña operativa:
      if (selectedTab === "ALL") {
        if (isDraft || isCancelled) return false;
      } else if (selectedTab === "GENERADO") {
        if (!canViewDrafts || !isDraft) return false;
      } else if (selectedTab === "ENVIADO") {
        if (!["ENVIADO", "EN_PROCESO", "PENDIENTE_APROBACION", "OBSERVADO", "EN_EDICION", "PENDIENTE_FACTURACION", "EN_FACTURACION", "PENDIENTE_GERENCIA"].includes(currentStatus)) return false;
      } else if (selectedTab === "APROBADO" || selectedTab === "APROBADO_COMERCIAL") {
        if (!["APROBADO", "APROBADO_COMERCIAL", "APROBADO_CREDITOS", "EMITIDO", "EMITIDO_SAP", "FACTURADO", "PEDIDO_EMITIDO", "COMPLETADO", "CERRADO"].includes(currentStatus) || isCancelled) return false;
      } else if (selectedTab === "ANULADO" || selectedTab === "RECHAZADO") {
        if (!isCancelled) return false;
      }

      return true;
    });

    // Ordenamiento por prioridad: Pendientes por aprobar primero, luego emitidos a SAP
    return result.sort(sortQuotesByPriority);
  }, [
    quotes,
    selectedTab,
    searchQuery,
    isAdminUser,
    isMasterAdminUser,
    canViewDrafts,
    activeCurrentUsername,
    activeCurrentUserId,
    currentPeruDate
  ]);

  const effectivePageSize = pageSize;
  const totalItems = filteredQuotes.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / effectivePageSize));
  const validCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedQuotes = useMemo(() => {
    const start = (validCurrentPage - 1) * pageSize;
    return filteredQuotes.slice(start, start + pageSize);
  }, [filteredQuotes, validCurrentPage, pageSize]);

  const handlePageChange = (newPageOrFn) => {
    setCurrentPage(newPageOrFn);
  };

  const handlePageSizeChange = (size) => {
    setPageSize(size);
    setCurrentPage(1);
  };

  // 🚀 Apertura automática inmediata del detalle de la cotización ÚNICAMENTE cuando se llega desde una notificación push (?search=... o click con openDetail)
  useEffect(() => {
    const targetParam = searchParamValue || autoOpenDocId;
    if (targetParam) {
      const term = String(targetParam).trim();
      if (term && autoOpenedTargetRef.current !== term) {
        const match =
          filteredQuotes.find((q) => isMatchingDoc(q, term)) ||
          quotes.find((q) => isMatchingDoc(q, term)) ||
          (searchParamValue && filteredQuotes.length === 1 ? filteredQuotes[0] : null);

        if (match) {
          autoOpenedTargetRef.current = term;
          setSelectedQuote({ ...match });
          setIsDetailOpen(true);
          if (autoOpenDocId) setAutoOpenDocId(null);
        }
      }
    }
  }, [searchParamValue, autoOpenDocId, filteredQuotes, quotes]);

  // Contadores por Estado (Filtrados por rol y regla diaria operativa)
  const counts = useMemo(() => {
    const res = { ALL: 0, GENERADO: 0, ENVIADO: 0, APROBADO_COMERCIAL: 0, PENDIENTE_FACTURACION: 0, APROBADO: 0, ANULADO: 0, RECHAZADO: 0 };
    quotes.forEach((q) => {
      const st = q.approvalStatus || q.state || q.status || "GENERADO";
      const isDraft = isDraftState(st);
      const isCancelled = isCancelledState(st);

      // Si es Vendedor, solo computar sus propias cotizaciones (incluyendo borradores)
      if (!isAdminUser) {
        if (!isQuoteOwnedByCurrentUser(q)) {
          return;
        }
      }

      // Pestañas operativas: solo computan si cumplen la regla diaria operativa
      if (!isQuoteOperationalDaily(q, currentPeruDate)) {
        return;
      }

      if (isDraft) {
        if (canViewDrafts && (isMasterAdminUser || isMyDraft(q))) {
          res.GENERADO++;
        }
      } else if (isCancelled) {
        res.ANULADO++;
        res.RECHAZADO++;
      } else {
        res.ALL++;
        if (["ENVIADO", "EN_PROCESO", "PENDIENTE_APROBACION", "OBSERVADO", "EN_EDICION", "PENDIENTE_FACTURACION", "EN_FACTURACION", "PENDIENTE_GERENCIA"].includes(st)) res.ENVIADO++;
        else if (["APROBADO", "APROBADO_COMERCIAL", "APROBADO_CREDITOS", "EMITIDO", "EMITIDO_SAP", "FACTURADO", "PEDIDO_EMITIDO", "COMPLETADO", "CERRADO"].includes(st)) res.APROBADO++;
      }
    });
    return res;
  }, [quotes, isAdminUser, isMasterAdminUser, canViewDrafts, activeCurrentUsername, activeCurrentUserId, currentPeruDate]);

  // Alerta animada en el recuadro "1. Pend. Aprob." EXCLUSIVA para quienes aprueban (Admin/Facturación/Gerencia).
  // Los vendedores que solo envían cotizaciones no ven la nubecita ni la animación de llegada.
  const [isIncomingPendingBurst, setIsIncomingPendingBurst] = useState(false);
  const incomingBurstTimerRef = useRef(null);
  const prevPendingCountRef = useRef(null);

  const triggerIncomingPendingBurst = () => {
    if (!isAdminUser) return;
    setIsIncomingPendingBurst(true);
    if (incomingBurstTimerRef.current) {
      clearTimeout(incomingBurstTimerRef.current);
    }
    incomingBurstTimerRef.current = setTimeout(() => {
      setIsIncomingPendingBurst(false);
      incomingBurstTimerRef.current = null;
    }, 3200);
  };

  useEffect(() => {
    if (!isAdminUser) return;
    const handleIncomingPending = () => {
      triggerIncomingPendingBurst();
    };
    window.addEventListener("pendingQuoteArrived", handleIncomingPending);
    return () => {
      window.removeEventListener("pendingQuoteArrived", handleIncomingPending);
      if (incomingBurstTimerRef.current) {
        clearTimeout(incomingBurstTimerRef.current);
      }
    };
  }, [isAdminUser]);

  useEffect(() => {
    if (!isAdminUser) {
      prevPendingCountRef.current = counts.ENVIADO;
      setIsIncomingPendingBurst(false);
      return;
    }
    if (prevPendingCountRef.current !== null && counts.ENVIADO > prevPendingCountRef.current) {
      triggerIncomingPendingBurst();
    }
    prevPendingCountRef.current = counts.ENVIADO;
  }, [counts.ENVIADO, isAdminUser]);

  const renderStatusBadge = (status, q = null) => {
    const getMainBadge = () => {
      switch (status) {
        case "AUTOGUARDADO":
        case "GENERADO":
        case "DRAFT":
        case "draft":
        case "BORRADOR":
        case "borrador": {
          const isAuto = String(status || "").toUpperCase().trim() === "AUTOGUARDADO";
          const draftKey = q?.docNumber || q?.id;
          const draftLockA = draftKey ? checkDraftEditLock(draftKey, activeCurrentUserId, activeCurrentUsername) : { hasActiveLock: false };
          const draftLockB = q?.id ? checkDraftEditLock(q.id, activeCurrentUserId, activeCurrentUsername) : { hasActiveLock: false };
          const activeDraftLock = draftLockA.hasActiveLock ? draftLockA : draftLockB;
          if (activeDraftLock.isLockedByOther || activeDraftLock.isLockedByOtherTab) {
            const editorName = activeDraftLock.lockInfo?.lockedByUsername || "Usuario";
            return (
              <Badge
                bg="#fff7ed"
                color="#9a3412"
                border="1.5px solid #fdba74"
                px={2.5}
                py={0.5}
                borderRadius="full"
                fontSize="11px"
                fontWeight="800"
                textTransform="none"
                letterSpacing="normal"
                fontFamily="Arial, sans-serif"
                whiteSpace="nowrap"
                title={`En edición activa por ${editorName}. Edición bloqueada para evitar cruces de datos.`}
              >
                ✍️ Editando: {editorName}
              </Badge>
            );
          }
          if (isAuto) {
            return (
              <Badge
                bg="#f8fafc"
                color="#475569"
                border="1.5px dashed #94a3b8"
                px={2.5}
                py={0.5}
                borderRadius="full"
                fontSize="11px"
                fontWeight="800"
                textTransform="none"
                letterSpacing="normal"
                fontFamily="Arial, sans-serif"
                whiteSpace="nowrap"
                title="Autoguardado: solo tú lo ves hasta que pulses 'Guardar como Borrador' o 'Enviar'."
              >
                ⏳ Autoguardado
              </Badge>
            );
          }
          return (
            <Badge bg="#eff6ff" color="#1e40af" border="1.5px solid #bfdbfe" px={2.5} py={0.5} borderRadius="full" fontSize="11px" fontWeight="800" textTransform="none" letterSpacing="normal" fontFamily="Arial, sans-serif" whiteSpace="nowrap">
              1. Borrador 📝
            </Badge>
          );
        }
        case "PENDIENTE_GERENCIA": {
          const preApprover = q?.totals?.preApprovedByFacturacion || q?.preApprovedByFacturacion;
          return (
            <Badge
              bg="#f3e8ff"
              color="#6b21a8"
              border="1.5px solid #c084fc"
              px={2.5}
              py={0.5}
              borderRadius="full"
              fontSize="11px"
              fontWeight="800"
              textTransform="none"
              letterSpacing="normal"
              fontFamily="Arial, sans-serif"
              whiteSpace="nowrap"
              title={preApprover ? `Validado por Facturación (${preApprover}). Esperando aprobación final de Gerencia (Juan) para SAP.` : "Transferencia Gratuita validada por Facturación. Esperando aprobación final de Gerencia (Juan) para SAP."}
            >
              👑 Pend. Gerencia (Juan)
            </Badge>
          );
        }
        case "PENDIENTE_APROBACION":
        case "ENVIADO":
        case "EN_PROCESO":
        case "EN_FACTURACION":
        case "PENDIENTE_FACTURACION": {
          const docKey = q?.docNumber || q?.id;
          const lockCheck = docKey ? (checkQuoteLock(docKey, authUserId, authUsername) || (q?.id ? checkQuoteLock(q.id, authUserId, authUsername) : { isLocked: false, isOwnLock: false, hasActiveLock: false })) : { isLocked: false, isOwnLock: false, hasActiveLock: false };
          if (lockCheck.hasActiveLock) {
            return (
              <Badge
                bg={lockCheck.isOwnLock ? "#dcfce7" : "#fef3c7"}
                color={lockCheck.isOwnLock ? "#166534" : "#92400e"}
                border="1.5px solid"
                borderColor={lockCheck.isOwnLock ? "#86efac" : "#fcd34d"}
                px={2.5}
                py={0.5}
                borderRadius="full"
                fontSize="11px"
                fontWeight="800"
                textTransform="none"
                letterSpacing="normal"
                fontFamily="Arial, sans-serif"
                whiteSpace="nowrap"
                display="inline-flex"
                alignItems="center"
                gap={1}
                boxShadow="xs"
                title={`En revisión por ${lockCheck.lockInfo?.lockedByUsername || "Usuario"} (${lockCheck.lockInfo?.lockedByProfile || "Facturación"})`}
              >
                <Lock className="w-3 h-3 flex-shrink-0" />
                <Text as="span">{lockCheck.isOwnLock ? "1. En Revisión (Tú)" : "1. En Revisión"}</Text>
              </Badge>
            );
          }
          return (
            <Badge bg="#e0f2fe" color="#0369a1" border="1.5px solid #bae6fd" px={2.5} py={0.5} borderRadius="full" fontSize="11px" fontWeight="800" textTransform="none" letterSpacing="normal" fontFamily="Arial, sans-serif" whiteSpace="nowrap">
              1. Pend. Aprobación ⏳
            </Badge>
          );
        }
        case "FACTURADO":
        case "COMPLETADO": {
          const invRef = q?.sapInvoiceNumAtCard || q?.totals?.sapInvoiceNumAtCard;
          return (
            <Badge
              bg="#eff6ff"
              color="#1d4ed8"
              border="1.5px solid #93c5fd"
              px={2.5}
              py={0.5}
              borderRadius="full"
              fontSize="11px"
              fontWeight="800"
              textTransform="none"
              letterSpacing="normal"
              fontFamily="Arial, sans-serif"
              whiteSpace="nowrap"
              title={invRef ? `Facturado en SAP (${invRef})` : "Facturado en SAP"}
            >
              🧾 3. Facturado en SAP ✓
            </Badge>
          );
        }
        case "CERRADO":
        case "CERRADO_SAP": {
          const hasDlv = Boolean(q?.sapHasDelivery || q?.totals?.sapHasDelivery);
          const dlvNum = q?.sapDeliveryDocNum || q?.totals?.sapDeliveryDocNum;
          return (
            <Badge
              bg="#fff7ed"
              color="#c2410c"
              border="1.5px solid #fdba74"
              px={2.5}
              py={0.5}
              borderRadius="full"
              fontSize="11px"
              fontWeight="800"
              textTransform="none"
              letterSpacing="normal"
              fontFamily="Arial, sans-serif"
              whiteSpace="nowrap"
              title={
                hasDlv && dlvNum
                  ? `Orden cerrada en SAP con Entrega #${dlvNum} (pendiente de facturación)`
                  : "Orden cerrada manualmente en SAP sin factura emitida"
              }
            >
              🔒 Cerrado en SAP (Sin Factura)
            </Badge>
          );
        }
        case "APROBADO_COMERCIAL":
        case "EMITIDO":
        case "EMITIDO_SAP":
        case "PEDIDO_EMITIDO":
        case "ORDEN_EMITIDA":
        case "APROBADO": {
          const hasSap = Boolean(q?.isSapDirect || q?.totals?.isSapDirect || q?.sapDocNum || q?.totals?.sapDocNum || status === "EMITIDO" || status === "EMITIDO_SAP" || status === "PEDIDO_EMITIDO" || status === "ORDEN_EMITIDA");
          if (hasSap) {
            return (
              <Badge bg="#dcfce7" color="#166534" border="1.5px solid #bbf7d0" px={2.5} py={0.5} borderRadius="full" fontSize={{ base: "10px", sm: "11px" }} fontWeight="800" textTransform="none" letterSpacing="normal" fontFamily="Arial, sans-serif" whiteSpace={{ base: "normal", sm: "nowrap" }} maxW="100%" textAlign="center">
                🔒 2. Orden de Venta Emitida SAP ✓
              </Badge>
            );
          }
          return (
            <Badge bg="#dcfce7" color="#15803d" border="1.5px solid #86efac" px={2.5} py={0.5} borderRadius="full" fontSize={{ base: "10px", sm: "11px" }} fontWeight="800" textTransform="none" letterSpacing="normal" fontFamily="Arial, sans-serif" whiteSpace={{ base: "normal", sm: "nowrap" }} maxW="100%" textAlign="center">
              ✅ 2. Orden Aprobada
            </Badge>
          );
        }
        case "ANULADO":
          return (
            <Badge bg="#fef2f2" color="#b91c1c" border="1.5px solid #fca5a5" px={2.5} py={0.5} borderRadius="full" fontSize="11px" fontWeight="800" textTransform="none" letterSpacing="normal" fontFamily="Arial, sans-serif" whiteSpace="nowrap">
              ❌ Anulado (Aplicativo)
            </Badge>
          );
        case "CANCELADO":
          return (
            <Badge bg="#fee2e2" color="#991b1b" border="1.5px solid #f87171" px={2.5} py={0.5} borderRadius="full" fontSize="11px" fontWeight="800" textTransform="none" letterSpacing="normal" fontFamily="Arial, sans-serif" whiteSpace="nowrap">
              🚫 Cancelado en SAP
            </Badge>
          );
        case "RECHAZADO":
          return (
            <Badge bg="#fee2e2" color="#991b1b" border="1.5px solid #fecaca" px={2.5} py={0.5} borderRadius="full" fontSize="11px" fontWeight="800" textTransform="none" letterSpacing="normal" fontFamily="Arial, sans-serif" whiteSpace="nowrap">
              Rechazado ❌
            </Badge>
          );
        case "OBSERVADO":
          return (
            <Badge bg="#fff7ed" color="#c2410c" border="1.5px solid #fdba74" px={2.5} py={0.8} borderRadius="full" fontSize="11px" fontWeight="800" textTransform="none" letterSpacing="normal" fontFamily="Arial, sans-serif" whiteSpace="nowrap" display="inline-flex" alignItems="center" gap={1.5}>
              <MessageSquare className="w-3.5 h-3.5 text-orange-600" />
              <Text as="span">Observado (Corrección)</Text>
            </Badge>
          );
        case "EN_EDICION":
          return (
            <Badge bg="#ffedd5" color="#ea580c" border="1.5px solid #fdba74" px={2.5} py={0.5} borderRadius="full" fontSize="11px" fontWeight="800" textTransform="none" letterSpacing="normal" fontFamily="Arial, sans-serif" whiteSpace="nowrap">
              En Corrección ↩️
            </Badge>
          );
        default:
          return <Badge px={2.5} py={0.5} borderRadius="full" fontSize="11px" fontWeight="800" textTransform="none" letterSpacing="normal" fontFamily="Arial, sans-serif" whiteSpace="nowrap">{status}</Badge>;
      }
    };

    const mainBadge = getMainBadge();
    const hasVolume = Boolean(
      q?.hasVolumeDiscount ||
      q?.totals?.hasVolumeDiscount ||
      (Array.isArray(q?.products || q?.items) && (q?.products || q?.items).some(p => {
        const qty = Number(p.quantity || p.Quantity || 0);
        const s = Number(p.discount || p.sapDiscount || 0);
        const pr = Number(p.promoDiscount || 0);
        const a = Number(p.lineDiscount || 0);
        return qty > 100 && (s + pr + a) > 55.01;
      }))
    );

    if (!hasVolume) return mainBadge;

    return (
      <VStack spacing={1} align="start">
        {mainBadge}
        <Badge
          bg="#fff7ed"
          color="#c2410c"
          border="1.5px solid #fdba74"
          px={2.5}
          py={0.5}
          borderRadius="full"
          fontSize="9.5px"
          fontWeight="900"
          textTransform="uppercase"
          letterSpacing="wider"
          boxShadow="xs"
        >
          🔥 Mayoreo Especial (&gt;50% a 80%)
        </Badge>
      </VStack>
    );
  };

  // Renderiza quién aprobó el proceso comercial y/o quién mandó el pedido a SAP (visible solo con permiso granular)
  const renderApprovalAuditCell = (q, { compact = false } = {}) => {
    const audit = extractQuoteApprovalAudit(q);
    const {
      approvedBy,
      approvedAt,
      emittedBy,
      emittedAt,
      emittedSapUser,
      isSameActor,
      isLegacySapOnly,
    } = audit;

    const formatAuditTime = (iso) => {
      if (!iso) return null;
      try {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return null;
        return d.toLocaleString("es-PE", {
          timeZone: "America/Lima",
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        });
      } catch {
        return null;
      }
    };

    if (!approvedBy && !emittedBy) {
      if (isLegacySapOnly) {
        return (
          <Badge
            variant="subtle"
            colorScheme="gray"
            fontSize="10px"
            px={2}
            py={0.5}
            borderRadius="md"
            fontWeight="700"
            textTransform="none"
            whiteSpace="normal"
          >
            SAP previo sin auditoría
          </Badge>
        );
      }
      return (
        <Text fontSize="xs" color="gray.400" fontWeight="600">
          —
        </Text>
      );
    }

    if (isSameActor && approvedBy) {
      const timeLabel = formatAuditTime(emittedAt || approvedAt);
      return (
        <VStack align={compact ? "flex-start" : "start"} spacing={0.5} minW={0} w="full" maxW="full">
          <Badge
            colorScheme="teal"
            variant="subtle"
            fontSize="10px"
            px={2}
            py={0.5}
            borderRadius="md"
            fontWeight="800"
            textTransform="none"
            whiteSpace="normal"
            wordBreak="break-word"
            maxW="100%"
          >
            Aprobado por: {approvedBy}
          </Badge>
          {(emittedSapUser || timeLabel) && (
            <Text fontSize="10px" color="gray.500" fontWeight="600" whiteSpace="normal" wordBreak="break-word">
              {emittedSapUser ? `SAP: ${emittedSapUser}` : ""}
              {emittedSapUser && timeLabel ? " · " : ""}
              {timeLabel || ""}
            </Text>
          )}
        </VStack>
      );
    }

    const approvedTime = formatAuditTime(approvedAt);
    const emittedTime = formatAuditTime(emittedAt);

    return (
      <VStack align={compact ? "flex-start" : "start"} spacing={1} minW={0} w="full" maxW="full">
        {approvedBy && (
          <Box w="full" minW={0}>
            <Badge
              colorScheme="green"
              variant="subtle"
              fontSize="10px"
              px={2}
              py={0.5}
              borderRadius="md"
              fontWeight="800"
              textTransform="none"
              whiteSpace="normal"
              wordBreak="break-word"
              maxW="100%"
            >
              Aprobó: {approvedBy}
            </Badge>
            {approvedTime && (
              <Text fontSize="10px" color="gray.500" fontWeight="600" mt={0.5} whiteSpace="normal" wordBreak="break-word">
                {approvedTime}
              </Text>
            )}
          </Box>
        )}
        {emittedBy && (
          <Box w="full" minW={0}>
            <Badge
              colorScheme="purple"
              variant="subtle"
              fontSize="10px"
              px={2}
              py={0.5}
              borderRadius="md"
              fontWeight="800"
              textTransform="none"
              whiteSpace="normal"
              wordBreak="break-word"
              maxW="100%"
            >
              Envió SAP: {emittedBy}
            </Badge>
            {(emittedSapUser || emittedTime) && (
              <Text fontSize="10px" color="gray.500" fontWeight="600" mt={0.5} whiteSpace="normal" wordBreak="break-word">
                {emittedSapUser ? `SAP: ${emittedSapUser}` : ""}
                {emittedSapUser && emittedTime ? " · " : ""}
                {emittedTime || ""}
              </Text>
            )}
          </Box>
        )}
      </VStack>
    );
  };

  const renderMobilePrimaryAction = (q, docId, status, { inlineAudit = false } = {}) => {
    const isPendingGerenciaRow = status === "PENDIENTE_GERENCIA";
    const isPendingApproval = ["ENVIADO", "EN_PROCESO", "PENDIENTE_APROBACION", "PENDIENTE", "OBSERVADO", "EN_EDICION"].includes(status);
    const isPendingBilling = status === "PENDIENTE_FACTURACION" || status === "EN_FACTURACION";
    const canVerifyRow = isPendingGerenciaRow ? canApproveTaxOnlySap : (isAdminUser && (isPendingApproval || isPendingBilling));
    const lockCheck = checkQuoteLock(docId, authUserId, authUsername) || (q?.id ? checkQuoteLock(q.id, authUserId, authUsername) : { isLocked: false, isOwnLock: false, hasActiveLock: false });
    const isLockedByOther = Boolean(lockCheck.isLocked);
    const isLockedBySelf = Boolean(lockCheck.isOwnLock);

    const sharedInlineProps = inlineAudit
      ? { minH: "40px", h: "auto", px: 4, borderRadius: "lg", whiteSpace: "nowrap", flexShrink: 0 }
      : { h: "40px", borderRadius: "xl" };

    if (isLockedByOther && (isPendingApproval || isPendingBilling || isPendingGerenciaRow)) {
      return (
        <Button
          size="sm"
          bg="#fef3c7"
          color="#92400e"
          variant="outline"
          borderColor="#fcd34d"
          _hover={{ bg: "#fde68a" }}
          leftIcon={<Lock className="w-4 h-4 text-amber-700" />}
          onClick={() => setLockAlertTarget({ quote: q, lockInfo: lockCheck.lockInfo })}
          fontWeight="800"
          title={`En revisión por ${lockCheck.lockInfo?.lockedByUsername} (${lockCheck.lockInfo?.lockedByProfile})`}
          {...sharedInlineProps}
        >
          En Revisión 🔒
        </Button>
      );
    }

    if (isLockedBySelf && (isPendingApproval || isPendingBilling || isPendingGerenciaRow)) {
      return (
        <Button
          size="sm"
          bg="#0f766e"
          color="white"
          _hover={{ bg: "#115e59" }}
          _active={{ bg: "#134e4a" }}
          leftIcon={<Lock className="w-4 h-4 text-emerald-200" />}
          onClick={() => {
            markAsViewedByAdmin(q);
            const freshDoc = quotes.find(item => isMatchingDoc(item, q.docNumber || q.id)) || q;
            setSelectedQuote({ ...freshDoc });
            setIsDetailOpen(true);
          }}
          fontWeight="900"
          boxShadow="xs"
          title="Estás verificando esta cotización con candado activo"
          {...sharedInlineProps}
        >
          Verificando 🔒
        </Button>
      );
    }

    return (
      <Button
        size="sm"
        bg={canVerifyRow ? (isPendingGerenciaRow ? "#7e22ce" : "#0f766e") : "white"}
        color={canVerifyRow ? "white" : "#334155"}
        variant={canVerifyRow ? "solid" : "outline"}
        borderColor="#cbd5e1"
        leftIcon={<Eye className="w-4 h-4" />}
        onClick={() => {
          markAsViewedByAdmin(q);
          const freshDoc = quotes.find(item => isMatchingDoc(item, q.docNumber || q.id)) || q;
          setSelectedQuote({ ...freshDoc });
          setIsDetailOpen(true);
        }}
        fontWeight="800"
        boxShadow="xs"
        {...sharedInlineProps}
      >
        {canVerifyRow ? (isPendingGerenciaRow ? "Aprobar (Juan)" : "Verificar") : "Vista"}
      </Button>
    );
  };

  // Botones de acción por fila, con diseño ultra elegante y optimizado para móvil y escritorio
  const renderRowActions = (q, docId, status, { stack = false, hidePrimary = false } = {}) => {
    const isDraft = !status || isDraftState(status);
    const isPendingGerenciaRow = status === "PENDIENTE_GERENCIA";
    const isPendingApproval = ["ENVIADO", "EN_PROCESO", "PENDIENTE_APROBACION", "PENDIENTE", "OBSERVADO", "EN_EDICION"].includes(status);
    const isPendingBilling = status === "PENDIENTE_FACTURACION" || status === "EN_FACTURACION";
    const canVerifyRow = isPendingGerenciaRow ? canApproveTaxOnlySap : (isAdminUser && (isPendingApproval || isPendingBilling));
    const isSap = isQuoteFromSap(q);
    const isAlreadyAnulado = isCancelledState(status);
    const isApprovedOrder = status === "APROBADO" || status === "APROBADO_COMERCIAL" || status === "FACTURADO" || status === "PEDIDO_EMITIDO" || status === "EMITIDO" || status === "EMITIDO_SAP" || status === "COMPLETADO" || status === "CERRADO" || Boolean(q.sapDocNum);
    const lockCheck = checkQuoteLock(docId, authUserId, authUsername) || (q?.id ? checkQuoteLock(q.id, authUserId, authUsername) : { isLocked: false, isOwnLock: false, hasActiveLock: false });
    const isLockedByOther = Boolean(lockCheck.isLocked);

    const canShowQuickObserve = isAdminUser && !isLockedByOther && !isAlreadyAnulado && !isApprovedOrder && (
      status === "PENDIENTE" ||
      status === "ENVIADO" ||
      status === "PENDIENTE_APROBACION" ||
      status === "EN_PROCESO" ||
      status === "PENDIENTE_FACTURACION" ||
      status === "EN_FACTURACION" ||
      (isPendingGerenciaRow && canApproveTaxOnlySap)
    );
    const canViewPdfOrShare = !isAdminUser && Boolean(isApprovedOrder || isPendingApproval || isPendingBilling || isPendingGerenciaRow || status === "PENDIENTE" || status === "EN_VALIDACION" || status === "APROBADO_CREDITOS");
    const canShowTrashIcon = false; // 🚫 SOLO BORRADORES PUEDEN ELIMINARSE (manejado arriba en isDraft)
    const hasAdminViewHistory = Array.isArray(q?.historyLog) && q.historyLog.some(h => 
      h.status === "VISTO" || (h.note && (h.note.includes("abierta y leída") || h.note.includes("👁️")))
    );
    const isViewedByAdmin = Boolean(
      q?.viewedByAdmin ||
      q?.totals?.viewedByAdmin ||
      (q?.adminViewCount && Number(q.adminViewCount) > 0) ||
      (q?.totals?.adminViewCount && Number(q.totals.adminViewCount) > 0) ||
      q?.viewedAt ||
      q?.totals?.viewedAt ||
      hasAdminViewHistory
    );
    const isUnderReview = isLockedByOther || Boolean(quoteLocks[String(docId)]) || Boolean(q?.id && quoteLocks[String(q.id)]);
    const isViewedOrUnderReview = isUnderReview || isViewedByAdmin;
    const draftLockRowA = isDraft ? checkDraftEditLock(docId, activeCurrentUserId, activeCurrentUsername) : { isLockedByOther: false, hasActiveLock: false };
    const draftLockRowB = isDraft && q?.id ? checkDraftEditLock(q.id, activeCurrentUserId, activeCurrentUsername) : { isLockedByOther: false, hasActiveLock: false };
    const draftLockRow = draftLockRowA.hasActiveLock ? draftLockRowA : draftLockRowB;
    const isDraftLockedByOther = Boolean(isDraft && draftLockRow.isLockedByOther && (draftEditLocks || true));
    const draftEditorName = draftLockRow.lockInfo?.lockedByUsername || "otro usuario";

    // ─────────────────────────────────────────────────────────────
    // VISTA ESCRITORIO (Fila de Tabla compacta, ordenada y elegante)
    // ─────────────────────────────────────────────────────────────
    if (!stack) {
      return (
        <Flex w="full" minW={0} gap={isDraft ? 1 : 1.5} justify="flex-end" align="center" flexWrap={isDraft ? "nowrap" : "wrap"}>
          {/* Si es Borrador: Editar, Compartir y Borrar */}
          {isDraft ? (
            <>
              <Button
                size="xs"
                h="30px"
                bg={isDraftLockedByOther ? "#fed7aa" : "#2563eb"}
                color={isDraftLockedByOther ? "#9a3412" : "white"}
                _hover={isDraftLockedByOther ? {} : { bg: "#1d4ed8", transform: "translateY(-1px)", boxShadow: "0 2px 8px rgba(37,99,235,0.3)" }}
                _active={isDraftLockedByOther ? {} : { bg: "#1e40af" }}
                leftIcon={isDraftLockedByOther ? <Lock className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                isDisabled={isDraftLockedByOther}
                title={isDraftLockedByOther ? `En edición activa por ${draftEditorName}. Abre el detalle para ver en solo lectura${isMasterAdminUser ? " o tomar control" : ""}.` : "Editar borrador"}
                onClick={() => handleLoadQuote(q)}
                fontWeight="700"
                borderRadius="lg"
                px={2.5}
                boxShadow="xs"
              >
                {isDraftLockedByOther ? "En edición" : "Editar"}
              </Button>

              {/* Botón Compartir para Borrador (Talonario PDF y WhatsApp) */}
              <Menu isLazy placement="bottom-end">
                <MenuButton
                  as={Button}
                  size="xs"
                  h="30px"
                  variant="outline"
                  borderColor="#bbf7d0"
                  color="#15803d"
                  bg="#f0fdf4"
                  _hover={{ bg: "#dcfce7", borderColor: "#86efac", transform: "translateY(-1px)" }}
                  leftIcon={<Share2 className="w-3.5 h-3.5 text-emerald-600" />}
                  rightIcon={<ChevronDown className="w-3 h-3 text-emerald-600" />}
                  fontWeight="700"
                  borderRadius="lg"
                  px={2}
                >
                  Compartir
                </MenuButton>
                <Portal>
                  <MenuList minW="190px" py={1.5} borderRadius="xl" boxShadow="xl" borderColor="gray.200" zIndex={1800} rootProps={{ zIndex: 1800 }}>
                    <MenuItem
                      icon={<FileText className="w-4 h-4 text-teal-600" />}
                      onClick={() => {
                        markAsViewedByAdmin(q);
                        setPdfQuote(q);
                      }}
                      fontSize="xs"
                      fontWeight="700"
                      py={2}
                    >
                      Ver Talonario (PDF)
                    </MenuItem>
                    <MenuItem
                      icon={<MessageSquare className="w-4 h-4 text-green-600" />}
                      onClick={() => {
                        markAsViewedByAdmin(q);
                        setWhatsAppQuote(q);
                      }}
                      fontSize="xs"
                      fontWeight="700"
                      py={2}
                    >
                      Enviar por WhatsApp
                    </MenuItem>
                  </MenuList>
                </Portal>
              </Menu>

              <IconButton
                size="xs"
                h="30px"
                w="30px"
                variant="ghost"
                colorScheme="red"
                color="#dc2626"
                _hover={{ bg: "#fee2e2" }}
                icon={<Trash2 className="w-3.5 h-3.5" />}
                isDisabled={isDraftLockedByOther}
                onClick={() =>
                  setDeleteConfirmDoc({
                    docId,
                    status,
                    isDraft: true,
                    isAlreadyAnulado: false,
                    creatorName: q.createdByUsername || null,
                    isOwnDraft: isMyDraft(q),
                  })
                }
                aria-label="Borrar borrador"
                title={isDraftLockedByOther ? `Bloqueado: ${draftEditorName} está editando este borrador` : "Eliminar borrador"}
                borderRadius="lg"
              />
            </>
          ) : (
            <>
              {/* Botón Principal: Verificar / Ver Detalle con Control de Concurrencia */}
              {(() => {
                const lockCheck = checkQuoteLock(docId, authUserId, authUsername) || (q?.id ? checkQuoteLock(q.id, authUserId, authUsername) : { isLocked: false, isOwnLock: false, hasActiveLock: false });
                const isLockedByOther = Boolean(lockCheck.isLocked);
                const isLockedBySelf = Boolean(lockCheck.isOwnLock);

                // 🛡️ Si la cotización está siendo revisada por Facturación / Administración por otra persona:
                if (isLockedByOther && (isPendingApproval || isPendingBilling || isPendingGerenciaRow)) {
                  return (
                    <Button
                      size="xs"
                      h="30px"
                      bg="#fef3c7"
                      color="#92400e"
                      variant="outline"
                      borderColor="#fcd34d"
                      _hover={{ bg: "#fde68a", borderColor: "#f59e0b" }}
                      leftIcon={<Lock className="w-3.5 h-3.5 text-amber-700" />}
                      onClick={() => setLockAlertTarget({ quote: q, lockInfo: lockCheck.lockInfo })}
                      fontWeight="800"
                      borderRadius="lg"
                      px={2.5}
                      title={`En revisión por ${lockCheck.lockInfo?.lockedByUsername} (${lockCheck.lockInfo?.lockedByProfile})`}
                    >
                      En Revisión 🔒
                    </Button>
                  );
                }

                // 🛡️ Si la cotización está siendo revisada por el usuario actual:
                if (isLockedBySelf && (isPendingApproval || isPendingBilling || isPendingGerenciaRow)) {
                  return (
                    <Button
                      size="xs"
                      h="30px"
                      bg="#0f766e"
                      color="white"
                      _hover={{ bg: "#115e59", transform: "translateY(-1px)", boxShadow: "0 4px 12px rgba(15,118,110,0.3)" }}
                      _active={{ bg: "#134e4a" }}
                      leftIcon={<Lock className="w-3.5 h-3.5 text-emerald-200" />}
                      onClick={() => {
                        markAsViewedByAdmin(q);
                        const freshDoc = quotes.find(item => isMatchingDoc(item, q.docNumber || q.id)) || q;
                        setSelectedQuote({ ...freshDoc });
                        setIsDetailOpen(true);
                      }}
                      fontWeight="800"
                      borderRadius="lg"
                      px={2.5}
                      boxShadow="xs"
                      title="Estás verificando esta cotización con candado activo"
                    >
                      Verificando 🔒
                    </Button>
                  );
                }

                return (
                  <>
                    <Button
                      size="xs"
                      h="30px"
                      bg={canVerifyRow ? (isPendingGerenciaRow ? "#7e22ce" : "#0f766e") : "white"}
                      color={canVerifyRow ? "white" : "#334155"}
                      variant={canVerifyRow ? "solid" : "outline"}
                      borderColor="#cbd5e1"
                      _hover={
                        canVerifyRow
                          ? { bg: isPendingGerenciaRow ? "#6b21a8" : "#115e59", transform: "translateY(-1px)", boxShadow: isPendingGerenciaRow ? "0 4px 12px rgba(126,34,206,0.3)" : "0 4px 12px rgba(15,118,110,0.3)" }
                          : { bg: "#f8fafc", borderColor: "#94a3b8", transform: "translateY(-1px)" }
                      }
                      _active={{ bg: canVerifyRow ? (isPendingGerenciaRow ? "#581c87" : "#134e4a") : "#f1f5f9" }}
                      leftIcon={<Eye className="w-3.5 h-3.5" />}
                      onClick={() => {
                        markAsViewedByAdmin(q);
                        const freshDoc = quotes.find(item => isMatchingDoc(item, q.docNumber || q.id)) || q;
                        setSelectedQuote({ ...freshDoc });
                        setIsDetailOpen(true);
                      }}
                      fontWeight="700"
                      borderRadius="lg"
                      px={2.5}
                      boxShadow="xs"
                    >
                      {canVerifyRow ? (isPendingGerenciaRow ? "Aprobar (Juan)" : "Verificar") : "Vista"}
                    </Button>
                    {canShowQuickObserve && (
                      <Button
                        size="xs"
                        h="30px"
                        colorScheme="orange"
                        bg="#fff7ed"
                        color="#c2410c"
                        border="1px solid #fdba74"
                        _hover={{ bg: "#ffedd5", borderColor: "#ea580c" }}
                        leftIcon={<MessageSquare className="w-3.5 h-3.5 text-orange-600" />}
                        onClick={() => handleObserveQuote(q)}
                        fontWeight="700"
                        borderRadius="lg"
                        px={2.5}
                        title="Devolver al vendedor con observación para corrección"
                      >
                        Observar
                      </Button>
                    )}
                  </>
                );
              })()}

              {/* Botón Compartir (PDF y WhatsApp unificados en menú desplegable) */}
              {canViewPdfOrShare && (
                <Box flexShrink={0}>
                  <Menu isLazy placement="bottom-end">
                    <MenuButton
                      as={Button}
                      size="xs"
                      h="30px"
                      display="inline-flex"
                      alignItems="center"
                      whiteSpace="nowrap"
                      variant="outline"
                      borderColor="#bbf7d0"
                      color="#15803d"
                      bg="#f0fdf4"
                      _hover={{ bg: "#dcfce7", borderColor: "#86efac", transform: "translateY(-1px)" }}
                      leftIcon={<Share2 className="w-3.5 h-3.5 text-emerald-600" />}
                      rightIcon={<ChevronDown className="w-3 h-3 text-emerald-600" />}
                      fontWeight="700"
                      borderRadius="lg"
                      px={2.5}
                    >
                      Compartir
                    </MenuButton>
                    <Portal>
                      <MenuList minW="190px" py={1.5} borderRadius="xl" boxShadow="xl" borderColor="gray.200" zIndex={1800} rootProps={{ zIndex: 1800 }}>
                        <MenuItem
                          icon={<FileText className="w-4 h-4 text-teal-600" />}
                          onClick={() => {
                            markAsViewedByAdmin(q);
                            setPdfQuote(q);
                          }}
                          fontSize="xs"
                          fontWeight="700"
                          py={2}
                        >
                          Ver Talonario (PDF)
                        </MenuItem>
                        <MenuItem
                          icon={<MessageSquare className="w-4 h-4 text-green-600" />}
                          onClick={() => {
                            markAsViewedByAdmin(q);
                            setWhatsAppQuote(q);
                          }}
                          fontSize="xs"
                          fontWeight="700"
                          py={2}
                        >
                          Enviar por WhatsApp
                        </MenuItem>
                      </MenuList>
                    </Portal>
                  </Menu>
                </Box>
              )}

              {/* Botón Corregir para cotizaciones observadas (SOLO PARA VENDEDOR) */}
              {!isAdminUser && (status === "OBSERVADO" || status === "EN_EDICION") && (
                <Button
                  size="xs"
                  h="30px"
                  bg="#ea580c"
                  color="white"
                  _hover={{ bg: "#c2410c", transform: "translateY(-1px)", boxShadow: "0 2px 8px rgba(234,88,12,0.3)" }}
                  _active={{ bg: "#9a3412" }}
                  leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                  onClick={() => handleLoadQuote(q)}
                  fontWeight="700"
                  borderRadius="lg"
                  px={2.5}
                  boxShadow="xs"
                >
                  Corregir
                </Button>
              )}

              {/* Vendedor: Botón Retirar si aún no fue abierta por el admin ni está en revisión */}
              {!isAdminUser && isPendingApproval && !isViewedOrUnderReview && (
                <Button
                  size="xs"
                  h="30px"
                  variant="outline"
                  borderColor="#fdba74"
                  color="#c2410c"
                  bg="#fff7ed"
                  _hover={{ bg: "#ffedd5", borderColor: "#fb923c" }}
                  leftIcon={<Undo2 className="w-3.5 h-3.5" />}
                  onClick={() => handleRecallQuote(q)}
                  fontWeight="700"
                  borderRadius="lg"
                  px={2.5}
                >
                  Retirar
                </Button>
              )}

              {/* Administrador: Solo cotizaciones del aplicativo en validación o anuladas se pueden anular o eliminar */}
              {canShowTrashIcon && (
                <IconButton
                  size="xs"
                  h="30px"
                  w="30px"
                  variant="ghost"
                  colorScheme="red"
                  color="#dc2626"
                  _hover={{ bg: "#fee2e2" }}
                  icon={<Trash2 className="w-3.5 h-3.5" />}
                  onClick={() => setDeleteConfirmDoc({ docId, status, isDraft: false, isAlreadyAnulado })}
                  aria-label={isAlreadyAnulado ? "Eliminar definitivamente" : "Anular cotización"}
                  title={isAlreadyAnulado ? "Eliminar cotización definitivamente del sistema" : "Anular cotización del aplicativo"}
                  borderRadius="lg"
                />
              )}
            </>
          )}
        </Flex>
      );
    }

    // ─────────────────────────────────────────────────────────────
    // VISTA MÓVIL (Tarjeta con botones de toque amplio)
    // ─────────────────────────────────────────────────────────────
    const hasCorregir = !isAdminUser && (status === "OBSERVADO" || status === "EN_EDICION");
    const hasRecall = isPendingApproval && !isAdminUser && !isViewedOrUnderReview;
    const secondaryCount = (canViewPdfOrShare ? 1 : 0) + (hasCorregir ? 1 : 0) + (canShowQuickObserve ? 1 : 0);

    if (!isDraft && hidePrimary && secondaryCount === 0 && !canShowTrashIcon && !hasRecall) {
      return null;
    }

    return (
      <VStack spacing={2} align="stretch" w="full">
        {isDraft ? (
          <Grid templateColumns="1fr 1fr auto" gap={1.5} w="full">
            <Button
              size="sm"
              h="38px"
              px={2.5}
              fontSize="xs"
              minW={0}
              bg={isDraftLockedByOther ? "#fed7aa" : "#2563eb"}
              color={isDraftLockedByOther ? "#9a3412" : "white"}
              _hover={isDraftLockedByOther ? {} : { bg: "#1d4ed8" }}
              leftIcon={isDraftLockedByOther ? <Lock className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
              isDisabled={isDraftLockedByOther}
              onClick={() => handleLoadQuote(q)}
              fontWeight="800"
              borderRadius="xl"
            >
              <Text as="span" display={{ base: "inline", sm: "none" }}>{isDraftLockedByOther ? "En edición" : "Editar"}</Text>
              <Text as="span" display={{ base: "none", sm: "inline" }}>{isDraftLockedByOther ? `Editando (${draftEditorName})` : "Editar Borrador"}</Text>
            </Button>

            {/* Botón Compartir para Borrador Mobile (Talonario PDF y WhatsApp) */}
            <Box minW={0}>
              <Menu isLazy placement="bottom-end">
                <MenuButton
                  as={Button}
                  size="sm"
                  h="38px"
                  w="full"
                  px={2.5}
                  fontSize="xs"
                  display="inline-flex"
                  alignItems="center"
                  justifyContent="center"
                  whiteSpace="nowrap"
                  variant="outline"
                  borderColor="#bbf7d0"
                  color="#15803d"
                  bg="#f0fdf4"
                  _hover={{ bg: "#dcfce7", borderColor: "#86efac" }}
                  leftIcon={<Share2 className="w-3.5 h-3.5 text-emerald-600" />}
                  rightIcon={<ChevronDown className="w-3 h-3 text-emerald-600" />}
                  fontWeight="800"
                  borderRadius="xl"
                >
                  Compartir
                </MenuButton>
                <Portal>
                  <MenuList minW="200px" py={1.5} borderRadius="xl" boxShadow="xl" borderColor="gray.200" zIndex={1800} rootProps={{ zIndex: 1800 }}>
                    <MenuItem
                      icon={<FileText className="w-4 h-4 text-teal-600" />}
                      onClick={() => {
                        markAsViewedByAdmin(q);
                        setPdfQuote(q);
                      }}
                      fontSize="sm"
                      fontWeight="700"
                      py={2.5}
                    >
                      Ver Talonario (PDF)
                    </MenuItem>
                    <MenuItem
                      icon={<MessageSquare className="w-4 h-4 text-green-600" />}
                      onClick={() => {
                        markAsViewedByAdmin(q);
                        setWhatsAppQuote(q);
                      }}
                      fontSize="sm"
                      fontWeight="700"
                      py={2.5}
                    >
                      Enviar por WhatsApp
                    </MenuItem>
                  </MenuList>
                </Portal>
              </Menu>
            </Box>

            <IconButton
              size="sm"
              h="38px"
              w="38px"
              variant="outline"
              borderColor="#fca5a5"
              color="#dc2626"
              bg="#fef2f2"
              icon={<Trash2 className="w-4 h-4" />}
              isDisabled={isDraftLockedByOther}
              title={isDraftLockedByOther ? `Bloqueado: ${draftEditorName} está editando este borrador` : "Eliminar borrador"}
              onClick={() => setDeleteConfirmDoc({ docId, status, isDraft: true, isAlreadyAnulado: false, creatorName: q.createdByUsername || null, isOwnDraft: isMyDraft(q) })}
              aria-label="Borrar borrador"
              borderRadius="xl"
            />
          </Grid>
        ) : (() => {
          const gridCols = (() => {
            if (hidePrimary) {
              if (secondaryCount === 0 && !canShowTrashIcon) return null;
              if (secondaryCount <= 1 && !canShowTrashIcon) return "1fr";
              if (secondaryCount === 1 && canShowTrashIcon) return "1fr auto";
              return canShowTrashIcon ? "1fr 1fr auto" : "1fr 1fr";
            }
            const totalMain = 1 + secondaryCount;
            if (totalMain === 1 && !canShowTrashIcon) return "1fr";
            if (totalMain === 1 && canShowTrashIcon) return "1fr auto";
            return canShowTrashIcon ? "1fr 1fr auto" : "1fr 1fr";
          })();

          return (
            <>
              {gridCols && (
                <Grid templateColumns={gridCols} gap={2} w="full">
                  {!hidePrimary && renderMobilePrimaryAction(q, docId, status)}

                  {/* Botón Compartir Mobile (PDF y WhatsApp unificados en menú desplegable) */}
                  {canViewPdfOrShare && (
                    <Box minW={0}>
                      <Menu isLazy placement="bottom-end">
                        <MenuButton
                          as={Button}
                          size="sm"
                          h="40px"
                          w="full"
                          variant="outline"
                          borderColor="#bbf7d0"
                          color="#15803d"
                          bg="#f0fdf4"
                          _hover={{ bg: "#dcfce7", borderColor: "#86efac" }}
                          leftIcon={<Share2 className="w-4 h-4 text-emerald-600" />}
                          rightIcon={<ChevronDown className="w-3.5 h-3.5 text-emerald-600" />}
                          fontWeight="800"
                          borderRadius="xl"
                        >
                          Compartir
                        </MenuButton>
                        <Portal>
                          <MenuList minW="200px" py={1.5} borderRadius="xl" boxShadow="xl" borderColor="gray.200" zIndex={1800} rootProps={{ zIndex: 1800 }}>
                            <MenuItem
                              icon={<FileText className="w-4 h-4 text-teal-600" />}
                              onClick={() => {
                                markAsViewedByAdmin(q);
                                setPdfQuote(q);
                              }}
                              fontSize="sm"
                              fontWeight="700"
                              py={2.5}
                            >
                              Ver Talonario (PDF)
                            </MenuItem>
                            <MenuItem
                              icon={<MessageSquare className="w-4 h-4 text-green-600" />}
                              onClick={() => {
                                markAsViewedByAdmin(q);
                                setWhatsAppQuote(q);
                              }}
                              fontSize="sm"
                              fontWeight="700"
                              py={2.5}
                            >
                              Enviar por WhatsApp
                            </MenuItem>
                          </MenuList>
                        </Portal>
                      </Menu>
                    </Box>
                  )}

                  {/* Botón Corregir para cotizaciones observadas (Mobile - SOLO PARA VENDEDOR) */}
                  {hasCorregir && (
                    <Button
                      size="sm"
                      h="40px"
                      bg="#ea580c"
                      color="white"
                      _hover={{ bg: "#c2410c" }}
                      leftIcon={<Edit3 className="w-4 h-4" />}
                      onClick={() => handleLoadQuote(q)}
                      fontWeight="800"
                      borderRadius="xl"
                      boxShadow="xs"
                    >
                      ✏️ Corregir
                    </Button>
                  )}

                  {/* Administrador: Botón Observar rápido (Mobile) */}
                  {canShowQuickObserve && (
                    <Button
                      size="sm"
                      h="40px"
                      colorScheme="orange"
                      bg="#fff7ed"
                      color="#c2410c"
                      border="1.5px solid #fdba74"
                      _hover={{ bg: "#ffedd5" }}
                      leftIcon={<MessageSquare className="w-4 h-4 text-orange-600" />}
                      onClick={() => handleObserveQuote(q)}
                      fontWeight="800"
                      borderRadius="xl"
                    >
                      Observar
                    </Button>
                  )}

                  {canShowTrashIcon && (
                    <IconButton
                      size="sm"
                      h="40px"
                      w="40px"
                      variant="outline"
                      borderColor="#fca5a5"
                      color="#dc2626"
                      bg="#fef2f2"
                      _hover={{ bg: "#fee2e2" }}
                      icon={<Trash2 className="w-4 h-4" />}
                      onClick={() => setDeleteConfirmDoc({ docId, status, isDraft: false, isAlreadyAnulado })}
                      aria-label={isAlreadyAnulado ? "Eliminar definitivamente" : "Anular cotización"}
                      title={isAlreadyAnulado ? "Eliminar cotización definitivamente del sistema" : "Anular cotización del aplicativo"}
                      borderRadius="xl"
                    />
                  )}
                </Grid>
              )}

              {/* Móvil: Vendedor Retirar Solicitud si aún no fue abierta por el admin ni está en revisión */}
              {hasRecall && (
                <Button
                  size="sm"
                  h="38px"
                  variant="outline"
                  borderColor="#fdba74"
                  color="#c2410c"
                  bg="#fff7ed"
                  _hover={{ bg: "#ffedd5" }}
                  leftIcon={<Undo2 className="w-4 h-4" />}
                  onClick={() => handleRecallQuote(q)}
                  fontWeight="800"
                  borderRadius="xl"
                  w="full"
                >
                  Retirar y Corregir Cotización
                </Button>
              )}
            </>
          );
        })()}
      </VStack>
    );
  };

  return (
    <Box w="full" maxW="100%" minW={0} overflowX="clip" py={{ base: 0, md: 2 }}>
      <VStack align="stretch" spacing={{ base: 2.5, md: 5 }} w="full" minW={0}>
        {/* KPI CARDS: PÍLDORAS COMPACTAS EN MÓVIL / TARJETAS AMPLIAS EN ESCRITORIO */}
        <Box bg={{ base: "white", md: "#f8fafc" }} p={{ base: 2.5, md: 4 }} borderRadius={{ base: "xl", md: "2xl" }} border="1px solid" borderColor="#e2e8f0" boxShadow="xs" w="full" minW={0} overflow="visible">
          <Text fontSize={{ base: "10px", md: "xs" }} fontWeight="900" color="#475569" mb={{ base: 3, md: 4 }} textTransform="uppercase" letterSpacing="wider">
            Filtrar por fase comercial:
          </Text>
          {(() => {
            const filterCards = [
              { id: "ALL", label: "Todas", count: counts.ALL, color: "#475569", bgSelected: "#475569", bgGlow: "#f1f5f9" },
              { id: "ENVIADO", label: "1. Pend. Aprob.", count: counts.ENVIADO, color: "#0284c7", bgSelected: "#0284c7", bgGlow: "#e0f2fe" },
              { id: "APROBADO", label: "2. Aprobados", count: counts.APROBADO, color: "#16a34a", bgSelected: "#16a34a", bgGlow: "#dcfce7" },
              ...(canViewDrafts ? [
                { id: "GENERADO", label: "Borradores", isTrash: true, count: counts.GENERADO, color: "#dc2626", bgSelected: "#dc2626", bgGlow: "#fef2f2" }
              ] : []),
              // 🛡️ Solo visibles para Administrador y Facturación
              ...(isAdminUser ? [
                { id: "ANULADO", label: "Anuladas", count: counts.ANULADO, color: "#dc2626", bgSelected: "#dc2626", bgGlow: "#fee2e2" }
              ] : [])
            ];
            const numCols = filterCards.length;

            return (
              <Grid templateColumns={{ base: "repeat(2, minmax(0, 1fr))", md: `repeat(${Math.min(3, numCols)}, minmax(0, 1fr))`, lg: `repeat(${numCols}, minmax(0, 1fr))` }} gap={{ base: 2.5, md: 3 }} w="full" minW={0} overflow="visible">
                {filterCards.map((card) => {
                  const isSelected = selectedTab === card.id;
                  const showPendingApproverAlert = card.id === "ENVIADO" && isAdminUser && card.count > 0;
                  const cardAnimation = showPendingApproverAlert
                    ? (isIncomingPendingBurst
                        ? "pendingCardIncomingShake 0.65s ease-in-out 4"
                        : "pendingCardAttention 2.6s ease-in-out infinite")
                    : undefined;

                  return (
                    <Flex
                      key={card.id}
                      position="relative"
                      overflow="visible"
                      onClick={() => setSelectedTab(card.id)}
                      cursor="pointer"
                      direction="column"
                      align="center"
                      justify="center"
                      gap={1}
                      bg={isSelected ? card.bgSelected : (showPendingApproverAlert ? "#f0f9ff" : "white")}
                      color={isSelected ? "white" : card.color}
                      py={{ base: 2.5, md: 3.5 }}
                      px={{ base: 2, md: 3.5 }}
                      borderRadius="xl"
                      border={{ base: "2px solid", md: "2.5px solid" }}
                      borderColor={isSelected ? card.bgSelected : (showPendingApproverAlert ? "#0284c7" : "#cbd5e1")}
                      boxShadow={
                        showPendingApproverAlert
                          ? "0 0 0 3px rgba(14, 165, 233, 0.22), 0 6px 14px rgba(2, 132, 199, 0.18)"
                          : (isSelected ? "md" : "xs")
                      }
                      transition="all 0.15s ease-in-out"
                      textAlign="center"
                      userSelect="none"
                      minW={0}
                      sx={
                        showPendingApproverAlert
                          ? {
                              animation: cardAnimation,
                              "@keyframes pendingCardAttention": {
                                "0%, 100%": {
                                  transform: "translateY(0) rotate(0deg)",
                                  boxShadow: "0 0 0 2px rgba(14, 165, 233, 0.18), 0 4px 10px rgba(2, 132, 199, 0.16)",
                                },
                                "20%": {
                                  transform: "translateY(-3px) rotate(-0.8deg) scale(1.015)",
                                  boxShadow: "0 0 0 5px rgba(14, 165, 233, 0.30), 0 8px 18px rgba(2, 132, 199, 0.28)",
                                },
                                "35%": {
                                  transform: "translateY(0) rotate(0.8deg) scale(1.01)",
                                },
                                "50%": {
                                  transform: "translateY(-2px) rotate(0deg)",
                                },
                                "65%": {
                                  transform: "translateY(0) rotate(0deg)",
                                },
                              },
                              "@keyframes pendingCardIncomingShake": {
                                "0%, 100%": {
                                  transform: "translateY(0) rotate(0deg) scale(1)",
                                  boxShadow: "0 0 0 4px rgba(14, 165, 233, 0.35), 0 8px 20px rgba(2, 132, 199, 0.32)",
                                },
                                "20%": {
                                  transform: "translateY(-6px) rotate(-2.2deg) scale(1.04)",
                                  boxShadow: "0 0 0 7px rgba(56, 189, 248, 0.45), 0 12px 24px rgba(2, 132, 199, 0.4)",
                                },
                                "45%": {
                                  transform: "translateY(-4px) rotate(2.2deg) scale(1.04)",
                                },
                                "70%": {
                                  transform: "translateY(-2px) rotate(-1.2deg) scale(1.02)",
                                },
                              },
                            }
                          : undefined
                      }
                      _hover={{ transform: "translateY(-1px)", borderColor: card.color }}
                      _active={{ transform: "scale(0.97)" }}
                    >
                      {showPendingApproverAlert && (
                        <Box
                          position="absolute"
                          top={{ base: "-13px", md: "-15px" }}
                          left="50%"
                          zIndex={3}
                          pointerEvents="none"
                          bgGradient="linear(to-r, #0284c7, #0ea5e9)"
                          color="white"
                          px={{ base: 2, md: 2.5 }}
                          py="2px"
                          borderRadius="full"
                          border="2px solid white"
                          boxShadow="0 4px 12px rgba(2, 132, 199, 0.45)"
                          fontSize={{ base: "8.5px", md: "9.5px" }}
                          fontWeight="900"
                          letterSpacing="wider"
                          textTransform="uppercase"
                          whiteSpace="nowrap"
                          sx={{
                            animation: isIncomingPendingBurst
                              ? "pendingCloudBounce 0.55s ease-in-out infinite"
                              : "pendingCloudBounce 1.25s ease-in-out infinite",
                            "@keyframes pendingCloudBounce": {
                              "0%, 100%": { transform: "translate(-50%, 0px) scale(1)" },
                              "50%": { transform: "translate(-50%, -5px) scale(1.05)" },
                            },
                            "&::after": {
                              content: '""',
                              position: "absolute",
                              bottom: "-6px",
                              left: "50%",
                              transform: "translateX(-50%)",
                              width: 0,
                              height: 0,
                              borderLeft: "5px solid transparent",
                              borderRight: "5px solid transparent",
                              borderTop: "6px solid #0ea5e9",
                            },
                          }}
                        >
                          ☁️ Pendiente
                        </Box>
                      )}
                      {card.isTrash ? (
                        <Flex align="center" justify="center" h={{ base: "22px", md: "32px" }}>
                          <Trash2 className="w-5 h-5 md:w-7 md:h-7 stroke-[2.5]" />
                        </Flex>
                      ) : (
                        <Text
                          color={isSelected ? "white" : card.color}
                          fontSize={{ base: "lg", md: "2xl" }}
                          fontWeight="900"
                          lineHeight="1"
                        >
                          {card.count}
                        </Text>
                      )}
                      <Text fontSize={{ base: "10px", md: "11px" }} fontWeight="800" textTransform="uppercase" letterSpacing="tight" noOfLines={1}>
                        {card.label} {card.isTrash && `(${card.count})`}
                      </Text>
                    </Flex>
                  );
                })}
              </Grid>
            );
          })()}
        </Box>

        {/* BUSCADOR DE COTIZACIONES RÁPIDO */}
        <Flex direction={{ base: "column", md: "row" }} justify="space-between" align={{ base: "stretch", md: "center" }} gap={{ base: 2, md: 3 }} bg="white" p={{ base: 2.5, md: 4 }} borderRadius={{ base: "xl", md: "2xl" }} border="1px solid" borderColor="#e2e8f0" boxShadow="xs" w="full" minW={0}>
          <Box minW={0}>
            <Heading fontSize={{ base: "11px", md: "xs" }} color="emerald.900" fontWeight="950" textTransform="uppercase" letterSpacing="wide">
              Listado del Seguimiento Comercial
            </Heading>
            <Text display={{ base: "none", sm: "block" }} fontSize="11px" color="gray.600" fontWeight="600">
              Usa la barra de búsqueda para encontrar clientes por nombre o RUC
            </Text>
          </Box>
          <HStack spacing={2} w={{ base: "full", md: "auto" }} minW={0}>
            <InputGroup size={{ base: "sm", md: "md" }} flex="1" minW={0} maxW={{ base: "full", md: "380px" }}>
              <InputLeftElement pointerEvents="none">
                <Search className="w-3.5 h-3.5 md:w-4 md:h-4 text-gray-500" />
              </InputLeftElement>
              <Input
                placeholder="Buscar cliente, RUC o N°..."
                borderRadius="xl"
                fontSize={{ base: "xs", md: "sm" }}
                fontWeight="700"
                borderColor="#cbd5e1"
                _placeholder={{ color: 'gray.400' }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                pr={searchQuery ? "2.5rem" : "1rem"}
              />
              {searchQuery && (
                <InputRightElement>
                  {isDeepSearching ? (
                    <Spinner size="xs" color="emerald.600" mr={1} />
                  ) : (
                    <IconButton
                      size="xs"
                      variant="ghost"
                      icon={<X className="w-3.5 h-3.5 text-gray-400 hover:text-gray-700" />}
                      onClick={() => setSearchQuery("")}
                      aria-label="Limpiar búsqueda"
                      borderRadius="full"
                      mr={1}
                    />
                  )}
                </InputRightElement>
              )}
            </InputGroup>
            <Tooltip label="Actualizar cotizaciones del servidor">
              <IconButton
                icon={<RefreshCw className={`w-3.5 h-3.5 md:w-4 md:h-4 ${isRefreshing ? "animate-spin text-emerald-600" : ""}`} />}
                size={{ base: "sm", md: "md" }}
                variant="outline"
                borderRadius="xl"
                isLoading={isRefreshing || (isServerLoading && quotes.length === 0)}
                onClick={() => handleRefresh(true)}
                aria-label="Actualizar"
                _hover={{ bg: "emerald.50", borderColor: "emerald.300" }}
              />
            </Tooltip>
          </HStack>
        </Flex>

        {/* BARRA DE PROGRESO DISCRETA AL ACTUALIZAR */}
        {(isRefreshing || isServerLoading) && (
          <Box w="full" px={1} mb={-2}>
            <Progress size="xs" isIndeterminate colorScheme="green" bg="green.50" borderRadius="full" />
          </Box>
        )}

        {/* TABLA PRINCIPAL OPTIMIZADA CON ALTO CONTRASTE (solo escritorio, fija sin scroll horizontal) */}
        <Box display={{ base: "none", lg: "block" }} bg="white" borderRadius="2xl" border="1.5px solid" borderColor="#cbd5e1" boxShadow="sm" overflowX="clip" overflowY="visible" width="100%" maxW="100%">
          <Table variant="simple" size="sm" w="full" style={{ width: "100%", tableLayout: "fixed" }}>
            <Thead bg="#0e572b">
              <Tr>
                <Th py={3} px={3} fontSize="11px" color="white" fontWeight="900" letterSpacing="wider" w={canViewApprovalAudit ? "25%" : "33%"}>DOCUMENTO Y CLIENTE</Th>
                <Th py={3} px={2} fontSize="11px" color="white" fontWeight="900" letterSpacing="wider" textAlign="center" w={canViewApprovalAudit ? "9%" : "10%"}>FECHA</Th>
                <Th py={3} px={2} fontSize="11px" color="white" fontWeight="900" letterSpacing="wider" textAlign="right" w={canViewApprovalAudit ? "9%" : "10%"}>TOTAL</Th>
                <Th py={3} px={2} fontSize="11px" color="white" fontWeight="900" letterSpacing="wider" textAlign="center" w={canViewApprovalAudit ? "17%" : "20%"}>ESTADO DE APROBACIÓN</Th>
                {canViewApprovalAudit && (
                  <Th py={3} px={2} fontSize="11px" color="white" fontWeight="900" letterSpacing="wider" w="16%">APROBACIÓN / ENVÍO SAP</Th>
                )}
                <Th py={3} px={3} fontSize="11px" color="white" fontWeight="900" letterSpacing="wider" textAlign="center" w={canViewApprovalAudit ? "24%" : "27%"}>ACCIONES</Th>
              </Tr>
            </Thead>
            <Tbody>
              {((isServerLoading || isRefreshing) && quotes.length === 0) ? (
                <>
                  <Tr bg="linear-gradient(90deg, rgba(16, 185, 129, 0.08) 0%, rgba(5, 150, 105, 0.15) 50%, rgba(16, 185, 129, 0.08) 100%)">
                    <Td colSpan={canViewApprovalAudit ? 6 : 5} py={3.5} textAlign="center" borderBottom="1.5px solid" borderColor="emerald.200">
                      <Flex align="center" justify="center" gap={3}>
                        <Spinner size="xs" color="emerald.600" speed="0.7s" thickness="2.5px" />
                        <Text fontSize="xs" fontWeight="900" color="emerald.900" letterSpacing="wide">
                          ⚡ Sincronizando seguimiento comercial con SAP Business One en tiempo real...
                        </Text>
                      </Flex>
                    </Td>
                  </Tr>
                  {[1, 2, 3, 4, 5].map((idx) => (
                    <Tr key={`skeleton-row-${idx}`} borderBottom="1px solid" borderColor="#e2e8f0" _hover={{ bg: "gray.50" }}>
                      <Td py={3.5} px={4}>
                        <VStack align="flex-start" spacing={1.5}>
                          <Skeleton height="14px" width="120px" borderRadius="md" startColor="gray.100" endColor="green.100" speed={1.1} />
                          <Skeleton height="18px" width="240px" borderRadius="md" startColor="gray.100" endColor="green.100" speed={1.1} />
                          <Skeleton height="12px" width="90px" borderRadius="md" startColor="gray.100" endColor="green.100" speed={1.1} />
                        </VStack>
                      </Td>
                      <Td py={3.5} px={3}>
                        <Skeleton height="14px" width="80px" borderRadius="md" startColor="gray.100" endColor="green.100" speed={1.1} />
                      </Td>
                      <Td py={3.5} px={3} textAlign="right">
                        <Skeleton height="16px" width="70px" borderRadius="md" ml="auto" startColor="gray.100" endColor="green.100" speed={1.1} />
                      </Td>
                      <Td py={3.5} px={3} textAlign="center">
                        <Skeleton height="24px" width="130px" borderRadius="full" mx="auto" startColor="gray.100" endColor="green.100" speed={1.1} />
                      </Td>
                      {canViewApprovalAudit && (
                        <Td py={3.5} px={3}>
                          <Skeleton height="22px" width="125px" borderRadius="md" startColor="gray.100" endColor="green.100" speed={1.1} />
                        </Td>
                      )}
                      <Td py={3.5} px={4} textAlign="right">
                        <HStack justify="flex-end" spacing={2}>
                          <Skeleton height="30px" width="75px" borderRadius="lg" startColor="gray.100" endColor="green.100" speed={1.1} />
                          <Skeleton height="30px" width="55px" borderRadius="lg" startColor="gray.100" endColor="green.100" speed={1.1} />
                        </HStack>
                      </Td>
                    </Tr>
                  ))}
                </>
              ) : paginatedQuotes.length === 0 ? (
                <Tr>
                  <Td colSpan={canViewApprovalAudit ? 6 : 5} textAlign="center" py={12} color="gray.500" fontWeight="700" fontSize="sm">
                    No se encontraron cotizaciones en este estado.
                  </Td>
                </Tr>
              ) : (
                paginatedQuotes.map((q) => {
                  const docId = q.docNumber || q.id;
                  const status = q.approvalStatus || q.state || "GENERADO";
                  const clientName = cleanClientName(q);
                  const sellerName = formatQuoteSellerName(q, sellersList);
                  const displayTotal = getQuoteDisplayTotal(q);

                  const hasAdditionalDiscount = checkHasAdditionalDiscount(q);
                  const hasTaxOnly = checkHasTaxOnly(q);
                  const sapDocNum = q.sapDocNum || q.totals?.sapDocNum || (q.isSapDirect ? (q.DocNum || q.totals?.DocNum) : null);
                  const isHighlighted = highlightedDocId && (String(docId) === highlightedDocId || String(q.id) === highlightedDocId);

                  const rawDocStr = String(q.docNumber || "").trim();
                  const isPlaceholderDoc = !rawDocStr || ["COT-PENDIENTE", "COT-NUEVA", "COT-000000", "PENDIENTE"].includes(rawDocStr.toUpperCase());
                  const numericId = (q.id && !isNaN(Number(q.id)) && Number(q.id) > 0) ? Number(q.id) : (docId && !isNaN(Number(docId)) && Number(docId) > 0 ? Number(docId) : null);
                  const displayDocNumber = (!isPlaceholderDoc && (rawDocStr.startsWith("COT-WEB-") || rawDocStr.startsWith("COT-")))
                    ? rawDocStr
                    : (numericId ? `COT-WEB-${String(numericId).padStart(6, '0')}` : (sapDocNum ? `COT-${String(sapDocNum).padStart(6, '0')}` : "COT-PENDIENTE"));

                  return (
                    <Tr
                      key={docId}
                      bg={isHighlighted ? "#f0fdf4" : "transparent"}
                      borderLeft={isHighlighted ? "4px solid #16a34a" : "none"}
                      transition="all 0.35s ease"
                      _hover={{ bg: isHighlighted ? "#dcfce7" : "#f8fafc" }}
                      borderBottom="1px solid"
                      borderColor="#e2e8f0"
                    >
                      {/* Documento, Cliente y Vendedor consolidado */}
                      <Td py={2.5} px={3}>
                        <VStack align="flex-start" spacing={1} w="full">
                          <Flex gap={1.5} align="center" wrap="wrap" w="full">
                            {Boolean(sapDocNum || (status === "EMITIDO" && q.docNumber && !String(q.docNumber).includes("WEB") && !String(q.docNumber).includes("PENDIENTE"))) ? (
                              <Text fontSize="sm" fontWeight="950" color="#0e572b" fontFamily="mono">
                                {q.docNumber && String(q.docNumber).startsWith("COT-") && !String(q.docNumber).includes("WEB") ? q.docNumber : `COT-${String(sapDocNum).padStart(6, '0')}`}
                              </Text>
                            ) : displayDocNumber && displayDocNumber !== "COT-PENDIENTE" ? (
                              <Text fontSize="sm" fontWeight="950" color="#0e572b" fontFamily="mono">
                                {displayDocNumber}
                              </Text>
                            ) : (
                              <Badge
                                colorScheme="orange"
                                variant="subtle"
                                px={2}
                                py={0.5}
                                borderRadius="md"
                                fontSize="xs"
                                fontWeight="900"
                                letterSpacing="wide"
                                title={q.id ? `ID Web: #${q.id}` : undefined}
                              >
                                COT-PENDIENTE
                              </Badge>
                            )}
                            {!isDraftState(status) && sapDocNum && (
                              <Badge {...QUOTE_PASTEL_BADGES.sapOrder} fontSize="9.5px" px={2} py={0.5} borderRadius="md" fontWeight="800">
                                🏛️ Orden SAP: #{sapDocNum}
                              </Badge>
                            )}

                            {hasTaxOnly && (
                              <Badge
                                {...QUOTE_PASTEL_BADGES.taxOnly}
                                fontSize="9.5px"
                                px={2}
                                py={0.5}
                                borderRadius="md"
                                fontWeight="800"
                                title="Cotización con artículos en Transferencia Gratuita (Solo IGV 18%)"
                              >
                                🎁 TRANSFERENCIA GRATUITA (SOLO IGV)
                              </Badge>
                            )}

                            {hasAdditionalDiscount && (
                              <Badge {...QUOTE_PASTEL_BADGES.additionalDiscount} fontSize="9.5px" px={2} py={0.5} borderRadius="md" fontWeight="800">
                                ⚡ DESCUENTO ADICIONAL APLICADO
                              </Badge>
                            )}

                            {(q.hasDebt || q.hasOverdueDebt || q.totals?.hasDebt || q.totals?.hasOverdueDebt) && (() => {
                              const isOverdue = Boolean(q.hasOverdueDebt || q.totals?.hasOverdueDebt || (typeof q.debtSummary === 'string' && q.debtSummary.toLowerCase().includes("vencida:") && !q.debtSummary.includes("$0.00")));
                              return (
                                <Badge
                                  {...(isOverdue ? QUOTE_PASTEL_BADGES.overdueDebt : QUOTE_PASTEL_BADGES.upToDateDebt)}
                                  fontSize="9.5px"
                                  px={2}
                                  py={0.5}
                                  borderRadius="md"
                                  fontWeight="800"
                                  title={q.debtSummary || q.totals?.debtSummary || (isOverdue ? "Cliente con deuda vencida" : "Cliente al día con saldo por vencer")}
                                >
                                  {isOverdue ? "⚠️ DEUDA VENCIDA" : "🗓️ AL DÍA (POR VENCER)"}
                                </Badge>
                              );
                            })()}

                            {(q.exceedsCreditLimit || q.totals?.exceedsCreditLimit) && (
                              <Badge
                                {...QUOTE_PASTEL_BADGES.creditOverflow}
                                fontSize="9.5px"
                                px={2}
                                py={0.5}
                                borderRadius="md"
                                fontWeight="800"
                                title={`Límite de crédito SAP excedido por +$${formatThousands(q.creditOverflowAmount || q.totals?.creditOverflow || 0)} USD`}
                              >
                                💳 SOBREGIRO CRÉDITO {Number(q.creditOverflowAmount || q.totals?.creditOverflow || 0) > 0 ? `(+$${formatThousands(q.creditOverflowAmount || q.totals?.creditOverflow)} USD)` : ""}
                              </Badge>
                            )}
                          </Flex>
                          <Text
                            fontWeight="900"
                            color="#0f172a"
                            fontSize="sm"
                            lineHeight="short"
                            maxW="full"
                            w="full"
                            wordBreak="break-word"
                            title={clientName}
                          >
                            {clientName}
                          </Text>
                          <HStack spacing={2} wrap="wrap">
                            <Badge bg="#f1f5f9" color="#475569" fontSize="10px" px={2} py={0.5} borderRadius="md" fontWeight="700" textTransform="none">
                              Vend: {sellerName}
                            </Badge>
                            {isDraftState(status) && (q.createdByUsername || isMyDraft(q)) && (
                              <Badge
                                bg={isMyDraft(q) ? "#eef2ff" : "#fef3c7"}
                                color={isMyDraft(q) ? "#3730a3" : "#92400e"}
                                border="1px solid"
                                borderColor={isMyDraft(q) ? "#c7d2fe" : "#fcd34d"}
                                fontSize="10px"
                                px={2}
                                py={0.5}
                                borderRadius="md"
                                fontWeight="800"
                                textTransform="none"
                                title="Usuario real que creó este borrador"
                              >
                                👤 Creado por: {q.createdByUsername || authUsername || "Tú"}{isMyDraft(q) ? " (Tú)" : ""}
                              </Badge>
                            )}
                            {q.items?.some(i => i.stock === 0) && (
                              <Badge {...QUOTE_PASTEL_BADGES.outOfStock} fontSize="9.5px" px={1.5} py={0.5} borderRadius="md" fontWeight="800">
                                ⚠️ AGOTADOS
                              </Badge>
                            )}
                          </HStack>
                        </VStack>
                      </Td>

                      {/* Fecha */}
                      <Td fontSize="xs" color="gray.850" fontWeight="800" py={2.5} px={2} whiteSpace="nowrap">
                        {q.docDate ? String(q.docDate).split("T")[0] : (q.createdAt ? String(q.createdAt).split("T")[0] : "—")}
                      </Td>

                      {/* Total */}
                      <Td textAlign="right" fontWeight="900" color="#0f172a" fontFamily="mono" fontSize="xs" py={2.5} px={2} whiteSpace="nowrap">
                        <VStack align="flex-end" spacing={0.5}>
                          <Text as="span">{displayTotal.formatted}</Text>
                          {displayTotal.isSol && (
                            <Badge colorScheme="teal" variant="subtle" fontSize="8.5px" px={1} py={0} borderRadius="sm" fontWeight="800">
                              SOL
                            </Badge>
                          )}
                        </VStack>
                      </Td>

                      {/* Píldora de Estado */}
                      <Td textAlign="center" py={2.5} px={2}>
                        <Flex
                          justify="center"
                          align="center"
                          w="full"
                          minW={0}
                          flexWrap="wrap"
                          sx={{ "& .chakra-badge": { whiteSpace: "normal", maxW: "100%", textAlign: "center", lineHeight: "1.25" } }}
                        >
                          {renderStatusBadge(status, q)}
                        </Flex>
                      </Td>

                      {/* Auditoría de Aprobación / Envío SAP (solo si tiene el permiso granular) */}
                      {canViewApprovalAudit && (
                        <Td py={2.5} px={2} verticalAlign="middle" overflow="hidden">
                          {renderApprovalAuditCell(q)}
                        </Td>
                      )}

                      {/* Acciones */}
                      <Td textAlign="right" py={2.5} px={2.5} verticalAlign="middle">
                        {renderRowActions(q, docId, status)}
                      </Td>
                    </Tr>
                  );
                })
              )}
            </Tbody>
          </Table>
        </Box>

        {/* VISTA DE TARJETAS (solo móvil / tablet <lg) */}
        <VStack display={{ base: "flex", lg: "none" }} align="stretch" spacing={3} w="full" minW={0}>
          {((isServerLoading || isRefreshing) && quotes.length === 0) ? (
            <>
              <Box bg="emerald.50" borderRadius="2xl" border="1px solid" borderColor="emerald.200" p={3.5} textAlign="center">
                <Flex align="center" justify="center" gap={2.5}>
                  <Spinner size="xs" color="emerald.600" speed="0.7s" thickness="2px" />
                  <Text fontSize="xs" fontWeight="900" color="emerald.900">
                    ⚡ Sincronizando cotizaciones con SAP B1...
                  </Text>
                </Flex>
              </Box>
              {[1, 2, 3, 4].map((idx) => (
                <Box key={`skeleton-card-${idx}`} bg="white" borderRadius="2xl" border="1.5px solid" borderColor="#e2e8f0" p={4}>
                  <VStack align="stretch" spacing={3}>
                    <Flex justify="space-between">
                      <Skeleton height="16px" width="110px" borderRadius="md" startColor="gray.100" endColor="green.100" speed={1.1} />
                      <Skeleton height="22px" width="100px" borderRadius="full" startColor="gray.100" endColor="green.100" speed={1.1} />
                    </Flex>
                    <Skeleton height="18px" width="80%" borderRadius="md" startColor="gray.100" endColor="green.100" speed={1.1} />
                    <Skeleton height="38px" width="100%" borderRadius="lg" startColor="gray.100" endColor="green.100" speed={1.1} />
                    <HStack spacing={2}>
                      <Skeleton height="34px" flex="1" borderRadius="xl" startColor="gray.100" endColor="green.100" speed={1.1} />
                      <Skeleton height="34px" flex="1" borderRadius="xl" startColor="gray.100" endColor="green.100" speed={1.1} />
                    </HStack>
                  </VStack>
                </Box>
              ))}
            </>
          ) : paginatedQuotes.length === 0 ? (
            <Box bg="white" borderRadius="2xl" border="1.5px solid" borderColor="#cbd5e1" p={8} textAlign="center" color="gray.500" fontWeight="700" fontSize="sm">
              No se encontraron cotizaciones en este estado.
            </Box>
          ) : (
            paginatedQuotes.map((q) => {
              const docId = q.docNumber || q.id;
              const status = q.approvalStatus || q.state || "GENERADO";
              const clientName = cleanClientName(q);
              const sellerName = formatQuoteSellerName(q, sellersList);
              const displayTotal = getQuoteDisplayTotal(q);

              const hasAdditionalDiscount = checkHasAdditionalDiscount(q);
              const hasTaxOnly = checkHasTaxOnly(q);
              const sapDocNum = q.sapDocNum || q.totals?.sapDocNum || (q.isSapDirect ? (q.DocNum || q.totals?.DocNum) : null);
              const isHighlighted = highlightedDocId && (String(docId) === highlightedDocId || String(q.id) === highlightedDocId);

              const rawDocStr = String(q.docNumber || "").trim();
              const isPlaceholderDoc = !rawDocStr || ["COT-PENDIENTE", "COT-NUEVA", "COT-000000", "PENDIENTE"].includes(rawDocStr.toUpperCase());
              const numericId = (q.id && !isNaN(Number(q.id)) && Number(q.id) > 0) ? Number(q.id) : (docId && !isNaN(Number(docId)) && Number(docId) > 0 ? Number(docId) : null);
              const displayDocNumber = (!isPlaceholderDoc && (rawDocStr.startsWith("COT-WEB-") || rawDocStr.startsWith("COT-")))
                ? rawDocStr
                : (numericId ? `COT-WEB-${String(numericId).padStart(6, '0')}` : (sapDocNum ? `COT-${String(sapDocNum).padStart(6, '0')}` : "COT-PENDIENTE"));

              return (
                <Box
                  key={docId}
                  bg="white"
                  borderRadius="2xl"
                  border="1.5px solid"
                  borderColor={isHighlighted ? "#16a34a" : "#cbd5e1"}
                  boxShadow={isHighlighted ? "0 0 12px rgba(22, 163, 74, 0.25)" : "sm"}
                  p={{ base: 3, sm: 4 }}
                  w="full"
                  minW={0}
                  overflow="hidden"
                  transition="all 0.3s ease"
                >
                  <VStack align="stretch" spacing={3} w="full" minW={0}>
                    <Flex justify="space-between" align="flex-start" gap={2} wrap="wrap">
                      <HStack spacing={1.5} align="center" wrap="wrap">
                        {Boolean(sapDocNum || (status === "EMITIDO" && q.docNumber && !String(q.docNumber).includes("WEB") && !String(q.docNumber).includes("PENDIENTE"))) ? (
                          <Text fontSize="sm" fontWeight="950" color="#0e572b" fontFamily="mono">
                            {q.docNumber && String(q.docNumber).startsWith("COT-") && !String(q.docNumber).includes("WEB") ? q.docNumber : `COT-${String(sapDocNum).padStart(6, '0')}`}
                          </Text>
                        ) : displayDocNumber && displayDocNumber !== "COT-PENDIENTE" ? (
                          <Text fontSize="sm" fontWeight="950" color="#0e572b" fontFamily="mono">
                            {displayDocNumber}
                          </Text>
                        ) : (
                          <Badge
                            colorScheme="orange"
                            variant="subtle"
                            px={2}
                            py={0.5}
                            borderRadius="md"
                            fontSize="xs"
                            fontWeight="900"
                            letterSpacing="wide"
                            title={q.id ? `ID Web: #${q.id}` : undefined}
                          >
                            COT-PENDIENTE
                          </Badge>
                        )}
                        {!isDraftState(status) && sapDocNum && (
                          <Badge {...QUOTE_PASTEL_BADGES.sapOrder} fontSize="9.5px" px={2} py={0.5} borderRadius="md" fontWeight="800">
                            🏛️ Orden SAP: #{sapDocNum}
                          </Badge>
                        )}
                      </HStack>
                      {renderStatusBadge(status, q)}
                    </Flex>
                    <Text fontWeight="900" color="#0f172a" fontSize={{ base: "sm", sm: "md" }} wordBreak="break-word" overflowWrap="anywhere" w="full">{clientName}</Text>
                    <HStack spacing={2} wrap="wrap">
                      <Badge bg="#f1f5f9" color="#475569" fontSize="10px" px={2} py={0.5} borderRadius="md" fontWeight="700" textTransform="none">
                        Vend: {sellerName}
                      </Badge>
                      {isDraftState(status) && (q.createdByUsername || isMyDraft(q)) && (
                        <Badge
                          bg={isMyDraft(q) ? "#eef2ff" : "#fef3c7"}
                          color={isMyDraft(q) ? "#3730a3" : "#92400e"}
                          border="1px solid"
                          borderColor={isMyDraft(q) ? "#c7d2fe" : "#fcd34d"}
                          fontSize="10px"
                          px={2}
                          py={0.5}
                          borderRadius="md"
                          fontWeight="800"
                          textTransform="none"
                        >
                          👤 Creado por: {q.createdByUsername || authUsername || "Tú"}{isMyDraft(q) ? " (Tú)" : ""}
                        </Badge>
                      )}

                      {hasTaxOnly && (
                        <Badge
                          {...QUOTE_PASTEL_BADGES.taxOnly}
                          fontSize="9.5px"
                          px={2}
                          py={0.5}
                          borderRadius="md"
                          fontWeight="800"
                          maxW="full"
                          whiteSpace="normal"
                          wordBreak="break-word"
                          title="Cotización con artículos en Transferencia Gratuita (Solo IGV 18%)"
                        >
                          🎁 TRANSFERENCIA GRATUITA (SOLO IGV)
                        </Badge>
                      )}

                      {hasAdditionalDiscount && (
                        <Badge {...QUOTE_PASTEL_BADGES.additionalDiscount} fontSize="9.5px" px={2} py={0.5} borderRadius="md" fontWeight="800" maxW="full" whiteSpace="normal">
                          ⚡ DESCUENTO ADICIONAL
                        </Badge>
                      )}
                      {(q.hasDebt || q.hasOverdueDebt || q.totals?.hasDebt || q.totals?.hasOverdueDebt) && (() => {
                        const isOverdue = Boolean(q.hasOverdueDebt || q.totals?.hasOverdueDebt || (typeof q.debtSummary === 'string' && q.debtSummary.toLowerCase().includes("vencida:") && !q.debtSummary.includes("$0.00")));
                        return (
                          <Badge
                            {...(isOverdue ? QUOTE_PASTEL_BADGES.overdueDebt : QUOTE_PASTEL_BADGES.upToDateDebt)}
                            fontSize="9.5px"
                            px={2}
                            py={0.5}
                            borderRadius="md"
                            fontWeight="800"
                            title={q.debtSummary || q.totals?.debtSummary || (isOverdue ? "Cliente con deuda vencida" : "Cliente al día con saldo por vencer")}
                          >
                            {isOverdue ? "⚠️ DEUDA VENCIDA" : "🗓️ AL DÍA (POR VENCER)"}
                          </Badge>
                        );
                      })()}
                      {(q.exceedsCreditLimit || q.totals?.exceedsCreditLimit) && (
                        <Badge
                          {...QUOTE_PASTEL_BADGES.creditOverflow}
                          fontSize="9.5px"
                          px={2}
                          py={0.5}
                          borderRadius="md"
                          fontWeight="800"
                          maxW="full"
                          whiteSpace="normal"
                          wordBreak="break-word"
                          title={`Límite de crédito SAP excedido por +$${formatThousands(q.creditOverflowAmount || q.totals?.creditOverflow || 0)} USD`}
                        >
                          💳 SOBREGIRO CRÉDITO {Number(q.creditOverflowAmount || q.totals?.creditOverflow || 0) > 0 ? `(+$${formatThousands(q.creditOverflowAmount || q.totals?.creditOverflow)} USD)` : ""}
                        </Badge>
                      )}
                      {q.items?.some(i => i.stock === 0) && (
                        <Badge {...QUOTE_PASTEL_BADGES.outOfStock} fontSize="9.5px" px={1.5} py={0.5} borderRadius="md" fontWeight="800">
                          ⚠️ AGOTADOS
                        </Badge>
                      )}
                    </HStack>
                    <Flex justify="space-between" align="center" bg="#f8fafc" borderRadius="lg" px={3} py={2} border="1px solid" borderColor="#e2e8f0">
                      <Box>
                        <Text fontSize="10px" fontWeight="700" color="gray.500" textTransform="uppercase">Fecha</Text>
                        <Text fontSize="sm" color="gray.800" fontWeight="800">{getQuoteDateString(q) || "—"}</Text>
                      </Box>
                      <Box textAlign="right">
                        <Text fontSize="10px" fontWeight="700" color="gray.500" textTransform="uppercase">Total ({displayTotal.code})</Text>
                        <Text fontSize="md" color="#0f172a" fontWeight="900" fontFamily="mono">{displayTotal.formatted}</Text>
                      </Box>
                    </Flex>
                    {canViewApprovalAudit && Boolean(status) && !isDraftState(status) ? (
                      <>
                        <Flex direction={{ base: "column", sm: "row" }} gap={2} align="stretch" w="full" minW={0}>
                          <Box flex="1" minW={0} bg="#f0fdfa" borderRadius="lg" px={3} py={2} border="1px solid" borderColor="#ccfbf1">
                            <Text fontSize="10px" fontWeight="800" color="teal.700" textTransform="uppercase" mb={1}>
                              Aprobación / Envío SAP
                            </Text>
                            {renderApprovalAuditCell(q, { compact: true })}
                          </Box>
                          {renderMobilePrimaryAction(q, docId, status, { inlineAudit: true })}
                        </Flex>
                        {(() => {
                          const extraMobileActions = renderRowActions(q, docId, status, { stack: true, hidePrimary: true });
                          if (!extraMobileActions) return null;
                          return (
                            <Flex gap={2} wrap="wrap" align="center">
                              {extraMobileActions}
                            </Flex>
                          );
                        })()}
                      </>
                    ) : (
                      <>
                        {canViewApprovalAudit && (
                          <Box bg="#f0fdfa" borderRadius="lg" px={3} py={2} border="1px solid" borderColor="#ccfbf1">
                            <Text fontSize="10px" fontWeight="800" color="teal.700" textTransform="uppercase" mb={1}>
                              Aprobación / Envío SAP
                            </Text>
                            {renderApprovalAuditCell(q, { compact: true })}
                          </Box>
                        )}
                        <Flex gap={2} wrap="wrap" align="center">
                          {renderRowActions(q, docId, status, { stack: true })}
                        </Flex>
                      </>
                    )}
                  </VStack>
                </Box>
              );
            })
          )}
        </VStack>

        {/* BARRA DE PAGINACIÓN Y CONTROL DE VISTA */}
        {filteredQuotes.length > 0 && (
          <Flex
            direction={{ base: "column", md: "row" }}
            justify="space-between"
            align="center"
            gap={3}
            bg="white"
            p={3.5}
            borderRadius="2xl"
            border="1.5px solid"
            borderColor="#cbd5e1"
            boxShadow="xs"
            w="full"
          >
            {/* Información del rango mostrado */}
            <HStack spacing={2} align="center" wrap="wrap" justify={{ base: "center", md: "flex-start" }} w={{ base: "full", md: "auto" }}>
              <Text fontSize="xs" fontWeight="700" color="gray.600" textAlign={{ base: "center", md: "left" }}>
                Mostrando <Text as="span" fontWeight="900" color="gray.900">{(validCurrentPage - 1) * effectivePageSize + 1}</Text> -{" "}
                <Text as="span" fontWeight="900" color="gray.900">{Math.min(validCurrentPage * effectivePageSize, totalItems)}</Text> de{" "}
                <Text as="span" fontWeight="900" color="#0e572b">{totalItems}</Text> cotizaciones
              </Text>

              {/* Selector de tamaño de página */}
              <HStack spacing={1} ml={{ base: 0, md: 3 }} wrap="wrap" justify="center">
                <Text fontSize="11px" fontWeight="800" color="gray.500" textTransform="uppercase">
                  Por pág:
                </Text>
                {[5, 10, 20].map((size) => (
                  <Button
                    key={size}
                    size="xs"
                    h="26px"
                    minW="32px"
                    variant={pageSize === size ? "solid" : "outline"}
                    colorScheme={pageSize === size ? "whatsapp" : "gray"}
                    bg={pageSize === size ? "#0e572b" : "white"}
                    color={pageSize === size ? "white" : "gray.700"}
                    borderColor={pageSize === size ? "#0e572b" : "gray.300"}
                    _hover={{ bg: pageSize === size ? "#0b4623" : "gray.50" }}
                    onClick={() => handlePageSizeChange(size)}
                    fontWeight="800"
                    borderRadius="md"
                  >
                    {size}
                  </Button>
                ))}
              </HStack>
            </HStack>

            {/* Botones de navegación de página */}
            <HStack spacing={1} align="center" wrap="wrap" justify="center" w={{ base: "full", md: "auto" }}>
              <IconButton
                icon={<ChevronsLeft className="w-4 h-4" />}
                size="sm"
                variant="outline"
                borderColor="gray.300"
                isDisabled={validCurrentPage <= 1}
                onClick={() => handlePageChange(1)}
                aria-label="Primera página"
                borderRadius="lg"
                _hover={{ bg: "gray.50" }}
              />
              <IconButton
                icon={<ChevronLeft className="w-4 h-4" />}
                size="sm"
                variant="outline"
                borderColor="gray.300"
                isDisabled={validCurrentPage <= 1}
                onClick={() => handlePageChange((p) => Math.max(1, p - 1))}
                aria-label="Página anterior"
                borderRadius="lg"
                _hover={{ bg: "gray.50" }}
              />

              <Box px={3} py={1} bg="#f1f5f9" borderRadius="lg" border="1px solid" borderColor="#cbd5e1">
                <Text fontSize="xs" fontWeight="900" color="gray.800">
                  Página {validCurrentPage} de {totalPages}
                </Text>
              </Box>

              <IconButton
                icon={<ChevronRight className="w-4 h-4" />}
                size="sm"
                variant="outline"
                borderColor="gray.300"
                isDisabled={validCurrentPage >= totalPages}
                onClick={() => handlePageChange((p) => Math.min(totalPages, p + 1))}
                aria-label="Página siguiente"
                borderRadius="lg"
                _hover={{ bg: "gray.50" }}
              />
              <IconButton
                icon={<ChevronsRight className="w-4 h-4" />}
                size="sm"
                variant="outline"
                borderColor="gray.300"
                isDisabled={validCurrentPage >= totalPages}
                onClick={() => handlePageChange(totalPages)}
                aria-label="Última página"
                borderRadius="lg"
                _hover={{ bg: "gray.50" }}
              />
            </HStack>
          </Flex>
        )}
      </VStack>

      {isDetailOpen && selectedQuote && (
        <QuoteDetailDrawer
          isOpen={isDetailOpen}
          onClose={() => setIsDetailOpen(false)}
          quote={selectedQuote}
          onUpdateStatus={handleUpdateStatus}
          onDeleteQuote={(id, status) => handleDeleteQuote(id, status)}
        />
      )}

      <QuotePdfModal
        isOpen={!!pdfQuote}
        onClose={() => setPdfQuote(null)}
        quote={pdfQuote}
      />

      <WhatsAppQuoteModal
        isOpen={Boolean(whatsAppQuote)}
        onClose={() => setWhatsAppQuote(null)}
        quote={whatsAppQuote}
      />

      <ObserveReasonModal
        isOpen={!!observeQuoteTarget}
        onClose={() => setObserveQuoteTarget(null)}
        quote={observeQuoteTarget}
        onConfirmObserve={handleConfirmObserve}
      />

      {/* MODAL DE ADVERTENCIA DE BLOQUEO POR CONCURRENCIA */}
      <Modal isOpen={!!lockAlertTarget} onClose={() => setLockAlertTarget(null)} isCentered size={{ base: "sm", sm: "md", md: "lg" }}>
        <ModalOverlay bg="blackAlpha.600" backdropFilter="blur(3px)" />
        <ModalContent borderRadius="2xl" p={{ base: 2, sm: 3 }} mx={3} maxW={{ base: "95vw", sm: "540px", md: "580px" }}>
          <ModalHeader display="flex" alignItems="center" gap={2} color="#b45309" fontSize="md">
            <Lock className="w-5 h-5 text-amber-600 flex-shrink-0" />
            <Text isTruncated>Cotización en Revisión Activa</Text>
          </ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <VStack align="stretch" spacing={3}>
              <Alert status="warning" borderRadius="xl" bg="#fffbeb" border="1.5px solid #fde68a" p={3.5}>
                <AlertIcon />
                <Box fontSize="xs">
                  <Text fontWeight="900" color="#92400e">
                    Esta cotización ({lockAlertTarget?.quote?.docNumber || lockAlertTarget?.quote?.id}) ya fue abierta y está siendo verificada.
                  </Text>
                  <Text color="#78350f" mt={1.5} fontWeight="700">
                    👤 Atendida por: <strong>{lockAlertTarget?.lockInfo?.lockedByUsername}</strong> ({lockAlertTarget?.lockInfo?.lockedByProfile})
                  </Text>
                  <Text color="#92400e" mt={0.5} fontSize="11px">
                    ⏰ Inicio de verificación: {lockAlertTarget?.lockInfo?.lockedAt ? new Date(lockAlertTarget.lockInfo.lockedAt).toLocaleTimeString() : "Recientemente"}
                  </Text>
                </Box>
              </Alert>
              <Text fontSize="xs" color="gray.600" fontWeight="600">
                Para evitar emisión duplicada de órdenes en SAP o inconsistencia de datos, no se permite que dos personas de digitación la verifiquen simultáneamente.
              </Text>
            </VStack>
          </ModalBody>
          <ModalFooter
            display="flex"
            flexDirection={{ base: "column-reverse", sm: "row" }}
            gap={2.5}
            justifyContent="flex-end"
            alignItems="stretch"
            flexWrap="wrap"
            pt={3}
          >
            <Button
              colorScheme="gray"
              variant="ghost"
              size="sm"
              fontWeight="700"
              onClick={() => setLockAlertTarget(null)}
              w={{ base: "full", sm: "auto" }}
              whiteSpace="nowrap"
              flexShrink={0}
            >
              Cerrar
            </Button>
            <Button
              colorScheme="blue"
              variant="outline"
              size="sm"
              fontWeight="700"
              leftIcon={<Eye className="w-4 h-4" />}
              w={{ base: "full", sm: "auto" }}
              whiteSpace="nowrap"
              flexShrink={0}
              onClick={() => {
                const targetQ = lockAlertTarget?.quote;
                setLockAlertTarget(null);
                if (targetQ) {
                  const freshDoc = quotes.find(item => isMatchingDoc(item, targetQ.docNumber || targetQ.id)) || targetQ;
                  setSelectedQuote({ ...freshDoc });
                  setIsDetailOpen(true);
                }
              }}
            >
              Ver Solo Lectura
            </Button>
            {canForceUnlock && (
              <Button
                colorScheme="teal"
                size="sm"
                fontWeight="800"
                w={{ base: "full", sm: "auto" }}
                whiteSpace="nowrap"
                flexShrink={0}
                onClick={() => {
                  const targetQ = lockAlertTarget?.quote;
                  const id = targetQ?.docNumber || targetQ?.id;
                  forceUnlockQuote(id);
                  if (targetQ?.id) forceUnlockQuote(targetQ.id);
                  setLockAlertTarget(null);
                  if (targetQ) {
                    markAsViewedByAdmin(targetQ);
                    const freshDoc = quotes.find(item => isMatchingDoc(item, targetQ.docNumber || targetQ.id)) || targetQ;
                    setSelectedQuote({ ...freshDoc });
                    setIsDetailOpen(true);
                  }
                  toast({
                    title: "🔓 Entrando a Verificar",
                    description: `Se liberó la revisión previa y se abrió la cotización ${id}.`,
                    status: "info",
                    duration: 3500
                  });
                }}
              >
                🔓 Desbloquear y Entrar
              </Button>
            )}
          </ModalFooter>
        </ModalContent>
      </Modal>

      {/* MODAL DE CONFIRMACIÓN DE ANULACIÓN / ELIMINACIÓN */}
      <Modal isOpen={!!deleteConfirmDoc} onClose={() => setDeleteConfirmDoc(null)} isCentered size="sm">
        <ModalOverlay bg="blackAlpha.600" />
        <ModalContent borderRadius="2xl" p={2}>
          <ModalHeader fontSize="md" fontWeight="900" color="red.700" display="flex" alignItems="center" gap={2}>
            <Trash2 className="w-5 h-5 text-red-600" />
            {deleteConfirmDoc?.isDraft
              ? "Confirmar Borrado de Borrador"
              : deleteConfirmDoc?.isAlreadyAnulado
              ? "Confirmar Eliminación Permanente"
              : "Confirmar Anulación de Cotización"}
          </ModalHeader>
          <ModalCloseButton />
          <ModalBody fontSize="xs" color="gray.600" fontWeight="600">
            {deleteConfirmDoc?.isDraft ? (
              <>
                ¿Estás seguro de que deseas eliminar permanentemente el borrador{" "}
                <Text as="span" fontWeight="900" color="gray.800">{deleteConfirmDoc?.docId}</Text>? Esta acción no se puede deshacer.
                {deleteConfirmDoc?.creatorName && !deleteConfirmDoc?.isOwnDraft && (
                  <Box mt={2} p={2} bg="amber.50" border="1px solid" borderColor="amber.300" borderRadius="md" color="amber.900" fontWeight="800">
                    ⚠️ Atención: Este borrador fue creado por {deleteConfirmDoc.creatorName}.
                  </Box>
                )}
              </>
            ) : deleteConfirmDoc?.isAlreadyAnulado ? (
              <>
                ¿Estás seguro de que deseas eliminar definitivamente la cotización anulada{" "}
                <Text as="span" fontWeight="900" color="gray.800">{deleteConfirmDoc?.docId}</Text> del sistema? Esta acción no se puede deshacer.
              </>
            ) : (
              <>
                ¿Estás seguro de que deseas anular la cotización{" "}
                <Text as="span" fontWeight="900" color="gray.800">{deleteConfirmDoc?.docId}</Text>? Cambiará su estado a ANULADO en el aplicativo.
              </>
            )}
          </ModalBody>
          <ModalFooter gap={2} pt={3}>
            <Button size="sm" variant="ghost" onClick={() => setDeleteConfirmDoc(null)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              colorScheme="red"
              bg="#dc2626"
              _hover={{ bg: "#b91c1c" }}
              fontWeight="800"
              onClick={() => {
                if (deleteConfirmDoc) {
                  handleDeleteQuote(deleteConfirmDoc.docId, deleteConfirmDoc.status);
                  setDeleteConfirmDoc(null);
                }
              }}
            >
              {deleteConfirmDoc?.isDraft
                ? "🗑️ Sí, Eliminar Borrador"
                : deleteConfirmDoc?.isAlreadyAnulado
                ? "🗑️ Sí, Eliminar Definitivamente"
                : "❌ Sí, Anular Cotización"}
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      {/* 🚀 MODAL DE CARGA EN MINIATURA PARA ACTUALIZACIONES Y PROCESOS */}
      <Modal
        isOpen={processModal.isOpen}
        onClose={() => {}}
        isCentered
        closeOnOverlayClick={false}
        closeOnEsc={false}
        size="xs"
      >
        <ModalOverlay bg="blackAlpha.500" />
        <ModalContent
          borderRadius="2xl"
          overflow="hidden"
          boxShadow="0 20px 40px -5px rgba(0, 0, 0, 0.3)"
          border="1.5px solid"
          borderColor="emerald.400"
          maxW="290px"
          mx="auto"
          bg="white"
        >
          <Box
            h="4px"
            w="full"
            bg="linear-gradient(90deg, #10b981, #06b6d4, #10b981)"
          />
          <ModalBody py={5} px={4} textAlign="center">
            <VStack spacing={3.5}>
              <Flex
                w="46px"
                h="46px"
                borderRadius="xl"
                bg="linear-gradient(135deg, #059669 0%, #0d9488 100%)"
                color="white"
                align="center"
                justify="center"
                boxShadow="0 8px 18px -3px rgba(5, 150, 105, 0.45)"
              >
                <ChakraIcon as={processModal.icon || Zap} boxSize="22px" />
              </Flex>

              <VStack spacing={0.5}>
                <Text fontSize="sm" fontWeight="900" color="gray.800" letterSpacing="-0.01em">
                  {processModal.title || "Procesando actualización..."}
                </Text>
                <Text fontSize="10.5px" fontWeight="600" color="gray.500" isTruncated maxW="240px">
                  {processModal.sub || "Sincronizando cambios en vivo"}
                </Text>
              </VStack>

              <Progress
                size="xs"
                isIndeterminate
                colorScheme="emerald"
                borderRadius="full"
                w="85%"
                bg="emerald.50"
                h="3px"
              />

              <HStack spacing={1.5} bg="gray.50" px={2.5} py={1} borderRadius="full" border="1px solid" borderColor="gray.200">
                <Spinner size="xs" color="emerald.500" speed="0.8s" />
                <Text fontSize="10px" fontWeight="700" color="gray.600" isTruncated maxW="220px">
                  {processModal.step || "Sincronizando..."}
                </Text>
              </HStack>
            </VStack>
          </ModalBody>
        </ModalContent>
      </Modal>
    </Box>
  );
}

export default QuoteApprovalPage;
