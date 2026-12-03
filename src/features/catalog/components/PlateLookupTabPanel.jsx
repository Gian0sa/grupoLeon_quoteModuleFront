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
  ExternalLink,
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
  ocrKodoPlateDocument,
  linkKodoPlateMapping,
} from "../services/kodoBridgeServices";
import { useKodoVehicleModels } from "../hooks/queries/catalogQueries";
import VehicleHeroCard from "./VehicleHeroCard";
import { resolveVehicleVisualLocal } from "../utils/vehicleVisualResolver";

const SUNARP_URL = "https://consultavehicular.sunarp.gob.pe/consulta-vehicular/inicio";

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
      const res = await lookupKodoPlate(norm);
      setPlateResult(res);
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
    async (file) => {
      if (!file) return;
      setLoadingOcr(true);
      setEditingLink(false);
      setPlateViewFilter("all");
      setOnlyInStock(false);
      setShowAllPlateKits(false);
      try {
        const res = await ocrKodoPlateDocument(file);
        if (res?.placaDisplay) {
          setPlateInput(res.placaDisplay);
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
            description: res?.message || "Prueba con una foto más nítida de la Tarjeta de Propiedad o captura SUNARP.",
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
    [toast]
  );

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
        description: "Primero recorta el resultado de SUNARP con Win + Shift + S y vuelve a pulsar Pegar captura.",
        status: "warning",
        duration: 3500,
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

  const handleOpenSunarp = () => {
    const plateToCopy = plateResult?.placaNorm || cleanPlate.replace(/-/g, "");
    if (plateToCopy) {
      navigator.clipboard?.writeText(plateToCopy).catch(() => {});
      toast({
        title: `Placa ${plateResult?.placaDisplay || plateToCopy} copiada`,
        description: "Pégala en la ventana de SUNARP, resuelve el captcha, recorta con Win+Shift+S y pulsa Pegar captura (o Ctrl+V).",
        status: "info",
        duration: 4500,
        isClosable: true,
        position: "top-right",
      });
    }
    // Abre SUNARP en ventana flotante lateral para no tapar el catálogo
    window.open(
      SUNARP_URL,
      "sunarp_consulta_oficial",
      "popup=yes,width=980,height=760,left=120,top=80,noopener,noreferrer"
    );
  };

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

  const handleClear = () => {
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
            <FormLabel fontSize="11px" fontWeight="800" color="gray.600" textTransform="uppercase" letterSpacing="wide" mb={1.5}>
              Placa del vehículo (Perú)
            </FormLabel>
            <Flex direction={{ base: "column", sm: "row" }} gap={2} align="stretch">
              <InputGroup size="md" flex="1">
                <InputLeftElement pointerEvents="none" color="green.700">
                  <CreditCard size={17} />
                </InputLeftElement>
                <Input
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
                bg="#126C36"
                color="white"
                _hover={{ bg: "#0e572b" }}
                borderRadius="xl"
                fontWeight="800"
                fontSize="xs"
                rightIcon={<ExternalLink size={13} />}
                onClick={handleOpenSunarp}
              >
                1. Abrir SUNARP Oficial
              </Button>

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
                loadingText="Mapeando con IA..."
                onClick={handlePasteFromClipboard}
              >
                2. Pegar captura SUNARP (o Ctrl+V)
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
              También puedes pegar una captura de SUNARP con <Text as="kbd" fontWeight="800" color="green.700">Ctrl+V</Text>. La imagen se analiza al instante con IA y no se guarda.
            </Text>
          </Flex>
        </VStack>
      </Box>

      {/* Animación de carga */}
      {(loadingLookup || loadingOcr) && (
        <Box bg="white" border="1px solid" borderColor="green.200" borderRadius="2xl" p={8} textAlign="center">
          <VStack spacing={2.5}>
            <Spinner size="lg" color="green.600" thickness="3px" />
            <Text fontSize="sm" fontWeight="800" color="gray.800">
              {loadingOcr
                ? "Leyendo Tarjeta de Propiedad con IA y buscando filtros compatibles..."
                : "Consultando placa en catálogo y verificando stock real en SAP..."}
            </Text>
            <Text fontSize="xs" color="gray.500">
              Identificando marca, modelo, año, kits de mantenimiento y stock en Almacén 014
            </Text>
          </VStack>
        </Box>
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
                <Text fontSize="sm" fontWeight="800" color="gray.800">
                  Esta placa aún no está en tu base de placas
                </Text>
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
                    SUNARP exige captcha humano. Abre la consulta oficial (copiamos la placa por ti) o sube una captura/foto de la Tarjeta de Propiedad para que nuestra IA la lea en 2 segundos.
                  </Text>
                  <HStack spacing={2} pt={1} wrap="wrap">
                    <Button
                      size="xs"
                      h="30px"
                      px={3}
                      bg="#126C36"
                      color="white"
                      _hover={{ bg: "#0e572b" }}
                      borderRadius="lg"
                      fontWeight="800"
                      rightIcon={<ExternalLink size={12} />}
                      onClick={handleOpenSunarp}
                    >
                      1. Abrir ventana SUNARP
                    </Button>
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
                      2. Pegar captura (Ctrl+V)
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
