import React, { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalCloseButton,
  VStack,
  HStack,
  Text,
  Badge,
  Flex,
  Box,
  Button,
  Divider,
  Image,
  useDisclosure
} from "@chakra-ui/react";
import { Star, Check, AlertTriangle, ArrowLeftRight, Car } from "lucide-react";
import { useGetPromotions } from "../../quotes/hooks/queries/quotesQueries";
import { prefetchKodoAlternatives } from "../../catalog/hooks/queries/catalogQueries";
import { KodoAlternativesModal } from "./KodoAlternativesModal";

export function ProductPriceListModal({ product, isOpen, onClose }) {
  const queryClient = useQueryClient();
  const { promotionsMap = {}, promotionsSapDb = null } = useGetPromotions();
  const {
    isOpen: isAltOpen,
    onOpen: onAltOpen,
    onClose: onAltClose,
  } = useDisclosure();

  useEffect(() => {
    if (!isOpen || !product) return;
    prefetchKodoAlternatives(queryClient, {
      code: product.ITEM_CODE || "",
      sigla: product.SIGLA || "",
      marca: product.MARCA || "",
      itemName: product.ITEM_NAME || "",
    });
  }, [isOpen, product?.ITEM_CODE, product?.SIGLA, product?.MARCA, product?.ITEM_NAME, queryClient]);

  if (!isOpen || !product) return null;
  const {
    ITEM_NAME,
    ITEM_CODE,
    MARCA,
    SIGLA,
    TIPO,
    SUBTIPO,
    PRECIO_LISTA,
    DESCUENTO_PCT,
    PRECIO_DESCUENTO,
    PRECIO_LISTA_CON_IGV,
    PRECIO_DESCUENTO_CON_IGV,
    U_TQC_PRVT,
    STOCK_DISPONIBLE,
    ROTACION
  } = product;

  const siglaKey = String(SIGLA || "").trim().toUpperCase();
  const isSamePromoDb =
    !promotionsSapDb ||
    !product?.SAP_COMPANYDB ||
    promotionsSapDb === product.SAP_COMPANYDB;
  const promoFromMap = isSamePromoDb
    ? promotionsMap[ITEM_CODE] ||
      (siglaKey ? promotionsMap[siglaKey] : null) ||
      promotionsMap[product.productCode]
    : null;
  const promo =
    promoFromMap ||
    (product.U_US_PROMO ? {
      promoPriceConIGV: Number(product.U_US_PROMO),
      U_US_PROMO: Number(product.U_US_PROMO),
      promoPriceNeto: Number((Number(product.U_US_PROMO) / 1.18).toFixed(2)),
      promoPrice: Number((Number(product.U_US_PROMO) / 1.18).toFixed(2)),
    } : null);

  // En Lista de Precios de Productos (Catálogo), los precios mostrados incluyen IGV
  const prvtVal = Number(PRECIO_LISTA_CON_IGV ?? U_TQC_PRVT ?? product.U_TQC_PRVT ?? 0);
  const precioListaConIgv = Number(prvtVal > 0 ? prvtVal : (PRECIO_LISTA > 0 ? (PRECIO_LISTA * 1.18).toFixed(2) : 0));
  const prvtDescVal = Number(PRECIO_DESCUENTO_CON_IGV ?? 0);
  const precioDescConIgv = Number(prvtDescVal > 0 ? prvtDescVal : (PRECIO_DESCUENTO > 0 ? (PRECIO_DESCUENTO * 1.18).toFixed(2) : 0));

  const hasDiscount = DESCUENTO_PCT > 0;
  const regularPriceConIgv = hasDiscount ? precioDescConIgv : precioListaConIgv;

  const hasPromo = Boolean(promo && (Number(promo.promoPriceConIGV || promo.promoPrice || promo.U_US_PROMO || 0) > 0));
  // En SAP, U_US_PROMO es el precio final CON IGV
  const promoPriceConIgv = hasPromo
    ? Number(promo.promoPriceConIGV ?? promo.U_US_PROMO ?? (promo.promoPrice ? (promo.promoPrice * 1.18).toFixed(2) : 0))
    : null;

  const totalDiscountPct = hasPromo
    ? Number(promo.totalDiscountPct || (precioListaConIgv > 0 ? (((precioListaConIgv - promoPriceConIgv) / precioListaConIgv) * 100).toFixed(2) : 0))
    : Number(DESCUENTO_PCT || 0);

  // Desglose de Descuentos para productos en Promoción:
  const baseDiscountPct = Number(DESCUENTO_PCT > 0 ? DESCUENTO_PCT : (promo?.discountPct ? (totalDiscountPct - Number(promo.discountPct)).toFixed(2) : 43.3));

  // Precio normal/anterior regular con IGV:
  const anteriorPriceConIgv = Number(PRECIO_DESCUENTO_CON_IGV ?? (precioListaConIgv > 0 ? (precioListaConIgv * (1 - baseDiscountPct / 100)).toFixed(2) : regularPriceConIgv));
  const effectiveRegularPrice = Number(anteriorPriceConIgv || regularPriceConIgv || 0);

  // Descuento total acumulado desde el precio de lista (ej. 59.0% DTO para que refleje el descuento total mayor):
  const displayPromoDiscountPct = (hasPromo && precioListaConIgv > 0 && promoPriceConIgv > 0)
    ? (((precioListaConIgv - promoPriceConIgv) / precioListaConIgv) * 100).toFixed(1)
    : (Number(totalDiscountPct || promo?.totalDiscountPct || 0)).toFixed(1);

  const showDiscountBadge = baseDiscountPct > 0;
  const currencySymbol = product.CURRENCY === "SOL" || product.MONEDA === "SOL" || product.DocCur === "SOL" ? "S/" : "$";

  const formatNumber = (num, decimals = 0) =>
    num?.toLocaleString("es-PE", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    }) ?? "0";

  const getRotacionColor = (rotacion) => {
    switch (rotacion) {
      case "A":
        return { bg: "#15803d", color: "white" };
      case "B":
        return { bg: "#22c55e", color: "white" };
      case "C":
        return { bg: "#f97316", color: "white" };
      case "D":
        return { bg: "#dc2626", color: "white" };
      case "N":
        return { bg: "#334155", color: "white" };
      default:
        return { bg: "#94a3b8", color: "white" };
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen && !isAltOpen}
        onClose={onClose}
        size={{ base: "md", sm: "lg", md: "2xl", lg: "3xl" }}
        isCentered
        scrollBehavior="inside"
      >
      <ModalOverlay bg="blackAlpha.600" backdropFilter="blur(3px)" />
      <ModalContent
        w={{ base: "calc(100vw - 16px)", sm: "90vw", md: "700px" }}
        maxW="700px"
        h="auto"
        minH="0"
        maxH={{ base: "calc(100dvh - 24px)", md: "90vh" }}
        my="auto"
        mx="auto"
        borderRadius={{ base: "2xl", md: "3xl" }}
        p={{ base: 3.5, sm: 5, md: 6 }}
        boxShadow="2xl"
        overflow="hidden"
      >
        {/* Cabecera: Sigla + Estrella + Nombre + Cerrar */}
        <ModalHeader p={0} mb={{ base: 2.5, md: 4 }}>
          <HStack spacing={2} align="center" wrap="nowrap" pr={{ base: 8, md: 10 }} minW={0}>
            {SIGLA && (
              <Badge
                bg="#dcfce7"
                color="#15803d"
                px={2.5}
                py="2px"
                borderRadius="lg"
                fontSize={{ base: "12px", md: "14px" }}
                fontWeight="900"
                letterSpacing="0.3px"
                flexShrink={0}
              >
                {SIGLA}
              </Badge>
            )}
            {hasPromo && (
              <Box flexShrink={0}>
                <Star size={18} fill="#facc15" color="#facc15" stroke="#facc15" />
              </Box>
            )}
            <Text
              fontSize={{ base: "14px", sm: "15px", md: "18px" }}
              fontWeight="800"
              color="#0f172a"
              isTruncated
              title={ITEM_NAME}
              minW={0}
              flex={1}
            >
              {ITEM_NAME || SIGLA || "Producto sin descripción"}
            </Text>
          </HStack>
        </ModalHeader>
        <ModalCloseButton top={{ base: 2.5, md: 4 }} right={{ base: 2.5, md: 4 }} size="md" borderRadius="full" />

        <ModalBody p={0} overflowY="auto">
          <VStack align="stretch" spacing={{ base: 3.5, md: 3 }}>
            {/* Sección superior: En móvil se apila verticalmente con buena altura, en desktop 2 columnas lado a lado */}
            <Flex
              direction={{ base: "column", md: "row" }}
              justify="space-between"
              align={{ base: "stretch", md: "center" }}
              gap={{ base: 3.5, md: 5 }}
            >
              {/* Columna Izquierda: Atributos con líneas divisorias */}
              <VStack spacing={0} align="stretch" flex="1" w="full" minW="0">
                {/* Clasificación */}
                <HStack spacing={3} py={{ base: "6px", md: "7px" }} borderBottom="1px solid #e2e8f0" align="center">
                  <Text fontSize="14px" fontWeight="600" color="#1e293b" minW="105px" whiteSpace="nowrap">
                    Clasificación:
                  </Text>
                  <Badge
                    bg={getRotacionColor(ROTACION || "D").bg}
                    color="white"
                    fontSize="13px"
                    fontWeight="900"
                    px={3.5}
                    py={0.5}
                    borderRadius="full"
                  >
                    {ROTACION || "D"}
                  </Badge>
                </HStack>

                {/* Código */}
                <HStack spacing={3} py={{ base: "6px", md: "7px" }} borderBottom="1px solid #e2e8f0" align="center">
                  <Text fontSize="14px" fontWeight="600" color="#1e293b" minW="105px" whiteSpace="nowrap">
                    Código:
                  </Text>
                  <Text fontSize="14.5px" fontWeight="800" color="#0f172a" whiteSpace="nowrap">
                    {ITEM_CODE || "—"}
                  </Text>
                </HStack>

                {/* Marca */}
                <HStack spacing={3} py={{ base: "6px", md: "7px" }} borderBottom="1px solid #e2e8f0" align="center">
                  <Text fontSize="14px" fontWeight="600" color="#1e293b" minW="105px" whiteSpace="nowrap">
                    Marca:
                  </Text>
                  <Text fontSize="14.5px" fontWeight="800" color="#0f172a" textTransform="uppercase" whiteSpace="nowrap">
                    {MARCA || "Sin marca"}
                  </Text>
                </HStack>

                {/* Tipo */}
                <HStack spacing={3} py={{ base: "6px", md: "7px" }} align="center">
                  <Text fontSize="14px" fontWeight="600" color="#1e293b" minW="105px" whiteSpace="nowrap">
                    Tipo:
                  </Text>
                  <Text fontSize="14.5px" fontWeight="800" color="#0f172a" whiteSpace="nowrap">
                    {TIPO || SUBTIPO || "Bujías"}
                  </Text>
                </HStack>
              </VStack>

              {/* Cartilla Verde con Bujía y Precio */}
              <Box
                position="relative"
                bg="#eaf6ee"
                border="2px solid #14532d"
                borderRadius="2xl"
                pt={{ base: hasPromo ? "16px" : "12px", md: hasPromo ? "20px" : "16px" }}
                pb="10px"
                px={{ base: "10px", sm: "14px", md: "16px" }}
                w={{ base: "100%", md: "315px" }}
                flexShrink={0}
              >
                {/* Píldora superior centrada: EN PROMOCIÓN */}
                {hasPromo && (
                  <Box
                    position="absolute"
                    top="-11px"
                    left="50%"
                    transform="translateX(-50%)"
                    bg="#14532d"
                    color="white"
                    fontSize={{ base: "10.5px", sm: "11.5px" }}
                    fontWeight="900"
                    px={3}
                    py="1.5px"
                    borderRadius="full"
                    letterSpacing="0.4px"
                    whiteSpace="nowrap"
                    boxShadow="sm"
                  >
                    EN PROMOCIÓN
                  </Box>
                )}

                {/* Fila central: Ícono Bujía + Precio + Badge lateral */}
                <HStack spacing={{ base: 2, sm: 3 }} justify="center" align="center" wrap="nowrap" mt={hasPromo ? 1 : 0}>
                  <Image
                    src="/assets/spark_plug_icon.png"
                    alt="Bujía y tuerca"
                    w={{ base: "26px", sm: "30px", md: "36px" }}
                    h="auto"
                    flexShrink={0}
                  />

                  <Text
                    fontSize={{ base: "24px", sm: "30px", md: "38px" }}
                    fontWeight="900"
                    color="#0f291e"
                    lineHeight="1"
                    letterSpacing="-0.02em"
                    whiteSpace="nowrap"
                  >
                    {currencySymbol}&nbsp;{(hasPromo ? promoPriceConIgv : regularPriceConIgv)?.toFixed(2)}
                  </Text>

                  {hasPromo ? (
                    <Badge
                      bg="#eab308"
                      color="white"
                      fontSize={{ base: "11px", sm: "12.5px", md: "13px" }}
                      fontWeight="900"
                      px={{ base: 2, sm: 2.5 }}
                      py={{ base: 0.5, sm: 1 }}
                      borderRadius="lg"
                      letterSpacing="0.3px"
                      whiteSpace="nowrap"
                      textShadow="0px 1px 2px rgba(0,0,0,0.35)"
                      boxShadow="sm"
                      flexShrink={0}
                    >
                      -{displayPromoDiscountPct}%
                    </Badge>
                  ) : (
                    <VStack
                      spacing={0}
                      bg="#14532d"
                      color="white"
                      px={2}
                      py={0.8}
                      borderRadius="lg"
                      align="center"
                      justify="center"
                      flexShrink={0}
                    >
                      <Text fontSize="9px" fontWeight="900" lineHeight="1.1" letterSpacing="0.3px" whiteSpace="nowrap">
                        PRECIO
                      </Text>
                      <Text fontSize="9px" fontWeight="900" lineHeight="1.1" letterSpacing="0.3px" whiteSpace="nowrap">
                        FINAL
                      </Text>
                    </VStack>
                  )}
                </HStack>

                {/* Subtexto */}
                <Text
                  fontSize={{ base: "10.5px", sm: "11.5px" }}
                  fontWeight="600"
                  color="#1e3a2b"
                  textAlign="center"
                  mt={1.5}
                  whiteSpace={{ base: "normal", sm: "nowrap" }}
                >
                  {hasPromo ? "Aplica sobre precio normal (Inc. IGV)" : "Precio normal (Inc. IGV)"}
                </Text>
              </Box>
            </Flex>

            {/* Barra Central: Precios (Sin scroll horizontal, responsivo y ordenado) */}
            <Divider borderColor="#e2e8f0" />

            <Flex
              direction={{ base: "column", md: "row" }}
              align={{ base: "stretch", md: "center" }}
              justify={{ base: "flex-start", md: hasPromo ? "space-between" : "flex-start" }}
              gap={{ base: 2, md: 4 }}
              py={{ base: 1, md: 1 }}
              w="full"
            >
              {/* Precio listado + Descuento lista */}
              <Flex
                spacing={2}
                align="center"
                justify={{ base: "space-between", md: "flex-start" }}
                wrap="wrap"
                gap={2}
              >
                <HStack spacing={2} align="center" minW="0">
                  <Text fontSize={{ base: "13px", sm: "13.5px", md: "14px" }} fontWeight="600" color="#334155" whiteSpace="nowrap">
                    Precio de lista:
                  </Text>
                  <Text fontSize={{ base: "14px", sm: "14.5px", md: "15px" }} fontWeight="800" color="#0f172a" whiteSpace="nowrap">
                    {currencySymbol}&nbsp;{precioListaConIgv?.toFixed(2) || "0.00"}
                  </Text>
                </HStack>
                {showDiscountBadge && (
                  <Badge
                    bg="#7f1d1d"
                    color="white"
                    fontSize={{ base: "10.5px", sm: "11px", md: "12px" }}
                    fontWeight="800"
                    px={2.5}
                    py="1.5px"
                    borderRadius="full"
                    textTransform="none"
                    whiteSpace="nowrap"
                    flexShrink={0}
                  >
                    Descuento lista: {baseDiscountPct}%
                  </Badge>
                )}
              </Flex>

              {/* Precio normal (solo si tiene promoción) */}
              {hasPromo && (
                <HStack spacing={2} align="center" justify="flex-start" wrap="wrap">
                  <Box h="16px" w="1px" bg="#cbd5e1" display={{ base: "none", md: "block" }} />
                  <Text fontSize={{ base: "13px", sm: "13.5px", md: "14px" }} fontWeight="600" color="#334155" whiteSpace="nowrap">
                    Precio normal:
                  </Text>
                  <Text fontSize={{ base: "14px", sm: "14.5px", md: "15px" }} fontWeight="800" color="#0f172a" whiteSpace="nowrap">
                    {currencySymbol}&nbsp;{(anteriorPriceConIgv || regularPriceConIgv)?.toFixed(2) || "0.00"}
                  </Text>
                  <Text fontSize={{ base: "11.5px", sm: "12px", md: "13px" }} fontWeight="600" color="#475569" whiteSpace="nowrap">
                    (Inc. IGV)
                  </Text>
                </HStack>
              )}
            </Flex>

            <Divider borderColor="#e2e8f0" />

            {/* Barra Inferior: Stock disponible + Acceso a Equivalentes/Vehículos Kodo */}
            <Box
              bg={Number(STOCK_DISPONIBLE || 0) > 0 ? "#eaf6ee" : "#fef2f2"}
              borderRadius="xl"
              py={{ base: 2.5, md: 2.5 }}
              px={{ base: 3, sm: 3.5 }}
              border="1px solid"
              borderColor={Number(STOCK_DISPONIBLE || 0) > 0 ? "#d1fae5" : "#fecaca"}
            >
              <Flex
                direction={{ base: "column", sm: "row" }}
                align={{ base: "stretch", sm: "center" }}
                justify="space-between"
                gap={2.5}
              >
                <HStack spacing={{ base: 2, sm: 3 }} align="center" wrap="wrap">
                  <Flex
                    w="24px"
                    h="24px"
                    borderRadius="full"
                    bg={Number(STOCK_DISPONIBLE || 0) > 0 ? "#15803d" : "#dc2626"}
                    color="white"
                    align="center"
                    justify="center"
                    flexShrink={0}
                  >
                    {Number(STOCK_DISPONIBLE || 0) > 0 ? (
                      <Check size={15} strokeWidth={3} />
                    ) : (
                      <AlertTriangle size={14} strokeWidth={2.5} />
                    )}
                  </Flex>
                  <Text
                    fontSize={{ base: "13.5px", sm: "15px" }}
                    fontWeight="800"
                    color={Number(STOCK_DISPONIBLE || 0) > 0 ? "#0f291e" : "#7f1d1d"}
                    whiteSpace="nowrap"
                  >
                    Stock disponible:
                  </Text>
                  <Badge
                    bg={Number(STOCK_DISPONIBLE || 0) > 0 ? "#14532d" : "#b91c1c"}
                    color="white"
                    fontSize={{ base: "12px", sm: "13px" }}
                    fontWeight="900"
                    px={3}
                    py={0.5}
                    borderRadius="lg"
                    whiteSpace="nowrap"
                    flexShrink={0}
                  >
                    {formatNumber(STOCK_DISPONIBLE)} UND.
                  </Badge>
                </HStack>

                <Button
                  size="sm"
                  h="32px"
                  px={3.5}
                  leftIcon={
                    Number(STOCK_DISPONIBLE || 0) > 0 ? (
                      <Car size={15} />
                    ) : (
                      <ArrowLeftRight size={15} />
                    )
                  }
                  bg={Number(STOCK_DISPONIBLE || 0) > 0 ? "white" : "#126C36"}
                  color={Number(STOCK_DISPONIBLE || 0) > 0 ? "#0e572b" : "white"}
                  border="1px solid"
                  borderColor={Number(STOCK_DISPONIBLE || 0) > 0 ? "green.400" : "#126C36"}
                  _hover={{
                    bg: Number(STOCK_DISPONIBLE || 0) > 0 ? "green.50" : "#0e572b",
                  }}
                  borderRadius="lg"
                  fontSize="xs"
                  fontWeight="800"
                  onClick={onAltOpen}
                  flexShrink={0}
                >
                  {Number(STOCK_DISPONIBLE || 0) > 0
                    ? "Vehículos y equivalentes"
                    : "Ver equivalentes con stock"}
                </Button>
              </Flex>
            </Box>
          </VStack>
        </ModalBody>
      </ModalContent>
    </Modal>

    {isAltOpen && (
      <KodoAlternativesModal
        isOpen={isAltOpen}
        onClose={onAltClose}
        code={ITEM_CODE}
        sigla={SIGLA}
        marca={MARCA}
        itemName={ITEM_NAME}
        stockDisponible={STOCK_DISPONIBLE}
        precioConIgv={hasPromo ? promoPriceConIgv : regularPriceConIgv}
      />
    )}
    </>
  );
}

export default ProductPriceListModal;