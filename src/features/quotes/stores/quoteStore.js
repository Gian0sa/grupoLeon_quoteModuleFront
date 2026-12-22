import { create } from 'zustand';
import { formatClientFullAddress } from '../../../shared/utils/quoteLogisticsFormatters';
import { resolveQuoteCurrency } from '../../../shared/utils/quoteCurrency';
import { isSpecialAgreementItem, resolveSpecialDiscountPct } from '../utils/discountBreakdown';

const isMeaningfulValue = (value) => {
  if (value === undefined || value === null) return false;
  const normalized = String(value).trim().toUpperCase();
  return Boolean(normalized) && !["S/N", "N/A", "NA", "NULL", "UNDEFINED"].includes(normalized);
};

const firstMeaningfulValue = (...values) => values.find(isMeaningfulValue);

const cleanDocumentNumber = (value) => {
  if (!isMeaningfulValue(value)) return "";
  return String(value)
    .trim()
    .replace(/^CL/i, "")
    .replace(/\D/g, "");
};

/**
 * Normaliza cualquier ítem proveniente de SAP, la Base de Datos o localStorage
 * para que jamás se pierdan los nombres, códigos ni precios.
 */
export const normalizeQuoteItem = (item) => {
  if (!item || typeof item !== "object") return null;
  const rawCode = item.productCode || item.itemCode || item.code || item.ItemCode || item.id || "";
  const finalCode = String(rawCode).trim();
  const id = finalCode || String(Date.now());
  const code = finalCode;
  const name = item.name || item.productName || item.description || item.ItemName || item.ItemDescription || item.Dscription || "Artículo General";
  const rawPrice = Number(item.price ?? item.unitPrice ?? item.Price ?? item.UnitPrice ?? 0);
  const price = rawPrice > 0 ? rawPrice : 0;
  const sapDiscount = Number(item.sapDiscount ?? item.discount ?? item.Discount ?? 0);
  const discount = Number(item.discount ?? item.Discount ?? item.sapDiscount ?? 0);
  const lineDiscount = Number(Number(item.lineDiscount ?? item.LineDiscount ?? 0).toFixed(2));
  const isSpecialPrice = isSpecialAgreementItem({ ...item, discount, sapDiscount });
  const specialDiscount = resolveSpecialDiscountPct({ ...item, discount, sapDiscount, isSpecialPrice });
  const specialPrice =
    isSpecialPrice && item.specialPrice !== undefined && item.specialPrice !== null && item.specialPrice !== "" && !isNaN(Number(item.specialPrice))
      ? Number(item.specialPrice)
      : (item.specialPrice ?? null);
  const specialPriceConIGV =
    isSpecialPrice && item.specialPriceConIGV !== undefined && item.specialPriceConIGV !== null && item.specialPriceConIGV !== "" && !isNaN(Number(item.specialPriceConIGV))
      ? Number(item.specialPriceConIGV)
      : (item.specialPriceConIGV ?? null);
  const rawBaseList = item.baseListDiscount;
  const baseListDiscount =
    rawBaseList !== undefined && rawBaseList !== null && rawBaseList !== "" && !isNaN(Number(rawBaseList))
      ? Number(rawBaseList)
      : null;
  const customPriceConIGV = item.customPriceConIGV !== undefined && item.customPriceConIGV !== null && item.customPriceConIGV !== "" && !isNaN(Number(item.customPriceConIGV))
    ? Number(item.customPriceConIGV)
    : undefined;
  const customPriceConIGVSOL =
    item.customPriceConIGVSOL !== undefined &&
    item.customPriceConIGVSOL !== null &&
    item.customPriceConIGVSOL !== "" &&
    !isNaN(Number(item.customPriceConIGVSOL)) &&
    Number(item.customPriceConIGVSOL) > 0
      ? Number(Number(item.customPriceConIGVSOL).toFixed(2))
      : null;
  const customPriceNeto =
    item.customPriceNeto !== undefined &&
    item.customPriceNeto !== null &&
    item.customPriceNeto !== "" &&
    !isNaN(Number(item.customPriceNeto)) &&
    Number(item.customPriceNeto) > 0
      ? Number(item.customPriceNeto)
      : null;
  const customPriceNetoSOL =
    item.customPriceNetoSOL !== undefined &&
    item.customPriceNetoSOL !== null &&
    item.customPriceNetoSOL !== "" &&
    !isNaN(Number(item.customPriceNetoSOL)) &&
    Number(item.customPriceNetoSOL) > 0
      ? Number(Number(item.customPriceNetoSOL).toFixed(2))
      : null;
  const isLineFromSap = Boolean(item.isSapDirect || item.fromSap);
  const promoPriceConIGVNum = !isSpecialPrice
    ? Number(item.promoPriceConIGV || item.U_US_PROMO || 0)
    : 0;
  const effectiveSapDisc = isSpecialPrice ? specialDiscount : sapDiscount;
  const effectiveAddDisc = isSpecialPrice ? Math.min(0, lineDiscount) : lineDiscount;
  const maxCeiling = isSpecialPrice ? Math.max(55.0, specialDiscount) : (promoPriceConIGVNum > 0 ? 100 : Math.max(80.0, effectiveSapDisc));
  const fallbackTotalDisc = Math.max(0, Math.min(maxCeiling, Number((effectiveSapDisc + effectiveAddDisc).toFixed(2))));

  let discountedUnitPrice;
  if (customPriceNeto && customPriceNeto > 0) {
    discountedUnitPrice = Number(customPriceNeto.toFixed(6));
  } else if (customPriceConIGV && customPriceConIGV > 0) {
    discountedUnitPrice = Number((customPriceConIGV / 1.18).toFixed(6));
  } else if (isSpecialPrice && (Number(specialPriceConIGV || 0) > 0 || Number(specialPrice || 0) > 0 || specialDiscount > 0)) {
    const spConIgv = Number(specialPriceConIGV || 0);
    const spNet = Number(specialPrice || 0);
    if (effectiveAddDisc === 0 && spConIgv > 0) {
      discountedUnitPrice = Number((spConIgv / 1.18).toFixed(6));
    } else if (spNet > 0) {
      discountedUnitPrice = Number((spNet * (1 - effectiveAddDisc / 100)).toFixed(6));
    } else {
      discountedUnitPrice = Number((price * (1 - fallbackTotalDisc / 100)).toFixed(6));
    }
  } else if (!isSpecialPrice && promoPriceConIGVNum > 0) {
    discountedUnitPrice = Number(((promoPriceConIGVNum / 1.18) * (1 - lineDiscount / 100)).toFixed(6));
  } else {
    discountedUnitPrice = Number((price * (1 - fallbackTotalDisc / 100)).toFixed(6));
  }

  const totalDisc = (customPriceNeto || customPriceConIGV || promoPriceConIGVNum > 0) && price > 0
    ? Math.max(-500, Math.min(100, Number((((price - discountedUnitPrice) / price) * 100).toFixed(2))))
    : fallbackTotalDisc;

  // Permitir temporalmente string vacío al tipear para que el usuario pueda borrar y cambiar la cantidad libremente
  const rawQty = item.quantity ?? item.Quantity;
  let quantity = 1;
  if (rawQty === "") {
    quantity = "";
  } else if (rawQty !== undefined && rawQty !== null) {
    const parsed = parseInt(rawQty, 10);
    quantity = isNaN(parsed) ? "" : parsed;
  }
  
  // Si stock no viene definido en la BD/draft, queda como null para no marcar erróneamente como AGOTADO
  const rawStock = item.stock ?? item.Stock ?? item.OnHand ?? item.STOCK_DISPONIBLE;
  const stock = rawStock !== undefined && rawStock !== null && !isNaN(Number(rawStock))
    ? Number(rawStock)
    : null;
    
  const whsCode = item.whsCode || item.WhsCode || "014";
  const sigla = item.sigla || item.Sigla || "";
  const marca = item.marca || item.Marca || "";
  const isAgotado = Boolean(item.isAgotado || (item.stockChecked && stock === 0));

  const baseItem = { ...item };
  if (!isLineFromSap) {
    // No arrastrar campos derivados cacheados en borradores/ítems editables
    delete baseItem.unitPriceConIGV;
    delete baseItem.PriceAfterVAT;
  }

  const computedLineTotal = Number((discountedUnitPrice * (Number(quantity) || 1)).toFixed(2));
  const preservedSapTotalPrice =
    isLineFromSap && item.totalPrice !== undefined && !isNaN(Number(item.totalPrice)) && Number(item.totalPrice) > 0
      ? Number(item.totalPrice)
      : computedLineTotal;
  const preservedSapLineTotal =
    isLineFromSap && item.lineTotal !== undefined && !isNaN(Number(item.lineTotal)) && Number(item.lineTotal) > 0
      ? Number(item.lineTotal)
      : computedLineTotal;

  return {
    ...baseItem,
    id,
    code,
    productCode: code,
    itemCode: code,
    name,
    productName: name,
    description: name,
    ItemDescription: name,
    ItemName: name,
    price,
    unitPrice: price,
    discount,
    sapDiscount,
    baseListDiscount,
    isSpecialPrice,
    specialDiscount,
    specialPrice,
    specialPriceConIGV,
    lineDiscount,
    customPriceConIGV,
    customPriceConIGVSOL,
    customPriceNeto,
    customPriceNetoSOL,
    discountPercent: Number(totalDisc.toFixed(2)),
    discountedUnitPrice,
    totalPrice: preservedSapTotalPrice,
    lineTotal: preservedSapLineTotal,
    quantity: quantity === "" ? "" : (isNaN(Number(quantity)) || Number(quantity) < 1 ? 1 : Math.min(999999, Math.floor(Number(quantity)))),
    stock,
    stockChecked: item.stockChecked !== undefined ? item.stockChecked : (rawStock !== undefined && rawStock !== null),
    isAgotado,
    whsCode,
    sigla,
    marca,
    isPriceFromSap: true,
    isTestFallback: false,
  };
};

/**
 * Convierte las distintas formas de cliente que devuelve SAP, el backend o
 * localStorage a la forma que consumen el formulario y el autocomplete.
 */
export const normalizeQuoteClient = (clientData) => {
  if (!clientData || typeof clientData !== "object") return null;

  const raw = clientData.raw && typeof clientData.raw === "object"
    ? clientData.raw
    : clientData;

  const cardCode = firstMeaningfulValue(
    clientData.CardCode,
    clientData.cardCode,
    clientData.sapCode,
    clientData.id,
    raw.CardCode,
    raw.cardCode,
    raw.sapCode,
    raw.id,
  ) || "";
  const documentNumber = cleanDocumentNumber(firstMeaningfulValue(
    clientData.LicTradNum,
    clientData.licTradNum,
    clientData.clientRuc,
    clientData.clientDocument,
    clientData.FederalTaxID,
    raw.LicTradNum,
    raw.licTradNum,
    raw.clientRuc,
    raw.clientDocument,
    raw.FederalTaxID,
    cardCode,
  ));
  const normalizedCardCode = cardCode || (documentNumber ? `CL${documentNumber}` : "");
  const cardName = firstMeaningfulValue(
    clientData.CardName,
    clientData.cardName,
    clientData.clientName,
    clientData.name,
    clientData.firstName,
    raw.CardName,
    raw.cardName,
    raw.clientName,
    raw.name,
  ) || "";
  const address = firstMeaningfulValue(
    clientData.Address,
    clientData.address,
    clientData.clientAddress,
    raw.Address,
    raw.address,
  ) || "";

  if (!normalizedCardCode && !documentNumber && !cardName && !address) return null;

  const rawMaxCommitment = Number(clientData.MaxCommitment ?? raw.MaxCommitment ?? 0);
  const rawCreditLimit = Number(
    clientData.U_TQC_LMCRED ?? 
    raw.U_TQC_LMCRED ?? 
    (rawMaxCommitment > 0 ? Number((rawMaxCommitment / 3.40).toFixed(2)) : null) ??
    clientData.CreditLimit ?? 
    raw.CreditLimit ?? 
    clientData.creditLimit ?? 
    0
  );
  const rawBalance = Number(clientData.CurrentAccountBalance ?? raw.CurrentAccountBalance ?? clientData.Balance ?? raw.Balance ?? 0);
  const rawOpenOrders = Number(clientData.OpenOrdersBalance ?? raw.OpenOrdersBalance ?? 0);
  const rawOpenDeliveries = Number(clientData.OpenDeliveryNotesBalance ?? raw.OpenDeliveryNotesBalance ?? 0);

  const fullAddress = formatClientFullAddress(
    { ...raw, ...clientData, Address: address },
    address
  ) || address;

  return {
    ...clientData,
    CardCode: normalizedCardCode,
    LicTradNum: documentNumber,
    CardName: cardName,
    Address: address,
    fullAddress,
    clientRuc: documentNumber,
    clientDocument: documentNumber,
    U_TQC_LMCRED: rawCreditLimit,
    CreditLimit: rawCreditLimit,
    creditLimit: rawCreditLimit,
    MaxCommitment: rawMaxCommitment,
    CurrentAccountBalance: rawBalance,
    OpenOrdersBalance: rawOpenOrders,
    OpenDeliveryNotesBalance: rawOpenDeliveries,
    PayTermsGrpCode: clientData.PayTermsGrpCode ?? raw.PayTermsGrpCode ?? null,
    raw,
  };
};

export function getDefaultDeliveryDate(daysAhead = 2) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + daysAhead);
  return d;
}

function parseDeliveryDateValue(rawDate) {
  if (!rawDate) return null;
  if (rawDate instanceof Date) {
    if (isNaN(rawDate.getTime())) return null;
    const copy = new Date(rawDate.getTime());
    copy.setHours(0, 0, 0, 0);
    return copy;
  }
  const str = String(rawDate).trim();
  const ymdMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (ymdMatch) {
    return new Date(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]), 0, 0, 0, 0);
  }
  const d = new Date(str);
  return !isNaN(d.getTime()) ? d : rawDate;
}

const generateDraftSessionKey = () =>
  `DRAFT-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

const initialQuoteState = {
  quoteId: null,
  draftSessionKey: null,
  client: null,
  products: [],
  opNum: null,
  selectedPoint: null,
  selectedTransport: null,
  selectedDeliveryForm: null,
  selectedPaymentType: null,
  paymentImg: null,
  comment: null,
  deliveryDate: getDefaultDeliveryDate(2),
  whsCode: "014",
  approvalStatus: null,
  rejectionReason: null,
  observations: null,
  contactPerson: "",
  refNumber: "",
  saleCondition: "", // Sin pre-marcar (el usuario elige CONTADO o CRÉDITO)
  documentType: "",   // Sin pre-marcar (el usuario elige FACTURA o BOLETA)
  isLetra: false,           // boolean
  creditTerm: "", // Sin pre-marcar
  currency: "USD", // "USD" | "SOL"
  sellerName: null,
  createdByUsername: null,
  createdByUserId: null,
  SlpCode: null,
  salesPersonCode: null,
  salesEmployeeCode: null,
  paymentMethod: "",
  bankAccount: "",
  sunatOpType: "0101",
  historyLog: [],
};

const DRAFT_STORAGE_KEY = "grupoLeon_active_draft";

const getCurrentSessionIdentity = () => {
  try {
    const uid = localStorage.getItem("userId");
    const uname = localStorage.getItem("username");
    return {
      userId: uid && uid !== "null" && uid !== "undefined" ? String(uid).trim() : null,
      username: uname && uname !== "null" && uname !== "undefined" ? String(uname).trim() : null,
    };
  } catch {
    return { userId: null, username: null };
  }
};

const isDraftCompatibleWithSession = (draftObj) => {
  if (!draftObj || typeof draftObj !== "object") return false;
  const { userId: sessUserId, username: sessUsername } = getCurrentSessionIdentity();
  const draftUserId = draftObj.createdByUserId ?? draftObj.userId ?? null;
  const draftUsername = draftObj.createdByUsername ?? null;

  const hasDraftUserId =
    draftUserId !== null &&
    draftUserId !== undefined &&
    String(draftUserId).trim() !== "" &&
    !Number.isNaN(Number(draftUserId)) &&
    Number(draftUserId) > 0;
  const hasSessUserId =
    sessUserId !== null &&
    sessUserId !== undefined &&
    String(sessUserId).trim() !== "" &&
    !Number.isNaN(Number(sessUserId)) &&
    Number(sessUserId) > 0;

  if (hasDraftUserId && hasSessUserId) {
    if (Number(draftUserId) === Number(sessUserId)) return true;
    if (draftUsername && sessUsername && String(draftUsername).toLowerCase().trim() === String(sessUsername).toLowerCase().trim()) {
      return true;
    }
    return false;
  }

  if (draftUsername && String(draftUsername).trim() !== "") {
    if (sessUsername) {
      return String(draftUsername).toLowerCase().trim() === String(sessUsername).toLowerCase().trim();
    }
    return false;
  }

  return true;
};

const extractNumericQuoteId = (val) => {
  if (val === undefined || val === null || val === "") return null;
  const s = String(val).trim();
  if (/^\d+$/.test(s)) return Number(s);
  const m = s.match(/^COT-(?:WEB-)?0*(\d+)$/i) || s.match(/(\d+)$/);
  return m ? Number(m[1]) : null;
};

const extractClientFingerprint = (obj) => {
  if (!obj || typeof obj !== "object") return { name: "", doc: "" };
  const clientObj = typeof obj.client === "object" && obj.client !== null ? obj.client : {};
  const name = String(
    obj.clientName ||
    clientObj.CardName ||
    clientObj.cardName ||
    clientObj.clientName ||
    clientObj.name ||
    ""
  ).trim().toUpperCase();
  const doc = cleanDocumentNumber(
    obj.clientDocument ||
    obj.clientRuc ||
    obj.CardCode ||
    obj.cardCode ||
    clientObj.LicTradNum ||
    clientObj.clientRuc ||
    clientObj.clientDocument ||
    clientObj.CardCode ||
    clientObj.cardCode ||
    ""
  );
  return { name, doc };
};

const isQuoteDeletedInSessionStorage = (val) => {
  if (val === undefined || val === null || val === "") return false;
  try {
    const raw = sessionStorage.getItem("grupoLeon_deleted_quote_ids");
    if (!raw) return false;
    const list = JSON.parse(raw);
    if (!Array.isArray(list) || list.length === 0) return false;
    const set = new Set(list.map((x) => String(x).toUpperCase().trim()));
    const s = String(val).toUpperCase().trim();
    if (set.has(s)) return true;
    const num = extractNumericQuoteId(s);
    if (num && (set.has(String(num)) || set.has(`COT-WEB-${String(num).padStart(6, "0")}`))) {
      return true;
    }
  } catch (e) {}
  return false;
};

const saveDraftToStorage = (state) => {
  try {
    if (state?.quoteId && isQuoteDeletedInSessionStorage(state.quoteId)) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      return;
    }
    const hasMeaningfulData = Boolean(
      state.client ||
      (Array.isArray(state.products) && state.products.length > 0) ||
      state.selectedTransport ||
      state.selectedDeliveryForm ||
      state.selectedPaymentType ||
      state.selectedPoint ||
      state.opNum ||
      state.comment ||
      state.saleCondition ||
      state.documentType ||
      state.creditTerm
    );

    if (hasMeaningfulData) {
      const { userId: sessUserId, username: sessUsername } = getCurrentSessionIdentity();
      const dataToSave = {
        quoteId: state.quoteId,
        draftSessionKey: state.draftSessionKey || null,
        client: state.client,
        products: state.products,
        currency: state.currency || "USD",
        opNum: state.opNum,
        selectedPoint: state.selectedPoint,
        selectedTransport: state.selectedTransport,
        selectedDeliveryForm: state.selectedDeliveryForm,
        selectedPaymentType: state.selectedPaymentType,
        comment: state.comment,
        deliveryDate: state.deliveryDate,
        whsCode: state.whsCode || "014",
        approvalStatus: state.approvalStatus,
        contactPerson: state.contactPerson,
        refNumber: state.refNumber,
        saleCondition: state.saleCondition,
        documentType: state.documentType,
        isLetra: state.isLetra,
        creditTerm: state.creditTerm,
        paymentMethod: state.paymentMethod,
        bankAccount: state.bankAccount,
        sunatOpType: state.sunatOpType,
        sellerName: state.sellerName,
        createdByUsername: state.createdByUsername || sessUsername || null,
        createdByUserId: state.createdByUserId || (sessUserId ? Number(sessUserId) : null),
        SlpCode: state.SlpCode,
        salesPersonCode: state.salesPersonCode,
        salesEmployeeCode: state.salesEmployeeCode,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(dataToSave));
    } else {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  } catch (e) {}
};

const getInitialStateWithDraft = () => {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        if (!isDraftCompatibleWithSession(parsed) || (parsed.quoteId && isQuoteDeletedInSessionStorage(parsed.quoteId))) {
          localStorage.removeItem(DRAFT_STORAGE_KEY);
          return { ...initialQuoteState, deliveryDate: getDefaultDeliveryDate(2) };
        }
        return {
          ...initialQuoteState,
          ...parsed,
          deliveryDate: parseDeliveryDateValue(parsed.deliveryDate) || getDefaultDeliveryDate(2),
          client: parsed.client ? normalizeQuoteClient(parsed.client) : null,
          products: Array.isArray(parsed.products) ? parsed.products.map(normalizeQuoteItem).filter(Boolean) : [],
        };
      }
    }
  } catch (e) {}
  return { ...initialQuoteState, deliveryDate: getDefaultDeliveryDate(2) };
};

export const useQuoteStore = create((set, get) => {
  const customSet = (partial) => {
    set(partial);
    saveDraftToStorage(get());
  };

  return {
    ...getInitialStateWithDraft(),

    setClient: (clientData) => {
      if (!clientData) {
        customSet({ 
          client: null,
          contactPerson: "",
          selectedPoint: null,
          documentType: "" 
        });
        return;
      }
      const normalizedClient = normalizeQuoteClient(clientData);
      const docDigits = String(
        normalizedClient?.FederalTaxID || 
        normalizedClient?.clientDocument || 
        normalizedClient?.documentNumber || 
        normalizedClient?.LicTradNum || 
        normalizedClient?.CardCode || 
        ""
      ).replace(/\D/g, "");
      const autoDocType = docDigits.length === 8 ? "BOLETA" : "FACTURA";

      const defaultContact = normalizedClient?.raw?.ContactPerson || 
        normalizedClient?.ContactPerson || 
        normalizedClient?.contactPerson || 
        "";

      customSet({ 
        client: normalizedClient,
        documentType: autoDocType,
        contactPerson: defaultContact || "",
        selectedPoint: null,
      });
    },
    setQuoteId: (id) => customSet({ quoteId: id }),
    ensureDraftSessionKey: () => {
      const currentKey = get().draftSessionKey;
      if (currentKey) return currentKey;
      const nextKey = generateDraftSessionKey();
      customSet({ draftSessionKey: nextKey });
      return nextKey;
    },
    setApprovalStatus: (status) => customSet({ approvalStatus: status }),

    setSelectedPoint: (point) => customSet({ selectedPoint: point }),
    setSelectedTransport: (transport) => customSet({ selectedTransport: transport }),
    setSelectedDeliveryForm: (form) => customSet({ selectedDeliveryForm: form }),
    setSelectedPaymentType: (type) => customSet({ selectedPaymentType: type }),
    setPaymentImg: (file) => customSet({ paymentImg: file }),
    setComment: (comment) => customSet({ comment }),
    setDeliveryDate: (date) => customSet({ deliveryDate: date }),
    setOpNum: (opNum) => customSet({ opNum }),
    setWhsCode: (code) => customSet({ whsCode: code || "014" }),
    setContactPerson: (person) => customSet({ contactPerson: person }),
    setRefNumber: (ref) => customSet({ refNumber: ref }),
    setSaleCondition: (saleCondition) => customSet({ saleCondition }),
    setDocumentType: (documentType) => customSet({ documentType }),
    setIsLetra: (isLetra) => customSet({ isLetra }),
    setCreditTerm: (creditTerm) => customSet({ creditTerm }),
    setCurrency: (currency) => {
      const nextCurrency = currency === "SOL" || currency === "PEN" ? "SOL" : "USD";
      const state = get();
      if (
        nextCurrency === "USD" &&
        Array.isArray(state.products) &&
        state.products.some((p) => p?.customPriceConIGVSOL || p?.customPriceNetoSOL || (Number(p?.customPriceNeto) > 0))
      ) {
        customSet({
          currency: nextCurrency,
          products: state.products.map((p) => {
            if (!p?.customPriceConIGVSOL && !p?.customPriceNetoSOL && !(Number(p?.customPriceNeto) > 0)) {
              return p;
            }
            const nextNetoUsd =
              Number(p?.customPriceNeto) > 0
                ? Number(Number(p.customPriceNeto).toFixed(2))
                : p.customPriceNeto ?? null;
            return {
              ...p,
              customPriceConIGVSOL: null,
              customPriceNetoSOL: null,
              customPriceNeto: nextNetoUsd,
            };
          }),
        });
        return;
      }
      customSet({ currency: nextCurrency });
    },
    setPaymentMethod: (method) => customSet({ paymentMethod: method }),
    setBankAccount: (account) => customSet({ bankAccount: account }),
    setSunatOpType: (type) => customSet({ sunatOpType: type }),
    setSellerName: (sellerName) => customSet({ sellerName }),
    setSlpCode: (slpCode) => customSet({ SlpCode: slpCode, salesEmployeeCode: slpCode, salesPersonCode: slpCode }),

    addProduct: (product) => {
      const state = get();
      const normalized = normalizeQuoteItem(product);
      if (!normalized) return;

      const normCode = String(normalized.code || normalized.id || "").trim().toUpperCase();
      const index = state.products.findIndex((p) => {
        const pCode = String(p.code || p.id || "").trim().toUpperCase();
        return pCode && normCode && pCode === normCode;
      });

      let updated;
      if (index >= 0) {
        updated = [...state.products];
        const existingItem = updated[index];
        const rawStock = existingItem.stock ?? normalized.stock;
        const stockCap =
          !existingItem.isAgotado && rawStock !== null && rawStock !== undefined && Number(rawStock) > 0
            ? Math.floor(Number(rawStock))
            : null;
        const nextQty = Math.min(999999, (existingItem.quantity || 0) + (normalized.quantity || 1));
        updated[index] = {
          ...existingItem,
          quantity: stockCap !== null ? Math.min(stockCap, nextQty) : nextQty,
        };
      } else {
        updated = [...state.products, normalized];
      }
      customSet({ products: updated });
    },

    setProducts: (productsOrUpdater) => {
      const state = get();
      const resolved = typeof productsOrUpdater === "function" 
        ? productsOrUpdater(state.products) 
        : productsOrUpdater;

      if (!Array.isArray(resolved)) {
        customSet({ products: [] });
        return;
      }
      const normalizedList = resolved.map(normalizeQuoteItem).filter(Boolean);
      const uniqueMap = new Map();
      normalizedList.forEach((item) => {
        const key = String(item.code || item.id || "").trim().toUpperCase();
        if (key && !uniqueMap.has(key)) {
          uniqueMap.set(key, item);
        }
      });
      customSet({ products: Array.from(uniqueMap.values()) });
    },

    removeProduct: (id) => {
      const state = get();
      const targetKey = String(id || "").trim().toUpperCase();
      customSet({
        products: state.products.filter((p) => {
          const pCode = String(p.code || p.id || "").trim().toUpperCase();
          const pId = String(p.id || "").trim().toUpperCase();
          return pCode !== targetKey && pId !== targetKey;
        }),
      });
    },

    updateProduct: (id, updatedFields) => {
      const state = get();
      const targetKey = String(id || "").trim().toUpperCase();
      customSet({
        products: state.products.map((product) => {
          const pCode = String(product.code || "").trim().toUpperCase();
          const pId = String(product.id || "").trim().toUpperCase();
          const pProductCode = String(product.productCode || "").trim().toUpperCase();
          const pItemCode = String(product.itemCode || "").trim().toUpperCase();
          if (pCode === targetKey || pId === targetKey || pProductCode === targetKey || pItemCode === targetKey) {
            const nextItem = { ...product, ...updatedFields };
            const hasPriceInputsUpdate =
              updatedFields &&
              typeof updatedFields === "object" &&
              [
                "price", "unitPrice", "Price", "UnitPrice",
                "discount", "Discount", "sapDiscount", "baseListDiscount",
                "lineDiscount", "LineDiscount",
                "promoDiscount", "promoPrice", "promoPriceNeto", "promoPriceConIGV", "U_US_PROMO",
                "specialDiscount", "specialPrice", "specialPriceConIGV", "isSpecialPrice",
                "customPriceConIGV", "customPriceConIGVSOL", "customPriceNeto", "customPriceNetoSOL", "quantity", "Quantity",
                "isTaxOnly", "taxOnly", "TaxOnly", "stock", "isAgotado",
              ].some((k) => Object.prototype.hasOwnProperty.call(updatedFields, k));

            if (hasPriceInputsUpdate) {
              if (
                Object.prototype.hasOwnProperty.call(updatedFields, "discount") &&
                !Object.prototype.hasOwnProperty.call(updatedFields, "sapDiscount") &&
                !nextItem.isSpecialPrice
              ) {
                nextItem.sapDiscount = updatedFields.discount;
              }
              for (const derivedKey of [
                "totalPrice",
                "lineTotal",
                "discountedUnitPrice",
                "unitPriceConIGV",
                "PriceAfterVAT",
                "lineTotalConIGV",
                "taxTotal",
                "referentialNetTotal",
                "unitPriceConIGVSOL",
                "netUnitPriceSOL",
                "displayNetUnitSOL",
                "lineNetSOL",
                "lineTaxSOL",
                "lineTotalConIGVSOL",
                "referentialNetSOL",
              ]) {
                if (!Object.prototype.hasOwnProperty.call(updatedFields, derivedKey)) {
                  delete nextItem[derivedKey];
                }
              }
            }
            return normalizeQuoteItem(nextItem);
          }
          return product;
        }),
      });
    },

    loadQuote: (quoteData = {}) => {
      const rawClient = typeof quoteData.client === "object" && quoteData.client !== null ? quoteData.client : {};
      const clientName = firstMeaningfulValue(
        rawClient.CardName, rawClient.cardName, rawClient.clientName, rawClient.name,
        quoteData.clientName, typeof quoteData.client === "string" ? quoteData.client : null
      );
      const clientDoc = firstMeaningfulValue(
        rawClient.LicTradNum, rawClient.licTradNum, rawClient.clientRuc, rawClient.clientDocument,
        quoteData.clientDocument, quoteData.clientRuc, quoteData.clientRUC, quoteData.LicTradNum
      );
      const cardCode = firstMeaningfulValue(
        rawClient.CardCode, rawClient.cardCode, rawClient.sapCode, rawClient.id,
        quoteData.CardCode, quoteData.cardCode, quoteData.clientCode,
        clientDoc ? `CL${cleanDocumentNumber(clientDoc)}` : null
      );
      const address = firstMeaningfulValue(
        rawClient.Address, rawClient.address, rawClient.clientAddress,
        quoteData.clientAddress, quoteData.address
      );

      const client = normalizeQuoteClient({
        ...rawClient,
        CardCode: cardCode,
        LicTradNum: clientDoc,
        CardName: clientName,
        Address: address,
        raw: rawClient.raw || (Object.keys(rawClient).length ? rawClient : quoteData),
      });

      const totalsObj = typeof quoteData.totals === "string" ? JSON.parse(quoteData.totals) : (quoteData.totals || {});
      const totalsProducts = Array.isArray(totalsObj.normalizedProducts) && totalsObj.normalizedProducts.length > 0
        ? totalsObj.normalizedProducts
        : (Array.isArray(totalsObj.products) ? totalsObj.products : []);

      const totalsProductMap = new Map();
      totalsProducts.forEach((tp) => {
        const key = String(tp.code || tp.productCode || tp.id || tp.itemCode || "").trim().toUpperCase();
        if (key) totalsProductMap.set(key, tp);
      });

      const rawList = Array.isArray(quoteData.products) && quoteData.products.length > 0
        ? quoteData.products
        : (Array.isArray(quoteData.items) && quoteData.items.length > 0 ? quoteData.items : totalsProducts);

      const isSapDirectQuote = Boolean(quoteData?.isSapDirect || quoteData?.fromSap);
      const mergedList = rawList.map((item) => {
        const key = String(item.code || item.productCode || item.id || item.itemCode || "").trim().toUpperCase();
        const tp = totalsProductMap.get(key);
        if (tp) {
          const merged = {
            ...tp,
            ...item,
            customPriceConIGV: item.customPriceConIGV ?? tp.customPriceConIGV,
            customPriceConIGVSOL: item.customPriceConIGVSOL ?? tp.customPriceConIGVSOL ?? null,
            customPriceNeto: item.customPriceNeto ?? tp.customPriceNeto ?? null,
            customPriceNetoSOL: item.customPriceNetoSOL ?? tp.customPriceNetoSOL ?? null,
            lineDiscount: item.lineDiscount ?? tp.lineDiscount,
          };
          if (isSapDirectQuote) {
            merged.unitPriceConIGV = item.unitPriceConIGV ?? tp.unitPriceConIGV;
            merged.lineTotalConIGV = item.lineTotalConIGV ?? tp.lineTotalConIGV;
          } else {
            delete merged.unitPriceConIGV;
            delete merged.PriceAfterVAT;
            delete merged.lineTotalConIGV;
            delete merged.totalPrice;
            delete merged.lineTotal;
            delete merged.discountedUnitPrice;
            delete merged.taxTotal;
          }
          return merged;
        }
        return item;
      });

      const normalizedList = mergedList.map(normalizeQuoteItem).filter(Boolean);
      const uniqueMap = new Map();
      normalizedList.forEach((item) => {
        const key = String(item.code || item.id || "").trim().toUpperCase();
        if (key && !uniqueMap.has(key)) {
          uniqueMap.set(key, item);
        }
      });

      const contactPersonVal = firstMeaningfulValue(
        quoteData.contactPerson,
        quoteData.totals?.contactPerson,
        quoteData.ContactPerson,
        quoteData.contact_person,
        rawClient.ContactPerson,
        rawClient.contactPerson,
        quoteData.raw?.ContactPerson
      ) || "";

      const refNumberVal = firstMeaningfulValue(
        quoteData.refNumber,
        quoteData.totals?.refNumber,
        quoteData.NumAtCard,
        quoteData.numAtCard,
        quoteData.Reference1,
        quoteData.reference,
        quoteData.ref_number,
        quoteData.ocCliente,
        quoteData.U_VS_OCCLIENTE
      ) || "";

      const saleConditionVal = firstMeaningfulValue(
        quoteData.saleCondition,
        quoteData.totals?.saleCondition,
        quoteData.U_VS_CONDICION,
        quoteData.condicionVenta,
        quoteData.condicionPago
      ) || (quoteData.paymentType?.isCredit ? "CREDITO" : "");

      const isClientJuridica = Boolean(
        client?.documentNumber?.startsWith("20") ||
        /\b(S\.?A\.?C\.?|S\.?R\.?L\.?|E\.?I\.?R\.?L\.?|S\.?A\.?|S\.?A\.?A\.?|SOCIEDAD|CONSORCIO|EMPRESA|CORPORACION|DISTRIBUIDORA)\b/i.test(client?.cardName || "")
      );

      const documentTypeVal = firstMeaningfulValue(
        quoteData.documentType,
        quoteData.totals?.documentType,
        quoteData.U_VS_COMPROBANTE,
        quoteData.tipoComprobante,
        quoteData.docTypeVenta
      ) || (isClientJuridica || client?.documentNumber?.length === 11 ? "FACTURA" : "BOLETA");

      const isLetraVal = Boolean(quoteData.isLetra || quoteData.totals?.isLetra || quoteData.hasLetra || quoteData.letra || quoteData.U_VS_LETRA === "S");
      const creditTermVal = firstMeaningfulValue(
        quoteData.creditTerm,
        quoteData.totals?.creditTerm,
        quoteData.U_VS_PLAZO,
        quoteData.plazo,
        quoteData.plazoCredito
      ) || "";

      let deliveryFormVal = quoteData.selectedDeliveryForm || quoteData.deliveryForm || quoteData.totals?.selectedDeliveryForm || quoteData.totals?.deliveryForm || "";
      if (typeof deliveryFormVal === "string" && deliveryFormVal.trim().startsWith("{")) {
        try { deliveryFormVal = JSON.parse(deliveryFormVal); } catch (e) {}
      }
      if (deliveryFormVal) {
        const checkStr = typeof deliveryFormVal === "object"
          ? String(deliveryFormVal?.TrnspName || deliveryFormVal?.TrnspCode || deliveryFormVal?.name || deliveryFormVal?.label || "")
          : String(deliveryFormVal);
        if (/cotizaci[oó]n|oferta|pedido|boleta|factura/i.test(checkStr.trim())) {
          deliveryFormVal = null;
        }
      }

      let transportVal = quoteData.selectedTransport || quoteData.transport || quoteData.U_TQC_TRANSPOR || quoteData.totals?.selectedTransport || quoteData.totals?.transport || "";
      if (typeof transportVal === "string" && transportVal.trim().startsWith("{")) {
        try { transportVal = JSON.parse(transportVal); } catch (e) {}
      }
      const transportDirectionVal = quoteData.transportDirection || quoteData.totals?.transportDirection || (typeof transportVal === "object" ? transportVal?.U_TQC_DIREC : null) || null;

      let pointVal = quoteData.selectedPoint || quoteData.deliveryPoint || quoteData.ShipToCode || quoteData.totals?.selectedPoint || quoteData.totals?.deliveryPoint || null;
      if (typeof pointVal === "string" && pointVal.trim().startsWith("{")) {
        try { pointVal = JSON.parse(pointVal); } catch (e) {}
      }

      let paymentTypeVal = quoteData.selectedPaymentType || quoteData.paymentType || quoteData.PaymentGroupCode || quoteData.PayTermsGrpCode || quoteData.totals?.selectedPaymentType || quoteData.totals?.paymentType || "";
      if (typeof paymentTypeVal === "string" && paymentTypeVal.trim().startsWith("{")) {
        try { paymentTypeVal = JSON.parse(paymentTypeVal); } catch (e) {}
      }

      const rawDeliveryDate = quoteData.deliveryDate || quoteData.fechaEntrega || quoteData.DocDueDate || quoteData.docDueDate || null;
      const validDeliveryDate = parseDeliveryDateValue(rawDeliveryDate) || getDefaultDeliveryDate(2);

      // Extraer identificador numérico subyacente o docNumber legítimo
      const resolvedNumId = quoteData.id && !isNaN(Number(quoteData.id)) && Number(quoteData.id) > 0
        ? Number(quoteData.id)
        : (() => {
            const match = String(quoteData.docNumber || quoteData.id || "").match(/^COT-WEB-0*(\d+)$/i);
            return match ? parseInt(match[1], 10) : null;
          })();

      const resolvedQuoteId = resolvedNumId || quoteData.docNumber || quoteData.id || null;
      const resolvedApprovalStatus = quoteData.approvalStatus || quoteData.state || quoteData.status || "BORRADOR";
      const resolvedDraftSessionKey =
        quoteData.draftSessionKey ||
        totalsObj?.draftSessionKey ||
        (resolvedQuoteId ? `DRAFT-ID-${resolvedQuoteId}` : generateDraftSessionKey());

      customSet({
        ...initialQuoteState,
        quoteId: resolvedQuoteId,
        draftSessionKey: resolvedDraftSessionKey,
        client,
        products: Array.from(uniqueMap.values()),
        opNum: quoteData.opNum || quoteData.U_VS_OPNUM || quoteData.totals?.opNum || quoteData.totals?.U_VS_OPNUM || null,
        selectedPoint: pointVal,
        selectedTransport: transportVal,
        transportDirection: transportDirectionVal,
        selectedDeliveryForm: deliveryFormVal,
        selectedPaymentType: paymentTypeVal,
        paymentImg: quoteData.paymentImg || null,
        comment: quoteData.comment || quoteData.comments || quoteData.Comments || null,
        deliveryDate: validDeliveryDate,
        whsCode: quoteData.whsCode || "014",
        contactPerson: contactPersonVal,
        refNumber: refNumberVal,
        saleCondition: saleConditionVal,
        documentType: documentTypeVal,
        isLetra: isLetraVal,
        creditTerm: creditTermVal,
        currency: resolveQuoteCurrency(quoteData),
        approvalStatus: resolvedApprovalStatus,
        rejectionReason: quoteData.rejectionReason || quoteData.observations || null,
        observations: quoteData.observations || quoteData.rejectionReason || null,
        sellerName: quoteData.sellerName || quoteData.totals?.sellerName || quoteData.createdByUsername || null,
        createdByUsername: quoteData.createdByUsername || quoteData.totals?.createdByUsername || quoteData.sellerName || null,
        createdByUserId: quoteData.createdByUserId || quoteData.totals?.createdByUserId || quoteData.userId || null,
        SlpCode: quoteData.SlpCode || quoteData.slpCode || quoteData.salesPersonCode || quoteData.salesEmployeeCode || quoteData.totals?.SlpCode || quoteData.totals?.slpCode || quoteData.totals?.salesPersonCode || quoteData.totals?.salesEmployeeCode || null,
        salesPersonCode: quoteData.salesPersonCode || quoteData.salesEmployeeCode || quoteData.SlpCode || quoteData.totals?.salesPersonCode || quoteData.totals?.salesEmployeeCode || quoteData.totals?.SlpCode || quoteData.totals?.slpCode || null,
        salesEmployeeCode: quoteData.salesEmployeeCode || quoteData.salesPersonCode || quoteData.SlpCode || quoteData.totals?.salesEmployeeCode || quoteData.totals?.salesPersonCode || quoteData.totals?.SlpCode || quoteData.totals?.slpCode || null,
        paymentMethod: quoteData.paymentMethod || quoteData.PaymentMethod || quoteData.totals?.paymentMethod || quoteData.totals?.PaymentMethod || "",
        bankAccount: (() => {
          const val = quoteData.bankAccount || quoteData.U_VS_BANCO || quoteData.totals?.bankAccount || quoteData.totals?.U_VS_BANCO || "";
          if (typeof val === "string" && (val.includes("0104153") || val.includes("191-0104153") || /^(BCP|BBVA|SCOTIA|INTERBANK)_(SOLES|USD)/i.test(val))) {
            return "";
          }
          return val;
        })(),
        sunatOpType: quoteData.sunatOpType || quoteData.U_VS_TIPO_FACT || quoteData.totals?.sunatOpType || quoteData.totals?.U_VS_TIPO_FACT || "0101",
        historyLog: quoteData.historyLog || [],
      });
    },

    setQuoteData: (quoteData) => {
      const store = useQuoteStore.getState();
      if (typeof store.loadQuote === "function") {
        store.loadQuote(quoteData);
      }
    },

    clear: () => {
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch (e) {}
      set({ ...initialQuoteState, deliveryDate: getDefaultDeliveryDate(2) });
    },

    clearIfMatchesDeletedQuote: (target) => {
      if (!target) return false;
      const state = get();
      let storedDraft = null;
      try {
        const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (raw) storedDraft = JSON.parse(raw);
      } catch (e) {}

      const targetCandidates = new Set();
      const targetNums = new Set();
      const addTargetId = (v) => {
        if (v === undefined || v === null || v === "") return;
        const s = String(v).trim().toUpperCase();
        if (!s) return;
        targetCandidates.add(s);
        const num = extractNumericQuoteId(s);
        if (num && num > 0) {
          targetNums.add(num);
          targetCandidates.add(String(num));
          targetCandidates.add(`COT-WEB-${String(num).padStart(6, "0")}`);
        }
      };

      if (typeof target === "object") {
        addTargetId(target.id);
        addTargetId(target.docNumber);
        addTargetId(target.quoteId);
      } else {
        addTargetId(target);
      }

      const matchesById = (qId) => {
        if (qId === undefined || qId === null || qId === "") return false;
        const s = String(qId).trim().toUpperCase();
        if (targetCandidates.has(s)) return true;
        const num = extractNumericQuoteId(s);
        return Boolean(num && targetNums.has(num));
      };

      const targetFp = typeof target === "object" ? extractClientFingerprint(target) : { name: "", doc: "" };
      const matchesByUnassignedDraftClient = (draftLike) => {
        if (!draftLike || typeof draftLike !== "object") return false;
        const dId = draftLike.quoteId ?? draftLike.id ?? draftLike.docNumber ?? null;
        const isUnassignedId =
          !dId ||
          ["COT-PENDIENTE", "COT-NUEVA", "COT-000000", "BORRADOR", "DRAFT"].includes(String(dId).trim().toUpperCase());
        const dStatus = String(draftLike.approvalStatus || draftLike.state || draftLike.status || "BORRADOR").trim().toUpperCase();
        const isDraftSt = !dStatus || ["BORRADOR", "DRAFT", "GENERADO"].includes(dStatus);
        if (!isDraftSt) return false;

        if (targetFp.doc || targetFp.name) {
          const dFp = extractClientFingerprint(draftLike);
          if (targetFp.doc && dFp.doc && targetFp.doc === dFp.doc) return true;
          if (targetFp.name && dFp.name && (targetFp.name === dFp.name || targetFp.name.includes(dFp.name) || dFp.name.includes(targetFp.name))) {
            return true;
          }
        }
        return isUnassignedId && !targetFp.doc && !targetFp.name;
      };

      const shouldClearStore =
        matchesById(state.quoteId) ||
        matchesById(storedDraft?.quoteId) ||
        matchesByUnassignedDraftClient(state) ||
        matchesByUnassignedDraftClient(storedDraft);

      if (shouldClearStore) {
        try {
          localStorage.removeItem(DRAFT_STORAGE_KEY);
        } catch (e) {}
        set({ ...initialQuoteState, deliveryDate: getDefaultDeliveryDate(2) });
        return true;
      }
      return false;
    },
  };
});
