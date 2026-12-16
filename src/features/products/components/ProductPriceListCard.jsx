import {
  Box,
  Text,
  HStack,
  VStack,
  Badge,
  Button,
  useDisclosure,
  Icon,
  Flex
} from "@chakra-ui/react";
import { ProductPriceListModal } from "./ProductPriceListModal";
import { KodoAlternativesModal } from "./KodoAlternativesModal";
import { FiPackage, FiChevronRight } from "react-icons/fi";
import { ArrowLeftRight } from "lucide-react";
import { motion } from "framer-motion";
import { useGetPromotions } from "../../quotes/hooks/queries/quotesQueries";
import { resolveLiveSapPromo, computeProductPriceModalMetrics, IGV_FACTOR } from "../../quotes/utils/discountBreakdown";
import { getItemSaleAvailability } from "../../../shared/utils/itemSaleAvailability";

const MotionBox = motion(Box);

export function ProductPriceListCard({ product, tipoPrecio }) {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const {
    isOpen: isAltOpen,
    onOpen: onAltOpen,
    onClose: onAltClose,
  } = useDisclosure();
  const { promotionsMap = {}, promotionsSapDb = null } = useGetPromotions();

  const {
    SIGLA,
    ITEM_CODE,
    ITEM_NAME,
    MARCA,
    PRECIO_LISTA,
    PRECIO_DESCUENTO,
    PRECIO_LISTA_CON_IGV,
    PRECIO_DESCUENTO_CON_IGV,
    U_TQC_PRVT,
    DESCUENTO_PCT,
    STOCK_DISPONIBLE,
    PRECIO_CONTADO,
    PRECIO_CREDITO
  } = product;

  const promo = resolveLiveSapPromo(product, promotionsMap, promotionsSapDb);

  const {
    regularPriceConIgv,
    promoPriceConIgv,
    baseDiscountPct,
    displayBaseDiscountPct,
  } = computeProductPriceModalMetrics(product, promo);
  const finalPriceConIgv = promoPriceConIgv ?? regularPriceConIgv;
  const showDiscountBadge = baseDiscountPct > 0;

  const priceColorMap = {
    CONTADO: { bg: "blue.50", color: "blue.700", borderColor: "blue.200", label: "Precio contado" },
    CREDITO: { bg: "red.50", color: "red.700", borderColor: "red.200", label: "Precio crédito" },
    FINAL: { bg: "green.50", color: "green.700", borderColor: "green.200", label: "Precio final" },
  };

  const { bg, color, borderColor } = priceColorMap[tipoPrecio] || priceColorMap.FINAL;

  const formatNumber = (num, decimals = 2) => {
    if (num === null || num === undefined || num === "") return "0.00";
    const n = Number(num);
    return isNaN(n)
      ? "0.00"
      : n.toLocaleString("es-PE", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        });
  };

  // Selección de precio según tipoPrecio (con IGV para el catálogo)
  const getPriceByType = () => {
    switch (tipoPrecio) {
      case "CONTADO": {
        const pCont = product.PRECIO_CONTADO_CON_IGV ?? (PRECIO_CONTADO ? Number(PRECIO_CONTADO) * IGV_FACTOR : null);
        return pCont ?? finalPriceConIgv;
      }
      case "CREDITO": {
        const pCred = product.PRECIO_CREDITO_CON_IGV ?? (PRECIO_CREDITO ? Number(PRECIO_CREDITO) * IGV_FACTOR : null);
        return pCred ?? finalPriceConIgv;
      }
      default:
        return finalPriceConIgv;
    }
  };

  const selectedPrice = getPriceByType();
  const { isAvailableForSale, badgeText: unavailableBadgeText } = getItemSaleAvailability(product);
  const isAvailable = isAvailableForSale && Number(STOCK_DISPONIBLE || 0) > 0;

  return (
    <>
      <MotionBox
        whileHover={{ y: -2, boxShadow: "0 8px 25px rgba(0, 0, 0, 0.06)" }}
        whileTap={{ scale: 0.99 }}
        bg={!isAvailableForSale ? "#fffafa" : "white"}
        borderRadius="2xl"
        border="1.5px solid"
        borderColor={!isAvailableForSale ? "red.200" : "gray.100"}
        p={{ base: 3, sm: 4 }}
        mb={2}
        cursor="pointer"
        onClick={onOpen}
        transition="all 0.2s"
        position="relative"
        overflow="hidden"
      >
        <Flex direction={{ base: "column", sm: "row" }} justify="space-between" align={{ base: "stretch", sm: "center" }} gap={3}>
          {/* IZQUIERDA: Sigla + Nombre Completo + Código + Marca */}
          <VStack align="start" spacing={1} flex="1" minW={0} overflow="hidden">
            <HStack spacing={2} align="center" w="full" flexWrap="wrap">
              <Text textStyle="cardTitle" color="gray.800" lineHeight="1.2">
                {SIGLA || ITEM_CODE || "Producto sin código"}
              </Text>
              {MARCA && (
                <Badge colorScheme="purple" variant="subtle" px={2} py={0.5} borderRadius="md" fontSize="11px" fontWeight="700">
                  {MARCA}
                </Badge>
              )}
            </HStack>

            {/* Nombre Completo / Descripción del producto */}
            {ITEM_NAME && (
              <Text fontSize={{ base: "13px", md: "14px" }} color="gray.600" fontWeight="500" lineHeight="1.3" noOfLines={2} w="full">
                {ITEM_NAME}
              </Text>
            )}

            <HStack spacing={2} pt={0.5} flexWrap="wrap">
              <Badge bg="gray.100" color="gray.700" px={2} py={0.5} borderRadius="md" fontSize="11px" fontWeight="700">
                #{ITEM_CODE}
              </Badge>
              {!isAvailableForSale && (
                <Badge
                  bg="#dc2626"
                  color="white"
                  px={2.5}
                  py={0.5}
                  borderRadius="md"
                  fontSize="10.5px"
                  fontWeight="900"
                  letterSpacing="0.2px"
                >
                  ⛔ {unavailableBadgeText.toUpperCase()}
                </Badge>
              )}
              {showDiscountBadge && (
                <Badge colorScheme="orange" fontSize="10px" fontWeight="800">
                  -{displayBaseDiscountPct}% DESC
                </Badge>
              )}
              {promo && (
                <Badge bg="yellow.400" color="yellow.950" fontSize="10px" fontWeight="900" borderRadius="md" px={1.5}>
                  🔥 PROMO
                </Badge>
              )}
              <Button
                size="xs"
                h="24px"
                px={2.5}
                leftIcon={<ArrowLeftRight size={12} />}
                bg={!isAvailable ? "#126C36" : "green.50"}
                color={!isAvailable ? "white" : "green.800"}
                border="1px solid"
                borderColor={!isAvailable ? "#126C36" : "green.300"}
                _hover={{
                  bg: !isAvailable ? "#0e572b" : "green.100",
                  borderColor: "green.600",
                }}
                borderRadius="full"
                fontSize="10.5px"
                fontWeight="800"
                onClick={(e) => {
                  e.stopPropagation();
                  onAltOpen();
                }}
              >
                {!isAvailableForSale
                  ? "No disponible · Ver reemplazos y vehículos"
                  : !isAvailable
                    ? "Sin stock · Ver reemplazos y vehículos"
                    : "Equivalentes y vehículos"}
              </Button>
            </HStack>
          </VStack>

          {/* DERECHA: Precio + Stock Badge */}
          <HStack spacing={3} justify={{ base: "space-between", sm: "flex-end" }} align="center" flexShrink={0}>
            {/* Precio */}
            <VStack spacing={0} align="center">
              <Box
                bg={bg}
                color={color}
                border="1px solid"
                borderColor={borderColor}
                py={1.5}
                px={3.5}
                borderRadius="xl"
                fontWeight="800"
                fontSize={{ base: "13px", md: "14px" }}
                textAlign="center"
                boxShadow="sm"
              >
                $ {formatNumber(selectedPrice)}
              </Box>
              <Text fontSize="9px" color="emerald.700" fontWeight="800" mt={0.5}>
                (Inc. IGV)
              </Text>
            </VStack>

            {/* Stock / Estado de Venta Badge */}
            {!isAvailableForSale ? (
              <Badge
                bg="red.600"
                color="white"
                fontSize="10.5px"
                px={3}
                py={1.5}
                borderRadius="xl"
                fontWeight="800"
                display="flex"
                alignItems="center"
                gap={1.5}
                boxShadow="sm"
              >
                <Text>NO APTO VENTA</Text>
              </Badge>
            ) : (
              <Badge
                bg={isAvailable ? "green.600" : "red.500"}
                color="white"
                fontSize="11px"
                px={3}
                py={1.5}
                borderRadius="xl"
                fontWeight="800"
                display="flex"
                alignItems="center"
                gap={1.5}
                boxShadow="sm"
              >
                <Icon as={FiPackage} boxSize={3.5} />
                <Text>{formatNumber(STOCK_DISPONIBLE, 0)} UNID.</Text>
              </Badge>
            )}

            <Icon as={FiChevronRight} color="gray.400" boxSize={5} display={{ base: "none", sm: "block" }} />
          </HStack>
        </Flex>
      </MotionBox>

      {isOpen && <ProductPriceListModal product={product} isOpen={isOpen} onClose={onClose} />}
      {isAltOpen && (
        <KodoAlternativesModal
          isOpen={isAltOpen}
          onClose={onAltClose}
          code={ITEM_CODE}
          sigla={SIGLA}
          marca={MARCA}
          itemName={ITEM_NAME}
          stockDisponible={STOCK_DISPONIBLE}
          precioConIgv={selectedPrice}
        />
      )}
    </>
  );
}
