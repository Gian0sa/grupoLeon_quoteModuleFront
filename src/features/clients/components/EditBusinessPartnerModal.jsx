import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  ModalFooter,
  Box,
  Flex,
  Grid,
  VStack,
  HStack,
  Text,
  Badge,
  Button,
  Input,
  InputGroup,
  InputLeftElement,
  Textarea,
  Select,
  FormControl,
  FormLabel,
  Alert,
  AlertIcon,
  Skeleton,
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  TableContainer,
  Switch,
  useToast,
} from "@chakra-ui/react";
import {
  Pencil,
  Lock,
  Building2,
  MapPin,
  Phone,
  CheckCircle2,
  ArrowLeft,
  Snowflake,
  PlayCircle,
  Plus,
  X,
  Search,
  Truck,
  FileText,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchClientSapProfile,
  createClientUpdateRequest,
} from "../services/clientService";
import {
  computeClientHeaderDiff,
  computeAddressDiff,
} from "../utils/clientUpdateDiff";
import {
  detectSellerContactInClient,
  isSellerEmail,
  isSellerPhone,
} from "../utils/sellerContactDetector";
import {
  SAP_PERU_DEPARTMENTS,
  getProvincesByDepartment,
  UBIGEO_DISTRICTS,
  getUbigeoByDistrict,
} from "../../../shared/utils/ubigeoData";

const TYPE_SN_OPTIONS = [
  { value: "01", label: "01 - B2C" },
  { value: "02", label: "02 - IMPORTADOR" },
  { value: "03", label: "03 - CONCESIONARIO" },
  { value: "04", label: "04 - TALLER" },
  { value: "05", label: "05 - LUBRICENTRO" },
  { value: "06", label: "06 - TIENDA" },
];

const EMPTY_NEW_ADDRESS = {
  AddressName: "ALMACEN",
  AddressType: "bo_ShipTo",
  Street: "",
  Block: "",
  County: "",
  City: "",
  State: "15",
  ZipCode: "",
  Country: "PE",
  isNew: true,
};

function getApiErrorMsg(err, fallback) {
  return (
    err?.response?.data?.message ||
    err?.response?.data?.error?.message?.value ||
    err?.response?.data?.error ||
    err?.message ||
    fallback
  );
}

/**
 * Modal limpio para Ver / Editar datos de un Socio de Negocio en SAP B1.
 * - Estética uniforme con CreateBusinessPartnerModal (tarjetas claras, badges de sección, Ubigeo automático).
 * - Modo lectura en gris uniforme (incluyendo Selects sin opacidad lavada) hasta pulsar ✏️ Editar Datos.
 * - Selector visual de múltiples direcciones (Fiscal / Entregas) con búsqueda rápida y tarjetas compactas.
 */
export default function EditBusinessPartnerModal({
  isOpen,
  onClose,
  client,
  onClientSynced,
  focusSellerContactUpdate = false,
  contactOnlyMode = false,
}) {
  const toast = useToast();
  const queryClient = useQueryClient();

  const cardCode =
    client?.CardCode ||
    client?.cardCode ||
    client?.sapCode ||
    client?.raw?.CardCode ||
    "";

  const [view, setView] = useState("FORM"); // 'FORM' | 'CONFIRM'
  const [isEditing, setIsEditing] = useState(false);

  // 1. Datos de cabecera
  const [headerForm, setHeaderForm] = useState({
    CardName: "",
    U_VS_NOMCOM: "",
    U_TQC_TPSN: "",
    Cellular: "",
    EmailAddress: "",
    ContactPerson: "",
    Notes: "",
  });

  // 2. Direcciones (BPAddresses)
  const [selectedAddressIdx, setSelectedAddressIdx] = useState(0);
  const [addressSearch, setAddressSearch] = useState("");
  const [splitAddresses, setSplitAddresses] = useState(false);
  const [isEditingAddress, setIsEditingAddress] = useState(false);
  const [isAddingAddress, setIsAddingAddress] = useState(false);
  const [addressForm, setAddressForm] = useState({ ...EMPTY_NEW_ADDRESS, isNew: false });
  const [showDistrictMenu, setShowDistrictMenu] = useState(false);

  // Confirmación
  const [pendingAction, setPendingAction] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const {
    data: profileResponse,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["clientSapProfile", cardCode],
    queryFn: () => fetchClientSapProfile(cardCode),
    enabled: Boolean(isOpen && cardCode),
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const sapProfile = profileResponse?.profile || null;
  const sellerContactDetection = useMemo(
    () => detectSellerContactInClient(sapProfile),
    [sapProfile]
  );
  const contactSectionRef = useRef(null);
  const didAutoFocusSellerRef = useRef(false);
  const bpAddresses = useMemo(() => {
    const raw = Array.isArray(sapProfile?.BPAddresses) ? [...sapProfile.BPAddresses] : [];
    // Mostrar siempre FISCAL (bo_BillTo) primero, seguido de puntos de entrega (bo_ShipTo)
    return raw.sort((a, b) => {
      const aFiscal = a?.AddressType === "bo_BillTo" ? 0 : 1;
      const bFiscal = b?.AddressType === "bo_BillTo" ? 0 : 1;
      if (aFiscal !== bFiscal) return aFiscal - bFiscal;
      return Number(a?.RowNum ?? 0) - Number(b?.RowNum ?? 0);
    });
  }, [sapProfile]);

  const hasUnifiedAddressPair = useMemo(() => {
    if (bpAddresses.length !== 2) return false;
    const fiscal = bpAddresses.find((a) => a?.AddressType === "bo_BillTo");
    const ship = bpAddresses.find((a) => a?.AddressType === "bo_ShipTo");
    if (!fiscal || !ship) return false;
    return (
      String(fiscal.Street || "").trim().toUpperCase() ===
      String(ship.Street || "").trim().toUpperCase()
    );
  }, [bpAddresses]);

  const isUnifiedMode = hasUnifiedAddressPair && !splitAddresses && !isAddingAddress;

  const addressCounts = useMemo(() => {
    let fiscal = 0;
    let shipTo = 0;
    bpAddresses.forEach((a) => {
      if (a?.AddressType === "bo_BillTo") fiscal += 1;
      else shipTo += 1;
    });
    return { fiscal, shipTo };
  }, [bpAddresses]);

  const filteredAddresses = useMemo(() => {
    const q = addressSearch.trim().toLowerCase();
    return bpAddresses
      .map((addr, idx) => ({ addr, idx }))
      .filter(({ addr }) => {
        if (!q) return true;
        const hay = [addr.AddressName, addr.Street, addr.County, addr.City]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
  }, [bpAddresses, addressSearch]);

  const isClientFrozen =
    String(sapProfile?.Frozen || "").toUpperCase() === "TYES" ||
    String(sapProfile?.Valid || "").toUpperCase() === "TNO";

  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;
  const selectedAddrIdxRef = useRef(selectedAddressIdx);
  selectedAddrIdxRef.current = selectedAddressIdx;
  const hasUserEditedRef = useRef(false);

  const hydrateFromProfile = (prof, addrIdx = 0) => {
    if (!prof) return;
    setHeaderForm({
      CardName: prof.CardName || "",
      U_VS_NOMCOM: prof.U_VS_NOMCOM || prof.CardForeignName || "",
      U_TQC_TPSN: prof.U_TQC_TPSN || "",
      Cellular: prof.Cellular || prof.Phone1 || "",
      EmailAddress: prof.EmailAddress || "",
      ContactPerson: prof.ContactPerson || "",
      Notes: prof.Notes || "",
    });

    const rawList = Array.isArray(prof.BPAddresses) ? [...prof.BPAddresses] : [];
    const addresses = rawList.sort((a, b) => {
      const aFiscal = a?.AddressType === "bo_BillTo" ? 0 : 1;
      const bFiscal = b?.AddressType === "bo_BillTo" ? 0 : 1;
      if (aFiscal !== bFiscal) return aFiscal - bFiscal;
      return Number(a?.RowNum ?? 0) - Number(b?.RowNum ?? 0);
    });
    if (addresses.length > 0) {
      const safeIdx = addrIdx >= 0 && addrIdx < addresses.length ? addrIdx : 0;
      const addr = addresses[safeIdx];
      setSelectedAddressIdx(safeIdx);
      setIsAddingAddress(false);
      setAddressForm({
        RowNum: addr.RowNum ?? null,
        AddressName: addr.AddressName || "",
        AddressType: addr.AddressType || "bo_ShipTo",
        Street: addr.Street || "",
        Block: addr.Block || "",
        County: addr.County || "",
        City: addr.City || "",
        State: addr.State || "15",
        ZipCode: addr.ZipCode || "",
        Country: addr.Country || "PE",
        isNew: false,
      });
    } else {
      setSelectedAddressIdx(0);
      setIsAddingAddress(false);
      setAddressForm({ ...EMPTY_NEW_ADDRESS, isNew: false });
    }
  };

  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;

    if (isOpen) {
      isEditingRef.current = false;
      hasUserEditedRef.current = false;
      didAutoFocusSellerRef.current = false;
      setView("FORM");
      setIsEditing(false);
      setIsEditingAddress(false);
      setIsAddingAddress(false);
      setSplitAddresses(false);
      setAddressSearch("");
      setShowDistrictMenu(false);
      setPendingAction(null);
      setErrorMsg("");
      setIsSaving(false);
      if (sapProfile && String(sapProfile.CardCode || "").toUpperCase() === String(cardCode || "").toUpperCase()) {
        hydrateFromProfile(sapProfile, 0);
      } else {
        setHeaderForm({
          CardName: "",
          U_VS_NOMCOM: "",
          U_TQC_TPSN: "",
          Cellular: "",
          EmailAddress: "",
          ContactPerson: "",
          Notes: "",
        });
      }
      if (justOpened && cardCode) {
        refetch();
      }
    }
  }, [isOpen, cardCode]);

  useEffect(() => {
    if (sapProfile && (!isEditingRef.current || !hasUserEditedRef.current)) {
      hydrateFromProfile(sapProfile, selectedAddrIdxRef.current);
    }
  }, [sapProfile]);

  useEffect(() => {
    if (
      isOpen &&
      (focusSellerContactUpdate || contactOnlyMode) &&
      sapProfile &&
      !didAutoFocusSellerRef.current &&
      (contactOnlyMode || sellerContactDetection.hasSellerData)
    ) {
      didAutoFocusSellerRef.current = true;
      hydrateFromProfile(sapProfile, 0);
      isEditingRef.current = true;
      setIsEditing(true);
      setTimeout(() => {
        contactSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);
    }
  }, [isOpen, focusSellerContactUpdate, contactOnlyMode, sapProfile, sellerContactDetection.hasSellerData]);

  const handleSafeClose = () => {
    isEditingRef.current = false;
    setIsEditing(false);
    setView("FORM");
    setIsEditingAddress(false);
    setIsAddingAddress(false);
    setSplitAddresses(false);
    setShowDistrictMenu(false);
    setPendingAction(null);
    setErrorMsg("");
    if (sapProfile) {
      hydrateFromProfile(sapProfile, 0);
    }
    onClose();
  };

  const handleSelectAddress = (idx) => {
    setSelectedAddressIdx(idx);
    setIsEditingAddress(false);
    setIsAddingAddress(false);
    setShowDistrictMenu(false);
    const addr = bpAddresses[idx];
    if (addr) {
      setAddressForm({
        RowNum: addr.RowNum ?? null,
        AddressName: addr.AddressName || "",
        AddressType: addr.AddressType || "bo_ShipTo",
        Street: addr.Street || "",
        Block: addr.Block || "",
        County: addr.County || "",
        City: addr.City || "",
        State: addr.State || "15",
        ZipCode: addr.ZipCode || "",
        Country: addr.Country || "PE",
        isNew: false,
      });
    }
  };

  const availableProvinces = useMemo(() => {
    const deptObj = SAP_PERU_DEPARTMENTS.find(
      (d) => String(d.code) === String(addressForm.State || "15")
    );
    const deptName = deptObj?.name || "LIMA";
    const provs = getProvincesByDepartment(deptName);
    return provs.length > 0 ? provs : [deptName];
  }, [addressForm.State]);

  const handleDepartmentChange = (deptCode) => {
    const deptObj = SAP_PERU_DEPARTMENTS.find((d) => String(d.code) === String(deptCode));
    const deptName = deptObj?.name || "";
    const provs = deptName ? getProvincesByDepartment(deptName) : [];
    setAddressForm((prev) => ({
      ...prev,
      State: deptCode,
      City: provs.length === 1 ? provs[0] : provs.includes(prev.City) ? prev.City : (provs[0] || ""),
    }));
  };

  const filteredDistricts = useMemo(() => {
    const q = String(addressForm.County || "").trim().toUpperCase();
    const currentDeptObj = SAP_PERU_DEPARTMENTS.find(
      (d) => String(d.code) === String(addressForm.State || "15")
    );
    const currentDeptName = String(currentDeptObj?.cleanName || currentDeptObj?.name || "").toUpperCase();

    const matches = UBIGEO_DISTRICTS.filter((item) => {
      if (!q) {
        return !currentDeptName || String(item.department || "").toUpperCase() === currentDeptName;
      }
      const inName = String(item.district || "").toUpperCase().includes(q);
      const inProv = String(item.province || "").toUpperCase().includes(q);
      const inAlias = Array.isArray(item.aliases) && item.aliases.some((a) => String(a).toUpperCase().includes(q));
      return inName || inProv || inAlias;
    });

    return matches
      .sort((a, b) => {
        const aSameDept = currentDeptName && String(a.department || "").toUpperCase() === currentDeptName ? 0 : 1;
        const bSameDept = currentDeptName && String(b.department || "").toUpperCase() === currentDeptName ? 0 : 1;
        if (aSameDept !== bSameDept) return aSameDept - bSameDept;
        return String(a.district).localeCompare(String(b.district));
      })
      .slice(0, 20);
  }, [addressForm.County, addressForm.State]);

  const handleSelectDistrictOption = (item) => {
    const deptMatch = SAP_PERU_DEPARTMENTS.find(
      (d) =>
        String(d.name || "").toUpperCase() === String(item.department || "").toUpperCase() ||
        String(d.cleanName || "").toUpperCase() === String(item.department || "").toUpperCase()
    );
    setAddressForm((prev) => ({
      ...prev,
      County: String(item.district || "").toUpperCase(),
      Block: String(item.district || "").toUpperCase() || prev.Block,
      City: String(item.province || "").toUpperCase() || prev.City,
      State: deptMatch?.code || prev.State,
      ZipCode: item.ubigeo || prev.ZipCode,
    }));
    setShowDistrictMenu(false);
  };

  const handleDistrictChange = (val) => {
    const rawDist = String(val || "");
    const upperDist = rawDist.toUpperCase();
    const ubigeoMatch = getUbigeoByDistrict(upperDist);
    setAddressForm((prev) => ({
      ...prev,
      County: rawDist,
      Block: upperDist || prev.Block,
      ...(ubigeoMatch?.ubigeo ? { ZipCode: ubigeoMatch.ubigeo } : {}),
    }));
  };

  const handleZipCodeChange = (val) => {
    const cleanZip = String(val || "").replace(/\D/g, "").slice(0, 6);
    const matched = cleanZip.length === 6
      ? UBIGEO_DISTRICTS.find((d) => String(d.ubigeo) === cleanZip)
      : null;
    setAddressForm((prev) => ({
      ...prev,
      ZipCode: cleanZip,
      ...(matched ? { County: matched.district, City: matched.province, Block: matched.district } : {}),
    }));
  };

  const handleProceedToConfirm = () => {
    setErrorMsg("");
    if (!sapProfile) return;

    const cleanEmail = String(headerForm.EmailAddress || "").trim();
    const cleanCellular = String(headerForm.Cellular || "").trim();
    const hasExistingFixedPhone = Boolean(sapProfile.Phone1);

    if (!cleanCellular && !hasExistingFixedPhone) {
      setErrorMsg("SAP exige mantener al menos un teléfono móvil registrado.");
      return;
    }
    if (!cleanEmail) {
      setErrorMsg("SAP exige mantener un correo principal válido.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg("El correo principal no tiene un formato válido.");
      return;
    }
    if (sellerContactDetection.hasSellerData) {
      if (cleanCellular && isSellerPhone(cleanCellular)) {
        setErrorMsg("El teléfono móvil ingresado sigue perteneciendo a un vendedor o a la empresa. Ingresa el teléfono real del cliente.");
        contactSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      if (isSellerEmail(cleanEmail)) {
        setErrorMsg("El correo principal ingresado sigue perteneciendo a un vendedor o a la empresa. Ingresa el correo real del cliente.");
        contactSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }

    const sapMaxChecks = [
      { label: "Razón Social / Nombre", val: String(headerForm.CardName || "").trim(), max: 200 },
      { label: "Nombre Comercial", val: String(headerForm.U_VS_NOMCOM || "").trim(), max: 50 },
      { label: "Teléfono Móvil", val: cleanCellular, max: 20 },
      { label: "Correo Principal", val: cleanEmail, max: 100 },
      { label: "Contacto Principal", val: String(headerForm.ContactPerson || "").trim(), max: 90 },
      { label: "Comentarios u Observaciones Comerciales", val: String(headerForm.Notes || "").trim(), max: 100 },
    ];
    if (isEditingAddress || isAddingAddress) {
      sapMaxChecks.push(
        { label: "Alias Dirección", val: String(addressForm.AddressName || "").trim(), max: 50 },
        { label: "Dirección", val: String(addressForm.Street || "").trim(), max: 100 },
        { label: "Distrito", val: String(addressForm.County || "").trim(), max: 100 }
      );
    }
    const exceededField = sapMaxChecks.find((c) => c.val.length > c.max);
    if (exceededField) {
      setErrorMsg(
        `El campo "${exceededField.label}" supera el máximo permitido por SAP B1 (${exceededField.max} caracteres; ingresaste ${exceededField.val.length}).`
      );
      return;
    }

    const clearSellerPhone1 =
      sapProfile.Phone1 && isSellerPhone(sapProfile.Phone1) ? { Phone1: "" } : {};
    const clearSellerPhone2 =
      sapProfile.Phone2 && isSellerPhone(sapProfile.Phone2) ? { Phone2: "" } : {};

    const headerDiff = computeClientHeaderDiff(sapProfile, {
      ...sapProfile,
      ...headerForm,
      ...clearSellerPhone1,
      ...clearSellerPhone2,
      CardName: String(headerForm.CardName || "").trim().toUpperCase(),
      U_VS_NOMCOM: String(headerForm.U_VS_NOMCOM || "").trim().toUpperCase(),
      ContactPerson: String(headerForm.ContactPerson || "").trim().toUpperCase(),
      Cellular: cleanCellular,
      EmailAddress: cleanEmail.toLowerCase(),
    });

    let addressDiffItems = [];
    const addressPayloads = [];

    const normalizedAddressForm = {
      ...addressForm,
      AddressName: String(addressForm.AddressName || "").trim().toUpperCase(),
      Street: String(addressForm.Street || "").trim().toUpperCase(),
      Block: String(addressForm.Block || "").trim().toUpperCase(),
      County: String(addressForm.County || "").trim().toUpperCase(),
      City: String(addressForm.City || "").trim().toUpperCase(),
    };

    if (isEditingAddress || isAddingAddress) {
      if (isUnifiedMode) {
        const fiscalAddr = bpAddresses.find((a) => a?.AddressType === "bo_BillTo");
        const shipAddr = bpAddresses.find((a) => a?.AddressType === "bo_ShipTo");
        [fiscalAddr, shipAddr].filter(Boolean).forEach((targetAddr) => {
          const diff = computeAddressDiff(targetAddr, {
            ...normalizedAddressForm,
            RowNum: targetAddr.RowNum ?? null,
            AddressName: targetAddr.AddressName || "",
            AddressType: targetAddr.AddressType || "bo_ShipTo",
            isNew: false,
          });
          if (diff.changed && diff.addressPayload) {
            addressDiffItems = [...addressDiffItems, ...diff.diffItems];
            addressPayloads.push(diff.addressPayload);
          }
        });
      } else {
        const hasEditableAddr =
          isAddingAddress || (bpAddresses.length > 0 && Boolean(bpAddresses[selectedAddressIdx]));
        const origAddr =
          !isAddingAddress && bpAddresses.length > 0
            ? bpAddresses[selectedAddressIdx]
            : null;
        const addrDiff = hasEditableAddr
          ? computeAddressDiff(origAddr, normalizedAddressForm)
          : { changed: false, addressPayload: null, diffItems: [] };
        if (addrDiff.changed && addrDiff.addressPayload) {
          addressDiffItems = addrDiff.diffItems;
          addressPayloads.push(addrDiff.addressPayload);
        }
      }
    }

    const combinedDiffs = [...headerDiff.diffItems, ...addressDiffItems];
    if (combinedDiffs.length === 0) {
      setErrorMsg("No se detectaron cambios respecto a los datos actuales en SAP.");
      return;
    }

    const proposedChanges = {};
    if (Object.keys(headerDiff.headerChanges).length > 0) {
      proposedChanges.header = headerDiff.headerChanges;
    }
    if (addressPayloads.length > 0) {
      proposedChanges.addresses = addressPayloads;
    }

    setPendingAction({
      requestType: "UPDATE_CLIENT",
      proposedChanges,
      diffItems: combinedDiffs,
      title: "Confirmar actualización en SAP B1",
    });
    setView("CONFIRM");
  };

  const handlePrepareFreezeToggle = () => {
    setErrorMsg("");
    const nextType = isClientFrozen ? "REACTIVATE_CLIENT" : "FREEZE_CLIENT";
    setPendingAction({
      requestType: nextType,
      proposedChanges: isClientFrozen ? { reactivate: true } : { freeze: true },
      diffItems: [
        {
          field: "Frozen",
          label: "Estado del Cliente en SAP",
          before: isClientFrozen ? "Inactivo / Congelado" : "Activo en SAP",
          after: isClientFrozen ? "Activo (Valid: tYES)" : "Inactivo / Congelado (Frozen: tYES)",
        },
      ],
      title: isClientFrozen
        ? "Confirmar reactivación de cliente en SAP"
        : "Confirmar inactivación segura en SAP",
    });
    setView("CONFIRM");
  };

  const handleConfirmSave = async () => {
    if (!pendingAction || !sapProfile) return;
    setIsSaving(true);
    setErrorMsg("");

    try {
      const res = await createClientUpdateRequest(sapProfile.CardCode, {
        requestType: pendingAction.requestType,
        proposedChanges: pendingAction.proposedChanges,
        reason:
          pendingAction.requestType === "FREEZE_CLIENT"
            ? "Inactivado desde ficha del cliente"
            : pendingAction.requestType === "REACTIVATE_CLIENT"
            ? "Reactivado desde ficha del cliente"
            : "",
        applyImmediately: true,
      });

      queryClient.invalidateQueries({ queryKey: ["clientSapProfile", sapProfile.CardCode] });
      queryClient.invalidateQueries({ queryKey: ["client"] });
      queryClient.invalidateQueries({ queryKey: ["clientDeliveryPoints"] });
      queryClient.invalidateQueries({ queryKey: ["deliveryPoints"] });
      queryClient.invalidateQueries({ queryKey: ["clientByName"] });

      if (res?.profile && typeof onClientSynced === "function") {
        onClientSynced(res.profile);
      }

      toast({
        title: "Cliente actualizado en SAP B1",
        description: res?.message || `Cambios sincronizados correctamente para ${sapProfile.CardCode}.`,
        status: "success",
        duration: 4000,
        isClosable: true,
      });

      setPendingAction(null);
      setIsEditing(false);
      setIsEditingAddress(false);
      setIsAddingAddress(false);
      setView("FORM");
      onClose();
    } catch (err) {
      setErrorMsg(getApiErrorMsg(err, "No se pudo actualizar el cliente en SAP B1."));
    } finally {
      setIsSaving(false);
    }
  };

  const fieldsLocked = !isEditing;
  const addressLocked = !(isEditingAddress || isAddingAddress);
  const canConfirmChanges = isEditing || isEditingAddress || isAddingAddress;

  const getInputLockProps = (locked) =>
    locked
      ? {
          bg: "#f1f5f9",
          color: "#334155",
          borderColor: "#e2e8f0",
          fontWeight: "600",
          isReadOnly: true,
          cursor: "not-allowed",
          _focus: { borderColor: "#e2e8f0", boxShadow: "none" },
          _hover: { borderColor: "#e2e8f0" },
        }
      : {
          bg: "white",
          color: "gray.900",
          borderColor: "#86efac",
          fontWeight: "600",
          isReadOnly: false,
          _focus: { borderColor: "#166534", boxShadow: "0 0 0 1px #166534" },
        };

  // Para <Select>: evitar la opacidad 0.4 que Chakra pone por defecto al deshabilitarlo
  const getSelectLockProps = (locked) =>
    locked
      ? {
          bg: "#f1f5f9",
          color: "#334155",
          borderColor: "#e2e8f0",
          fontWeight: "600",
          isDisabled: true,
          opacity: 1,
          _disabled: {
            opacity: 1,
            bg: "#f1f5f9",
            color: "#334155",
            borderColor: "#e2e8f0",
            cursor: "not-allowed",
          },
        }
      : {
          bg: "white",
          color: "gray.900",
          borderColor: "#86efac",
          fontWeight: "600",
          isDisabled: false,
          _focus: { borderColor: "#166534", boxShadow: "0 0 0 1px #166534" },
        };

  const fieldProps = getInputLockProps(fieldsLocked);
  const selectProps = getSelectLockProps(fieldsLocked);
  const addrFieldProps = getInputLockProps(addressLocked);
  const addrSelectProps = getSelectLockProps(addressLocked);

  const isJuridica =
    sapProfile?.U_BPP_BPTP === "TPJ" ||
    String(sapProfile?.FederalTaxID || "").length === 11;

  const missingContactWarning =
    sapProfile && ((!sapProfile.Phone1 && !sapProfile.Cellular) || !sapProfile.EmailAddress);

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleSafeClose}
      closeOnOverlayClick={false}
      closeOnEsc={false}
      size={{ base: "full", md: contactOnlyMode ? "3xl" : "4xl" }}
      scrollBehavior="inside"
      isCentered
    >
      <ModalOverlay bg="blackAlpha.700" backdropFilter="blur(4px)" />
      <ModalContent
        borderRadius={{ base: "none", md: "2xl" }}
        border="1px solid"
        borderColor="gray.200"
        boxShadow="2xl"
        overflow="hidden"
        maxH={{ base: "100dvh", md: "92vh" }}
      >
        {/* Header estilo CreateBusinessPartnerModal con paleta corporativa */}
        <ModalHeader
          bg="linear-gradient(135deg, #064e3b 0%, #14532d 100%)"
          color="white"
          py={3.5}
          px={{ base: 4, md: 6 }}
          borderBottom="1px solid"
          borderColor="whiteAlpha.200"
        >
          <Flex justify="space-between" align="center" wrap="wrap" gap={2} pr={8}>
            <HStack spacing={3} minW="0" flex="1">
              <Flex
                w="36px"
                h="36px"
                borderRadius="xl"
                bg="whiteAlpha.200"
                align="center"
                justify="center"
                flexShrink={0}
              >
                <Building2 size={18} color="white" />
              </Flex>
              <VStack align="start" spacing={0.5} minW="0" flex="1">
                <Text
                  fontSize={{ base: "14px", md: "16px" }}
                  fontWeight="900"
                  letterSpacing="tight"
                  noOfLines={2}
                  wordBreak="break-word"
                  title={sapProfile?.CardName || client?.CardName || ""}
                >
                  {sapProfile?.CardName || client?.CardName || "Datos Maestros del Socio de Negocio"}
                </Text>
                <HStack spacing={1.5} flexWrap="wrap">
                  <Badge bg="whiteAlpha.200" color="white" fontSize="10px" px={2} py={0.5} borderRadius="md" fontWeight="700">
                    Cód: {sapProfile?.CardCode || cardCode}
                  </Badge>
                  {sapProfile?.FederalTaxID && (
                    <Badge bg="whiteAlpha.200" color="white" fontSize="10px" px={2} py={0.5} borderRadius="md" fontWeight="700">
                      RUC/DNI: {sapProfile.FederalTaxID}
                    </Badge>
                  )}
                  {sapProfile && (
                    <Badge
                      bg={isClientFrozen ? "red.500" : "#dcfce7"}
                      color={isClientFrozen ? "white" : "#166534"}
                      fontSize="10px"
                      px={2}
                      py={0.5}
                      borderRadius="md"
                      fontWeight="800"
                    >
                      {isClientFrozen ? "INACTIVO EN SAP" : "ACTIVO EN SAP"}
                    </Badge>
                  )}
                </HStack>
              </VStack>
            </HStack>
          </Flex>
        </ModalHeader>
        <ModalCloseButton color="white" top={3.5} right={3.5} borderRadius="full" />

        <ModalBody py={4} px={{ base: 3.5, md: 6 }} bg="#f8fafc">
          {isLoading ? (
            <VStack spacing={3} align="stretch">
              <Skeleton height="95px" borderRadius="xl" />
              <Skeleton height="145px" borderRadius="xl" />
              <Skeleton height="120px" borderRadius="xl" />
            </VStack>
          ) : error ? (
            <Alert status="error" borderRadius="xl">
              <AlertIcon />
              <Box flex="1">
                <Text fontSize="xs" fontWeight="800">
                  No se pudo cargar la ficha desde SAP B1
                </Text>
                <Text fontSize="xs">{getApiErrorMsg(error, "Error de conexión")}</Text>
                <Button size="xs" mt={2} colorScheme="red" variant="outline" onClick={() => refetch()}>
                  Reintentar
                </Button>
              </Box>
            </Alert>
          ) : view === "CONFIRM" && pendingAction ? (
            <VStack spacing={3.5} align="stretch">
              {errorMsg && (
                <Alert status="error" borderRadius="xl" fontSize="xs">
                  <AlertIcon />
                  {errorMsg}
                </Alert>
              )}

              <Box p={4} bg="white" borderRadius="xl" border="1.5px solid" borderColor="#22c55e" boxShadow="sm">
                <Flex align="center" gap={2} mb={3}>
                  <Flex w="26px" h="26px" borderRadius="md" bg="#dcfce7" color="#166534" align="center" justify="center">
                    <CheckCircle2 size={15} />
                  </Flex>
                  <Text fontSize="xs" fontWeight="900" color="#166534" textTransform="uppercase">
                    {pendingAction.title}
                  </Text>
                </Flex>

                <TableContainer border="1px solid" borderColor="gray.200" borderRadius="lg" overflowX="auto">
                  <Table size="sm">
                    <Thead bg="#f8fafc">
                      <Tr>
                        <Th fontSize="10px" color="gray.600">Campo</Th>
                        <Th fontSize="10px" color="gray.600">Actual en SAP</Th>
                        <Th fontSize="10px" color="gray.600">Nuevo Valor</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {pendingAction.diffItems.map((item, idx) => (
                        <Tr key={`${item.field}-${idx}`}>
                          <Td fontWeight="700" fontSize="xs" color="gray.700" whiteSpace="normal">
                            {item.label || item.field}
                          </Td>
                          <Td fontSize="xs" whiteSpace="normal">
                            <Box
                              as="span"
                              px={2}
                              py={0.5}
                              borderRadius="md"
                              bg={item.before ? "red.50" : "gray.100"}
                              color={item.before ? "red.700" : "gray.500"}
                              textDecoration={item.before ? "line-through" : "none"}
                            >
                              {item.before || "(Vacío)"}
                            </Box>
                          </Td>
                          <Td fontSize="xs" whiteSpace="normal">
                            <Box
                              as="span"
                              px={2}
                              py={0.5}
                              borderRadius="md"
                              bg="#dcfce7"
                              color="#166534"
                              fontWeight="800"
                            >
                              {item.after || "(Vacío)"}
                            </Box>
                          </Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                </TableContainer>
              </Box>
            </VStack>
          ) : (
            <VStack spacing={4} align="stretch">
              {errorMsg && (
                <Alert status="error" borderRadius="xl" fontSize="xs">
                  <AlertIcon />
                  {errorMsg}
                </Alert>
              )}

              {missingContactWarning && (
                <Alert status="warning" borderRadius="xl" fontSize="xs">
                  <AlertIcon />
                  Este cliente antiguo tiene vacío el teléfono y/o correo principal en SAP; complétalos para guardar cambios.
                </Alert>
              )}

              {sellerContactDetection.hasSellerData && (
                <Alert status="warning" bg="#fffbeb" border="1px solid" borderColor="#f59e0b" borderRadius="lg" py={2} px={3} fontSize="11px">
                  <AlertIcon color="#d97706" boxSize={4} />
                  <Box>
                    <Text fontWeight="800" color="#92400e" lineHeight="1.2">
                      Actualiza los canales de contacto con los datos reales del cliente
                    </Text>
                    <Text color="#78350f" fontSize="10.5px" lineHeight="1.25" mt={0.5}>
                      {sellerContactDetection.shortReasonText || sellerContactDetection.reasonText}
                    </Text>
                  </Box>
                </Alert>
              )}

              {!contactOnlyMode && (
                <>
                  {/* Barra de Estado / Lápiz */}
              <Flex
                justify="space-between"
                align="center"
                wrap="wrap"
                gap={2}
                px={3.5}
                py={2.5}
                bg={isEditing ? "#f0fdf4" : "white"}
                border="1px solid"
                borderColor={isEditing ? "#86efac" : "gray.200"}
                borderRadius="xl"
                boxShadow="xs"
              >
                <HStack spacing={2.5}>
                  <Flex
                    w="26px"
                    h="26px"
                    borderRadius="lg"
                    bg={isEditing ? "#dcfce7" : "#f1f5f9"}
                    color={isEditing ? "#166534" : "#64748b"}
                    align="center"
                    justify="center"
                  >
                    {isEditing ? <Pencil size={13} /> : <Lock size={13} />}
                  </Flex>
                  <Box>
                    <Text fontSize="xs" fontWeight="800" color={isEditing ? "#166534" : "gray.700"}>
                      {isEditing ? "Modo Edición Activo" : "Ficha en Modo Lectura"}
                    </Text>
                    <Text fontSize="10.5px" color="gray.500">
                      {isEditing
                        ? "Modifica los campos habilitados y pulsa Continuar para confirmar."
                        : "Pulsa el lápiz para desbloquear y modificar los datos del cliente."}
                    </Text>
                  </Box>
                </HStack>

                {!isEditing ? (
                  <Button
                    size="xs"
                    h="28px"
                    px={3}
                    bg="#166534"
                    color="white"
                    _hover={{ bg: "#0f5132" }}
                    leftIcon={<Pencil size={12} />}
                    fontWeight="800"
                    borderRadius="lg"
                    boxShadow="xs"
                    onClick={() => {
                      setIsEditing(true);
                      setErrorMsg("");
                    }}
                  >
                    Editar Datos
                  </Button>
                ) : (
                  <Button
                    size="xs"
                    h="28px"
                    px={3}
                    variant="outline"
                    bg="white"
                    borderColor="gray.300"
                    color="gray.700"
                    _hover={{ bg: "gray.100" }}
                    leftIcon={<X size={12} />}
                    fontWeight="700"
                    borderRadius="lg"
                    onClick={() => {
                      setIsEditing(false);
                      setIsEditingAddress(false);
                      setIsAddingAddress(false);
                      setErrorMsg("");
                      hydrateFromProfile(sapProfile, selectedAddressIdx);
                    }}
                  >
                    Cancelar edición
                  </Button>
                )}
              </Flex>

              {/* ── SECCIÓN 1: IDENTIFICACIÓN Y DATOS FISCALES ── */}
              <Box bg="white" p={4} borderRadius="xl" border="1px solid" borderColor="gray.200" boxShadow="xs">
                <Flex align="center" gap={2} mb={3}>
                  <Flex w="24px" h="24px" borderRadius="md" bg="#dcfce7" color="#166534" align="center" justify="center" flexShrink={0}>
                    <FileText size={13} />
                  </Flex>
                  <Text fontSize="11.5px" fontWeight="900" color="#166534" textTransform="uppercase" letterSpacing="wider">
                    1. Identificación y Datos Fiscales
                  </Text>
                </Flex>

                <Grid templateColumns={{ base: "1fr", sm: "repeat(2, 1fr)", md: "135px 1fr 195px" }} gap={3}>
                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="700" color="gray.700" mb={1}>
                      Tipo Persona 🔒
                    </FormLabel>
                    <Input
                      size="sm"
                      borderRadius="md"
                      value={isJuridica ? "Jurídica" : "Natural"}
                      isReadOnly
                      bg="#f1f5f9"
                      color="#475569"
                      borderColor="#e2e8f0"
                      fontWeight="600"
                      cursor="not-allowed"
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="700" color="gray.700" mb={1}>
                      Código / Documento RUC-DNI 🔒
                    </FormLabel>
                    <Input
                      size="sm"
                      borderRadius="md"
                      value={`${sapProfile?.CardCode || cardCode} • ${sapProfile?.FederalTaxID || "—"}`}
                      isReadOnly
                      bg="#f1f5f9"
                      color="#334155"
                      borderColor="#e2e8f0"
                      fontWeight="700"
                      cursor="not-allowed"
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="xs" fontWeight="700" color="gray.700" mb={1}>
                      Tipo SN (Segmento)
                    </FormLabel>
                    <Select
                      size="sm"
                      borderRadius="md"
                      placeholder="-- Seleccionar --"
                      value={headerForm.U_TQC_TPSN}
                      onChange={(e) => setHeaderForm((p) => ({ ...p, U_TQC_TPSN: e.target.value }))}
                      {...selectProps}
                    >
                      {TYPE_SN_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>

                <Grid templateColumns={{ base: "1fr", md: "1.4fr 1fr" }} gap={3} mt={3}>
                  <FormControl isRequired>
                    <Flex justify="space-between" align="center" mb={1}>
                      <FormLabel fontSize="xs" fontWeight="700" color="gray.700" m={0}>
                        Razón Social / Nombre
                      </FormLabel>
                      {isEditing && (
                        <Text fontSize="10px" color={headerForm.CardName.length >= 200 ? "orange.600" : "gray.400"} fontWeight="600">
                          {headerForm.CardName.length}/200 SAP
                        </Text>
                      )}
                    </Flex>
                    <Input
                      size="sm"
                      borderRadius="md"
                      textTransform="uppercase"
                      maxLength={200}
                      value={headerForm.CardName}
                      onChange={(e) =>
                        !fieldsLocked &&
                        setHeaderForm((p) => ({ ...p, CardName: e.target.value }))
                      }
                      {...fieldProps}
                      fontWeight="700"
                    />
                  </FormControl>

                  <FormControl>
                    <Flex justify="space-between" align="center" mb={1}>
                      <FormLabel fontSize="xs" fontWeight="700" color="gray.700" m={0}>
                        Nombre Comercial
                      </FormLabel>
                      {isEditing && (
                        <Text fontSize="10px" color={headerForm.U_VS_NOMCOM.length >= 50 ? "orange.600" : "gray.400"} fontWeight="600">
                          {headerForm.U_VS_NOMCOM.length}/50 SAP
                        </Text>
                      )}
                    </Flex>
                    <Input
                      size="sm"
                      borderRadius="md"
                      textTransform="uppercase"
                      maxLength={50}
                      placeholder="Nombre comercial"
                      value={headerForm.U_VS_NOMCOM}
                      onChange={(e) =>
                        !fieldsLocked &&
                        setHeaderForm((p) => ({ ...p, U_VS_NOMCOM: e.target.value }))
                      }
                      {...fieldProps}
                    />
                  </FormControl>
                </Grid>
              </Box>

              {/* ── SECCIÓN 2: DIRECCIONES EN SAP (DIRECTORIO VISUAL + UBIGEO AUTO) ── */}
              <Box bg="white" p={4} borderRadius="xl" border="1px solid" borderColor="gray.200" boxShadow="xs">
                <Flex justify="space-between" align="center" wrap="wrap" gap={2} mb={3}>
                  <Flex align="center" gap={2}>
                    <Flex w="24px" h="24px" borderRadius="md" bg="#dcfce7" color="#166534" align="center" justify="center" flexShrink={0}>
                      <MapPin size={13} />
                    </Flex>
                    <Box>
                      <HStack spacing={2} align="center" flexWrap="wrap">
                        <Text fontSize="11.5px" fontWeight="900" color="#166534" textTransform="uppercase" letterSpacing="wider">
                          {isUnifiedMode
                            ? "2. Dirección Fiscal y Despacho"
                            : `2. Direcciones en SAP (${bpAddresses.length})`}
                        </Text>
                        {bpAddresses.length > 0 && (
                          isUnifiedMode ? (
                            <Badge bg="#dcfce7" color="#166534" fontSize="9px" px={1.5} borderRadius="sm">
                              FISCAL + ALMACEN (Misma dirección)
                            </Badge>
                          ) : (
                            <HStack spacing={1}>
                              {addressCounts.fiscal > 0 && (
                                <Badge colorScheme="purple" fontSize="9px" px={1.5} borderRadius="sm">
                                  {addressCounts.fiscal} Fiscal
                                </Badge>
                              )}
                              {addressCounts.shipTo > 0 && (
                                <Badge bg="#dcfce7" color="#166534" fontSize="9px" px={1.5} borderRadius="sm">
                                  {addressCounts.shipTo} {addressCounts.shipTo === 1 ? "Entrega" : "Entregas"}
                                </Badge>
                              )}
                            </HStack>
                          )
                        )}
                      </HStack>
                    </Box>
                  </Flex>

                  <HStack spacing={2.5} flexWrap="wrap">
                    {hasUnifiedAddressPair && !isAddingAddress && (
                      <HStack spacing={1.5}>
                        <Text fontSize="10.5px" color="gray.600" fontWeight="600">
                          Separar Fiscal / Almacén
                        </Text>
                        <Switch
                          size="sm"
                          colorScheme="emerald"
                          isChecked={splitAddresses}
                          onChange={(e) => {
                            setSplitAddresses(e.target.checked);
                            handleSelectAddress(0);
                          }}
                        />
                      </HStack>
                    )}
                    {!isUnifiedMode && bpAddresses.length >= 4 && (
                      <InputGroup size="xs" w={{ base: "150px", sm: "185px" }}>
                        <InputLeftElement pointerEvents="none">
                          <Search size={12} color="#94a3b8" />
                        </InputLeftElement>
                        <Input
                          placeholder="Filtrar sede..."
                          borderRadius="md"
                          bg="#f8fafc"
                          value={addressSearch}
                          onChange={(e) => setAddressSearch(e.target.value)}
                        />
                      </InputGroup>
                    )}
                      <Button
                        size="xs"
                        bg={isAddingAddress ? "#0f766e" : "#f0fdf4"}
                        color={isAddingAddress ? "white" : "#166534"}
                        border="1px solid"
                        borderColor={isAddingAddress ? "#0f766e" : "#86efac"}
                        _hover={{ bg: isAddingAddress ? "#115e59" : "#dcfce7" }}
                        leftIcon={<Plus size={12} />}
                        fontWeight="800"
                        onClick={() => {
                          setIsAddingAddress(true);
                          setIsEditingAddress(false);
                          setAddressForm({ ...EMPTY_NEW_ADDRESS, isNew: true });
                        }}
                      >
                        Nueva Entrega
                      </Button>
                  </HStack>
                </Flex>

                {/* Grid ordenado de tarjetas solo cuando hay múltiples sedes o direcciones separadas */}
                {bpAddresses.length > 0 && !isUnifiedMode && (
                  <Box
                    mb={3.5}
                    p={2}
                    bg="#f8fafc"
                    borderRadius="lg"
                    border="1px solid"
                    borderColor="gray.200"
                    maxH="138px"
                    overflowY="auto"
                  >
                    {filteredAddresses.length === 0 ? (
                      <Text fontSize="xs" color="gray.500" textAlign="center" py={2}>
                        No hay direcciones que coincidan con "{addressSearch}".
                      </Text>
                    ) : (
                      <Grid
                        templateColumns={{ base: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)" }}
                        gap={2}
                      >
                        {filteredAddresses.map(({ addr, idx }) => {
                          const isFiscal = addr.AddressType === "bo_BillTo";
                          const isSelected = !isAddingAddress && selectedAddressIdx === idx;
                          return (
                            <Box
                              key={`${addr.AddressName}-${addr.RowNum ?? idx}`}
                              as="button"
                              type="button"
                              textAlign="left"
                              p={2}
                              borderRadius="lg"
                              bg={isSelected ? "white" : "whiteAlpha.800"}
                              border={isSelected ? "1.5px solid" : "1px solid"}
                              borderColor={isSelected ? "#166534" : "gray.200"}
                              boxShadow={isSelected ? "sm" : "none"}
                              _hover={{ borderColor: isSelected ? "#166534" : "#86efac", bg: "white" }}
                              transition="all 0.15s ease"
                              onClick={() => handleSelectAddress(idx)}
                            >
                              <Flex justify="space-between" align="center" gap={1.5} mb={0.5}>
                                <HStack spacing={1.5} minW="0" flex="1">
                                  <Box color={isSelected ? "#166534" : "gray.500"} flexShrink={0}>
                                    {isFiscal ? <Building2 size={12} /> : <Truck size={12} />}
                                  </Box>
                                  <Text
                                    fontSize="11px"
                                    fontWeight="800"
                                    color={isSelected ? "#166534" : "gray.800"}
                                    isTruncated
                                  >
                                    {addr.AddressName || `Sede ${idx + 1}`}
                                  </Text>
                                </HStack>
                                <Badge
                                  colorScheme={isFiscal ? "purple" : "emerald"}
                                  bg={isFiscal ? "purple.50" : "#dcfce7"}
                                  color={isFiscal ? "purple.700" : "#166534"}
                                  fontSize="8.5px"
                                  px={1.5}
                                  borderRadius="sm"
                                  flexShrink={0}
                                >
                                  {isFiscal ? "FISCAL" : "ENTREGA"}
                                </Badge>
                              </Flex>
                              <Text fontSize="10px" color="gray.500" noOfLines={1}>
                                {addr.Street || "Sin dirección"}
                              </Text>
                            </Box>
                          );
                        })}
                      </Grid>
                    )}
                  </Box>
                )}

                {bpAddresses.length === 0 && !isAddingAddress ? (
                  <Text fontSize="xs" color="gray.500" fontStyle="italic">
                    Este cliente no tiene direcciones detalladas en BPAddresses. Pulsa Editar y "+ Nueva Entrega" si deseas agregar una.
                  </Text>
                ) : (
                  <Box
                    p={3}
                    bg={isAddingAddress ? "#f0fdfa" : isEditingAddress ? "#f0fdf4" : "#f8fafc"}
                    borderRadius="lg"
                    border="1px solid"
                    borderColor={isAddingAddress ? "#5eead4" : isEditingAddress ? "#86efac" : "gray.200"}
                  >
                    <VStack spacing={3} align="stretch">
                      <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
                        <HStack spacing={1.5}>
                          {addressLocked ? <Lock size={12} color="#64748b" /> : <Pencil size={12} color="#166534" />}
                          <Text fontSize="11px" fontWeight="800" color={addressLocked ? "gray.600" : "#166534"}>
                            {isAddingAddress
                              ? "Registrando Nueva Dirección de Entrega"
                              : isEditingAddress
                              ? `Editando Dirección${isUnifiedMode ? " (Fiscal + Almacén)" : addressForm.AddressName ? ` (${addressForm.AddressName})` : ""}`
                              : `Detalle en solo lectura${isUnifiedMode ? " (Fiscal + Almacén)" : addressForm.AddressName ? ` (${addressForm.AddressName})` : ""}`}
                          </Text>
                        </HStack>

                        {!isAddingAddress ? (
                          !isEditingAddress ? (
                            <Button
                              size="xs"
                              h="24px"
                              px={2.5}
                              bg="white"
                              color="#166534"
                              border="1px solid"
                              borderColor="#86efac"
                              _hover={{ bg: "#dcfce7" }}
                              leftIcon={<Pencil size={11} />}
                              fontWeight="800"
                              onClick={() => {
                                setIsEditingAddress(true);
                                setErrorMsg("");
                              }}
                            >
                              Editar dirección
                            </Button>
                          ) : (
                            <Button
                              size="xs"
                              h="24px"
                              px={2.5}
                              variant="outline"
                              bg="white"
                              borderColor="gray.300"
                              color="gray.700"
                              _hover={{ bg: "gray.100" }}
                              leftIcon={<X size={11} />}
                              fontWeight="700"
                              onClick={() => {
                                handleSelectAddress(selectedAddressIdx);
                                setErrorMsg("");
                              }}
                            >
                              Cancelar dirección
                            </Button>
                          )
                        ) : (
                          <Button
                            size="xs"
                            h="24px"
                            px={2.5}
                            variant="outline"
                            bg="white"
                            borderColor="gray.300"
                            color="gray.700"
                            _hover={{ bg: "gray.100" }}
                            leftIcon={<X size={11} />}
                            fontWeight="700"
                            onClick={() => {
                              handleSelectAddress(selectedAddressIdx);
                              setErrorMsg("");
                            }}
                          >
                            Cancelar nueva
                          </Button>
                        )}
                      </Flex>

                      {isAddingAddress && (
                        <FormControl isRequired>
                          <FormLabel fontSize="xs" fontWeight="700" color="teal.800" mb={1}>
                            Nombre Nueva Sede / Almacén (bo_ShipTo)
                          </FormLabel>
                          <Input
                            size="sm"
                            borderRadius="md"
                            textTransform="uppercase"
                            maxLength={50}
                            placeholder="ALMACEN SUR"
                            value={addressForm.AddressName}
                            onChange={(e) =>
                              setAddressForm((p) => ({
                                ...p,
                                AddressName: e.target.value,
                              }))
                            }
                            bg="white"
                            borderColor="teal.400"
                            fontWeight="700"
                          />
                        </FormControl>
                      )}

                      <FormControl>
                        <Flex justify="space-between" align="center" mb={1}>
                          <FormLabel fontSize="xs" fontWeight="700" color="gray.700" m={0}>
                            Dirección (Calle / Av. / Jr. / Nro){" "}
                            {isUnifiedMode ? (
                              <Badge ml={1} fontSize="9px" bg="#dcfce7" color="#166534">
                                FISCAL + ALMACEN
                              </Badge>
                            ) : (
                              !isAddingAddress && addressForm.AddressName && (
                                <Badge ml={1} fontSize="9px" colorScheme={addressForm.AddressType === "bo_BillTo" ? "purple" : "green"}>
                                  {addressForm.AddressName}
                                </Badge>
                              )
                            )}
                          </FormLabel>
                          {!addressLocked && (
                            <Text fontSize="10px" color={addressForm.Street.length >= 100 ? "orange.600" : "gray.400"} fontWeight="600">
                              {addressForm.Street.length}/100 SAP
                            </Text>
                          )}
                        </Flex>
                        <Input
                          size="sm"
                          borderRadius="md"
                          textTransform="uppercase"
                          maxLength={100}
                          value={addressForm.Street}
                          onChange={(e) =>
                            !addressLocked &&
                            setAddressForm((p) => ({ ...p, Street: e.target.value }))
                          }
                          {...addrFieldProps}
                        />
                      </FormControl>

                      <Grid templateColumns={{ base: "1fr", sm: "repeat(2, 1fr)", md: "1.2fr 1fr 1fr 120px" }} gap={2.5}>
                        <FormControl display="flex" flexDirection="column" justifyContent="space-between">
                          <FormLabel fontSize="xs" fontWeight="700" color="gray.700" minH={{ base: "auto", sm: "20px" }} display="flex" alignItems="flex-end" mb={1}>
                            Departamento
                          </FormLabel>
                          <Select
                            size="sm"
                            borderRadius="md"
                            value={addressForm.State || "15"}
                            onChange={(e) => !addressLocked && handleDepartmentChange(e.target.value)}
                            {...addrSelectProps}
                          >
                            {SAP_PERU_DEPARTMENTS.map((dept) => (
                              <option key={dept.code} value={dept.code}>
                                {dept.code} - {dept.name}
                              </option>
                            ))}
                          </Select>
                        </FormControl>

                        <FormControl display="flex" flexDirection="column" justifyContent="space-between">
                          <FormLabel fontSize="xs" fontWeight="700" color="gray.700" minH={{ base: "auto", sm: "20px" }} display="flex" alignItems="flex-end" mb={1}>
                            Provincia
                          </FormLabel>
                          <Select
                            size="sm"
                            borderRadius="md"
                            value={addressForm.City}
                            onChange={(e) =>
                              !addressLocked &&
                              setAddressForm((p) => ({ ...p, City: e.target.value.toUpperCase() }))
                            }
                            {...addrSelectProps}
                          >
                            {addressForm.City && !availableProvinces.includes(addressForm.City) && (
                              <option value={addressForm.City}>{addressForm.City}</option>
                            )}
                            {availableProvinces.map((prov) => (
                              <option key={prov} value={prov}>
                                {prov}
                              </option>
                            ))}
                          </Select>
                        </FormControl>

                        <FormControl position="relative" display="flex" flexDirection="column" justifyContent="space-between">
                          <FormLabel fontSize="xs" fontWeight="700" color="gray.700" minH={{ base: "auto", sm: "20px" }} display="flex" alignItems="flex-end" mb={1}>
                            Distrito
                          </FormLabel>
                          <Input
                            size="sm"
                            borderRadius="md"
                            autoComplete="off"
                            textTransform="uppercase"
                            placeholder="Buscar distrito..."
                            value={addressForm.County}
                            onFocus={() => {
                              if (!addressLocked) setShowDistrictMenu(true);
                            }}
                            onBlur={() => {
                              setTimeout(() => setShowDistrictMenu(false), 150);
                            }}
                            onChange={(e) => {
                              if (addressLocked) return;
                              handleDistrictChange(e.target.value);
                              setShowDistrictMenu(true);
                            }}
                            {...addrFieldProps}
                          />
                          {!addressLocked && showDistrictMenu && filteredDistricts.length > 0 && (
                            <Box
                              position="absolute"
                              top="100%"
                              left={0}
                              right={0}
                              mt={1}
                              bg="white"
                              border="1px solid"
                              borderColor="#86efac"
                              borderRadius="lg"
                              boxShadow="lg"
                              zIndex={30}
                              maxH="180px"
                              overflowY="auto"
                              py={1}
                            >
                              {filteredDistricts.map((item) => (
                                <Flex
                                  key={item.ubigeo}
                                  px={2.5}
                                  py={1.5}
                                  justify="space-between"
                                  align="center"
                                  gap={2}
                                  cursor="pointer"
                                  _hover={{ bg: "#f0fdf4" }}
                                  onMouseDown={(ev) => {
                                    ev.preventDefault();
                                    handleSelectDistrictOption(item);
                                  }}
                                >
                                  <Box minW="0" flex="1">
                                    <Text fontSize="xs" fontWeight="700" color="gray.800" isTruncated>
                                      {item.district}
                                    </Text>
                                    <Text fontSize="9.5px" color="gray.500" isTruncated>
                                      {item.province} • {item.department}
                                    </Text>
                                  </Box>
                                  <Badge bg="#dcfce7" color="#166534" fontSize="9px" px={1.5} borderRadius="sm" flexShrink={0}>
                                    {item.ubigeo}
                                  </Badge>
                                </Flex>
                              ))}
                            </Box>
                          )}
                        </FormControl>

                        <FormControl display="flex" flexDirection="column" justifyContent="space-between">
                          <Flex justify="space-between" align="center" minH={{ base: "auto", sm: "20px" }} mb={1}>
                            <FormLabel fontSize="xs" fontWeight="700" color="gray.700" m={0}>
                              Ubigeo
                            </FormLabel>
                            {addressForm.ZipCode && (
                              <Badge bg="#dcfce7" color="#166534" fontSize="8.5px" px={1} borderRadius="sm">
                                AUTO
                              </Badge>
                            )}
                          </Flex>
                          <Input
                            size="sm"
                            borderRadius="md"
                            placeholder="150141"
                            value={addressForm.ZipCode}
                            onChange={(e) => !addressLocked && handleZipCodeChange(e.target.value)}
                            {...addrFieldProps}
                          />
                        </FormControl>
                      </Grid>
                    </VStack>
                  </Box>
                )}
              </Box>
                </>
              )}

              {/* ── SECCIÓN 3: CANALES DE CONTACTO DIRECTO ── */}
              <Box
                ref={contactSectionRef}
                bg="white"
                p={4}
                borderRadius="xl"
                border={sellerContactDetection.hasSellerData ? "2px solid" : "1px solid"}
                borderColor={sellerContactDetection.hasSellerData ? "#f59e0b" : "gray.200"}
                boxShadow={sellerContactDetection.hasSellerData ? "0 0 0 3px rgba(245, 158, 11, 0.12)" : "xs"}
              >
                <Flex align="center" justify="space-between" wrap="wrap" gap={2} mb={3}>
                  <Flex align="center" gap={2}>
                    <Flex w="24px" h="24px" borderRadius="md" bg="#dcfce7" color="#166534" align="center" justify="center" flexShrink={0}>
                      <Phone size={13} />
                    </Flex>
                    <Text fontSize="11.5px" fontWeight="900" color="#166534" textTransform="uppercase" letterSpacing="wider">
                      3. Canales de Contacto Directo
                    </Text>
                  </Flex>
                  {sellerContactDetection.hasSellerData && (
                    <Badge bg="#fef3c7" color="#92400e" border="1px solid" borderColor="#fcd34d" fontSize="9.5px" px={2} py={0.5} borderRadius="md" fontWeight="800">
                      ACTUALIZAR CON DATOS DEL CLIENTE
                    </Badge>
                  )}
                </Flex>

                <Grid templateColumns={{ base: "1fr", sm: "repeat(2, 1fr)", md: "0.9fr 1.5fr 1.2fr" }} gap={3} alignItems="start">
                  <FormControl isRequired>
                    <Flex align="center" minH={{ base: "auto", md: "20px" }} mb={1}>
                      <FormLabel fontSize="xs" fontWeight="700" color="gray.700" m={0} whiteSpace="nowrap">
                        Teléfono Móvil
                      </FormLabel>
                    </Flex>
                    <Input
                      size="sm"
                      borderRadius="md"
                      maxLength={20}
                      placeholder={fieldsLocked ? "Sin teléfono registrado" : "Ej. 999 999 999"}
                      value={headerForm.Cellular}
                      onChange={(e) => {
                        if (!fieldsLocked) {
                          hasUserEditedRef.current = true;
                          setHeaderForm((p) => ({ ...p, Cellular: e.target.value }));
                        }
                      }}
                      {...fieldProps}
                      {...(!fieldsLocked && isSellerPhone(headerForm.Cellular)
                        ? { borderColor: "#f59e0b", bg: "#fffbeb" }
                        : {})}
                    />
                    {(isSellerPhone(headerForm.Cellular) || (sellerContactDetection.hasSellerPhone && headerForm.Cellular === (sapProfile?.Cellular || sapProfile?.Phone1 || ""))) && (
                      <Text fontSize="10px" fontWeight="700" color="orange.700" mt={1}>
                        Dato de vendedor — reemplazar
                      </Text>
                    )}
                  </FormControl>

                  <FormControl isRequired>
                    <Flex align="center" minH={{ base: "auto", md: "20px" }} mb={1}>
                      <FormLabel fontSize="xs" fontWeight="700" color="gray.700" m={0} whiteSpace="nowrap">
                        Correo Principal
                      </FormLabel>
                    </Flex>
                    <Input
                      size="sm"
                      borderRadius="md"
                      type="email"
                      maxLength={100}
                      placeholder={fieldsLocked ? "Sin correo registrado" : "correo@cliente.com"}
                      value={headerForm.EmailAddress}
                      onChange={(e) => {
                        if (!fieldsLocked) {
                          hasUserEditedRef.current = true;
                          setHeaderForm((p) => ({ ...p, EmailAddress: e.target.value }));
                        }
                      }}
                      {...fieldProps}
                      {...(!fieldsLocked && isSellerEmail(headerForm.EmailAddress)
                        ? { borderColor: "#f59e0b", bg: "#fffbeb" }
                        : {})}
                    />
                    {isSellerEmail(headerForm.EmailAddress) && (
                      <Text fontSize="10px" fontWeight="700" color="orange.700" mt={1}>
                        Dato de vendedor — reemplazar
                      </Text>
                    )}
                  </FormControl>

                  <FormControl gridColumn={{ base: "auto", sm: "span 2", md: "auto" }}>
                    <Flex align="center" minH={{ base: "auto", md: "20px" }} mb={1}>
                      <FormLabel fontSize="xs" fontWeight="700" color="gray.700" m={0} whiteSpace="nowrap">
                        Contacto Principal en Empresa
                      </FormLabel>
                    </Flex>
                    <Input
                      size="sm"
                      borderRadius="md"
                      textTransform="uppercase"
                      maxLength={90}
                      placeholder={fieldsLocked ? "Sin contacto registrado" : "Nombre del contacto"}
                      value={headerForm.ContactPerson}
                      onChange={(e) => {
                        if (!fieldsLocked) {
                          hasUserEditedRef.current = true;
                          setHeaderForm((p) => ({ ...p, ContactPerson: e.target.value }));
                        }
                      }}
                      {...fieldProps}
                    />
                  </FormControl>
                </Grid>

                {!contactOnlyMode && (
                <FormControl mt={3}>
                  <Flex justify="space-between" align="center" mb={1}>
                    <FormLabel fontSize="xs" fontWeight="700" color="gray.700" m={0}>
                      Comentarios u Observaciones Comerciales
                    </FormLabel>
                    {isEditing && (
                      <Text fontSize="10px" color={headerForm.Notes.length >= 100 ? "orange.600" : "gray.400"} fontWeight="600">
                        {headerForm.Notes.length}/100 máx. SAP
                      </Text>
                    )}
                  </Flex>
                  <Textarea
                    size="sm"
                    borderRadius="md"
                    rows={2}
                    maxLength={100}
                    placeholder="Observaciones de despacho, horarios de atención..."
                    value={headerForm.Notes}
                    onChange={(e) => {
                      if (!fieldsLocked) {
                        hasUserEditedRef.current = true;
                        setHeaderForm((p) => ({ ...p, Notes: e.target.value }));
                      }
                    }}
                    {...fieldProps}
                  />
                </FormControl>
                )}
              </Box>

              {/* Inactivar / Reactivar seguro */}
              {!contactOnlyMode && (
                <Flex
                justify="space-between"
                align="center"
                wrap="wrap"
                gap={2}
                px={3}
                py={2}
                bg="white"
                borderRadius="lg"
                border="1px solid"
                borderColor="gray.200"
              >
                <Text fontSize="11px" color="gray.500" fontWeight="500">
                  Los datos contables/RUC están protegidos; nunca se borran registros físicos en SAP.
                </Text>
                <Button
                  size="xs"
                  variant="outline"
                  colorScheme={isClientFrozen ? "green" : "red"}
                  leftIcon={isClientFrozen ? <PlayCircle size={13} /> : <Snowflake size={13} />}
                  fontWeight="700"
                  onClick={handlePrepareFreezeToggle}
                >
                  {isClientFrozen ? "Reactivar Cliente en SAP" : "Inactivar / Congelar Cliente"}
                </Button>
              </Flex>
              )}
            </VStack>
          )}
        </ModalBody>

        <ModalFooter bg="gray.50" borderTop="1px solid" borderColor="gray.200" py={3} px={{ base: 4, md: 6 }}>
          <HStack spacing={2} w="full" justify="flex-end">
            {view === "CONFIRM" ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<ArrowLeft size={14} />}
                  onClick={() => {
                    setErrorMsg("");
                    setView("FORM");
                  }}
                  isDisabled={isSaving}
                >
                  Volver
                </Button>
                <Button
                  size="sm"
                  bg={pendingAction?.requestType === "FREEZE_CLIENT" ? "red.600" : "#166534"}
                  color="white"
                  _hover={{ bg: pendingAction?.requestType === "FREEZE_CLIENT" ? "red.700" : "#0f5132" }}
                  leftIcon={<CheckCircle2 size={15} />}
                  onClick={handleConfirmSave}
                  isLoading={isSaving}
                  loadingText="Guardando en SAP..."
                  fontWeight="800"
                >
                  Confirmar y Guardar en SAP
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" variant="ghost" onClick={handleSafeClose}>
                  Cerrar
                </Button>
                {canConfirmChanges && (
                  <Button
                    size="sm"
                    bg="#166534"
                    color="white"
                    _hover={{ bg: "#0f5132" }}
                    leftIcon={<CheckCircle2 size={15} />}
                    onClick={handleProceedToConfirm}
                    fontWeight="800"
                  >
                    Continuar y Confirmar
                  </Button>
                )}
              </>
            )}
          </HStack>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
