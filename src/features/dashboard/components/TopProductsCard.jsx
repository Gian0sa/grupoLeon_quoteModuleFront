import React, { useState, useMemo } from "react";
import {
  Box,
  Flex,
  Text,
  VStack,
  HStack,
  Badge,
  Button,
  Icon,
  IconButton,
  Tooltip,
  Skeleton,
  useToast,
  useBreakpointValue,
} from "@chakra-ui/react";
import {
  FiTrendingUp,
  FiArrowRight,
  FiPackage,
  FiCopy,
  FiCheck,
  FiRefreshCw,
} from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTopSelledProducts } from "../hooks/queries/dashboardQueries";
import { getTopSelledProducts } from "../services/dashboardService";
import { useGetPromotions } from "../../quotes/hooks/queries/quotesQueries";
import { resolveLiveSapPromo } from "../../quotes/utils/discountBreakdown";
import { useAuthStore } from "../../auth/stores/useAuthStore";
import { useIsAdmin } from "../../../shared/utils/permissions";
import { useHeaderTheme } from "../../../hooks/useHeaderTheme";

const MONTH_NAMES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export function TopProductsCard({ year, month, sellerCode, sellerName, canFilterSellers }) {
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [copiedCode, setCopiedCode] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const { theme } = useHeaderTheme();
  const isGreen = !theme?.key || theme.key === "green";
  const accentScheme = isGreen ? "green" : (theme?.accentColorScheme || "green");
  const iconBg = isGreen ? "green.50" : (theme?.accentLightBg || "green.50");
  const iconColor = isGreen ? "green.600" : (theme?.accentTextColor || "green.600");
  const hoverBorderColor = isGreen ? "green.300" : (theme?.accentBorderColor || "green.300");

  // Autodetectar usuario logueado, código de vendedor SAP y rol
  const username = useAuthStore((state) => state.username);
  const role = useAuthStore((state) => state.role);
  const salesEmployeeCode = useAuthStore((state) => state.salesEmployeeCode);

  const isAdminHook = useIsAdmin();
  const roleUpper = String(role || localStorage.getItem("role") || "").toUpperCase();
  const isAdmin = Boolean(isAdminHook || roleUpper === "ADMIN" || roleUpper === "ADMINISTRADOR" || roleUpper.startsWith("ADMIN") || roleUpper === "FACTURACION");
  const isSeller = !isAdmin && !canFilterSellers;

  // Periodo dinámico recibido por props o fallback a hoy
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // 1 a 12

  const effectiveYear = year || currentYear;
  const effectiveMonth = month || currentMonth;

  // Código de vendedor dinámico
  let effectiveSlpCode = undefined;
  if (canFilterSellers || isAdmin) {
    effectiveSlpCode = sellerCode && Number(sellerCode) !== 0 ? Number(sellerCode) : undefined;
  } else if (salesEmployeeCode) {
    effectiveSlpCode = Number(salesEmployeeCode);
  }

  // 1. Consultar Reporte de Órdenes SAP (enriquecido con precios/stock reales) y promociones vigentes
  const { data: topSelledData, isLoading } = useTopSelledProducts({
    yearFrom: effectiveYear,
    monthFrom: effectiveMonth,
    monthTo: effectiveMonth,
    slpCode: effectiveSlpCode,
  });
  const { promotionsMap = {}, promotionsSapDb = null } = useGetPromotions();

  const handleForceRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const normalizedSlp = Number(effectiveSlpCode) || 0;
      const fresh = await getTopSelledProducts({
        yearFrom: effectiveYear,
        monthFrom: effectiveMonth,
        monthTo: effectiveMonth,
        slpCode: normalizedSlp,
        refresh: true,
      });
      queryClient.setQueryData(
        ["topSelledProducts", effectiveYear, effectiveMonth, effectiveMonth, normalizedSlp],
        fresh
      );
    } catch (_) {
      // Mantiene datos existentes si falla temporalmente SAP
    } finally {
      setIsRefreshing(false);
    }
  };

  const isAllSellers = !effectiveSlpCode;
  const isCurrentMonth = effectiveYear === currentYear && effectiveMonth === currentMonth;
  const monthName = MONTH_NAMES[effectiveMonth - 1] || "";
  const periodTag = isCurrentMonth ? "MES" : `${monthName.toUpperCase()} ${effectiveYear}`;

  const badgeText = isAllSellers
    ? `🌐 TOP EMPRESA (${periodTag})`
    : `🔥 TOP ${sellerName ? sellerName.split(" ")[0].toUpperCase() : (isSeller ? "MIS PRODUCTOS" : "VENDEDOR")} (${periodTag})`;

  const subtitleText = isAllSellers
    ? `Los productos más vendidos a nivel empresa (${monthName} ${effectiveYear})`
    : `Productos más vendidos de ${sellerName || "este vendedor"} (${monthName} ${effectiveYear})`;

  // Extractor inteligente de marca
  const extractBrand = (prod) => {
    if (!prod) return "GENÉRICO";
    const rawMarca = prod.Marca || prod.MARCA || prod.marca || prod.brand || prod.BrandName;
    if (rawMarca && typeof rawMarca === "string") {
      const clean = rawMarca.trim();
      if (clean && !["S/N", "N/A", "NA", "NULL", "UNDEFINED"].includes(clean.toUpperCase())) {
        return clean;
      }
    }

    const fullName = String(prod.Descripcion_Producto || prod.Nombre_Producto || prod.ITEM_NAME || prod.itemName || prod.name || prod.productName || prod.Descripcion || "").toUpperCase();
    const codeStr = String(prod.Codigo_Producto || prod.ITEM_CODE || prod.itemCode || prod.code || prod.SIGLA || "").toUpperCase();

    const knownBrands = ["WYNNNS", "DARUMA", "MALCO", "BOSCH", "DENSO", "NGK", "MOBIL", "SHELL", "TOTAL", "CASTROL", "MOTUL", "VALVOLINE", "MAHLE", "MANN", "PRESTONE", "WAGNER"];
    for (const b of knownBrands) {
      if (fullName.includes(b) || codeStr.includes(b)) return b;
    }

    const words = fullName.split(/\s+/).filter(w => w.length >= 3 && !/^\d+$/.test(w));
    if (words.length > 0) return words[words.length - 1];
    return "GENÉRICO";
  };

  const itemCount = useBreakpointValue({ base: 3, md: 4, lg: 4 }) || 3;

  // 2. Construir lista final con Nombres y Métricas Reales directo de SAP
  const displayProducts = useMemo(() => {
    const rawList = Array.isArray(topSelledData)
      ? topSelledData
      : (topSelledData?.data || topSelledData?.records || []);

    const mapped = rawList.map((topItem) => {
      const code = String(topItem.Codigo_Producto || topItem.ITEM_CODE || topItem.itemCode || topItem.code || "").trim().toUpperCase();
      const rawName = topItem.Descripcion_Producto || topItem.Nombre_Producto || topItem.ITEM_NAME || topItem.itemName;
      const cleanName = rawName || `Producto ${code}`;
      const brand = extractBrand(topItem);
      const stock = Number(topItem.STOCK_DISPONIBLE ?? topItem.Stock_Actual_Almacen_014 ?? 0);
      const qty = Number(topItem.Cantidad_Total_Pedida || topItem.totalQty || 1);
      const totalAmount = Number(topItem.Monto_Total_Vendido || 0);

      const promo = resolveLiveSapPromo({ ...topItem, ITEM_CODE: code }, promotionsMap, promotionsSapDb);
      const promoPrice = Number(promo?.promoPriceConIGV || promo?.U_US_PROMO || topItem.U_US_PROMO || 0);
      const catalogFinalPrice = Number(
        topItem.PRECIO_FINAL_CON_IGV ??
        topItem.Precio_Unidad ??
        topItem.PRECIO_DESCUENTO_CON_IGV ??
        topItem.PRECIO_LISTA_CON_IGV ??
        topItem.PRECIO_LISTA ??
        0
      );
      const unitPrice = promoPrice > 0
        ? promoPrice
        : (catalogFinalPrice > 0
            ? catalogFinalPrice
            : (qty > 0 && totalAmount > 0 ? (totalAmount / qty) : 0));

      return {
        ITEM_CODE: code,
        ITEM_NAME: cleanName,
        SIGLA: topItem.SIGLA || code,
        MARCA: brand,
        STOCK_DISPONIBLE: stock,
        PRECIO_LISTA: unitPrice,
        HAS_PROMO: promoPrice > 0,
        totalQty: qty,
      };
    }).filter(p => p.ITEM_CODE);

    return mapped.slice(0, itemCount);
  }, [topSelledData, itemCount, promotionsMap, promotionsSapDb]);

  const handleCopyCode = (code, e) => {
    e.stopPropagation();
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    toast({
      title: "¡Código copiado!",
      description: `Código ${code} listo para buscar en el Cotizador.`,
      status: "success",
      duration: 2500,
      isClosable: true,
      position: "bottom-right",
    });

    setTimeout(() => {
      setCopiedCode(null);
    }, 2500);
  };

  // Medallas de Ranking Visual
  const getRankBadge = (idx) => {
    if (!isAllSellers) {
      const ranks = isSeller
        ? [
            { labelDesktop: "⭐ #1 MÁS VENDIDO MES", labelMobile: "⭐ #1 MES", bg: "linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)", color: "white" },
            { labelDesktop: "🥇 #2 MÁS VENDIDO MES", labelMobile: "🥇 #2 MES", bg: "linear-gradient(135deg, #d97706 0%, #b45309 100%)", color: "white" },
            { labelDesktop: "🥈 #3 MÁS VENDIDO MES", labelMobile: "🥈 #3 MES", bg: "linear-gradient(135deg, #64748b 0%, #475569 100%)", color: "white" },
            { labelDesktop: "🥉 #4 MÁS VENDIDO MES", labelMobile: "🥉 #4 MES", bg: "linear-gradient(135deg, #b45309 0%, #78350f 100%)", color: "white" },
          ]
        : [
            { labelDesktop: "⭐ #1 DEL VENDEDOR", labelMobile: "⭐ #1 VENDEDOR", bg: "linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)", color: "white" },
            { labelDesktop: "🥇 #2 DEL VENDEDOR", labelMobile: "🥇 #2 VENDEDOR", bg: "linear-gradient(135deg, #d97706 0%, #b45309 100%)", color: "white" },
            { labelDesktop: "🥈 #3 DEL VENDEDOR", labelMobile: "🥈 #3 VENDEDOR", bg: "linear-gradient(135deg, #64748b 0%, #475569 100%)", color: "white" },
            { labelDesktop: "🥉 #4 DEL VENDEDOR", labelMobile: "🥉 #4 VENDEDOR", bg: "linear-gradient(135deg, #b45309 0%, #78350f 100%)", color: "white" },
          ];
      const rank = ranks[idx] || {
        labelDesktop: isSeller ? `#${idx + 1} MÁS VENDIDO` : `#${idx + 1} DEL VENDEDOR`,
        labelMobile: `#${idx + 1}`,
        bg: "#475569",
        color: "white",
      };
      return (
        <Badge
          style={{ background: rank.bg, color: rank.color }}
          borderRadius="full"
          px={{ base: 2, md: 2.5 }}
          py={0.5}
          fontSize={{ base: "8.5px", md: "9.5px" }}
          fontWeight="800"
        >
          <Text as="span" display={{ base: "none", md: "inline" }}>{rank.labelDesktop}</Text>
          <Text as="span" display={{ base: "inline", md: "none" }}>{rank.labelMobile}</Text>
        </Badge>
      );
    }

    const adminRanks = [
      { labelDesktop: "⭐ #1 MÁS VENDIDO EMPRESA", labelMobile: "⭐ #1 GLOBAL", bg: "linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)", color: "white" },
      { labelDesktop: "🥇 #2 MÁS VENDIDO EMPRESA", labelMobile: "🥇 #2 GLOBAL", bg: "linear-gradient(135deg, #059669 0%, #047857 100%)", color: "white" },
      { labelDesktop: "🥈 #3 MÁS VENDIDO EMPRESA", labelMobile: "🥈 #3 GLOBAL", bg: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)", color: "white" },
      { labelDesktop: "🥉 #4 MÁS VENDIDO EMPRESA", labelMobile: "🥉 #4 GLOBAL", bg: "linear-gradient(135deg, #64748b 0%, #475569 100%)", color: "white" },
    ];
    const rank = adminRanks[idx] || { labelDesktop: `#${idx + 1} MÁS VENDIDO EMPRESA`, labelMobile: `#${idx + 1}`, bg: "#475569", color: "white" };
    return (
      <Badge
        style={{ background: rank.bg, color: rank.color }}
        borderRadius="full"
        px={{ base: 2, md: 2.5 }}
        py={0.5}
        fontSize={{ base: "8.5px", md: "9.5px" }}
        fontWeight="800"
      >
        <Text as="span" display={{ base: "none", md: "inline" }}>{rank.labelDesktop}</Text>
        <Text as="span" display={{ base: "inline", md: "none" }}>{rank.labelMobile}</Text>
      </Badge>
    );
  };

  return (
    <Box
      w="full"
      h="100%"
      bg="white"
      borderRadius={{ base: "xl", md: "3xl" }}
      p={{ base: 2.5, sm: 3.5, lg: 4 }}
      boxShadow="0 10px 30px rgba(0,0,0,0.04)"
      transition="transform 0.2s, box-shadow 0.2s"
      _hover={{ boxShadow: "0 12px 35px rgba(0,0,0,0.07)" }}
      flex={1}
      display="flex"
      flexDirection="column"
      justifyContent="space-between"
      overflow="hidden"
    >
      <Box flex={1} display="flex" flexDirection="column" justify="space-between">
        {/* Header de la Tarjeta (Automático por Rol y Periodo Mensual) */}
        <Flex align="center" justify="space-between" mb={{ base: 1.5, md: 2.5 }} gap={2}>
          <HStack spacing={{ base: 1.5, sm: 2.5 }} minW={0} flex={1}>
            <Flex
              w={{ base: "26px", sm: "38px" }}
              h={{ base: "26px", sm: "38px" }}
              borderRadius="md"
              bg={iconBg}
              align="center"
              justify="center"
              color={iconColor}
              flexShrink={0}
            >
              <Icon as={FiTrendingUp} boxSize={{ base: 3, md: 4 }} />
            </Flex>
            <Box minW={0}>
              <HStack spacing={1.5} flexWrap="nowrap" align="center">
                <Text
                  fontSize={{ base: "12px", sm: "sm" }}
                  fontWeight="800"
                  color="gray.800"
                  letterSpacing="tight"
                  lineHeight="shorter"
                  whiteSpace="nowrap"
                >
                  Top Productos
                </Text>
                <Badge
                  colorScheme={isAllSellers ? "blue" : accentScheme}
                  borderRadius="full"
                  px={1.5}
                  py={0.1}
                  fontSize="8.5px"
                  fontWeight="800"
                  flexShrink={0}
                >
                  {badgeText}
                </Badge>
              </HStack>
              <Text
                fontSize="11px"
                color="gray.500"
                display={{ base: "none", lg: "block" }}
                sx={{ "@media (max-width: 991px)": { display: "none !important" } }}
                noOfLines={1}
              >
                {subtitleText}
              </Text>
            </Box>
          </HStack>

          <HStack spacing={1} flexShrink={0}>
            <Tooltip label="Actualizar precios y stock en vivo desde SAP" hasArrow fontSize="xs">
              <IconButton
                aria-label="Actualizar Top Productos"
                icon={<FiRefreshCw size={11} className={isRefreshing ? "animate-spin" : ""} />}
                size="xs"
                variant="ghost"
                colorScheme={accentScheme}
                h={{ base: "20px", md: "24px" }}
                minW={{ base: "20px", md: "24px" }}
                isLoading={isRefreshing}
                onClick={handleForceRefresh}
              />
            </Tooltip>
            <Button
              variant="ghost"
              size="xs"
              colorScheme={accentScheme}
              rightIcon={<FiArrowRight />}
              onClick={() => navigate("/productsPriceList")}
              flexShrink={0}
              px={1}
              h={{ base: "20px", md: "24px" }}
              fontSize={{ base: "10.5px", md: "11px" }}
            >
              Ver Lista
            </Button>
          </HStack>
        </Flex>

        {/* Lista de Productos Automatizada */}
        {isLoading ? (
          <VStack spacing={2} align="stretch" w="100%">
            {[...Array(itemCount)].map((_, i) => (
              <Box
                key={i}
                p={2}
                borderRadius="xl"
                border="1px solid"
                borderColor="gray.100"
                bg="white"
              >
                <Skeleton height="12px" width="80%" mb={1.5} borderRadius="md" />
                <Skeleton height="22px" width="38%" mb={1.5} borderRadius="lg" />
              </Box>
            ))}
          </VStack>
        ) : displayProducts.length > 0 ? (
          <VStack spacing={{ base: 1, md: 2 }} align="stretch" w="100%">
            {displayProducts.map((prod, idx) => {
              const itemCode = prod.ITEM_CODE || `ITEM-${idx + 1}`;
              const sigla = prod.SIGLA || itemCode;
              const fullName = prod.ITEM_NAME || "Producto sin descripción";
              const marca = prod.MARCA || "GENÉRICO";
              const stockQty = Number(prod.STOCK_DISPONIBLE ?? 0);
              const priceVal = Number(prod.PRECIO_LISTA ?? 0);

              const searchCode = sigla || itemCode;
              const isCopied = copiedCode === searchCode;

              return (
                <Box
                  key={`${itemCode}-${idx}`}
                  py={{ base: 1, md: 1.5 }}
                  px={{ base: 2, md: 2.5 }}
                  borderRadius={{ base: "lg", md: "xl" }}
                  bg="gray.50"
                  border="1px solid"
                  borderColor="gray.100"
                  transition="all 0.2s"
                  _hover={{ bg: "white", boxShadow: "0 4px 14px rgba(0,0,0,0.05)", borderColor: hoverBorderColor }}
                >
                  <Flex direction="column" gap={{ base: 0.5, md: 1.5 }} w="100%">
                    {/* Fila 1: Medalla + Marca + Precio a la derecha */}
                    <Flex align="center" justify="space-between" gap={1.5} w="100%">
                      <HStack spacing={1.5} minW={0} flexWrap="nowrap">
                        {getRankBadge(idx)}
                        {marca && (
                          <Badge colorScheme="blue" variant="subtle" borderRadius="md" px={1.5} py={0.1} fontSize="8.5px" flexShrink={0}>
                            {marca}
                          </Badge>
                        )}
                        {prod.HAS_PROMO && (
                          <Badge bg="yellow.400" color="yellow.950" borderRadius="md" px={1} py={0.1} fontSize="8px" fontWeight="900" flexShrink={0}>
                            PROMO
                          </Badge>
                        )}
                      </HStack>

                      {/* Precio destacado en dólares */}
                      <Text
                        color="gray.850"
                        fontWeight="900"
                        fontSize={{ base: "12.5px", md: "sm" }}
                        flexShrink={0}
                      >
                        $ {priceVal.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </Text>
                    </Flex>

                    {/* Fila 2: Nombre Completo con 100% de ancho (sin truncamiento prematuro) */}
                    <Text
                      fontWeight="800"
                      fontSize={{ base: "10.5px", md: "xs" }}
                      color="gray.850"
                      lineHeight="shorter"
                      noOfLines={1}
                      title={fullName}
                    >
                      {fullName}
                    </Text>

                    {/* Fila 3: Stock Disponible (izq) + Chip Copiar Código (der) */}
                    <Flex align="center" justify="space-between" gap={1.5} w="100%">
                      <HStack spacing={1} flexShrink={0}>
                        <Text color="gray.500" fontWeight="medium" fontSize={{ base: "9px", md: "xs" }}>
                          Stock:
                        </Text>
                        <Badge
                          colorScheme={stockQty > 20 ? "green" : stockQty > 0 ? "orange" : "red"}
                          variant="solid"
                          borderRadius="full"
                          px={1.5}
                          py={0.1}
                          fontSize={{ base: "8.5px", md: "9.5px" }}
                          fontWeight="700"
                        >
                          {stockQty.toLocaleString("es-PE")} unid.
                        </Badge>
                      </HStack>

                      <Button
                        size="xs"
                        variant="subtle"
                        colorScheme={isCopied ? "green" : "gray"}
                        bg={isCopied ? "green.100" : "white"}
                        border="1px solid"
                        borderColor={isCopied ? "green.300" : "gray.200"}
                        color={isCopied ? "green.800" : "gray.700"}
                        borderRadius="md"
                        fontWeight="700"
                        fontSize="9px"
                        px={1.5}
                        py={0}
                        minH="0"
                        h={{ base: "18px", md: "20px" }}
                        leftIcon={<Icon as={isCopied ? FiCheck : FiCopy} color={isCopied ? "green.600" : "gray.500"} boxSize={2.5} />}
                        onClick={(e) => handleCopyCode(searchCode, e)}
                        _hover={{ bg: isCopied ? "green.200" : "gray.100" }}
                        flexShrink={0}
                      >
                        <Text as="span" display={{ base: "none", md: "inline" }}>Código: </Text>
                        {searchCode}
                      </Button>
                    </Flex>
                  </Flex>
                </Box>
              );
            })}
          </VStack>
        ) : (
          <Flex
            direction="column"
            align="center"
            justify="center"
            py={5}
            px={4}
            bg="gray.50"
            borderRadius="2xl"
            textAlign="center"
          >
            <Icon as={FiPackage} boxSize={7} color="gray.400" mb={2} />
            <Text fontSize="xs" color="gray.700" fontWeight="bold">
              {effectiveSlpCode
                ? `Sin ventas de productos registradas para ${sellerName || "este vendedor"} en ${monthName} ${effectiveYear}.`
                : `Sin ventas de productos registradas en ${monthName} ${effectiveYear}.`}
            </Text>
          </Flex>
        )}
      </Box>

      {/* Footer de la Tarjeta */}
      <Box pt={{ base: 1.5, md: 3 }} mt="auto" borderTop="1px solid" borderColor="gray.100">
        <Button
          size="xs"
          variant="ghost"
          colorScheme={accentScheme}
          rightIcon={<FiArrowRight />}
          onClick={() => navigate("/productsPriceList")}
          w="100%"
          h={{ base: "22px", md: "28px" }}
          fontSize={{ base: "10px", md: "xs" }}
          fontWeight="700"
        >
          Ver catálogo completo de productos
        </Button>
      </Box>
    </Box>
  );
}
