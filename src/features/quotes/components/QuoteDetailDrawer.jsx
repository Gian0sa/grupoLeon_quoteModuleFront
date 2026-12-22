import React, { useState, useMemo, useEffect } from "react";
import {
  Drawer,
  DrawerOverlay,
  DrawerContent,
  DrawerHeader,
  DrawerBody,
  DrawerCloseButton,
  DrawerFooter,
  Box,
  Flex,
  Text,
  Heading,
  Badge,
  VStack,
  HStack,
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  TableContainer,
  Divider,
  Button,
  Switch,
  Grid,
  GridItem,
  Icon as ChakraIcon,
  useToast,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalCloseButton,
  FormControl,
  FormLabel,
  FormHelperText,
  Textarea,
  Alert,
  AlertIcon,
  Tabs,
  TabList,
  Tab,
  TabPanels,
  TabPanel,
  Code,
  Spinner,
  Progress,
  Tooltip,
  Menu,
  MenuButton,
  MenuList,
  MenuItem,
  Portal,
} from "@chakra-ui/react";
import {
  FileText,
  User,
  Clock,
  Eye,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  History,
  Info,
  Check,
  Circle,
  ShieldCheck,
  Lock,
  Send,
  RotateCcw,
  Download,
  Edit3,
  Trash2,
  ExternalLink,
  MessageSquare,
  Zap,
  Sparkles,
  Copy,
  Building2,
  Code2,
  RefreshCw,
  ArrowRight,
  Truck,
  Receipt,
  Package,
  Unlock,
  Share2,
  ChevronDown,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useQuoteStore } from "../stores/quoteStore";
import { RejectReasonModal } from "./RejectReasonModal";
import { ObserveReasonModal } from "./ObserveReasonModal";
import { isSpecialAgreementItem, computeSapTqcBreakdown } from "../utils/discountBreakdown";
import { reconcileLineTotalsWithSap } from "../utils/sapLineReconciliation";
import QuotePdfModal from "./QuotePdfModal";
import WhatsAppQuoteModal from "./WhatsAppQuoteModal";
import { SapPayloadJsonModal } from "./SapPayloadJsonModal";
import { TaxOnlyConfirmModal } from "./TaxOnlyConfirmModal";
import { resolveUserProfileTitle, acquireQuoteLock, releaseQuoteLock, checkQuoteLock, forceUnlockQuote } from "../services/quoteLockService";
import { checkDraftEditLock, takeoverDraftEditLock, syncDraftEditLocksFromRest } from "../services/draftEditLockService";
import { calculateQuoteTotals, computeQuoteLinePricing, formatThousands, isItemTaxOnly, resolveOfficialDocumentTotals } from "../../../shared/utils/quoteCalculator";
import {
  normalizeCurrency,
  resolveQuoteCurrency,
  resolveQuoteExchangeRate,
  getCurrencySymbol,
  computeSolLineFromUsdLine,
} from "../../../shared/utils/quoteCurrency";
import { useExchangeRate } from "../../dashboard/hooks/queries/dashboardQueries";
import { useAuthStore } from "../../../features/auth/stores/useAuthStore";
import { useGetQuoteById } from "../hooks/queries/quotesQueries";
import { useQueryClient } from "@tanstack/react-query";
import { axiosInstance } from "../../../shared/lib/axiosInstance";
import { useIsAdmin, useHasAccess, checkIsAdmin, useCanEmitTaxOnlyToSap, useCanForceUnlockQuote } from "../../../shared/utils/permissions";
import {
  formatDeliveryForm,
  formatTransportName,
  formatTransportAddress,
  formatDeliveryPoint,
  formatClientFullAddress,
  formatPaymentTerms,
  formatSunatOp,
  cleanSellerName,
  formatQuoteSellerName,
  cleanClientName,
  isFreeTransferPaymentType
} from "../../../shared/utils/quoteLogisticsFormatters";
import { useSellersData } from "../../auth/hooks/queries/authQueries";
import { updateQuote } from "../services/quoteService";
import {
  upsertViewHistoryLog,
  dedupeViewHistoryLogs,
  mergeHistoryLogs,
  normalizeActorName,
} from "../utils/quoteHistoryUtils";
import { sanitizeQuotePayloadForApi, formatApiErrorMessage } from "../utils/quotePayloadSanitizer";

// Helper seguro para formatear fechas de registro evitando el desfase de zona horaria UTC (-5 horas en Perú)
export const formatDateDisplay = (dateVal, fallbackIso) => {
  const val = dateVal || fallbackIso;
  if (!val) return "—";

  if (typeof val === "string") {
    const clean = val.split("T")[0];
    const parts = clean.split("-");
    if (parts.length === 3 && parts[0].length === 4) {
      const [year, month, day] = parts;
      return `${day.padStart(2, "0")}/${month.padStart(2, "0")}/${year}`;
    }
  }

  try {
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString("es-PE", { timeZone: "America/Lima" });
    }
  } catch {}

  return "—";
};

export function QuoteDetailDrawer({ isOpen, onClose, quote, onUpdateStatus, onDeleteQuote }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: sellersResponse } = useSellersData();
  const { data: liveRateData } = useExchangeRate({ currency: "USD" });
  const liveExchangeRate = useMemo(() => {
    const raw = liveRateData?.collectionRate || liveRateData?.officialRate;
    const num = Number(raw);
    if (liveRateData?.rawRate === 3.385 || num === 3.42) return 3.43;
    return Number.isFinite(num) && num > 1 ? num : 3.45;
  }, [liveRateData]);
  const sellersList = useMemo(() => {
    if (!sellersResponse) return [];
    if (Array.isArray(sellersResponse)) return sellersResponse;
    if (Array.isArray(sellersResponse.sellers)) return sellersResponse.sellers;
    if (Array.isArray(sellersResponse.data)) return sellersResponse.data;
    return [];
  }, [sellersResponse]);
  const { userId: authUserId, username: authUsername, role: authRole, salesEmployeeCode: authSalesCode } = useAuthStore();
  const isAdminHook = useIsAdmin();
  const hasAccess = useHasAccess();
  const roleUpper = String(authRole || localStorage.getItem("role") || "").toUpperCase();
  const isRoleAdmin =
    roleUpper === "ADMIN" ||
    roleUpper === "ADMINISTRADOR" ||
    roleUpper.startsWith("ADMIN") ||
    isAdminHook ||
    checkIsAdmin(useAuthStore.getState().endpoints, authUsername);

  const isSellerUser = !isRoleAdmin && Boolean(authSalesCode && Number(authSalesCode) > 0 && Number(authSalesCode) !== 20);
  const isAdminUser =
    isRoleAdmin ||
    (!isSellerUser && (
      roleUpper === "FACTURACION" ||
      roleUpper === "SUPERVISOR" ||
      roleUpper === "DIGITACION" ||
      hasAccess("POST /quotes/approval") ||
      hasAccess("POST /quotations/approve")
    ));
  const isRealAdmin = Boolean(isRoleAdmin || (!isSellerUser && roleUpper.startsWith("ADMIN")));
  const canApproveTaxOnlySap = useCanEmitTaxOnlyToSap() || isRealAdmin;
  const canForceUnlock = useCanForceUnlockQuote();
  const activeRole = isAdminUser ? "ADMIN" : "SELLER";
  const adminUsername = authUsername || "Administrador";
  const [isUpdatingTaxOnly, setIsUpdatingTaxOnly] = useState(false);
  const [isEscalatingGerencia, setIsEscalatingGerencia] = useState(false);
  const [localQuoteOverride, setLocalQuoteOverride] = useState(null);
  const [showTaxOnlyControls, setShowTaxOnlyControls] = useState(false);
  const [isTaxOnlyConfirmOpen, setIsTaxOnlyConfirmOpen] = useState(false);

  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [isObserveModalOpen, setIsObserveModalOpen] = useState(false);
  const [isResubmitModalOpen, setIsResubmitModalOpen] = useState(false);
  const [resubmitNote, setResubmitNote] = useState("");
  const [pdfQuote, setPdfQuote] = useState(null);
  const [whatsAppQuote, setWhatsAppQuote] = useState(null);
  const [liveStockMap, setLiveStockMap] = useState({});
  const [isSyncingSap, setIsSyncingSap] = useState(false);
  const [sapSyncResult, setSapSyncResult] = useState(null);
  const [isSapSuccessModalOpen, setIsSapSuccessModalOpen] = useState(false);
  const [draftEditLockTick, setDraftEditLockTick] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    syncDraftEditLocksFromRest();
    const onDraftLocksChanged = () => setDraftEditLockTick((t) => t + 1);
    window.addEventListener("draftEditLocksUpdated", onDraftLocksChanged);
    return () => window.removeEventListener("draftEditLocksUpdated", onDraftLocksChanged);
  }, [isOpen]);
  const [hasCopiedDocNum, setHasCopiedDocNum] = useState(false);
  const [isJsonModalOpen, setIsJsonModalOpen] = useState(false);
  const toast = useToast();

  const quoteId = quote?.docNumber || quote?.id;
  const { data: serverQuote, isLoading: isServerQuoteLoading } = useGetQuoteById(quoteId, { enabled: isOpen });

  // Resetear cualquier resultado de sincronización de SAP previo al cambiar de cotización o cerrar
  React.useEffect(() => {
    if (!isOpen) {
      setSapSyncResult(null);
    }
  }, [isOpen]);

  React.useEffect(() => {
    setSapSyncResult(null);
  }, [quoteId]);

  const [isRouteExpandedMobile, setIsRouteExpandedMobile] = React.useState(false);

  // Lista de estados no aprobados / pendientes: NUNCA deben asociarse ni mostrar insignias de SAP
  const UNAPPROVED_STATUSES = React.useMemo(() => [
    "ENVIADO",
    "PENDIENTE_APROBACION",
    "EN_PROCESO",
    "PENDIENTE_FACTURACION",
    "PENDIENTE_GERENCIA",
    "BORRADOR",
    "AUTOGUARDADO",
    "GENERADO",
    "DRAFT",
    "draft",
    "OBSERVADO",
    "EN_EDICION",
    "RECHAZADO"
  ], []);

  // Extractor exhaustivo de ítems desde cualquier estructura
  const extractItems = (doc) => {
    if (!doc) return [];
    if (Array.isArray(doc.products) && doc.products.length > 0) return doc.products;
    if (Array.isArray(doc.items) && doc.items.length > 0) return doc.items;
    if (Array.isArray(doc.lines) && doc.lines.length > 0) return doc.lines;
    if (Array.isArray(doc.DocumentLines) && doc.DocumentLines.length > 0) return doc.DocumentLines;
    if (doc.totals && Array.isArray(doc.totals.normalizedProducts) && doc.totals.normalizedProducts.length > 0) return doc.totals.normalizedProducts;
    if (doc.totals && Array.isArray(doc.totals.products) && doc.totals.products.length > 0) return doc.totals.products;
    return [];
  };

  // Unificación inteligente de la cotización (Prioriza siempre el estado más actualizado)
  const effectiveQuote = React.useMemo(() => {
    if (!quote) return null;
    let full = { ...quote };

    const quoteIdentifier = String(quote.docNumber || quote.id || "");
    const isSameQuote = (candidate) => {
      if (!candidate) return false;
      const sourceDoc = quote.docNumber != null ? String(quote.docNumber) : "";
      const candidateDoc = candidate.docNumber != null ? String(candidate.docNumber) : "";
      if (sourceDoc && candidateDoc && sourceDoc === candidateDoc) return true;

      const sourceId = quote.id != null ? String(quote.id) : "";
      const candidateId = candidate.id != null ? String(candidate.id) : "";
      if (sourceId && candidateId && sourceId === candidateId) return true;

      const sourceSap = quote.sapDocNum ?? quote.DocNum ?? quote.totals?.sapDocNum;
      const candidateSap = candidate.sapDocNum ?? candidate.DocNum ?? candidate.totals?.sapDocNum;
      return sourceSap != null && candidateSap != null && String(sourceSap) === String(candidateSap);
    };
    const initialRawStatus = String(full.approvalStatus || full.status || full.state || "GENERADO").toUpperCase().trim();
    const isInitialUnapproved = UNAPPROVED_STATUSES.includes(initialRawStatus);

    let freshestStatus = full.approvalStatus || full.status || full.state || "GENERADO";
    let freshestHistory = Array.isArray(full.historyLog) && full.historyLog.length > 0 ? full.historyLog : null;
    let freshestTotals = full.totals || null;
    
    // Solo leer sapDocNum legítimo si NO es un estado pendiente/borrador y si coincide el sync
    const currentSyncResult = (sapSyncResult?.quoteId && String(sapSyncResult.quoteId) === quoteIdentifier) ? sapSyncResult : null;
    const quoteDirectDocNum = (quote?.sapDocNum && !isNaN(Number(quote.sapDocNum)) ? Number(quote.sapDocNum) : null)
      || (quote?.totals?.sapDocNum && !isNaN(Number(quote.totals.sapDocNum)) ? Number(quote.totals.sapDocNum) : null)
      || (quote?.DocNum && !String(quote.DocNum).startsWith("COT-") && !isNaN(Number(quote.DocNum)) ? Number(quote.DocNum) : null);

    let freshestSapDocNum = !isInitialUnapproved
      ? (quoteDirectDocNum || currentSyncResult?.docNum || null)
      : null;

    // 1. Buscar en la caché de React Query (['quotes'])
    try {
      const cachedQuotes = queryClient
        .getQueriesData({ queryKey: ["quotes"] })
        .flatMap(([, data]) => Array.isArray(data) ? data : (Array.isArray(data?.quotes) ? data.quotes : []));
      if (cachedQuotes.length > 0) {
        const foundInCache = cachedQuotes.find(isSameQuote);
        if (foundInCache) {
          full = { ...foundInCache, ...full };
          const cacheStatus = String(foundInCache.approvalStatus || foundInCache.status || "").toUpperCase().trim();
          if (foundInCache.approvalStatus || foundInCache.status) {
            if (!isInitialUnapproved || UNAPPROVED_STATUSES.includes(cacheStatus)) {
              freshestStatus = foundInCache.approvalStatus || foundInCache.status;
            }
          }
          if (Array.isArray(foundInCache.historyLog) && foundInCache.historyLog.length > 0) {
            freshestHistory = freshestHistory
              ? mergeHistoryLogs(freshestHistory, foundInCache.historyLog)
              : dedupeViewHistoryLogs(foundInCache.historyLog);
          }
          if (foundInCache.lastViewedAt) {
            const cacheViewMs = new Date(foundInCache.lastViewedAt).getTime();
            const fullViewMs = full.lastViewedAt ? new Date(full.lastViewedAt).getTime() : 0;
            if (!Number.isNaN(cacheViewMs) && cacheViewMs > fullViewMs) {
              full.lastViewedAt = foundInCache.lastViewedAt;
              full.lastViewedBy = foundInCache.lastViewedBy || full.lastViewedBy;
            }
          }
          if (foundInCache.totals) freshestTotals = { ...foundInCache.totals, ...(freshestTotals || {}) };
          const cacheSapNum = (foundInCache.sapDocNum && !isNaN(Number(foundInCache.sapDocNum)) ? Number(foundInCache.sapDocNum) : null)
            || (foundInCache.DocNum && !String(foundInCache.DocNum).startsWith("COT-") && !isNaN(Number(foundInCache.DocNum)) ? Number(foundInCache.DocNum) : null);
          if (!isInitialUnapproved && cacheSapNum) {
            freshestSapDocNum = cacheSapNum;
          }
        }
      }
    } catch {}

    // 2. Buscar en localStorage
    try {
      const localQuotes = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
      const foundInLocal = localQuotes.find(isSameQuote);
      if (foundInLocal) {
        full = { ...foundInLocal, ...full };
        const localStatus = String(foundInLocal.approvalStatus || foundInLocal.status || "").toUpperCase().trim();
        if (foundInLocal.approvalStatus || foundInLocal.status) {
          if (!isInitialUnapproved || UNAPPROVED_STATUSES.includes(localStatus)) {
            freshestStatus = foundInLocal.approvalStatus || foundInLocal.status;
          }
        }
        if (Array.isArray(foundInLocal.historyLog) && foundInLocal.historyLog.length > 0) {
          freshestHistory = freshestHistory
            ? mergeHistoryLogs(freshestHistory, foundInLocal.historyLog)
            : dedupeViewHistoryLogs(foundInLocal.historyLog);
        }
        if (foundInLocal.lastViewedAt) {
          const localViewMs = new Date(foundInLocal.lastViewedAt).getTime();
          const fullViewMs = full.lastViewedAt ? new Date(full.lastViewedAt).getTime() : 0;
          if (!Number.isNaN(localViewMs) && localViewMs > fullViewMs) {
            full.lastViewedAt = foundInLocal.lastViewedAt;
            full.lastViewedBy = foundInLocal.lastViewedBy || full.lastViewedBy;
          }
        }
        if (foundInLocal.totals) freshestTotals = { ...foundInLocal.totals, ...(freshestTotals || {}) };
        const localSapNum = (foundInLocal.sapDocNum && !isNaN(Number(foundInLocal.sapDocNum)) ? Number(foundInLocal.sapDocNum) : null)
          || (foundInLocal.DocNum && !String(foundInLocal.DocNum).startsWith("COT-") && !isNaN(Number(foundInLocal.DocNum)) ? Number(foundInLocal.DocNum) : null);
        if (!isInitialUnapproved && localSapNum) {
          freshestSapDocNum = localSapNum;
        }
      }
    } catch {}

    // 3. Enriquecer con serverQuote SOLO para productos o datos faltantes, SIN degradar el estado
    if (serverQuote) {
      const serverStatus = serverQuote.approvalStatus || serverQuote.status;
      const upperServerStatus = String(serverStatus || "").toUpperCase().trim();
      // Solo actualizar estado si el servidor tiene un avance real posterior (ej. SAP emitido)
      if (serverStatus && ["APROBADO", "APROBADO_COMERCIAL", "EMITIDO", "EMITIDO_SAP", "COMPLETADO", "FACTURADO", "CERRADO"].includes(serverStatus)) {
        freshestStatus = serverStatus;
      } else if (UNAPPROVED_STATUSES.includes(upperServerStatus)) {
        freshestStatus = serverStatus;
      }
      const serverItems = extractItems(serverQuote);
      if (serverItems.length > 0) {
        full.products = serverItems;
      }
      if (serverQuote.client && (!full.client || Object.keys(full.client).length === 0)) {
        full.client = serverQuote.client;
      }
      if (serverQuote.clientName && (!full.clientName || full.clientName === "—")) {
        full.clientName = serverQuote.clientName;
      }
      if (serverQuote.clientRuc && (!full.clientRuc || full.clientRuc === "—")) {
        full.clientRuc = serverQuote.clientRuc;
      }
      if (serverQuote.clientAddress && (!full.clientAddress || full.clientAddress === "—")) {
        full.clientAddress = serverQuote.clientAddress;
      }
      if (serverQuote.sellerName && (!full.sellerName || full.sellerName === "—")) {
        full.sellerName = serverQuote.sellerName;
      }
      if (serverQuote.opNum && !full.opNum) {
        full.opNum = serverQuote.opNum;
      }
      if (serverQuote.deliveryForm && !full.deliveryForm) {
        full.deliveryForm = serverQuote.deliveryForm;
        full.selectedDeliveryForm = full.selectedDeliveryForm || serverQuote.deliveryForm;
      }
      if (serverQuote.selectedDeliveryForm && !full.selectedDeliveryForm) {
        full.selectedDeliveryForm = serverQuote.selectedDeliveryForm;
        full.deliveryForm = full.deliveryForm || serverQuote.selectedDeliveryForm;
      }
      if (serverQuote.transport && !full.transport) {
        full.transport = serverQuote.transport;
        full.selectedTransport = full.selectedTransport || serverQuote.transport;
      }
      if (serverQuote.selectedTransport && !full.selectedTransport) {
        full.selectedTransport = serverQuote.selectedTransport;
        full.transport = full.transport || serverQuote.selectedTransport;
      }
      if (serverQuote.deliveryPoint && !full.deliveryPoint) {
        full.deliveryPoint = serverQuote.deliveryPoint;
        full.selectedPoint = full.selectedPoint || serverQuote.deliveryPoint;
      }
      if (serverQuote.selectedPoint && !full.selectedPoint) {
        full.selectedPoint = serverQuote.selectedPoint;
        full.deliveryPoint = full.deliveryPoint || serverQuote.selectedPoint;
      }
      if (serverQuote.paymentType && !full.paymentType) {
        full.paymentType = serverQuote.paymentType;
        full.selectedPaymentType = full.selectedPaymentType || serverQuote.paymentType;
      }
      if (serverQuote.selectedPaymentType && !full.selectedPaymentType) {
        full.selectedPaymentType = serverQuote.selectedPaymentType;
        full.paymentType = full.paymentType || serverQuote.selectedPaymentType;
      }
      if (serverQuote.saleCondition && !full.saleCondition) full.saleCondition = serverQuote.saleCondition;
      if (serverQuote.documentType && !full.documentType) full.documentType = serverQuote.documentType;
      if (serverQuote.creditTerm && !full.creditTerm) full.creditTerm = serverQuote.creditTerm;
      if (serverQuote.isLetra !== undefined && full.isLetra === undefined) full.isLetra = serverQuote.isLetra;
      if (serverQuote.comment && !full.comment) full.comment = serverQuote.comment;
      if (serverQuote.deliveryDate && !full.deliveryDate) full.deliveryDate = serverQuote.deliveryDate;
      if (serverQuote.refNumber && !full.refNumber) full.refNumber = serverQuote.refNumber;
      if (serverQuote.contactPerson && !full.contactPerson) full.contactPerson = serverQuote.contactPerson;
      if (serverQuote.opNum && !full.opNum) full.opNum = serverQuote.opNum;
      if (serverQuote.paymentMethod && !full.paymentMethod) full.paymentMethod = serverQuote.paymentMethod;
      if (serverQuote.bankAccount && !full.bankAccount) full.bankAccount = serverQuote.bankAccount;
      if (serverQuote.sunatOpType && !full.sunatOpType) full.sunatOpType = serverQuote.sunatOpType;
      if (serverQuote.observations && !full.observations) full.observations = serverQuote.observations;
      if (serverQuote.whsCode && !full.whsCode) full.whsCode = serverQuote.whsCode;

      // También extraer desde totals si vinieron encapsulados en JSON
      const sTotals = serverQuote.totals || {};
      if (sTotals.refNumber && !full.refNumber) full.refNumber = sTotals.refNumber;
      if (sTotals.contactPerson && !full.contactPerson) full.contactPerson = sTotals.contactPerson;
      if (sTotals.opNum && !full.opNum) full.opNum = sTotals.opNum;
      if (sTotals.paymentMethod && !full.paymentMethod) full.paymentMethod = sTotals.paymentMethod;
      if (sTotals.bankAccount && !full.bankAccount) full.bankAccount = sTotals.bankAccount;
      if (sTotals.sunatOpType && !full.sunatOpType) full.sunatOpType = sTotals.sunatOpType;
      if (sTotals.saleCondition && !full.saleCondition) full.saleCondition = sTotals.saleCondition;
      if (sTotals.documentType && !full.documentType) full.documentType = sTotals.documentType;
      if (sTotals.creditTerm && !full.creditTerm) full.creditTerm = sTotals.creditTerm;
      if (sTotals.isLetra !== undefined && full.isLetra === undefined) full.isLetra = sTotals.isLetra;
      if (sTotals.whsCode && !full.whsCode) full.whsCode = sTotals.whsCode;
      if (sTotals.comment && !full.comment) full.comment = sTotals.comment;
      if (sTotals.observations && !full.observations) full.observations = sTotals.observations;

      if (serverQuote.sapDocNum && !UNAPPROVED_STATUSES.includes(upperServerStatus)) {
        freshestSapDocNum = serverQuote.sapDocNum;
      }
      if (Array.isArray(serverQuote.historyLog) && serverQuote.historyLog.length > 0) {
        freshestHistory = freshestHistory
          ? mergeHistoryLogs(freshestHistory, serverQuote.historyLog)
          : dedupeViewHistoryLogs(serverQuote.historyLog);
      }
      if (serverQuote.lastViewedAt) {
        const srvViewMs = new Date(serverQuote.lastViewedAt).getTime();
        const fullViewMs = full.lastViewedAt ? new Date(full.lastViewedAt).getTime() : 0;
        if (!Number.isNaN(srvViewMs) && srvViewMs > fullViewMs) {
          full.lastViewedAt = serverQuote.lastViewedAt;
          full.lastViewedBy = serverQuote.lastViewedBy || full.lastViewedBy;
        }
      }
      if (serverQuote.viewedByAdmin) full.viewedByAdmin = true;
      if (serverQuote.viewedAt && !full.viewedAt) full.viewedAt = serverQuote.viewedAt;
      if (serverQuote.approvedBy && !full.approvedBy) full.approvedBy = serverQuote.approvedBy;
      if (serverQuote.approvedAt && !full.approvedAt) full.approvedAt = serverQuote.approvedAt;
      if (serverQuote.approvedByRole && !full.approvedByRole) full.approvedByRole = serverQuote.approvedByRole;
      if (serverQuote.emittedBy && !full.emittedBy) full.emittedBy = serverQuote.emittedBy;
      if (serverQuote.emittedAt && !full.emittedAt) full.emittedAt = serverQuote.emittedAt;
      if (serverQuote.emittedByRole && !full.emittedByRole) full.emittedByRole = serverQuote.emittedByRole;
      if (serverQuote.emittedSapUser && !full.emittedSapUser) full.emittedSapUser = serverQuote.emittedSapUser;
    }

    // 4. Si se acaba de sincronizar con SAP en esta sesión ESPECÍFICAMENTE para esta cotización
    if (currentSyncResult?.docNum) {
      freshestSapDocNum = currentSyncResult.docNum;
      freshestStatus = "APROBADO";
    }

    // Si el estado final es no aprobado (ENVIADO, BORRADOR, etc.), NUNCA debe tener SAP DocNum
    const isFinalUnapproved = UNAPPROVED_STATUSES.includes(String(freshestStatus).toUpperCase().trim());
    if (isFinalUnapproved) {
      freshestSapDocNum = null;
    }

    // 5. Aplicar campos consolidados
    full.status = freshestStatus;
    full.approvalStatus = freshestStatus;
    full.state = freshestStatus;
    if (freshestHistory) full.historyLog = freshestHistory;
    // Nunca modificar totals del prop ni de la caché durante el render.
    if (freshestTotals) full.totals = { ...freshestTotals };
    if (freshestSapDocNum && !isFinalUnapproved) {
      full.sapDocNum = freshestSapDocNum;
      full.DocNum = freshestSapDocNum;
      full.isSapDirect = true;
      if (!full.totals) full.totals = {};
      full.totals.sapDocNum = freshestSapDocNum;
      full.totals.DocNum = freshestSapDocNum;
      full.totals.isSapDirect = true;
    } else if (isFinalUnapproved) {
      full.sapDocNum = null;
      full.DocNum = null;
      full.isSapDirect = false;
      if (full.totals) {
        full.totals.sapDocNum = null;
        full.totals.DocNum = null;
        full.totals.isSapDirect = false;
      }
    }

    full.products = extractItems(full);
    if (localQuoteOverride && String(localQuoteOverride.id || "") === String(quoteId || "")) {
      const ov = localQuoteOverride.doc;
      if (ov?.products) full.products = ov.products;
      if (ov?.totals) full.totals = { ...(full.totals || {}), ...ov.totals };
      if (ov?.paymentType) full.paymentType = ov.paymentType;
      if (ov?.selectedPaymentType) full.selectedPaymentType = ov.selectedPaymentType;
      full.hasTaxOnlyItems = Boolean(ov?.hasTaxOnlyItems);
      full.taxOnlyCount = Number(ov?.taxOnlyCount || 0);
    }
    return full;
  }, [quote, serverQuote, quoteId, queryClient, sapSyncResult, UNAPPROVED_STATUSES, localQuoteOverride]);

  React.useEffect(() => {
    setLocalQuoteOverride(null);
    setShowTaxOnlyControls(false);
  }, [quoteId, isOpen]);

  const upperQuoteStatus = String(
    effectiveQuote?.state || effectiveQuote?.status || effectiveQuote?.approvalStatus || ""
  ).toUpperCase();
  const isQuoteAlreadyEmitted = Boolean(
    effectiveQuote?.sapDocNum ||
    effectiveQuote?.DocNum ||
    ["EMITIDO", "FACTURADO", "COMPLETADO", "CERRADO", "ANULADO", "RECHAZADO", "CANCELADO"].includes(upperQuoteStatus)
  );
  const canToggleTaxOnly =
    (isRoleAdmin || (!isSellerUser && roleUpper === "FACTURACION")) && !isQuoteAlreadyEmitted;

  const handleToggleItemTaxOnly = async (targetItemOrIndex, nextVal) => {
    const targetDoc = effectiveQuote || quote;
    if (!targetDoc || isUpdatingTaxOnly || drawerLockCheck?.isLocked) return;
    const baseProducts = targetDoc?.products || targetDoc?.items || targetDoc?.totals?.products || targetDoc?.totals?.normalizedProducts || [];
    if (!Array.isArray(baseProducts) || baseProducts.length === 0) return;

    let targetBaseIndex = -1;
    if (typeof targetItemOrIndex === "number") {
      targetBaseIndex = targetItemOrIndex;
    } else if (targetItemOrIndex && typeof targetItemOrIndex === "object") {
      targetBaseIndex = baseProducts.indexOf(targetItemOrIndex);
      if (targetBaseIndex === -1) {
        const targetCode = String(targetItemOrIndex.productCode || targetItemOrIndex.itemCode || targetItemOrIndex.ItemCode || targetItemOrIndex.code || targetItemOrIndex.id || "").trim();
        targetBaseIndex = baseProducts.findIndex((p) => {
          const pCode = String(p?.productCode || p?.itemCode || p?.ItemCode || p?.code || p?.id || "").trim();
          return targetCode && pCode === targetCode && Number(p?.quantity || 1) === Number(targetItemOrIndex.quantity || 1);
        });
      }
    }
    if (targetBaseIndex < 0 || !baseProducts[targetBaseIndex]) return;

    const updatedProducts = baseProducts.map((prod, idx) =>
      idx === targetBaseIndex
        ? {
            ...prod,
            isTaxOnly: nextVal,
            taxOnly: nextVal,
            TaxOnly: nextVal ? "tYES" : "tNO",
            taxCode: "I18",
          }
        : prod
    );
    const tcVal = resolveQuoteExchangeRate(targetDoc, liveExchangeRate || 3.45);
    const docCurrency = resolveQuoteCurrency(targetDoc);
    const isSapDirect = Boolean(targetDoc?.isSapDirect);
    const calcRes = calculateQuoteTotals(updatedProducts, tcVal, { isSapDirect, currency: docCurrency });
    const inStockUpdated = (calcRes.inStockProducts && calcRes.inStockProducts.length > 0)
      ? calcRes.inStockProducts
      : updatedProducts;
    const allInStockTaxOnly = inStockUpdated.length > 0 && inStockUpdated.every((it) => isItemTaxOnly(it));

    const currentPayType = targetDoc?.paymentType || targetDoc?.selectedPaymentType || targetDoc?.totals?.paymentType || null;
    const currentPayCode = Number(currentPayType?.GroupNum ?? currentPayType?.GroupNumber ?? currentPayType?.value ?? currentPayType);
    const freeTransferPayType = {
      GroupNum: 96,
      GroupNumber: 96,
      PymntGroup: "10) TRANSFERENCIA GRATUITA",
      PaymentTermsGroupName: "10) TRANSFERENCIA GRATUITA",
      value: "96",
      label: "10) TRANSFERENCIA GRATUITA",
    };
    const nextTotals = {
      ...(targetDoc?.totals || {}),
      ...calcRes,
      products: updatedProducts,
      normalizedProducts: updatedProducts,
    };
    let nextPaymentType = currentPayType;
    if (allInStockTaxOnly) {
      if (currentPayCode !== 96 && currentPayType && !nextTotals.previousPaymentType) {
        nextTotals.previousPaymentType = currentPayType;
      }
      nextPaymentType = freeTransferPayType;
      nextTotals.paymentType = freeTransferPayType;
      nextTotals.selectedPaymentType = freeTransferPayType;
    } else if (currentPayCode === 96 && nextTotals.previousPaymentType) {
      nextPaymentType = nextTotals.previousPaymentType;
      nextTotals.paymentType = nextTotals.previousPaymentType;
      nextTotals.selectedPaymentType = nextTotals.previousPaymentType;
      delete nextTotals.previousPaymentType;
    }

    const updatedDoc = {
      ...targetDoc,
      ...(nextPaymentType ? { paymentType: nextPaymentType, selectedPaymentType: nextPaymentType } : {}),
      ...(allInStockTaxOnly ? { paymentMethod: null } : {}),
      products: updatedProducts,
      ...(Array.isArray(targetDoc.items) ? { items: updatedProducts } : {}),
      totals: nextTotals,
      hasTaxOnlyItems: calcRes.hasTaxOnlyItems,
      taxOnlyCount: calcRes.taxOnlyCount,
    };

    const prevOverride = localQuoteOverride;
    setLocalQuoteOverride({ id: quoteId, doc: updatedDoc });
    setIsUpdatingTaxOnly(true);
    try {
      await updateQuote(updatedDoc);
      queryClient.invalidateQueries({ queryKey: ["quotes"] });
      if (quoteId) queryClient.invalidateQueries({ queryKey: ["quote", quoteId] });
      toast({
        title: nextVal ? "Marcado como Gratuita / Solo IGV" : "Desmarcado Gratuita / Solo IGV",
        status: "success",
        duration: 2000,
        isClosable: true,
      });
    } catch (err) {
      setLocalQuoteOverride(prevOverride);
      toast({
        title: "Error al actualizar Transferencia Gratuita",
        description: formatApiErrorMessage(err, "No se pudo guardar el cambio en la cotización."),
        status: "error",
        duration: 3000,
        isClosable: true,
      });
    } finally {
      setIsUpdatingTaxOnly(false);
    }
  };

  const stockCodesKey = React.useMemo(() => {
    const rawItems = effectiveQuote?.products || effectiveQuote?.items || [];
    return [...new Set(rawItems
      .map((p) => p.itemCode || p.code || p.productCode || p.id)
      .filter(Boolean)
      .map((code) => String(code).trim()))]
      .sort()
      .join(",");
  }, [effectiveQuote?.products, effectiveQuote?.items]);

  // Consulta de Stock en tiempo real directamente a SAP al abrir la cotización
  // (Solo para cotizaciones pendientes de evaluación; si ya fue emitida o aprobada formalmente, no saturar SAP)
  React.useEffect(() => {
    if (!isOpen || !stockCodesKey) return;
    const rawSt = String(effectiveQuote?.approvalStatus || effectiveQuote?.state || effectiveQuote?.status || quote?.approvalStatus || quote?.status || "").toUpperCase();
    const isDocFinished = ["EMITIDO", "EMITIDO_SAP", "PEDIDO_EMITIDO", "FACTURADO", "COMPLETADO", "CERRADO", "RECHAZADO", "ANULADO"].includes(rawSt) || Boolean(effectiveQuote?.sapDocNum || effectiveQuote?.totals?.sapDocNum);
    if (isDocFinished) return;

    let isMounted = true;
    const controller = new AbortController();
    const fetchLiveStock = async () => {
      try {
        const url = `/reportModule/priceListByItemCodes?itemCodes=${encodeURIComponent(stockCodesKey)}`;
        const res = await axiosInstance.get(url, { signal: controller.signal });
        const sapRecords = Array.isArray(res.data) ? res.data : (res.data?.records || []);

        if (Array.isArray(sapRecords) && isMounted) {
          const map = {};
          sapRecords.forEach((r) => {
            const codeKey = String(r.ITEM_CODE || r.itemCode || "").trim().toUpperCase();
            const rawStk = r.STOCK_DISPONIBLE ?? r.Stock ?? r.OnHand;
            if (codeKey && rawStk !== undefined && rawStk !== null) {
              map[codeKey] = {
                stock: Number(rawStk),
                isAgotado: Number(rawStk) === 0,
              };
            }
          });
          setLiveStockMap(map);
        }
      } catch (err) {
        if (err?.code !== "ERR_CANCELED") {
          console.warn("⚠️ Error obteniendo stock en vivo para detalle de cotización:", err);
        }
      }
    };

    fetchLiveStock();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [isOpen, stockCodesKey]);

  const status = effectiveQuote?.approvalStatus || effectiveQuote?.state || effectiveQuote?.status || quote?.approvalStatus || quote?.status || "GENERADO";
  const products = effectiveQuote?.products || effectiveQuote?.items || [];

  const lockedQuoteIdRef = React.useRef(null);
  const [drawerLockCheck, setDrawerLockCheck] = React.useState(() =>
    checkQuoteLock(quoteId, useAuthStore.getState().userId, authUsername)
  );

  React.useEffect(() => {
    const updateLock = () => {
      setDrawerLockCheck(checkQuoteLock(quoteId, useAuthStore.getState().userId, authUsername));
    };
    updateLock();
    window.addEventListener("quoteLocksUpdated", updateLock);
    return () => window.removeEventListener("quoteLocksUpdated", updateLock);
  }, [quoteId, authUsername]);

  // Concurrencia de Digitación: Adquirir candado de revisión activa SOLO si quien lo abre es evaluador administrativo
  React.useEffect(() => {
    const isPendingDoc =
      status === "ENVIADO" ||
      status === "EN_PROCESO" ||
      status === "PENDIENTE_APROBACION" ||
      status === "PENDIENTE_FACTURACION" ||
      (status === "PENDIENTE_GERENCIA" && canApproveTaxOnlySap);
    const secId = quote?.id && String(quote.id) !== String(quoteId) ? quote.id : null;

    if (isOpen && quoteId && isAdminUser && isPendingDoc) {
      if (lockedQuoteIdRef.current !== quoteId) {
        const lockRes = acquireQuoteLock(quoteId, {
          id: useAuthStore.getState().userId,
          username: authUsername,
          role: authRole,
          endpoints: useAuthStore.getState().endpoints,
          salesEmployeeCode: authSalesCode,
          isAdmin: isAdminUser
        }, secId);
        if (lockRes?.success) {
          lockedQuoteIdRef.current = quoteId;
        }
        setDrawerLockCheck(checkQuoteLock(quoteId, useAuthStore.getState().userId, authUsername));
      }

      const handleBeforeUnload = () => {
        if (lockedQuoteIdRef.current) {
          releaseQuoteLock(lockedQuoteIdRef.current, useAuthStore.getState().userId, secId);
          lockedQuoteIdRef.current = null;
        }
      };
      window.addEventListener("beforeunload", handleBeforeUnload);

      return () => {
        window.removeEventListener("beforeunload", handleBeforeUnload);
        if (lockedQuoteIdRef.current) {
          releaseQuoteLock(lockedQuoteIdRef.current, useAuthStore.getState().userId, secId);
          lockedQuoteIdRef.current = null;
        }
      };
    } else if (!isOpen && lockedQuoteIdRef.current) {
      releaseQuoteLock(lockedQuoteIdRef.current, useAuthStore.getState().userId, secId);
      lockedQuoteIdRef.current = null;
    }
  }, [isOpen, quoteId, isAdminUser, status, authUsername, authRole, authSalesCode]);

  // Registro de auditoría de entradas/lecturas por usuario (sin duplicar VISTO: actualiza la hora del existente)
  const markedQuoteKeyRef = React.useRef(null);
  const [localLogs, setLocalLogs] = React.useState(null);

  React.useEffect(() => {
    if (!isOpen) {
      markedQuoteKeyRef.current = null;
      setLocalLogs(null);
      return;
    }

    if (!quoteId || !effectiveQuote) return;
    const currentQuoteKey = String(quoteId);
    if (markedQuoteKeyRef.current === currentQuoteKey) return;
    if (isServerQuoteLoading) return;

    const viewer = authUsername || "Usuario";
    const docKey = effectiveQuote.docNumber || quoteId;
    const rawHistory = effectiveQuote.historyLog;
    const nowMs = Date.now();
    const lastViewedAtMs = effectiveQuote.lastViewedAt ? new Date(effectiveQuote.lastViewedAt).getTime() : 0;
    const lastViewerNorm = normalizeActorName(effectiveQuote.lastViewedBy);
    const viewerNorm = normalizeActorName(viewer);
    const wasJustMarkedByCaller =
      Boolean(lastViewerNorm && viewerNorm && lastViewerNorm === viewerNorm) &&
      !Number.isNaN(lastViewedAtMs) &&
      nowMs - lastViewedAtMs < 5000;

    markedQuoteKeyRef.current = currentQuoteKey;

    if (wasJustMarkedByCaller) {
      const syncedLogs = upsertViewHistoryLog(rawHistory, viewer, effectiveQuote.lastViewedAt);
      setLocalLogs(syncedLogs);
      return;
    }

    const nowIso = new Date().toISOString();
    const updatedLogs = upsertViewHistoryLog(rawHistory, viewer, nowIso);
    const updatedViewEntry = updatedLogs.find(
      (l) =>
        String(l?.status || "").toUpperCase().trim() === "VISTO" &&
        normalizeActorName(l?.user) === viewerNorm
    );
    const nextViewedByAdmin = isAdminUser
      ? true
      : Boolean(effectiveQuote.viewedByAdmin || effectiveQuote.totals?.viewedByAdmin);

    setLocalLogs(updatedLogs);

    try {
      const stored = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
      if (Array.isArray(stored) && stored.length > 0) {
        let changed = false;
        const nextStored = stored.map((item) => {
          const itemDoc = item?.docNumber ? String(item.docNumber) : "";
          const itemId = item?.id !== undefined && item?.id !== null ? String(item.id) : "";
          if (itemDoc === String(docKey) || itemId === String(effectiveQuote.id || quoteId)) {
            changed = true;
            return {
              ...item,
              viewedByAdmin: nextViewedByAdmin,
              lastViewedBy: viewer,
              viewedAt: item.viewedAt || effectiveQuote.viewedAt || nowIso,
              lastViewedAt: nowIso,
              historyLog: updatedLogs,
            };
          }
          return item;
        });
        if (changed) {
          localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(nextStored));
        }
      }
    } catch {}

    axiosInstance.put(`/quoteModule/quotes/${docKey}`, {
      id: effectiveQuote.id,
      docNumber: effectiveQuote.docNumber || quoteId,
      viewedByAdmin: nextViewedByAdmin,
      lastViewedBy: viewer,
      viewedAt: effectiveQuote.viewedAt || effectiveQuote.totals?.viewedAt || nowIso,
      lastViewedAt: nowIso,
      historyLog: updatedLogs
    }).then(() => {
      queryClient.invalidateQueries({ queryKey: ["quotes"] });
      window.dispatchEvent(new CustomEvent("quoteHistoryUpdated", { detail: { quoteId: docKey, newLog: updatedViewEntry } }));
    }).catch((err) => {
      console.warn("Aviso al registrar entrada en historial:", err?.message);
    });
  }, [isOpen, quoteId, effectiveQuote, authUsername, queryClient, isServerQuoteLoading, isAdminUser]);

  if (!effectiveQuote) return null;

  const client = effectiveQuote.client || {};
  const clientName = cleanClientName(effectiveQuote);
  const clientRuc = effectiveQuote.clientRuc || effectiveQuote.clientDocument || client.LicTradNum || client.FederalTaxID || client.clientRuc || client.CardCode || "—";
  const clientAddress = formatClientFullAddress(client, effectiveQuote.clientAddress) || effectiveQuote.clientAddress || client.Address || client.address || "—";
  const sellerName = formatQuoteSellerName(effectiveQuote, sellersList);
  const isApprovedQuote = ["APROBADO", "APROBADO_COMERCIAL", "EMITIDO", "EMITIDO_SAP", "FACTURADO", "PEDIDO_EMITIDO", "COMPLETADO", "CERRADO"].includes(String(status).toUpperCase());
  const isPendingGerencia = String(status).toUpperCase() === "PENDIENTE_GERENCIA";
  const isPendingQuote = ["ENVIADO", "PENDIENTE_APROBACION", "EN_PROCESO", "PENDIENTE_FACTURACION", "PENDIENTE_GERENCIA"].includes(String(status).toUpperCase());
  const isDrawerLockedByOther = Boolean(drawerLockCheck.isLocked);
  const draftEditLockCheck = (() => {
    void draftEditLockTick;
    const isDraftDoc = !status || ["GENERADO", "BORRADOR", "DRAFT", "draft", "AUTOGUARDADO"].includes(String(status));
    if (!isDraftDoc) return { isLockedByOther: false, isLockedByOtherTab: false, hasActiveLock: false, lockInfo: null };
    const lockA = checkDraftEditLock(quoteId, authUserId, authUsername);
    if (lockA.hasActiveLock) return lockA;
    if (effectiveQuote?.id && String(effectiveQuote.id) !== String(quoteId)) {
      return checkDraftEditLock(effectiveQuote.id, authUserId, authUsername);
    }
    return lockA;
  })();
  const isDraftEditedByOther = Boolean(draftEditLockCheck.isLockedByOther);

  const getItemStockInfo = (item) => {
    const codeKey = String(item.itemCode || item.code || item.productCode || item.id || "").trim().toUpperCase();
    const liveInfo = liveStockMap[codeKey];
    if (liveInfo) {
      return {
        stock: liveInfo.stock,
        isOutOfStock: liveInfo.isAgotado
      };
    }
    const rawStk = item.stock ?? item.Stock ?? item.OnHand ?? item.STOCK_DISPONIBLE ?? item.raw?.STOCK_DISPONIBLE;
    const isOutOfStock = Boolean(item.isAgotado || (rawStk !== undefined && rawStk !== null && Number(rawStk) === 0));
    return {
      stock: rawStk !== undefined && rawStk !== null ? Number(rawStk) : null,
      isOutOfStock
    };
  };
  
  // Helper seguro para formatear fechas de auditoría/logs
  const formatLogTime = React.useCallback((ts) => {
    if (!ts) return "—";
    try {
      const d = new Date(ts);
      if (isNaN(d.getTime())) return String(ts);
      return d.toLocaleString("es-PE", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      });
    } catch {
      return String(ts);
    }
  }, []);

  // Mapear historial y asegurar que siempre exista una línea de tiempo visible
  const historyLog = React.useMemo(() => {
    let logs = localLogs
      ? mergeHistoryLogs(effectiveQuote.historyLog, localLogs)
      : dedupeViewHistoryLogs(effectiveQuote.historyLog);

    // Si no existen logs en BD (ej. cotizaciones históricas o sincronizadas directas de SAP),
    // reconstruir el ciclo de vida del documento a partir de los datos registrados
    if (logs.length === 0) {
      const createdTime = effectiveQuote.createdAt || (effectiveQuote.docDate ? `${effectiveQuote.docDate}T09:00:00.000Z` : new Date().toISOString());
      logs.push({
        status: "GENERADO",
        timestamp: createdTime,
        user: sellerName || "Vendedor",
        note: "Cotización registrada en aplicativo"
      });

      const currentRawStatus = String(effectiveQuote.approvalStatus || effectiveQuote.status || effectiveQuote.state || "").toUpperCase().trim();

      if (currentRawStatus !== "BORRADOR" && currentRawStatus !== "DRAFT") {
        logs.push({
          status: "ENVIADO",
          timestamp: effectiveQuote.sentAt || createdTime,
          user: sellerName || "Vendedor",
          note: "Cotización enviada a evaluación comercial"
        });
      }

      if (effectiveQuote.viewedByAdmin || effectiveQuote.viewedAt || effectiveQuote.totals?.viewedByAdmin) {
        const viewerFallback = effectiveQuote.lastViewedBy || effectiveQuote.evaluatedBy || "Administración";
        logs.push({
          status: "VISTO",
          timestamp: effectiveQuote.lastViewedAt || effectiveQuote.viewedAt || createdTime,
          user: viewerFallback,
          note: `👁️ Solicitud abierta y leída por ${viewerFallback}`
        });
      }

      if (effectiveQuote.rejectionReason || currentRawStatus === "OBSERVADO" || currentRawStatus === "RECHAZADO" || currentRawStatus === "EN_EDICION") {
        logs.push({
          status: currentRawStatus === "RECHAZADO" ? "RECHAZADO" : "OBSERVADO",
          timestamp: effectiveQuote.observedAt || effectiveQuote.evaluatedAt || effectiveQuote.updatedAt || createdTime,
          user: effectiveQuote.evaluatedBy || "Administrador",
          note: effectiveQuote.rejectionReason
            ? `⚠️ Observación: ${effectiveQuote.rejectionReason}`
            : "Cotización observada para corrección"
        });
      }

      if (["APROBADO", "APROBADO_COMERCIAL", "EMITIDO", "EMITIDO_SAP", "FACTURADO", "PEDIDO_EMITIDO", "COMPLETADO", "CERRADO"].includes(currentRawStatus) || effectiveQuote.approvedBy || effectiveQuote.sapDocNum || effectiveQuote.DocNum) {
        logs.push({
          status: "APROBADO",
          timestamp: effectiveQuote.approvedAt || effectiveQuote.evaluatedAt || effectiveQuote.updatedAt || createdTime,
          user: effectiveQuote.approvedBy || effectiveQuote.evaluatedBy || "Administración",
          note: "Aprobada por administración"
        });
      }

      const sapNum = effectiveQuote.sapDocNum || (effectiveQuote.isSapDirect ? (effectiveQuote.DocNum || effectiveQuote.docNumber) : null);
      if (sapNum && !["BORRADOR", "ENVIADO", "OBSERVADO", "RECHAZADO"].includes(currentRawStatus)) {
        logs.push({
          status: "EMITIDO",
          timestamp: effectiveQuote.sapSyncDate || effectiveQuote.updatedAt || createdTime,
          user: "SAP Service Layer",
          note: `✅ Emitida en SAP Business One (DocNum: #${sapNum})`
        });
      }
    }

    // 🛡️ REGLA: Si la cotización ya fue enviada formalmente a validación o SAP,
    // no mostramos registros internos de borrador previo para mantener limpia y oficial la línea de tiempo
    const isSubmittedOrBeyond = ["ENVIADO", "PENDIENTE_APROBACION", "EN_PROCESO", "PENDIENTE_FACTURACION", "PENDIENTE_GERENCIA", "APROBADO", "APROBADO_COMERCIAL", "EMITIDO", "EMITIDO_SAP", "FACTURADO", "CERRADO", "OBSERVADO", "RECHAZADO"].includes(
      String(effectiveQuote.approvalStatus || effectiveQuote.status || effectiveQuote.state || "").toUpperCase().trim()
    );

    const dedupedLogs = dedupeViewHistoryLogs(logs);

    const cleanTimelineLogs = isSubmittedOrBeyond
      ? dedupedLogs.filter((l) => l.status !== "BORRADOR" && l.status !== "DRAFT" && String(l.note || "").toLowerCase() !== "borrador guardado")
      : dedupedLogs;

    return cleanTimelineLogs.map((item, index) => {
      let ts = item.timestamp || item.date || item.createdAt;
      return {
        id: item.id || index,
        status: String(item.status || "EVENTO").toUpperCase(),
        timestamp: ts,
        user: item.user || item.username || item.author || "Sistema",
        note: item.note || item.comment || item.message || item.description || "Actualización de cotización"
      };
    });
  }, [
    effectiveQuote.historyLog,
    effectiveQuote.createdAt,
    effectiveQuote.sentAt,
    effectiveQuote.viewedByAdmin,
    effectiveQuote.viewedAt,
    effectiveQuote.lastViewedAt,
    effectiveQuote.lastViewedBy,
    effectiveQuote.approvalStatus,
    effectiveQuote.status,
    effectiveQuote.state,
    effectiveQuote.rejectionReason,
    effectiveQuote.observedAt,
    effectiveQuote.evaluatedAt,
    effectiveQuote.approvedAt,
    effectiveQuote.approvedBy,
    effectiveQuote.evaluatedBy,
    effectiveQuote.updatedAt,
    effectiveQuote.sapDocNum,
    effectiveQuote.DocNum,
    effectiveQuote.docDate,
    effectiveQuote.isSapDirect,
    effectiveQuote.docNumber,
    sellerName,
    localLogs
  ]);

  const isUnapprovedDoc = UNAPPROVED_STATUSES.includes(String(status).toUpperCase().trim());

  const currentScopedSyncDocNum = (sapSyncResult?.quoteId && String(sapSyncResult.quoteId) === String(effectiveQuote?.docNumber || quoteId))
    ? sapSyncResult.docNum
    : null;

  const syncedDocNum = isUnapprovedDoc
    ? null
    : (
        currentScopedSyncDocNum
        || effectiveQuote.sapDocNum
        || effectiveQuote.totals?.sapDocNum
        || (effectiveQuote.isSapDirect ? (effectiveQuote.DocNum || effectiveQuote.docNumber) : null)
        || (effectiveQuote.DocNum && !String(effectiveQuote.DocNum).startsWith("COT-") && !isNaN(Number(effectiveQuote.DocNum)) ? Number(effectiveQuote.DocNum) : null)
      );

  const isAlreadySyncedToSap = !isUnapprovedDoc && Boolean(
    syncedDocNum ||
    effectiveQuote.isSapDirect ||
    effectiveQuote.totals?.isSapDirect ||
    effectiveQuote.sapDocNum ||
    effectiveQuote.totals?.sapDocNum ||
    currentScopedSyncDocNum
  );

  const isDirectSap = !isUnapprovedDoc && Boolean(
    effectiveQuote.isSapDirect ||
    effectiveQuote.totals?.isSapDirect ||
    isAlreadySyncedToSap
  );

  // Calcular Totales unificados con calculadora global
  const quoteCurrency = resolveQuoteCurrency(effectiveQuote);
  const isSolCurrency = quoteCurrency === "SOL";
  const currSym = getCurrencySymbol(quoteCurrency);
  const tcVal = resolveQuoteExchangeRate(effectiveQuote, liveExchangeRate || 3.45);
  const isSapDirect = isDirectSap;
  const calcRes = calculateQuoteTotals(products, tcVal, { isSapDirect, currency: quoteCurrency });
  const displayProducts = calcRes.normalizedProducts && calcRes.normalizedProducts.length > 0 ? calcRes.normalizedProducts : products;

  // Totales normalizados y matemáticamente exactos (coherentes con SAP y líneas vivas)
  const resolvedTotals = resolveOfficialDocumentTotals(effectiveQuote, calcRes, {
    isSol: isSolCurrency,
    tc: tcVal,
    isEmittedToSap: isAlreadySyncedToSap,
  });

  const grandTotalUSD = resolvedTotals.grandTotalUSD;
  const hasTaxOnly = Boolean(
    resolvedTotals.hasTaxOnly ||
    isFreeTransferPaymentType(effectiveQuote.paymentType || effectiveQuote.selectedPaymentType)
  );
  const requiresGerenciaForTaxOnly = Boolean(hasTaxOnly && !canApproveTaxOnlySap);
  const preApprovedByFacturacion =
    effectiveQuote.totals?.preApprovedByFacturacion ||
    effectiveQuote.preApprovedByFacturacion ||
    null;
  const subtotalUSD = resolvedTotals.subtotalUSD;
  const igvUSD = resolvedTotals.igvUSD;
  const subtotalSOL = resolvedTotals.subtotalSOL;
  const igvSOL = resolvedTotals.igvSOL;
  const grandTotalSOL = resolvedTotals.grandTotalSOL;

  // Formateadores y cálculos de marca de tiempo en vivo
  const formatTimeStr = (isoStr) => {
    if (!isoStr) return "—";
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return "—";
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    } catch {
      return "—";
    }
  };

  const findLogIso = (targetStatuses) => {
    const entry = historyLog.find(h => targetStatuses.includes(h.status));
    return entry ? entry.timestamp : null;
  };

  const calculateDurationStr = (startIso, endIso) => {
    if (!startIso || !endIso) return "—";
    const startMs = new Date(startIso).getTime();
    const endMs = new Date(endIso).getTime();
    if (isNaN(startMs) || isNaN(endMs) || endMs < startMs) return "—";
    const diffMins = Math.round((endMs - startMs) / 60000);
    if (diffMins < 1) return "< 1 min";
    if (diffMins < 60) return `${diffMins} min`;
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    return `${hours}h ${mins}m`;
  };

  const createdIso = effectiveQuote.createdAt || historyLog[0]?.timestamp || (effectiveQuote.docDate ? `${effectiveQuote.docDate}T12:00:00.000Z` : null);
  const solicitudIso = findLogIso(["ENVIADO", "EN_PROCESO", "PENDIENTE_FACTURACION", "PENDIENTE_GERENCIA", "APROBADO", "APROBADO_COMERCIAL", "RECHAZADO", "OBSERVADO", "EN_EDICION", "EMITIDO", "EMITIDO_SAP", "COMPLETADO", "CERRADO", "PEDIDO_EMITIDO"]) || (isDirectSap ? createdIso : null);
  const revisionIso = findLogIso(["EN_PROCESO", "PENDIENTE_FACTURACION", "PENDIENTE_GERENCIA", "APROBADO", "APROBADO_COMERCIAL", "RECHAZADO", "OBSERVADO", "EN_EDICION", "VISTO", "EMITIDO", "EMITIDO_SAP", "COMPLETADO", "CERRADO", "PEDIDO_EMITIDO"]) || (isDirectSap ? createdIso : null);
  const finalIso = findLogIso(["APROBADO", "APROBADO_COMERCIAL", "RECHAZADO", "OBSERVADO", "FACTURADO", "PEDIDO_EMITIDO", "COMPLETADO", "CERRADO", "EMITIDO", "EMITIDO_SAP"]) || (isDirectSap ? createdIso : null);
  const observedIso = effectiveQuote.observedAt || findLogIso(["OBSERVADO", "EN_EDICION"]);

  // Estados de etapas del Stepper con colores vibrantes
  const isSolSent = ["ENVIADO", "EN_PROCESO", "PENDIENTE_FACTURACION", "PENDIENTE_GERENCIA", "APROBADO", "APROBADO_COMERCIAL", "RECHAZADO", "OBSERVADO", "EN_EDICION", "FACTURADO", "PEDIDO_EMITIDO", "COMPLETADO", "CERRADO", "EMITIDO", "EMITIDO_SAP"].includes(status) || isApprovedQuote || isDirectSap;
  const isObserved = status === "OBSERVADO" || status === "EN_EDICION";
  const isFinalApproved = ["APROBADO", "APROBADO_COMERCIAL", "FACTURADO", "PEDIDO_EMITIDO", "COMPLETADO", "CERRADO", "EMITIDO", "EMITIDO_SAP"].includes(status);
  const isFinalRejected = ["RECHAZADO", "ANULADO", "CANCELADO"].includes(status);
  const isFinalDone = isFinalApproved || isFinalRejected || isObserved;
  const isInReview = ["ENVIADO", "EN_PROCESO", "PENDIENTE_FACTURACION", "PENDIENTE_GERENCIA"].includes(status) && !isFinalDone;
  const isQuoteApproved = Boolean(
    isApprovedQuote ||
    isFinalApproved ||
    isAlreadySyncedToSap ||
    syncedDocNum ||
    effectiveQuote.sapDocNum ||
    effectiveQuote.totals?.sapDocNum
  );

  const stepCotizado = {
    state: "completed",
    time: formatTimeStr(createdIso)
  };

  const stepSolicitud = {
    state: isSolSent ? "completed" : "pending",
    time: solicitudIso ? formatTimeStr(solicitudIso) : "—"
  };

  const stepRevision = {
    state: isFinalDone ? (isFinalRejected ? "rejected" : isObserved ? "observed" : "completed") : (isInReview ? "active" : "pending"),
    time: (isObserved && observedIso) ? formatTimeStr(observedIso) : (revisionIso ? formatTimeStr(revisionIso) : (isInReview ? "En curso" : "—"))
  };

  const stepFinal = {
    state: isFinalApproved ? "completed" : (isObserved ? "observed" : isFinalRejected ? "rejected" : "pending"),
    time: (isObserved && observedIso) ? formatTimeStr(observedIso) : (finalIso ? formatTimeStr(finalIso) : "—"),
    isApproved: isFinalApproved,
    isRejected: isFinalRejected,
    isObserved: isObserved
  };

  const dur1To2 = calculateDurationStr(createdIso, solicitudIso);
  const dur2To3 = calculateDurationStr(solicitudIso, revisionIso || observedIso);
  const dur3To4 = calculateDurationStr(revisionIso || solicitudIso, finalIso || observedIso);
  const totalCiclo = calculateDurationStr(createdIso, finalIso || observedIso || (isFinalDone ? (effectiveQuote.updatedAt || effectiveQuote.createdAt) : null));

  // Definición del banner de alerta de estado
  const getStatusAlert = () => {
    switch (status) {
      case "COMPLETADO":
      case "FACTURADO":
        return {
          bg: "blue.50",
          border: "blue.200",
          color: "blue.800",
          titleColor: "blue.900",
          iconColor: "blue.600",
          badgeScheme: "blue",
          icon: Receipt,
          title: "Facturado en SAP ✓",
          subtitle: "ETAPA FINAL: FACTURADO EN SAP B1",
          desc: `Orden de venta #${effectiveQuote.sapDocNum || effectiveQuote.DocNum || "—"} facturada y cerrada oficialmente en SAP Business One.`,
          subdesc: "Comprobante facturado en SAP. Ciclo comercial completado.",
          subdescIcon: Receipt,
          timeInStage: "Facturado en SAP"
        };
      case "CERRADO":
      case "CERRADO_SAP": {
        const hasDlv = Boolean(effectiveQuote.sapHasDelivery || effectiveQuote.totals?.sapHasDelivery);
        const dlvNum = effectiveQuote.sapDeliveryDocNum || effectiveQuote.totals?.sapDeliveryDocNum;
        return {
          bg: "orange.50",
          border: "orange.300",
          color: "orange.800",
          titleColor: "orange.900",
          iconColor: "orange.600",
          badgeScheme: "orange",
          icon: Lock,
          title: "Cerrado en SAP (Sin Factura)",
          subtitle: "ORDEN DE VENTA CERRADA EN SAP B1 SIN FACTURAR",
          desc: hasDlv && dlvNum
            ? `Orden de venta #${effectiveQuote.sapDocNum || effectiveQuote.DocNum || "—"} cerrada por Entrega #${dlvNum} en SAP Business One, pero aún no tiene factura emitida.`
            : `Orden de venta #${effectiveQuote.sapDocNum || effectiveQuote.DocNum || "—"} cerrada manualmente en SAP Business One sin comprobante de factura emitido.`,
          subdesc: "No registra factura activa (OINV) en SAP.",
          subdescIcon: Lock,
          timeInStage: "Cerrado (Sin Factura)"
        };
      }
      case "PEDIDO_EMITIDO":
      case "EMITIDO":
      case "EMITIDO_SAP":
        return {
          bg: "emerald.50",
          border: "emerald.200",
          color: "emerald.800",
          titleColor: "emerald.900",
          iconColor: "emerald.600",
          badgeScheme: "emerald",
          icon: CheckCircle2,
          title: "Orden de Venta Emitida en SAP ✓",
          subtitle: "ETAPA FINAL: ORDEN DE VENTA EMITIDA EN SAP B1",
          desc: `Orden de venta procesada y registrada en SAP Business One con DocNum: #${effectiveQuote.sapDocNum || effectiveQuote.DocNum || "—"}.`,
          subdesc: "Documento oficial generado exitosamente en el sistema central.",
          timeInStage: "Emitido en SAP"
        };
      case "APROBADO_COMERCIAL":
        return {
          bg: "emerald.50",
          border: "emerald.200",
          color: "emerald.800",
          titleColor: "emerald.900",
          iconColor: "emerald.600",
          icon: CheckCircle2,
          title: "Cotización Aprobada Comercialmente",
          subtitle: "FASE 2: APROBADO POR ADMINISTRACIÓN",
          desc: "La cotización fue aprobada comercialmente y está lista para proceder al pago o facturación.",
          subdesc: "Esperando comprobante de pago o confirmación de crédito.",
          timeInStage: "Aprobado Comercial"
        };
      case "PENDIENTE_GERENCIA":
        return {
          bg: "purple.50",
          border: "purple.300",
          color: "purple.900",
          titleColor: "purple.900",
          iconColor: "purple.600",
          icon: ShieldCheck,
          title: "👑 Transferencia Gratuita — Pendiente Aprobación Gerencia (Juan)",
          subtitle: "FASE 2 DE 2: VALIDADO POR FACTURACIÓN · ESPERANDO APROBACIÓN FINAL A SAP",
          desc: preApprovedByFacturacion
            ? `Validado por Facturación (${preApprovedByFacturacion}). Requiere aprobación final de Gerencia (Juan) para emitir la Orden de Venta a SAP B1.`
            : "Validado por Facturación. Requiere aprobación final de Gerencia (Juan) para emitir la Orden de Venta a SAP B1.",
          subdesc: canApproveTaxOnlySap
            ? "Acción requerida (Gerencia): Revisa los detalles y presiona '⚡ Aprobar y Emitir a SAP'."
            : "Esperando que Juan / Gerencia apruebe la emisión final en SAP B1.",
          timeInStage: "Pend. Gerencia (Juan)"
        };
      case "PENDIENTE_FACTURACION":
        return {
          bg: "purple.50",
          border: "purple.200",
          color: "purple.800",
          titleColor: "purple.900",
          iconColor: "purple.600",
          icon: Clock,
          title: "Pendiente de Facturación",
          subtitle: "FASE 3: PENDIENTE DE EMISIÓN EN SAP",
          desc: "Váucher adjuntado y validado. Listo para generar el pedido oficial en SAP Business One.",
          subdesc: "Acción requerida: Emitir pedido en SAP.",
          timeInStage: "Pnd. Facturación"
        };
      case "CANCELADO":
      case "ANULADO":
        return {
          bg: "red.50",
          border: "red.200",
          color: "red.800",
          titleColor: "red.900",
          iconColor: "red.600",
          icon: XCircle,
          title: status === "CANCELADO" ? "Cotización Cancelada en SAP" : "Cotización Anulada",
          subtitle: "ETAPA FINAL: DOCUMENTO CANCELADO",
          desc: status === "CANCELADO" ? "Esta oferta fue cancelada directamente en SAP Business One." : "Esta cotización fue anulada en el aplicativo.",
          subdesc: "No se realizarán más acciones sobre este documento.",
          timeInStage: "Cancelado"
        };
      case "OBSERVADO":
      case "EN_EDICION":
        return {
          bg: "amber.50",
          border: "amber.300",
          color: "amber.900",
          titleColor: "amber.900",
          iconColor: "amber.600",
          icon: MessageSquare,
          title: "Cotización Devuelta con Observación",
          subtitle: "FASE 3: DEVUELTO AL VENDEDOR PARA CORRECCIÓN",
          desc: effectiveQuote.observationReason || effectiveQuote.rejectionReason || "La cotización fue observada por el Administrador/Facturación y devuelta al vendedor para corrección de datos.",
          subdesc: "El vendedor debe realizar las correcciones indicadas y reenviarla a validación.",
          timeInStage: "Observado"
        };
      case "RECHAZADO":
        return {
          bg: "red.50",
          border: "red.200",
          color: "red.800",
          titleColor: "red.900",
          iconColor: "red.600",
          icon: XCircle,
          title: "Cotización Rechazada",
          subtitle: "ETAPA FINAL: RECHAZADA POR FACTURACIÓN",
          desc: quote.rejectionReason || "La solicitud fue rechazada durante la evaluación comercial.",
          subdesc: "Notificación emitida al vendedor de campo con la observación correspondiente.",
          timeInStage: "Evaluado"
        };
      case "APROBADO":
        return {
          bg: "emerald.50",
          border: "emerald.200",
          color: "emerald.800",
          titleColor: "emerald.900",
          iconColor: "emerald.600",
          icon: CheckCircle2,
          title: "Cotización Aprobada",
          subtitle: "ETAPA FINAL: LISTO PARA FACTURAR",
          desc: "Cotización aprobada exitosamente por Facturación / Administración. Stock en Almacén 014 y depósito validados.",
          subdesc: "Aprobada en el flujo de pruebas comerciales de la aplicación.",
          timeInStage: "Aprobado"
        };
      case "EN_PROCESO":
        return {
          bg: "orange.50",
          border: "orange.200",
          color: "orange.800",
          titleColor: "orange.900",
          iconColor: "orange.600",
          icon: Clock,
          title: "Cotización En Revisión",
          subtitle: "FASE 3: EVALUACIÓN POR ASESORA DE FACTURACIÓN",
          desc: `La cotización está siendo evaluada por ${adminUsername || "Administración"} para verificar la coincidencia del depósito.`,
          subdesc: "Esperando confirmación final de inventarios.",
          timeInStage: "En evaluación"
        };
      case "ENVIADO":
        return {
          bg: "blue.50",
          border: "blue.200",
          color: "blue.800",
          titleColor: "blue.900",
          iconColor: "blue.600",
          icon: Info,
          title: "Cotización Enviada a Validación",
          subtitle: "FASE 2: PENDIENTE DE REVISIÓN",
          desc: `El documento ha sido enviado por ${quote.sellerName || "el vendedor"}. Pendiente de evaluación y firma por Facturación.`,
          subdesc: "Esperando acción del perfil Administrador.",
          timeInStage: "Pendiente"
        };
      default:
        return {
          bg: "gray.50",
          border: "gray.200",
          color: "gray.800",
          titleColor: "gray.900",
          iconColor: "gray.600",
          icon: Info,
          title: "Borrador Generado",
          subtitle: "FASE 1: BORRADOR LOCAL",
          desc: `Documento registrado en la aplicación por ${quote.sellerName || "el vendedor"}.`,
          subdesc: "Presiona 'Guardar y Enviar a Validación' para remitirlo al Administrador.",
          timeInStage: "Reciente"
        };
    }
  };

  const alertDetails = getStatusAlert();

  // Función para aprobar por Admin (Enrique)
  const handleApproveByAdmin = () => {
    const isCommercial = status === "ENVIADO" || status === "EN_PROCESO";
    const nextStatus = isCommercial ? "APROBADO_COMERCIAL" : "APROBADO";
    const note = isCommercial 
      ? `Aprobado Comercial por ${adminUsername || "Admin"}` 
      : `Orden de Venta Aprobada y Concluida por ${adminUsername || "Facturación"}`;

    if (onUpdateStatus) {
      onUpdateStatus(quote.id || quote.docNumber, nextStatus, note);
    }

    // Notificación dirigida al vendedor que creó la cotización
    const notifs = JSON.parse(localStorage.getItem("grupoLeon_notifications") || "[]");
    const sellerUsername = quote.createdByUsername || quote.sellerName || null;
    const newNotif = {
      id: `NOTIF-${Date.now()}`,
      targetRole: "VENDEDOR",
      targetUsername: sellerUsername,           // ← al vendedor que la creó
      fromUsername: adminUsername || "admin", // ← del admin logueado
      quoteId: quote.docNumber || quote.id,
      quoteObj: { ...quote, approvalStatus: nextStatus, status: nextStatus },
      title: isCommercial ? `📢 Cotización Aprobada por Administrador` : `✅ Orden Aprobada (Aplicativo)`,
      description: isCommercial 
        ? `Cotización ${quote.docNumber || quote.id} aprobada y validada por el administrador. Lista para atención.`
        : `La orden ${quote.docNumber || quote.id} fue aprobada y concluida exitosamente en el aplicativo. Lista para sincronizar con SAP.`,
      status: nextStatus,
      createdAt: new Date().toISOString(),
      timestamp: new Date().toISOString(),
      read: false
    };
    localStorage.setItem("grupoLeon_notifications", JSON.stringify([newNotif, ...notifs]));
    window.dispatchEvent(new Event("localNotificationsUpdated"));

    toast({
      title: isCommercial ? "✅ Cotización Aprobada" : "✅ Orden Aprobada",
      description: isCommercial 
        ? `Se validó y aprobó la cotización del vendedor ${sellerUsername || ""}.`
        : `Cotización aprobada y concluida como orden con éxito. Lista para enviar a SAP cuando desees.`,
      status: "success",
      duration: 4000,
      isClosable: true,
    });
  };

  // Función para Subsanar y Reenviar cotización rechazada (RN-01 a RN-10)
  const handleResubmit = () => {
    if (resubmitNote.trim().length < 10) {
      toast({
        title: "Nota obligatoria",
        description: "Debes explicar qué corregiste (mínimo 10 caracteres).",
        status: "warning",
        duration: 3000,
        isClosable: true,
      });
      return;
    }

    const quoteId = quote.id || quote.docNumber;
    const sellerUsername = quote.createdByUsername || quote.sellerName || null;
    const nowIso = new Date().toISOString();
    const prevRejectionReason = quote.rejectionReason || "Sin motivo registrado";

    // Actualizar cotización en localStorage → estado ENVIADO, limpiar rechazo
    const saved = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
    const updatedQuotes = saved.map((q) => {
      if ((q.id || q.docNumber) !== quoteId) return q;
      const prevHistory = q.historyLog || [];
      const newEntry = {
        status: "SUBSANADO",
        timestamp: nowIso,
        user: sellerUsername || "vendedor",
        note: `SUBSANACIÓN: ${resubmitNote.trim()} [Rechazo previo: "${prevRejectionReason}"]`
      };
      const reenviado = {
        status: "ENVIADO",
        timestamp: new Date(Date.now() + 1000).toISOString(),
        user: sellerUsername || "vendedor",
        note: "Cotización reenviada a validación tras subsanación"
      };
      return {
        ...q,
        status: "ENVIADO",
        state: "ENVIADO",
        approvalStatus: "ENVIADO",
        rejectionReason: null,
        updatedAt: nowIso,
        historyLog: [...prevHistory, newEntry, reenviado]
      };
    });
    localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(updatedQuotes));
    window.dispatchEvent(new Event("localQuotesUpdated"));

    // Notificación al Administrador / Facturación — nueva revisión requerida
    const ADMIN_FACTURACION_USERNAME = "admin";
    const existingNotifs = JSON.parse(localStorage.getItem("grupoLeon_notifications") || "[]");
    const adminNotif = {
      id: `NOTIF-${Date.now()}`,
      targetRole: "FACTURACION",
      targetUsername: ADMIN_FACTURACION_USERNAME,
      fromUsername: sellerUsername || "vendedor",
      quoteId: quoteId,
      quoteObj: quote,
      title: `🔄 Cotización ${quoteId} Subsanada y Reenviada`,
      description: `${sellerUsername || "El vendedor"} ha subsanado la cotización y la reenvía para nueva revisión. Nota: "${resubmitNote.trim()}".`,
      status: "ENVIADO",
      createdAt: nowIso,
      timestamp: nowIso,
      read: false
    };
    // Notificación de confirmación al Vendedor
    const sellerConfirmNotif = {
      id: `NOTIF-${Date.now() + 1}`,
      targetRole: "VENDEDOR",
      targetUsername: sellerUsername,
      fromUsername: "Sistema",
      quoteId: quoteId,
      quoteObj: quote,
      title: `📤 Reenvío Registrado — ${quoteId}`,
      description: `Tu cotización fue subsanada y reenviada exitosamente. Facturación (${ADMIN_FACTURACION_USERNAME}) revisará nuevamente.`,
      status: "ENVIADO",
      createdAt: nowIso,
      timestamp: nowIso,
      read: false
    };
    localStorage.setItem(
      "grupoLeon_notifications",
      JSON.stringify([adminNotif, sellerConfirmNotif, ...existingNotifs])
    );
    window.dispatchEvent(new Event("localNotificationsUpdated"));

    // Llamar onUpdateStatus para sincronizar estado en el componente padre
    if (onUpdateStatus) {
      onUpdateStatus(quoteId, "ENVIADO", `Subsanado y reenviado por ${sellerUsername || "vendedor"}`);
    }

    setResubmitNote("");
    setIsResubmitModalOpen(false);

    toast({
      title: "✅ Reenvío Exitoso",
      description: `Cotización ${quoteId} reenviada a validación. El área de Facturación recibirá la notificación.`,
      status: "success",
      duration: 5000,
      isClosable: true,
    });
  };

  // Función para confirmar Rechazo desde Modal
  const handleConfirmReject = (quoteId, reasonText) => {
    if (onUpdateStatus) {
      onUpdateStatus(quoteId, "RECHAZADO", `Rechazado por ${adminUsername || "Admin Facturación"}: ${reasonText}`);
    }

    // Notificación dirigida al vendedor que creó la cotización
    const notifs = JSON.parse(localStorage.getItem("grupoLeon_notifications") || "[]");
    const sellerUsername = quote.createdByUsername || quote.sellerName || null;
    const newNotif = {
      id: `NOTIF-${Date.now()}`,
      targetRole: "VENDEDOR",
      targetUsername: sellerUsername,           // ← al vendedor que la creó
      fromUsername: adminUsername || "admin", // ← del admin logueado
      quoteId: quoteId,
      quoteObj: quote,
      title: `❌ Cotización ${quote.docNumber || quote.id} Rechazada`,
      description: `Rechazada por ${adminUsername || "Administrador"}. Motivo: "${reasonText}"`,
      status: "RECHAZADO",
      createdAt: new Date().toISOString(),
      timestamp: new Date().toISOString(),
      read: false
    };
    localStorage.setItem("grupoLeon_notifications", JSON.stringify([newNotif, ...notifs]));
    window.dispatchEvent(new Event("localNotificationsUpdated"));

    toast({
      title: "❌ Cotización Rechazada",
      description: `Se registró el motivo de rechazo y se notificó al vendedor ${sellerUsername || ""}.`,
      status: "info",
      duration: 5000,
      isClosable: true,
    });
  };

  // Sincronización directa con SAP Business One (Habilitada para pruebas y pase a SAP)
  const IS_SAP_DIRECT_SYNC_ENABLED = true;

  // 👑 Transferencia Gratuita: Facturación valida/pre-aprueba y deriva a Gerencia (Juan) para emisión final a SAP
  const handleEscalateTaxOnlyToGerencia = async () => {
    if (!effectiveQuote) return;

    const delivFormCheck = effectiveQuote.deliveryForm || effectiveQuote.selectedDeliveryForm;
    if (!delivFormCheck) {
      toast({
        title: "⚠️ Logística incompleta",
        description: "Esta cotización no tiene Forma de Entrega registrada. Ábrela en el formulario para completarla antes de derivarla a Gerencia (Juan).",
        status: "warning",
        duration: 7000,
        isClosable: true,
        position: "top-right",
      });
      return;
    }

    const targetId = effectiveQuote.id || effectiveQuote.docNumber || quoteId;
    if (!targetId) return;

    const nowIso = new Date().toISOString();
    const actorName = adminUsername || authUsername || "Facturación";
    const existingLog = Array.isArray(effectiveQuote.historyLog) ? effectiveQuote.historyLog : [];
    const newEntry = {
      status: "PENDIENTE_GERENCIA",
      timestamp: nowIso,
      user: actorName,
      note: `👑 Pre-aprobada por Facturación (${actorName}) — Transferencia Gratuita derivada a Gerencia (Juan) para aprobación final a SAP.`,
    };
    const nextHistoryLog = [...existingLog, newEntry];
    const nextTotals = {
      ...(effectiveQuote.totals || {}),
      hasTaxOnlyItems: true,
      requiresGerenciaApproval: true,
      preApprovedByFacturacion: actorName,
      preApprovedAt: nowIso,
    };

    try {
      setIsEscalatingGerencia(true);
      await updateQuote(targetId, {
        status: "PENDIENTE_GERENCIA",
        approvalStatus: "PENDIENTE_GERENCIA",
        state: "PENDIENTE_GERENCIA",
        preApprovedByFacturacion: actorName,
        preApprovedAt: nowIso,
        totals: nextTotals,
        historyLog: nextHistoryLog,
      });

      setLocalQuoteOverride((prev) => ({
        ...(prev || effectiveQuote),
        status: "PENDIENTE_GERENCIA",
        approvalStatus: "PENDIENTE_GERENCIA",
        state: "PENDIENTE_GERENCIA",
        preApprovedByFacturacion: actorName,
        preApprovedAt: nowIso,
        totals: nextTotals,
        historyLog: nextHistoryLog,
      }));

      if (onUpdateStatus) {
        onUpdateStatus(targetId, "PENDIENTE_GERENCIA", newEntry.note);
      }

      if (quoteId) {
        releaseQuoteLock(quoteId, effectiveQuote.id && String(effectiveQuote.id) !== String(quoteId) ? effectiveQuote.id : null);
      }
      queryClient.invalidateQueries({ queryKey: ["quotes"] });
      queryClient.invalidateQueries({ queryKey: ["quote", quoteId] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });

      toast({
        title: "👑 Validada y Enviada a Gerencia (Juan)",
        description: "Transferencia Gratuita pre-aprobada por Facturación. Se notificó a Juan / Gerencia para su aprobación y emisión final a SAP B1.",
        status: "success",
        duration: 6000,
        isClosable: true,
        position: "top-right",
      });
    } catch (err) {
      toast({
        title: "❌ Error al derivar a Gerencia",
        description: formatApiErrorMessage(err, "No se pudo derivar la cotización a Gerencia (Juan)."),
        status: "error",
        duration: 6000,
        isClosable: true,
        position: "top-right",
      });
    } finally {
      setIsEscalatingGerencia(false);
    }
  };

  // Función para Sincronizar / Enviar Cotización Directamente a SAP
  const handleSyncToSap = async () => {
    if (!IS_SAP_DIRECT_SYNC_ENABLED) {
      toast({
        title: "🔒 Sincronización SAP en Pausa",
        description: "Por motivos de seguridad, la carga automática a SAP está desactivada temporalmente. Por favor contacte al Administrador del sistema.",
        status: "warning",
        duration: 5000,
        isClosable: true,
        position: "top-right"
      });
      return;
    }
    if (!effectiveQuote) return;

    // 👑 Regla de negocio: Transferencias Gratuitas deben pasar por aprobación de Gerencia (Juan)
    if (hasTaxOnly && !canApproveTaxOnlySap) {
      toast({
        title: "👑 Requiere Aprobación de Gerencia (Juan)",
        description: "Las cotizaciones con Transferencia Gratuita no se emiten directamente por Facturación. Usa 'Validar y Enviar a Gerencia (Juan)' para que Juan las apruebe a SAP.",
        status: "warning",
        duration: 7000,
        isClosable: true,
        position: "top-right",
      });
      return;
    }

    // ─── Validación anti-duplicado en cliente: si ya cuenta con sapDocNum, no re-emitir ───
    if (isAlreadySyncedToSap || syncedDocNum) {
      toast({
        title: "✅ Ya Sincronizado en SAP B1",
        description: `Esta cotización ya cuenta con la Orden Oficial #${syncedDocNum || effectiveQuote.sapDocNum} en SAP. No es necesario re-emitirla.`,
        status: "info",
        duration: 5000,
        isClosable: true,
        position: "top-right"
      });
      return;
    }

    // ─── Validación: la logística debe estar completa antes de enviar a SAP ───
    const delivFormCheck = effectiveQuote.deliveryForm || effectiveQuote.selectedDeliveryForm;
    if (!delivFormCheck) {
      toast({
        title: "⚠️ Logística incompleta",
        description: "Esta cotización no tiene Forma de Entrega registrada. Debe abrirla en el formulario (botón 'Abrir y Completar'), completar la sección de Logística y volver a enviarla a validación antes de sincronizar a SAP.",
        status: "warning",
        duration: 8000,
        isClosable: true,
        position: "top-right"
      });
      return;
    }

    try {
      setIsSyncingSap(true);

      // 1. Extraer el SlpCode específico de la cotización
      const quoteOriginalSlp = Number(
        effectiveQuote.SlpCode
        ?? effectiveQuote.slpCode
        ?? effectiveQuote.salesPersonCode
        ?? effectiveQuote.salesEmployeeCode
        ?? effectiveQuote.totals?.SlpCode
        ?? effectiveQuote.totals?.slpCode
        ?? effectiveQuote.totals?.salesPersonCode
        ?? effectiveQuote.totals?.salesEmployeeCode
      );

      const originalSeller = effectiveQuote.sellerName 
        || effectiveQuote.totals?.sellerName 
        || effectiveQuote.createdByUsername 
        || effectiveQuote.totals?.createdByUsername;
        
      const originalCreatedBy = effectiveQuote.createdByUsername 
        || effectiveQuote.totals?.createdByUsername 
        || effectiveQuote.sellerName 
        || effectiveQuote.totals?.sellerName;

      // Si la cotización tiene un vendedor asignado propio (> 0 y != 20), ESE MANDA.
      let resolvedSlp = (!isNaN(quoteOriginalSlp) && quoteOriginalSlp > 0 && quoteOriginalSlp !== 20)
        ? quoteOriginalSlp
        : undefined;

      let resolvedSellerLabel = null;
      // Si no tenemos código numérico específico pero tenemos el nombre del vendedor, buscar en caché de vendedores de SAP:
      if (originalSeller && !originalSeller.toLowerCase().includes("ofic administración")) {
        try {
          const cachedSellers = JSON.parse(localStorage.getItem("cached_sap_sellers") || "[]");
          const cleanTarget = originalSeller.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          const found = cachedSellers.find(s => {
            const cleanL = String(s.label || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
            return cleanL.includes(cleanTarget) || cleanTarget.includes(cleanL.replace(/^\d+\./, "").trim());
          });
          if (found && Number(found.value) > 0) {
            if (!resolvedSlp) resolvedSlp = Number(found.value);
            resolvedSellerLabel = found.label;
          }
        } catch (e) {}
      }

      // Si sigue sin resolverse, usar el de la cotización (aunque sea 20) o sesión
      if (!resolvedSlp) {
        resolvedSlp = (!isNaN(quoteOriginalSlp) && quoteOriginalSlp > 0)
          ? quoteOriginalSlp
          : ((authSalesCode && !isNaN(Number(authSalesCode)) && Number(authSalesCode) > 0) ? Number(authSalesCode) : (isAdminUser ? 20 : 20));
      }
      if (Number(resolvedSlp) === 20 && !resolvedSellerLabel) {
        resolvedSellerLabel = "001.Ofic Administración";
      }

      const isSol = isSolCurrency;
      const rateMultiplier = isSol ? tcVal : 1;

      const sanitizedProducts = (displayProducts || []).map((p) => {
        const itemCode = p.productCode || p.itemCode || p.ItemCode || p.code || (typeof p.id === "string" && isNaN(Number(p.id)) ? p.id : undefined);
        const sigla = p.sigla || p.Sigla || p.U_TQC_SIGLA;
        const rawPrice = Number(p.unitPrice ?? p.price ?? p.Price ?? 0);
        const sapUnitPrice = Number((rawPrice * rateMultiplier).toFixed(4));
        const usdPricing = computeQuoteLinePricing(p, { isSapDoc: isSapDirect });
        const hasCustomNeto = (isSol && Number(p.customPriceNetoSOL) > 0) || Number(p.customPriceNeto) > 0;
        const sapCustomPriceNeto = hasCustomNeto
          ? (isSol
              ? Number((Number(p.customPriceNetoSOL) > 0 ? Number(p.customPriceNetoSOL) : Number(p.customPriceNeto) * rateMultiplier).toFixed(2))
              : Number(Number(p.customPriceNeto).toFixed(2)))
          : null;
        const exactSolUnitConIGV = isSol && !hasCustomNeto
          ? (p.customPriceConIGVSOL && Number(p.customPriceConIGVSOL) > 0
              ? Number(Number(p.customPriceConIGVSOL).toFixed(2))
              : Number((Number(usdPricing.unitPriceConIGV || 0) * rateMultiplier).toFixed(2)))
          : null;
        const isSpecial = isSpecialAgreementItem(p);
        const sapDisc = Number(p.sapDiscount ?? p.discount ?? p.Discount ?? 0);
        const promoDisc = isSpecial ? 0 : Number(p.promoDiscount ?? p.PromoDiscount ?? 0);
        const addDisc = Number(Number(p.lineDiscount ?? p.LineDiscount ?? 0).toFixed(2));
        const totalDisc = Number(p.discountPercent ?? (sapDisc + promoDisc + addDisc));

        const { descListaPct, valorDescLista, descVenta } = computeSapTqcBreakdown({
          item: p,
          sapUnitPrice,
          sapDisc,
          totalDisc,
        });

        const baseProduct = {
          ...p,
          productCode: itemCode || sigla,
          itemCode: itemCode || sigla,
          ItemCode: itemCode || sigla,
          code: itemCode || sigla,
          sigla: sigla || undefined,
          U_TQC_SIGLA: sigla || undefined,
          productName: p.productName || p.description || p.name || p.ItemDescription,
          description: p.productName || p.description || p.name || p.ItemDescription,
          unitPrice: sapUnitPrice,
          price: sapUnitPrice,
          sapDiscount: sapDisc,
          promoDiscount: promoDisc,
          lineDiscount: addDisc,
          discountPercent: totalDisc,
          DiscountPercent: totalDisc,
          isSpecialPrice: isSpecial,
          specialDiscount: isSpecial ? Number(p.specialDiscount ?? sapDisc ?? 0) : 0,
          specialPrice: isSpecial && p.specialPrice && Number(p.specialPrice) > 0
            ? Number((Number(p.specialPrice) * rateMultiplier).toFixed(6))
            : null,
          specialPriceConIGV: isSpecial && p.specialPriceConIGV && Number(p.specialPriceConIGV) > 0
            ? Number((Number(p.specialPriceConIGV) * rateMultiplier).toFixed(2))
            : null,
          promoPriceConIGV: !isSpecial && (p.promoPriceConIGV || p.U_US_PROMO) && Number(p.promoPriceConIGV || p.U_US_PROMO) > 0
            ? Number((Number(p.promoPriceConIGV || p.U_US_PROMO) * rateMultiplier).toFixed(2))
            : null,
          U_US_PROMO: !isSpecial && (p.U_US_PROMO || p.promoPriceConIGV) && Number(p.U_US_PROMO || p.promoPriceConIGV) > 0
            ? Number((Number(p.U_US_PROMO || p.promoPriceConIGV) * rateMultiplier).toFixed(2))
            : null,
          promoPriceNeto: !isSpecial && (p.promoPriceNeto || p.promoPrice) && Number(p.promoPriceNeto || p.promoPrice) > 0
            ? Number((Number(p.promoPriceNeto || p.promoPrice) * rateMultiplier).toFixed(6))
            : null,
          customPriceConIGV: hasCustomNeto
            ? null
            : (isSol
                ? exactSolUnitConIGV
                : (p.customPriceConIGV
                    ? Number(Number(p.customPriceConIGV).toFixed(2))
                    : null)),
          ...(hasCustomNeto ? { customPriceNeto: sapCustomPriceNeto } : { customPriceNeto: null }),
          discountedUnitPrice: hasCustomNeto
            ? sapCustomPriceNeto
            : (isSol
                ? Number((exactSolUnitConIGV / 1.18).toFixed(6))
                : (p.discountedUnitPrice
                    ? Number(Number(p.discountedUnitPrice).toFixed(6))
                    : null)),
          baseListDiscount: descListaPct,
          ...(p.isTaxOnly || p.taxOnly || p.TaxOnly === "tYES" || p.TaxOnly === "Y"
            ? { isTaxOnly: true, taxOnly: true, TaxOnly: "tYES", taxCode: p.taxCode || "I18" }
            : {}),
        };

        if (descListaPct !== null) {
          baseProduct.U_TQC_DESL = descListaPct;
          baseProduct.U_TQC_DELP = valorDescLista;
          baseProduct.U_TQC_DESV = descVenta;
        } else {
          delete baseProduct.U_TQC_DESL;
          delete baseProduct.U_TQC_DELP;
          delete baseProduct.U_TQC_DESV;
        }

        return baseProduct;
      });

      const inStockSanitized = sanitizedProducts.filter(p => {
        const isAgotado = p.isAgotado === true || p.isAgotado === 1 || p.isAgotado === "true" || p.isAgotado === "Y";
        const stk = p.stock !== undefined && p.stock !== null ? Number(p.stock) : (p.stockChecked ? 0 : 1);
        return !isAgotado && stk > 0;
      });
      if (inStockSanitized.length === 0) {
        toast({
          title: "⚠️ Sin artículos con stock disponible",
          description: "Sin artículos con stock disponible para emitir a SAP. Los productos sin stock corresponden a Demanda Back Order.",
          status: "warning",
          duration: 6000,
          isClosable: true,
          position: "top-right",
        });
        return;
      }
      const allProductsTaxOnly = inStockSanitized.length > 0 && inStockSanitized.every((p) => isItemTaxOnly(p));
      const freeTransferPaymentType = {
        GroupNum: 96,
        GroupNumber: 96,
        PymntGroup: "10) TRANSFERENCIA GRATUITA",
        PaymentTermsGroupName: "10) TRANSFERENCIA GRATUITA",
        value: "96",
        label: "10) TRANSFERENCIA GRATUITA",
      };

      const quotePayload = {
        ...effectiveQuote,
        currency: quoteCurrency,
        DocCurrency: quoteCurrency,
        totals: {
          ...(effectiveQuote.totals || {}),
          currency: quoteCurrency,
          tc: tcVal,
          exchangeRate: tcVal,
          subtotalUSD,
          igvUSD,
          grandTotalUSD,
          subtotalSOL,
          igvSOL,
          grandTotalSOL,
        },
        grandTotalUSD: calcRes?.grandTotalUSD || effectiveQuote.grandTotalUSD || effectiveQuote.totals?.grandTotalUSD || effectiveQuote.totalAmount,
        subtotalUSD: calcRes?.subtotalUSD || effectiveQuote.subtotalUSD || effectiveQuote.totals?.subtotalUSD,
        igvUSD: calcRes?.igvUSD || effectiveQuote.igvUSD || effectiveQuote.totals?.igvUSD,
        grandTotalSOL,
        subtotalSOL,
        igvSOL,
        sapDocNum: null,
        DocNum: null,
        forceEmit: true,
        clientDocument: effectiveQuote.clientDocument || effectiveQuote.clientRuc || effectiveQuote.client?.CardCode,
        clientName: effectiveQuote.clientName || effectiveQuote.client?.CardName,
        sellerName: resolvedSellerLabel || originalSeller || "Vendedor Autorizado",
        createdByUsername: originalCreatedBy || "vendedor",
        SlpCode: resolvedSlp,
        slpCode: resolvedSlp,
        salesPersonCode: resolvedSlp,
        salesEmployeeCode: resolvedSlp,
        documentsOwner: effectiveQuote.documentsOwner || effectiveQuote.DocumentsOwner || effectiveQuote.OwnerCode,
        DocumentsOwner: effectiveQuote.documentsOwner || effectiveQuote.DocumentsOwner || effectiveQuote.OwnerCode,
        deliveryForm: effectiveQuote.deliveryForm || effectiveQuote.selectedDeliveryForm,
        deliveryPoint: effectiveQuote.deliveryPoint || effectiveQuote.selectedPoint,
        shipToCode: effectiveQuote.deliveryPoint?.AddressName || effectiveQuote.selectedPoint?.AddressName || effectiveQuote.shipToCode || effectiveQuote.ShipToCode || undefined,
        transport: effectiveQuote.transport || effectiveQuote.selectedTransport || effectiveQuote.U_TQC_TRANSPOR,
        deliveryDate: effectiveQuote.deliveryDate || effectiveQuote.docDueDate,
        paymentType: allProductsTaxOnly ? freeTransferPaymentType : (effectiveQuote.paymentType || effectiveQuote.selectedPaymentType),
        ...(allProductsTaxOnly ? { paymentGroupCode: 96, PaymentGroupCode: 96 } : {}),
        paymentMethod: allProductsTaxOnly ? null : (effectiveQuote.paymentMethod || effectiveQuote.PaymentMethod || null),
        bankAccount: effectiveQuote.bankAccount || effectiveQuote.U_VS_BANCO || null,
        sunatOpType: effectiveQuote.sunatOpType || effectiveQuote.U_VS_TIPO_FACT || "0101",
        U_VS_TIPOPER: effectiveQuote.U_VS_TIPOPER || "01",
        U_VS_TIPO_FACT: effectiveQuote.sunatOpType || effectiveQuote.U_VS_TIPO_FACT || "0101",
        U_VS_NATNUM: effectiveQuote.U_VS_NATNUM || effectiveQuote.natNum || "T",
        natNum: effectiveQuote.natNum || effectiveQuote.U_VS_NATNUM || "T",
        payToCode: effectiveQuote.payToCode || effectiveQuote.PayToCode || "FISCAL",
        PayToCode: effectiveQuote.payToCode || effectiveQuote.PayToCode || "FISCAL",
        U_VS_AFEDET: allProductsTaxOnly ? "N" : (effectiveQuote.U_VS_AFEDET || "N"),
        U_VS_BANCO: effectiveQuote.bankAccount || effectiveQuote.U_VS_BANCO || null,
        saleCondition: effectiveQuote.saleCondition || effectiveQuote.totals?.saleCondition,
        documentType: effectiveQuote.documentType || effectiveQuote.totals?.documentType || (String(effectiveQuote.clientDocument || effectiveQuote.clientRuc || effectiveQuote.client?.LicTradNum || "").replace(/\D/g, "").length === 11 ? "FACTURA" : "BOLETA"),
        creditTerm: effectiveQuote.creditTerm || effectiveQuote.totals?.creditTerm,
        isLetra: effectiveQuote.isLetra !== undefined ? effectiveQuote.isLetra : effectiveQuote.totals?.isLetra,
        opNum: effectiveQuote.opNum || effectiveQuote.totals?.opNum,
        refNumber: null,
        NumAtCard: null,
        contactPerson: effectiveQuote.contactPerson || effectiveQuote.totals?.contactPerson || effectiveQuote.ContactPerson || null,
        whsCode: effectiveQuote.whsCode || effectiveQuote.totals?.whsCode || "014",
        observations: effectiveQuote.observations || effectiveQuote.totals?.observations || null,
        products: inStockSanitized,
        canonicalProducts: displayProducts,
        backOrderProducts: sanitizedProducts.filter(p => {
          const isAgotado = p.isAgotado === true || p.isAgotado === 1 || p.isAgotado === "true" || p.isAgotado === "Y";
          const stk = p.stock !== undefined && p.stock !== null ? Number(p.stock) : (p.stockChecked ? 0 : 1);
          return isAgotado || stk <= 0;
        }),
        comment: (() => {
          const raw = [
            effectiveQuote.comment,
            effectiveQuote.observations,
            effectiveQuote.totals?.comment,
            effectiveQuote.totals?.observations
          ].filter(Boolean)
           .map(s => String(s).trim())
           .filter(s => s && s.toLowerCase() !== "null" && s.toLowerCase() !== "undefined" && !s.toLowerCase().includes("cotización web null"))
           .filter((v, i, a) => a.indexOf(v) === i)
           .join(" | ");
          return raw || "";
        })(),
      };

      const outboundSapPayload = sanitizeQuotePayloadForApi(quotePayload, { mode: "sapOrder" });
      const res = await axiosInstance.post("/quoteModule/quotes/sap/order", outboundSapPayload, { timeout: 95000 });
      const sapData = res.data?.data || res.data || {};
      const sentPayload = res.data?.sentPayload || sapData._sentPayload || outboundSapPayload;
      const sapDocNum = sapData.DocNum || sapData.docNum;
      const sapDocEntry = sapData.DocEntry || sapData.docEntry;

      // Imprimir la trama JSON técnica y la respuesta oficial de SAP de forma limpia y estilizada en la consola
      console.groupCollapsed(
        `%c⚡ [SAP SERVICE LAYER] Orden de Venta #${sapDocNum || "EMITIDA"} Registrada Oficialmente`,
        "background: #059669; color: white; font-weight: bold; font-size: 13px; padding: 4px 11.5px; border-radius: 4px;"
      );
      console.log("%c📤 TRAMA ENVIADA (Payload Web -> Service Layer):", "color: #0284c7; font-weight: bold;", sentPayload);
      console.log("%c📥 RESPUESTA OFICIAL RECIBIDA DE SAP SERVICE LAYER:", "color: #10b981; font-weight: bold;", sapData);
      // En SAP Service Layer:
      // DocTotal se almacena y devuelve en Moneda Local (Soles PEN, ej: 7.33).
      // Si la cotización u orden es en USD, el total en dólares está en DocTotalFc / DocTotalSys (USD 2.18),
      // o se calcula de forma exacta como DocTotal / DocRate (7.33 / 3.356 = 2.18).
      const sapDocCurrency = normalizeCurrency(sapData.DocCurrency || quoteCurrency);
      const isSapSolResp = sapDocCurrency === "SOL";
      const docRate = isSapSolResp
        ? tcVal
        : (Number(sapData.DocRate) > 1 ? Number(sapData.DocRate) : tcVal);
      const rawDocTotal = Number(sapData.DocTotal || 0);
      const rawDocTotalFc = Number(sapData.DocTotalFc || sapData.DocTotalSys || 0);
      const rawVatSum = Number(sapData.VatSum || 0);

      const calculatedUSD = rawDocTotalFc > 0
        ? Number(rawDocTotalFc.toFixed(2))
        : (!isSapSolResp && docRate > 0 && rawDocTotal > 0
            ? Number((rawDocTotal / docRate).toFixed(2))
            : Number(grandTotalUSD || effectiveQuote?.totals?.grandTotalUSD || 0));

      const calculatedSOL = isSapSolResp
        ? (rawDocTotal > 0 ? Number(rawDocTotal.toFixed(2)) : Number(grandTotalSOL || 0))
        : (rawDocTotal > 0
            ? Number(rawDocTotal.toFixed(2))
            : Number((calculatedUSD * docRate).toFixed(2)));

      console.log("%c📊 RESUMEN CONTABLE SAP:", "font-weight: bold;", {
        sapDocNum,
        sapDocEntry,
        cardCode: sapData.CardCode || quotePayload.clientDocument,
        cardName: sapData.CardName || quotePayload.clientName,
        salesPersonCode: sapData.SalesPersonCode,
        docTotalUSD: calculatedUSD,
        docTotalSOL: calculatedSOL,
        docCurrency: sapDocCurrency,
        docRate,
        database: sapData.CompanyDB || "SBO_AJUSTES_2025"
      });
      console.groupEnd();

      // Guardar detalle para el modal de éxito visual
      setSapSyncResult({
        quoteId: effectiveQuote.docNumber || effectiveQuote.id || quoteId,
        docNum: sapDocNum,
        docEntry: sapDocEntry,
        cardCode: sapData.CardCode || quotePayload.clientDocument,
        cardName: sapData.CardName || quotePayload.clientName,
        salesPersonCode: sapData.SalesPersonCode,
        docTotal: isSapSolResp ? calculatedSOL : calculatedUSD,
        docTotalUSD: calculatedUSD,
        docTotalSOL: calculatedSOL,
        docCurrency: sapDocCurrency,
        docRate: docRate,
        companyDB: sapData.CompanyDB || "SBO_AJUSTES_2025",
      });
      setIsSyncingSap(false);
      setIsSapSuccessModalOpen(true);

      // ─── Post-Emisión Oficial a SAP: Purgar de localStorage y sincronizar estado oficial en backend sin bloquear UI ───
      if (sapDocNum) {
        const targetDocNum = String(quotePayload.docNumber || effectiveQuote.docNumber || "");
        const targetId = String(quotePayload.id || effectiveQuote.id || "");
        const officialDocNumber = `COT-${String(sapDocNum).padStart(6, "0")}`;

        try {
          const saved = JSON.parse(localStorage.getItem("grupoLeon_local_quotes") || "[]");
          const updatedSaved = saved.filter(q => {
            const qDoc = String(q.docNumber || "");
            const qId = String(q.id || "");
            return qDoc !== targetDocNum && qId !== targetId && qDoc !== targetId && qId !== targetDocNum && qDoc !== officialDocNumber && qId !== officialDocNumber;
          });
          localStorage.setItem("grupoLeon_local_quotes", JSON.stringify(updatedSaved));
          window.dispatchEvent(new Event("localQuotesUpdated"));
        } catch (e) {}

        // Sincronizar en Backend con estado oficial EMITIDO y sapDocNum en segundo plano (preservando productos en USD canónico)
        const syncNowIso = new Date().toISOString();
        const canonicalBackOrderProducts = (displayProducts || []).filter((p) => {
          const isAgotado = p.isAgotado === true || p.isAgotado === 1 || p.isAgotado === "true" || p.isAgotado === "Y";
          const stk = p.stock !== undefined && p.stock !== null ? Number(p.stock) : (p.stockChecked ? 0 : 1);
          return isAgotado || stk <= 0;
        });
        const finalIgvSOL = isSapSolResp && rawVatSum > 0 ? Number(rawVatSum.toFixed(2)) : igvSOL;
        const finalSubtotalSOL = isSapSolResp && rawVatSum > 0
          ? Number(Math.max(0, calculatedSOL - finalIgvSOL).toFixed(2))
          : subtotalSOL;

        Promise.resolve(
          updateQuote({
            ...effectiveQuote,
            ...quotePayload,
            products: displayProducts,
            backOrderProducts: canonicalBackOrderProducts,
            currency: quoteCurrency,
            DocCurrency: quoteCurrency,
            ...(rawDocTotal > 0 ? { DocTotal: rawDocTotal } : {}),
            ...(rawDocTotalFc > 0 ? { DocTotalFc: rawDocTotalFc } : {}),
            ...(rawVatSum > 0 ? { VatSum: rawVatSum } : {}),
            totals: {
              ...(effectiveQuote.totals || {}),
              ...(quotePayload.totals || {}),
              currency: quoteCurrency,
              tc: tcVal,
              exchangeRate: tcVal,
              subtotalUSD,
              igvUSD,
              grandTotalUSD: calculatedUSD,
              subtotalSOL: finalSubtotalSOL,
              igvSOL: finalIgvSOL,
              grandTotalSOL: calculatedSOL,
            },
            id: officialDocNumber,
            docNumber: officialDocNumber,
            originalDocNumber: (targetDocNum && targetDocNum !== officialDocNumber) ? targetDocNum : undefined,
            state: "EMITIDO",
            status: "EMITIDO",
            approvalStatus: "EMITIDO",
            sapDocNum: Number(sapDocNum),
            DocNum: Number(sapDocNum),
            DocEntry: Number(sapDocEntry),
            isSapDirect: true,
            approvedBy: effectiveQuote.approvedBy || adminUsername,
            approvedByRole: effectiveQuote.approvedByRole || authRole || null,
            approvedAt: effectiveQuote.approvedAt || syncNowIso,
            emittedBy: adminUsername,
            emittedByRole: authRole || null,
            emittedAt: syncNowIso,
            historyLog: dedupeViewHistoryLogs(effectiveQuote.historyLog),
          })
        ).catch((e) => {
          console.warn("⚠️ Aviso sincronizando estado emitido en servidor:", e.message);
        });

        // Notificar en tiempo real al Asesor de Ventas
        try {
          const sellerUsername = quotePayload.sellerName || quotePayload.createdByUsername || effectiveQuote.sellerName;
          const nowIso = new Date().toISOString();
          const existingNotifs = JSON.parse(localStorage.getItem("grupoLeon_notifications") || "[]");
          const newNotif = {
            id: `NOTIF-${Date.now()}`,
            targetRole: "VENDEDOR",
            targetUsername: sellerUsername,
            fromUsername: adminUsername || "Administrador",
            quoteId: officialDocNumber,
            quoteObj: {
              ...effectiveQuote,
              ...quotePayload,
              docNumber: officialDocNumber,
              state: "EMITIDO",
              status: "EMITIDO",
              approvalStatus: "EMITIDO",
              sapDocNum: Number(sapDocNum),
              isSapDirect: true,
            },
            title: `🎉 ¡Cotización ${officialDocNumber} Aprobada y Emitida a SAP!`,
            description: `Tu cotización fue aprobada directamente por ${adminUsername || "Administración"} y se generó la Orden Oficial SAP #${sapDocNum}.`,
            status: "EMITIDO",
            createdAt: nowIso,
            timestamp: nowIso,
            read: false
          };
          const cleanedNotifs = existingNotifs.filter(n => 
            String(n.quoteId || n.id) !== targetDocNum && 
            String(n.quoteId || n.id) !== targetId && 
            String(n.quoteId || n.id) !== officialDocNumber
          );
          cleanedNotifs.unshift(newNotif);
          localStorage.setItem("grupoLeon_notifications", JSON.stringify(cleanedNotifs));
          window.dispatchEvent(new Event("localNotificationsUpdated"));
        } catch (notifErr) {
          console.error("Error actualizando notificaciones locales:", notifErr);
        }

        // Notificar al componente padre para que la elimine de la pantalla de cotizaciones pendientes
        if (onDeleteQuote) {
          onDeleteQuote(targetDocNum || targetId, "EMITIDO");
        }

        // Limpiar React Query Cache para que desaparezca de la cola de pendientes inmediatamente
        queryClient.setQueriesData({ queryKey: ["quotes"] }, (old) => {
          if (!Array.isArray(old)) return [];
          return old.filter(q => {
            const qDoc = String(q.docNumber || "");
            const qId = String(q.id || "");
            return qDoc !== targetDocNum && qId !== targetId && qDoc !== targetId && qId !== targetDocNum;
          });
        });
        queryClient.invalidateQueries({ queryKey: ["quotes"] });
        queryClient.invalidateQueries({ queryKey: ["notifications"] });
      }

      const isAlreadySynced = Boolean(res.data?.alreadySynced || sapData.alreadySynced);
      if (isAlreadySynced) {
        toast({
          title: "ℹ️ Orden Existente en SAP B1",
          description: `La cotización ya se encontraba emitida oficialmente como Orden #${sapDocNum} en SAP B1.`,
          status: "info",
          duration: 6000,
          isClosable: true,
          position: "top-right"
        });
      } else {
        toast({
          title: "⚡ Orden de Venta Sincronizada con Éxito en SAP B1",
          description: `Se registró como Orden de Venta Oficial en SAP (DocNum: #${sapDocNum}, DocEntry: ${sapDocEntry}) en BD ${sapData.CompanyDB || "SBO_AJUSTES_2025"}.`,
          status: "success",
          duration: 7000,
          isClosable: true,
          position: "top-right",
        });
      }
    } catch (err) {
      console.error("Error sincronizando con SAP:", err);
      const sapErrMsg = formatApiErrorMessage(err, "No se pudo registrar la cotización en SAP.");

      const isRateError = typeof sapErrMsg === "string" && (
        sapErrMsg.toLowerCase().includes("tipo de cambio") || 
        sapErrMsg.toLowerCase().includes("exchange rate")
      );

      toast({
        title: isRateError ? "⚠️ Tipo de Cambio Requerido en SAP" : "Error al sincronizar con SAP",
        description: sapErrMsg,
        status: isRateError ? "warning" : "error",
        duration: 9000,
        isClosable: true,
        position: "top-right",
      });
    } finally {
      setIsSyncingSap(false);
    }
  };

  return (
    <>
      <Drawer
        isOpen={isOpen}
        onClose={onClose}
        placement="right"
        size={{ base: "full", md: "xl" }}
        scrollBehavior="inside"
        blockScrollOnMount={false}
        preserveScrollBarGap={false}
        autoFocus={false}
        trapFocus={false}
      >
        <DrawerOverlay bg="blackAlpha.600" />
        <DrawerContent
          borderLeftRadius={{ base: "none", md: "2xl" }}
          w="full"
          maxW={{ base: "100vw", md: "980px", lg: "1180px", xl: "1280px" }}
          display="flex"
          flexDirection="column"
          h={{ base: "100%", md: "100vh" }}
          maxH={{ base: "100dvh", md: "100vh" }}
        >
          <DrawerHeader bg="#126C36" color="white" py={{ base: 1.5, md: 1.5 }} px={{ base: 3, md: 4 }} flexShrink={0}>
            <Flex align="center" justify="space-between" gap={2}>
              <HStack spacing={{ base: 2, md: 2.5 }} minW={0}>
                <FileText className="w-4 h-4 text-emerald-300 flex-shrink-0" />
                <Box minW={0}>
                  <HStack spacing={{ base: 1.5, md: 2 }} align="center" wrap="wrap">
                    <Heading size={{ base: "xs", md: "sm" }} color="white" fontWeight="800" isTruncated lineHeight="1.15">
                      {Boolean(syncedDocNum || (effectiveQuote.sapDocNum && Number(effectiveQuote.sapDocNum) > 0) || (status === "EMITIDO" && effectiveQuote.docNumber && !String(effectiveQuote.docNumber).includes("WEB") && !String(effectiveQuote.docNumber).includes("PENDIENTE")))
                        ? (effectiveQuote.docNumber && String(effectiveQuote.docNumber).startsWith("COT-") && !String(effectiveQuote.docNumber).includes("WEB")
                            ? effectiveQuote.docNumber
                            : `COT-${String(syncedDocNum || effectiveQuote.sapDocNum).padStart(6, "0")}`)
                        : (effectiveQuote.docNumber && !["COT-PENDIENTE", "COT-NUEVA"].includes(String(effectiveQuote.docNumber).toUpperCase().trim())
                            ? effectiveQuote.docNumber
                            : (effectiveQuote.id ? `COT-WEB-${String(effectiveQuote.id).padStart(6, "0")}` : "COT-PENDIENTE (Al emitir a SAP)"))}
                    </Heading>
                    {syncedDocNum && (
                      <Badge bg="emerald.900" color="emerald.100" border="1px solid" borderColor="emerald.300" fontSize="11.5px" px={1.5} py={0.5} borderRadius="md" fontWeight="900">
                        🏛️ SAP DocNum: #{syncedDocNum}
                      </Badge>
                    )}
                    {drawerLockCheck.hasActiveLock && (
                      <Badge
                        bg={drawerLockCheck.isOwnLock ? "#dcfce7" : "#fef3c7"}
                        color={drawerLockCheck.isOwnLock ? "#166534" : "#92400e"}
                        border="1.5px solid"
                        borderColor={drawerLockCheck.isOwnLock ? "#86efac" : "#fcd34d"}
                        fontSize="11.5px"
                        px={2}
                        py={0.5}
                        borderRadius="full"
                        fontWeight="900"
                        display="inline-flex"
                        alignItems="center"
                        gap={1}
                        boxShadow="xs"
                      >
                        <Lock className="w-3 h-3 flex-shrink-0" />
                        <Text as="span">
                          {drawerLockCheck.isOwnLock
                            ? "EN REVISIÓN (POR TI) 🔒"
                            : `EN REVISIÓN (${(drawerLockCheck.lockInfo?.lockedByUsername || "FACTURACIÓN").toUpperCase()}) 🔒`}
                        </Text>
                      </Badge>
                    )}
                  </HStack>
                  <Text display={{ base: "none", sm: "block" }} fontSize="11.5px" color="emerald.100" fontWeight="500" lineHeight="1.1">
                    Seguimiento Comercial y Control de Calidad
                  </Text>
                </Box>
              </HStack>
              <HStack spacing={{ base: 1.5, md: 2 }} flexShrink={0}>
                <Button
                  size="xs"
                  h={{ base: "26px", md: "24px" }}
                  px={{ base: 2, md: 2.5 }}
                  colorScheme="whatsapp"
                  bg="#25d366"
                  _hover={{ bg: "#20bd5a" }}
                  color="white"
                  leftIcon={<MessageSquare className="w-3.5 h-3.5" />}
                  onClick={() =>
                    setWhatsAppQuote({
                      ...effectiveQuote,
                      products: displayProducts,
                      totals: { ...effectiveQuote.totals, ...calcRes },
                    })
                  }
                  fontWeight="800"
                  boxShadow="xs"
                  title="Compartir por WhatsApp"
                >
                  WhatsApp
                </Button>
                <DrawerCloseButton
                  color="white"
                  position="static"
                  flexShrink={0}
                  w={{ base: "28px", md: "28px" }}
                  h={{ base: "28px", md: "28px" }}
                />
              </HStack>
            </Flex>
          </DrawerHeader>

          <DrawerBody
            p={{ base: 3, md: 4 }}
            pb={{ base: 14, md: 4 }}
            bg="slate.50"
            flex="1 1 auto"
            minH="0"
            overflowY="auto"
            overflowX="hidden"
            overscrollBehaviorY="contain"
            sx={{
              WebkitOverflowScrolling: "touch",
              touchAction: "pan-y",
              scrollbarWidth: "thin",
              "&::-webkit-scrollbar": { width: "6px" },
              "&::-webkit-scrollbar-thumb": { bg: "gray.300", borderRadius: "full" }
            }}
          >
            {/* 🔒 BANNER DE CONTROL DE CONCURRENCIA / LLAVECITA ACTIVA (SOLO LECTURA SI OTRO USUARIO LO TIENE BLOQUEADO) */}
            {drawerLockCheck.hasActiveLock && !drawerLockCheck.isOwnLock && (status === "ENVIADO" || status === "EN_PROCESO" || status === "PENDIENTE_APROBACION" || status === "PENDIENTE_FACTURACION" || status === "PENDIENTE_GERENCIA") && (
              <Box bg="#fffbeb" p={{ base: 2, md: 2 }} borderRadius="lg" border="1.5px solid #fcd34d" boxShadow="xs" mb={1.5}>
                <Flex align="center" justify="space-between" wrap="wrap" gap={2}>
                  <HStack spacing={2}>
                    <Flex w="24px" h="24px" borderRadius="full" bg="#d97706" align="center" justify="center" color="white" flexShrink={0}>
                      <Lock className="w-3.5 h-3.5" />
                    </Flex>
                    <Box>
                      <HStack spacing={1.5} align="center">
                        <Text fontSize="11px" fontWeight="900" color="#92400e" textTransform="uppercase" letterSpacing="wide">
                          🔒 Cotización en Revisión por {drawerLockCheck.lockInfo?.lockedByUsername || "Facturación"}
                        </Text>
                        <Badge colorScheme="amber" variant="solid" fontSize="11px" borderRadius="full" px={1.5}>
                          Solo Lectura
                        </Badge>
                      </HStack>
                      <Text fontSize="11.5px" color="#78350f" fontWeight="600" lineHeight="1.2">
                        Facturación está revisando esta cotización en este momento. Los botones de modificación están temporalmente deshabilitados.
                      </Text>
                    </Box>
                  </HStack>
                  {canForceUnlock && (
                    <Button
                      size="xs"
                      colorScheme="amber"
                      variant="outline"
                      leftIcon={<Unlock className="w-3.5 h-3.5" />}
                      onClick={() => {
                        forceUnlockQuote(quoteId);
                        acquireQuoteLock(quoteId, {
                          id: useAuthStore.getState().userId,
                          username: authUsername,
                          role: authRole,
                          endpoints: useAuthStore.getState().endpoints,
                          salesEmployeeCode: authSalesCode,
                          isAdmin: true
                        }, quote?.id && String(quote.id) !== String(quoteId) ? quote.id : null);
                        toast({
                          title: "🔓 Control Tomado",
                          description: "Has tomado el control exclusivo de la cotización.",
                          status: "info",
                          duration: 3000
                        });
                      }}
                      fontWeight="800"
                    >
                      Tomar Control
                    </Button>
                  )}
                </Flex>
              </Box>
            )}

            {/* PANEL DE ACCIONES SEGÚN EL ROL AUTENTICADO Y ESTADO DE LA COTIZACIÓN */}
            {(status === "OBSERVADO" || status === "EN_EDICION") ? (
              /* ── Panel de Observación (Vendedor + Administrador + Observado) ── */
              <Box bg="#fffbeb" p={{ base: 2, md: 2 }} borderRadius="lg" border="1.5px solid" borderColor="#f59e0b" boxShadow="xs" mb={1.5}>
                <VStack align="stretch" spacing={1.5}>
                  <Flex justify="space-between" align={{ base: "flex-start", sm: "center" }} wrap="wrap" gap={1.5}>
                    <HStack spacing={2}>
                      <Flex w="26px" h="26px" borderRadius="full" bg="#d97706" align="center" justify="center" color="white" flexShrink={0}>
                        <MessageSquare className="w-3.5 h-3.5 stroke-[2.5]" />
                      </Flex>
                      <Box minW={0}>
                        <Text fontSize="11px" fontWeight="900" color="#92400e" textTransform="uppercase" letterSpacing="wide" lineHeight="1.2">
                          💬 Cotización Devuelta con Observaciones
                        </Text>
                        <Text fontSize="11.5px" color="#b45309" fontWeight="600" lineHeight="1.2">
                          Evaluada por {effectiveQuote.observedBy || adminUsername || "Administrador"} • Requiere corrección y reenvío
                        </Text>
                      </Box>
                    </HStack>
                    <Badge colorScheme="orange" variant="solid" px={2} py={0.5} borderRadius="full" fontSize="11.5px">
                      OBSERVADO / EN CORRECCIÓN
                    </Badge>
                  </Flex>

                  {/* Motivo de la observación */}
                  <Box bg="white" border="1px solid" borderColor="#fcd34d" p={2} borderRadius="md">
                    <Text fontSize="11.5px" fontWeight="800" color="#92400e" textTransform="uppercase" mb={0.5}>
                      Indicación de Facturación / Administración:
                    </Text>
                    <Text fontSize="11px" fontWeight="700" color="#78350f" fontStyle="italic" overflowWrap="anywhere" lineHeight="1.25">
                      "{effectiveQuote.observationReason || effectiveQuote.rejectionReason || "Por favor revisa y corrige los datos observados antes de reenviar."}"
                    </Text>
                  </Box>

                  {!isAdminUser ? (
                    <Button
                      size={{ base: "md", md: "sm" }}
                      w={{ base: "full", sm: "auto" }}
                      alignSelf={{ base: "stretch", sm: "flex-start" }}
                      colorScheme="orange"
                      bg="#ea580c"
                      _hover={{ bg: "#c2410c" }}
                      leftIcon={<Edit3 className="w-4 h-4" />}
                      onClick={() => {
                        onClose();
                        const quoteToLoad = effectiveQuote || quote;
                        if (typeof useQuoteStore.getState().loadQuote === "function") {
                          useQuoteStore.getState().loadQuote(quoteToLoad);
                        } else if (typeof useQuoteStore.getState().setQuoteData === "function") {
                          useQuoteStore.getState().setQuoteData(quoteToLoad);
                        }
                        navigate("/newquotes");
                      }}
                      fontWeight="800"
                      boxShadow="sm"
                    >
                      ✏️ Abrir y Corregir en Formulario
                    </Button>
                  ) : (
                    <HStack justify="space-between" align="center" wrap="wrap" gap={2} pt={1}>
                      <Text fontSize="xs" color="#92400e" fontWeight="600">
                        ⏳ En espera de que el vendedor ({sellerName || "asignado"}) realice la corrección y reenvíe a validación.
                      </Text>
                      <Button
                        size="xs"
                        variant="outline"
                        colorScheme="orange"
                        borderColor="#f59e0b"
                        color="#b45309"
                        _hover={{ bg: "#fef3c7" }}
                        leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                        onClick={() => {
                          onClose();
                          const quoteToLoad = effectiveQuote || quote;
                          if (typeof useQuoteStore.getState().loadQuote === "function") {
                            useQuoteStore.getState().loadQuote(quoteToLoad);
                          } else if (typeof useQuoteStore.getState().setQuoteData === "function") {
                            useQuoteStore.getState().setQuoteData(quoteToLoad);
                          }
                          navigate("/newquotes");
                        }}
                        fontWeight="700"
                      >
                        Editar como Administrador
                      </Button>
                    </HStack>
                  )}
                </VStack>
              </Box>
            ) : activeRole === "SELLER" ? (
              status === "RECHAZADO" ? (
                /* ── Panel Unificado de Subsanación (Vendedor + Rechazo) ── */
                <Box bg="red.50" p={{ base: 2, md: 2 }} borderRadius="lg" border="1.5px solid" borderColor="red.300" boxShadow="xs" mb={1.5}>
                  <VStack align="stretch" spacing={1.5}>
                    <Flex justify="space-between" align={{ base: "flex-start", sm: "center" }} wrap="wrap" gap={1.5}>
                      <HStack spacing={2}>
                        <Flex w="26px" h="26px" borderRadius="full" bg="red.500" align="center" justify="center" color="white" flexShrink={0}>
                          <XCircle className="w-3.5 h-3.5 stroke-[2.5]" />
                        </Flex>
                        <Box minW={0}>
                          <Text fontSize="11px" fontWeight="900" color="red.900" textTransform="uppercase" letterSpacing="wide" lineHeight="1.2">
                            Cotización Rechazada por Facturación
                          </Text>
                          <Text fontSize="11.5px" color="red.800" fontWeight="600" lineHeight="1.2">
                            Evaluada por {adminUsername || "Administrador"} • Acción requerida para subsanar
                          </Text>
                        </Box>
                      </HStack>
                      <Badge colorScheme="red" variant="solid" px={2} py={0.5} borderRadius="full" fontSize="11.5px">
                        PENDIENTE DE SUBSANACIÓN
                      </Badge>
                    </Flex>

                    {/* Motivo del rechazo */}
                    <Box bg="white" border="1px solid" borderColor="red.200" p={2} borderRadius="md">
                      <Text fontSize="11.5px" fontWeight="800" color="red.700" textTransform="uppercase" mb={0.5}>
                        💬 Motivo del Rechazo:
                      </Text>
                      <Text fontSize="11px" fontWeight="700" color="red.900" fontStyle="italic" overflowWrap="anywhere" lineHeight="1.25">
                        "{effectiveQuote.rejectionReason || "No se especificó motivo de rechazo."}"
                      </Text>
                    </Box>

                    <Button
                      size="xs"
                      h="28px"
                      w={{ base: "full", sm: "auto" }}
                      alignSelf={{ base: "stretch", sm: "flex-start" }}
                      colorScheme="orange"
                      leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                      onClick={() => { setResubmitNote(""); setIsResubmitModalOpen(true); }}
                      fontWeight="800"
                      boxShadow="xs"
                    >
                      Subsanar y Reenviar a Validación
                    </Button>
                  </VStack>
                </Box>
              ) : (
                /* ── Panel estático para otros estados en modo SELLER ── */
                <Box p={{ base: 2, md: 2 }} bg="blue.50" borderRadius="lg" border="1px solid" borderColor="blue.200" mb={1.5}>
                  <HStack spacing={2}>
                    <Lock className="w-3.5 h-3.5 text-blue-700 flex-shrink-0" />
                    <Text fontSize="11.5px" color="blue.900" fontWeight="700" lineHeight="1.25">
                      🔒 Modo Vendedor ({sellerName || "Vendedor"}): Esta cotización está en proceso comercial. La evaluación está a cargo de Administración / Facturación.
                    </Text>
                  </HStack>
                </Box>
              )
            ) : status === "APROBADO" ? (
              (() => {
                const sapDoc = (isAlreadySyncedToSap && syncedDocNum) ? syncedDocNum : null;
                return (
                  <Box bg={sapDoc ? "teal.50" : "emerald.50"} p={{ base: 2, md: 2 }} borderRadius="lg" border="1.5px solid" borderColor={sapDoc ? "teal.500" : "emerald.500"} boxShadow="xs" mb={1.5}>
                    <Flex align="center" justify="space-between" wrap="wrap" gap={2}>
                      <HStack spacing={2}>
                        <Flex w="24px" h="24px" borderRadius="full" bg={sapDoc ? "teal.500" : "emerald.500"} align="center" justify="center" color="white" flexShrink={0}>
                          <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.5]" />
                        </Flex>
                        <Box>
                          <Text fontSize="11px" fontWeight="900" color={sapDoc ? "teal.900" : "emerald.900"} textTransform="uppercase" lineHeight="1.2">
                            {sapDoc ? `🔒 4. Orden de Venta SAP Registrada (DocNum: #${syncedDocNum || ""})` : "✅ 4. Orden Aprobada (Interna)"}
                          </Text>
                          <Text fontSize="11.5px" color={sapDoc ? "teal.800" : "emerald.800"} fontWeight="600" lineHeight="1.2">
                            {sapDoc
                              ? `Registrado y sincronizado oficialmente en SAP Service Layer.`
                              : `Aprobado internamente por ${adminUsername || "Administrador"}. Si fue un error o prueba, puedes anularlo o devolverlo a borrador.`}
                          </Text>
                        </Box>
                      </HStack>
                      <HStack spacing={2} wrap="wrap">
                        {!sapDoc && isAdminUser && (
                          <>
                            <Button
                              size="sm"
                              colorScheme="emerald"
                              bg="#126C36"
                              color="white"
                              _hover={{ bg: "#0e572b" }}
                              leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                              onClick={() => {
                                const docId = quote.id || quote.docNumber;
                                onUpdateStatus && onUpdateStatus(docId, "ENVIADO", `Reabierta para completar y corregir en formulario por ${adminUsername}`);
                                const quoteToLoad = { ...(effectiveQuote || quote), approvalStatus: "ENVIADO", status: "ENVIADO", state: "ENVIADO" };
                                if (typeof useQuoteStore.getState().loadQuote === "function") {
                                  useQuoteStore.getState().loadQuote(quoteToLoad);
                                } else if (typeof useQuoteStore.getState().setQuoteData === "function") {
                                  useQuoteStore.getState().setQuoteData(quoteToLoad);
                                }
                                toast({
                                  title: "✏️ Reabierta en Formulario",
                                  description: `La cotización ${docId} se abrió para completar y corregir datos.`,
                                  status: "info",
                                  duration: 4000,
                                  isClosable: true
                                });
                                onClose();
                                navigate("/newquotes");
                              }}
                              fontWeight="800"
                              borderRadius="lg"
                              boxShadow="xs"
                            >
                              ✏️ Abrir y Completar en Formulario
                            </Button>
                            <Button
                              size="sm"
                              colorScheme="orange"
                              variant="outline"
                              borderColor="orange.300"
                              bg="white"
                              color="orange.800"
                              _hover={{ bg: "orange.50" }}
                              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                              onClick={() => {
                                const docId = quote.id || quote.docNumber;
                                onUpdateStatus && onUpdateStatus(docId, "ENVIADO", `Devuelta a cola de validación por ${adminUsername}`);
                                toast({
                                  title: "🔄 Devuelta a Validación",
                                  description: `La cotización ${docId} volvió a la pestaña de pendientes de validación comercial.`,
                                  status: "info",
                                  duration: 4000,
                                  isClosable: true
                                });
                                onClose();
                              }}
                              fontWeight="800"
                              borderRadius="lg"
                            >
                              Devolver a Validación
                            </Button>
                            <Button
                              size="sm"
                              colorScheme="red"
                              variant="outline"
                              borderColor="red.300"
                              bg="white"
                              color="red.700"
                              _hover={{ bg: "red.50" }}
                              leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                              onClick={() => {
                                const docId = quote.id || quote.docNumber;
                                // Si no tiene sapDocNum, es safe hacer hard delete (nunca llegó a SAP)
                                if (onDeleteQuote) {
                                  onDeleteQuote(docId, "APROBADO");
                                } else {
                                  onUpdateStatus && onUpdateStatus(docId, "ANULADO", `Anulada por ${adminUsername}`);
                                }
                                toast({
                                  title: "🗑️ Cotización Eliminada de BD",
                                  description: `La cotización ${quote.docNumber || docId} fue eliminada permanentemente (no estaba en SAP).`,
                                  status: "error",
                                  duration: 4000,
                                  isClosable: true
                                });
                                onClose();
                              }}
                              fontWeight="800"
                              borderRadius="lg"
                            >
                              Eliminar de BD
                            </Button>
                          </>
                        )}
                        <Badge
                          colorScheme={(status === "COMPLETADO" || status === "FACTURADO") ? "blue" : (status === "CERRADO" ? "orange" : (sapDoc ? "teal" : "green"))}
                          variant="solid"
                          px={3}
                          py={1}
                          borderRadius="full"
                          fontSize="xs"
                          display="inline-flex"
                          alignItems="center"
                          gap={1.5}
                        >
                          {(status === "COMPLETADO" || status === "FACTURADO") ? (
                            <>
                              <Receipt className="w-3.5 h-3.5" />
                              <Text as="span">FACTURADO EN SAP</Text>
                            </>
                          ) : status === "CERRADO" ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <Text as="span">CERRADO EN SAP (SIN FACTURA)</Text>
                            </>
                          ) : (
                            sapDoc ? "ORDEN DE VENTA EMITIDA EN SAP" : "ORDEN APROBADA"
                          )}
                        </Badge>
                      </HStack>
                    </Flex>
                  </Box>
                );
              })()
            ) : status === "RECHAZADO" ? (
              <Box bg="red.50" p={{ base: 2, md: 2 }} borderRadius="lg" border="1.5px solid" borderColor="red.500" boxShadow="xs" mb={1.5}>
                <Flex align="center" justify="space-between" wrap="wrap" gap={2}>
                  <HStack spacing={2}>
                    <Flex w="24px" h="24px" borderRadius="full" bg="red.500" align="center" justify="center" color="white" flexShrink={0}>
                      <XCircle className="w-3.5 h-3.5 stroke-[2.5]" />
                    </Flex>
                    <Box>
                      <Text fontSize="11px" fontWeight="900" color="red.900" textTransform="uppercase" lineHeight="1.2">
                        ❌ Cotización Rechazada
                      </Text>
                      <Text fontSize="11.5px" color="red.800" fontWeight="600" lineHeight="1.2">
                        Motivo: "{effectiveQuote.rejectionReason || "No cumple con las políticas comerciales."}"
                      </Text>
                    </Box>
                  </HStack>
                  <Badge colorScheme="red" variant="solid" px={2} py={0.5} borderRadius="full" fontSize="11.5px">
                    CONCLUIDO (RECHAZADO)
                  </Badge>
                </Flex>
              </Box>
            ) : status === "APROBADO_COMERCIAL" ? (
              <Box bg="amber.50" p={{ base: 2, md: 2 }} borderRadius="lg" border="1.5px solid" borderColor="amber.300" mb={1.5}>
                <HStack spacing={2}>
                  <Flex w="24px" h="24px" borderRadius="full" bg="amber.500" align="center" justify="center" color="white" flexShrink={0}>
                    <Clock className="w-3.5 h-3.5" />
                  </Flex>
                  <Box>
                    <Text fontSize="11px" fontWeight="900" color="amber.900" textTransform="uppercase" lineHeight="1.2">
                      📢 Aprobación Comercial Completada
                    </Text>
                    <Text fontSize="11.5px" color="amber.800" fontWeight="600" lineHeight="1.2">
                      Esperando que el vendedor ({sellerName}) complete la información de pago (depósito) y despacho.
                    </Text>
                  </Box>
                </HStack>
              </Box>
            ) : (!status || ["GENERADO", "BORRADOR", "DRAFT", "draft", "AUTOGUARDADO"].includes(status)) ? (
              <Box
                bg={isDraftEditedByOther ? "#fff7ed" : "#eff6ff"}
                p={{ base: 2, md: 2 }}
                borderRadius="lg"
                border="1.5px solid"
                borderColor={isDraftEditedByOther ? "#fdba74" : "#bfdbfe"}
                boxShadow="xs"
                mb={1.5}
              >
                <Flex direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} justify="space-between" gap={2}>
                  <HStack spacing={2} align="center" flex="1" minW="0">
                    <Flex w="24px" h="24px" borderRadius="full" bg={isDraftEditedByOther ? "#ea580c" : "#2563eb"} align="center" justify="center" color="white" flexShrink={0}>
                      <Edit3 className="w-3.5 h-3.5 stroke-[2.5]" />
                    </Flex>
                    <Box flex="1" minW="0">
                      <Text fontSize="11px" fontWeight="900" color={isDraftEditedByOther ? "#9a3412" : "#1e3a8a"} textTransform="uppercase" letterSpacing="wide" lineHeight="1.2">
                        {isDraftEditedByOther
                          ? `✍️ Borrador en edición activa por ${draftEditLockCheck.lockInfo?.lockedByUsername || "otro usuario"}`
                          : (String(status).toUpperCase() === "AUTOGUARDADO"
                              ? "⏳ Autoguardado"
                              : "📝 Cotización en Modo Borrador")}
                      </Text>
                      <Text fontSize="11.5px" color={isDraftEditedByOther ? "#7c2d12" : "#1e40af"} fontWeight="600" lineHeight="1.2">
                        {isDraftEditedByOther
                          ? "Vista en solo lectura para evitar cruces de datos mientras el usuario termina de editar."
                          : (String(status).toUpperCase() === "AUTOGUARDADO"
                              ? "Solo tú ves este autoguardado hasta que pulses 'Guardar como Borrador' o 'Enviar'."
                              : "Este documento es un borrador interno y aún no ha sido enviado a validación comercial.")}
                      </Text>
                    </Box>
                  </HStack>
                  {isDraftEditedByOther ? (
                    canForceUnlock && (
                      <Button
                        size="xs"
                        h="26px"
                        colorScheme="orange"
                        bg="#ea580c"
                        _hover={{ bg: "#c2410c" }}
                        leftIcon={<Edit3 className="w-3 h-3" />}
                        flexShrink={0}
                        whiteSpace="nowrap"
                        alignSelf={{ base: "stretch", md: "center" }}
                        onClick={() => {
                          const quoteToLoad = effectiveQuote || quote;
                          takeoverDraftEditLock({
                            quoteId: quoteToLoad?.id || quoteId,
                            docNumber: quoteToLoad?.docNumber || quoteId,
                            user: {
                              id: authUserId,
                              username: authUsername || "Administrador",
                              role: authRole,
                              endpoints: useAuthStore.getState().endpoints,
                              salesEmployeeCode: authSalesCode,
                            },
                          });
                          onClose();
                          if (typeof useQuoteStore.getState().loadQuote === "function") {
                            useQuoteStore.getState().loadQuote(quoteToLoad);
                          } else if (typeof useQuoteStore.getState().setQuoteData === "function") {
                            useQuoteStore.getState().setQuoteData(quoteToLoad);
                          }
                          sessionStorage.removeItem("admin_force_edit");
                          navigate("/newquotes");
                        }}
                        fontWeight="800"
                        borderRadius="md"
                        px={2.5}
                      >
                        Tomar Control y Editar
                      </Button>
                    )
                  ) : (
                    <Button
                      size="xs"
                      h="26px"
                      colorScheme="blue"
                      bg="#2563eb"
                      _hover={{ bg: "#1d4ed8" }}
                      leftIcon={<Edit3 className="w-3 h-3" />}
                      flexShrink={0}
                      whiteSpace="nowrap"
                      alignSelf={{ base: "stretch", md: "center" }}
                      onClick={() => {
                        onClose();
                        const quoteToLoad = effectiveQuote || quote;
                        if (typeof useQuoteStore.getState().loadQuote === "function") {
                          useQuoteStore.getState().loadQuote(quoteToLoad);
                        } else if (typeof useQuoteStore.getState().setQuoteData === "function") {
                          useQuoteStore.getState().setQuoteData(quoteToLoad);
                        }
                        sessionStorage.removeItem("admin_force_edit");
                        navigate("/newquotes");
                      }}
                      fontWeight="800"
                      borderRadius="md"
                      px={2.5}
                    >
                      Abrir y Editar en Formulario
                    </Button>
                  )}
                </Flex>
              </Box>
            ) : (status === "PENDIENTE_GERENCIA" && isAdminUser) ? (
              <Box bg="#faf5ff" p={{ base: 2.5, md: 3 }} px={{ base: 3, md: 3.5 }} borderRadius="lg" border="1.5px solid" borderColor="#c084fc" boxShadow="xs" mb={2.5}>
                <Flex direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} justify="space-between" gap={{ base: 2, md: 3 }}>
                  <HStack spacing={2.5} align="center" flex="1" minW="0">
                    <Flex w="30px" h="30px" borderRadius="full" bg="#7e22ce" align="center" justify="center" color="white" flexShrink={0}>
                      <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
                    </Flex>
                    <Box flex="1" minW="0">
                      <Text fontSize={{ base: "12px", md: "13px" }} fontWeight="900" color="#581c87" textTransform="uppercase" letterSpacing="wide" lineHeight="1.25">
                        👑 Transferencia Gratuita — Pendiente Aprobación Gerencia (Juan)
                      </Text>
                      <Text fontSize="11.5px" color="#6b21a8" fontWeight="600" lineHeight="1.3" mt={0.5}>
                        {canApproveTaxOnlySap
                          ? `Pre-aprobada por Facturación${preApprovedByFacturacion ? ` (${preApprovedByFacturacion})` : ""}. Lista para tu aprobación y emisión final a SAP B1.`
                          : `Validada por Facturación${preApprovedByFacturacion ? ` (${preApprovedByFacturacion})` : ""}. Esperando que Juan / Gerencia apruebe y emita a SAP B1.`}
                      </Text>
                    </Box>
                  </HStack>
                  {canApproveTaxOnlySap && (
                    <Grid templateColumns={{ base: "1fr 1fr", md: "auto auto" }} gap={2} flexShrink={0} alignSelf={{ base: "stretch", md: "center" }}>
                      <Button
                        size="sm"
                        colorScheme="orange"
                        bg="#ea580c"
                        _hover={{ bg: "#c2410c" }}
                        leftIcon={<MessageSquare className="w-3.5 h-3.5 md:w-4 md:h-4" />}
                        whiteSpace="nowrap"
                        isDisabled={isDrawerLockedByOther}
                        onClick={() => setIsObserveModalOpen(true)}
                        fontWeight="800"
                        fontSize={{ base: "11px", md: "12.5px" }}
                        borderRadius="lg"
                        px={{ base: 2.5, md: 3.5 }}
                        h={{ base: "32px", md: "36px" }}
                        boxShadow="xs"
                      >
                        <Text as="span" display={{ base: "inline", sm: "none" }}>Devolver</Text>
                        <Text as="span" display={{ base: "none", sm: "inline" }}>💬 Devolver con Observación</Text>
                      </Button>
                      <Button
                        size="sm"
                        colorScheme="purple"
                        bg="#7e22ce"
                        _hover={{ bg: "#6b21a8" }}
                        leftIcon={<Edit3 className="w-3.5 h-3.5 md:w-4 md:h-4" />}
                        whiteSpace="nowrap"
                        isDisabled={isDrawerLockedByOther}
                        onClick={() => {
                          onClose();
                          const quoteToLoad = effectiveQuote || quote;
                          if (typeof useQuoteStore.getState().loadQuote === "function") {
                            useQuoteStore.getState().loadQuote(quoteToLoad);
                          } else if (typeof useQuoteStore.getState().setQuoteData === "function") {
                            useQuoteStore.getState().setQuoteData(quoteToLoad);
                          }
                          sessionStorage.removeItem("admin_force_edit");
                          navigate("/newquotes");
                        }}
                        fontWeight="900"
                        fontSize={{ base: "11px", md: "12.5px" }}
                        borderRadius="lg"
                        px={{ base: 2.5, md: 4 }}
                        h={{ base: "32px", md: "36px" }}
                        boxShadow="xs"
                      >
                        <Text as="span" display={{ base: "inline", sm: "none" }}>Revisar Form.</Text>
                        <Text as="span" display={{ base: "none", sm: "inline" }}>✏️ Revisar Formulario</Text>
                      </Button>
                    </Grid>
                  )}
                </Flex>
              </Box>
            ) : ((status === "ENVIADO" || status === "EN_PROCESO" || status === "PENDIENTE_APROBACION" || status === "PENDIENTE_FACTURACION") && isAdminUser) ? (
              <Box bg="#f0fdf4" p={{ base: 2.5, md: 3 }} px={{ base: 3, md: 3.5 }} borderRadius="lg" border="1.5px solid" borderColor="#86efac" boxShadow="xs" mb={2.5}>
                <Flex direction={{ base: "column", md: "row" }} align={{ base: "stretch", md: "center" }} justify="space-between" gap={{ base: 2, md: 3 }}>
                  <HStack spacing={2.5} align="center" flex="1" minW="0">
                    <Flex w="30px" h="30px" borderRadius="full" bg="#16a34a" align="center" justify="center" color="white" flexShrink={0}>
                      <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
                    </Flex>
                    <Box flex="1" minW="0">
                      <Flex align="center" gap={2} wrap="wrap">
                        <Text fontSize={{ base: "12px", md: "13px" }} fontWeight="900" color="#166534" textTransform="uppercase" letterSpacing="wide" lineHeight="1.25">
                          🔍 Verificación Comercial y Control de Calidad
                        </Text>
                        {drawerLockCheck.hasActiveLock && (
                          <Badge
                            bg={drawerLockCheck.isOwnLock ? "#dcfce7" : "#fef3c7"}
                            color={drawerLockCheck.isOwnLock ? "#166534" : "#92400e"}
                            border="1px solid"
                            borderColor={drawerLockCheck.isOwnLock ? "#86efac" : "#fcd34d"}
                            fontSize="11.5px"
                            px={2}
                            py={0.5}
                            borderRadius="md"
                            fontWeight="800"
                            display="inline-flex"
                            alignItems="center"
                            gap={1}
                            maxW="full"
                            whiteSpace="normal"
                            wordBreak="break-word"
                            lineHeight="1.2"
                          >
                            <Lock className="w-3 h-3 flex-shrink-0" />
                            <Text as="span" whiteSpace="normal" wordBreak="break-word">
                              {drawerLockCheck.isOwnLock
                                ? "Candado activo de revisión"
                                : `En revisión por ${drawerLockCheck.lockInfo?.lockedByUsername} (${drawerLockCheck.lockInfo?.lockedByProfile || "Facturación"})`}
                            </Text>
                          </Badge>
                        )}
                      </Flex>
                      <Text fontSize="11.5px" color="gray.600" fontWeight="500" lineHeight="1.3" mt={0.5} noOfLines={1}>
                        {status === "PENDIENTE_FACTURACION"
                          ? `Valida el voucher y depósito de ${sellerName} antes de emitir en SAP.`
                          : `Enviada por ${sellerName} · Revisa, aprueba o devuelve con observación.`}
                      </Text>
                    </Box>
                  </HStack>
                  <Grid templateColumns={{ base: "1fr 1fr", md: "auto auto" }} gap={2} flexShrink={0} alignSelf={{ base: "stretch", md: "center" }}>
                    <Button
                      size="sm"
                      colorScheme="orange"
                      bg="#ea580c"
                      _hover={{ bg: "#c2410c" }}
                      leftIcon={<MessageSquare className="w-3.5 h-3.5 md:w-4 md:h-4" />}
                      whiteSpace="nowrap"
                      isDisabled={isDrawerLockedByOther}
                      title={isDrawerLockedByOther ? `Bloqueado: En revisión activa por ${drawerLockCheck.lockInfo?.lockedByUsername}` : ""}
                      onClick={() => setIsObserveModalOpen(true)}
                      fontWeight="800"
                      fontSize={{ base: "11px", md: "12.5px" }}
                      borderRadius="lg"
                      px={{ base: 2.5, md: 3.5 }}
                      h={{ base: "32px", md: "36px" }}
                      boxShadow="xs"
                    >
                      <Text as="span" display={{ base: "inline", sm: "none" }}>Devolver</Text>
                      <Text as="span" display={{ base: "none", sm: "inline" }}>💬 Devolver con Observación</Text>
                    </Button>
                    <Button
                      size="sm"
                      colorScheme="teal"
                      bg="#0f766e"
                      _hover={{ bg: "#115e59" }}
                      leftIcon={<Edit3 className="w-3.5 h-3.5 md:w-4 md:h-4" />}
                      whiteSpace="nowrap"
                      isDisabled={isDrawerLockedByOther}
                      title={isDrawerLockedByOther ? `Bloqueado: En revisión activa por ${drawerLockCheck.lockInfo?.lockedByUsername}` : ""}
                      onClick={() => {
                        onClose();
                        const quoteToLoad = effectiveQuote || quote;
                        if (typeof useQuoteStore.getState().loadQuote === "function") {
                          useQuoteStore.getState().loadQuote(quoteToLoad);
                        } else if (typeof useQuoteStore.getState().setQuoteData === "function") {
                          useQuoteStore.getState().setQuoteData(quoteToLoad);
                        }
                        sessionStorage.removeItem("admin_force_edit");
                        navigate("/newquotes");
                      }}
                      fontWeight="900"
                      fontSize={{ base: "11px", md: "12.5px" }}
                      borderRadius="lg"
                      px={{ base: 2.5, md: 4 }}
                      h={{ base: "32px", md: "36px" }}
                      boxShadow="xs"
                    >
                      <Text as="span" display={{ base: "inline", sm: "none" }}>Revisar Form.</Text>
                      <Text as="span" display={{ base: "none", sm: "inline" }}>✏️ Revisar Formulario</Text>
                    </Button>
                  </Grid>
                </Flex>
              </Box>
            ) : (status === "EMITIDO" || status === "EMITIDO_SAP" || isAlreadySyncedToSap) ? (
              <Box bg="teal.50" p={{ base: 1.5, md: 1.5 }} px={{ base: 2, md: 2.5 }} borderRadius="lg" border="1.5px solid" borderColor="teal.500" boxShadow="xs" mb={1.5}>
                <Flex align="center" justify="space-between" wrap="wrap" gap={2}>
                  <HStack spacing={2} flex="1" minW="0">
                    <Flex w="24px" h="24px" borderRadius="full" bg="teal.500" align="center" justify="center" color="white" flexShrink={0}>
                      <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.5]" />
                    </Flex>
                    <Box minW="0">
                      <Text fontSize="11.5px" fontWeight="900" color="teal.900" textTransform="uppercase" lineHeight="1.2">
                        🔒 4. Oferta / Pedido SAP Registrado{syncedDocNum ? ` (DocNum: #${syncedDocNum})` : ""}
                      </Text>
                      <Text fontSize="11.5px" color="teal.800" fontWeight="600" lineHeight="1.2">
                        Registrado y sincronizado oficialmente en SAP Service Layer.
                      </Text>
                    </Box>
                  </HStack>
                  <Badge colorScheme="teal" variant="solid" px={2} py={0.5} borderRadius="full" fontSize="11.5px">
                    EMITIDO EN SAP
                  </Badge>
                </Flex>
              </Box>
            ) : null}

            {/* FICHA TÉCNICA RÁPIDA (Optimizada para Celular y PC) */}
            <Grid
              templateColumns={{ base: "repeat(2, 1fr)", md: "repeat(4, 1fr)" }}
              gap={{ base: 2, md: 3 }}
              mb={2.5}
              bg="white"
              py={{ base: 2, md: 2.5 }}
              px={{ base: 3, md: 4 }}
              borderRadius="lg"
              border="1.5px solid"
              borderColor="gray.200"
              boxShadow="xs"
            >
              <GridItem colSpan={{ base: 2, md: 1 }} minW={0}>
                <Text fontSize="11.5px" fontWeight="700" color="gray.500" textTransform="uppercase" lineHeight="1.2">Razón Social</Text>
                <Text fontSize="13.5px" fontWeight="900" color="gray.900" isTruncated lineHeight="1.3" title={clientName}>
                  {clientName}
                </Text>
              </GridItem>
              <GridItem minW={0}>
                <Text fontSize="11.5px" fontWeight="700" color="gray.500" textTransform="uppercase" lineHeight="1.2">RUC / Documento</Text>
                <Text fontSize="13.5px" fontWeight="800" color="gray.800" fontFamily="mono" isTruncated lineHeight="1.3">
                  {clientRuc}
                </Text>
              </GridItem>
              <GridItem minW={0}>
                <Text fontSize="11.5px" fontWeight="700" color="gray.500" textTransform="uppercase" lineHeight="1.2">Vendedor Asignado</Text>
                <Text fontSize="13.5px" fontWeight="800" color="gray.800" isTruncated lineHeight="1.3">
                  {sellerName}
                </Text>
              </GridItem>
              <GridItem colSpan={{ base: 2, md: 1 }} minW={0}>
                <Text fontSize="11.5px" fontWeight="700" color="gray.500" textTransform="uppercase" lineHeight="1.2">Fecha Registro</Text>
                <Text fontSize="13.5px" fontWeight="800" color="gray.800" isTruncated lineHeight="1.3">
                  {formatDateDisplay(effectiveQuote.docDate, effectiveQuote.createdAt || createdIso)}
                </Text>
              </GridItem>
            </Grid>

            {/* SECCIÓN 📍 RUTA / SEGUIMIENTO DE LA COTIZACIÓN (CON COLORES VIBRANTES EN VIVO) */}
            <Box bg="white" p={{ base: 2, md: 2 }} borderRadius="lg" border="1.5px solid" borderColor="gray.200" boxShadow="xs" mb={1.5} overflow="hidden">
              <Flex
                justify="space-between"
                align="center"
                mb={{ base: isRouteExpandedMobile ? 1 : 0, md: 1 }}
                wrap="wrap"
                gap={1.5}
              >
                <HStack spacing={2} wrap="wrap">
                  <Text fontSize={{ base: "12px", md: "13px" }} fontWeight="900" color="gray.900" textTransform="uppercase" letterSpacing="wider">
                    📍 Ruta / Seguimiento
                  </Text>
                  <Badge colorScheme={status === "RECHAZADO" ? "red" : "green"} variant="solid" fontSize="11.5px" px={2} py={0.5} borderRadius="full">
                    Tiempo Real
                  </Badge>
                </HStack>
                <HStack spacing={2} fontSize={{ base: "11px", md: "12.5px" }}>
                  <Text display={{ base: "none", sm: "inline" }} color="gray.600" fontWeight="700">Ciclo Total:</Text>
                  <Badge colorScheme={status === "RECHAZADO" ? "red" : "blue"} fontSize={{ base: "11.5px", md: "11.5px" }} px={2.5} py={0.5} borderRadius="full" fontWeight="800">
                    {totalCiclo}
                  </Badge>
                  <Badge bg={status === "RECHAZADO" ? "red.600" : isFinalApproved ? "emerald.700" : isInReview ? "blue.600" : "gray.600"} color="white" fontSize={{ base: "11.5px", md: "11.5px" }} px={2.5} py={0.5} borderRadius="full" fontWeight="900">
                    {isFinalDone ? "100%" : isInReview ? "66%" : "33%"}
                  </Badge>
                  <Button
                    display={{ base: "inline-flex", md: "none" }}
                    size="xs"
                    variant="ghost"
                    colorScheme="teal"
                    h="24px"
                    px={2}
                    fontSize="11.5px"
                    fontWeight="800"
                    onClick={() => setIsRouteExpandedMobile((prev) => !prev)}
                  >
                    {isRouteExpandedMobile ? "Ocultar ▲" : "Ver pasos ▼"}
                  </Button>
                </HStack>
              </Flex>

              {/* VISTA MÓVIL: LÍNEA DE TIEMPO VERTICAL COMPACTA Y COLAPSABLE */}
              <Box display={{ base: isRouteExpandedMobile ? "block" : "none", md: "none" }} py={1} px={0.5}>
                <VStack align="stretch" spacing={2} position="relative" pl={1.5}>
                  <Box position="absolute" top="15px" bottom="25px" left="17px" w="3px" bg="gray.200" borderRadius="full" zIndex={0} />

                  {/* Paso 1: Cotizado */}
                  <Flex align="start" gap={3} zIndex={1} position="relative">
                    <Flex w="30px" h="30px" borderRadius="full" bg="#059669" align="center" justify="center" color="white" boxShadow="0 2px 11px rgba(5,150,105,0.4)" flexShrink={0}>
                      <Check className="w-4 h-4 stroke-[3]" />
                    </Flex>
                    <Box bg="emerald.50" p={2.5} borderRadius="xl" border="1.5px solid" borderColor="emerald.300" flex="1">
                      <Flex justify="space-between" align="center">
                        <Text fontSize="11px" fontWeight="900" color="emerald.900">1. COTIZADO</Text>
                        <Badge colorScheme="green" variant="solid" fontSize="11px">{stepCotizado.time}</Badge>
                      </Flex>
                      <Text fontSize="11.5px" color="emerald.800" mt={0.5} fontWeight="600">Documento registrado por {sellerName}</Text>
                    </Box>
                  </Flex>

                  {dur1To2 !== "—" && (
                    <Text fontSize="11px" fontWeight="800" color="gray.500" pl={9} my={-1}>
                      ⏱️ {dur1To2}
                    </Text>
                  )}

                  {/* Paso 2: Solicitud */}
                  <Flex align="start" gap={3} zIndex={1} position="relative">
                    <Flex
                      w="30px"
                      h="30px"
                      borderRadius="full"
                      bg={isSolSent ? "#059669" : "#e2e8f0"}
                      align="center"
                      justify="center"
                      color={isSolSent ? "white" : "#64748b"}
                      boxShadow={isSolSent ? "0 2px 11px rgba(5,150,105,0.4)" : "none"}
                      flexShrink={0}
                    >
                      {isSolSent ? <Check className="w-4 h-4 stroke-[3]" /> : <Circle className="w-3.5 h-3.5" />}
                    </Flex>
                    <Box bg={isSolSent ? "emerald.50" : "white"} p={2.5} borderRadius="xl" border="1.5px solid" borderColor={isSolSent ? "emerald.300" : "gray.200"} flex="1">
                      <Flex justify="space-between" align="center">
                        <Text fontSize="11px" fontWeight="900" color={isSolSent ? "emerald.900" : "gray.500"}>2. SOLICITUD ENVIADA</Text>
                        <Badge colorScheme={isSolSent ? "green" : "gray"} variant="solid" fontSize="11px">{stepSolicitud.time}</Badge>
                      </Flex>
                      <Text fontSize="11.5px" color="gray.600" mt={0.5}>Enviada a Facturación para control</Text>
                    </Box>
                  </Flex>

                  {dur2To3 !== "—" && (
                    <Text fontSize="11px" fontWeight="800" color="gray.500" pl={9} my={-1}>
                      ⏱️ {dur2To3}
                    </Text>
                  )}

                  {/* Paso 3: Revisión */}
                  <Flex align="start" gap={3} zIndex={1} position="relative">
                    <Flex
                      w="30px"
                      h="30px"
                      borderRadius="full"
                      bg={isFinalDone ? (isFinalRejected ? "#dc2626" : isObserved ? "#d97706" : "#059669") : (isInReview ? "#2563eb" : "#e2e8f0")}
                      align="center"
                      justify="center"
                      color="white"
                      boxShadow={isInReview ? "0 0 0 4px rgba(37,99,235,0.3)" : isObserved ? "0 2px 11px rgba(217,119,6,0.4)" : (isFinalDone ? "0 2px 11px rgba(5,150,105,0.4)" : "none")}
                      flexShrink={0}
                    >
                      {isFinalDone ? (
                        isFinalRejected ? <XCircle className="w-4 h-4 stroke-[3]" /> : isObserved ? <MessageSquare className="w-4 h-4 stroke-[2.5]" /> : <Check className="w-4 h-4 stroke-[3]" />
                      ) : isInReview ? (
                        <Clock className="w-4 h-4 stroke-[2.5]" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-gray-400" />
                      )}
                    </Flex>
                    <Box
                      bg={isFinalDone ? (isFinalRejected ? "red.50" : isObserved ? "amber.50" : "emerald.50") : (isInReview ? "blue.50" : "white")}
                      p={2.5}
                      borderRadius="xl"
                      border="1.5px solid"
                      borderColor={isFinalDone ? (isFinalRejected ? "red.300" : isObserved ? "amber.300" : "emerald.300") : (isInReview ? "blue.300" : "gray.200")}
                      flex="1"
                    >
                      <Flex justify="space-between" align="center">
                        <Text fontSize="11px" fontWeight="900" color={isFinalDone ? (isFinalRejected ? "red.900" : isObserved ? "amber.900" : "emerald.900") : (isInReview ? "blue.900" : "gray.500")}>
                          3. {isObserved ? "OBSERVADO" : "EN REVISIÓN"}
                        </Text>
                        <Badge colorScheme={isFinalDone ? (isFinalRejected ? "red" : isObserved ? "orange" : "green") : (isInReview ? "blue" : "gray")} variant="solid" fontSize="11px">
                          {stepRevision.time}
                        </Badge>
                      </Flex>
                      <Text fontSize="11.5px" color="gray.600" mt={0.5}>
                        {isObserved ? "Devuelto con observaciones al vendedor" : "Evaluación por Asesora de Facturación"}
                      </Text>
                    </Box>
                  </Flex>

                  {dur3To4 !== "—" && (
                    <Text fontSize="11px" fontWeight="800" color="gray.500" pl={9} my={-1}>
                      ⏱️ {dur3To4}
                    </Text>
                  )}

                  {/* Paso 4: Final */}
                  <Flex align="start" gap={3} zIndex={1} position="relative">
                    <Flex
                      w="30px"
                      h="30px"
                      borderRadius="full"
                      bg={isFinalApproved ? "#059669" : isObserved ? "#d97706" : isFinalRejected ? "#dc2626" : "#e2e8f0"}
                      align="center"
                      justify="center"
                      color="white"
                      boxShadow={isFinalApproved ? "0 2px 11px rgba(5,150,105,0.4)" : isObserved ? "0 2px 11px rgba(217,119,6,0.4)" : (isFinalRejected ? "0 2px 11px rgba(220,38,38,0.4)" : "none")}
                      flexShrink={0}
                    >
                      {isFinalApproved ? (
                        <Check className="w-4 h-4 stroke-[3]" />
                      ) : isObserved ? (
                        <MessageSquare className="w-4 h-4 stroke-[2.5]" />
                      ) : isFinalRejected ? (
                        <XCircle className="w-4 h-4 stroke-[3]" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-gray-400" />
                      )}
                    </Flex>
                    <Box
                      bg={isFinalApproved ? "emerald.50" : isObserved ? "amber.50" : isFinalRejected ? "red.50" : "white"}
                      p={2.5}
                      borderRadius="xl"
                      border="1.5px solid"
                      borderColor={isFinalApproved ? "emerald.300" : isObserved ? "amber.300" : isFinalRejected ? "red.300" : "gray.200"}
                      flex="1"
                    >
                      <Flex justify="space-between" align="center">
                        <Text fontSize="11px" fontWeight="900" color={isFinalApproved ? "emerald.900" : isObserved ? "amber.900" : isFinalRejected ? "red.900" : "gray.500"}>
                          4. RESULTADO: {isFinalApproved ? "APROBADO" : isObserved ? "OBSERVADO" : isFinalRejected ? "RECHAZADO" : "PENDIENTE"}
                        </Text>
                        <Badge colorScheme={isFinalApproved ? "green" : isObserved ? "orange" : isFinalRejected ? "red" : "gray"} variant="solid" fontSize="11px">
                          {stepFinal.time}
                        </Badge>
                      </Flex>
                      <Text fontSize="11.5px" color="gray.600" mt={0.5}>
                        {isFinalApproved ? "Cotización lista para emitir en SAP" : isObserved ? "Documento devuelto para corrección" : isFinalRejected ? "Documento rechazado" : "Esperando resolución final"}
                      </Text>
                    </Box>
                  </Flex>
                </VStack>
              </Box>

              {/* VISTA ESCRITORIO (PC): LÍNEA HORIZONTAL CON ALTO CONTRASTE COMPACTA */}
              <Box display={{ base: "none", md: "block" }} w="full" maxW="100%" overflow="hidden">
                <Box position="relative" py={1} px={3} bg="#f8fafc" borderRadius="md" border="1px solid" borderColor="#e2e8f0" w="full">
                  {/* Línea base gris de fondo: 4px(py) + 12px(label) + 2px(spacing) + 11px(half 22px) - 1px = 28px */}
                  <Box position="absolute" top="28px" left="56px" right="56px" h="2px" bg="#e2e8f0" borderRadius="full" zIndex={0} />
                  
                  {/* Línea de progreso con color dinámico */}
                  <Box
                    position="absolute"
                    top="28px"
                    left="56px"
                    h="2px"
                    bg={isFinalRejected ? "#dc2626" : isObserved ? "#d97706" : isFinalApproved ? "#059669" : isInReview ? "#2563eb" : "#059669"}
                    borderRadius="full"
                    zIndex={0}
                    transition="all 0.5s ease"
                    style={{
                      width: (!isSolSent) ? "0%" : (!isInReview && !isFinalDone) ? "33%" : (isInReview) ? "66%" : "100%"
                    }}
                  />

                  <Flex justify="space-between" align="flex-start" position="relative" zIndex={1} w="full">
                    {/* Paso 1: COTIZADO */}
                    <VStack spacing={0.5} align="center" minW="0" flex="1">
                      <Text fontSize="11px" lineHeight="12px" fontWeight="900" color="#065f46" isTruncated>COTIZADO</Text>
                      <Flex w="22px" h="22px" borderRadius="full" bg="#059669" align="center" justify="center" color="white" boxShadow="0 1px 4px rgba(5,150,105,0.35)">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </Flex>
                      <Badge colorScheme="green" variant="solid" fontSize="11px" lineHeight="12px" borderRadius="full" px={1.5} py={0}>
                        {stepCotizado.time}
                      </Badge>
                    </VStack>

                    {/* Tiempo 1 a 2 */}
                    <Flex align="center" justify="center" h="44px">
                      <Badge variant="solid" bg="white" color="#065f46" border="1px solid #a7f3d0" fontSize="11px" px={1.5} py={0} borderRadius="full" boxShadow="xs" fontWeight="800">
                        {dur1To2 !== "—" ? `⏱️ ${dur1To2}` : "—"}
                      </Badge>
                    </Flex>

                    {/* Paso 2: SOLICITUD */}
                    <VStack spacing={0.5} align="center" minW="0" flex="1">
                      <Text fontSize="11px" lineHeight="12px" fontWeight="900" color={isSolSent ? "#065f46" : "#64748b"} isTruncated>SOLICITUD</Text>
                      <Flex
                        w="22px"
                        h="22px"
                        borderRadius="full"
                        bg={isSolSent ? "#059669" : "#e2e8f0"}
                        align="center"
                        justify="center"
                        color={isSolSent ? "white" : "#64748b"}
                        boxShadow={isSolSent ? "0 1px 4px rgba(5,150,105,0.35)" : "none"}
                        border={isSolSent ? "none" : "1.5px solid #cbd5e1"}
                      >
                        {isSolSent ? <Check className="w-3 h-3 stroke-[3]" /> : <Circle className="w-3 h-3" />}
                      </Flex>
                      <Badge colorScheme={isSolSent ? "green" : "gray"} variant={isSolSent ? "solid" : "subtle"} fontSize="11px" lineHeight="12px" borderRadius="full" px={1.5} py={0}>
                        {stepSolicitud.time}
                      </Badge>
                    </VStack>

                    {/* Tiempo 2 a 3 */}
                    <Flex align="center" justify="center" h="44px">
                      <Badge variant="solid" bg="white" color={isObserved ? "#b45309" : isInReview ? "#1e40af" : "#065f46"} border={isObserved ? "1px solid #fcd34d" : isInReview ? "1px solid #93c5fd" : "1px solid #a7f3d0"} fontSize="11px" px={1.5} py={0} borderRadius="full" boxShadow="xs" fontWeight="800">
                        {dur2To3 !== "—" ? `⏱️ ${dur2To3}` : (isInReview ? "En Proceso" : isObserved ? "Observado" : "—")}
                      </Badge>
                    </Flex>

                    {/* Paso 3: REVISIÓN */}
                    <VStack spacing={0.5} align="center" minW="0" flex="1">
                      <Text fontSize="11px" lineHeight="12px" fontWeight="900" color={isFinalDone ? (isFinalRejected ? "#991b1b" : isObserved ? "#b45309" : "#065f46") : (isInReview ? "#1e40af" : "#64748b")} isTruncated>
                        {isObserved ? "OBSERVADO" : "REVISIÓN"}
                      </Text>
                      <Flex
                        w="22px"
                        h="22px"
                        borderRadius="full"
                        bg={isFinalDone ? (isFinalRejected ? "#dc2626" : isObserved ? "#d97706" : "#059669") : (isInReview ? "#2563eb" : "#e2e8f0")}
                        align="center"
                        justify="center"
                        color="white"
                        boxShadow={isInReview ? "0 0 0 2.5px rgba(37,99,235,0.22)" : isObserved ? "0 1px 4px rgba(217,119,6,0.35)" : (isFinalDone ? (isFinalRejected ? "0 1px 4px rgba(220,38,38,0.35)" : "0 1px 4px rgba(5,150,105,0.35)") : "none")}
                        border={isFinalDone || isInReview ? "none" : "1.5px solid #cbd5e1"}
                      >
                        {isFinalDone ? (
                          isFinalRejected ? <XCircle className="w-3 h-3 stroke-[3]" /> : isObserved ? <MessageSquare className="w-3 h-3 stroke-[2.5]" /> : <Check className="w-3 h-3 stroke-[3]" />
                        ) : isInReview ? (
                          <Clock className="w-3 h-3 stroke-[2.5]" />
                        ) : (
                          <Circle className="w-3 h-3 text-gray-400" />
                        )}
                      </Flex>
                      <Badge colorScheme={isFinalDone ? (isFinalRejected ? "red" : isObserved ? "orange" : "green") : (isInReview ? "blue" : "gray")} variant={isFinalDone || isInReview ? "solid" : "subtle"} fontSize="11px" lineHeight="12px" borderRadius="full" px={1.5} py={0}>
                        {stepRevision.time}
                      </Badge>
                    </VStack>

                    {/* Tiempo 3 a 4 */}
                    <Flex align="center" justify="center" h="44px">
                      <Badge variant="solid" bg="white" color={isFinalRejected ? "#991b1b" : isObserved ? "#b45309" : "#065f46"} border={isFinalRejected ? "1px solid #fca5a5" : isObserved ? "1px solid #fcd34d" : "1px solid #a7f3d0"} fontSize="11px" px={1.5} py={0} borderRadius="full" boxShadow="xs" fontWeight="800">
                        {dur3To4 !== "—" ? `⏱️ ${dur3To4}` : (isObserved ? "Devuelto" : isFinalDone ? "Finalizado" : "—")}
                      </Badge>
                    </Flex>

                    {/* Paso 4: FINAL */}
                    <VStack spacing={0.5} align="center" minW="0" flex="1">
                      <Text fontSize="11px" lineHeight="12px" fontWeight="900" color={isFinalApproved ? "#065f46" : isObserved ? "#b45309" : isFinalRejected ? "#991b1b" : "#64748b"} isTruncated>
                        {isFinalApproved ? "APROBADO" : isObserved ? "OBSERVADO" : isFinalRejected ? "RECHAZADO" : "FINAL"}
                      </Text>
                      <Flex
                        w="22px"
                        h="22px"
                        borderRadius="full"
                        bg={isFinalApproved ? "#059669" : isObserved ? "#d97706" : isFinalRejected ? "#dc2626" : "#e2e8f0"}
                        align="center"
                        justify="center"
                        color="white"
                        boxShadow={isFinalApproved ? "0 1px 4px rgba(5,150,105,0.35)" : isObserved ? "0 1px 4px rgba(217,119,6,0.35)" : (isFinalRejected ? "0 1px 4px rgba(220,38,38,0.35)" : "none")}
                        border={isFinalDone ? "none" : "1.5px dashed #94a3b8"}
                      >
                        {isFinalApproved ? (
                          <Check className="w-3 h-3 stroke-[3]" />
                        ) : isObserved ? (
                          <MessageSquare className="w-3 h-3 stroke-[2.5]" />
                        ) : isFinalRejected ? (
                          <XCircle className="w-3 h-3 stroke-[3]" />
                        ) : (
                          <Circle className="w-3 h-3 text-gray-400" />
                        )}
                      </Flex>
                      <Badge colorScheme={isFinalApproved ? "green" : isObserved ? "orange" : isFinalRejected ? "red" : "gray"} variant={isFinalDone ? "solid" : "subtle"} fontSize="11px" lineHeight="12px" borderRadius="full" px={1.5} py={0}>
                        {stepFinal.time}
                      </Badge>
                    </VStack>
                  </Flex>
                </Box>
              </Box>

              {/* DETALLE PANEL ALERTA DE ESTADO */}
              {status !== "RECHAZADO" && (
                <Grid templateColumns={{ base: "1fr", md: "1fr 250px" }} gap={2} p={{ base: 1.5, md: 1.5 }} bg={alertDetails.bg} border="1px solid" borderColor={alertDetails.border} borderRadius="md" mt={1}>
                  <HStack spacing={2} align="flex-start" minW={0}>
                    <Box mt={0.5} flexShrink={0}>
                      <ChakraIcon as={alertDetails.icon} w={3.5} h={3.5} color={alertDetails.iconColor} />
                    </Box>
                    <VStack align="stretch" spacing={0.5} minW={0} flex="1">
                      <Heading fontSize="11.5px" fontWeight="900" color={alertDetails.titleColor} textTransform="uppercase" lineHeight="1.2">
                        {alertDetails.title} <Badge ml={1} colorScheme={status === "RECHAZADO" ? "red" : (alertDetails.badgeScheme || "emerald")} variant="solid" fontSize="11px" px={1.5} py={0}>{alertDetails.subtitle}</Badge>
                      </Heading>
                      <Text fontSize="11.5px" color="gray.600" fontWeight="500" lineHeight="1.25" noOfLines={1} title={alertDetails.desc}>
                        {alertDetails.desc}
                      </Text>
                    </VStack>
                  </HStack>

                  <VStack align="stretch" spacing={0.5} fontSize="11.5px" borderLeft={{ md: "1px solid" }} borderColor="gray.200" pl={{ md: 2.5 }} justify="center">
                    <Flex justify="space-between" align="center" gap={2}>
                      <Text fontSize="11px" fontWeight="700" color="gray.500" textTransform="uppercase" flexShrink={0}>Evaluado</Text>
                      <Text fontWeight="900" color="gray.900" isTruncated textAlign="right">👑 {(() => {
                        const approvalLog = Array.isArray(historyLog)
                          ? historyLog.find(l => ["APROBADO", "APROBADO_COMERCIAL", "EMITIDO", "RECHAZADO", "OBSERVADO"].includes(l.status))
                          : null;
                        const name = effectiveQuote.approvedBy || effectiveQuote.evaluatedBy || approvalLog?.user || (Array.isArray(historyLog) && historyLog[0]?.user) || adminUsername || "Administrador";
                        const profile = effectiveQuote.approvedByRole || effectiveQuote.evaluatedByRole || approvalLog?.role || approvalLog?.userProfile || resolveUserProfileTitle(authRole, useAuthStore.getState().endpoints, name);
                        return `${name} (${profile})`;
                      })()}</Text>
                    </Flex>
                    <Flex justify="space-between" align="center" gap={2}>
                      <Text fontSize="11px" fontWeight="700" color="gray.500" textTransform="uppercase" flexShrink={0}>Estado</Text>
                      <Badge
                        colorScheme={
                          status === "APROBADO"
                            ? "green"
                            : status === "APROBADO_COMERCIAL"
                            ? "amber"
                            : status === "PENDIENTE_FACTURACION"
                            ? "purple"
                            : status === "RECHAZADO"
                            ? "red"
                            : "blue"
                        }
                        fontSize="11.5px"
                        fontWeight="900"
                        variant="solid"
                        px={1.5}
                        py={0.2}
                        borderRadius="md"
                        display="inline-flex"
                        alignItems="center"
                        gap={1}
                      >
                        {(status === "COMPLETADO" || status === "FACTURADO") ? (
                          <>
                            <Receipt className="w-3 h-3" />
                            <Text as="span">FACTURADO EN SAP</Text>
                          </>
                        ) : status === "CERRADO" ? (
                          <>
                            <Lock className="w-3 h-3" />
                            <Text as="span">CERRADO (SIN FACTURA)</Text>
                          </>
                        ) : (
                          status
                        )}
                      </Badge>
                    </Flex>
                    <Flex justify="space-between" align="center" gap={2}>
                      <Text fontSize="11px" fontWeight="700" color="gray.500" textTransform="uppercase" flexShrink={0}>Actualiz.</Text>
                      <Text fontWeight="700" color="gray.700" fontSize="11.5px" textAlign="right" isTruncated>
                        {(() => {
                          const lastLog = Array.isArray(historyLog) && historyLog.length > 0 ? historyLog[historyLog.length - 1] : null;
                          const rawIso = lastLog?.timestamp || effectiveQuote.updatedAt || effectiveQuote.createdAt || (effectiveQuote.docDate ? `${effectiveQuote.docDate}T12:00:00.000Z` : null);
                          if (!rawIso) return "—";
                          try {
                            const d = new Date(rawIso);
                            if (isNaN(d.getTime())) return "—";
                            return d.toLocaleString("es-PE", {
                              day: "numeric",
                              month: "numeric",
                              year: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                              second: "2-digit",
                              hour12: true,
                            });
                          } catch {
                            return "—";
                          }
                        })()}
                      </Text>
                    </Flex>
                  </VStack>
                </Grid>
              )}
            </Box>

            {/* CUADRILLA DE CONDICIONES COMERCIALES, FINANZAS, VÁUCHER Y DESPACHO */}
            {(() => {
              const currentQuote = effectiveQuote || quote || {};
              
              // 1. Condición comercial / pago
              const paymentObj = currentQuote.paymentType || currentQuote.selectedPaymentType || currentQuote.totals?.paymentType || currentQuote.PaymentGroupCode || currentQuote.GroupNum || {};
              let paymentLabel = formatPaymentTerms(paymentObj, currentQuote.saleCondition || currentQuote.U_VS_CONDICION || currentQuote.totals?.saleCondition);
              if (!paymentLabel || paymentLabel === "[object Object]" || paymentLabel === "undefined" || paymentLabel === "null") {
                paymentLabel = currentQuote.saleCondition === "CREDITO" || String(currentQuote.saleCondition).toLowerCase().includes("credit")
                  ? "Línea de Crédito Comercial"
                  : "Contado / Entrega";
              }
              const isCredit = paymentLabel.toLowerCase().includes("credit") || 
                               paymentLabel.toLowerCase().includes("crédito") || 
                               paymentLabel.toLowerCase().includes("dias") || 
                               paymentLabel.toLowerCase().includes("días") || 
                               paymentLabel.toLowerCase().includes("letra") || 
                               currentQuote.saleCondition === "CREDITO";

              // 2. Comprobante & SUNAT
              const cleanDigits = String(currentQuote.clientDocument || currentQuote.clientRuc || currentQuote.client?.FederalTaxID || currentQuote.client?.LicTradNum || "").replace(/\D/g, "");
              const isJuridica = cleanDigits.startsWith("20") || /\b(S\.?A\.?C\.?|S\.?R\.?L\.?|E\.?I\.?R\.?L\.?|S\.?A\.?|S\.?A\.?A\.?|SOCIEDAD|CONSORCIO|EMPRESA|CORPORACION|DISTRIBUIDORA)\b/i.test(currentQuote.clientName || currentQuote.client?.CardName || "");
              const docTypeVal = currentQuote.documentType || currentQuote.totals?.documentType || currentQuote.U_VS_COMPROBANTE || (isJuridica || cleanDigits.length === 11 ? "FACTURA" : "BOLETA");
              const sunatType = formatSunatOp(currentQuote.sunatOpType || currentQuote.U_VS_TIPO_FACT || currentQuote.U_VS_TIPOPER);

              // 3. Váucher / Operación (Si se adjuntó comprobante prepago)
              const opNumber = currentQuote.opNum || currentQuote.U_VS_OPNUM || currentQuote.voucherNumber || null;
              const voucherImage = currentQuote.pathImg || currentQuote.paymentImg || currentQuote.voucherUrl;

              // 4. Logística y Despacho
              const rawDelivForm = currentQuote.selectedDeliveryForm || currentQuote.deliveryForm;
              const delivForm = formatDeliveryForm(rawDelivForm);
              const rawTransport = currentQuote.selectedTransport || currentQuote.transport || currentQuote.U_TQC_TRANSPOR;
              const transportName = formatTransportName(rawTransport, rawDelivForm);
              const rawTransportDir = currentQuote.transportDirection || (typeof rawTransport === "object" ? rawTransport?.U_TQC_DIREC : null);
              const transportDir = formatTransportAddress(rawTransport, rawDelivForm, rawTransportDir);
              const rawPoint = currentQuote.selectedPoint || currentQuote.deliveryPoint;
              const delivAddress = formatDeliveryPoint(rawPoint, currentQuote.clientAddress || (currentQuote.client?.Address || currentQuote.client?.address));

              const quoteAttachments = currentQuote.attachments || [];

              return (
                <>
                  <Grid templateColumns={{ base: "1fr", md: "1fr 2fr" }} gap={2.5} mb={2.5}>
                    {/* CUADRILLA 1: FINANZAS Y CONDICIONES */}
                    <Box p={{ base: 2.5, md: 3 }} bg="white" borderRadius="lg" border="1.5px solid" borderColor="#e2e8f0" boxShadow="xs">
                      <Flex align="center" justify="space-between" mb={1.5}>
                        <HStack spacing={1.5}>
                          <Text fontSize="14px">💳</Text>
                          <Text fontSize="12px" fontWeight="900" color="gray.800" textTransform="uppercase">
                            Condición Financiera
                          </Text>
                        </HStack>
                        <Badge colorScheme={isCredit ? "purple" : "green"} variant="solid" fontSize="11.5px" px={2} py={0.5} borderRadius="md" fontWeight="900">
                          {isCredit ? "CRÉDITO" : "CONTADO"}
                        </Badge>
                      </Flex>
                      <VStack align="stretch" spacing={1} fontSize="12.5px">
                        <Flex justify="space-between" gap={2}>
                          <Text color="gray.500" fontWeight="700" flexShrink={0}>Término:</Text>
                          <Text fontWeight="800" color="gray.800" textAlign="right" isTruncated maxW={{ base: "190px", md: "260px" }} title={paymentLabel}>{paymentLabel}</Text>
                        </Flex>

                        {Boolean(opNumber) && (
                          <Flex justify="space-between" gap={2}>
                            <Text color="gray.500" fontWeight="700" flexShrink={0}>Operación:</Text>
                            <Text fontWeight="800" color="purple.600" fontFamily="mono" textAlign="right" isTruncated maxW={{ base: "190px", md: "260px" }}>
                              {opNumber}
                            </Text>
                          </Flex>
                        )}
                      </VStack>
                    </Box>

                  {/* CUADRILLA 2: LOGÍSTICA Y DESPACHO */}
                  <Box p={{ base: 2.5, md: 3 }} bg={!delivForm || delivForm === "—" ? "orange.50" : "white"} borderRadius="lg" border="1.5px solid" borderColor={!delivForm || delivForm === "—" ? "orange.300" : "#e2e8f0"} boxShadow="xs">
                    <Flex align="center" justify="space-between" mb={1.5}>
                      <HStack spacing={1.5}>
                        <Text fontSize="14px">🚚</Text>
                        <Text fontSize="12px" fontWeight="900" color={!delivForm || delivForm === "—" ? "orange.700" : "gray.800"} textTransform="uppercase">
                          Logística y Despacho
                        </Text>
                      </HStack>
                      {!delivForm || delivForm === "—" ? (
                        <Badge colorScheme="orange" variant="solid" fontSize="11.5px" px={2} py={0.5} borderRadius="md" fontWeight="900">
                          ⚠️ INCOMPLETO
                        </Badge>
                      ) : (
                      <Badge colorScheme="teal" variant="subtle" fontSize="11.5px" px={2} py={0.5} borderRadius="md">
                        Almacén 014
                      </Badge>
                      )}
                    </Flex>
                    {(!delivForm || delivForm === "—") && (
                      <Box bg="orange.100" border="1px solid" borderColor="orange.400" borderRadius="md" p={1} mb={1}>
                        <Text fontSize="11.5px" fontWeight="800" color="orange.800" lineHeight="1.25">
                          ⚠️ El vendedor no completó los datos de logística (Forma de Entrega, Transporte, Destino). Debe abrirse el formulario y completar la sección antes de sincronizar a SAP.
                        </Text>
                      </Box>
                    )}
                    <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} columnGap={3} rowGap={0.5} fontSize="11.5px">
                      <Flex justify="space-between" gap={1.5} minW={0}>
                        <Text color={!delivForm || delivForm === "—" ? "orange.500" : "gray.500"} fontWeight="700" flexShrink={0}>Forma:</Text>
                        <Text fontWeight="800" color={!delivForm || delivForm === "—" ? "orange.600" : "gray.800"} textAlign="right" isTruncated title={delivForm}>{delivForm || "Sin especificar"}</Text>
                      </Flex>
                      <Flex justify="space-between" gap={1.5} minW={0}>
                        <Text color="gray.500" fontWeight="700" flexShrink={0}>Transporte:</Text>
                        <Text fontWeight="800" color="gray.800" textAlign="right" isTruncated title={transportName}>{transportName}</Text>
                      </Flex>
                      <Flex justify="space-between" gap={1.5} minW={0}>
                        <Text color="gray.500" fontWeight="700" flexShrink={0}>Destino:</Text>
                        <Text fontWeight="800" color="gray.800" textAlign="right" isTruncated title={delivAddress}>{delivAddress}</Text>
                      </Flex>
                      <Flex justify="space-between" gap={1.5} minW={0}>
                        <Text color="gray.500" fontWeight="700" flexShrink={0}>Op. SUNAT:</Text>
                        <Text fontWeight="800" color="emerald.700" fontSize="11.5px" textAlign="right" isTruncated title={sunatType}>{sunatType}</Text>
                      </Flex>
                      {transportDir && transportDir !== "-" && (
                        <GridItem colSpan={{ base: 1, md: 2 }} minW={0}>
                          <Flex justify="space-between" gap={1.5} minW={0}>
                            <Text color="gray.500" fontWeight="700" flexShrink={0}>Dir. Agencia:</Text>
                            <Text fontWeight="800" color="gray.700" textAlign="right" isTruncated title={transportDir}>{transportDir}</Text>
                          </Flex>
                        </GridItem>
                      )}
                    </Grid>
                  </Box>
                </Grid>
              </>
            );
          })()}

            {/* CARD DE COMENTARIOS U OBSERVACIONES DEL PEDIDO (REFERENCIAL PARA ADMINISTRACIÓN Y SAP) */}
            {(() => {
              const currentQuote = effectiveQuote || quote || {};
              const quoteComment = currentQuote.comment || currentQuote.comments || currentQuote.Comments || currentQuote.observations || null;
              if (!quoteComment || !String(quoteComment).trim()) return null;

              return (
                <Box
                  p={{ base: 1.5, md: 1.5 }}
                  px={{ base: 2, md: 2.5 }}
                  bg="linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)"
                  borderRadius="lg"
                  border="1.5px solid"
                  borderColor="#cbd5e1"
                  boxShadow="xs"
                  mb={1.5}
                >
                  <Flex align="center" justify="space-between" mb={0.5}>
                    <HStack spacing={1.5}>
                      <Text fontSize="12px">💬</Text>
                      <Text fontSize="11.5px" fontWeight="900" color="gray.800" textTransform="uppercase" letterSpacing="wide">
                        Comentarios u Observaciones del Pedido (`Comments`)
                      </Text>
                    </HStack>
                    <Badge colorScheme="blue" variant="subtle" fontSize="11px" px={1.5} py={0} borderRadius="md" fontWeight="800">
                      REFERENCIAL SAP / ASESOR
                    </Badge>
                  </Flex>
                  <Box bg="white" px={2} py={1} borderRadius="md" border="1px solid" borderColor="#e2e8f0" boxShadow="xs">
                    <Text fontSize="11.5px" fontWeight="700" color="gray.800" whiteSpace="pre-wrap" lineHeight="1.25">
                      {quoteComment}
                    </Text>
                  </Box>
                </Box>
              );
            })()}

            {/* PARTE INFERIOR: ARTÍCULOS COTIZADOS (IZQ) E HISTORIAL DE ACTIVIDAD (DER) */}
            {(() => {
              const targetDoc = effectiveQuote || quote;
              const quoteProducts = targetDoc?.products || targetDoc?.items || targetDoc?.totals?.products || targetDoc?.totals?.normalizedProducts || [];
              const hasTaxOnlyItems =
                quoteProducts.some((it) => isItemTaxOnly(it)) ||
                Boolean(
                  targetDoc?.hasTaxOnlyItems ||
                  targetDoc?.totals?.hasTaxOnlyItems ||
                  Number(targetDoc?.taxOnlyCount || targetDoc?.totals?.taxOnlyCount || 0) > 0
                );
              const maxAdicDiscount = quoteProducts.reduce((max, it) => {
                if (isItemTaxOnly(it)) return max;
                const isSpecial = isSpecialAgreementItem(it);
                const adic = Number(
                  it.lineDiscount ??
                    it.LineDiscount ??
                    it.additionalDiscount ??
                    (isSpecial ? 0 : it.U_TQC_DESV) ??
                    0
                );
                return Math.max(max, adic);
              }, quoteProducts.length > 0 ? 0 : Number(targetDoc?.maxDiscount || targetDoc?.totals?.maxDiscount || 0));
              const hasAnyLineApproval = quoteProducts.some((it) => {
                if (isItemTaxOnly(it)) return false;
                const isSpecial = isSpecialAgreementItem(it);
                const sapDisc = Number(it.sapDiscount ?? it.discount ?? 0);
                const totalDisc = Number(it.discountPercent ?? sapDisc);
                const adic = Number(it.lineDiscount ?? it.LineDiscount ?? it.additionalDiscount ?? 0);
                if (isSpecial || sapDisc >= totalDisc) return adic > 0;
                return totalDisc > 50.009 || adic > 0;
              });
              const hasAdditionalDiscount =
                maxAdicDiscount > 0 ||
                hasAnyLineApproval ||
                (quoteProducts.length === 0 && (
                  Boolean(targetDoc?.hasAdditionalDiscount) ||
                  Boolean(targetDoc?.totals?.hasAdditionalDiscount) ||
                  Boolean(targetDoc?.totals?.hasDiscount && !hasTaxOnlyItems) ||
                  Boolean(targetDoc?.totals?.requiresDiscountApproval && !hasTaxOnlyItems)
                )) ||
                Number(targetDoc?.headerDiscount || targetDoc?.DiscountPercent || targetDoc?.discountPercent || 0) > 0;

              if (!hasAdditionalDiscount && !hasTaxOnlyItems) return null;

              return (
                <>
                  {hasTaxOnlyItems && (
                    <Box
                      p={{ base: 1.5, md: 1.5 }}
                      px={{ base: 2, md: 2.5 }}
                      bg={isQuoteApproved ? "emerald.50" : "pink.50"}
                      border="1.5px solid"
                      borderColor={isQuoteApproved ? "emerald.300" : "pink.300"}
                      borderRadius="lg"
                      boxShadow="xs"
                      mb={1.5}
                    >
                      <HStack spacing={2} align="center">
                        <Box fontSize="13px" lineHeight="1" flexShrink={0}>🎁</Box>
                        <Box flex="1" minW={0}>
                          <Flex align="center" gap={1.5} wrap="wrap">
                            <Text fontSize="11.5px" fontWeight="900" color={isQuoteApproved ? "emerald.900" : "pink.900"} textTransform="uppercase" lineHeight="1.2">
                              Transferencia Gratuita (Solo IGV 18%)
                            </Text>
                            <Badge
                              colorScheme={isQuoteApproved ? "green" : "pink"}
                              bg={isQuoteApproved ? "#16a34a" : "#be185d"}
                              color="white"
                              variant="solid"
                              fontSize="11px"
                              px={1.5}
                              py={0}
                              borderRadius="full"
                              maxW="full"
                              whiteSpace="normal"
                            >
                              {isQuoteApproved ? "✅ Aprobación Comercial Otorgada" : "⚠️ Requiere Aprobación Comercial"}
                            </Badge>
                          </Flex>
                          <Text fontSize="11.5px" color={isQuoteApproved ? "emerald.700" : "pink.800"} fontWeight="500" lineHeight="1.25" noOfLines={1}>
                            {isQuoteApproved
                              ? "Artículos en Transferencia Gratuita (TaxOnly) aprobados para facturación solo de IGV (18%)."
                              : "Modalidad Solo Impuesto (TaxOnly): el cliente asume únicamente el IGV (18%) referencial."}
                          </Text>
                        </Box>
                      </HStack>
                    </Box>
                  )}

                  {hasAdditionalDiscount && (
                    <Box
                      p={{ base: 1.5, md: 1.5 }}
                      px={{ base: 2, md: 2.5 }}
                      bg={isQuoteApproved ? "emerald.50" : "purple.50"}
                      border="1.5px solid"
                      borderColor={isQuoteApproved ? "emerald.300" : "purple.300"}
                      borderRadius="lg"
                      boxShadow="xs"
                      mb={1.5}
                    >
                      <HStack spacing={2} align="center">
                        <Box fontSize="13px" lineHeight="1" flexShrink={0}>{isQuoteApproved ? "✅" : "⚡"}</Box>
                        <Box flex="1" minW={0}>
                          <Flex align="center" gap={1.5} wrap="wrap">
                            <Text fontSize="11.5px" fontWeight="900" color={isQuoteApproved ? "emerald.900" : "purple.900"} textTransform="uppercase" lineHeight="1.2">
                              Cotización con Descuento Adicional Aplicado
                            </Text>
                            <Badge
                              colorScheme={isQuoteApproved ? "green" : "purple"}
                              variant="solid"
                              fontSize="11px"
                              px={1.5}
                              py={0}
                              borderRadius="full"
                              maxW="full"
                              whiteSpace="normal"
                            >
                              {isQuoteApproved ? "✅ Aprobación Comercial Otorgada" : "⚠️ Requiere Aprobación Comercial"}
                            </Badge>
                          </Flex>
                          <Text fontSize="11.5px" color={isQuoteApproved ? "emerald.800" : "purple.800"} fontWeight="600" lineHeight="1.2" noOfLines={{ base: 2, md: 1 }} title={isQuoteApproved
                            ? "El asesor de ventas aplicó descuentos especiales que fueron aprobados comercialmente y consolidados en el documento oficial."
                            : "El asesor de ventas aplicó descuentos especiales por encima de la tarifa de lista SAP. Revise los porcentajes individuales por artículo en la grilla inferior antes de emitir la aprobación en SAP."}>
                            {isQuoteApproved
                              ? "El asesor de ventas aplicó descuentos especiales que fueron aprobados comercialmente y consolidados en el documento oficial."
                              : "El asesor de ventas aplicó descuentos especiales por encima de la tarifa de lista SAP. Revise los porcentajes individuales por artículo en la grilla inferior antes de emitir la aprobación en SAP."
                            }
                          </Text>
                        </Box>
                      </HStack>
                    </Box>
                  )}
                </>
              );
            })()}

            {/* CARD DE ALERTA / INFORMACIÓN FINANCIERA: CLIENTE CON DEUDA O SALDO CORRIENTE */}
            {(() => {
              const targetDoc = effectiveQuote || quote;
              const hasDebt = Boolean(targetDoc?.hasDebt || targetDoc?.hasOverdueDebt || targetDoc?.totals?.hasDebt || targetDoc?.totals?.hasOverdueDebt);
              const debtSummary = targetDoc?.debtSummary || targetDoc?.totals?.debtSummary;
              if (!hasDebt && !debtSummary) return null;

              const isOverdue = Boolean(
                targetDoc?.hasOverdueDebt || 
                targetDoc?.totals?.hasOverdueDebt ||
                (typeof debtSummary === 'string' && debtSummary.toLowerCase().includes('vencida:') && !debtSummary.toLowerCase().includes('$0.00'))
              );

              return (
                <Box
                  p={{ base: 1.5, md: 1.5 }}
                  px={{ base: 2, md: 2.5 }}
                  bg={isOverdue ? "#fff5f5" : "#f0fdf4"}
                  border="1.5px solid"
                  borderColor={isOverdue ? "#fca5a5" : "#bbf7d0"}
                  borderRadius="lg"
                  boxShadow="xs"
                  mb={1.5}
                >
                  <HStack spacing={2} align="center">
                    <Box fontSize="14px" lineHeight="1" flexShrink={0}>
                      {isOverdue ? "⚠️" : "🗓️"}
                    </Box>
                    <VStack align="stretch" spacing={0.2} flex="1" minW={0}>
                      <HStack spacing={1.5} wrap="wrap">
                        <Text fontSize="11.5px" fontWeight="900" color={isOverdue ? "red.900" : "emerald.900"} textTransform="uppercase">
                          {isOverdue ? "Observación Financiera: Cliente con Deuda Vencida" : "Información Financiera: Saldo Corriente (Cliente al Día)"}
                        </Text>
                        <Badge 
                          colorScheme={isOverdue ? "red" : "green"} 
                          variant="solid" 
                          bg={isOverdue ? "#dc2626" : "#16a34a"} 
                          color="white" 
                          fontSize="11px" 
                          px={1.5} 
                          py={0} 
                          borderRadius="full"
                        >
                          {isOverdue ? "DEUDA VENCIDA" : "AL DÍA • SALDO POR VENCER"}
                        </Badge>
                      </HStack>
                      <Text fontSize="11.5px" color={isOverdue ? "red.800" : "emerald.800"} fontWeight="700" lineHeight="1.2">
                        {debtSummary || (isOverdue ? "El cliente registra cuotas vencidas en SAP / Cobranzas." : "El cliente mantiene compras vigentes por vencer dentro del plazo de crédito acordado.")}
                      </Text>
                      <Text fontSize="11.5px" color={isOverdue ? "red.700" : "emerald.700"} fontWeight="500" lineHeight="1.2" noOfLines={{ base: 2, md: 1 }}>
                        {isOverdue 
                          ? "Verifique el estado financiero del cliente y sus acuerdos de pago antes de autorizar el pedido en SAP." 
                          : "El cliente no registra mora en SAP. El saldo corresponde a compras recientes dentro del plazo acordado."}
                      </Text>
                    </VStack>
                  </HStack>
                </Box>
              );
            })()}

            {/* CARD DE LÍNEA DE CRÉDITO Y DISPONIBILIDAD SAP (U_TQC_LMCRED) */}
            {(() => {
              const targetDoc = effectiveQuote || quote;
              const rawMaxCommitmentPEN = Number(targetDoc?.client?.MaxCommitment ?? targetDoc?.client?.raw?.MaxCommitment ?? 0);
              const creditLimit = Number(
                targetDoc?.creditLimit ?? 
                targetDoc?.totals?.creditLimit ?? 
                targetDoc?.client?.U_TQC_LMCRED ?? 
                targetDoc?.client?.raw?.U_TQC_LMCRED ?? 
                (rawMaxCommitmentPEN > 0 ? Number((rawMaxCommitmentPEN / 3.40).toFixed(2)) : 0) ??
                0
              );
              const creditUsed = Number(targetDoc?.creditUsed ?? targetDoc?.totals?.creditUsed ?? 0);
              const creditAvailable = Number(targetDoc?.creditAvailable ?? targetDoc?.totals?.creditAvailable ?? 0);
              const creditOverflow = Number(targetDoc?.creditOverflowAmount ?? targetDoc?.totals?.creditOverflow ?? 0);
              const exceedsCredit = Boolean(targetDoc?.exceedsCreditLimit || targetDoc?.totals?.exceedsCreditLimit || creditOverflow > 0);
              const isCreditSale = Boolean(targetDoc?.isCreditSale ?? targetDoc?.totals?.isCreditSale ?? (targetDoc?.saleCondition === "CREDITO"));

              if (creditLimit <= 0 && !exceedsCredit) return null;

              return (
                <Box
                  p={{ base: 1.5, md: 1.5 }}
                  px={{ base: 2, md: 2.5 }}
                  bg={exceedsCredit && isCreditSale ? "#fff1f2" : "#f0fdf4"}
                  border="1.5px solid"
                  borderColor={exceedsCredit && isCreditSale ? "#fca5a5" : "#bbf7d0"}
                  borderRadius="lg"
                  boxShadow="xs"
                  mb={1.5}
                >
                  <HStack spacing={2} align="flex-start">
                    <Box fontSize="14px" lineHeight="1" mt={0.5}>💳</Box>
                    <VStack align="stretch" spacing={1} flex={1}>
                      <Flex justify="space-between" align="center" wrap="wrap" gap={1.5}>
                        <Text fontSize="11.5px" fontWeight="900" color={exceedsCredit && isCreditSale ? "red.900" : "green.900"} textTransform="uppercase">
                          Línea de Crédito & Estado Financiero (SAP B1)
                        </Text>
                        {!isCreditSale ? (
                          <Badge bg="#dcfce7" color="#166534" border="1px solid #86efac" fontSize="11px" px={1.5} py={0} borderRadius="full" fontWeight="800">
                            🟢 VENTA AL CONTADO
                          </Badge>
                        ) : exceedsCredit ? (
                          <Badge bg="#dc2626" color="white" fontSize="11px" px={1.5} py={0} borderRadius="full" fontWeight="900">
                            🔴 SOBREGIRADO (+${formatThousands(creditOverflow)} USD)
                          </Badge>
                        ) : (
                          <Badge bg="#dcfce7" color="#166534" border="1px solid #86efac" fontSize="11px" px={1.5} py={0} borderRadius="full" fontWeight="800">
                            🟢 DENTRO DE LA LÍNEA
                          </Badge>
                        )}
                      </Flex>

                      <Grid templateColumns={{ base: "1fr 1fr", sm: "repeat(4, 1fr)" }} gap={1.5}>
                        <Box bg="white" px={2} py={0.5} borderRadius="md" border="1px solid" borderColor="gray.200">
                          <Text fontSize="11px" fontWeight="700" color="gray.500" textTransform="uppercase" lineHeight="1.1">Línea SAP</Text>
                          <Text fontSize="11.5px" fontWeight="900" color="gray.800" lineHeight="1.2">${formatThousands(creditLimit)}</Text>
                        </Box>
                        <Box bg="white" px={2} py={0.5} borderRadius="md" border="1px solid" borderColor="gray.200">
                          <Text fontSize="11px" fontWeight="700" color="gray.500" textTransform="uppercase" lineHeight="1.1">Compromiso SAP</Text>
                          <Text fontSize="11.5px" fontWeight="900" color="gray.800" lineHeight="1.2">${formatThousands(creditUsed)}</Text>
                        </Box>
                        <Box bg="white" px={2} py={0.5} borderRadius="md" border="1px solid" borderColor="gray.200">
                          <Text fontSize="11px" fontWeight="700" color="gray.500" textTransform="uppercase" lineHeight="1.1">Disponible</Text>
                          <Text fontSize="11.5px" fontWeight="900" color="green.700" lineHeight="1.2">${formatThousands(creditAvailable)}</Text>
                        </Box>
                        <Box bg="white" px={2} py={0.5} borderRadius="md" border="1px solid" borderColor="gray.200">
                          <Text fontSize="11px" fontWeight="700" color="gray.500" textTransform="uppercase" lineHeight="1.1">Exceso / Sobregiro</Text>
                          <Text fontSize="11.5px" fontWeight="900" color={creditOverflow > 0 ? "red.700" : "gray.600"} lineHeight="1.2">
                            {creditOverflow > 0 ? `+$${formatThousands(creditOverflow)}` : "$0.00"}
                          </Text>
                        </Box>
                      </Grid>

                      {exceedsCredit && isCreditSale && (
                        <Text fontSize="11.5px" color="red.700" fontWeight="700" lineHeight="1.2">
                          ⚠️ Esta cotización a crédito excede la línea autorizada del cliente. Evalúe una excepción crediticia antes de autorizar la emisión de la orden a SAP.
                        </Text>
                      )}
                    </VStack>
                  </HStack>
                </Box>
              );
            })()}

            {/* SECCIÓN 1: ARTÍCULOS COTIZADOS (DOS TABLAS SEPARADAS: CON STOCK Y DEMANDA BACK ORDER DEBAJO) */}
            {(() => {
              const inStockProducts = displayProducts.filter(it => !getItemStockInfo(it).isOutOfStock);
              const outOfStockProducts = displayProducts.filter(it => getItemStockInfo(it).isOutOfStock);

              const preparedInStock = inStockProducts.map((item) => {
                const qty = Number(item.quantity ?? 1);
                const isSpecial = isSpecialAgreementItem(item);
                const sapDisc = Number(item.sapDiscount ?? item.discount ?? item.specialDiscount ?? 0);
                const promoDisc = isSpecial ? 0 : Number(item.promoDiscount ?? 0);
                let addDisc = Number(Number(item.lineDiscount ?? 0).toFixed(2));
                const maxAllowedCeiling = Math.max(80.0, sapDisc);
                let totalDisc = Number(item.discountPercent ?? Math.min(maxAllowedCeiling, Math.max(0, sapDisc + promoDisc + addDisc)));
                if (!isSapDirect && !isSpecial && item.customPriceConIGV && Number(item.customPriceConIGV) > 0 && Number(item.price || 0) > 0) {
                  const netFromCustom = Number(item.customPriceConIGV) / 1.18;
                  totalDisc = Math.min(100, Math.max(0, Number((((Number(item.price) - netFromCustom) / Number(item.price)) * 100).toFixed(2))));
                }
                if (addDisc === 0 && totalDisc < sapDisc && sapDisc > 0) {
                  totalDisc = sapDisc;
                }
                if (addDisc === 0 && (sapDisc + promoDisc) > 0 && Math.abs(totalDisc - (sapDisc + promoDisc)) > 0.01) {
                  if (totalDisc < (sapDisc + promoDisc)) {
                    totalDisc = sapDisc + promoDisc;
                    addDisc = 0;
                  } else {
                    addDisc = Number((totalDisc - (sapDisc + promoDisc)).toFixed(2));
                  }
                }
                const isTaxOnly = Boolean(
                  item.isTaxOnly === true ||
                  item.taxOnly === true ||
                  item.taxOnly === "tYES" ||
                  item.TaxOnly === "tYES" ||
                  item.taxOnly === "Y" ||
                  item.TaxOnly === "Y"
                );
                const isVolume = !isTaxOnly && qty > 100 && totalDisc > 55;
                const reqAppr = isTaxOnly || ((isSpecial || sapDisc >= totalDisc)
                  ? (addDisc > 0 || isVolume)
                  : (totalDisc > 50.009 || isVolume));
                const isSoldAboveRegular = !isTaxOnly && !isSpecial && sapDisc > 0 && totalDisc < sapDisc - 0.01;
                const isHigherMargin = !isTaxOnly && (addDisc < 0 || isSoldAboveRegular);
                const displayPromoDisc = isSoldAboveRegular ? 0 : Number(Number(promoDisc || 0).toFixed(2));
                const displayAddDisc = isSoldAboveRegular
                  ? Number((totalDisc - sapDisc).toFixed(2))
                  : addDisc;
                const regularPriceConIGV = Number((Number(item.price || 0) * (1 - sapDisc / 100) * 1.18).toFixed(2));

                const calculatedNetUnitPrice = Number((item.price * (1 - totalDisc / 100)).toFixed(2));
                const discountedUnitPrice = (item.discountedUnitPrice && Math.abs(Number(item.discountedUnitPrice) - calculatedNetUnitPrice) <= 0.05)
                  ? Number(item.discountedUnitPrice)
                  : calculatedNetUnitPrice;
                const listPriceConIGV = Number((Number(item.price || 0) * 1.18).toFixed(2));
                const fallbackUnitConIGV = Number((Number(discountedUnitPrice.toFixed(2)) + Number((Number(discountedUnitPrice.toFixed(2)) * 0.18).toFixed(2))).toFixed(2));
                const unitPriceConIGV = (item.unitPriceConIGV && Number(item.unitPriceConIGV) > 0)
                  ? Number(Number(item.unitPriceConIGV).toFixed(2))
                  : fallbackUnitConIGV;
                const rawLineTotal = isTaxOnly
                  ? 0
                  : (item.rawNetLineExact !== undefined && Number(item.rawNetLineExact) > 0
                      ? Number(item.rawNetLineExact)
                      : (item.lineTotal !== undefined && Number(item.lineTotal) > 0
                          ? Number(item.lineTotal)
                          : (unitPriceConIGV > 0
                              ? ((qty * unitPriceConIGV) / 1.18)
                              : (qty * discountedUnitPrice))));
                const referentialNetLine = (item.referentialNetTotal !== undefined && Number(item.referentialNetTotal) >= 0)
                  ? Number(Number(item.referentialNetTotal).toFixed(2))
                  : Number((qty * discountedUnitPrice).toFixed(2));
                const descText = item.description || item.ItemDescription || item.name || "Artículo";

                return {
                  item,
                  qty,
                  isSpecial,
                  isTaxOnly,
                  sapDisc,
                  promoDisc,
                  displayPromoDisc,
                  addDisc,
                  displayAddDisc,
                  totalDisc,
                  isVolume,
                  reqAppr,
                  isHigherMargin,
                  isSoldAboveRegular,
                  regularPriceConIGV,
                  discountedUnitPrice,
                  listPriceConIGV,
                  unitPriceConIGV,
                  referentialNetLine,
                  rawLineTotal,
                  descText,
                };
              });

              const taxableNetEntries = [];
              const taxableNetIndexMap = [];
              let directNetoNetSum = 0;
              preparedInStock.forEach((entry, idx) => {
                const isDirectNetoEntry = Boolean(
                  entry.item?.isDirectNeto ||
                  Number(entry.item?.customPriceNeto) > 0 ||
                  Number(entry.item?.customPriceNetoSOL) > 0
                );
                if (!entry.isTaxOnly) {
                  if (isDirectNetoEntry) {
                    directNetoNetSum += Number(entry.rawLineTotal.toFixed(2));
                  } else {
                    taxableNetEntries.push({ rawLineTotal: entry.rawLineTotal });
                    taxableNetIndexMap.push(idx);
                  }
                }
              });
              const targetReconcileNetUSD = Math.max(0, Number((subtotalUSD - directNetoNetSum).toFixed(2)));
              const reconciledTaxableNets = reconcileLineTotalsWithSap(taxableNetEntries, targetReconcileNetUSD);
              const reconciledNetByIdx = {};
              taxableNetIndexMap.forEach((origIdx, k) => {
                reconciledNetByIdx[origIdx] = reconciledTaxableNets[k];
              });
              const preparedConIGV = preparedInStock.map((entry, idx) => {
                const isDirectNetoEntry = Boolean(
                  entry.item?.isDirectNeto ||
                  Number(entry.item?.customPriceNeto) > 0 ||
                  Number(entry.item?.customPriceNetoSOL) > 0
                );
                const lineTotalNum = entry.isTaxOnly
                  ? 0
                  : (isDirectNetoEntry
                      ? Number(entry.rawLineTotal.toFixed(2))
                      : (reconciledNetByIdx[idx] ?? Number(entry.rawLineTotal.toFixed(2))));
                const sapOrItemLineConIGV = Number(
                  entry.item.GrossTotalFC ?? entry.item.GrossTotal ?? entry.item.lineTotalConIGV ?? 0
                );
                const fallbackLineConIGV = entry.unitPriceConIGV > 0
                  ? Number((entry.qty * entry.unitPriceConIGV).toFixed(2))
                  : (lineTotalNum * 1.18);
                const rawLineConIGV = entry.isTaxOnly
                  ? Number((entry.item.taxTotal ?? (entry.referentialNetLine * 0.18)).toFixed(2))
                  : isDirectNetoEntry
                    ? Number((lineTotalNum + Number((lineTotalNum * 0.18).toFixed(2))).toFixed(2))
                    : ((sapOrItemLineConIGV > 0 && Math.abs(sapOrItemLineConIGV - lineTotalNum * 1.18) <= 0.15)
                        ? sapOrItemLineConIGV
                        : fallbackLineConIGV);
                return { entry, lineTotalNum, rawLineConIGV, isDirectNetoEntry };
              });
              const fixedConIGVSum = preparedConIGV.reduce(
                (acc, row) => acc + ((row.entry.isTaxOnly || row.isDirectNetoEntry) ? row.rawLineConIGV : 0),
                0
              );
              const targetTaxableConIGV = Math.max(0, Number((grandTotalUSD - fixedConIGVSum).toFixed(2)));
              const taxableConIGVEntries = [];
              const taxableConIGVIndexMap = [];
              preparedConIGV.forEach((row, idx) => {
                if (!row.entry.isTaxOnly && !row.isDirectNetoEntry) {
                  taxableConIGVEntries.push({ rawLineTotal: row.rawLineConIGV });
                  taxableConIGVIndexMap.push(idx);
                }
              });
              const reconciledTaxableConIGV = reconcileLineTotalsWithSap(taxableConIGVEntries, targetTaxableConIGV);
              const reconciledConIGVByIdx = {};
              taxableConIGVIndexMap.forEach((origIdx, k) => {
                reconciledConIGVByIdx[origIdx] = reconciledTaxableConIGV[k];
              });

              const computedInStockProducts = preparedConIGV.map(({ entry, lineTotalNum, rawLineConIGV, isDirectNetoEntry }, idx) => {
                const lineTotalConIGV = (entry.isTaxOnly || isDirectNetoEntry)
                  ? Number(rawLineConIGV.toFixed(2))
                  : (reconciledConIGVByIdx[idx] ?? Number(rawLineConIGV.toFixed(2)));
                const lineSavingsConIGV = entry.isTaxOnly
                  ? 0
                  : Math.max(0, Number(((entry.qty * entry.listPriceConIGV) - lineTotalConIGV).toFixed(2)));
                const lineMarginGainConIGV = (entry.isTaxOnly || !entry.isSoldAboveRegular)
                  ? 0
                  : Math.max(0, Number((lineTotalConIGV - (entry.qty * entry.regularPriceConIGV)).toFixed(2)));

                const solLine = isSolCurrency
                  ? computeSolLineFromUsdLine(
                      {
                        unitPriceConIGV: entry.unitPriceConIGV,
                        quantity: entry.qty,
                        isTaxOnly: entry.isTaxOnly,
                        isOutOfStock: false,
                        priceCurrency: entry.item?.priceCurrency,
                        customPriceConIGVSOL: entry.item?.customPriceConIGVSOL,
                        customPriceNeto: entry.item?.customPriceNeto,
                        customPriceNetoSOL: entry.item?.customPriceNetoSOL,
                        unitPriceConIGVSOL: entry.item?.unitPriceConIGVSOL,
                        netUnitPriceSOL: entry.item?.netUnitPriceSOL,
                        displayNetUnitSOL: entry.item?.displayNetUnitSOL,
                        lineNetSOL: entry.item?.lineNetSOL,
                        lineTaxSOL: entry.item?.lineTaxSOL,
                        lineTotalConIGVSOL: entry.item?.lineTotalConIGVSOL,
                        referentialNetSOL: entry.item?.referentialNetSOL,
                      },
                      tcVal
                    )
                  : null;
                const isDirectNeto = Boolean(isDirectNetoEntry || solLine?.isDirectNeto);

                const hasExplicitUnitPriceSol = isSolCurrency && Number(entry.item?.unitPriceSOL || 0) > 0;
                const solUnitBaseNet = hasExplicitUnitPriceSol
                  ? Number(entry.item.unitPriceSOL)
                  : Number((Number(entry.item.price || 0) * tcVal).toFixed(4));
                const dispUnitPriceConIGV = isSolCurrency ? solLine.unitPriceConIGVSOL : entry.unitPriceConIGV;
                const dispDiscountedUnitPrice = isSolCurrency ? solLine.displayNetUnitSOL : entry.discountedUnitPrice;
                const dispListPriceConIGV = isSolCurrency
                  ? (hasExplicitUnitPriceSol
                      ? Number((solUnitBaseNet * 1.18).toFixed(2))
                      : Number((entry.listPriceConIGV * tcVal).toFixed(2)))
                  : entry.listPriceConIGV;
                const dispItemPriceNet = isSolCurrency
                  ? Number(solUnitBaseNet.toFixed(2))
                  : Number(entry.item.price || 0);
                const dispLineTotalConIGV = isSolCurrency ? solLine.lineTotalConIGVSOL : lineTotalConIGV;
                const dispLineTotalNum = isSolCurrency ? solLine.lineNetSOL : lineTotalNum;
                const dispReferentialNetLine = isSolCurrency ? solLine.referentialNetSOL : entry.referentialNetLine;
                const dispRegularPriceConIGV = isSolCurrency
                  ? (hasExplicitUnitPriceSol && entry.sapDisc > 0
                      ? Number((solUnitBaseNet * (1 - entry.sapDisc / 100) * 1.18).toFixed(2))
                      : Number((entry.regularPriceConIGV * tcVal).toFixed(2)))
                  : entry.regularPriceConIGV;
                const dispLineSavingsConIGV = isSolCurrency
                  ? (entry.isTaxOnly ? 0 : Math.max(0, Number(((entry.qty * dispListPriceConIGV) - dispLineTotalConIGV).toFixed(2))))
                  : lineSavingsConIGV;
                const dispLineMarginGainConIGV = isSolCurrency
                  ? ((entry.isTaxOnly || !entry.isSoldAboveRegular) ? 0 : Math.max(0, Number((dispLineTotalConIGV - (entry.qty * dispRegularPriceConIGV)).toFixed(2))))
                  : lineMarginGainConIGV;

                return {
                  ...entry,
                  lineTotalNum,
                  lineTotalConIGV,
                  lineSavingsConIGV,
                  lineMarginGainConIGV,
                  dispUnitPriceConIGV,
                  dispDiscountedUnitPrice,
                  dispListPriceConIGV,
                  dispItemPriceNet,
                  dispLineTotalConIGV,
                  dispLineTotalNum,
                  dispReferentialNetLine,
                  dispLineSavingsConIGV,
                  dispLineMarginGainConIGV,
                  isDirectNeto,
                };
              });

              const hasAnyTaxOnly = displayProducts.some((it) => isItemTaxOnly(it));
              const isTaxOnlyDrawerMode = Boolean(canToggleTaxOnly && (showTaxOnlyControls || hasAnyTaxOnly));

              return (
                <Box bg="white" p={{ base: 2.5, md: 3 }} borderRadius="lg" border="1px solid" borderColor="gray.200" boxShadow="xs" overflow="hidden" mb={2.5}>
                  {/* CABECERA GENERAL */}
                  <Flex justify="space-between" align="center" mb={2} gap={2} wrap="wrap">
                    <HStack spacing={2}>
                      <Text fontSize={{ base: "12px", md: "13px" }} fontWeight="900" color="gray.800" textTransform="uppercase" letterSpacing="wide">
                        ARTÍCULOS COTIZADOS
                      </Text>
                      <Badge colorScheme="blue" variant="solid" borderRadius="full" fontSize="11.5px" px={2} py={0.5}>
                        {displayProducts.length} {displayProducts.length === 1 ? "Item" : "Items"}
                      </Badge>
                      {outOfStockProducts.length > 0 && (
                        <Badge colorScheme="red" bg="#fee2e2" color="#991b1b" border="1px solid #fca5a5" borderRadius="full" fontSize="11.5px" px={2} py={0.5} fontWeight="900">
                          ⚠️ {outOfStockProducts.length} Sin Stock (Back Order)
                        </Badge>
                      )}
                    </HStack>
                    {canToggleTaxOnly && !isDrawerLockedByOther && (
                      <Flex
                        align="center"
                        gap={2}
                        px={2.5}
                        py={1}
                        borderRadius="lg"
                        bg={isTaxOnlyDrawerMode ? "orange.50" : "gray.50"}
                        border="1px solid"
                        borderColor={isTaxOnlyDrawerMode ? "orange.300" : "gray.200"}
                      >
                        <Switch
                          size="sm"
                          colorScheme="orange"
                          isChecked={isTaxOnlyDrawerMode}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setIsTaxOnlyConfirmOpen(true);
                            } else {
                              setShowTaxOnlyControls(false);
                            }
                          }}
                        />
                        <Text fontSize="11.5px" fontWeight="800" color={isTaxOnlyDrawerMode ? "orange.700" : "gray.700"} whiteSpace="nowrap">
                          ⚠️ Transferencia Gratuita
                        </Text>
                      </Flex>
                    )}
                  </Flex>

                  {/* TABLA 1: ARTÍCULOS COTIZADOS CON STOCK DISPONIBLE */}
                  {inStockProducts.length === 0 ? (
                    <Box p={4} textAlign="center" bg="gray.50" borderRadius="xl" border="1px dashed" borderColor="gray.300" mb={3}>
                      <Text fontSize="xs" color="gray.500" fontWeight="700">
                        Esta cotización no contiene artículos con stock físico disponible para facturación inmediata.
                      </Text>
                    </Box>
                  ) : (
                    <Box mb={outOfStockProducts.length > 0 ? 3 : 0}>
                      {/* Vista Móvil Tabla 1 */}
                      <Box display={{ base: "block", md: "none" }}>
                        <VStack align="stretch" spacing={3}>
                          {computedInStockProducts.map((entry, idx) => {
                            const {
                              item,
                              qty,
                              isSpecial,
                              isTaxOnly,
                              sapDisc,
                              promoDisc,
                              displayPromoDisc,
                              addDisc,
                              displayAddDisc,
                              totalDisc,
                              isVolume,
                              reqAppr,
                              isHigherMargin,
                              isSoldAboveRegular,
                              discountedUnitPrice,
                              listPriceConIGV,
                              unitPriceConIGV,
                              referentialNetLine,
                              lineTotalNum,
                              lineTotalConIGV,
                              lineSavingsConIGV,
                              lineMarginGainConIGV,
                              dispUnitPriceConIGV,
                              dispDiscountedUnitPrice,
                              dispListPriceConIGV,
                              dispItemPriceNet,
                              dispLineTotalConIGV,
                              dispLineTotalNum,
                              dispReferentialNetLine,
                              dispLineSavingsConIGV,
                              dispLineMarginGainConIGV,
                              isDirectNeto,
                              descText,
                            } = entry;

                            const hasEffectivePromoBadge = Boolean(
                              !isSpecial &&
                              !isSoldAboveRegular &&
                              (displayPromoDisc > 0 || item.promoPriceConIGV || item.U_US_PROMO)
                            );

                            return (
                              <Box
                                key={`m-in-${idx}`}
                                p={3}
                                bg="gray.50"
                                borderRadius="xl"
                                border="1px solid"
                                borderColor={isVolume ? "orange.300" : isSoldAboveRegular ? "emerald.300" : hasEffectivePromoBadge ? "amber.300" : "gray.200"}
                              >
                                <Flex justify="space-between" align="start" gap={2} mb={1}>
                                  <Badge colorScheme="blue" variant="solid" fontSize="11.5px" borderRadius="md" px={1.5} fontFamily="mono">
                                    {item.itemCode || item.code || item.id || "ART"}
                                  </Badge>
                                  <VStack align="end" spacing={0}>
                                    <HStack spacing={1.5}>
                                      {isDirectNeto && (
                                        <Badge bg="blue.50" color="blue.700" border="1px solid" borderColor="blue.200" fontSize="8.5px" px={1.5} py={0} borderRadius="sm" fontWeight="900">
                                          NETO OC
                                        </Badge>
                                      )}
                                      <Text fontSize="xs" fontWeight="900" color={isTaxOnly ? "purple.700" : "emerald.900"} fontFamily="mono">
                                        {currSym}{formatThousands(dispLineTotalConIGV)}
                                      </Text>
                                    </HStack>
                                    <Text fontSize="10px" color="gray.500" fontWeight="700" fontFamily="mono">
                                      {isTaxOnly
                                        ? `Solo IGV (Ref. ${currSym}${formatThousands(dispReferentialNetLine)})`
                                        : isDirectNeto
                                          ? `${qty} ${qty === 1 ? "ud" : "uds"} × ${currSym}${formatThousands(dispDiscountedUnitPrice)} neto + IGV`
                                          : `c/IGV • Neto: ${currSym}${formatThousands(dispLineTotalNum)}`}
                                    </Text>
                                    {!isTaxOnly && isSoldAboveRegular && dispLineMarginGainConIGV > 0.01 ? (
                                      <Badge colorScheme="green" bg="#dcfce7" color="#166534" fontSize="9.5px" px={1.5} py={0} borderRadius="full" fontWeight="800">
                                        Mayor margen +{currSym}{formatThousands(dispLineMarginGainConIGV)}
                                      </Badge>
                                    ) : !isTaxOnly && dispLineSavingsConIGV > 0.01 && (
                                      <Badge colorScheme="red" bg="#fee2e2" color="#b91c1c" fontSize="9.5px" px={1.5} py={0} borderRadius="full" fontWeight="800">
                                        Dto. {currSym}{formatThousands(dispLineSavingsConIGV)}
                                      </Badge>
                                    )}
                                  </VStack>
                                </Flex>

                                <VStack align="start" spacing={1} mb={1.5}>
                                  <Text fontSize="11.5px" fontWeight="700" color="gray.900" noOfLines={2} lineHeight="1.3" title={descText}>
                                    {descText}
                                  </Text>
                                  {isSoldAboveRegular && (
                                    <Badge bg="emerald.600" color="white" fontSize="11px" px={1.5} py={0.2} borderRadius="md" fontWeight="900">
                                      ✨ MAYOR MARGEN (+{Math.abs(displayAddDisc).toFixed(2)}% vs SAP)
                                    </Badge>
                                  )}
                                  {hasEffectivePromoBadge && (
                                    <Badge
                                      bg="#fef3c7"
                                      color="#92400e"
                                      border="1px solid"
                                      borderColor="#fcd34d"
                                      fontSize="10.5px"
                                      px={2}
                                      py={0.5}
                                      borderRadius="md"
                                      fontWeight="800"
                                      whiteSpace="normal"
                                      wordBreak="break-word"
                                      maxW="100%"
                                      lineHeight="1.25"
                                      textTransform="none"
                                    >
                                      🏷️ {item.campaignName || "Oferta del Mes"} · -{totalDisc}% · {currSym}{formatThousands(dispUnitPriceConIGV)} c/IGV
                                    </Badge>
                                  )}
                                  {isVolume && (
                                    <Badge bg="#ea580c" color="white" fontSize="11px" px={1.5} py={0.2} borderRadius="md" fontWeight="900">
                                      🔥 MAYOREO ESPECIAL ({totalDisc}%)
                                    </Badge>
                                  )}
                                  {isItemTaxOnly(item) && (
                                    <Badge colorScheme="pink" bg="#be185d" color="white" fontSize="11px" px={1.5} py={0.5} borderRadius="md" fontWeight="900" maxW="full" whiteSpace="normal" wordBreak="break-word">
                                      🎁 TRANSFERENCIA GRATUITA (SOLO IGV)
                                    </Badge>
                                  )}
                                  {isTaxOnlyDrawerMode && (
                                    <Flex
                                      align="center"
                                      gap={2}
                                      mt={1}
                                      px={2}
                                      py={1}
                                      borderRadius="md"
                                      bg={isItemTaxOnly(item) ? "purple.50" : "gray.50"}
                                      border="1px solid"
                                      borderColor={isItemTaxOnly(item) ? "purple.200" : "gray.200"}
                                      w="fit-content"
                                    >
                                      <Switch
                                        size="sm"
                                        colorScheme="purple"
                                        isChecked={isItemTaxOnly(item)}
                                        isDisabled={isUpdatingTaxOnly}
                                        onChange={(e) => handleToggleItemTaxOnly(item, e.target.checked)}
                                      />
                                      <Text fontSize="11px" fontWeight="700" color={isItemTaxOnly(item) ? "purple.700" : "gray.600"}>
                                        Gratuita / Solo IGV
                                      </Text>
                                    </Flex>
                                  )}
                                </VStack>

                                <Grid templateColumns={displayPromoDisc > 0 ? "repeat(4, 1fr)" : "repeat(3, 1fr)"} gap={1} fontSize="11.5px" bg="white" p={2} borderRadius="lg" border="1px solid" borderColor="gray.200" mb={1.5}>
                                  <Box textAlign="center">
                                    <Text color="gray.500" fontWeight="700" fontSize="11px">Desc. SAP</Text>
                                    <Badge colorScheme="green" fontSize="11px">{sapDisc}%</Badge>
                                  </Box>
                                  {displayPromoDisc > 0 && (
                                    <Box textAlign="center" borderLeft="1px solid" borderColor="gray.200">
                                      <Text color="gray.500" fontWeight="700" fontSize="11px">Promo</Text>
                                      <Badge bg="#fef3c7" color="#92400e" fontSize="11px" fontWeight="800">-{displayPromoDisc.toFixed(2)}%</Badge>
                                    </Box>
                                  )}
                                  <Box textAlign="center" borderLeft="1px solid" borderRight="1px solid" borderColor="gray.200">
                                    <Text color="gray.500" fontWeight="700" fontSize="11px">
                                      {displayAddDisc < 0 ? "Margen" : "Desc. Adic."}
                                    </Text>
                                    <Badge
                                      colorScheme={displayAddDisc > 0 ? "purple" : displayAddDisc < 0 ? "green" : "gray"}
                                      bg={displayAddDisc < 0 ? "emerald.100" : undefined}
                                      color={displayAddDisc < 0 ? "emerald.900" : undefined}
                                      fontSize="11px"
                                    >
                                      {displayAddDisc > 0 ? `+${Number(displayAddDisc).toFixed(2)}%` : displayAddDisc < 0 ? `${Number(displayAddDisc).toFixed(2)}%` : "0%"}
                                    </Badge>
                                  </Box>
                                  <Box textAlign="center">
                                    <Text color="gray.500" fontWeight="700" fontSize="11px">Desc. Total</Text>
                                    <Badge colorScheme={isVolume ? "orange" : "blue"} fontSize="11px" fontWeight="900">{totalDisc}%</Badge>
                                  </Box>
                                </Grid>

                                <Flex justify="space-between" align="center" fontSize="11px" color="gray.600" pt={1.5} borderTop="1px dashed" borderColor="gray.200" wrap="wrap" gap={1}>
                                  <Text>Cant: <Text as="span" fontWeight="800" color="gray.900">{item.quantity} uds</Text></Text>
                                  <Text>
                                    P. Unit (c/IGV):{" "}
                                    {totalDisc > 0 ? (
                                      <Text as="span">
                                        <Text as="s" color="gray.400" fontSize="11.5px" mr={1}>{currSym}{formatThousands(dispListPriceConIGV)}</Text>
                                        <Text as="span" fontWeight="950" color="#047857">
                                          {currSym}{formatThousands(dispUnitPriceConIGV)}
                                        </Text>
                                        <Text as="span" fontSize="11px" color="gray.500" fontWeight="700"> /u</Text>
                                        <Text as="span" fontSize="10px" color="gray.400" fontWeight="600" ml={1}>(Neto: {currSym}{formatThousands(dispDiscountedUnitPrice)})</Text>
                                      </Text>
                                    ) : (
                                      <Text as="span">
                                        <Text as="span" fontWeight="800" color="gray.900">{currSym}{formatThousands(dispUnitPriceConIGV)} /u</Text>
                                        <Text as="span" fontSize="10px" color="gray.400" fontWeight="600" ml={1}>(Neto: {currSym}{formatThousands(dispItemPriceNet)})</Text>
                                      </Text>
                                    )}
                                  </Text>
                                  <Badge
                                    colorScheme={
                                      isQuoteApproved
                                        ? "green"
                                        : isFinalRejected
                                        ? (reqAppr ? "red" : "gray")
                                        : isObserved
                                        ? (reqAppr ? "yellow" : "gray")
                                        : isVolume
                                        ? "orange"
                                        : reqAppr
                                        ? "orange"
                                        : "green"
                                    }
                                    fontSize="11px"
                                    px={1.5}
                                    borderRadius="md"
                                    fontWeight="800"
                                  >
                                    {isQuoteApproved
                                      ? (reqAppr ? "✅ Aprobado" : "🟢 Estándar")
                                      : isFinalRejected
                                      ? (reqAppr ? "❌ Rechazado" : "⚪ Estándar")
                                      : isObserved
                                      ? (reqAppr ? "⚠️ Observado" : "🟢 Estándar")
                                      : isVolume
                                      ? "🔥 Mayoreo"
                                      : reqAppr
                                      ? "⚠️ Req. Aprobación"
                                      : isHigherMargin
                                      ? "✨ Mayor Margen"
                                      : "🟢 Estándar"}
                                  </Badge>
                                </Flex>
                              </Box>
                            );
                          })}
                        </VStack>
                      </Box>

                      {/* Vista Escritorio Tabla 1 */}
                      <Box display={{ base: "none", md: "block" }}>
                        <TableContainer border="1px solid" borderColor="gray.200" borderRadius="md" overflowX="auto">
                          <Table variant="simple" size="sm" sx={{ "th, td": { py: "3px" } }}>
                            <Thead bg="gray.50">
                              <Tr>
                                <Th fontSize="11.5px" color="gray.600" px={2.5} py={2} whiteSpace="nowrap">Código</Th>
                                <Th fontSize="11.5px" color="gray.600" px={2.5} py={2} minW="160px" maxW="280px">Descripción</Th>
                                <Th fontSize="11.5px" textAlign="right" color="gray.600" px={2} py={2} whiteSpace="nowrap">Cant.</Th>
                                <Th fontSize="11.5px" textAlign="right" color="gray.600" px={2.5} py={2} whiteSpace="nowrap">Precio Unit. (c/IGV)</Th>
                                <Th fontSize="11.5px" textAlign="center" color="gray.600" px={2} py={2} whiteSpace="nowrap">Desc. SAP</Th>
                                <Th fontSize="11.5px" textAlign="center" color="gray.600" px={2} py={2} whiteSpace="nowrap">Desc. Adic.</Th>
                                <Th fontSize="11.5px" textAlign="center" color="gray.600" px={2} py={2} whiteSpace="nowrap">Desc. Total</Th>
                                <Th fontSize="11.5px" textAlign="center" color="gray.600" px={2} py={2} whiteSpace="nowrap">¿Aprobación?</Th>
                                <Th fontSize="11.5px" textAlign="right" color="gray.600" px={2.5} py={2} whiteSpace="nowrap">Total doc. (c/IGV)</Th>
                              </Tr>
                            </Thead>
                            <Tbody fontSize="xs">
                              {computedInStockProducts.map((entry, idx) => {
                                const {
                                  item,
                                  qty,
                                  isSpecial,
                                  isTaxOnly,
                                  sapDisc,
                                  promoDisc,
                                  displayPromoDisc,
                                  addDisc,
                                  displayAddDisc,
                                  totalDisc,
                                  isVolume,
                                  reqAppr,
                                  isSoldAboveRegular,
                                  discountedUnitPrice,
                                  listPriceConIGV,
                                  unitPriceConIGV,
                                  referentialNetLine,
                                  lineTotalNum,
                                  lineTotalConIGV,
                                  lineSavingsConIGV,
                                  lineMarginGainConIGV,
                                  dispUnitPriceConIGV,
                                  dispDiscountedUnitPrice,
                                  dispListPriceConIGV,
                                  dispItemPriceNet,
                                  dispLineTotalConIGV,
                                  dispLineTotalNum,
                                  dispReferentialNetLine,
                                  dispLineSavingsConIGV,
                                  dispLineMarginGainConIGV,
                                  isDirectNeto,
                                  descText,
                                } = entry;

                                const hasEffectivePromoBadge = Boolean(
                                  !isSpecial &&
                                  !isSoldAboveRegular &&
                                  (displayPromoDisc > 0 || item.promoPriceConIGV || item.U_US_PROMO)
                                );

                                return (
                                  <Tr key={`in-${idx}`} _hover={{ bg: "gray.50" }}>
                                    <Td fontWeight="800" color="gray.700" fontFamily="mono" px={2} fontSize="11.5px" whiteSpace="nowrap">
                                      {item.itemCode || item.code || item.id || "ART"}
                                    </Td>
                                    <Td fontWeight="600" color="gray.900" px={2} minW="160px" maxW="260px" whiteSpace="normal">
                                      <VStack align="start" spacing={0.5}>
                                        <Text fontSize="11.5px" lineHeight="1.2" noOfLines={2} title={descText}>
                                          {descText}
                                        </Text>
                                        {(isSpecial || item.campaignName === "Convenio Cliente") && (
                                          <Badge bg="teal.600" color="white" fontSize="11px" px={1.5} py={0} borderRadius="sm" fontWeight="900">
                                            🏢 CONVENIO CLIENTE: -{totalDisc}% DTO
                                          </Badge>
                                        )}
                                        {isSoldAboveRegular && (
                                          <Badge bg="emerald.600" color="white" fontSize="11px" px={1.5} py={0} borderRadius="sm" fontWeight="900">
                                            ✨ MAYOR MARGEN (+{Math.abs(displayAddDisc).toFixed(2)}% vs SAP)
                                          </Badge>
                                        )}
                                        {hasEffectivePromoBadge && (
                                          <Badge
                                            bg="#fef3c7"
                                            color="#92400e"
                                            border="1px solid"
                                            borderColor="#fcd34d"
                                            fontSize="10.5px"
                                            px={2}
                                            py={0.5}
                                            borderRadius="sm"
                                            fontWeight="800"
                                            whiteSpace="normal"
                                            wordBreak="break-word"
                                            maxW="100%"
                                            lineHeight="1.25"
                                            textTransform="none"
                                            title={item.campaignName || "Oferta del Mes"}
                                          >
                                            🏷️ {item.campaignName || "Oferta del Mes"} · -{totalDisc}% · {currSym}{formatThousands(dispUnitPriceConIGV)} c/IGV
                                          </Badge>
                                        )}
                                        {isVolume && (
                                          <Badge bg="#ea580c" color="white" fontSize="11px" px={1.5} py={0} borderRadius="sm" fontWeight="900">
                                            🔥 MAYOREO ({totalDisc}%)
                                          </Badge>
                                        )}
                                        {isItemTaxOnly(item) && (
                                          <Badge colorScheme="pink" bg="#be185d" color="white" fontSize="11px" px={1.5} py={0} borderRadius="sm" fontWeight="900">
                                            🎁 TRANSFERENCIA GRATUITA (SOLO IGV)
                                          </Badge>
                                        )}
                                        {isTaxOnlyDrawerMode && (
                                          <Flex
                                            align="center"
                                            gap={2}
                                            mt={1}
                                            px={2}
                                            py={0.5}
                                            borderRadius="md"
                                            bg={isItemTaxOnly(item) ? "purple.50" : "gray.50"}
                                            border="1px solid"
                                            borderColor={isItemTaxOnly(item) ? "purple.200" : "gray.200"}
                                            w="fit-content"
                                          >
                                            <Switch
                                              size="sm"
                                              colorScheme="purple"
                                              isChecked={isItemTaxOnly(item)}
                                              isDisabled={isUpdatingTaxOnly}
                                              onChange={(e) => handleToggleItemTaxOnly(item, e.target.checked)}
                                            />
                                            <Text fontSize="11px" fontWeight="700" color={isItemTaxOnly(item) ? "purple.700" : "gray.600"} whiteSpace="nowrap">
                                              Gratuita / Solo IGV
                                            </Text>
                                          </Flex>
                                        )}
                                      </VStack>
                                    </Td>
                                    <Td textAlign="right" fontWeight="800" px={1.5} fontSize="11px">{item.quantity}</Td>
                                    <Td textAlign="right" px={2} whiteSpace="nowrap">
                                      {totalDisc > 0 ? (
                                        <VStack align="flex-end" spacing={0}>
                                          <HStack spacing={1} justify="flex-end" align="baseline">
                                            <Text fontSize="9.5px" color="gray.400" fontWeight="600">Antes:</Text>
                                            <Text as="s" fontSize="10.5px" color="gray.400" fontWeight="600" title="Precio original de lista con IGV">
                                              {currSym}{formatThousands(dispListPriceConIGV)}
                                            </Text>
                                          </HStack>
                                          <HStack spacing={0.5} justify="flex-end" align="baseline">
                                            <Text fontWeight="950" fontSize="12px" color="#047857" title="Precio unitario con IGV">
                                              {currSym}{formatThousands(dispUnitPriceConIGV)}
                                            </Text>
                                            <Text fontSize="10px" color="gray.500" fontWeight="700">
                                              /u
                                            </Text>
                                          </HStack>
                                          <Text fontSize="9.5px" color="gray.400" fontWeight="600" title="Base unitaria sin IGV (SAP)">
                                            Neto: {currSym}{formatThousands(dispDiscountedUnitPrice)}
                                          </Text>
                                        </VStack>
                                      ) : (
                                        <VStack align="flex-end" spacing={0}>
                                          <HStack spacing={0.5} justify="flex-end" align="baseline">
                                            <Text fontWeight="800" fontSize="12px" color="gray.800" title="Precio unitario con IGV">
                                              {currSym}{formatThousands(dispUnitPriceConIGV)}
                                            </Text>
                                            <Text fontSize="10px" color="gray.500" fontWeight="700">
                                              /u
                                            </Text>
                                          </HStack>
                                          <Text fontSize="9.5px" color="gray.400" fontWeight="600" title="Base unitaria sin IGV (SAP)">
                                            Neto: {currSym}{formatThousands(dispItemPriceNet)}
                                          </Text>
                                        </VStack>
                                      )}
                                    </Td>
                                    <Td textAlign="center" px={2}>
                                      <Badge colorScheme="green" fontSize="11px" px={2.5} py={0.5} borderRadius="md" fontWeight="800">{sapDisc}%</Badge>
                                    </Td>
                                    <Td textAlign="center" px={2}>
                                      <VStack spacing={0.5}>
                                        {displayPromoDisc > 0 && (
                                          <Badge bg="#fef3c7" color="#92400e" fontSize="11px" px={2} py={0.5} borderRadius="md" fontWeight="800" whiteSpace="nowrap">
                                            Promo -{displayPromoDisc.toFixed(2)}%
                                          </Badge>
                                        )}
                                        <Badge
                                          colorScheme={displayAddDisc > 0 ? "purple" : displayAddDisc < 0 ? "green" : "gray"}
                                          fontSize="11px"
                                          px={2.5}
                                          py={0.5}
                                          borderRadius="md"
                                          fontWeight="800"
                                          title={displayAddDisc < 0 ? `Mayor margen comercial (${displayAddDisc}%).` : undefined}
                                        >
                                          {displayAddDisc > 0 ? `+${Number(displayAddDisc).toFixed(2)}%` : displayAddDisc < 0 ? `${Number(displayAddDisc).toFixed(2)}%` : "0%"}
                                        </Badge>
                                      </VStack>
                                    </Td>
                                    <Td textAlign="center" fontWeight="900" px={2}>
                                      <Badge colorScheme={isVolume ? "orange" : "blue"} fontSize="11px" px={2.5} py={0.5} borderRadius="md" fontWeight="900">
                                        {totalDisc}%
                                      </Badge>
                                    </Td>
                                    <Td textAlign="center" px={1.5}>
                                      <Badge
                                        colorScheme={
                                          isQuoteApproved
                                            ? "green"
                                            : isFinalRejected
                                            ? (reqAppr ? "red" : "gray")
                                            : isObserved
                                            ? (reqAppr ? "yellow" : "gray")
                                            : isVolume
                                            ? "orange"
                                            : reqAppr
                                            ? "orange"
                                            : "green"
                                        }
                                        fontSize="11px"
                                        px={1.5}
                                        py={0}
                                        borderRadius="full"
                                        fontWeight="800"
                                      >
                                        {isQuoteApproved
                                          ? (reqAppr ? "✅ APROBADO" : "🟢 NO")
                                          : isFinalRejected
                                          ? (reqAppr ? "❌ RECHAZADO" : "⚪ NO")
                                          : isObserved
                                          ? (reqAppr ? "⚠️ OBSERVADO" : "🟢 NO")
                                          : isVolume
                                          ? "🔥 MAYOREO"
                                          : reqAppr
                                          ? "⚠️ REQUIERE"
                                          : "🟢 NO"}
                                      </Badge>
                                    </Td>
                                    <Td textAlign="right" px={2} whiteSpace="nowrap">
                                      {isTaxOnly ? (
                                        <VStack align="flex-end" spacing={0}>
                                          <Text fontWeight="950" color="purple.700" fontFamily="mono" fontSize="12px" title="Solo se cobra el IGV (18%)">
                                            {currSym}{formatThousands(dispLineTotalConIGV)}
                                          </Text>
                                          <Text fontSize="9.5px" color="purple.600" fontWeight="700">
                                            Solo IGV (Ref. {currSym}{formatThousands(dispReferentialNetLine)})
                                          </Text>
                                        </VStack>
                                      ) : (
                                        <VStack align="flex-end" spacing={0}>
                                          <HStack spacing={1.5}>
                                            {isDirectNeto && (
                                              <Badge bg="blue.50" color="blue.700" border="1px solid" borderColor="blue.200" fontSize="8.5px" px={1.5} py={0} borderRadius="sm" fontWeight="900">
                                                NETO OC
                                              </Badge>
                                            )}
                                            <Text fontWeight="950" color="emerald.900" fontFamily="mono" fontSize="12px" title="Total de línea con IGV incluido">
                                              {currSym}{formatThousands(dispLineTotalConIGV)}
                                            </Text>
                                          </HStack>
                                          <Text fontSize="9.5px" color="gray.500" fontWeight="700">
                                            {isDirectNeto
                                              ? `${qty} ${qty === 1 ? "ud" : "uds"} × ${currSym}${formatThousands(dispDiscountedUnitPrice)} neto + IGV`
                                              : `${qty} ${qty === 1 ? "ud" : "uds"} × ${currSym}${formatThousands(dispUnitPriceConIGV)}`}
                                          </Text>
                                          <Text fontSize="9.5px" color="gray.400" fontWeight="600" fontFamily="mono">
                                            Neto: {currSym}{formatThousands(dispLineTotalNum)}
                                          </Text>
                                          {isSoldAboveRegular && dispLineMarginGainConIGV > 0.01 ? (
                                            <Badge colorScheme="green" bg="#dcfce7" color="#166534" fontSize="9px" px={1.5} py={0} borderRadius="full" fontWeight="800" mt={0.5}>
                                              Mayor margen +{currSym}{formatThousands(dispLineMarginGainConIGV)}
                                            </Badge>
                                          ) : dispLineSavingsConIGV > 0.01 && (
                                            <Badge colorScheme="red" bg="#fee2e2" color="#b91c1c" fontSize="9px" px={1.5} py={0} borderRadius="full" fontWeight="800" mt={0.5}>
                                              Descuento {currSym}{formatThousands(dispLineSavingsConIGV)}
                                            </Badge>
                                          )}
                                        </VStack>
                                      )}
                                    </Td>
                                  </Tr>
                                );
                              })}
                            </Tbody>
                          </Table>
                        </TableContainer>
                      </Box>
                    </Box>
                  )}

                  {/* TABLA 2: ARTÍCULOS SIN STOCK (DEMANDA BACK ORDER) - SEPARADA DEBAJO NOMÁS */}
                  {outOfStockProducts.length > 0 && (
                    <Box mt={2} pt={0.5}>
                      {/* CABECERA DE DEMANDA BACK ORDER (Diseño Responsivo Antidesbordamiento) */}
                      <Box mb={1.5} p={{ base: 2, md: 2 }} bg="#fff5f5" borderRadius="lg" border="1px solid #fecaca">
                        <Flex justify="space-between" align="center" wrap="wrap" gap={1.5} mb={0.5}>
                          <Badge colorScheme="red" variant="solid" bg="#dc2626" color="white" fontSize="11.5px" px={2} py={0.2} borderRadius="full" fontWeight="900">
                            ⚠️ CÓDIGOS SIN STOCK (DEMANDA BACK ORDER)
                          </Badge>
                          <Badge colorScheme="red" bg="#fee2e2" color="#991b1b" border="1px solid #fca5a5" fontSize="11.5px" fontWeight="900" px={2} py={0.2} borderRadius="full">
                            {outOfStockProducts.length} {outOfStockProducts.length === 1 ? "artículo" : "artículos"}
                          </Badge>
                        </Flex>
                        <Text fontSize={{ base: "11.5px", md: "11.5px" }} color="#991b1b" fontWeight="600" lineHeight="1.3">
                          Almacén 014 • Registrados para Importaciones (no se facturan ni suman al total de la cotización)
                        </Text>
                      </Box>

                      {/* Vista Móvil Tabla 2 */}
                      <Box display={{ base: "block", md: "none" }}>
                        <VStack align="stretch" spacing={2.5}>
                          {outOfStockProducts.map((p, idx) => {
                            const pCode = p.itemCode || p.code || p.id || p.productCode || "ART";
                            const pName = p.description || p.ItemDescription || p.name || p.productName || "Artículo Sin Stock";
                            const qty = Number(p.quantity ?? 1);

                            return (
                              <Box key={`m-out-${idx}`} p={3} bg="#fff5f5" borderRadius="xl" border="1px solid #fecaca" boxShadow="xs">
                                <Flex justify="space-between" align="center" mb={1}>
                                  <Badge fontFamily="mono" fontSize="11.5px" fontWeight="900" colorScheme="red">
                                    {pCode}
                                  </Badge>
                                  <Badge colorScheme="red" variant="solid" bg="#dc2626" fontSize="11px" px={2} py={0.5} borderRadius="md">
                                    BACK ORDER
                                  </Badge>
                                </Flex>
                                <Text fontSize="xs" fontWeight="800" color="gray.900" mb={2}>
                                  {pName}
                                </Text>
                                <Flex justify="space-between" align="center" pt={1.5} borderTop="1px dashed #fecaca" fontSize="11px">
                                  <Text color="gray.600">Cant: <Text as="span" fontWeight="900" color="gray.900">{qty} uds</Text></Text>
                                  <Badge colorScheme="red" bg="#fee2e2" color="#991b1b" fontSize="11px">
                                    Sin Stock (Alm. 014)
                                  </Badge>
                                </Flex>
                              </Box>
                            );
                          })}
                        </VStack>
                      </Box>

                      {/* Vista Escritorio Tabla 2 */}
                      <Box display={{ base: "none", md: "block" }}>
                        <TableContainer border="1.5px solid" borderColor="#fecaca" borderRadius="md" bg="white" overflowX="auto">
                          <Table variant="simple" size="sm" sx={{ "th, td": { py: "3px" } }}>
                            <Thead bg="#fee2e2">
                              <Tr>
                                <Th fontSize="11px" color="#991b1b" fontWeight="900" px={2}>Código</Th>
                                <Th fontSize="11px" color="#991b1b" fontWeight="900" px={2}>Descripción</Th>
                                <Th fontSize="11px" color="#991b1b" fontWeight="900" textAlign="center" px={2}>Cant. Solicitada</Th>
                                <Th fontSize="11px" color="#991b1b" fontWeight="900" textAlign="center" px={2}>Estado Almacén</Th>
                                <Th fontSize="11px" color="#991b1b" fontWeight="900" textAlign="right" px={2}>Destino Operativo</Th>
                              </Tr>
                            </Thead>
                            <Tbody fontSize="xs">
                              {outOfStockProducts.map((p, idx) => {
                                const pCode = p.itemCode || p.code || p.id || p.productCode || "ART";
                                const pName = p.description || p.ItemDescription || p.name || p.productName || "Artículo Sin Stock";
                                const qty = Number(p.quantity ?? 1);
                                const pSigla = p.sigla || p.Sigla || p.marca || "";

                                return (
                                  <Tr key={`backorder-t2-${idx}`} _hover={{ bg: "#fff5f5" }} borderBottom="1px solid #fee2e2">
                                    <Td fontWeight="900" color="#991b1b" fontFamily="mono" px={2.5}>
                                      {pCode}
                                    </Td>
                                    <Td fontWeight="600" color="gray.900" px={2} minW="110px" maxW="200px" whiteSpace="normal">
                                      <VStack align="start" spacing={0.5}>
                                        <Text fontSize="11px" lineHeight="1.3" noOfLines={2} title={pName}>{pName}</Text>
                                        <HStack spacing={1} wrap="wrap">
                                          <Badge colorScheme="red" bg="#fee2e2" color="#991b1b" border="1px solid #fca5a5" fontSize="11px" px={1.5} py={0.2} borderRadius="md" fontWeight="800">
                                            ⚠️ SIN STOCK (PENDIENTE A IMPORTACIÓN)
                                          </Badge>
                                          {pSigla && (
                                            <Badge colorScheme="blue" variant="subtle" fontSize="11px" px={1.5} py={0.2} borderRadius="md" fontWeight="800">
                                              {pSigla}
                                            </Badge>
                                          )}
                                        </HStack>
                                      </VStack>
                                    </Td>
                                    <Td textAlign="center" fontWeight="900" px={2}>
                                      <Badge colorScheme="gray" bg="gray.100" color="gray.800" fontSize="11px" px={2} py={0.5} borderRadius="md" fontWeight="900">
                                        {qty} {qty === 1 ? "ud" : "uds"}
                                      </Badge>
                                    </Td>
                                    <Td textAlign="center" px={2}>
                                      <Badge colorScheme="red" variant="solid" bg="#dc2626" color="white" fontSize="11.5px" fontWeight="900" px={2} py={0.5} borderRadius="md">
                                        ⚠️ STK: 0 (Sin Stock)
                                      </Badge>
                                    </Td>
                                    <Td textAlign="right" px={2.5}>
                                      <Badge colorScheme="red" bg="#fee2e2" color="#991b1b" border="1px solid #fca5a5" fontSize="11.5px" fontWeight="900" px={2.5} py={0.5} borderRadius="full">
                                        📦 Demanda Back Order (Importaciones)
                                      </Badge>
                                    </Td>
                                  </Tr>
                                );
                              })}
                            </Tbody>
                          </Table>
                        </TableContainer>
                      </Box>
                    </Box>
                  )}

                  {/* BLOQUE INFERIOR: HISTORIAL DE ACTIVIDAD (A SU COSTADO EN DESKTOP) Y RESUMEN DEL DOCUMENTO */}
                  {(() => {
                    const computedGrossUSD = inStockProducts.reduce((acc, it) => acc + (Number(it.quantity || 1) * Number(it.price || 0)), 0);
                    const computedNetUSD = inStockProducts.reduce((acc, it) => acc + (Number(it.lineTotal || 0)), 0);
                    const grossUSD = calcRes.grossSubtotalUSD > 0 ? calcRes.grossSubtotalUSD : (computedGrossUSD > 0 ? computedGrossUSD : subtotalUSD);
                    const netUSD = subtotalUSD > 0 ? subtotalUSD : (calcRes.subtotalUSD > 0 ? calcRes.subtotalUSD : computedNetUSD);
                    const discountUSD = Math.max(0, Number((grossUSD - netUSD).toFixed(2)));
                    const discountPct = grossUSD > 0 ? Number(((discountUSD / grossUSD) * 100).toFixed(1)) : 0;

                    const currentQuote = effectiveQuote || quote || {};
                    const hasVoucherData = Boolean(
                      currentQuote?.opNum || currentQuote?.U_VS_OPNUM || currentQuote?.pathImg || currentQuote?.paymentImg || currentQuote?.voucherUrl ||
                      (currentQuote?.attachments && currentQuote?.attachments.length > 0)
                    );

                    return (
                      <Grid
                        templateColumns={{ base: "1fr", lg: "minmax(0, 1fr) 365px" }}
                        gap={3}
                        mt={2.5}
                        alignItems="stretch"
                      >
                        {/* COLUMNA IZQUIERDA: Comprobante de pago (si existe) + Historial de Actividad */}
                        <GridItem order={{ base: 2, lg: 1 }} minW="0" display="flex" flexDirection="column">
                          <VStack align="stretch" spacing={2.5} flex="1" h="full">
                            {/* Comprobante de Pago y Anexos (si existe) */}
                            {hasVoucherData && (
                              <Box p={3.5} borderRadius="xl" border="1.5px solid" borderColor="purple.200" bg="purple.50" boxShadow="xs">
                                <Flex justify="space-between" align="center" mb={2}>
                                  <HStack spacing={2}>
                                    <Text fontSize="15px">💳</Text>
                                    <Text fontSize="xs" fontWeight="900" color="purple.900" textTransform="uppercase">
                                      Comprobante / Constancia de Pago
                                    </Text>
                                  </HStack>
                                  {(currentQuote?.opNum || currentQuote?.U_VS_OPNUM) && (
                                    <Badge colorScheme="purple" variant="solid" fontSize="11.5px" px={2} py={0.5} borderRadius="md" fontWeight="900">
                                      OP: {currentQuote?.opNum || currentQuote?.U_VS_OPNUM}
                                    </Badge>
                                  )}
                                </Flex>

                                {(currentQuote?.pathImg || currentQuote?.paymentImg || currentQuote?.voucherUrl) && (
                                  <Box mt={1.5} p={2} bg="white" borderRadius="lg" border="1px solid" borderColor="purple.200">
                                    <img
                                      src={
                                        typeof (currentQuote.pathImg || currentQuote.paymentImg || currentQuote.voucherUrl) === 'string' && (currentQuote.pathImg || currentQuote.paymentImg || currentQuote.voucherUrl).startsWith('blob:')
                                          ? (currentQuote.pathImg || currentQuote.paymentImg || currentQuote.voucherUrl)
                                          : `${import.meta.env.VITE_API_URL || ''}/quoteModule/${currentQuote.pathImg || currentQuote.paymentImg || currentQuote.voucherUrl}`
                                      }
                                      alt="Comprobante de pago"
                                      style={{ maxHeight: "160px", width: "100%", objectFit: "contain", borderRadius: "6px" }}
                                    />
                                  </Box>
                                )}

                                {currentQuote?.attachments && currentQuote?.attachments.length > 0 && (
                                  <Box mt={2}>
                                    <Text fontSize="11.5px" fontWeight="800" color="purple.800" textTransform="uppercase" mb={1}>
                                      📎 Anexos de Resguardo ({currentQuote.attachments.length}):
                                    </Text>
                                    <VStack align="stretch" spacing={1}>
                                      {currentQuote.attachments.map((att, aIdx) => (
                                        <HStack key={aIdx} p={1.5} bg="white" borderRadius="md" border="1px solid" borderColor="purple.200" justify="space-between">
                                          <Text fontSize="xs" fontWeight="600" color="gray.700" isTruncated>{att.name}</Text>
                                          {att.size && <Badge fontSize="11px">{att.size}</Badge>}
                                        </HStack>
                                      ))}
                                    </VStack>
                                  </Box>
                                )}
                              </Box>
                            )}

                            {/* Historial de Actividad Comercial */}
                            <Box bg="white" p={{ base: 3, md: 4 }} borderRadius="xl" border="1.5px solid" borderColor="gray.200" boxShadow="xs" flex="1" display="flex" flexDirection="column">
                              <Flex justify="space-between" align="center" mb={2.5} pb={2} borderBottom="1px solid" borderColor="gray.100" wrap="wrap" gap={2}>
                                <HStack spacing={2}>
                                  <Flex w="26px" h="26px" borderRadius="md" bg="emerald.50" color="#126C36" align="center" justify="center" flexShrink={0}>
                                    <History className="w-4 h-4 stroke-[2.5]" />
                                  </Flex>
                                  <Text fontSize="13px" fontWeight="900" color="gray.700" textTransform="uppercase" letterSpacing="wider">
                                    Historial de Actividad
                                  </Text>
                                  <Badge colorScheme="emerald" variant="subtle" fontSize="11.5px" px={2} py={0.5} borderRadius="full" fontWeight="800">
                                    {historyLog.length} {historyLog.length === 1 ? "registro" : "registros"}
                                  </Badge>
                                </HStack>
                              </Flex>

                              <Box
                                maxH="114px"
                                flex="1"
                                overflowY="auto"
                                pr={1}
                                sx={{
                                  scrollbarWidth: "thin",
                                  "&::-webkit-scrollbar": { width: "4px" },
                                  "&::-webkit-scrollbar-thumb": { bg: "gray.300", borderRadius: "full" }
                                }}
                              >
                                {historyLog.length === 0 ? (
                                  <Box p={3} textAlign="center" bg="gray.50" borderRadius="lg" border="1px dashed" borderColor="gray.200">
                                    <Text fontSize="xs" color="gray.500" fontWeight="600">
                                      No hay registros de actividad disponibles.
                                    </Text>
                                  </Box>
                                ) : (
                                  <VStack align="stretch" spacing={1} position="relative" pl={1}>
                                    <Box position="absolute" top="11.5px" bottom="11.5px" left="13px" w="1.5px" bg="gray.200" zIndex={0} />

                                    {historyLog.map((log, idx) => {
                                      let dotColor = "#ea580c";
                                      let bgCircle = "#fff7ed";
                                      let tagText = log.status || "EVENTO";
                                      let tagScheme = "orange";
                                      let NodeIconComponent = Clock;

                                      if (log.status === "APROBADO" || log.status === "APROBADO_COMERCIAL") {
                                        dotColor = "#059669";
                                        bgCircle = "#ecfdf5";
                                        tagScheme = "green";
                                        tagText = "APROBADO";
                                        NodeIconComponent = CheckCircle2;
                                      } else if (log.status === "CERRADO") {
                                        dotColor = "#ea580c";
                                        bgCircle = "#fff7ed";
                                        tagScheme = "orange";
                                        tagText = "CERRADO SAP";
                                        NodeIconComponent = Lock;
                                      } else if (log.status === "FACTURADO") {
                                        dotColor = "#1d4ed8";
                                        bgCircle = "#eff6ff";
                                        tagScheme = "blue";
                                        tagText = "FACTURADO SAP";
                                        NodeIconComponent = Receipt;
                                      } else if (log.status === "EMITIDO" || log.status === "EMITIDO_SAP" || log.status === "PEDIDO_EMITIDO") {
                                        dotColor = "#0284c7";
                                        bgCircle = "#f0f9ff";
                                        tagScheme = "blue";
                                        tagText = "EMITIDO SAP";
                                        NodeIconComponent = Zap;
                                      } else if (log.status === "RECHAZADO") {
                                        dotColor = "#dc2626";
                                        bgCircle = "#fef2f2";
                                        tagScheme = "red";
                                        tagText = "RECHAZADO";
                                        NodeIconComponent = XCircle;
                                      } else if (log.status === "OBSERVADO" || log.status === "EN_EDICION") {
                                        dotColor = "#d97706";
                                        bgCircle = "#fffbeb";
                                        tagScheme = "orange";
                                        tagText = "OBSERVADO";
                                        NodeIconComponent = AlertTriangle;
                                      } else if (log.status === "VISTO") {
                                        dotColor = "#7c3aed";
                                        bgCircle = "#f5f3ff";
                                        tagScheme = "purple";
                                        tagText = "VISTO";
                                        NodeIconComponent = Eye;
                                      } else if (log.status === "ENVIADO") {
                                        dotColor = "#2563eb";
                                        bgCircle = "#eff6ff";
                                        tagScheme = "blue";
                                        tagText = "ENVIADO";
                                        NodeIconComponent = Send;
                                      } else if (log.status === "GENERADO" || log.status === "BORRADOR" || log.status === "DRAFT") {
                                        dotColor = "#64748b";
                                        bgCircle = "#f8fafc";
                                        tagScheme = "gray";
                                        tagText = "BORRADOR";
                                        NodeIconComponent = FileText;
                                      }

                                      const rawNote = String(log.note || "Cambio de estado comercial");
                                      let cleanNote = rawNote.replace(/^[👁️⚠️✅❌📝⚡🚀🏛️]\s*/u, "").trim();
                                      let detailNote = null;

                                      if (cleanNote.startsWith("Observación:")) {
                                        detailNote = cleanNote.replace(/^Observación:\s*/, "").trim();
                                        cleanNote = "Cotización devuelta con observación";
                                      } else if (cleanNote.startsWith("Rechazo:")) {
                                        detailNote = cleanNote.replace(/^Rechazo:\s*/, "").trim();
                                        cleanNote = "Cotización rechazada";
                                      }

                                      return (
                                        <Flex
                                          key={idx}
                                          align="start"
                                          gap={2.5}
                                          zIndex={1}
                                          position="relative"
                                          py={1.5}
                                          px={2}
                                          borderRadius="md"
                                          _hover={{ bg: "gray.50" }}
                                          transition="background 0.15s ease"
                                        >
                                          <Flex
                                            w="18px"
                                            h="18px"
                                            borderRadius="full"
                                            bg={bgCircle}
                                            border="1.5px solid"
                                            borderColor={dotColor}
                                            color={dotColor}
                                            align="center"
                                            justify="center"
                                            flexShrink={0}
                                            boxShadow="xs"
                                            mt={0.5}
                                          >
                                            <NodeIconComponent className="w-2.5 h-2.5" />
                                          </Flex>

                                          <Box flex="1" minW="0">
                                            <Flex align="center" justify="space-between" wrap="wrap" gap={1.5}>
                                              <HStack spacing={2} minW="0" flex="1" wrap="wrap">
                                                <Badge
                                                  colorScheme={tagScheme}
                                                  fontSize="11.5px"
                                                  px={1.5}
                                                  py={0.2}
                                                  borderRadius="md"
                                                  fontWeight="800"
                                                  flexShrink={0}
                                                >
                                                  {tagText}
                                                </Badge>
                                                <Text fontSize="12px" fontWeight="700" color="gray.800" isTruncated title={cleanNote}>
                                                  {cleanNote}
                                                </Text>
                                                {log.user && (
                                                  <Text as="span" fontSize="11px" color="gray.500" fontWeight="500" flexShrink={0}>
                                                    • {log.user}
                                                  </Text>
                                                )}
                                              </HStack>

                                              <HStack spacing={1} color="gray.400" fontSize="11.5px" fontWeight="600" flexShrink={0}>
                                                <Clock className="w-3 h-3 text-gray-400" />
                                                <Text whiteSpace="nowrap">{formatLogTime(log.timestamp)}</Text>
                                              </HStack>
                                            </Flex>

                                            {detailNote && (
                                              <Box mt={1} p={1.5} px={2} bg="#fffbeb" borderLeft="2.5px solid #f59e0b" borderRadius="sm">
                                                <Text fontSize="11px" color="#92400e" fontWeight="600">
                                                  {detailNote}
                                                </Text>
                                              </Box>
                                            )}
                                          </Box>
                                        </Flex>
                                      );
                                    })}
                                  </VStack>
                                )}
                              </Box>
                            </Box>
                          </VStack>
                        </GridItem>

                        {/* COLUMNA DERECHA: RESUMEN DEL DOCUMENTO (Exacto a SapQuotationForm) */}
                        <GridItem order={{ base: 1, lg: 2 }} minW="0" alignSelf={!hasVoucherData ? "stretch" : "start"}>
                          <Box
                            bg="linear-gradient(135deg, #064e3b 0%, #0f5132 100%)"
                            color="#ffffff"
                            p={{ base: 3.5, sm: 4 }}
                            borderRadius="xl"
                            boxShadow="0 4px 14px -2px rgba(15, 81, 50, 0.35)"
                            border="1px solid"
                            borderColor="rgba(255,255,255,0.15)"
                            w="100%"
                            maxW="100%"
                            overflow="hidden"
                            h={{ base: "auto", lg: !hasVoucherData ? "100%" : "auto" }}
                            display="flex"
                            flexDirection="column"
                          >
                            <Text fontSize={{ base: "12px", sm: "13px" }} fontWeight="900" textTransform="uppercase" letterSpacing="wider" color="#a7f3d0" mb={3}>
                              RESUMEN DEL DOCUMENTO
                            </Text>

                            <VStack align="stretch" spacing={2.5} fontSize="12.5px" flex="1" minW={0}>
                              {/* Valor Venta Neto (con conteo de ítems con stock) */}
                              <Flex justify="space-between" align="center" gap={3} color="#ecfdf5" minW={0}>
                                <Text fontWeight="600" minW={0} lineHeight="1.3">
                                  Valor Venta Neto ({inStockProducts.length} {inStockProducts.length === 1 ? 'ítem con stock' : 'ítems con stock'})
                                </Text>
                                <Text fontWeight="800" fontFamily="mono" whiteSpace="nowrap" textAlign="right" flexShrink={0}>
                                  {isSolCurrency ? `S/ ${formatThousands(subtotalSOL)}` : `USD ${formatThousands(netUSD)}`}
                                </Text>
                              </Flex>

                              {/* Back Order row */}
                              {outOfStockProducts.length > 0 && (
                                <Flex justify="space-between" align="center" gap={2} bg="rgba(239, 68, 68, 0.25)" px={2} py={1} borderRadius="md" border="1px solid rgba(248, 113, 113, 0.4)" minW={0}>
                                  <Text fontSize="11.5px" fontWeight="700" color="#fecaca" minW={0}>
                                    📦 Sin Stock ({outOfStockProducts.length} {outOfStockProducts.length === 1 ? 'ítem' : 'ítems'}):
                                  </Text>
                                  <Badge colorScheme="red" bg="#dc2626" color="white" fontSize="10.5px" px={1.5} py={0.2} borderRadius="sm" fontWeight="800" whiteSpace="nowrap" flexShrink={0}>
                                    BACK ORDER
                                  </Badge>
                                </Flex>
                              )}

                              {/* I.G.V. 18% oficial */}
                              <Flex justify="space-between" align="center" gap={3} color="#a7f3d0" minW={0}>
                                <Text fontWeight="700" minW={0}>I.G.V. (18%)</Text>
                                <Text fontWeight="800" fontFamily="mono" whiteSpace="nowrap" textAlign="right" flexShrink={0}>
                                  {isSolCurrency ? `+S/ ${formatThousands(igvSOL)}` : `+USD ${formatThousands(igvUSD)}`}
                                </Text>
                              </Flex>

                              <Box mt="auto" pt={2} minW={0}>
                                <Divider borderColor="rgba(255,255,255,0.25)" mb={2} />

                                {/* TOTAL A PAGAR */}
                                {(() => {
                                  const totalDisplayStr = isSolCurrency
                                    ? `S/ ${formatThousands(grandTotalSOL)}`
                                    : `USD ${formatThousands(grandTotalUSD)}`;
                                  const dynamicTotalFontSize =
                                    totalDisplayStr.length > 14
                                      ? { base: "sm", sm: "md" }
                                      : totalDisplayStr.length > 11
                                        ? { base: "md", sm: "lg" }
                                        : { base: "lg", sm: "xl" };
                                  return (
                                    <Flex justify="space-between" align="center" gap={2.5} wrap="nowrap" minW={0}>
                                      <Text
                                        fontSize={{ base: "11px", sm: "xs" }}
                                        fontWeight="900"
                                        color="#e6f4ea"
                                        textTransform="uppercase"
                                        letterSpacing="tight"
                                        whiteSpace="nowrap"
                                        flexShrink={0}
                                      >
                                        TOTAL A PAGAR
                                      </Text>
                                      <Text
                                        fontSize={dynamicTotalFontSize}
                                        fontWeight="950"
                                        color="#fef08a"
                                        fontFamily="mono"
                                        textShadow="0 2px 11px rgba(0,0,0,0.3)"
                                        whiteSpace="nowrap"
                                        textAlign="right"
                                        flexShrink={0}
                                      >
                                        {totalDisplayStr}
                                      </Text>
                                    </Flex>
                                  );
                                })()}
                              </Box>
                            </VStack>
                          </Box>
                        </GridItem>
                      </Grid>
                    );
                  })()}
                </Box>
              );
            })()}
          </DrawerBody>
          <DrawerFooter bg="gray.50" borderTop="1px solid" borderColor="gray.200" py={{ base: 2.5, md: 2.5 }} px={{ base: 3, md: 5 }}>
            <Flex
              display={{ base: "grid", md: "flex" }}
              gridTemplateColumns={{ base: "repeat(2, minmax(0, 1fr))", md: "none" }}
              flexWrap={{ md: "wrap" }}
              justify="space-between"
              align="center"
              w="100%"
              gap={{ base: 2, md: 3 }}
            >
              <HStack display={{ base: "contents", md: "flex" }} spacing={{ base: 2, md: 2.5 }} wrap="wrap" align="center">
                {/* Botón Unificado Compartir: Ver Talonario (PDF) y Enviar por WhatsApp */}
                <Box minW={0} w={{ base: "full", md: "auto" }}>
                  <Menu isLazy placement="top-start">
                    <MenuButton
                      as={Button}
                      size="sm"
                      variant="outline"
                      borderColor="#bbf7d0"
                      color="#15803d"
                      bg="#f0fdf4"
                      _hover={{ bg: "#dcfce7", borderColor: "#86efac", transform: "translateY(-1px)" }}
                      leftIcon={<Share2 className="w-3.5 h-3.5 md:w-4 md:h-4 text-emerald-600 shrink-0" />}
                      rightIcon={<ChevronDown className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                      fontWeight="800"
                      borderRadius="lg"
                      px={{ base: 2.5, md: 5 }}
                      h={{ base: "36px", md: "42px" }}
                      w={{ base: "full", md: "auto" }}
                      minW={0}
                      maxW="100%"
                      fontSize={{ base: "11.5px", md: "13.5px" }}
                    >
                      Compartir
                    </MenuButton>
                    <Portal>
                      <MenuList minW="210px" py={1.5} borderRadius="xl" boxShadow="xl" borderColor="gray.200" zIndex={2000} rootProps={{ zIndex: 2000 }}>
                        <MenuItem
                          icon={<FileText className="w-4 h-4 text-teal-600" />}
                          onClick={() =>
                            setPdfQuote({
                              ...effectiveQuote,
                              products: displayProducts,
                              totals: { ...effectiveQuote.totals, ...calcRes },
                            })
                          }
                          fontSize="sm"
                          fontWeight="700"
                          py={2}
                        >
                          Ver Talonario (PDF)
                        </MenuItem>
                        <MenuItem
                          icon={<MessageSquare className="w-4 h-4 text-green-600" />}
                          onClick={() =>
                            setWhatsAppQuote({
                              ...effectiveQuote,
                              products: displayProducts,
                              totals: { ...effectiveQuote.totals, ...calcRes },
                            })
                          }
                          fontSize="sm"
                          fontWeight="700"
                          py={2}
                        >
                          Enviar por WhatsApp
                        </MenuItem>
                      </MenuList>
                    </Portal>
                  </Menu>
                </Box>

                {/* Botón exclusivo para Administrador: Ver Trama JSON SAP */}
                {isRealAdmin && (
                  <Button
                    colorScheme="purple"
                    variant="outline"
                    size="sm"
                    leftIcon={<Code2 className="w-3.5 h-3.5 md:w-4 md:h-4 text-purple-600 shrink-0" />}
                    onClick={() => setIsJsonModalOpen(true)}
                    fontWeight="800"
                    borderRadius="lg"
                    h={{ base: "36px", md: "42px" }}
                    w={{ base: "full", md: "auto" }}
                    minW={0}
                    maxW="100%"
                    overflow="hidden"
                    px={{ base: 2.5, md: 5 }}
                    fontSize={{ base: "11.5px", md: "13.5px" }}
                    title="Inspector Técnico: Ver Trama JSON para SAP Service Layer (Solo Administrador)"
                  >
                    <Text as="span" isTruncated display={{ base: "inline", md: "none" }}>JSON SAP</Text>
                    <Text as="span" isTruncated display={{ base: "none", md: "inline" }}>Ver JSON SAP</Text>
                  </Button>
                )}
              </HStack>
              <HStack display={{ base: "contents", md: "flex" }} spacing={{ base: 2, md: 2.5 }} wrap="wrap" align="center">
                {isAdminUser && !isAlreadySyncedToSap && (isPendingQuote || isApprovedQuote) && (
                  requiresGerenciaForTaxOnly ? (
                    isPendingGerencia ? (
                      <Button
                        size="sm"
                        colorScheme="purple"
                        variant="outline"
                        borderColor="purple.400"
                        color="purple.800"
                        bg="purple.50"
                        leftIcon={<Clock className="w-3.5 h-3.5 md:w-4 md:h-4 text-purple-600 shrink-0" />}
                        isDisabled={true}
                        _disabled={{ opacity: 0.95, cursor: "default" }}
                        fontWeight="800"
                        borderRadius="lg"
                        h={{ base: "36px", md: "42px" }}
                        w={{ base: "full", md: "auto" }}
                        minW={0}
                        maxW="100%"
                        overflow="hidden"
                        px={{ base: 2.5, md: 5 }}
                        fontSize={{ base: "11.5px", md: "13.5px" }}
                      >
                        <Text as="span" isTruncated display={{ base: "inline", md: "none" }}>En espera (Juan)</Text>
                        <Text as="span" isTruncated display={{ base: "none", md: "inline" }}>Esperando Aprobación de Juan (SAP)</Text>
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        bg="#7e22ce"
                        _hover={{ bg: "#6b21a8" }}
                        color="white"
                        leftIcon={<ShieldCheck className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" />}
                        isLoading={isEscalatingGerencia}
                        loadingText="Enviando..."
                        isDisabled={isDrawerLockedByOther || isEscalatingGerencia}
                        title={isDrawerLockedByOther ? `Bloqueado: En revisión activa por ${drawerLockCheck.lockInfo?.lockedByUsername}` : "Transferencia Gratuita: valida y deriva a Gerencia (Juan) para emisión final a SAP"}
                        onClick={handleEscalateTaxOnlyToGerencia}
                        fontWeight="900"
                        borderRadius="lg"
                        h={{ base: "36px", md: "42px" }}
                        w={{ base: "full", md: "auto" }}
                        minW={0}
                        maxW="100%"
                        overflow="hidden"
                        px={{ base: 2.5, md: 6 }}
                        fontSize={{ base: "11.5px", md: "13.5px" }}
                        boxShadow="0 4px 12px rgba(126,34,206,0.3)"
                      >
                        <Text as="span" isTruncated display={{ base: "inline", md: "none" }}>Enviar a Juan</Text>
                        <Text as="span" isTruncated display={{ base: "none", md: "inline" }}>👑 Validar y Enviar a Gerencia (Juan)</Text>
                      </Button>
                    )
                  ) : (
                    <Button
                      size="sm"
                      bg="#0f5132"
                      _hover={{ bg: "#093822" }}
                      color="white"
                      leftIcon={<Zap className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" />}
                      isLoading={isSyncingSap}
                      loadingText="Emitiendo..."
                      isDisabled={isDrawerLockedByOther || isSyncingSap}
                      title={isDrawerLockedByOther ? `Bloqueado: En revisión activa por ${drawerLockCheck.lockInfo?.lockedByUsername}` : ""}
                      onClick={handleSyncToSap}
                      fontWeight="900"
                      borderRadius="lg"
                      h={{ base: "36px", md: "42px" }}
                      w={{ base: "full", md: "auto" }}
                      minW={0}
                      maxW="100%"
                      overflow="hidden"
                      px={{ base: 2.5, md: 6 }}
                      fontSize={{ base: "11.5px", md: "13.5px" }}
                      boxShadow="0 4px 12px rgba(15,81,50,0.3)"
                    >
                      <Text as="span" isTruncated display={{ base: "inline", md: "none" }}>Aprobar y Emitir</Text>
                      <Text as="span" isTruncated display={{ base: "none", md: "inline" }}>
                        {isPendingGerencia ? "👑 Aprobar (Gerencia) y Emitir a SAP" : "⚡ Aprobar y Emitir a SAP"}
                      </Text>
                    </Button>
                  )
                )}

                {isAdminUser && isAlreadySyncedToSap && (
                  <Button
                    size="sm"
                    colorScheme="green"
                    variant="outline"
                    borderColor="green.500"
                    color="green.700"
                    bg="green.50"
                    leftIcon={<CheckCircle2 className="w-3.5 h-3.5 md:w-4 md:h-4 text-green-600 shrink-0" />}
                    isDisabled={true}
                    _disabled={{ opacity: 0.95, cursor: "default" }}
                    fontWeight="800"
                    borderRadius="lg"
                    h={{ base: "36px", md: "42px" }}
                    w={{ base: "full", md: "auto" }}
                    minW={0}
                    maxW="100%"
                    overflow="hidden"
                    px={{ base: 2.5, md: 4 }}
                    fontSize={{ base: "11.5px", md: "13.5px" }}
                    title={`Emitido en SAP (Doc #${syncedDocNum || effectiveQuote.sapDocNum || "OK"})`}
                  >
                    <Text as="span" isTruncated display={{ base: "inline", md: "none" }}>
                      Emitido #{syncedDocNum || effectiveQuote.sapDocNum || "OK"}
                    </Text>
                    <Text as="span" isTruncated display={{ base: "none", md: "inline" }}>
                      Emitido en SAP (Doc #{syncedDocNum || effectiveQuote.sapDocNum || "OK"})
                    </Text>
                  </Button>
                )}

                {isAdminUser && isAlreadySyncedToSap ? (
                  <Button
                    size="sm"
                    colorScheme="teal"
                    bg="#0f5132"
                    _hover={{ bg: "#093822" }}
                    color="white"
                    fontWeight="900"
                    borderRadius="lg"
                    h={{ base: "36px", md: "42px" }}
                    w={{ base: "full", md: "auto" }}
                    minW={0}
                    maxW="100%"
                    overflow="hidden"
                    px={{ base: 2.5, md: 5 }}
                    fontSize={{ base: "11.5px", md: "13.5px" }}
                    gridColumn={{
                      base: !isRealAdmin ? "span 2" : "auto",
                      md: "auto",
                    }}
                    rightIcon={<ArrowRight className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" />}
                    onClick={() => {
                      onClose();
                      navigate("/historyquotes");
                    }}
                  >
                    <Text as="span" isTruncated display={{ base: "inline", md: "none" }}>
                      Ir al Historial
                    </Text>
                    <Text as="span" isTruncated display={{ base: "none", md: "inline" }}>
                      Ir al Historial de Cotizaciones
                    </Text>
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    borderRadius="lg"
                    h={{ base: "36px", md: "42px" }}
                    w={{ base: "full", md: "auto" }}
                    minW={0}
                    maxW="100%"
                    overflow="hidden"
                    px={{ base: 2.5, md: 5 }}
                    fontSize={{ base: "11.5px", md: "13.5px" }}
                    gridColumn={{
                      base: !isRealAdmin && isAdminUser && (isPendingQuote || isApprovedQuote) ? "span 2" : "auto",
                      md: "auto",
                    }}
                    onClick={onClose}
                    fontWeight="700"
                  >
                    Cerrar
                  </Button>
                )}
              </HStack>
            </Flex>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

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

      {/* Modal Inspector Técnico JSON SAP (Solo Administrador) */}
      {isRealAdmin && (
        <SapPayloadJsonModal
          isOpen={isJsonModalOpen}
          onClose={() => setIsJsonModalOpen(false)}
          quote={{
            ...effectiveQuote,
            products: displayProducts,
            totals: { ...effectiveQuote.totals, ...calcRes },
            DocNum: sapSyncResult?.docNum || effectiveQuote.DocNum,
            sapDocNum: sapSyncResult?.docNum || effectiveQuote.sapDocNum,
            sapData: sapSyncResult || effectiveQuote.sapData
          }}
        />
      )}

      {/* Modal Obligatorio de Motivo de Rechazo */}
      <RejectReasonModal
        isOpen={isRejectModalOpen}
        onClose={() => setIsRejectModalOpen(false)}
        quoteId={quote.docNumber || quote.id}
        onConfirmReject={handleConfirmReject}
      />

      {/* Modal de Devolución con Observación */}
      <ObserveReasonModal
        isOpen={isObserveModalOpen}
        onClose={() => setIsObserveModalOpen(false)}
        quote={effectiveQuote}
        onConfirmObserve={(targetQuoteOrReason, maybeReason) => {
          const reasonText = typeof maybeReason === "string" ? maybeReason.trim() : (typeof targetQuoteOrReason === "string" ? targetQuoteOrReason.trim() : "Cotización observada para corrección");
          if (onUpdateStatus) {
            onUpdateStatus(effectiveQuote, "OBSERVADO", reasonText);
          }
          toast({
            title: "💬 Cotización Devuelta con Observación",
            description: `Se notificó al vendedor para que corrija: ${reasonText}`,
            status: "warning",
            duration: 5000,
            isClosable: true,
            position: "top-right"
          });
          onClose();
        }}
      />

      {/* Modal de Subsanación y Reenvío (RN-03: nota obligatoria mín 10 chars) */}
      <Modal
        isOpen={isResubmitModalOpen}
        onClose={() => setIsResubmitModalOpen(false)}
        isCentered
        size={{ base: "full", md: "md" }}
        scrollBehavior="inside"
      >
        <ModalOverlay bg="blackAlpha.600" />
        <ModalContent
          borderRadius={{ base: "none", md: "2xl" }}
          overflow="hidden"
          mx={{ base: 0, md: 3 }}
          maxW={{ base: "100vw", md: "28rem" }}
        >
          <ModalHeader
            bg="orange.500"
            color="white"
            fontSize={{ base: "md", md: "sm" }}
            fontWeight="900"
            py={3}
            px={{ base: 4, md: 6 }}
          >
            <HStack spacing={2}>
              <RotateCcw className="w-4 h-4" />
              <Text>Subsanar y Reenviar Cotización</Text>
            </HStack>
          </ModalHeader>
          <ModalCloseButton color="white" mt={1} w={{ base: "44px", md: "32px" }} h={{ base: "44px", md: "32px" }} />

          <ModalBody py={5} px={{ base: 4, md: 5 }}>
            <VStack spacing={4} align="stretch">
              <Alert status="warning" borderRadius="lg" fontSize={{ base: "13px", md: "xs" }}>
                <AlertIcon />
                Explica detalladamente qué corregiste para subsanar el rechazo.
                El administrador recibirá una notificación con tu nota.
              </Alert>

              {/* Recordatorio del motivo de rechazo original */}
              <Box bg="red.50" border="1px solid" borderColor="red.200" p={3} borderRadius="lg">
                <Text fontSize={{ base: "11px", md: "11.5px" }} fontWeight="800" color="red.700" textTransform="uppercase" mb={1}>
                  Motivo de Rechazo Original:
                </Text>
                <Text fontSize={{ base: "13px", md: "xs" }} color="red.800" fontStyle="italic" fontWeight="600" overflowWrap="anywhere">
                  "{quote.rejectionReason || "No especificado"}"
                </Text>
              </Box>

              <FormControl isRequired>
                <FormLabel fontSize={{ base: "13px", md: "xs" }} fontWeight="800" color="gray.700">
                  ¿Qué corregiste? (obligatorio)
                </FormLabel>
                <Textarea
                  value={resubmitNote}
                  onChange={(e) => setResubmitNote(e.target.value)}
                  placeholder="Ej: Se adjuntó el nuevo comprobante de pago N° 1234567 por el monto correcto de S/180.00. Se actualizó la cantidad del producto X de 2 a 3 unidades..."
                  minH={{ base: "140px", md: "110px" }}
                  fontSize={{ base: "md", md: "xs" }}
                  borderColor={resubmitNote.trim().length > 0 && resubmitNote.trim().length < 10 ? "red.400" : "gray.300"}
                  focusBorderColor="orange.400"
                  resize="vertical"
                />
                <FormHelperText
                  fontSize={{ base: "12px", md: "11.5px" }}
                  color={resubmitNote.trim().length < 10 ? "red.600" : "green.700"}
                  fontWeight="700"
                >
                  {resubmitNote.trim().length < 10
                    ? `Mínimo 10 caracteres. (${resubmitNote.trim().length}/10)`
                    : `✓ Nota válida (${resubmitNote.trim().length} caracteres)`
                  }
                </FormHelperText>
              </FormControl>
            </VStack>
          </ModalBody>

          <ModalFooter
            borderTop="1px solid"
            borderColor="gray.100"
            gap={3}
            px={{ base: 4, md: 6 }}
            flexDirection={{ base: "column-reverse", sm: "row" }}
          >
            <Button
              variant="ghost"
              size={{ base: "md", md: "sm" }}
              w={{ base: "full", sm: "auto" }}
              onClick={() => setIsResubmitModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              colorScheme="orange"
              size={{ base: "md", md: "sm" }}
              w={{ base: "full", sm: "auto" }}
              fontWeight="800"
              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
              onClick={handleResubmit}
              isDisabled={resubmitNote.trim().length < 10}
            >
              ✅ Confirmar Reenvío
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      {/* MODAL DE ANIMACIÓN / PROCESO DE SINCRONIZACIÓN CON SAP (MINIATURA) */}
      <Modal
        isOpen={isSyncingSap}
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
                boxShadow="0 11px 18px -3px rgba(5, 150, 105, 0.45)"
              >
                <ChakraIcon as={Zap} boxSize="22px" />
              </Flex>

              <VStack spacing={0.5}>
                <Text fontSize="sm" fontWeight="900" color="gray.800" letterSpacing="-0.01em">
                  Sincronizando con SAP...
                </Text>
                <Text fontSize="11.5px" fontWeight="600" color="gray.500" isTruncated maxW="240px">
                  Emitiendo Orden de Venta oficial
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
                <Text fontSize="11.5px" fontWeight="700" color="gray.600" isTruncated maxW="220px">
                  Validando datos fiscales SUNAT...
                </Text>
              </HStack>
            </VStack>
          </ModalBody>
        </ModalContent>
      </Modal>

      {/* MODAL DE CONFIRMACIÓN EXITOSA DE EMISIÓN A SAP B1 (SIN BLOQUES DE JSON BRUTO) */}
      <Modal
        isOpen={isSapSuccessModalOpen}
        onClose={() => setIsSapSuccessModalOpen(false)}
        size="lg"
        isCentered
        motionPreset="slideInBottom"
      >
        <ModalOverlay bg="blackAlpha.700" />
        <ModalContent maxW={{ base: "95vw", md: "680px" }} borderRadius="3xl" overflow="hidden" boxShadow="0 25px 50px -12px rgba(5, 150, 105, 0.35)" border="1px solid" borderColor="#a7f3d0">
          {/* Header Superior con Gradiente Esmeralda */}
          <ModalHeader bg="linear-gradient(135deg, #059669 0%, #047857 50%, #0f766e 100%)" color="white" py={5} px={6}>
            <HStack justify="space-between" align="center">
              <HStack spacing={3}>
                <Flex
                  w="36px"
                  h="36px"
                  borderRadius="xl"
                  bg="whiteAlpha.200"
                  align="center"
                  justify="center"
                  border="1px solid"
                  borderColor="whiteAlpha.400"
                >
                  <ChakraIcon as={Sparkles} boxSize="20px" color="yellow.300" />
                </Flex>
                <Box>
                  <Text fontSize="md" fontWeight="900" letterSpacing="-0.02em" color="white">
                    ¡Orden de Venta Emitida en SAP B1!
                  </Text>
                  <Text fontSize="11px" fontWeight="600" color="#d1fae5">
                    Transacción Oficial en BD {sapSyncResult?.companyDB || "SBO_AJUSTES_2025"}
                  </Text>
                </Box>
              </HStack>
              <Badge bg="white" color="#047857" fontSize="12px" px={3} py={1} borderRadius="full" fontWeight="900" boxShadow="sm">
                SAP B1 OFICIAL
              </Badge>
            </HStack>
          </ModalHeader>
          <ModalCloseButton color="white" mt={2} _hover={{ bg: "whiteAlpha.300" }} />

          <ModalBody p={6} bg="gray.50">
            <VStack spacing={5} align="stretch">
              {/* Tarjeta Hero del Número de Orden SAP */}
              <Box
                bg="white"
                p={5}
                borderRadius="2xl"
                border="2px solid"
                borderColor="#6ee7b7"
                boxShadow="0 4px 15px rgba(5, 150, 105, 0.08)"
                textAlign="center"
                position="relative"
                overflow="hidden"
              >
                <Box
                  position="absolute"
                  top="-20px"
                  right="-20px"
                  w="100px"
                  h="100px"
                  borderRadius="full"
                  bg="#ecfdf5"
                  zIndex={0}
                />

                <VStack spacing={2} position="relative" zIndex={1}>
                  <HStack justify="center" spacing={2}>
                    <Flex
                      w="44px"
                      h="44px"
                      borderRadius="full"
                      bg="#d1fae5"
                      color="#047857"
                      align="center"
                      justify="center"
                    >
                      <ChakraIcon as={CheckCircle2} boxSize="28px" />
                    </Flex>
                  </HStack>

                  <Text fontSize="xs" fontWeight="800" color="gray.500" textTransform="uppercase" letterSpacing="wider">
                    Número Oficial de Orden SAP (DocNum)
                  </Text>

                  <HStack justify="center" spacing={3}>
                    <Text fontSize="3xl" fontWeight="900" color="#065f46" fontFamily="mono" letterSpacing="-0.03em">
                      #{sapSyncResult?.docNum || "—"}
                    </Text>
                    <Button
                      size="xs"
                      colorScheme="teal"
                      variant="outline"
                      leftIcon={<ChakraIcon as={hasCopiedDocNum ? Check : Copy} />}
                      onClick={() => {
                        if (sapSyncResult?.docNum) {
                          navigator.clipboard.writeText(String(sapSyncResult.docNum));
                          setHasCopiedDocNum(true);
                          setTimeout(() => setHasCopiedDocNum(false), 2000);
                          toast({
                            title: "N° SAP Copiado",
                            description: `DocNum #${sapSyncResult.docNum} copiado al portapapeles.`,
                            status: "info",
                            duration: 2000,
                          });
                        }
                      }}
                      fontWeight="800"
                      borderRadius="lg"
                    >
                      {hasCopiedDocNum ? "Copiado" : "Copiar"}
                    </Button>
                  </HStack>

                  <HStack spacing={2} justify="center">
                    <Badge colorScheme="teal" variant="subtle" fontSize="11px" px={2.5} py={0.5} borderRadius="md" fontWeight="800">
                      DocEntry Interno: {sapSyncResult?.docEntry || "—"}
                    </Badge>
                    <Badge colorScheme="purple" variant="subtle" fontSize="11px" px={2.5} py={0.5} borderRadius="md" fontWeight="800">
                      Vendedor ID: {sapSyncResult?.salesPersonCode ?? (effectiveQuote?.SlpCode || "9")}
                    </Badge>
                  </HStack>
                </VStack>
              </Box>

              {/* Grid de Datos Resumidos */}
              <Box bg="white" p={4} borderRadius="xl" border="1px solid" borderColor="gray.200" boxShadow="xs">
                <Grid templateColumns="repeat(2, 1fr)" gap={3}>
                  <Box p={2.5} bg="gray.50" borderRadius="lg">
                    <HStack spacing={1.5} mb={0.5}>
                      <ChakraIcon as={Building2} boxSize="13px" color="gray.500" />
                      <Text fontSize="11.5px" fontWeight="700" color="gray.500" textTransform="uppercase">Cliente</Text>
                    </HStack>
                    <Text fontSize="xs" fontWeight="900" color="gray.800" isTruncated maxW="200px">
                      {sapSyncResult?.cardName || effectiveQuote?.clientName || "—"}
                    </Text>
                    <Text fontSize="11.5px" fontWeight="700" color="gray.500">
                      RUC/DNI: {sapSyncResult?.cardCode || effectiveQuote?.clientDocument || "—"}
                    </Text>
                  </Box>

                  <Box p={2.5} bg="gray.50" borderRadius="lg">
                    <HStack spacing={1.5} mb={0.5}>
                      <ChakraIcon as={User} boxSize="13px" color="gray.500" />
                      <Text fontSize="11.5px" fontWeight="700" color="gray.500" textTransform="uppercase">Vendedor Asignado</Text>
                    </HStack>
                    <Text fontSize="xs" fontWeight="900" color="blue.800" isTruncated maxW="200px">
                      {effectiveQuote?.sellerName || "Vendedor Autorizado"}
                    </Text>
                    <Text fontSize="11.5px" fontWeight="700" color="gray.500">
                      Código SAP: ID {sapSyncResult?.salesPersonCode ?? (effectiveQuote?.SlpCode || "—")}
                    </Text>
                  </Box>

                  <Box p={2.5} bg="#ecfdf5" borderRadius="lg" border="1px solid" borderColor="#a7f3d0">
                    <Text fontSize="11.5px" fontWeight="700" color="#065f46" textTransform="uppercase">Importe Total SAP</Text>
                    <Text fontSize="md" fontWeight="900" color="#064e3b" fontFamily="mono">
                      {normalizeCurrency(sapSyncResult?.docCurrency || quoteCurrency) === "SOL"
                        ? `S/ ${formatThousands(Number(sapSyncResult?.docTotalSOL ?? grandTotalSOL ?? 0))} SOL`
                        : `$${formatThousands(Number(sapSyncResult?.docTotalUSD ?? sapSyncResult?.docTotal ?? effectiveQuote?.totals?.grandTotalUSD ?? 0))} USD`}
                    </Text>
                  </Box>

                  <Box p={2.5} bg="purple.50" borderRadius="lg" border="1px solid" borderColor="purple.200">
                    <Text fontSize="11.5px" fontWeight="700" color="purple.800" textTransform="uppercase">Condición Comercial</Text>
                    <Text fontSize="xs" fontWeight="900" color="purple.900">
                      {effectiveQuote?.saleCondition || "CONTADO"}
                    </Text>
                    <Text fontSize="11.5px" fontWeight="700" color="purple.700">
                      {formatPaymentTerms(effectiveQuote?.paymentType || effectiveQuote?.selectedPaymentType, effectiveQuote?.saleCondition) || "Estándar SAP B1"}
                    </Text>
                  </Box>
                </Grid>
              </Box>

              {/* Nota Informativa de Consola */}
              <Alert status="info" variant="subtle" borderRadius="xl" p={3} bg="blue.50" border="1px solid" borderColor="blue.200">
                <AlertIcon color="blue.500" boxSize="15px" />
                <Text fontSize="11px" color="blue.900" fontWeight="600">
                  <Text as="span" fontWeight="800">💡 Auditoría Técnica:</Text> La trama completa JSON enviada y la respuesta oficial de SAP Service Layer fueron registradas en la consola del navegador (F12).
                </Text>
              </Alert>
            </VStack>
          </ModalBody>

          <ModalFooter bg="white" borderTop="1px solid" borderColor="gray.200" py={4} px={{ base: 4, md: 6 }}>
            <Flex w="full" justify="space-between" align="center" flexWrap="wrap" gap={3}>
              <HStack spacing={2.5} flexWrap="wrap">
                <Button
                  variant="outline"
                  colorScheme="gray"
                  size="sm"
                  fontWeight="700"
                  leftIcon={<ChakraIcon as={FileText} />}
                  onClick={() => {
                    setPdfQuote({
                      ...effectiveQuote,
                      products: displayProducts,
                      totals: { ...effectiveQuote.totals, ...calcRes },
                      DocNum: sapSyncResult?.docNum || effectiveQuote.DocNum,
                      sapDocNum: sapSyncResult?.docNum || effectiveQuote.sapDocNum,
                      docNumber: effectiveQuote.docNumber || `COT-${sapSyncResult?.docNum}`
                    });
                  }}
                >
                  Ver Comprobante PDF
                </Button>
                {isRealAdmin && (
                  <Button
                    variant="outline"
                    colorScheme="purple"
                    size="sm"
                    fontWeight="800"
                    leftIcon={<ChakraIcon as={Code2} />}
                    onClick={() => setIsJsonModalOpen(true)}
                  >
                    Ver JSON SAP
                  </Button>
                )}
              </HStack>
              <Button
                bg="linear-gradient(135deg, #059669 0%, #047857 100%)"
                color="white"
                _hover={{ bg: "linear-gradient(135deg, #047857 0%, #065f46 100%)" }}
                _active={{ bg: "#064e3b" }}
                size="sm"
                fontWeight="900"
                px={5}
                boxShadow="0 4px 14px rgba(5, 150, 105, 0.4)"
                rightIcon={<ChakraIcon as={ArrowRight} />}
                onClick={() => {
                  setIsSapSuccessModalOpen(false);
                  onClose();
                  navigate("/historyquotes");
                }}
              >
                Ir al Historial de Cotizaciones
              </Button>
            </Flex>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <TaxOnlyConfirmModal
        isOpen={isTaxOnlyConfirmOpen}
        onClose={() => setIsTaxOnlyConfirmOpen(false)}
        onConfirm={() => {
          setShowTaxOnlyControls(true);
          setIsTaxOnlyConfirmOpen(false);
        }}
      />
    </>
  );
}

export default QuoteDetailDrawer;
