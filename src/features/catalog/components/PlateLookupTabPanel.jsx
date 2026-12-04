import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  VStack,
  HStack,
  Flex,
  Text,
  Badge,
  Button,
  IconButton,
  Input,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  Select,
  SimpleGrid,
  Spinner,
  Switch,
  FormControl,
  FormLabel,
  useToast,
} from "@chakra-ui/react";
import {
  Camera,
  ClipboardPaste,
  CreditCard,
  Layers,
  Pencil,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import {
  lookupKodoPlate,
  linkKodoPlateMapping,
  linkSunarpPlateModel,
} from "../services/kodoBridgeServices";
import { useKodoVehicleModels } from "../hooks/queries/catalogQueries";
import VehicleHeroCard from "./VehicleHeroCard";
import { resolveVehicleVisualLocal } from "../utils/vehicleVisualResolver";
import { dataUrlToFile, extractSunarpFromImageFile } from "../utils/sunarpLocalOcr";

function cancelSunarpLookup(requestId) {
  if (!requestId || typeof window === "undefined") return;
  window.postMessage(
    { type: "AUTOPARTES_SUNARP_CANCEL", requestId },
    window.location.origin
  );
}

const formatMoney = (val) => {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export default function PlateLookupTabPanel({
  allMakes = [],
  resolveLogo,
  renderProductCard,
  onSelectDetailProduct,
}) {
  const toast = useToast();
  const fileInputRef = useRef(null);

  const [plateInput, setPlateInput] = useState("");
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [loadingOcr, setLoadingOcr] = useState(false);
  const [savingLink, setSavingLink] = useState(false);
  const [plateResult, setPlateResult] = useState(null);
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [plateViewFilter, setPlateViewFilter] = useState("all");
  const [showAllPlateKits, setShowAllPlateKits] = useState(false);
  const [editingLink, setEditingLink] = useState(false);
  const [sunarpPending, setSunarpPending] = useState(false);
  const [sunarpExtStatus, setSunarpExtStatus] = useState("checking"); // "checking" | "ready" | "missing"
  const [sunarpExtVersion, setSunarpExtVersion] = useState("");
  const sunarpRequestRef = useRef(null);
  const sunarpRequestTimeoutRef = useRef(null);
  const sunarpPingResolverRef = useRef(null);

  const handleSelectHeroFilter = useCallback(
    (filterKey) => {
      const nextFilter =
        filterKey === "all" || plateViewFilter === filterKey ? "all" : filterKey;
      setPlateViewFilter(nextFilter);
      setOnlyInStock(nextFilter === "in_stock");
    },
    [plateViewFilter]
  );

  // Estado del enlace rápido (Marca -> Modelo -> Año) para guardar placa en BD
  const [linkMake, setLinkMake] = useState("");
  const [linkModel, setLinkModel] = useState("");
  const [linkYear, setLinkYear] = useState("");
  const [linkMotor, setLinkMotor] = useState("");

  const { data: linkModelsRes, isLoading: loadingLinkModels } = useKodoVehicleModels(
    linkMake,
    Boolean(linkMake.trim().length >= 2)
  );
  const linkModels = useMemo(() => {
    const raw = linkModelsRes?.modelos || [];
    const noise = new Set(["MOTORS", "AUTOMOTIVE", "GENERAL MOTORS", "MOTOR", "VEHICLES"]);
    return raw.filter((m) => String(m || "").trim().length >= 2 && !noise.has(String(m).toUpperCase()));
  }, [linkModelsRes]);

  const analyzeDocumentFileRef = useRef(null);

  useEffect(() => {
    const onSunarpMessage = async (event) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const message = event.data || {};

      if (message.type === "AUTOPARTES_SUNARP_READY" || message.type === "AUTOPARTES_SUNARP_PONG") {
        setSunarpExtStatus("ready");
        if (message.version) {
          setSunarpExtVersion(String(message.version).trim());
        }
        if (sunarpPingResolverRef.current) {
          sunarpPingResolverRef.current(true);
          sunarpPingResolverRef.current = null;
        }
        return;
      }

      if (message.type === "AUTOPARTES_SUNARP_ERROR" && message.requestId === "ping") {
        setSunarpExtStatus("missing");
        if (sunarpPingResolverRef.current) {
          sunarpPingResolverRef.current(false, message.message);
          sunarpPingResolverRef.current = null;
        }
        return;
      }

      if (!message.requestId || message.requestId !== sunarpRequestRef.current) return;

      if (message.type === "AUTOPARTES_SUNARP_ACK") {
        window.clearTimeout(sunarpRequestTimeoutRef.current);
        sunarpRequestTimeoutRef.current = window.setTimeout(() => {
          if (sunarpRequestRef.current !== message.requestId) return;
          cancelSunarpLookup(message.requestId);
          sunarpRequestRef.current = null;
          setSunarpPending(false);
          toast({
            title: "La consulta SUNARP expiró",
            description: "Se cerró la pestaña inactiva de SUNARP. Si exige verificación interactiva, vuelve a consultar y completa el reto en esa pestaña.",
            status: "info",
            duration: 5000,
            position: "top-right",
          });
        }, 10 * 60 * 1000);
        toast({
          title: "SUNARP está consultando en segundo plano",
          description: "La extensión enviará la búsqueda cuando SUNARP confirme la verificación. Solo abre esa pestaña si te pide resolver algo manualmente.",
          status: "info",
          duration: 5000,
          isClosable: true,
          position: "top-right",
        });
        return;
      }

      if (message.type === "AUTOPARTES_SUNARP_ERROR") {
        cancelSunarpLookup(message.requestId);
        sunarpRequestRef.current = null;
        window.clearTimeout(sunarpRequestTimeoutRef.current);
        setSunarpPending(false);
        toast({
          title: "No se pudo abrir SUNARP en segundo plano",
          description: message.message || "Revisa que la extensión esté habilitada en Edge.",
          status: "error",
          duration: 4500,
          position: "top-right",
        });
        return;
      }

      if (message.type === "AUTOPARTES_SUNARP_CLOSED") {
        sunarpRequestRef.current = null;
        window.clearTimeout(sunarpRequestTimeoutRef.current);
        setSunarpPending(false);
        toast({
          title: "Se cerró la pestaña de SUNARP",
          description: "Vuelve a consultar o usa Pegar captura para continuar.",
          status: "info",
          duration: 4000,
          position: "top-right",
        });
        return;
      }

      if (message.type === "AUTOPARTES_SUNARP_RESULT_IMAGE") {
        sunarpRequestRef.current = null;
        window.clearTimeout(sunarpRequestTimeoutRef.current);
        setSunarpPending(false);
        const dataUrl = String(message.dataUrl || "");
        const placa = String(message.placa || "").replace(/[^A-Z0-9]/gi, "").slice(0, 10);
        if (dataUrl.startsWith("data:image/") && typeof analyzeDocumentFileRef.current === "function") {
          try {
            const imgFile = dataUrlToFile(dataUrl, `sunarp-${placa || "vehiculo"}.png`);
            await analyzeDocumentFileRef.current(imgFile, placa, { modelOnly: true });
            return;
          } catch (_) {
            // Si la conversión local falla, orienta al flujo manual con portapapeles
          }
        }
        toast({
          title: "SUNARP mostró la ficha como imagen",
          description: "Haz clic derecho 'Copiar imagen' en la ficha de SUNARP (o Win + Shift + S) y pégala aquí con Ctrl + V.",
          status: "info",
          duration: 5500,
          isClosable: true,
          position: "top-right",
        });
        return;
      }

      if (message.type === "AUTOPARTES_SUNARP_IMAGE_ONLY") {
        sunarpRequestRef.current = null;
        window.clearTimeout(sunarpRequestTimeoutRef.current);
        setSunarpPending(false);
        toast({
          title: "SUNARP mostró la ficha como imagen",
          description: "Haz clic derecho 'Copiar imagen' en la ficha de SUNARP (o Win + Shift + S) y pégala aquí con Ctrl + V.",
          status: "info",
          duration: 5500,
          isClosable: true,
          position: "top-right",
        });
        return;
      }

      if (message.type !== "AUTOPARTES_SUNARP_RESULT") return;

      const marca = String(message.marca || "").trim().slice(0, 80);
      const modelo = String(message.modelo || "").trim().slice(0, 120);
      const placa = String(message.placa || "").replace(/[^A-Z0-9]/gi, "").slice(0, 10);
      sunarpRequestRef.current = null;
      window.clearTimeout(sunarpRequestTimeoutRef.current);
      setSunarpPending(false);

      if (!marca || !modelo || !placa) {
        toast({
          title: "SUNARP no devolvió marca y modelo",
          description: "Verifica que la consulta haya terminado y usa la captura manual si hace falta.",
          status: "warning",
          duration: 4000,
          position: "top-right",
        });
        return;
      }

      setSavingLink(true);
      setLinkMake(marca);
      setLinkModel(modelo);
      setLinkYear("");
      setLinkMotor("");
      try {
        const result = await linkSunarpPlateModel({ placa, marca, modelo });
        setPlateResult(result);
        setPlateInput(result.placaDisplay || placa);
        setEditingLink(false);
        setPlateViewFilter("all");
        setOnlyInStock(false);
        setShowAllPlateKits(false);
        toast({
          title: `Vehículo identificado: ${marca} ${modelo}`,
          description: `Se guardó la placa ${result.placaDisplay || placa} con marca y modelo para futuras consultas.`,
          status: "success",
          duration: 4000,
          isClosable: true,
          position: "top-right",
        });
      } catch (err) {
        toast({
          title: "No se pudo vincular el modelo",
          description: err?.response?.data?.message || err.message,
          status: "error",
          duration: 3500,
          position: "top-right",
        });
      } finally {
        setSavingLink(false);
      }
    };

    window.addEventListener("message", onSunarpMessage);
    window.postMessage(
      { type: "AUTOPARTES_SUNARP_PING", requestId: "ping" },
      window.location.origin
    );
    const bootPingTimeout = window.setTimeout(() => {
      setSunarpExtStatus((prev) => (prev === "ready" ? "ready" : "missing"));
    }, 800);

    return () => {
      window.removeEventListener("message", onSunarpMessage);
      window.clearTimeout(bootPingTimeout);
      window.clearTimeout(sunarpRequestTimeoutRef.current);
      cancelSunarpLookup(sunarpRequestRef.current);
    };
  }, [toast]);

  const cleanPlate = plateInput.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");

  const handleLookupPlate = async (e) => {
    e?.preventDefault();
    const norm = cleanPlate.replace(/-/g, "");
    if (norm.length < 5) {
      toast({
        title: "Ingresa una placa válida (ej. ABC-123)",
        status: "warning",
        duration: 2400,
        position: "top-right",
      });
      return;
    }

    setLoadingLookup(true);
    setEditingLink(false);
    setPlateViewFilter("all");
    setOnlyInStock(false);
    setShowAllPlateKits(false);
    try {
      // Primero usamos la caché local. Si no existe la placa, SUNARP se abre
      // automáticamente en una pestaña de fondo mediante la extensión.
      const res = await lookupKodoPlate(norm, { skipExternalProvider: true });
      setPlateResult(res);
      const hasVehicleIdentity = Boolean(
        res?.found && String(res?.vehicle?.marca || "").trim() && String(res?.vehicle?.modelo || "").trim()
      );
      if (res?.found && res?.vehicle) {
        setLinkMake(res.vehicle.marca || "");
        setLinkModel(res.vehicle.modelo || "");
        setLinkYear(res.vehicle.anio || "");
        setLinkMotor(res.vehicle.motor || "");
      } else {
        setLinkMake("");
        setLinkModel("");
        setLinkYear("");
        setLinkMotor("");
      }
      if (!hasVehicleIdentity) await handleStartSunarpBackground(norm);
    } catch (err) {
      toast({
        title: "No se pudo consultar la placa",
        description: err?.response?.data?.message || err.message,
        status: "error",
        duration: 3200,
        position: "top-right",
      });
    } finally {
      setLoadingLookup(false);
    }
  };

  const analyzeDocumentFile = useCallback(
    async (file, overridePlate = "", { modelOnly = false } = {}) => {
      if (!file) return;
      setLoadingOcr(true);
      setEditingLink(false);
      setPlateViewFilter("all");
      setOnlyInStock(false);
      setShowAllPlateKits(false);
      try {
        const fallbackPlate = String(overridePlate || cleanPlate.replace(/-/g, ""))
          .replace(/[^A-Z0-9]/gi, "")
          .toUpperCase();

        // OCR 100% local en el navegador (no envía la imagen a servicios externos ni guarda datos del propietario)
        let localVehicle = null;
        try {
          localVehicle = await extractSunarpFromImageFile(file, fallbackPlate);
        } catch (_) {
          localVehicle = null;
        }

        let res = null;
        const detectedPlate = String(localVehicle?.placa || fallbackPlate || "")
          .replace(/[^A-Z0-9]/gi, "")
          .toUpperCase();

        if (
          localVehicle?.marca &&
          localVehicle?.modelo &&
          detectedPlate.length >= 5 &&
          detectedPlate.length <= 8
        ) {
          if (!modelOnly && (localVehicle.anio || localVehicle.combustible)) {
            res = await linkKodoPlateMapping({
              placa: detectedPlate,
              marca: localVehicle.marca,
              modelo: localVehicle.modelo,
              anio: localVehicle.anio || "",
              motor: localVehicle.motor || "",
              combustible: localVehicle.combustible || "",
            });
          } else {
            res = await linkSunarpPlateModel({
              placa: detectedPlate,
              marca: localVehicle.marca,
              modelo: localVehicle.modelo,
            });
          }
        } else {
          toast({
            title: "No se pudo leer marca y modelo de la ficha",
            description: "La imagen se procesó solo localmente (sin enviarla a servicios externos). Prueba con la ficha completa o vincula marca y modelo manualmente.",
            status: "warning",
            duration: 4500,
            isClosable: true,
            position: "top-right",
          });
          return;
        }

        if (res?.placaDisplay) {
          setPlateInput(res.placaDisplay);
        } else if (detectedPlate.length === 6 && !cleanPlate) {
          setPlateInput(`${detectedPlate.slice(0, 3)}-${detectedPlate.slice(3)}`);
        }
        setPlateResult(res);
        if (res?.found && res?.vehicle) {
          setLinkMake(res.vehicle.marca || "");
          setLinkModel(res.vehicle.modelo || "");
          setLinkYear(res.vehicle.anio || "");
          setLinkMotor(res.vehicle.motor || "");
          toast({
            title: `Vehículo identificado: ${res.vehicle.marca} ${res.vehicle.modelo || ""}`.trim(),
            description: res.placaDisplay
              ? `Placa ${res.placaDisplay} vinculada en caché para futuras consultas.`
              : "Mostrando kits y repuestos compatibles con stock SAP.",
            status: "success",
            duration: 3500,
            isClosable: true,
            position: "top-right",
          });
        } else {
          toast({
            title: "No se pudo leer el vehículo",
            description: res?.message || "Prueba con una foto más nítida de la Tarjeta de Propiedad o copia la imagen de SUNARP.",
            status: "warning",
            duration: 4000,
            position: "top-right",
          });
        }
      } catch (err) {
        toast({
          title: "Error al analizar la imagen",
          description: err?.response?.data?.message || err.message,
          status: "error",
          duration: 3500,
          position: "top-right",
        });
      } finally {
        setLoadingOcr(false);
      }
    },
    [cleanPlate, toast]
  );

  useEffect(() => {
    analyzeDocumentFileRef.current = analyzeDocumentFile;
  }, [analyzeDocumentFile]);

  const handleFileSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    await analyzeDocumentFile(file);
  };

  // Permite pegar directo con Ctrl+V una captura de SUNARP o foto de TIVe
  useEffect(() => {
    const onPaste = (event) => {
      if (loadingOcr) return;
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type && item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            event.preventDefault();
            const ext = (blob.type.split("/")[1] || "png").replace(/[^a-z0-9]/gi, "");
            const pastedFile = new File([blob], `captura-sunarp.${ext}`, { type: blob.type });
            analyzeDocumentFile(pastedFile);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [analyzeDocumentFile, loadingOcr]);

  const handlePasteFromClipboard = async () => {
    if (!navigator.clipboard?.read) {
      toast({
        title: "Presiona Ctrl + V",
        description: "Tu navegador requiere presionar Ctrl + V directamente para pegar la captura.",
        status: "info",
        duration: 3000,
        position: "top-right",
      });
      return;
    }
    try {
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const imageType = item.types.find((t) => t.startsWith("image/"));
        if (imageType) {
          const blob = await item.getType(imageType);
          const ext = (imageType.split("/")[1] || "png").replace(/[^a-z0-9]/gi, "");
          const file = new File([blob], `captura-sunarp.${ext}`, { type: imageType });
          await analyzeDocumentFile(file);
          return;
        }
      }
      toast({
        title: "No hay captura en el portapapeles",
        description: "En SUNARP haz clic derecho 'Copiar imagen' (o recorta con Win + Shift + S) y vuelve a pulsar Pegar.",
        status: "warning",
        duration: 3800,
        position: "top-right",
      });
    } catch {
      toast({
        title: "Pega con Ctrl + V",
        description: "Permite el acceso al portapapeles o presiona Ctrl + V directamente en esta pantalla.",
        status: "info",
        duration: 3200,
        position: "top-right",
      });
    }
  };

  async function handleStartSunarpBackground(plateValue = cleanPlate) {
    const placa = String(plateValue || "")
      .replace(/[^A-Z0-9]/gi, "")
      .toUpperCase();
    if (placa.length < 5 || placa.length > 8) {
      toast({ title: "Ingresa una placa válida", status: "warning", duration: 2400, position: "top-right" });
      return;
    }

    // Ping rápido (<700ms) para verificar que la extensión está activa antes de bloquear la UI
    const bridgeAlive = await new Promise((resolve) => {
      let settled = false;
      const done = (ok, errMsg = "") => {
        if (settled) return;
        settled = true;
        resolve({ ok, errMsg });
      };
      sunarpPingResolverRef.current = done;
      window.postMessage(
        { type: "AUTOPARTES_SUNARP_PING", requestId: "ping" },
        window.location.origin
      );
      window.setTimeout(() => {
        if (sunarpPingResolverRef.current === done) {
          sunarpPingResolverRef.current = null;
        }
        done(false);
      }, 700);
    });

    if (!bridgeAlive.ok) {
      setSunarpExtStatus("missing");
      toast({
        title: "Extensión SUNARP no detectada en Edge",
        description:
          bridgeAlive.errMsg ||
          "Instálala una sola vez desde Microsoft Edge Add-ons (o solicita a TI su instalación administrada por política) y presiona F5.",
        status: "warning",
        duration: 6500,
        isClosable: true,
        position: "top-right",
      });
      return;
    }

    setSunarpExtStatus("ready");
    const requestId = typeof window.crypto?.randomUUID === "function"
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    sunarpRequestRef.current = requestId;
    setSunarpPending(true);
    window.postMessage(
      { type: "AUTOPARTES_SUNARP_START", requestId, placa },
      window.location.origin
    );
    sunarpRequestTimeoutRef.current = window.setTimeout(() => {
      if (sunarpRequestRef.current !== requestId) return;
      cancelSunarpLookup(requestId);
      sunarpRequestRef.current = null;
      setSunarpPending(false);
      toast({
        title: "La extensión SUNARP no respondió a tiempo",
        description: "Recarga la extensión en edge://extensions, presiona F5 aquí y vuelve a intentar.",
        status: "warning",
        duration: 5500,
        isClosable: true,
        position: "top-right",
      });
    }, 3500);
  }

  const handleSavePlateLink = async (e) => {
    e?.preventDefault();
    const targetPlate = plateResult?.placaNorm || cleanPlate.replace(/-/g, "");
    if (!targetPlate || targetPlate.length < 5) {
      toast({ title: "Ingresa una placa válida", status: "warning", duration: 2400, position: "top-right" });
      return;
    }
    if (!linkMake.trim()) {
      toast({ title: "Selecciona la marca del vehículo", status: "warning", duration: 2400, position: "top-right" });
      return;
    }

    setSavingLink(true);
    try {
      const res = await linkKodoPlateMapping({
        placa: targetPlate,
        marca: linkMake.trim(),
        modelo: linkModel.trim(),
        anio: linkYear.trim(),
        motor: linkMotor.trim(),
      });
      setPlateResult(res);
      setEditingLink(false);
      setPlateViewFilter("all");
      setOnlyInStock(false);
      setShowAllPlateKits(false);
      toast({
        title: `Placa ${res.placaDisplay} guardada en catálogo`,
        description: `${res.vehicle.marca} ${res.vehicle.modelo || ""} quedará disponible al instante para todo el equipo.`,
        status: "success",
        duration: 3500,
        isClosable: true,
        position: "top-right",
      });
    } catch (err) {
      toast({
        title: "No se pudo guardar el vínculo",
        description: err?.response?.data?.message || err.message,
        status: "error",
        duration: 3200,
        position: "top-right",
      });
    } finally {
      setSavingLink(false);
    }
  };

  const handleCancelSunarp = () => {
    cancelSunarpLookup(sunarpRequestRef.current);
    sunarpRequestRef.current = null;
    window.clearTimeout(sunarpRequestTimeoutRef.current);
    setSunarpPending(false);
  };

  const handleClear = () => {
    cancelSunarpLookup(sunarpRequestRef.current);
    sunarpRequestRef.current = null;
    window.clearTimeout(sunarpRequestTimeoutRef.current);
    setSunarpPending(false);
    setPlateInput("");
    setPlateResult(null);
    setEditingLink(false);
    setOnlyInStock(false);
    setPlateViewFilter("all");
    setShowAllPlateKits(false);
    setLinkMake("");
    setLinkModel("");
    setLinkYear("");
    setLinkMotor("");
  };

  const matchedProducts = useMemo(() => {
    const list = plateResult?.productos || [];
    return onlyInStock ? list.filter((p) => p.sapMatch?.enStock) : list;
  }, [plateResult, onlyInStock]);

  const matchedKits = plateResult?.kits || [];
  const matchedMap = plateResult?.productosMap || {};
  const vehicle = plateResult?.vehicle || null;
  const visiblePlateKits =
    plateViewFilter === "kits" || showAllPlateKits ? matchedKits : matchedKits.slice(0, 6);

  const resolvedVisual = useMemo(() => {
    if (!vehicle?.marca) return null;
    const base = resolveVehicleVisualLocal(vehicle.marca, vehicle.modelo, plateResult?.vehicleVisual);
    return {
      ...base,
      logoUrl: base.logoUrl || resolveLogo?.(vehicle.marca),
    };
  }, [vehicle, plateResult?.vehicleVisual, resolveLogo]);

  const sourceBadgeLabel =
    plateResult?.fromVision
      ? "Lectura IA (TIVe / SUNARP)"
      : plateResult?.fromSunarp
        ? "SUNARP oficial (marca y modelo)"
      : plateResult?.fromCache
        ? "Caché propio BD (<10ms)"
        : vehicle?.fuente?.startsWith("api_")
          ? "Consulta API Placas"
          : "Vinculada en BD";

  return (
    <VStack spacing={4} align="stretch">
      {/* Tarjeta principal de consulta por placa + lectura IA de tarjeta de propiedad */}
      <Box
        as="form"
        onSubmit={handleLookupPlate}
        bg="white"
        p={4}
        borderRadius="xl"
        border="1px solid"
        borderColor="gray.200"
        boxShadow="xs"
      >
        <VStack spacing={3} align="stretch">
          <FormControl>
            <Flex justify="space-between" align="center" wrap="wrap" gap={2} mb={1.5}>
              <FormLabel fontSize="11px" fontWeight="800" color="gray.600" textTransform="uppercase" letterSpacing="wide" mb={0}>
                Placa del vehículo (Perú)
              </FormLabel>
              {sunarpExtStatus === "ready" && (
                <Badge colorScheme="green" variant="subtle" fontSize="10px" fontWeight="800" px={2} py={0.5} borderRadius="full">
                  Extensión Edge activa{sunarpExtVersion ? ` v${sunarpExtVersion}` : ""}
                </Badge>
              )}
              {sunarpExtStatus === "missing" && (
                <Badge colorScheme="orange" variant="subtle" fontSize="10px" fontWeight="800" px={2} py={0.5} borderRadius="full">
                  Extensión Edge no detectada
                </Badge>
              )}
            </Flex>
            <Flex direction={{ base: "column", sm: "row" }} gap={2} align="stretch">
              <InputGroup size="md" flex="1">
                <InputLeftElement pointerEvents="none" color="green.700">
                  <CreditCard size={17} />
                </InputLeftElement>
                <Input
                  isDisabled={sunarpPending}
                  value={plateInput}
                  onChange={(e) =>
                    setPlateInput(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 9))
                  }
                  placeholder="EJ. ABC-123"
                  bg="gray.50"
                  borderRadius="xl"
                  fontWeight="800"
                  letterSpacing="wider"
                  fontSize="sm"
                  pr={plateInput ? "36px" : "12px"}
                />
                {plateInput && (
                  <InputRightElement>
                    <IconButton
                      aria-label="Limpiar placa"
                      icon={<X size={14} />}
                      size="xs"
                      variant="ghost"
                      color="gray.400"
                      _hover={{ color: "red.500", bg: "red.50" }}
                      borderRadius="full"
                      onClick={handleClear}
                    />
                  </InputRightElement>
                )}
              </InputGroup>

              <HStack spacing={2}>
                <Button
                  type="submit"
                  size="md"
                  px={6}
                  bg="#126C36"
                  color="white"
                  _hover={{ bg: "#0e572b" }}
                  borderRadius="xl"
                  fontWeight="800"
                  fontSize="sm"
                  leftIcon={<Search size={15} />}
                  isLoading={loadingLookup}
                  isDisabled={sunarpPending}
                  loadingText="Consultando..."
                  flex={{ base: "1", sm: "none" }}
                >
                  Consultar
                </Button>
                {(plateInput || plateResult) && (
                  <Button
                    type="button"
                    size="md"
                    px={3.5}
                    variant="outline"
                    borderColor="gray.300"
                    color="gray.700"
                    _hover={{ bg: "red.50", borderColor: "red.300", color: "red.700" }}
                    borderRadius="xl"
                    fontWeight="700"
                    fontSize="xs"
                    leftIcon={<RotateCcw size={13} />}
                    onClick={handleClear}
                  >
                    Limpiar
                  </Button>
                )}
              </HStack>
            </Flex>
          </FormControl>

          {/* Acción secundaria: Subir foto de Tarjeta de Propiedad / captura SUNARP */}
          <Flex
            direction={{ base: "column", md: "row" }}
            align={{ base: "stretch", md: "center" }}
            justify="space-between"
            gap={2.5}
            pt={1}
          >
            <HStack spacing={2.5} wrap="wrap">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={handleFileSelected}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                borderColor="green.600"
                color="green.800"
                bg="green.50"
                _hover={{ bg: "green.100", borderColor: "green.700" }}
                borderRadius="xl"
                fontWeight="800"
                fontSize="xs"
                leftIcon={<ClipboardPaste size={15} />}
                isLoading={loadingOcr}
                loadingText="Leyendo ficha..."
                onClick={handlePasteFromClipboard}
              >
                Pegar ficha SUNARP (o Ctrl+V)
              </Button>

              <Button
                type="button"
                size="sm"
                variant="ghost"
                color="gray.700"
                _hover={{ bg: "gray.100", color: "gray.900" }}
                borderRadius="xl"
                fontWeight="700"
                fontSize="xs"
                leftIcon={<Camera size={14} />}
                isDisabled={loadingOcr}
                onClick={() => fileInputRef.current?.click()}
              >
                Subir foto TIVe
              </Button>
            </HStack>

            <Text fontSize="11px" color="gray.500" fontWeight="500">
              La consulta automática trabaja en una pestaña inactiva. Si SUNARP exige una verificación interactiva, tendrás que activarla; la extensión no resuelve CAPTCHAs. El OCR corre solo localmente y no guarda datos del propietario.
            </Text>
          </Flex>

          {sunarpExtStatus === "missing" && (
            <Box bg="orange.50" border="1px solid" borderColor="orange.200" borderRadius="xl" px={3.5} py={2.5}>
              <Text fontSize="xs" fontWeight="800" color="orange.900" mb={0.5}>
                Extensión "Autopartes - Consulta SUNARP" no instalada en Edge
              </Text>
              <Text fontSize="11px" color="orange.800">
                Para consultar placas nuevas automáticamente en segundo plano: instala la extensión una sola vez desde <strong>Microsoft Edge Add-ons</strong> y presiona <strong>F5</strong>. En PCs administradas por la empresa, el área de TI puede desplegarla por política de Edge (<code>ExtensionInstallForcelist</code>). En entorno local, cárgala en <code>edge://extensions</code> (Modo desarrollador).
              </Text>
            </Box>
          )}
        </VStack>
      </Box>

      {/* Animación de carga */}
      {(loadingLookup || loadingOcr) && (
        <Box bg="white" border="1px solid" borderColor="green.200" borderRadius="2xl" p={8} textAlign="center">
          <VStack spacing={2.5}>
            <Spinner size="lg" color="green.600" thickness="3px" />
            <Text fontSize="sm" fontWeight="800" color="gray.800">
              {loadingOcr
                ? "Leyendo ficha SUNARP / Tarjeta de Propiedad y buscando filtros compatibles..."
                : "Consultando placa en catálogo y verificando stock real en SAP..."}
            </Text>
            <Text fontSize="xs" color="gray.500">
              Identificando marca, modelo, año, kits de mantenimiento y stock en Almacén 014
            </Text>
          </VStack>
        </Box>
      )}

      {sunarpPending && (
        <Flex
          bg="green.50"
          border="1px solid"
          borderColor="green.200"
          borderRadius="lg"
          px={3}
          py={2}
          align="center"
          justify="space-between"
          gap={3}
          wrap="wrap"
        >
          <HStack spacing={2.5} flex="1">
            <Spinner size="xs" color="green.700" />
            <Text fontSize="xs" color="green.900" fontWeight="700">
              SUNARP está consultando en una pestaña inactiva. Si exige una verificación interactiva (CAPTCHA), cambia a esa pestaña y complétala; la extensión no resuelve ni evade CAPTCHAs.
            </Text>
          </HStack>
          <Button
            type="button"
            size="xs"
            variant="outline"
            colorScheme="green"
            borderRadius="md"
            fontWeight="800"
            onClick={handleCancelSunarp}
          >
            Cancelar
          </Button>
        </Flex>
      )}

      {/* CASO A: PLACA AÚN NO REGISTRADA EN CACHÉ -> GUÍA EN 1 CLIC (SUNARP + OCR + VÍNCULO RÁPIDO) */}
      {!loadingLookup && !loadingOcr && plateResult && !plateResult.found && (
        <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="2xl" p={4} boxShadow="xs">
          <VStack spacing={4} align="stretch">
            <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
              <HStack spacing={2} wrap="wrap">
                <Badge bg="gray.900" color="white" px={3} py={1} borderRadius="md" fontSize="xs" fontWeight="900" letterSpacing="wider">
                  {plateResult.placaDisplay || cleanPlate}
                </Badge>
                <VStack align="start" spacing={0}>
                  <Text fontSize="sm" fontWeight="800" color="gray.800">
                    Esta placa aún no está en tu base de placas
                  </Text>
                  <Text fontSize="11px" color="gray.500">
                    No se encontró en la caché local. SUNARP se consulta en segundo plano para guardar marca y modelo y cargar las equivalencias.
                  </Text>
                </VStack>
              </HStack>
              <Badge colorScheme="blue" variant="subtle" fontSize="10px" fontWeight="800" px={2.5} py={0.5} borderRadius="full">
                Se guarda para futuras consultas
              </Badge>
            </Flex>

            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={3}>
              <Box bg="gray.50" border="1px solid" borderColor="gray.200" borderRadius="xl" p={3.5}>
                <VStack align="start" spacing={2}>
                  <Text fontSize="xs" fontWeight="900" color="gray.800">
                    Opción 1: Consultar en SUNARP oficial o subir foto TIVe
                  </Text>
                  <Text fontSize="11.5px" color="gray.600">
                    La consulta automática corre en una pestaña inactiva. Si SUNARP pide una verificación interactiva, tendrás que cambiar a esa pestaña; si ya tienes una ficha, puedes pegarla aquí.
                  </Text>
                  <HStack spacing={2} pt={1} wrap="wrap">
                    <Button
                      size="xs"
                      h="30px"
                      px={3}
                      variant="outline"
                      borderColor="green.600"
                      color="green.800"
                      bg="white"
                      _hover={{ bg: "green.50" }}
                      borderRadius="lg"
                      fontWeight="800"
                      leftIcon={<ClipboardPaste size={12} />}
                      onClick={handlePasteFromClipboard}
                    >
                      Pegar ficha (Ctrl+V)
                    </Button>
                    <Button
                      size="xs"
                      h="30px"
                      px={3}
                      variant="ghost"
                      color="gray.700"
                      _hover={{ bg: "gray.200" }}
                      borderRadius="lg"
                      fontWeight="700"
                      leftIcon={<Sparkles size={12} />}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Subir TIVe
                    </Button>
                  </HStack>
                  {sunarpExtStatus === "missing" && (
                    <Text fontSize="10.5px" color="gray.500">
                      Instala la extensión desde Microsoft Edge Add-ons (o política corporativa de Edge) y presiona F5 para activar la consulta en pestaña inactiva. Mientras tanto puedes pegar una ficha o subir una foto TIVe para OCR local.
                    </Text>
                  )}
                </VStack>
              </Box>

              {/* Opción 2: Enlace rápido en BD */}
              <Box
                as="form"
                onSubmit={handleSavePlateLink}
                bg="green.50"
                border="1px solid"
                borderColor="green.200"
                borderRadius="xl"
                p={3.5}
              >
                <VStack align="stretch" spacing={2.5}>
                  <Text fontSize="xs" fontWeight="900" color="green.900">
                    Opción 2: Vincular vehículo a {plateResult.placaDisplay || cleanPlate} y buscar filtros
                  </Text>
                  <SimpleGrid columns={{ base: 1, sm: 3 }} spacing={2}>
                    <Select
                      size="xs"
                      h="30px"
                      bg="white"
                      borderRadius="lg"
                      placeholder="Marca *"
                      value={linkMake}
                      onChange={(e) => {
                        setLinkMake(e.target.value);
                        setLinkModel("");
                      }}
                    >
                      {allMakes.map((mk) => (
                        <option key={mk} value={mk}>
                          {mk}
                        </option>
                      ))}
                    </Select>

                    <Select
                      size="xs"
                      h="30px"
                      bg="white"
                      borderRadius="lg"
                      placeholder={loadingLinkModels ? "Cargando..." : "Modelo"}
                      value={linkModel}
                      isDisabled={!linkMake || loadingLinkModels}
                      onChange={(e) => setLinkModel(e.target.value)}
                    >
                      {linkModels.map((mod) => (
                        <option key={mod} value={mod}>
                          {mod}
                        </option>
                      ))}
                    </Select>

                    <Input
                      size="xs"
                      h="30px"
                      bg="white"
                      borderRadius="lg"
                      placeholder="Año (ej. 2020)"
                      maxLength={4}
                      value={linkYear}
                      onChange={(e) => setLinkYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    />
                  </SimpleGrid>

                  <Flex justify="flex-end">
                    <Button
                      type="submit"
                      size="xs"
                      h="30px"
                      px={3.5}
                      bg="#126C36"
                      color="white"
                      _hover={{ bg: "#0e572b" }}
                      borderRadius="lg"
                      fontWeight="800"
                      leftIcon={<Save size={12} />}
                      isLoading={savingLink}
                    >
                      Guardar placa y buscar filtros
                    </Button>
                  </Flex>
                </VStack>
              </Box>
            </SimpleGrid>
          </VStack>
        </Box>
      )}

      {/* CASO B: VEHÍCULO IDENTIFICADO POR PLACA / IA -> FICHA + KITS + STOCK SAP */}
      {!loadingLookup && !loadingOcr && plateResult?.found && vehicle && (
        <VStack spacing={4} align="stretch">
          {/* Barra superior de placa identificada */}
          <Box bg="white" border="1px solid" borderColor="green.200" borderRadius="xl" px={4} py={2.5}>
            <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
              <HStack spacing={2} wrap="wrap">
                {plateResult.placaDisplay && (
                  <Badge
                    bg="gray.900"
                    color="white"
                    px={3}
                    py={1}
                    borderRadius="md"
                    fontSize="xs"
                    fontWeight="900"
                    letterSpacing="widest"
                  >
                    {plateResult.placaDisplay}
                  </Badge>
                )}
                <Badge colorScheme="green" variant="subtle" fontSize="10.5px" fontWeight="800" px={2.5} py={0.5} borderRadius="full">
                  {sourceBadgeLabel}
                </Badge>
                {vehicle.motor && (
                  <Badge bg="gray.100" color="gray.700" fontSize="10.5px" fontWeight="700" px={2} py={0.5} borderRadius="md">
                    Motor: {vehicle.motor}
                  </Badge>
                )}
                {vehicle.combustible && (
                  <Badge bg="blue.50" color="blue.700" fontSize="10.5px" fontWeight="700" px={2} py={0.5} borderRadius="md">
                    {vehicle.combustible}
                  </Badge>
                )}
              </HStack>

              {plateResult.placaNorm && (
                <Button
                  size="xs"
                  variant="ghost"
                  color="gray.600"
                  _hover={{ bg: "gray.100", color: "green.800" }}
                  leftIcon={<Pencil size={12} />}
                  onClick={() => setEditingLink((prev) => !prev)}
                >
                  {editingLink ? "Cancelar edición" : "Corregir modelo"}
                </Button>
              )}
            </Flex>

            {editingLink && (
              <Box as="form" onSubmit={handleSavePlateLink} mt={3} pt={3} borderTop="1px solid" borderColor="gray.100">
                <SimpleGrid columns={{ base: 1, sm: 4 }} spacing={2} alignItems="center">
                  <Select
                    size="xs"
                    h="30px"
                    bg="gray.50"
                    borderRadius="lg"
                    value={linkMake}
                    onChange={(e) => {
                      setLinkMake(e.target.value);
                      setLinkModel("");
                    }}
                  >
                    {allMakes.map((mk) => (
                      <option key={mk} value={mk}>
                        {mk}
                      </option>
                    ))}
                  </Select>
                  <Select
                    size="xs"
                    h="30px"
                    bg="gray.50"
                    borderRadius="lg"
                    placeholder={loadingLinkModels ? "Cargando..." : "Modelo"}
                    value={linkModel}
                    onChange={(e) => setLinkModel(e.target.value)}
                  >
                    {linkModels.map((mod) => (
                      <option key={mod} value={mod}>
                        {mod}
                      </option>
                    ))}
                  </Select>
                  <Input
                    size="xs"
                    h="30px"
                    bg="gray.50"
                    borderRadius="lg"
                    placeholder="Año"
                    maxLength={4}
                    value={linkYear}
                    onChange={(e) => setLinkYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  />
                  <Button
                    type="submit"
                    size="xs"
                    h="30px"
                    bg="#126C36"
                    color="white"
                    _hover={{ bg: "#0e572b" }}
                    borderRadius="lg"
                    fontWeight="800"
                    isLoading={savingLink}
                  >
                    Actualizar placa
                  </Button>
                </SimpleGrid>
              </Box>
            )}
          </Box>

          {/* Tarjeta Hero Visual del Vehículo */}
          {resolvedVisual && (
            <VehicleHeroCard
              visual={resolvedVisual}
              make={vehicle.marca}
              model={vehicle.modelo}
              year={vehicle.anio}
              motor={plateResult?.appliedMotor || vehicle.motor || ""}
              hasSearched={true}
              totalProducts={plateResult.total || 0}
              inStockCount={plateResult.inStockCount || 0}
              kitsCount={matchedKits.length}
              activeFilter={plateViewFilter}
              onSelectFilter={handleSelectHeroFilter}
            />
          )}

          {/* Kits de mantenimiento compatibles */}
          {(plateViewFilter === "all" || plateViewFilter === "kits") && matchedKits.length > 0 && (
            <Box bg="white" p={4} borderRadius="xl" border="1px solid" borderColor="green.200">
              <Flex justify="space-between" align="center" mb={3} gap={2} wrap="wrap">
                <HStack spacing={2}>
                  <Box color="green.700">
                    <Layers size={16} />
                  </Box>
                  <Text fontSize="sm" fontWeight="800" color="gray.800">
                    Kits de mantenimiento compatibles ({matchedKits.length})
                  </Text>
                </HStack>
                {plateViewFilter !== "kits" && matchedKits.length > 6 && (
                  <Button
                    size="xs"
                    variant="ghost"
                    color="green.700"
                    fontWeight="800"
                    onClick={() => setShowAllPlateKits((prev) => !prev)}
                  >
                    {showAllPlateKits ? "Mostrar menos" : `Ver todos (${matchedKits.length})`}
                  </Button>
                )}
              </Flex>
              <SimpleGrid columns={{ base: 1, lg: 2 }} spacing={3}>
                {visiblePlateKits.map((kit, idx) => {
                  let itemsList = [];
                  if (Array.isArray(kit.items)) itemsList = kit.items;
                  else {
                    try {
                      const parsed = typeof kit.items_json === "string" ? JSON.parse(kit.items_json) : [];
                      if (Array.isArray(parsed)) itemsList = parsed;
                    } catch {
                      itemsList = [];
                    }
                  }
                  const kitTitle = `${kit.marca || ""} ${kit.modelo || ""}`.trim() || kit.codigo;
                  return (
                    <Box key={kit.codigo || idx} bg="gray.50" border="1px solid" borderColor="gray.200" borderRadius="xl" p={3}>
                      <Flex justify="space-between" align="start" mb={2} gap={2} wrap="wrap">
                        <VStack align="start" spacing={0}>
                          <Text fontSize="xs" fontWeight="900" color="gray.900">
                            {kitTitle}
                          </Text>
                          {(kit.anio || kit.anos) && (
                            <Text fontSize="11px" fontWeight="600" color="gray.600">
                              {kit.anio || kit.anos}
                            </Text>
                          )}
                        </VStack>
                        {kit.codigo && (
                          <Badge bg="gray.200" color="gray.700" fontSize="9px" fontWeight="700">
                            {kit.codigo}
                          </Badge>
                        )}
                      </Flex>
                      <VStack spacing={1.5} align="stretch">
                        {itemsList.map((ki, kIdx) => {
                          const pids = Array.isArray(ki.pids) ? ki.pids : ki.catalogo_id ? [ki.catalogo_id] : [];
                          const mappedProducts = pids.map((pid) => matchedMap[pid]).filter(Boolean);
                          return (
                            <Box key={kIdx} bg="white" px={2.5} py={2} borderRadius="lg" border="1px solid" borderColor="gray.200">
                              <HStack spacing={2} mb={mappedProducts.length > 0 ? 1.5 : 0}>
                                <Badge colorScheme="green" variant="subtle" fontSize="9.5px" fontWeight="800">
                                  {ki.tipo || ki.cat || "FILTRO"}
                                </Badge>
                                {ki.codigo && (
                                  <Text fontSize="10.5px" color="gray.500" fontWeight="700">
                                    Ref: {ki.codigo}
                                  </Text>
                                )}
                              </HStack>
                              {mappedProducts.length > 0 ? (
                                <HStack spacing={1.5} flexWrap="wrap">
                                  {mappedProducts.map((mp) => {
                                    const sm = mp.sapMatch || null;
                                    const hasStk = Boolean(sm?.enStock);
                                    return (
                                      <Button
                                        key={mp.catalogo_id}
                                        size="xs"
                                        h="24px"
                                        px={2}
                                        borderRadius="md"
                                        bg={hasStk ? "green.600" : "gray.100"}
                                        color={hasStk ? "white" : "gray.800"}
                                        _hover={{ bg: hasStk ? "green.700" : "gray.200" }}
                                        fontSize="10px"
                                        fontWeight="800"
                                        onClick={() => onSelectDetailProduct?.(mp)}
                                      >
                                        {sm?.sigla || mp.codigo}
                                        {hasStk
                                          ? ` · ${sm.stockDisponible} UND ($${formatMoney(sm.precioFinalConIgv || sm.precioListaConIgv)})`
                                          : sm
                                            ? " · 0 UND"
                                            : ` (${mp.marca})`}
                                      </Button>
                                    );
                                  })}
                                </HStack>
                              ) : (
                                <Text fontSize="10.5px" color="gray.500">
                                  Sin equivalentes directos vinculados
                                </Text>
                              )}
                            </Box>
                          );
                        })}
                      </VStack>
                    </Box>
                  );
                })}
              </SimpleGrid>
            </Box>
          )}

          {plateViewFilter === "kits" && matchedKits.length === 0 && (
            <Box
              p={5}
              borderRadius="xl"
              bg="gray.50"
              border="1px dashed"
              borderColor="gray.300"
              textAlign="center"
            >
              <Text fontSize="sm" fontWeight="700" color="gray.700" mb={1}>
                No hay kits de mantenimiento armados para este vehículo
              </Text>
              <Text fontSize="xs" color="gray.500" mb={3}>
                Puedes revisar todos los filtros individuales disponibles en la pestaña de repuestos compatibles.
              </Text>
              <Button
                size="xs"
                colorScheme="green"
                variant="outline"
                borderRadius="lg"
                onClick={() => handleSelectHeroFilter("all")}
              >
                Ver todo
              </Button>
            </Box>
          )}

          {/* Lista de repuestos compatibles */}
          {plateViewFilter !== "kits" && (
            <>
              <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
                <HStack spacing={2}>
                  <Text fontSize="sm" fontWeight="800" color="gray.800">
                    Repuestos compatibles ({matchedProducts.length})
                  </Text>
                  <Badge colorScheme="green" variant="subtle" borderRadius="full" px={2} fontSize="11px">
                    {plateResult.inStockCount || 0} con stock SAP
                  </Badge>
                </HStack>
                <HStack spacing={2}>
                  <Switch
                    size="sm"
                    colorScheme="green"
                    isChecked={onlyInStock}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setOnlyInStock(checked);
                      setPlateViewFilter(checked ? "in_stock" : "all");
                    }}
                  />
                  <Text fontSize="xs" fontWeight="700" color="gray.700">
                    Solo con Stock SAP
                  </Text>
                </HStack>
              </Flex>

              {matchedProducts.length === 0 ? (
            <Box bg="white" p={6} borderRadius="xl" border="1px solid" borderColor="gray.200" textAlign="center">
              <Text fontSize="sm" fontWeight="700" color="gray.700">
                No se encontraron repuestos con el filtro actual.
              </Text>
              <Text fontSize="xs" color="gray.500" mt={1}>
                Prueba desactivando "Solo con Stock SAP" o ajusta el modelo con "Corregir modelo".
              </Text>
            </Box>
              ) : (
                <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} spacing={3}>
                  {matchedProducts.map((item) => renderProductCard(item))}
                </SimpleGrid>
              )}
            </>
          )}
        </VStack>
      )}
    </VStack>
  );
}
