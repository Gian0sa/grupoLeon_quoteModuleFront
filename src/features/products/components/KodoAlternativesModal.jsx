import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalCloseButton,
  VStack,
  HStack,
  Flex,
  Box,
  Text,
  Badge,
  Button,
  Input,
  InputGroup,
  InputLeftElement,
  Spinner,
  Divider,
  SimpleGrid,
  Collapse,
  useToast,
} from "@chakra-ui/react";
import {
  ArrowLeftRight,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Layers,
  Package,
  Ruler,
  Search,
  AlertCircle,
} from "lucide-react";
import { useKodoAlternatives } from "../../catalog/hooks/queries/catalogQueries";
import {
  SapClasificacionBadge,
  SetPartsCompactList,
  SetRoleBadge,
  SetRoleFilterPills,
  countSetRoles,
  getSetRoleBadgeStyle,
  matchesSetRoleFilter,
} from "../../catalog/utils/setRoleHelpers";
import ProductPhotoLightbox, {
  ProductThumbnailButton,
} from "./ProductPhotoLightbox";

const EMPTY_IMAGES = [];

const formatMoney = (val) => {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export function KodoAlternativesModal({
  isOpen,
  onClose,
  code = "",
  sigla = "",
  marca = "",
  itemName = "",
  catalogoId = "",
  stockDisponible = 0,
  precioConIgv = null,
  onSelectReplacement = null,
  actionLabel = "Usar reemplazo",
}) {
  const [vehFilter, setVehFilter] = useState("");
  const [refFilter, setRefFilter] = useState("");
  const [altRoleFilter, setAltRoleFilter] = useState("all");
  const [refRoleFilter, setRefRoleFilter] = useState("all");
  const [showAllRefs, setShowAllRefs] = useState(false);
  const [showOtherEquivalents, setShowOtherEquivalents] = useState(false);
  const [lightboxState, setLightboxState] = useState(null);
  const toast = useToast();

  useEffect(() => {
    setAltRoleFilter("all");
    setRefRoleFilter("all");
    setRefFilter("");
    setShowAllRefs(false);
    setLightboxState(null);
  }, [isOpen, code, sigla, catalogoId]);

  const handleCopy = (val) => {
    const clean = String(val || "").trim();
    if (!clean) return;
    navigator.clipboard?.writeText(clean).catch(() => {});
    toast({
      title: `Código copiado: ${clean}`,
      status: "info",
      duration: 1800,
      isClosable: true,
      position: "top-right",
    });
  };

  const { data, isLoading, isError, refetch } = useKodoAlternatives(
    { code, sigla, marca, itemName, catalogoId },
    isOpen
  );

  const inStockAlternatives = data?.inStockAlternatives || [];
  const outOfStockAlternatives = data?.outOfStockAlternatives || [];
  const compatibleVehicles = data?.compatibleVehicles || [];
  const totalVehicles = data?.totalVehicles || compatibleVehicles.length;
  const aplicacionResumen = data?.aplicacionResumen || "";
  const aplicacionItems = data?.aplicacionItems || [];
  const sourceProduct = data?.sourceProduct || null;
  const setContext = data?.setContext || null;
  const sourceIsSet = Boolean(sourceProduct?.isSet || setContext?.anchorIsSet);
  const relatedKits = data?.relatedKits || [];
  const crossReferences = data?.crossReferences || [];
  const crossReferencesTotal = data?.crossReferencesTotal || crossReferences.length;

  const altRoleCounts = useMemo(
    () => countSetRoles([...inStockAlternatives, ...outOfStockAlternatives]),
    [inStockAlternatives, outOfStockAlternatives]
  );

  const filteredInStockAlternatives = useMemo(
    () => inStockAlternatives.filter((a) => matchesSetRoleFilter(a, altRoleFilter)),
    [inStockAlternatives, altRoleFilter]
  );

  const filteredOutOfStockAlternatives = useMemo(
    () => outOfStockAlternatives.filter((a) => matchesSetRoleFilter(a, altRoleFilter)),
    [outOfStockAlternatives, altRoleFilter]
  );

  const crossRefRoleCounts = useMemo(() => countSetRoles(crossReferences), [crossReferences]);

  const filteredCrossRefs = useMemo(() => {
    const q = refFilter.trim().toUpperCase();
    return crossReferences.filter((r) => {
      if (!matchesSetRoleFilter(r, refRoleFilter)) return false;
      if (!q) return true;
      return (
        String(r.marca || "").toUpperCase().includes(q) ||
        String(r.codigo || "").toUpperCase().includes(q)
      );
    });
  }, [crossReferences, refFilter, refRoleFilter]);

  const filteredVehicles = useMemo(() => {
    const q = vehFilter.trim().toUpperCase();
    if (!q) return compatibleVehicles;
    return compatibleVehicles.filter((v) =>
      `${v.marca} ${v.modelo} ${v.motor} ${v.anos} ${v.detalle}`.toUpperCase().includes(q)
    );
  }, [compatibleVehicles, vehFilter]);

  const filteredAplicacionItems = useMemo(() => {
    const baseList =
      aplicacionItems.length > 0
        ? aplicacionItems
        : aplicacionResumen
          ? aplicacionResumen.split(/[;\n]+/).map((s) => s.trim()).filter((s) => s.length >= 3)
          : [];
    const q = vehFilter.trim().toUpperCase();
    if (!q) return baseList;
    return baseList.filter((line) => line.toUpperCase().includes(q));
  }, [aplicacionItems, aplicacionResumen, vehFilter]);

  const sourceSap = sourceProduct?.sapMatch || null;
  const effectiveStock =
    sourceSap !== null
      ? Number(sourceSap.stockDisponible || 0)
      : stockDisponible !== null && stockDisponible !== undefined
        ? Number(stockDisponible)
        : null;
  const effectivePriceConIgv = Number(
    sourceSap?.precioFinalConIgv ||
      sourceSap?.precioListaConIgv ||
      precioConIgv ||
      0
  );
  const effectiveItemCode = sourceSap?.itemCode || (code && code !== sigla ? code : null);
  const isOutOfStock = effectiveStock !== null && effectiveStock <= 0;

  // Bloquear scroll del fondo sin react-remove-scroll para que la rueda del mouse funcione libremente dentro del modal
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  return (
    <>
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size={{ base: "full", md: "3xl" }}
      scrollBehavior="inside"
      blockScrollOnMount={false}
      isCentered
    >
      <ModalOverlay bg="blackAlpha.600" backdropFilter="blur(3px)" />
      <ModalContent
        borderRadius={{ base: "none", md: "2xl" }}
        overflow="hidden"
        mx={{ base: 0, md: 4 }}
        my={{ base: 0, md: 6 }}
        maxH={{ base: "100dvh", md: "90vh" }}
        h={{ base: "100dvh", md: "auto" }}
        display="flex"
        flexDirection="column"
        bg="gray.50"
      >
        {/* Header Institucional */}
        <ModalHeader
          bg="#0e572b"
          color="white"
          py={3.5}
          px={5}
          pr={12}
          borderBottom="1px solid"
          borderColor="green.800"
          flexShrink={0}
        >
          <Flex align="center" justify="space-between" gap={3} wrap="wrap">
            <HStack spacing={2.5} minW={0}>
              <Flex
                w="32px"
                h="32px"
                borderRadius="lg"
                bg="whiteAlpha.200"
                align="center"
                justify="center"
                flexShrink={0}
              >
                <ArrowLeftRight size={17} />
              </Flex>
              <VStack align="start" spacing={0} minW={0}>
                <HStack spacing={2} wrap="wrap">
                  <Text fontSize="sm" fontWeight="800" letterSpacing="tight">
                    Equivalencias con Stock y Vehículos
                  </Text>
                  {effectiveStock !== null && (
                    <Badge
                      bg={isOutOfStock ? "red.500" : "green.500"}
                      color="white"
                      fontSize="10px"
                      fontWeight="800"
                      px={2}
                      py={0.5}
                      borderRadius="full"
                    >
                      {isOutOfStock ? "SIN STOCK (0 UND)" : `STOCK: ${effectiveStock} UND`}
                    </Badge>
                  )}
                </HStack>
                <Text fontSize="xs" color="whiteAlpha.900" noOfLines={1}>
                  {sigla || code} {marca ? `• ${marca}` : ""} {itemName ? `— ${itemName}` : ""}
                </Text>
              </VStack>
            </HStack>
          </Flex>
        </ModalHeader>
        <ModalCloseButton color="white" top={3.5} right={3.5} />

        <ModalBody
          p={{ base: 3.5, md: 5 }}
          overflowY="auto"
          flex="1"
          minH={0}
          maxH={{ base: "calc(100dvh - 72px)", md: "calc(90vh - 76px)" }}
          overscrollBehavior="contain"
          sx={{
            WebkitOverflowScrolling: "touch",
            "&::-webkit-scrollbar": { width: "7px" },
            "&::-webkit-scrollbar-track": { background: "#f1f5f9" },
            "&::-webkit-scrollbar-thumb": { background: "#94a3b8", borderRadius: "4px" },
            "&::-webkit-scrollbar-thumb:hover": { background: "#64748b" },
          }}
        >
          {isLoading ? (
            <VStack py={12} spacing={3}>
              <Spinner size="lg" color="green.600" thickness="3px" />
              <Text fontSize="sm" fontWeight="700" color="gray.700">
                Consultando cruces Kodo y verificando stock real en SAP...
              </Text>
              <Text fontSize="xs" color="gray.500">
                Buscando reemplazos directos, medidas compatibles y aplicaciones vehiculares
              </Text>
            </VStack>
          ) : isError ? (
            <Box
              bg="white"
              border="1px solid"
              borderColor="red.200"
              borderRadius="xl"
              p={5}
              textAlign="center"
            >
              <VStack spacing={2.5}>
                <Box color="red.500">
                  <AlertCircle size={26} />
                </Box>
                <Text fontSize="sm" fontWeight="800" color="gray.800">
                  No se pudo consultar el puente de equivalencias
                </Text>
                <Text fontSize="xs" color="gray.600">
                  Verifica que el servicio de Catálogo esté activo y vuelve a intentarlo.
                </Text>
                <Button size="sm" colorScheme="green" onClick={() => refetch()}>
                  Reintentar consulta
                </Button>
              </VStack>
            </Box>
          ) : (
            <VStack spacing={4} align="stretch">
              {/* Resumen técnico + foto + precio/stock SAP del producto consultado */}
              {(sourceProduct || effectivePriceConIgv > 0 || effectiveStock !== null) && (
                <Box
                  bg="white"
                  border="1px solid"
                  borderColor="gray.200"
                  borderRadius="xl"
                  px={3.5}
                  py={2.5}
                >
                  <Flex
                    direction={{ base: "column", sm: "row" }}
                    align={{ base: "stretch", sm: "center" }}
                    justify="space-between"
                    gap={3}
                  >
                    <HStack spacing={3} minW={0} flex="1">
                      <ProductThumbnailButton
                        product={sourceProduct}
                        boxSize="58px"
                        imagePadding="4px"
                        bg="white"
                        borderColor="gray.200"
                        alt={sourceProduct?.codigo || sigla || "Producto"}
                        onOpenGallery={({ images, initialIndex }) =>
                          setLightboxState({
                            images,
                            initialIndex,
                            title: [
                              sourceProduct?.codigo || sigla || code,
                              sourceProduct?.marca || marca,
                            ]
                              .filter(Boolean)
                              .join(" • "),
                            subtitle:
                              sourceSap?.itemName ||
                              sourceProduct?.descripcion ||
                              itemName ||
                              "",
                          })
                        }
                      />
                      <VStack align="start" spacing={1.5} minW={0} flex="1">
                        <HStack spacing={1.5} wrap="wrap" align="center">
                          <Badge colorScheme="green" variant="subtle" fontSize="10px" fontWeight="800">
                            KODO: {sourceProduct?.marca || marca} {sourceProduct?.codigo || sigla || code}
                          </Badge>
                          <SapClasificacionBadge rotacion={sourceSap?.rotacion} fontSize="9px" />
                          {sourceProduct?.tipo && (
                            <Badge bg="gray.100" color="gray.700" fontSize="10px" fontWeight="700">
                              {sourceProduct.tipo}
                            </Badge>
                          )}
                          <SetRoleBadge setRole={sourceProduct?.setRole} fontSize="10px" />
                          {sourceProduct?.setBox && (
                            <Badge bg="yellow.50" color="yellow.900" border="1px solid" borderColor="yellow.300" fontSize="10px" fontWeight="700">
                              Caja: {sourceProduct.setBox}
                            </Badge>
                          )}
                          {!sourceProduct?.isSet && sourceProduct?.parentSet?.code && (
                            <Badge bg="gray.100" color="gray.700" fontSize="10px" fontWeight="700">
                              Parte del SET: {sourceProduct.parentSet.code}
                            </Badge>
                          )}
                          {effectiveItemCode && (
                            <Badge bg="gray.50" color="gray.700" border="1px solid" borderColor="gray.200" fontSize="10px" fontWeight="700">
                              #{effectiveItemCode}
                            </Badge>
                          )}
                        </HStack>
                        {sourceProduct?.medidas && (
                          <HStack spacing={1.5} color="gray.600" align="start">
                            <Box mt={0.5} flexShrink={0}>
                              <Ruler size={13} />
                            </Box>
                            <Text fontSize="xs" fontWeight="600" whiteSpace="normal">
                              {sourceProduct.medidas}
                            </Text>
                          </HStack>
                        )}
                        {sourceProduct?.isSet && sourceProduct?.setParts?.length > 0 && (
                          <SetPartsCompactList
                            parts={sourceProduct.setParts}
                            columns={{ base: 1, sm: Math.min(2, sourceProduct.setParts.length) }}
                            activeRoleFilter={altRoleFilter}
                            onFilterRole={altRoleCounts.hasRoles ? setAltRoleFilter : null}
                          />
                        )}
                      </VStack>
                    </HStack>

                    {/* Precio c/IGV y Stock SAP del producto consultado (lado derecho) */}
                    {(effectivePriceConIgv > 0 || effectiveStock !== null) && (
                      <HStack
                        spacing={2.5}
                        justify={{ base: "space-between", sm: "flex-end" }}
                        align="center"
                        flexShrink={0}
                        pl={{ base: 0, sm: 3 }}
                        borderLeft={{ base: "none", sm: "1px solid" }}
                        borderTop={{ base: "1px solid", sm: "none" }}
                        borderColor="gray.100"
                        pt={{ base: 2, sm: 0 }}
                      >
                        {effectivePriceConIgv > 0 && (
                          <VStack spacing={0} align="end">
                            <Text fontSize="md" fontWeight="900" color="green.800" lineHeight="1.1">
                              $ {formatMoney(effectivePriceConIgv)}
                            </Text>
                            <Text fontSize="10px" color="green.700" fontWeight="700">
                              Precio c/IGV
                            </Text>
                          </VStack>
                        )}

                        {effectiveStock !== null && (
                          <Badge
                            bg={isOutOfStock ? "red.600" : "green.700"}
                            color="white"
                            px={2.5}
                            py={1}
                            borderRadius="lg"
                            fontSize="11px"
                            fontWeight="800"
                            display="flex"
                            alignItems="center"
                            gap={1}
                          >
                            <Package size={12} />
                            {isOutOfStock ? "0 UND" : `${effectiveStock} UND`}
                          </Badge>
                        )}
                      </HStack>
                    )}
                  </Flex>
                </Box>
              )}

              {/* SECCIÓN 1: REEMPLAZOS CON STOCK REAL EN SAP */}
              <Box
                bg="white"
                border="1px solid"
                borderColor={inStockAlternatives.length > 0 ? "green.200" : "gray.200"}
                borderRadius="xl"
                p={3.5}
              >
                <Flex align="center" justify="space-between" mb={3} wrap="wrap" gap={2}>
                  <HStack spacing={2} wrap="wrap">
                    <Box color="green.600">
                      <CheckCircle2 size={17} />
                    </Box>
                    <Text fontSize="sm" fontWeight="800" color="gray.800">
                      Reemplazos disponibles con Stock SAP
                    </Text>
                    <Badge
                      colorScheme={filteredInStockAlternatives.length > 0 ? "green" : "gray"}
                      borderRadius="full"
                      px={2}
                      fontSize="11px"
                      fontWeight="800"
                    >
                      {filteredInStockAlternatives.length}
                    </Badge>
                  </HStack>
                  <HStack spacing={2} wrap="wrap">
                    {altRoleCounts.hasRoles && (
                      <SetRoleFilterPills
                        value={altRoleFilter}
                        onChange={setAltRoleFilter}
                        counts={altRoleCounts}
                      />
                    )}
                    {filteredInStockAlternatives.length > 0 && (
                      <Text fontSize="11px" color="gray.500" fontWeight="600">
                        Ordenados por compatibilidad y stock
                      </Text>
                    )}
                  </HStack>
                </Flex>

                {filteredInStockAlternatives.length === 0 ? (
                  <Box
                    bg="gray.50"
                    border="1px dashed"
                    borderColor="gray.300"
                    borderRadius="lg"
                    p={3.5}
                  >
                    <Text fontSize="xs" color="gray.600" fontWeight="600">
                      {inStockAlternatives.length > 0 && altRoleFilter !== "all" ? (
                        "No hay reemplazos con stock SAP para el filtro seleccionado. Cambia a \"Todos\" para ver los demás."
                      ) : (
                        <>
                          No encontramos equivalentes con stock positivo en SAP para{" "}
                          <strong>{sigla || code}</strong> en este momento. Revisa las referencias
                          equivalentes abajo o los vehículos compatibles para validar un cruce manual.
                        </>
                      )}
                    </Text>
                  </Box>
                ) : (
                  <VStack spacing={2.5} align="stretch">
                    {filteredInStockAlternatives.map((alt) => {
                      const sm = alt.sapMatch;
                      const finalPrice = Number(sm?.precioFinalConIgv || sm?.precioListaConIgv || 0);
                      const isPartialOfSet =
                        sourceIsSet && (alt.setRole === "Primario" || alt.setRole === "Secundario");
                      return (
                        <Box
                          key={`${alt.catalogo_id}-${sm?.itemCode}`}
                          bg="green.50"
                          border="1px solid"
                          borderColor="green.200"
                          borderRadius="xl"
                          p={3}
                          transition="all 0.15s"
                          _hover={{ borderColor: "green.400", bg: "#ecfdf3" }}
                        >
                          <Flex
                            direction={{ base: "column", sm: "row" }}
                            justify="space-between"
                            align={{ base: "stretch", sm: "center" }}
                            gap={3}
                          >
                            <HStack align="start" spacing={3} flex="1" minW={0}>
                              <ProductThumbnailButton
                                product={alt}
                                boxSize="50px"
                                imagePadding="4px"
                                bg="white"
                                borderColor="green.200"
                                alt={sm?.sigla || alt.codigo || "Reemplazo"}
                                onOpenGallery={({ images, initialIndex }) =>
                                  setLightboxState({
                                    images,
                                    initialIndex,
                                    title: [
                                      sm?.sigla || alt.codigo,
                                      sm?.marca || alt.marca,
                                    ]
                                      .filter(Boolean)
                                      .join(" • "),
                                    subtitle:
                                      sm?.itemName || alt.descripcion || "",
                                  })
                                }
                              />
                              <VStack align="start" spacing={1} flex="1" minW={0}>
                              <HStack spacing={1.5} wrap="wrap" align="center">
                                <Text fontSize="sm" fontWeight="900" color="gray.900">
                                  {sm?.sigla || alt.codigo}
                                </Text>
                                <SapClasificacionBadge rotacion={sm?.rotacion} fontSize="9px" />
                                <Badge colorScheme="green" variant="solid" fontSize="10px" fontWeight="800">
                                  {sm?.marca || alt.marca}
                                </Badge>
                                <SetRoleBadge setRole={alt.setRole} fontSize="10px" />
                                {isPartialOfSet && (
                                  <Badge
                                    bg="orange.50"
                                    color="orange.800"
                                    border="1px solid"
                                    borderColor="orange.200"
                                    fontSize="9.5px"
                                    fontWeight="700"
                                  >
                                    Solo {alt.setRole.toLowerCase()} (pieza individual)
                                  </Badge>
                                )}
                                {sm?.itemCode && (
                                  <Badge bg="white" color="gray.700" border="1px solid" borderColor="gray.200" fontSize="10px" fontWeight="700">
                                    #{sm.itemCode}
                                  </Badge>
                                )}
                                {alt.matchReason && (
                                  <Badge bg="blue.50" color="blue.700" fontSize="10px" fontWeight="700">
                                    {alt.matchReason}
                                  </Badge>
                                )}
                                {sm?.isPromo && (
                                  <Badge bg="red.50" color="red.700" border="1px solid" borderColor="red.200" fontSize="10px" fontWeight="800">
                                    OFERTA SAP{Number(sm?.promoDiscountPct || 0) > 0 ? ` -${Number(sm.promoDiscountPct).toFixed(2)}%` : ""}
                                  </Badge>
                                )}
                                {alt.dimensionWarning && (
                                  <Badge
                                    bg="orange.50"
                                    color="orange.800"
                                    border="1px solid"
                                    borderColor="orange.200"
                                    fontSize="10px"
                                    fontWeight="700"
                                  >
                                    {alt.dimensionWarning}
                                  </Badge>
                                )}
                              </HStack>

                              <Text fontSize="xs" color="gray.700" fontWeight="600" noOfLines={2}>
                                {sm?.itemName || alt.descripcion || alt.tipo}
                              </Text>

                              {alt.medidas && (
                                <HStack spacing={1} color="gray.500">
                                  <Ruler size={12} />
                                  <Text fontSize="11px" fontWeight="500">
                                    {alt.medidas}
                                  </Text>
                                </HStack>
                              )}
                              </VStack>
                            </HStack>

                            <HStack
                              spacing={2.5}
                              justify={{ base: "space-between", sm: "flex-end" }}
                              align="center"
                              flexShrink={0}
                            >
                              <VStack spacing={0} align="end">
                                <Text fontSize="sm" fontWeight="900" color="green.800">
                                  $ {formatMoney(finalPrice)}
                                </Text>
                                <Text fontSize="10px" color="green.700" fontWeight="700">
                                  c/IGV
                                </Text>
                              </VStack>

                              <Badge
                                bg="green.700"
                                color="white"
                                px={2.5}
                                py={1}
                                borderRadius="lg"
                                fontSize="11px"
                                fontWeight="800"
                                display="flex"
                                alignItems="center"
                                gap={1}
                              >
                                <Package size={12} />
                                {Number(sm?.stockDisponible || 0)} UND
                              </Badge>

                              {typeof onSelectReplacement === "function" ? (
                                <Button
                                  size="xs"
                                  h="30px"
                                  px={3}
                                  bg="#126C36"
                                  color="white"
                                  _hover={{ bg: "#0e572b" }}
                                  borderRadius="lg"
                                  fontWeight="800"
                                  onClick={() => {
                                    onSelectReplacement(sm, alt);
                                    onClose();
                                  }}
                                >
                                  {actionLabel}
                                </Button>
                              ) : (
                                <Button
                                  size="xs"
                                  h="28px"
                                  px={2.5}
                                  variant="outline"
                                  borderColor="green.400"
                                  color="green.800"
                                  bg="white"
                                  _hover={{ bg: "green.100" }}
                                  borderRadius="lg"
                                  fontWeight="700"
                                  leftIcon={<Copy size={12} />}
                                  onClick={() => handleCopy(sm?.sigla || sm?.itemCode || alt.codigo)}
                                >
                                  Copiar
                                </Button>
                              )}
                            </HStack>
                          </Flex>
                        </Box>
                      );
                    })}
                  </VStack>
                )}

                {filteredOutOfStockAlternatives.length > 0 && (
                  <Box mt={3} pt={2.5} borderTop="1px dashed" borderColor="gray.200">
                    <Text fontSize="11px" fontWeight="700" color="gray.600" mb={1.5}>
                      También en Kodo sin stock / no registrados en SAP ({filteredOutOfStockAlternatives.length}):
                    </Text>
                    <HStack spacing={1.5} wrap="wrap">
                      {filteredOutOfStockAlternatives.slice(0, 8).map((alt) => {
                        const rStyle = getSetRoleBadgeStyle(alt.setRole);
                        return (
                          <Badge
                            key={alt.catalogo_id || `${alt.marca}-${alt.codigo}`}
                            bg="gray.100"
                            color="gray.700"
                            border="1px solid"
                            borderColor="gray.200"
                            borderRadius="md"
                            px={2}
                            py={0.5}
                            fontSize="10px"
                            fontWeight="700"
                            cursor="pointer"
                            _hover={{ bg: "gray.200" }}
                            onClick={() => handleCopy(alt.codigo)}
                            title="Clic para copiar código referencial"
                          >
                            {rStyle ? `[${rStyle.shortLabel}] ` : ""}
                            {alt.codigo} · {alt.marca} ({alt.sapMatch ? "SAP: 0 UND" : "No en SAP"})
                          </Badge>
                        );
                      })}
                    </HStack>
                  </Box>
                )}
              </Box>

              {/* SECCIÓN 2: VEHÍCULOS COMPATIBLES */}
              <Box
                bg="white"
                border="1px solid"
                borderColor="gray.200"
                borderRadius="xl"
                p={3.5}
              >
                <Flex align="center" justify="space-between" mb={2.5} gap={2} wrap="wrap">
                  <HStack spacing={2}>
                    <Box color="green.700">
                      <Car size={17} />
                    </Box>
                    <Text fontSize="sm" fontWeight="800" color="gray.800">
                      Vehículos compatibles
                    </Text>
                    <Badge colorScheme="blue" variant="subtle" borderRadius="full" px={2} fontSize="11px" fontWeight="800">
                      {Math.max(totalVehicles, filteredAplicacionItems.length)}
                    </Badge>
                  </HStack>

                  {(compatibleVehicles.length > 3 || filteredAplicacionItems.length > 3) && (
                    <InputGroup size="xs" maxW="240px">
                      <InputLeftElement pointerEvents="none" color="gray.400">
                        <Search size={13} />
                      </InputLeftElement>
                      <Input
                        value={vehFilter}
                        onChange={(e) => setVehFilter(e.target.value)}
                        placeholder="Filtrar marca, modelo o año..."
                        bg="gray.50"
                        borderRadius="lg"
                        fontSize="xs"
                      />
                    </InputGroup>
                  )}
                </Flex>

                <VStack spacing={3} align="stretch">
                  {filteredAplicacionItems.length > 0 && (
                    <Box>
                      <Text fontSize="11px" fontWeight="800" color="gray.600" mb={1.5} textTransform="uppercase">
                        Aplicaciones principales ({filteredAplicacionItems.length})
                      </Text>
                      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={1.5} maxH="210px" overflowY="auto" pr={1}>
                        {filteredAplicacionItems.map((line, idx) => (
                          <Box
                            key={idx}
                            bg="green.50"
                            border="1px solid"
                            borderColor="green.100"
                            borderRadius="lg"
                            px={2.5}
                            py={1.5}
                          >
                            <Text fontSize="11.5px" fontWeight="600" color="gray.800" lineHeight="1.35">
                              {line}
                            </Text>
                          </Box>
                        ))}
                      </SimpleGrid>
                    </Box>
                  )}

                  {filteredVehicles.length > 0 && (
                    <Box>
                      {filteredAplicacionItems.length > 0 && (
                        <Text fontSize="11px" fontWeight="800" color="gray.600" mb={1.5} textTransform="uppercase">
                          Aplicaciones detalladas por motor ({filteredVehicles.length})
                        </Text>
                      )}
                      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={2} maxH="210px" overflowY="auto" pr={1}>
                        {filteredVehicles.map((v, idx) => (
                          <Box
                            key={`${v.marca}-${v.modelo}-${v.motor}-${v.anos}-${idx}`}
                            bg="gray.50"
                            border="1px solid"
                            borderColor="gray.200"
                            borderRadius="lg"
                            px={3}
                            py={2}
                          >
                            <Flex justify="space-between" align="center" gap={2}>
                              <Text fontSize="xs" fontWeight="800" color="gray.800" noOfLines={1}>
                                {v.marca} {v.modelo}
                              </Text>
                              {v.anos && (
                                <Badge colorScheme="green" variant="subtle" fontSize="10px" fontWeight="700" flexShrink={0}>
                                  {v.anos}
                                </Badge>
                              )}
                            </Flex>
                            {(v.motor || v.detalle) && (
                              <Text fontSize="11px" color="gray.600" mt={0.5} noOfLines={1}>
                                {[v.motor, v.detalle].filter(Boolean).join(" • ")}
                              </Text>
                            )}
                          </Box>
                        ))}
                      </SimpleGrid>
                    </Box>
                  )}

                  {filteredVehicles.length === 0 && filteredAplicacionItems.length === 0 && (
                    <Text fontSize="xs" color="gray.500">
                      {vehFilter
                        ? `No hay coincidencias para "${vehFilter}".`
                        : "No hay aplicaciones vehiculares registradas en Kodo para este código."}
                    </Text>
                  )}
                </VStack>
              </Box>

              {/* SECCIÓN 3: KITS RELACIONADOS (OPCIONAL) */}
              {relatedKits.length > 0 && (
                <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="xl" p={3.5}>
                  <HStack spacing={2} mb={2.5}>
                    <Box color="green.700">
                      <Layers size={16} />
                    </Box>
                    <Text fontSize="sm" fontWeight="800" color="gray.800">
                      Kits de mantenimiento del vehículo
                    </Text>
                  </HStack>
                  <VStack spacing={2} align="stretch">
                    {relatedKits.map((kit, idx) => (
                      <Box
                        key={kit.id || idx}
                        bg="gray.50"
                        border="1px solid"
                        borderColor="gray.200"
                        borderRadius="lg"
                        px={3}
                        py={2}
                      >
                        <Text fontSize="xs" fontWeight="800" color="gray.800">
                          {kit.vehiculo || `${kit.marca || ""} ${kit.modelo || ""}`.trim()}
                          {kit.anos ? ` (${kit.anos})` : ""}
                        </Text>
                        <Text fontSize="11px" color="gray.600" mt={0.5}>
                          {kit.resumen || kit.motor || "Kit completo de filtros disponible en el Explorador Kodo"}
                        </Text>
                      </Box>
                    ))}
                  </VStack>
                </Box>
              )}

              {/* SECCIÓN 3.5: TODAS LAS EQUIVALENCIAS OEM Y OTRAS MARCAS (WIX, BOSCH, MANN, CARQUEST, ETC.) */}
              {crossReferences.length > 0 && (
                <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="xl" p={3.5}>
                  <Flex align="center" justify="space-between" mb={2.5} gap={2} wrap="wrap">
                    <HStack spacing={2} wrap="wrap">
                      <Box color="green.700">
                        <ArrowLeftRight size={16} />
                      </Box>
                      <Text fontSize="sm" fontWeight="800" color="gray.800">
                        Equivalencias OEM y otras marcas
                      </Text>
                      <Badge colorScheme="green" variant="subtle" borderRadius="full" px={2} fontSize="11px" fontWeight="800">
                        {crossReferencesTotal}
                      </Badge>
                      {crossRefRoleCounts.hasRoles && (
                        <SetRoleFilterPills
                          value={refRoleFilter}
                          onChange={(val) => {
                            setRefRoleFilter(val);
                            setShowAllRefs(false);
                          }}
                          counts={crossRefRoleCounts}
                        />
                      )}
                    </HStack>

                    <InputGroup size="xs" maxW="240px">
                      <InputLeftElement pointerEvents="none" color="gray.400">
                        <Search size={13} />
                      </InputLeftElement>
                      <Input
                        value={refFilter}
                        onChange={(e) => {
                          setRefFilter(e.target.value);
                          setShowAllRefs(false);
                        }}
                        placeholder="Filtrar marca o código (WIX, BOSCH...)"
                        bg="gray.50"
                        borderRadius="lg"
                        fontSize="xs"
                      />
                    </InputGroup>
                  </Flex>

                  {filteredCrossRefs.length === 0 ? (
                    <Text fontSize="xs" color="gray.500">
                      Sin coincidencias para "{refFilter || refRoleFilter}".
                    </Text>
                  ) : (
                    <>
                      <SimpleGrid columns={{ base: 2, sm: 3, md: 4 }} spacing={1.5} maxH="220px" overflowY="auto" pr={1}>
                        {(showAllRefs ? filteredCrossRefs : filteredCrossRefs.slice(0, 60)).map((ref, idx) => {
                          const refRoleStyle = getSetRoleBadgeStyle(ref.setRole);
                          return (
                            <Box
                              key={`${ref.marca}-${ref.codigo}-${idx}`}
                              bg="gray.50"
                              border="1px solid"
                              borderColor="gray.200"
                              borderRadius="lg"
                              px={2.5}
                              py={1.5}
                              cursor="pointer"
                              transition="all 0.12s"
                              _hover={{ bg: "green.50", borderColor: "green.300" }}
                              onClick={() => handleCopy(ref.codigo)}
                              title="Clic para copiar código"
                            >
                              <Flex justify="space-between" align="center" gap={1}>
                                <Text fontSize="9.5px" fontWeight="800" color="gray.500" noOfLines={1} textTransform="uppercase">
                                  {ref.marca}
                                </Text>
                                {refRoleStyle && (
                                  <Badge
                                    bg={refRoleStyle.bg}
                                    color={refRoleStyle.color}
                                    fontSize="8.5px"
                                    fontWeight="800"
                                    px={1}
                                    borderRadius="sm"
                                  >
                                    {refRoleStyle.shortLabel}
                                  </Badge>
                                )}
                              </Flex>
                              <Text fontSize="xs" fontWeight="900" color="gray.900" noOfLines={1}>
                                {ref.codigo}
                              </Text>
                            </Box>
                          );
                        })}
                      </SimpleGrid>

                      {filteredCrossRefs.length > 60 && !showAllRefs && (
                        <Flex justify="center" mt={2.5}>
                          <Button
                            size="xs"
                            variant="outline"
                            borderColor="green.300"
                            color="green.800"
                            _hover={{ bg: "green.50" }}
                            onClick={() => setShowAllRefs(true)}
                          >
                            Ver las {filteredCrossRefs.length} equivalencias completas
                          </Button>
                        </Flex>
                      )}
                    </>
                  )}
                </Box>
              )}

              {/* SECCIÓN 4: OTROS EQUIVALENTES REFERENCIALES (SIN STOCK / NO EN SAP) */}
              {filteredOutOfStockAlternatives.length > 0 && (
                <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="xl" p={3}>
                  <Button
                    variant="ghost"
                    size="xs"
                    w="full"
                    justifyContent="space-between"
                    onClick={() => setShowOtherEquivalents((prev) => !prev)}
                    color="gray.700"
                    fontWeight="700"
                    rightIcon={showOtherEquivalents ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  >
                    Otros códigos equivalentes referenciales ({filteredOutOfStockAlternatives.length})
                  </Button>
                  <Collapse in={showOtherEquivalents} animateOpacity>
                    <Divider my={2} />
                    <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={2}>
                      {filteredOutOfStockAlternatives.slice(0, 16).map((alt) => (
                        <Box
                          key={alt.catalogo_id}
                          bg="gray.50"
                          border="1px solid"
                          borderColor="gray.200"
                          borderRadius="lg"
                          px={2.5}
                          py={2}
                        >
                          <Flex justify="space-between" align="center" gap={2}>
                            <HStack spacing={1.5} minW={0} wrap="wrap">
                              <Text fontSize="xs" fontWeight="800" color="gray.800" noOfLines={1}>
                                {alt.codigo}
                              </Text>
                              <Badge bg="gray.200" color="gray.700" fontSize="9px" fontWeight="700">
                                {alt.marca}
                              </Badge>
                              <SetRoleBadge setRole={alt.setRole} fontSize="9px" />
                            </HStack>
                            <Badge
                              colorScheme={alt.sapMatch ? "red" : "gray"}
                              variant="subtle"
                              fontSize="9px"
                              fontWeight="700"
                              flexShrink={0}
                            >
                              {alt.sapMatch ? "SAP: 0 UND" : "Solo ref."}
                            </Badge>
                          </Flex>
                          {alt.matchReason && (
                            <Text fontSize="10px" color="gray.500" mt={0.5} noOfLines={1}>
                              {alt.matchReason}
                            </Text>
                          )}
                        </Box>
                      ))}
                    </SimpleGrid>
                  </Collapse>
                </Box>
              )}
            </VStack>
          )}
        </ModalBody>
      </ModalContent>
    </Modal>

    <ProductPhotoLightbox
      isOpen={Boolean(lightboxState)}
      onClose={() => setLightboxState(null)}
      images={lightboxState?.images || EMPTY_IMAGES}
      title={lightboxState?.title || ""}
      subtitle={lightboxState?.subtitle || ""}
      initialIndex={lightboxState?.initialIndex || 0}
    />
    </>
  );
}

export default KodoAlternativesModal;
