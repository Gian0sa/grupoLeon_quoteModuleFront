import React, { useState, useEffect } from "react";
import {
  Box, Table, Thead, Tbody, Tr, Th, Td, TableContainer,
  IconButton, Input, Text, Button, Select,
  HStack, Badge, Flex, VStack, Divider, Grid, Switch, Spinner, useToast
} from "@chakra-ui/react";
import { Trash2, Package, Sparkles, Flame, Building2, Star, RefreshCw, AlertTriangle, ArrowLeftRight } from "lucide-react";
import ItemAutocomplete from "./ItemAutocomplete";
import { DiscountPopoverModal } from "./DiscountPopoverModal";
import { ClientSpecialPricesModal } from "./ClientSpecialPricesModal";
import { TaxOnlyConfirmModal } from "./TaxOnlyConfirmModal";
import { KodoAlternativesModal } from "../../products/components/KodoAlternativesModal";
import { buildQuoteItemFromSapMatch } from "../../catalog/services/kodoBridgeServices";
import PackagingHelper from "./PackagingHelper";
import { useIsAdmin } from "../../../shared/utils/permissions";
import { useAuthStore } from "../../../features/auth/stores/useAuthStore";
import { useQuoteStore } from "../stores/quoteStore";
import { formatThousands, isItemTaxOnly } from "../../../shared/utils/quoteCalculator";
import { useGetPromotions, useClientSpecialPrices } from "../hooks/queries/quotesQueries";
import { isSpecialAgreementItem, resolveSpecialDiscountPct, resolveLiveSapPromo } from "../utils/discountBreakdown";

const money = (val, currency = "USD") => {
  const num = Number(val || 0);
  const isSol = currency === "PEN" || currency === "SOL";
  return num.toLocaleString(isSol ? "es-PE" : "en-US", {
    style: "currency",
    currency: isSol ? "PEN" : "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const isItemOutOfStock = (item) => Boolean(
  item && (
    item.isAgotado === true ||
    (item.stockChecked && typeof item.stock === "number" && item.stock <= 0) ||
    (item.stock !== undefined && item.stock !== null && Number(item.stock) === 0)
  )
);
const isQtyExceedingStock = (item, qty) => Boolean(item && item.stockChecked && typeof item.stock === "number" && item.stock > 0 && Number(qty) > item.stock);

const computeGridDisplayFlags = ({
  isOutOfStock,
  isTaxOnly,
  isSpecial,
  hasPromo,
  sapDisc,
  totalDisc,
  addDisc,
  price,
  qty,
  unitPriceConIGV,
  rateMultiplier,
}) => {
  const isSoldAboveRegular = !isOutOfStock && !isTaxOnly && !isSpecial && sapDisc > 0 && totalDisc < sapDisc - 0.01;
  const displayAddDisc = isSoldAboveRegular ? Number((totalDisc - sapDisc).toFixed(2)) : addDisc;
  const showPromoBanner = Boolean(!isOutOfStock && !isSpecial && hasPromo && !isSoldAboveRegular);
  const regularPriceConIGV = Number((price * (1 - sapDisc / 100) * 1.18 * rateMultiplier).toFixed(2));
  const displayMarginGainConIGV = isSoldAboveRegular
    ? Math.max(0, Number((((unitPriceConIGV * rateMultiplier) - regularPriceConIGV) * qty).toFixed(2)))
    : 0;
  return {
    isSoldAboveRegular,
    displayAddDisc,
    showPromoBanner,
    regularPriceConIGV,
    displayMarginGainConIGV,
  };
};

export default function SapItemGrid({
  client,
  products = [],
  onAddProduct,
  onRemoveProduct,
  onUpdateProduct,
  currency = "USD",
  exchangeRate = 3.43,
  whsCode = "014",
  isReadOnly = false
}) {
  const [selectedDiscountItem, setSelectedDiscountItem] = useState(null);
  const [isDiscountModalOpen, setIsDiscountModalOpen] = useState(false);
  const [isSpecialPricesModalOpen, setIsSpecialPricesModalOpen] = useState(false);
  const [showTaxOnlyControls, setShowTaxOnlyControls] = useState(false);
  const [isTaxOnlyConfirmOpen, setIsTaxOnlyConfirmOpen] = useState(false);
  const [alternativesTarget, setAlternativesTarget] = useState(null);
  const toast = useToast();

  const handleReplaceOutOfStockItem = (sapMatch, kodoAlt) => {
    if (!alternativesTarget || !sapMatch) return;
    const requestedQty = Math.max(1, Number(alternativesTarget.quantity) || 1);
    const replacementItem = buildQuoteItemFromSapMatch(sapMatch, requestedQty, kodoAlt);
    if (!replacementItem) return;

    if (typeof onRemoveProduct === "function") {
      onRemoveProduct(alternativesTarget.id);
    }
    if (typeof onAddProduct === "function") {
      onAddProduct(replacementItem);
    }
    toast({
      title: "Artículo sustituido por equivalente con stock",
      description: `${replacementItem.sigla || replacementItem.code} • ${replacementItem.stock} UND disponibles (Cant: ${requestedQty})`,
      status: "success",
      duration: 3500,
      isClosable: true,
      position: "top-right",
    });
    setAlternativesTarget(null);
  };

  const isAdmin = useIsAdmin();
  const { role: authRole } = useAuthStore();
  const roleUpper = String(authRole || localStorage.getItem("role") || "").toUpperCase();
  const canToggleTaxOnly =
    roleUpper === "ADMIN" ||
    roleUpper === "ADMINISTRADOR" ||
    roleUpper.startsWith("ADMIN") ||
    roleUpper === "FACTURACION" ||
    isAdmin;
  const hasAnyTaxOnlyItem = Array.isArray(products) && products.some((p) => isItemTaxOnly(p));
  const isTaxOnlyModeVisible = Boolean(canToggleTaxOnly && (showTaxOnlyControls || hasAnyTaxOnlyItem));
  const { promotionsMap = {}, promotionsSapDb = null } = useGetPromotions();

  const clientCardCode = client?.CardCode || client?.cardCode || client?.sapCode || "";
  const {
    specialPricesList = [],
    specialPricesMap = {},
    specialPricesCount = 0,
    isLoading: isLoadingSpecialPrices,
    error: specialPricesError,
    refetch: refetchSpecialPrices,
  } = useClientSpecialPrices(clientCardCode);
  const isSyncingClientSpecialPrices = Boolean(clientCardCode && isLoadingSpecialPrices);

  // Si el mapa de Convenios llega después de haber agregado artículos (o al cargar borrador),
  // reconciliar de forma ATÓMICA en un solo paso todos los ítems de convenio del cliente.
  useEffect(() => {
    if (isReadOnly || !products || products.length === 0 || !specialPricesMap) return;
    if (Object.keys(specialPricesMap).length === 0) return;

    let hasAnyChange = false;
    const nextProducts = products.map((p) => {
      if (!p || (!p.isSpecialPrice && p.customPriceConIGV)) {
        return p;
      }
      const code = String(p.code || p.productCode || p.itemCode || p.id || "").trim();
      if (!code) return p;
      const sp = specialPricesMap[code] || specialPricesMap[code.toUpperCase()];
      if (!sp) return p;

      const spDisc = Number(sp.discountPercent || 0);
      const spPrice = Number(sp.specialPrice || 0);
      const spPriceConIGV = Number(sp.specialPriceConIGV || 0);
      const listPrice = Number(sp.listPrice || p.price || p.unitPrice || 0);
      const targetListPrice = listPrice > 0 ? listPrice : Number(p.price || 0);
      const rawBaseList = sp.baseListDiscount ?? p.baseListDiscount ?? p.discount ?? null;
      const parsedBaseList =
        rawBaseList !== undefined && rawBaseList !== null && rawBaseList !== "" && !isNaN(Number(rawBaseList))
          ? Number(rawBaseList)
          : null;
      const clampedLineDiscount = Math.min(0, Number(p.lineDiscount || 0));
      const existingCustom = p.customPriceConIGV && Number(p.customPriceConIGV) > 0 ? Number(p.customPriceConIGV) : null;
      const shouldKeepCustom = existingCustom !== null && existingCustom >= spPriceConIGV - 0.02;

      const needsSync =
        !p.isSpecialPrice ||
        p.campaignName !== "Convenio Cliente" ||
        Math.abs(Number(p.price ?? 0) - targetListPrice) > 0.0001 ||
        Math.abs(Number(p.unitPrice ?? 0) - targetListPrice) > 0.0001 ||
        Math.abs(Number(p.discount ?? 0) - spDisc) > 0.001 ||
        Math.abs(Number(p.sapDiscount ?? 0) - spDisc) > 0.001 ||
        Math.abs(Number(p.specialDiscount ?? 0) - spDisc) > 0.001 ||
        Math.abs(Number(p.specialPrice ?? 0) - spPrice) > 0.0001 ||
        Math.abs(Number(p.specialPriceConIGV ?? 0) - spPriceConIGV) > 0.001 ||
        Number(p.baseListDiscount ?? -999) !== Number(parsedBaseList ?? -999) ||
        Number(p.lineDiscount || 0) !== clampedLineDiscount ||
        Number(p.promoDiscount || 0) !== 0 ||
        Boolean(p.promoPriceConIGV || p.U_US_PROMO) ||
        (existingCustom !== null && !shouldKeepCustom);

      if (!needsSync) return p;

      hasAnyChange = true;
      const nextProd = {
        ...p,
        isSpecialPrice: true,
        campaignName: "Convenio Cliente",
        price: targetListPrice,
        unitPrice: targetListPrice,
        discount: spDisc,
        sapDiscount: spDisc,
        specialDiscount: spDisc,
        specialPrice: spPrice,
        specialPriceNeto: spPrice,
        specialPriceConIGV: spPriceConIGV,
        baseListDiscount: parsedBaseList,
        lineDiscount: clampedLineDiscount,
        totalDiscountPct: spDisc,
        promoDiscount: 0,
        promoPrice: null,
        promoPriceNeto: null,
        promoPriceConIGV: null,
        U_US_PROMO: null,
        importe: spPrice > 0 ? spPrice : p.importe,
      };
      if (existingCustom !== null && !shouldKeepCustom) {
        nextProd.customPriceConIGV = null;
      }
      delete nextProd.totalPrice;
      delete nextProd.lineTotal;
      delete nextProd.discountedUnitPrice;
      delete nextProd.unitPriceConIGV;
      delete nextProd.PriceAfterVAT;
      delete nextProd.lineTotalConIGV;
      delete nextProd.taxTotal;
      delete nextProd.referentialNetTotal;
      return nextProd;
    });

    if (hasAnyChange) {
      const storeSetter = useQuoteStore.getState?.()?.setProducts;
      if (typeof storeSetter === "function") {
        storeSetter(nextProducts);
      } else if (typeof onUpdateProduct === "function") {
        nextProducts.forEach((np, idx) => {
          if (np !== products[idx]) {
            onUpdateProduct(np.id, np);
          }
        });
      }
    }
  }, [specialPricesMap, products, isReadOnly, onUpdateProduct]);

  const inStockProducts = products.filter((p) => !isItemOutOfStock(p));
  const outOfStockProducts = products.filter(isItemOutOfStock);

  const isSol = currency === "SOL" || currency === "PEN";
  const rateMultiplier = isSol ? Number(exchangeRate || 3.43) : 1;

  const handleOpenDiscountModal = (item) => {
    if (!item) return;
    const itemCode = item.code || item.productCode || item.itemCode || item.id;
    const sp = specialPricesMap[itemCode] || null;
    const enriched = sp ? {
      ...item,
      isSpecialPrice: true,
      specialDiscount: Number(sp.discountPercent ?? item.specialDiscount ?? 0),
      specialPrice: Number(sp.specialPrice ?? item.specialPrice ?? 0),
      specialPriceConIGV: Number(sp.specialPriceConIGV ?? item.specialPriceConIGV ?? 0),
      specialPriceNeto: Number(sp.specialPrice ?? item.specialPrice ?? 0),
      campaignName: "Convenio Cliente",
    } : item;
    setSelectedDiscountItem(enriched);
    setIsDiscountModalOpen(true);
  };

  const handleApplyDiscountFromModal = (itemId, newLineDiscount, customPriceConIGV) => {
    onUpdateProduct(itemId, { 
      lineDiscount: Number(Number(newLineDiscount || 0).toFixed(4)),
      customPriceConIGV: customPriceConIGV !== undefined ? customPriceConIGV : null,
    });
  };

  const handleItemSelect = (selectedItem) => {
    if (isReadOnly || !selectedItem) return;
    const itemId = selectedItem.id || selectedItem.code;
    const sp = specialPricesMap[itemId] || specialPricesMap[selectedItem.code] || null;
    const isSpecial = Boolean(selectedItem.isSpecialPrice || sp);

    const rawPrice = isSpecial && sp?.listPrice
      ? Number(sp.listPrice)
      : Number(selectedItem.price || selectedItem.importe || selectedItem.Price || 0);
    const hasSapPrice = rawPrice > 0;
    const effectivePrice = rawPrice;

    const promoInfo = isSpecial
      ? null
      : resolveLiveSapPromo(
          {
            ...selectedItem,
            ITEM_CODE: itemId,
            PRECIO_LISTA: effectivePrice,
            DESCUENTO_PCT: selectedItem.discount || 0,
            SAP_COMPANYDB: selectedItem.sapCompanyDb || selectedItem.raw?.SAP_COMPANYDB || null,
          },
          promotionsMap,
          promotionsSapDb
        );
    const promoDiscount = isSpecial ? 0 : Number(promoInfo?.discountPct || 0);
    const promoPrice = isSpecial ? null : (promoInfo?.promoPrice || promoInfo?.promoPriceNeto || null);
    const promoPriceConIGV = isSpecial ? null : (promoInfo?.promoPriceConIGV || promoInfo?.U_US_PROMO || (promoPrice ? Number((promoPrice * 1.18).toFixed(2)) : null));
    const campaignName = isSpecial
      ? "Convenio Cliente"
      : (selectedItem.campaignName || promoInfo?.campaignName || (promoDiscount > 0 || promoPriceConIGV > 0 ? "Oferta del Mes" : undefined));

    const specialDiscount = isSpecial ? Number(sp?.discountPercent ?? selectedItem.specialDiscount ?? selectedItem.discount ?? 0) : 0;
    const specialPrice = isSpecial ? Number(sp?.specialPrice ?? selectedItem.specialPrice ?? 0) : null;
    const specialPriceConIGV = isSpecial ? Number(sp?.specialPriceConIGV ?? selectedItem.specialPriceConIGV ?? 0) : null;
    const rawBaseListDiscount = isSpecial
      ? (sp?.baseListDiscount ?? selectedItem.baseListDiscount ?? null)
      : Number(selectedItem.discount || 0);
    const baseListDiscount =
      rawBaseListDiscount !== undefined &&
      rawBaseListDiscount !== null &&
      rawBaseListDiscount !== "" &&
      !isNaN(Number(rawBaseListDiscount))
        ? Number(rawBaseListDiscount)
        : null;

    const isOutOfStockNew = Boolean(
      selectedItem.isAgotado ||
      (selectedItem.stockChecked && typeof selectedItem.stock === "number" && selectedItem.stock <= 0) ||
      (selectedItem.stock !== undefined && selectedItem.stock !== null && Number(selectedItem.stock) === 0)
    );
    const shouldAutoMarkTaxOnly = Boolean(
      !isOutOfStockNew &&
      showTaxOnlyControls &&
      (inStockProducts.length === 0 || inStockProducts.every((p) => isItemTaxOnly(p)))
    );

    onAddProduct({
      id: itemId,
      code: itemId,
      name: isSpecial && sp?.itemName ? sp.itemName : selectedItem.name,
      quantity: 1,
      price: effectivePrice,
      unitPrice: effectivePrice,
      isTestFallback: !hasSapPrice,
      isPriceFromSap: hasSapPrice,
      discount: isSpecial ? specialDiscount : (selectedItem.discount || 0),
      sapDiscount: isSpecial ? specialDiscount : (selectedItem.sapDiscount ?? selectedItem.discount ?? 0),
      baseListDiscount,
      promoDiscount: isSpecial ? 0 : promoDiscount,
      promoPrice: isSpecial ? null : promoPrice,
      promoPriceConIGV: isSpecial ? null : promoPriceConIGV,
      promoPriceNeto: isSpecial ? null : promoPrice,
      totalDiscountPct: isSpecial ? specialDiscount : (promoInfo?.totalDiscountPct || selectedItem.totalDiscountPct || 0),
      U_US_PROMO: isSpecial ? null : (promoPriceConIGV || promoPrice),
      promoChecked: isSpecial ? false : Boolean(selectedItem.promoChecked),
      sapCompanyDb: selectedItem.sapCompanyDb || selectedItem.raw?.SAP_COMPANYDB || null,
      campaignName,
      isSpecialPrice: isSpecial,
      specialDiscount,
      specialPrice,
      specialPriceNeto: specialPrice,
      specialPriceConIGV,
      whsCode: whsCode || "014",
      taxCode: "I18",
      ...(shouldAutoMarkTaxOnly ? { isTaxOnly: true, taxOnly: true, TaxOnly: "tYES" } : {}),
      stock: selectedItem.stock ?? (isSpecial && sp?.stock !== undefined ? Number(sp.stock) : null),
      stockChecked: selectedItem.stockChecked ?? (selectedItem.stock !== null && selectedItem.stock !== undefined),
      isAgotado: selectedItem.isAgotado || false,
      marca: selectedItem.marca || "",
      sigla: selectedItem.sigla || sp?.sigla || "",
      importe: effectivePrice,
    });
  };

  const handleAddFromSpecialModal = (sp) => {
    const rawBaseList = sp.baseListDiscount;
    const baseListDiscount =
      rawBaseList !== undefined && rawBaseList !== null && rawBaseList !== "" && !isNaN(Number(rawBaseList))
        ? Number(rawBaseList)
        : null;

    handleItemSelect({
      id: sp.itemCode,
      code: sp.itemCode,
      name: sp.itemName,
      sigla: sp.sigla,
      price: Number(sp.listPrice || 0),
      importe: Number(sp.specialPrice || 0),
      discount: Number(sp.discountPercent || 0),
      sapDiscount: Number(sp.discountPercent || 0),
      baseListDiscount,
      isSpecialPrice: true,
      specialDiscount: Number(sp.discountPercent || 0),
      specialPrice: Number(sp.specialPrice || 0),
      specialPriceNeto: Number(sp.specialPrice || 0),
      specialPriceConIGV: Number(sp.specialPriceConIGV || 0),
      stock: sp.stock !== undefined && sp.stock !== null ? Number(sp.stock) : null,
      stockChecked: sp.stock !== undefined && sp.stock !== null,
      isAgotado: sp.stock !== undefined && sp.stock !== null && Number(sp.stock) === 0,
      campaignName: "Convenio Cliente",
    });
  };

  return (
    <Box bg="white" p={{ base: 2, sm: 3, md: 4 }} borderRadius="2xl" border="1px solid" borderColor="gray.200" boxShadow="sm">
      {isReadOnly ? (
        <Box mb={4} p={3.5} bg="#f8fafc" borderRadius="xl" border="1px solid" borderColor="gray.200">
          <HStack justify="space-between">
            <HStack spacing={2}>
              <Package className="w-4 h-4 text-emerald-800" />
              <HStack spacing={2}>
                <Text fontSize="xs" fontWeight="800" color="gray.800" textTransform="uppercase">
                  📦 Artículos Cotizados con Stock ({inStockProducts.length})
                </Text>
                {outOfStockProducts.length > 0 && (
                  <Badge colorScheme="red" fontSize="10px" px={2} py={0.5} borderRadius="md" fontWeight="800">
                    ⚠️ {outOfStockProducts.length} en Back Order (ver abajo)
                  </Badge>
                )}
              </HStack>
            </HStack>
            <Badge colorScheme="gray" fontSize="10px" px={2.5} py={0.5} borderRadius="md" fontWeight="800">
              🔒 Grilla Bloqueada (Solo Lectura)
            </Badge>
          </HStack>
        </Box>
      ) : !client ? (
        <Box
          mb={4}
          p={4}
          bg="orange.50"
          border="1px solid"
          borderColor="orange.200"
          borderRadius="xl"
          textAlign="center"
          boxShadow="xs"
        >
          <Text fontSize="xs" fontWeight="900" color="orange.800" textTransform="uppercase" letterSpacing="wider" mb={1}>
            ⚠️ Cotización Bloqueada
          </Text>
          <Text fontSize="xs" fontWeight="700" color="gray.700">
            Por favor, seleccione un cliente en el panel superior para poder buscar y agregar artículos.
          </Text>
        </Box>
      ) : (
        <>
          {specialPricesCount > 0 && (
            <Box
              mb={3.5}
              p={3}
              bgGradient="linear(to-r, teal.50, emerald.50)"
              borderRadius="xl"
              border="1.5px solid"
              borderColor="teal.300"
              boxShadow="xs"
            >
              <Flex
                direction={{ base: "column", sm: "row" }}
                align={{ base: "flex-start", sm: "center" }}
                justify="space-between"
                gap={2.5}
              >
                <HStack spacing={2.5}>
                  <Flex
                    w="34px"
                    h="34px"
                    align="center"
                    justify="center"
                    borderRadius="lg"
                    bg="teal.600"
                    color="yellow.300"
                    flexShrink={0}
                    boxShadow="xs"
                  >
                    <Star size={18} fill="currentColor" />
                  </Flex>
                  <Box>
                    <HStack spacing={2} wrap="wrap">
                      <Text fontSize="xs" fontWeight="900" color="teal.950">
                        Precios Especiales de Convenio Disponibles
                      </Text>
                      <Badge
                        bg="teal.700"
                        color="white"
                        fontSize="10px"
                        fontWeight="900"
                        px={2}
                        py={0.2}
                        borderRadius="full"
                      >
                        ⭐ {specialPricesCount} {specialPricesCount === 1 ? "artículo" : "artículos"}
                      </Badge>
                    </HStack>
                    <Text fontSize="11px" color="teal.800" fontWeight="600">
                      Este cliente cuenta con {specialPricesCount} productos con Precios Especiales de Convenio (tabla OSPP SAP).
                    </Text>
                  </Box>
                </HStack>
                <Button
                  size="xs"
                  h="32px"
                  px={3.5}
                  bg="teal.700"
                  _hover={{ bg: "teal.800" }}
                  _active={{ bg: "teal.900" }}
                  color="white"
                  fontWeight="800"
                  fontSize="xs"
                  borderRadius="lg"
                  leftIcon={<Building2 size={14} />}
                  onClick={() => setIsSpecialPricesModalOpen(true)}
                  flexShrink={0}
                >
                  Ver Catálogo de Convenio
                </Button>
              </Flex>
            </Box>
          )}

          <Box mb={4} p={{ base: 2.5, md: 3.5 }} bg="white" borderRadius="xl" border="1px solid" borderColor="gray.200" boxShadow="xs">
            <Flex align="center" justify="space-between" gap={2} mb={2} wrap="wrap">
              <Flex align="center" gap={1.5}>
                <Package className="w-4 h-4 text-emerald-800" />
                <Text fontSize="xs" fontWeight="800" color="#166534" textTransform="uppercase" letterSpacing="wider">
                  Buscar Artículo
                </Text>
              </Flex>
              {canToggleTaxOnly && (
                <Flex align="center" gap={2} wrap="wrap">
                  {isTaxOnlyModeVisible && inStockProducts.length > 0 && inStockProducts.some((p) => !isItemTaxOnly(p)) && (
                    <Button
                      size="xs"
                      h="26px"
                      px={2.5}
                      colorScheme="purple"
                      variant="outline"
                      fontSize="10.5px"
                      fontWeight="800"
                      borderRadius="lg"
                      onClick={() => {
                        if (typeof onUpdateProduct === "function") {
                          inStockProducts.forEach((p) => {
                            if (!isItemTaxOnly(p)) {
                              onUpdateProduct(p.id, { isTaxOnly: true, taxOnly: true, TaxOnly: "tYES", taxCode: "I18" });
                            }
                          });
                        }
                      }}
                    >
                      Marcar todos gratuitos
                    </Button>
                  )}
                  <Flex
                    align="center"
                    gap={2}
                    px={2.5}
                    py={1}
                    borderRadius="lg"
                    bg={isTaxOnlyModeVisible ? "orange.50" : "gray.50"}
                    border="1px solid"
                    borderColor={isTaxOnlyModeVisible ? "orange.300" : "gray.200"}
                  >
                    <Switch
                      size="sm"
                      colorScheme="orange"
                      isChecked={isTaxOnlyModeVisible}
                      onChange={(e) => {
                        const next = e.target.checked;
                        if (next) {
                          setIsTaxOnlyConfirmOpen(true);
                        } else {
                          setShowTaxOnlyControls(false);
                          if (hasAnyTaxOnlyItem && typeof onUpdateProduct === "function") {
                            products.forEach((p) => {
                              if (isItemTaxOnly(p)) {
                                onUpdateProduct(p.id, { isTaxOnly: false, taxOnly: false, TaxOnly: "tNO", taxCode: "I18" });
                              }
                            });
                          }
                        }
                      }}
                    />
                    <Text fontSize="11px" fontWeight="800" color={isTaxOnlyModeVisible ? "orange.700" : "gray.700"} whiteSpace="nowrap">
                      ⚠️ Transferencia Gratuita
                    </Text>
                  </Flex>
                </Flex>
              )}
            </Flex>
            {isSyncingClientSpecialPrices && (
              <Flex
                align="center"
                gap={2}
                mb={2.5}
                px={3}
                py={2}
                bg="teal.50"
                border="1px solid"
                borderColor="teal.200"
                borderRadius="lg"
              >
                <Spinner size="xs" color="teal.600" thickness="2px" />
                <Text fontSize="11.5px" fontWeight="700" color="teal.800">
                  Sincronizando descuentos y convenios SAP (OSPP) del cliente...
                </Text>
              </Flex>
            )}
            {Boolean(clientCardCode && specialPricesError && !isLoadingSpecialPrices) && (
              <Flex
                align="center"
                justify="space-between"
                wrap="wrap"
                gap={2}
                mb={2.5}
                px={3}
                py={2}
                bg="orange.50"
                border="1px solid"
                borderColor="orange.300"
                borderRadius="lg"
              >
                <HStack spacing={2}>
                  <AlertTriangle size={15} color="#c2410c" />
                  <Text fontSize="11.5px" fontWeight="700" color="orange.900">
                    No se pudieron verificar los precios de convenio SAP del cliente.
                  </Text>
                </HStack>
                <Button
                  size="xs"
                  h="26px"
                  px={2.5}
                  colorScheme="orange"
                  onClick={() => refetchSpecialPrices()}
                  leftIcon={<RefreshCw size={12} />}
                >
                  Reintentar
                </Button>
              </Flex>
            )}
            <ItemAutocomplete 
              onSelect={handleItemSelect} 
              isDisabled={isReadOnly || isSyncingClientSpecialPrices}
              placeholder={
                isSyncingClientSpecialPrices
                  ? "Verificando descuentos especiales SAP del cliente..."
                  : "Escribe código o nombre del Artículo"
              }
              specialPricesMap={specialPricesMap}
            />
          </Box>
        </>
      )}

      <VStack display={{ base: "flex", md: "none" }} spacing={3} align="stretch">
        {inStockProducts.length === 0 ? (
          <VStack py={8} spacing={2} color="gray.500" bg="gray.50" borderRadius="lg" border="1px dashed" borderColor="gray.300">
            <Package className="w-8 h-8 opacity-40 text-gray-400" />
            <Text fontSize="xs" fontWeight="700">No hay artículos con stock disponibles en el listado</Text>
            <Text fontSize="10px" color="gray.400">
              {outOfStockProducts.length > 0
                ? "Los artículos sin stock se muestran abajo en Demanda Back Order."
                : "Busca artículos en la barra superior para agregarlos"}
            </Text>
          </VStack>
        ) : (
          inStockProducts.map((item, index) => {
            const isOutOfStock = isItemOutOfStock(item);
            const qty = Number(item.quantity || 1);
            const itemCode = item.code || item.productCode || item.itemCode || item.id || "";
            const spItem = specialPricesMap[itemCode] || null;
            const isSpecial = !isOutOfStock && isSpecialAgreementItem(item, spItem);
            const specialDisc = isSpecial ? resolveSpecialDiscountPct(item, spItem) : 0;
            const targetSpecialPrice = isSpecial ? Number(item.specialPrice ?? spItem?.specialPrice ?? 0) : 0;

            const rawPrice = isSpecial && spItem?.listPrice && Number(item.price ?? item.unitPrice ?? 0) === 0
              ? Number(spItem.listPrice)
              : Number(item.price ?? item.unitPrice ?? 0);
            const price = isOutOfStock ? 0 : rawPrice;

            // Respetar precio de lista y lógica inversa del IGV para artículos de convenio
            const calculatedSpecialPriceConIGV = isSpecial && price > 0 && specialDisc > 0
              ? Number((Number((price * 1.18).toFixed(2)) * (1 - specialDisc / 100)).toFixed(2))
              : null;
            const targetSpecialPriceConIGV = isSpecial
              ? (calculatedSpecialPriceConIGV || Number(item.specialPriceConIGV ?? spItem?.specialPriceConIGV ?? 0))
              : 0;
            const sapDisc = isOutOfStock ? 0 : Number(item.sapDiscount ?? item.discount ?? 0);

            const promoInfo = resolveLiveSapPromo(item, promotionsMap, promotionsSapDb);
            const promoDisc = (isOutOfStock || isSpecial) ? 0 : Number(promoInfo?.discountPct || 0);
            const targetPromoPriceConIGV = (!isOutOfStock && !isSpecial) && (
              (promoInfo?.promoPriceConIGV && Number(promoInfo.promoPriceConIGV) > 0) ? Number(promoInfo.promoPriceConIGV) :
              (promoInfo?.U_US_PROMO && Number(promoInfo.U_US_PROMO) > 0) ? Number(promoInfo.U_US_PROMO) :
              (promoInfo?.promoPrice && Number(promoInfo.promoPrice) > 0 && !promoInfo?.promoPriceNeto) ? Number((Number(promoInfo.promoPrice) * 1.18).toFixed(2)) :
              null
            );
            const targetPromoNeto = targetPromoPriceConIGV
              ? Number((targetPromoPriceConIGV / 1.18).toFixed(6))
              : ((!isOutOfStock && !isSpecial) ? (promoInfo?.promoPriceNeto && Number(promoInfo.promoPriceNeto) > 0 ? Number(promoInfo.promoPriceNeto) : null) : null);
            const hasPromoPrice = Boolean(!isOutOfStock && !isSpecial && (targetPromoNeto > 0 || targetPromoPriceConIGV > 0));
            let addDisc = isOutOfStock ? 0 : Number(Number(item.lineDiscount || 0).toFixed(2));
            const hasPromo = Boolean(hasPromoPrice || promoDisc > 0);

            const customPrice = !isOutOfStock && item.customPriceConIGV && Number(item.customPriceConIGV) > 0
              ? Number(item.customPriceConIGV)
              : null;
            let netUnitPrice;
            let unitPriceConIGV;
            let totalDisc;

            if (isSpecial && (targetSpecialPrice > 0 || targetSpecialPriceConIGV > 0 || specialDisc > 0)) {
              const baseSpecialNeto = targetSpecialPrice > 0 
                ? targetSpecialPrice 
                : (price > 0 && specialDisc > 0 ? Number((price * (1 - specialDisc / 100)).toFixed(6)) : Number((targetSpecialPriceConIGV / 1.18).toFixed(6)));
              const baseSpecialConIGV = targetSpecialPriceConIGV > 0
                ? targetSpecialPriceConIGV
                : (price > 0 && specialDisc > 0 ? Number((Number((price * 1.18).toFixed(2)) * (1 - specialDisc / 100)).toFixed(2)) : Number((baseSpecialNeto * 1.18).toFixed(2)));
              const clampedAddDisc = Math.min(0, addDisc);
              if (customPrice && customPrice >= baseSpecialConIGV - 0.02) {
                unitPriceConIGV = Number(customPrice.toFixed(2));
                netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
                totalDisc = price > 0
                  ? Math.min(specialDisc, Math.max(0, Number((((price - netUnitPrice) / price) * 100).toFixed(2))))
                  : specialDisc;
                addDisc = Number((totalDisc - specialDisc).toFixed(2));
              } else if (clampedAddDisc === 0) {
                unitPriceConIGV = Number(baseSpecialConIGV.toFixed(2));
                netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
                totalDisc = price > 0
                  ? Math.min(specialDisc, Math.max(0, Number((((price - netUnitPrice) / price) * 100).toFixed(2))))
                  : specialDisc;
              } else {
                netUnitPrice = Number((baseSpecialNeto * (1 - clampedAddDisc / 100)).toFixed(6));
                const finalNet2 = Number(netUnitPrice.toFixed(2));
                unitPriceConIGV = Number((finalNet2 + Number((finalNet2 * 0.18).toFixed(2))).toFixed(2));
                totalDisc = price > 0
                  ? Math.min(specialDisc, Math.max(0, Number((((price - netUnitPrice) / price) * 100).toFixed(2))))
                  : specialDisc;
              }
            } else if (customPrice) {
              unitPriceConIGV = Number(customPrice.toFixed(2));
              netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
              totalDisc = price > 0 ? Math.min(100, Math.max(0, Number((((price - netUnitPrice) / price) * 100).toFixed(2)))) : 0;
            } else if (hasPromoPrice && targetPromoNeto > 0) {
              if (targetPromoPriceConIGV > 0 && addDisc === 0) {
                // U_US_PROMO = precio final con IGV: se muestra exacto (es lo que se envía a SAP)
                unitPriceConIGV = Number(Number(targetPromoPriceConIGV).toFixed(2));
                netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
              } else {
                netUnitPrice = Number((targetPromoNeto * (1 - addDisc / 100)).toFixed(6));
                const finalNet2 = Number(netUnitPrice.toFixed(2));
                unitPriceConIGV = Number((finalNet2 + Number((finalNet2 * 0.18).toFixed(2))).toFixed(2));
              }
              totalDisc = price > 0
                ? Math.min(100, Math.max(0, Number((((price - netUnitPrice) / price) * 100).toFixed(2))))
                : Number(item.totalDiscountPct || promoInfo?.totalDiscountPct || (sapDisc + promoDisc));
            } else {
              const maxAllowedCeiling = isSpecial
                ? Math.max(specialDisc, 55.0)
                : (hasPromo 
                    ? Math.max(80.0, Number((sapDisc + promoDisc).toFixed(2))) 
                    : Math.max(55.0, sapDisc));
              const effectiveBaseDisc = isSpecial ? specialDisc : (sapDisc + promoDisc);
              const effectiveAddDisc = isSpecial ? Math.min(0, addDisc) : addDisc;
              totalDisc = isOutOfStock ? 0 : Math.min(maxAllowedCeiling, Math.max(0, effectiveBaseDisc + effectiveAddDisc));
              netUnitPrice = Number((price * (1 - totalDisc / 100)).toFixed(6));
              const finalNet2 = Number(netUnitPrice.toFixed(2));
              unitPriceConIGV = Number((finalNet2 + Number((finalNet2 * 0.18).toFixed(2))).toFixed(2));
            }
            const isTaxOnly = !isOutOfStock && isItemTaxOnly(item);
            const finalUnitPrice = Number(netUnitPrice.toFixed(2));
            const isDirectConIGV = Boolean(customPrice || (isSpecial && targetSpecialPriceConIGV > 0 && addDisc <= 0) || (!customPrice && hasPromoPrice && targetPromoNeto > 0 && targetPromoPriceConIGV > 0));
            const lineTotal = Number((qty * (isDirectConIGV ? netUnitPrice : finalUnitPrice)).toFixed(2));
            const lineTax = (isDirectConIGV && !isTaxOnly)
              ? Number((unitPriceConIGV * qty - lineTotal).toFixed(2))
              : Number((lineTotal * 0.18).toFixed(2));
            const lineTotalConIGV = isTaxOnly
              ? lineTax
              : (isDirectConIGV
                  ? Number((unitPriceConIGV * qty).toFixed(2))
                  : Number((lineTotal + lineTax).toFixed(2)));
            const lineSavings = (isOutOfStock || isTaxOnly) ? 0 : Math.max(0, (qty * price) - lineTotal);
            const hasAnyDiscount = !isOutOfStock && totalDisc > 0;
            const itemName = item.name || item.productName || item.description || item.ItemName || item.ItemDescription || "Artículo General";
            const isVolume = !isOutOfStock && !isTaxOnly && qty > 100 && totalDisc > 55;

            const displayPrice = Number((price * rateMultiplier).toFixed(2));
            const displayUnitPriceConIGV = Number((unitPriceConIGV * rateMultiplier).toFixed(2));
            const displayFinalUnitPrice = Number((finalUnitPrice * rateMultiplier).toFixed(2));
            const displayLineTotalConIGV = Number((lineTotalConIGV * rateMultiplier).toFixed(2));
            const displayLineRefNet = Number((lineTotal * rateMultiplier).toFixed(2));
            const displayLineSavings = Number((lineSavings * rateMultiplier).toFixed(2));
            const {
              isSoldAboveRegular,
              displayAddDisc,
              showPromoBanner,
              regularPriceConIGV,
              displayMarginGainConIGV,
            } = computeGridDisplayFlags({
              isOutOfStock,
              isTaxOnly,
              isSpecial,
              hasPromo,
              sapDisc,
              totalDisc,
              addDisc,
              price,
              qty,
              unitPriceConIGV,
              rateMultiplier,
            });

            return (
              <Box key={item.id || index} p={3.5} bg="white" borderRadius="xl" border="1px solid" borderColor={isOutOfStock ? "red.300" : isSpecial ? "teal.400" : isVolume ? "orange.300" : isSoldAboveRegular ? "emerald.400" : showPromoBanner ? "amber.300" : "gray.200"} boxShadow="xs">
                <Flex align="start" justify="space-between" gap={2} mb={2}>
                  <Box flex="1" minW={0}>
                    <Flex align="center" wrap="wrap" gap={1.5}>
                      <Text fontSize="xs" fontWeight="900" color="gray.900" lineHeight="tight" title={itemName}>
                        {itemName}
                      </Text>
                      {itemCode && (
                        <Badge colorScheme={isSpecial ? "teal" : "gray"} fontSize="0.6rem" fontWeight="700" px={1.5} py={0.2} borderRadius="sm">
                          {itemCode}
                        </Badge>
                      )}
                      {spItem?.sigla && (
                        <Badge bg="teal.50" color="teal.800" border="1px solid" borderColor="teal.200" fontSize="0.6rem" fontWeight="700" px={1.5} py={0.2} borderRadius="sm">
                          {spItem.sigla}
                        </Badge>
                      )}
                      {item.stock !== null && item.stock !== undefined && (
                        <Badge
                          bg={item.stock > 0 ? "#166534" : "#dc2626"}
                          color="white"
                          variant="solid"
                          px={2}
                          py={0.5}
                          fontSize="0.65rem"
                          fontWeight="800"
                          borderRadius="md"
                          flexShrink={0}
                        >
                          {item.stock > 0 ? `Stk: ${item.stock}` : "STK: 0 (Pendiente Importación)"}
                        </Badge>
                      )}
                    </Flex>
                    {!isOutOfStock && isSpecial && (
                      <Box w="full" bg="#f0fdf4" border="1px dashed #16a34a" p={1.5} borderRadius="md" mt={1.5}>
                        <Flex justify="space-between" align="center" wrap="wrap" gap={1}>
                          <Badge bg="emerald.600" color="white" fontSize="10px" px={1.5} py={0.2} borderRadius="md" fontWeight="900">
                            🏢 CONVENIO CLIENTE (-{totalDisc}%)
                          </Badge>
                          <Text fontSize="10px" color="gray.600">
                            P. Lista (c/IGV): <Text as="s">${formatThousands(price * 1.18 * rateMultiplier)}</Text> ➔ Convenio: <strong style={{ color: "#166534" }}>${formatThousands(displayUnitPriceConIGV)} c/IGV</strong> <Text as="span" fontSize="9px" color="gray.500">(${formatThousands(displayFinalUnitPrice)} neto)</Text>
                          </Text>
                        </Flex>
                      </Box>
                    )}
                    {isSoldAboveRegular && (
                      <Box w="full" bg="#f0fdf4" border="1px dashed #16a34a" p={1.5} borderRadius="md" mt={1.5}>
                        <Flex justify="space-between" align="center" wrap="wrap" gap={1}>
                          <Badge bg="emerald.600" color="white" fontSize="10px" px={1.5} py={0.2} borderRadius="md" fontWeight="900">
                            ✨ MAYOR MARGEN (+{Math.abs(displayAddDisc).toFixed(2)}% vs SAP)
                          </Badge>
                          <Text fontSize="10px" color="gray.600">
                            P. Reg: <Text as="s">${formatThousands(regularPriceConIGV)}</Text> ➔ Venta: <strong style={{ color: "#166534" }}>${formatThousands(displayUnitPriceConIGV)} c/IGV</strong> <Text as="span" fontSize="9px" color="gray.500">(${formatThousands(displayFinalUnitPrice)} neto)</Text>
                          </Text>
                        </Flex>
                      </Box>
                    )}
                    {showPromoBanner && (
                      <Box w="full" bg="#fffbeb" border="1px dashed #f59e0b" p={1.5} borderRadius="md" mt={1.5}>
                        <Flex justify="space-between" align="center" wrap="wrap" gap={1}>
                          <Badge bg="amber.400" color="amber.950" fontSize="10px" px={1.5} py={0.2} borderRadius="md" fontWeight="900">
                            🏷️ {(item.campaignName || promoInfo?.campaignName || "OFERTA DEL MES").toUpperCase()}: -{totalDisc}% DTO
                          </Badge>
                          <Text fontSize="10px" color="gray.600">
                            P. Reg: <Text as="s">${formatThousands((sapDisc > 0 ? (price * (1 - sapDisc / 100) * 1.18) : (price * 1.18)) * rateMultiplier)}</Text> ➔ Oferta: <strong style={{ color: "#b45309" }}>${formatThousands(displayUnitPriceConIGV)} c/IGV</strong> <Text as="span" fontSize="9px" color="gray.500">(${formatThousands(displayFinalUnitPrice)} neto)</Text>
                          </Text>
                        </Flex>
                      </Box>
                    )}
                    {!isOutOfStock && isVolume && (
                      <Badge bg="#ea580c" color="white" fontSize="10px" px={2} py={0.5} borderRadius="md" fontWeight="900" mt={1}>
                        🔥 MAYOREO ({totalDisc}%)
                      </Badge>
                    )}
                    {!isOutOfStock && isTaxOnly && (
                      <Badge bg="purple.600" color="white" fontSize="10px" px={2} py={0.5} borderRadius="md" fontWeight="900" mt={1}>
                        🎁 GRATUITA / SOLO IGV
                      </Badge>
                    )}
                    {!isOutOfStock && !isReadOnly && isTaxOnlyModeVisible && (
                      <HStack spacing={2} mt={1.5}>
                        <Switch
                          size="sm"
                          colorScheme="purple"
                          isChecked={isTaxOnly}
                          onChange={(e) => onUpdateProduct(item.id, { isTaxOnly: e.target.checked, taxOnly: e.target.checked, TaxOnly: e.target.checked ? "tYES" : "tNO", taxCode: "I18" })}
                        />
                        <Text fontSize="10px" fontWeight="700" color={isTaxOnly ? "purple.700" : "gray.600"}>
                          Gratuita / Solo IGV
                        </Text>
                      </HStack>
                    )}
                  </Box>
                  {!isReadOnly && (
                    <IconButton
                      aria-label="Eliminar"
                      icon={<Trash2 className="w-4 h-4 text-red-500" />}
                      size="xs"
                      colorScheme="red"
                      variant="ghost"
                      onClick={() => onRemoveProduct(item.id)}
                    />
                  )}
                </Flex>
                <Divider mb={2.5} borderColor="gray.100" />
                <Grid templateColumns="1fr 1.3fr 1fr" gap={2} align="center" mb={2.5}>
                  <Box>
                    <Text fontSize="0.6rem" color="gray.500" fontWeight="800" mb={0.5} textAlign="center">CANT.</Text>
                    {isReadOnly ? (
                      <Flex
                        h="32px"
                        align="center"
                        justify="center"
                        bg="gray.100"
                        borderRadius="md"
                        border="1px solid"
                        borderColor="gray.300"
                        fontWeight="800"
                        fontSize="xs"
                        color="gray.800"
                        userSelect="none"
                        cursor="not-allowed"
                        title="Artículos bloqueados en modo revisión"
                      >
                        {qty}
                      </Flex>
                    ) : (
                      <Input
                        size="xs"
                        h="32px"
                        type="text"
                        maxLength={6}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        textAlign="center"
                        fontWeight="800"
                        fontSize="xs"
                        value={item.quantity ?? ""}
                        bg={isQtyExceedingStock(item, qty) ? "orange.50" : isItemOutOfStock(item) ? "red.50" : "gray.50"}
                        color={isQtyExceedingStock(item, qty) ? "orange.800" : isItemOutOfStock(item) ? "red.600" : "inherit"}
                        borderColor="gray.300"
                        borderRadius="md"
                        px={1}
                        onFocus={(e) => e.target.select()}
                        onBlur={() => {
                          if (!item.quantity || Number(item.quantity) < 1) {
                            onUpdateProduct(item.id, { quantity: 1 });
                          }
                        }}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, "").slice(0, 6);
                          if (val === "") {
                            onUpdateProduct(item.id, { quantity: "" });
                          } else {
                            const parsed = Math.min(999999, parseInt(val, 10));
                            onUpdateProduct(item.id, { quantity: parsed > 0 ? parsed : "" });
                          }
                        }}
                      />
                    )}
                    <Flex justify="center" mt={1}>
                      <PackagingHelper
                        itemName={itemName}
                        sigla={item.sigla}
                        raw={item.raw || item}
                        currentQuantity={qty}
                        onQuantityChange={(units) => onUpdateProduct(item.id, { quantity: units })}
                        isReadOnly={isReadOnly}
                      />
                    </Flex>
                  </Box>
                  <Box>
                    <Text fontSize="0.6rem" color="gray.500" fontWeight="800" mb={0.5} textAlign="right">PRECIO (C/IGV)</Text>
                    {isOutOfStock ? (
                      <Flex justify="flex-end">
                        <Badge colorScheme="red" variant="subtle" fontSize="9px" fontWeight="800" px={1.5} py={0.5}>
                          Sin Stock
                        </Badge>
                      </Flex>
                    ) : hasAnyDiscount ? (
                      <VStack align="flex-end" spacing={0}>
                        <HStack spacing={1}>
                          <Text fontSize="9px" color="gray.400" fontWeight="600">Antes:</Text>
                          <Text as="s" fontSize="10px" color="gray.400" fontWeight="600">
                            {money(displayPrice * 1.18, currency)}
                          </Text>
                        </HStack>
                        <Text fontSize={{ base: "11px", sm: "xs" }} fontWeight="950" color="#047857" textAlign="right">
                          {money(displayUnitPriceConIGV, currency)}/u
                        </Text>
                        <Text fontSize="9px" color="gray.400" fontWeight="600">
                          Neto: {money(displayFinalUnitPrice, currency)}
                        </Text>
                      </VStack>
                    ) : (
                      <VStack align="flex-end" spacing={0}>
                        <Text fontSize={{ base: "11px", sm: "xs" }} fontWeight="800" color="gray.900" textAlign="right">
                          {money(displayUnitPriceConIGV, currency)}/u
                        </Text>
                        <Text fontSize="9px" color="gray.400" fontWeight="600">
                          Neto: {money(displayPrice, currency)}
                        </Text>
                      </VStack>
                    )}
                  </Box>
                  <Box textAlign="center">
                    <Text fontSize="0.6rem" color="gray.500" fontWeight="800" mb={0.5}>AJUSTE</Text>
                    {isOutOfStock ? (
                      <Text fontSize="xs" color="gray.400" fontWeight="700">—</Text>
                    ) : isReadOnly ? (
                      <Badge
                        fontSize="0.65rem"
                        fontWeight="800"
                        px={1.5}
                        py={0.5}
                        borderRadius="md"
                        colorScheme={isVolume ? "orange" : displayAddDisc > 0 ? "red" : displayAddDisc < 0 ? "green" : "gray"}
                        cursor="not-allowed"
                        title="Descuento bloqueado en modo revisión"
                      >
                        {displayAddDisc > 0 ? `+${displayAddDisc.toFixed(2)}%` : displayAddDisc < 0 ? `${displayAddDisc.toFixed(2)}%` : "0%"}
                      </Badge>
                    ) : (
                      <Button
                        size="xs"
                        h="auto"
                        minW="unset"
                        px={1.5}
                        py={0.5}
                        borderRadius="md"
                        fontWeight="800"
                        fontSize="0.65rem"
                        bg={isSpecial ? "teal.100" : isVolume ? "orange.100" : displayAddDisc > 0 ? "red.100" : displayAddDisc < 0 ? "green.100" : "gray.100"}
                        color={isSpecial ? "teal.900" : isVolume ? "orange.800" : displayAddDisc > 0 ? "red.800" : displayAddDisc < 0 ? "green.800" : "gray.600"}
                        _hover={{
                          bg: isSpecial ? "teal.200" : isVolume ? "orange.200" : displayAddDisc > 0 ? "red.200" : displayAddDisc < 0 ? "green.200" : "gray.200",
                        }}
                        onClick={() => handleOpenDiscountModal(item)}
                        title={isSpecial ? `Convenio Cliente (-${totalDisc}% pactado). Toca para ajustar.` : displayAddDisc > 0 ? `Se bajó de precio (+${displayAddDisc.toFixed(2)}%).` : displayAddDisc < 0 ? `Mayor margen (${displayAddDisc.toFixed(2)}%).` : "Ajuste de precio"}
                      >
                        {displayAddDisc > 0 ? `+${displayAddDisc.toFixed(2)}%` : displayAddDisc < 0 ? `${displayAddDisc.toFixed(2)}%` : "0%"}
                      </Button>
                    )}
                  </Box>
                </Grid>
                <Flex justify="space-between" align="center" bg={isOutOfStock ? "#fef2f2" : isTaxOnly ? "#faf5ff" : "#f8fafc"} p={2.5} borderRadius="lg" border="1px solid" borderColor={isOutOfStock ? "#fee2e2" : isTaxOnly ? "#d8b4fe" : "gray.100"}>
                  <Text fontSize="0.65rem" fontWeight="800" color={isOutOfStock ? "red.700" : isTaxOnly ? "purple.700" : "gray.600"}>
                    {isTaxOnly ? "COBRABLE (SOLO IGV):" : "TOTAL (C/IGV):"}
                  </Text>
                  {isOutOfStock ? (
                    <Badge colorScheme="red" variant="solid" bg="#dc2626" color="white" fontSize="10px" fontWeight="800" px={2} py={0.5} borderRadius="md">
                      Demanda Back Order
                    </Badge>
                  ) : isTaxOnly ? (
                    <VStack align="flex-end" spacing={0.5}>
                      <HStack spacing={1.5}>
                        <Text fontSize="sm" fontWeight="950" color="purple.700">{money(displayLineTotalConIGV, currency)}</Text>
                        <Text fontSize="10px" color="purple.600" fontWeight="700">(Solo IGV 18%)</Text>
                      </HStack>
                      <Text fontSize="9px" color="gray.500" fontWeight="600">
                        Base ref. {money(displayLineRefNet, currency)} ({qty} {qty === 1 ? "ud" : "uds"})
                      </Text>
                    </VStack>
                  ) : (
                    <VStack align="flex-end" spacing={0.5}>
                      <HStack spacing={1.5}>
                        <Text fontSize="sm" fontWeight="950" color="#166534">{money(displayLineTotalConIGV, currency)}</Text>
                        <Text fontSize="10px" color="gray.600" fontWeight="700">
                          ({qty > 1 ? `${qty} uds × ${money(displayUnitPriceConIGV, currency)}` : `1 ud × ${money(displayUnitPriceConIGV, currency)}`})
                        </Text>
                      </HStack>
                      {isSoldAboveRegular && displayMarginGainConIGV > 0.009 ? (
                        <Badge colorScheme="green" bg="#dcfce7" color="#166534" fontSize="9px" px={1.5} py={0.2} borderRadius="full" fontWeight="800">
                          Mayor margen +{money(displayMarginGainConIGV, currency)}
                        </Badge>
                      ) : lineSavings > 0.009 && (
                        <Badge colorScheme="red" bg="#fee2e2" color="#b91c1c" fontSize="9px" px={1.5} py={0.2} borderRadius="full" fontWeight="800">
                          Descuento {money(displayLineSavings * 1.18, currency)}
                        </Badge>
                      )}
                    </VStack>
                  )}
                </Flex>
              </Box>
            );
          })
        )}
      </VStack>

      <Box display={{ base: "none", md: "block" }}>
        <TableContainer borderRadius="xl" border="1px solid" borderColor="gray.200" boxShadow="xs">
          <Table size="sm" variant="simple">
            <Thead bg="#0f5132">
              <Tr>
                <Th color="white" py={3} fontSize="xs" fontWeight="800" textTransform="none" letterSpacing="normal">
                  Descripción del artículo
                </Th>
                <Th color="white" py={3} textAlign="center" fontSize="xs" fontWeight="800" textTransform="none" letterSpacing="normal">
                  Cantidad
                </Th>
                <Th color="white" py={3} textAlign="right" fontSize="xs" fontWeight="800" textTransform="none" letterSpacing="normal">
                  Precio unitario (c/IGV)
                </Th>
                <Th color="white" py={3} textAlign="center" fontSize="xs" fontWeight="800" textTransform="none" letterSpacing="normal">
                  Ajuste Precio
                </Th>
                <Th color="white" py={3} textAlign="right" fontSize="xs" fontWeight="800" textTransform="none" letterSpacing="normal">
                  Total doc. (c/IGV)
                </Th>
                {!isReadOnly && (
                  <Th color="white" py={3} textAlign="center" fontSize="xs" fontWeight="800" textTransform="none" letterSpacing="normal">
                    Acción
                  </Th>
                )}
              </Tr>
            </Thead>
            <Tbody>
              {inStockProducts.length === 0 ? (
                <Tr>
                  <Td colSpan={isReadOnly ? 5 : 6} textAlign="center" py={8} color="gray.500">
                    <VStack spacing={2}>
                      <Package className="w-8 h-8 opacity-40 text-gray-400" />
                      <Text fontSize="xs" fontWeight="700">No hay artículos con stock disponibles en la grilla principal</Text>
                      <Text fontSize="xs" color="gray.400">
                        {outOfStockProducts.length > 0
                          ? `Los artículos sin stock (${outOfStockProducts.length}) se encuentran en la sección inferior de Demanda Back Order.`
                          : "Busca artículos en la barra superior para agregarlos a la cotización"}
                      </Text>
                    </VStack>
                  </Td>
                </Tr>
              ) : (
                inStockProducts.map((item, index) => {
                  const isOutOfStock = isItemOutOfStock(item);
                  const qty = Number(item.quantity || 1);
                  const itemCode = item.code || item.productCode || item.itemCode || item.id || "";
                  const spItem = specialPricesMap[itemCode] || null;
                  const isSpecial = !isOutOfStock && isSpecialAgreementItem(item, spItem);
                  const specialDisc = isSpecial ? resolveSpecialDiscountPct(item, spItem) : 0;
                  const targetSpecialPrice = isSpecial ? Number(item.specialPrice ?? spItem?.specialPrice ?? 0) : 0;

                  const rawPrice = isSpecial && spItem?.listPrice && Number(item.price ?? item.unitPrice ?? 0) === 0
                    ? Number(spItem.listPrice)
                    : Number(item.price ?? item.unitPrice ?? 0);
                  const price = isOutOfStock ? 0 : rawPrice;

                  // Respetar precio de lista y lógica inversa del IGV para artículos de convenio
                  const calculatedSpecialPriceConIGV = isSpecial && price > 0 && specialDisc > 0
                    ? Number((Number((price * 1.18).toFixed(2)) * (1 - specialDisc / 100)).toFixed(2))
                    : null;
                  const targetSpecialPriceConIGV = isSpecial 
                    ? (calculatedSpecialPriceConIGV || Number(item.specialPriceConIGV ?? spItem?.specialPriceConIGV ?? 0))
                    : 0;
                  const sapDisc = isOutOfStock ? 0 : Number(item.sapDiscount ?? item.discount ?? 0);

                  const promoInfo = resolveLiveSapPromo(item, promotionsMap, promotionsSapDb);
                  const promoDisc = (isOutOfStock || isSpecial) ? 0 : Number(promoInfo?.discountPct || 0);
                  const targetPromoPriceConIGV = (!isOutOfStock && !isSpecial) && (
                    (promoInfo?.promoPriceConIGV && Number(promoInfo.promoPriceConIGV) > 0) ? Number(promoInfo.promoPriceConIGV) :
                    (promoInfo?.U_US_PROMO && Number(promoInfo.U_US_PROMO) > 0) ? Number(promoInfo.U_US_PROMO) :
                    (promoInfo?.promoPrice && Number(promoInfo.promoPrice) > 0 && !promoInfo?.promoPriceNeto) ? Number((Number(promoInfo.promoPrice) * 1.18).toFixed(2)) :
                    null
                  );
                  const targetPromoNeto = targetPromoPriceConIGV
                    ? Number((targetPromoPriceConIGV / 1.18).toFixed(6))
                    : ((!isOutOfStock && !isSpecial) ? (promoInfo?.promoPriceNeto && Number(promoInfo.promoPriceNeto) > 0 ? Number(promoInfo.promoPriceNeto) : null) : null);
                  const hasPromoPrice = Boolean(!isOutOfStock && !isSpecial && (targetPromoNeto > 0 || targetPromoPriceConIGV > 0));
                  let addDisc = isOutOfStock ? 0 : Number(Number(item.lineDiscount || 0).toFixed(2));
                  const hasPromo = Boolean(hasPromoPrice || promoDisc > 0);

                  // Si el usuario fijó un precio unitario con IGV exacto (ej. $10.00 exactos), respetarlo fielmente
                  const customPrice = !isOutOfStock && item.customPriceConIGV && Number(item.customPriceConIGV) > 0
                    ? Number(item.customPriceConIGV)
                    : null;
                  let netUnitPrice;
                  let unitPriceConIGV;
                  let totalDisc;

                  if (isSpecial && (targetSpecialPrice > 0 || targetSpecialPriceConIGV > 0 || specialDisc > 0)) {
                    const baseSpecialNeto = targetSpecialPrice > 0 
                      ? targetSpecialPrice 
                      : (price > 0 && specialDisc > 0 ? Number((price * (1 - specialDisc / 100)).toFixed(6)) : Number((targetSpecialPriceConIGV / 1.18).toFixed(6)));
                    const baseSpecialConIGV = targetSpecialPriceConIGV > 0
                      ? targetSpecialPriceConIGV
                      : (price > 0 && specialDisc > 0 ? Number((Number((price * 1.18).toFixed(2)) * (1 - specialDisc / 100)).toFixed(2)) : Number((baseSpecialNeto * 1.18).toFixed(2)));
                    const clampedAddDisc = Math.min(0, addDisc);
                    if (customPrice && customPrice >= baseSpecialConIGV - 0.02) {
                      unitPriceConIGV = Number(customPrice.toFixed(2));
                      netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
                      totalDisc = price > 0
                        ? Math.min(specialDisc, Math.max(0, Number((((price - netUnitPrice) / price) * 100).toFixed(2))))
                        : specialDisc;
                      addDisc = Number((totalDisc - specialDisc).toFixed(2));
                    } else if (clampedAddDisc === 0) {
                      unitPriceConIGV = Number(baseSpecialConIGV.toFixed(2));
                      netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
                      totalDisc = price > 0
                        ? Math.min(specialDisc, Math.max(0, Number((((price - netUnitPrice) / price) * 100).toFixed(2))))
                        : specialDisc;
                    } else {
                      netUnitPrice = Number((baseSpecialNeto * (1 - clampedAddDisc / 100)).toFixed(6));
                      const finalNet2 = Number(netUnitPrice.toFixed(2));
                      unitPriceConIGV = Number((finalNet2 + Number((finalNet2 * 0.18).toFixed(2))).toFixed(2));
                      totalDisc = price > 0
                        ? Math.min(specialDisc, Math.max(0, Number((((price - netUnitPrice) / price) * 100).toFixed(2))))
                        : specialDisc;
                    }
                  } else if (customPrice) {
                    unitPriceConIGV = Number(customPrice.toFixed(2));
                    netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
                    totalDisc = price > 0 ? Math.min(100, Math.max(0, Number((((price - netUnitPrice) / price) * 100).toFixed(2)))) : 0;
                  } else if (hasPromoPrice && targetPromoNeto > 0) {
                    if (targetPromoPriceConIGV > 0 && addDisc === 0) {
                      // U_US_PROMO = precio final con IGV: se muestra exacto (es lo que se envía a SAP)
                      unitPriceConIGV = Number(Number(targetPromoPriceConIGV).toFixed(2));
                      netUnitPrice = Number((unitPriceConIGV / 1.18).toFixed(6));
                    } else {
                      netUnitPrice = Number((targetPromoNeto * (1 - addDisc / 100)).toFixed(6));
                      const finalNet2 = Number(netUnitPrice.toFixed(2));
                      unitPriceConIGV = Number((finalNet2 + Number((finalNet2 * 0.18).toFixed(2))).toFixed(2));
                    }
                    totalDisc = price > 0
                      ? Math.min(100, Math.max(0, Number((((price - netUnitPrice) / price) * 100).toFixed(2))))
                      : Number(item.totalDiscountPct || promoInfo?.totalDiscountPct || (sapDisc + promoDisc));
                  } else {
                    const maxAllowedCeiling = isSpecial
                      ? Math.max(specialDisc, 55.0)
                      : (hasPromo 
                          ? Math.max(80.0, Number((sapDisc + promoDisc).toFixed(2))) 
                          : Math.max(55.0, sapDisc));
                    const effectiveBaseDisc = isSpecial ? specialDisc : (sapDisc + promoDisc);
                    const effectiveAddDisc = isSpecial ? Math.min(0, addDisc) : addDisc;
                    totalDisc = isOutOfStock ? 0 : Math.min(maxAllowedCeiling, Math.max(0, effectiveBaseDisc + effectiveAddDisc));
                    netUnitPrice = Number((price * (1 - totalDisc / 100)).toFixed(6));
                    const finalNet2 = Number(netUnitPrice.toFixed(2));
                    unitPriceConIGV = Number((finalNet2 + Number((finalNet2 * 0.18).toFixed(2))).toFixed(2));
                  }
                  const isTaxOnly = !isOutOfStock && isItemTaxOnly(item);
                  const finalUnitPrice = Number(netUnitPrice.toFixed(2));
                  const isDirectConIGV = Boolean(customPrice || (isSpecial && targetSpecialPriceConIGV > 0 && addDisc <= 0) || (!customPrice && hasPromoPrice && targetPromoNeto > 0 && targetPromoPriceConIGV > 0));
                  const lineTotal = Number((qty * (isDirectConIGV ? netUnitPrice : finalUnitPrice)).toFixed(2));
                  const lineTax = (isDirectConIGV && !isTaxOnly)
                    ? Number((unitPriceConIGV * qty - lineTotal).toFixed(2))
                    : Number((lineTotal * 0.18).toFixed(2));
                  const lineTotalConIGV = isTaxOnly
                    ? lineTax
                    : (isDirectConIGV
                        ? Number((unitPriceConIGV * qty).toFixed(2))
                        : Number((lineTotal + lineTax).toFixed(2)));
                  const lineSavings = (isOutOfStock || isTaxOnly) ? 0 : Math.max(0, (qty * price) - lineTotal);
                  const hasAnyDiscount = !isOutOfStock && totalDisc > 0;
                  const itemName = item.name || item.productName || item.description || item.ItemName || item.ItemDescription || "Artículo General";
                  const isVolume = !isOutOfStock && !isTaxOnly && qty > 100 && totalDisc > 55;

                  const displayPrice = Number((price * rateMultiplier).toFixed(2));
                  const displayUnitPriceConIGV = Number((unitPriceConIGV * rateMultiplier).toFixed(2));
                  const displayFinalUnitPrice = Number((finalUnitPrice * rateMultiplier).toFixed(2));
                  const displayLineTotalConIGV = Number((lineTotalConIGV * rateMultiplier).toFixed(2));
                  const displayLineRefNet = Number((lineTotal * rateMultiplier).toFixed(2));
                  const displayLineSavings = Number((lineSavings * rateMultiplier).toFixed(2));
                  const {
                    isSoldAboveRegular,
                    displayAddDisc,
                    showPromoBanner,
                    regularPriceConIGV,
                    displayMarginGainConIGV,
                  } = computeGridDisplayFlags({
                    isOutOfStock,
                    isTaxOnly,
                    isSpecial,
                    hasPromo,
                    sapDisc,
                    totalDisc,
                    addDisc,
                    price,
                    qty,
                    unitPriceConIGV,
                    rateMultiplier,
                  });

                  return (
                    <Tr key={item.id || index} bg={isOutOfStock ? "#fff8f8" : isSpecial ? "#f0fdf4" : "transparent"} _hover={{ bg: isOutOfStock ? "#fee2e2" : isSpecial ? "#dcfce7" : "gray.50" }} transition="background 0.2s">
                      <Td px={3} py={2.5}>
                        <VStack align="start" spacing={0.5}>
                          <Text fontWeight="800" fontSize="xs" color="gray.900" lineHeight="short">
                            {itemName}
                          </Text>
                          <HStack spacing={2}>
                            {itemCode && (
                              <Text fontSize="10px" color={isSpecial ? "teal.700" : "gray.500"} fontWeight={isSpecial ? "800" : "600"}>
                                {itemCode}
                              </Text>
                            )}
                            {spItem?.sigla && (
                              <Badge bg="teal.50" color="teal.800" border="1px solid" borderColor="teal.200" fontSize="9px" fontWeight="700" px={1.5} py={0.2} borderRadius="sm">
                                {spItem.sigla}
                              </Badge>
                            )}
                            {item.stock !== null && item.stock !== undefined && (
                              <Badge
                                colorScheme={item.stock > 0 ? "green" : "red"}
                                bg={item.stock > 0 ? "#16a34a" : "#dc2626"}
                                color="white"
                                variant="solid"
                                px={1.5}
                                py={0.2}
                                fontSize="10px"
                                fontWeight="800"
                                borderRadius="sm"
                              >
                                {item.stock > 0 ? `Stock: ${item.stock}` : "STK: 0 (Pendiente Importación)"}
                              </Badge>
                            )}
                            {isOutOfStock && !isReadOnly && (
                              <Button
                                size="xs"
                                h="20px"
                                px={2}
                                leftIcon={<ArrowLeftRight size={11} />}
                                bg="#126C36"
                                color="white"
                                _hover={{ bg: "#0e572b" }}
                                fontSize="10px"
                                fontWeight="800"
                                borderRadius="md"
                                onClick={() => setAlternativesTarget(item)}
                              >
                                Sustituir con stock
                              </Button>
                            )}
                          </HStack>
                          {!isOutOfStock && isSpecial && (
                            <Box bg="#f0fdf4" border="1.5px solid #16a34a" p={1.5} borderRadius="md" mt={1} maxW="460px" boxShadow="xs">
                              <Flex justify="space-between" align="center" gap={1.5} wrap="wrap">
                                <Badge bg="emerald.600" color="white" fontSize="9px" px={1.5} py={0.2} borderRadius="md" fontWeight="900">
                                  🏢 CONVENIO CLIENTE (-{totalDisc}%)
                                </Badge>
                                <Text fontSize="10px" color="gray.600">
                                  P. Lista (c/IGV): <Text as="s">${formatThousands(price * 1.18 * rateMultiplier)}</Text> ➔ Convenio: <strong style={{ color: "#166534" }}>${formatThousands(displayUnitPriceConIGV)} c/IGV</strong> <Text as="span" fontSize="9px" color="gray.500">(${formatThousands(displayFinalUnitPrice)} neto)</Text>
                                </Text>
                              </Flex>
                            </Box>
                          )}
                          {isSoldAboveRegular && (
                            <Box bg="#f0fdf4" border="1px dashed #16a34a" p={1.5} borderRadius="md" mt={1} maxW="440px">
                              <Flex justify="space-between" align="center" gap={1.5}>
                                <Badge bg="emerald.600" color="white" fontSize="9px" px={1.5} py={0.2} borderRadius="md" fontWeight="900">
                                  ✨ MAYOR MARGEN (+{Math.abs(displayAddDisc).toFixed(2)}% vs SAP)
                                </Badge>
                                <Text fontSize="10px" color="gray.600">
                                  P. Reg: <Text as="s">${formatThousands(regularPriceConIGV)}</Text> ➔ Venta: <strong style={{ color: "#166534" }}>${formatThousands(displayUnitPriceConIGV)} c/IGV</strong> <Text as="span" fontSize="9px" color="gray.500">(${formatThousands(displayFinalUnitPrice)} neto)</Text>
                                </Text>
                              </Flex>
                            </Box>
                          )}
                          {showPromoBanner && (
                            <Box bg="#fffbeb" border="1px dashed #f59e0b" p={1.5} borderRadius="md" mt={1} maxW="440px">
                              <Flex justify="space-between" align="center" gap={1.5}>
                                <Badge bg="amber.400" color="amber.950" fontSize="9px" px={1.5} py={0.2} borderRadius="md" fontWeight="900">
                                  🏷️ {(item.campaignName || promoInfo?.campaignName || "OFERTA DEL MES").toUpperCase()}: -{totalDisc}% DTO
                                </Badge>
                                <Text fontSize="10px" color="gray.600">
                                  P. Reg: <Text as="s">${formatThousands((sapDisc > 0 ? (price * (1 - sapDisc / 100) * 1.18) : (price * 1.18)) * rateMultiplier)}</Text> ➔ Oferta: <strong style={{ color: "#b45309" }}>${formatThousands(displayUnitPriceConIGV)} c/IGV</strong> <Text as="span" fontSize="9px" color="gray.500">(${formatThousands(displayFinalUnitPrice)} neto)</Text>
                                </Text>
                              </Flex>
                            </Box>
                          )}
                          {!isOutOfStock && isVolume && (
                            <Badge bg="#ea580c" color="white" fontSize="9px" px={1.5} py={0.2} borderRadius="md" fontWeight="900" mt={0.5}>
                              🔥 MAYOREO ({totalDisc}%)
                            </Badge>
                          )}
                          {!isOutOfStock && isTaxOnly && (
                            <Badge bg="purple.600" color="white" fontSize="9px" px={1.5} py={0.2} borderRadius="md" fontWeight="900" mt={0.5}>
                              🎁 GRATUITA / SOLO IGV
                            </Badge>
                          )}
                          {!isOutOfStock && !isReadOnly && isTaxOnlyModeVisible && (
                            <Flex
                              align="center"
                              gap={2}
                              mt={1}
                              px={2.5}
                              py={1}
                              borderRadius="md"
                              bg={isTaxOnly ? "purple.50" : "gray.50"}
                              border="1px solid"
                              borderColor={isTaxOnly ? "purple.200" : "gray.200"}
                              w="fit-content"
                            >
                              <Switch
                                size="sm"
                                colorScheme="purple"
                                isChecked={isTaxOnly}
                                onChange={(e) => onUpdateProduct(item.id, { isTaxOnly: e.target.checked, taxOnly: e.target.checked, TaxOnly: e.target.checked ? "tYES" : "tNO", taxCode: "I18" })}
                              />
                              <Text fontSize="11px" fontWeight="700" color={isTaxOnly ? "purple.700" : "gray.600"} whiteSpace="nowrap">
                                Gratuita / Solo IGV
                              </Text>
                            </Flex>
                          )}
                        </VStack>
                      </Td>
                      <Td px={2} textAlign="center">
                        <VStack spacing={1} align="center">
                          {isReadOnly ? (
                            <Flex
                              h="26px"
                              minW="45px"
                              px={2}
                              align="center"
                              justify="center"
                              bg="gray.100"
                              borderRadius="md"
                              border="1px solid"
                              borderColor="gray.300"
                              fontWeight="800"
                              fontSize="xs"
                              color="gray.800"
                              userSelect="none"
                              cursor="not-allowed"
                              title="Artículos bloqueados en modo revisión"
                            >
                              {qty}
                            </Flex>
                          ) : (
                            <Input
                              size="xs"
                              maxW="75px"
                              type="text"
                              maxLength={6}
                              inputMode="numeric"
                              pattern="[0-9]*"
                              textAlign="center"
                              fontWeight="700"
                              value={item.quantity ?? ""}
                              bg={isQtyExceedingStock(item, qty) ? "orange.50" : isItemOutOfStock(item) ? "red.50" : "white"}
                              borderColor="gray.300"
                              borderRadius="md"
                              px={1}
                              onFocus={(e) => e.target.select()}
                              onBlur={() => {
                                if (!item.quantity || Number(item.quantity) < 1) {
                                  onUpdateProduct(item.id, { quantity: 1 });
                                }
                              }}
                              onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, "").slice(0, 6);
                                if (val === "") {
                                  onUpdateProduct(item.id, { quantity: "" });
                                } else {
                                  const parsed = Math.min(999999, parseInt(val, 10));
                                  onUpdateProduct(item.id, { quantity: parsed > 0 ? parsed : "" });
                                }
                              }}
                            />
                          )}
                          <PackagingHelper
                            itemName={itemName}
                            sigla={item.sigla}
                            raw={item.raw || item}
                            currentQuantity={qty}
                            onQuantityChange={(units) => onUpdateProduct(item.id, { quantity: units })}
                            isReadOnly={isReadOnly}
                          />
                        </VStack>
                      </Td>
                      <Td px={3} textAlign="right" fontSize="xs">
                        {isOutOfStock ? (
                          <Badge colorScheme="red" variant="subtle" fontSize="10px" fontWeight="800" px={1.5} py={0.5}>
                            Sin Stock
                          </Badge>
                        ) : hasAnyDiscount ? (
                          <VStack align="flex-end" spacing={0}>
                            {/* Precio original tachado estilo supermercado con IGV */}
                            <HStack spacing={1}>
                              <Text fontSize="10px" color="gray.400" fontWeight="600">Antes:</Text>
                              <Text as="s" fontSize="11px" color="gray.400" fontWeight="600" title="Precio original de lista con IGV">
                                {money(displayPrice * 1.18, currency)}
                              </Text>
                            </HStack>
                            {/* Precio con descuento con IGV en grande */}
                            <HStack spacing={1} align="baseline">
                              <Text fontWeight="950" fontSize="sm" color="#047857" title="Precio con IGV">
                                {money(displayUnitPriceConIGV, currency)}
                              </Text>
                              <Text fontSize="10px" color="gray.500" fontWeight="700">
                                /u
                              </Text>
                            </HStack>
                            <Text fontSize="9px" color="gray.400" fontWeight="600">
                              Neto: {money(displayFinalUnitPrice, currency)}
                            </Text>
                          </VStack>
                        ) : (
                          <VStack align="flex-end" spacing={0}>
                            <HStack spacing={1} justify="flex-end" align="baseline">
                              <Text fontWeight="800" fontSize="xs" color="gray.800">
                                {money(displayUnitPriceConIGV, currency)}
                              </Text>
                              <Text fontSize="10px" color="gray.500" fontWeight="700">
                                /u
                              </Text>
                            </HStack>
                            <Text fontSize="9px" color="gray.400" fontWeight="600">
                              Neto: {money(displayPrice, currency)}
                            </Text>
                          </VStack>
                        )}
                      </Td>
                      <Td px={2} textAlign="center">
                        {isOutOfStock ? (
                          <Text color="gray.400" fontSize="xs" fontWeight="700">—</Text>
                        ) : isReadOnly ? (
                          <Badge
                            colorScheme={isVolume ? "orange" : totalDisc > 50.009 ? "red" : displayAddDisc > 0 ? "green" : displayAddDisc < 0 ? "green" : "gray"}
                            fontSize="xs"
                            fontWeight="800"
                            px={2}
                            py={0.5}
                            borderRadius="md"
                            cursor="not-allowed"
                            title="Descuento bloqueado en modo revisión"
                          >
                            {displayAddDisc > 0 ? `+${displayAddDisc.toFixed(2)}%` : displayAddDisc < 0 ? `${displayAddDisc.toFixed(2)}%` : "0%"}
                          </Badge>
                        ) : (
                          <Button
                            size="xs"
                            h="auto"
                            minW="unset"
                            px={2}
                            py={0.5}
                            borderRadius="md"
                            fontWeight="800"
                            fontSize="xs"
                            bg={isSpecial ? "teal.100" : isVolume ? "orange.100" : totalDisc > 50.009 ? "red.100" : displayAddDisc > 0 ? "emerald.100" : displayAddDisc < 0 ? "green.100" : "gray.100"}
                            color={isSpecial ? "teal.900" : isVolume ? "orange.800" : totalDisc > 50.009 ? "red.800" : displayAddDisc > 0 ? "emerald.800" : displayAddDisc < 0 ? "green.800" : "gray.600"}
                            _hover={{
                              bg: isSpecial ? "teal.200" : isVolume ? "orange.200" : totalDisc > 50.009 ? "red.200" : displayAddDisc > 0 ? "emerald.200" : displayAddDisc < 0 ? "green.200" : "gray.200",
                              transform: "scale(1.05)",
                            }}
                            transition="all 0.15s ease"
                            onClick={() => handleOpenDiscountModal(item)}
                            title={isSpecial ? `Convenio Cliente (${totalDisc}% pactado). Toca para ajustar descuento adicional o precio.` : isVolume ? `Mayoreo (${totalDisc}%). Requiere aprobación gerencial.` : totalDisc > 50.009 ? `Descuento (${totalDisc}%). Requiere aprobación comercial.` : displayAddDisc > 0 ? `Rebaja dentro del margen (${totalDisc}%). Aprobación inmediata.` : displayAddDisc < 0 ? `Mayor margen (${displayAddDisc.toFixed(2)}%).` : "Toca para ajustar precio o descuento"}
                          >
                            {displayAddDisc > 0 ? `+${displayAddDisc.toFixed(2)}%` : displayAddDisc < 0 ? `${displayAddDisc.toFixed(2)}%` : "0%"}
                          </Button>
                        )}
                      </Td>
                      <Td px={3} textAlign="right" fontSize="xs">
                        {isOutOfStock ? (
                          <Badge colorScheme="red" variant="solid" bg="#dc2626" color="white" fontSize="10px" fontWeight="800" px={2} py={0.5} borderRadius="md">
                            Back Order
                          </Badge>
                        ) : isTaxOnly ? (
                          <VStack align="flex-end" spacing={0.5}>
                            <Text fontWeight="950" fontSize="sm" color="purple.700" lineHeight="1" title="Transferencia Gratuita: solo se cobra el IGV (18%)">
                              {money(displayLineTotalConIGV, currency)}
                            </Text>
                            <Badge colorScheme="purple" variant="subtle" fontSize="9px" px={1.5} py={0.2} borderRadius="md" fontWeight="800">
                              Solo IGV (Ref. {money(displayLineRefNet, currency)})
                            </Badge>
                          </VStack>
                        ) : (
                          <VStack align="flex-end" spacing={0.5}>
                            {/* Total final a pagar con IGV */}
                            <Text fontWeight="950" fontSize="sm" color="#166534" lineHeight="1" title="Total de línea con IGV incluido">
                              {money(displayLineTotalConIGV, currency)}
                            </Text>
                            {/* Multiplicador claro: cantidad x precio unitario con IGV */}
                            <Text fontSize="10px" color="gray.600" fontWeight="700">
                              {qty > 1 ? `${qty} uds × ${money(displayUnitPriceConIGV, currency)}` : `1 ud × ${money(displayUnitPriceConIGV, currency)}`}
                            </Text>
                            {/* Descuento o mayor margen frente a tarifa SAP */}
                            {isSoldAboveRegular && displayMarginGainConIGV > 0.009 ? (
                              <Badge
                                colorScheme="green"
                                bg="#dcfce7"
                                color="#166534"
                                border="1px solid #86efac"
                                fontSize="9px"
                                px={1.5}
                                py={0.2}
                                borderRadius="full"
                                fontWeight="800"
                              >
                                Mayor margen +{money(displayMarginGainConIGV, currency)}
                              </Badge>
                            ) : lineSavings > 0.009 && (
                              <Badge
                                colorScheme="red"
                                bg="#fee2e2"
                                color="#b91c1c"
                                border="1px solid #fca5a5"
                                fontSize="9px"
                                px={1.5}
                                py={0.2}
                                borderRadius="full"
                                fontWeight="800"
                              >
                                Descuento {money(displayLineSavings * 1.18, currency)}
                              </Badge>
                            )}
                          </VStack>
                        )}
                      </Td>
                      {!isReadOnly && (
                        <Td px={2} textAlign="center">
                          <IconButton
                            aria-label="Eliminar artículo"
                            icon={<Trash2 className="w-4 h-4" />}
                            size="xs"
                            colorScheme="red"
                            variant="ghost"
                            onClick={() => onRemoveProduct(item.id)}
                          />
                        </Td>
                      )}
                    </Tr>
                  );
                })
              )}
            </Tbody>
          </Table>
        </TableContainer>
      </Box>

      {/* ── SECCIÓN "CÓDIGOS AGOTADOS / DEMANDA BACK ORDER" (SOLO ARTÍCULOS SIN STOCK) ── */}
      {outOfStockProducts.length > 0 && (
        <Box mt={3} p={{ base: 2.5, sm: 3.5 }} bg="#fef2f2" borderRadius="xl" border="1.5px solid" borderColor="#fca5a5" boxShadow="xs" overflow="hidden">
          <Flex align="center" justify="space-between" mb={1.5} wrap="wrap" gap={1.5}>
            <Flex align="center" wrap="wrap" gap={1.5} minW={0}>
              <Badge
                colorScheme="red"
                variant="solid"
                px={2}
                py={0.5}
                borderRadius="full"
                fontSize={{ base: "9.5px", sm: "10.5px" }}
                fontWeight="900"
                letterSpacing="wide"
                whiteSpace="normal"
                lineHeight="1.2"
              >
                ⚠️ DEMANDA BACK ORDER
              </Badge>
              <Badge colorScheme="red" variant="subtle" fontSize="10px" fontWeight="800" px={1.5} py={0.2} borderRadius="md" flexShrink={0}>
                {outOfStockProducts.length} {outOfStockProducts.length === 1 ? "art." : "arts."}
              </Badge>
            </Flex>
            <Text fontSize={{ base: "10.5px", sm: "xs" }} fontWeight="700" color="#991b1b">
              Almacén 014 (Sin Stock) • Pendiente Importación
            </Text>
          </Flex>

          <Text fontSize={{ base: "11px", sm: "xs" }} color="gray.700" mb={2} fontWeight="500" lineHeight="short">
            Sin stock en <strong>Almacén 014</strong>. Queda como <strong>Demanda Back Order</strong> (no se envía a SAP):
          </Text>

          <VStack align="stretch" spacing={2}>
            {outOfStockProducts.map((p, i) => {
              const qty = Number(p.quantity || 1);
              const pCode = p.code || p.id || p.productCode || "";
              const pName = p.name || p.productName || p.description || "Artículo Sin Stock";
              const pSigla = p.sigla || p.Sigla || p.marca || "";

              return (
                <Box
                  key={p.id || i}
                  bg="white"
                  p={{ base: 2.5, sm: 3 }}
                  borderRadius="xl"
                  border="1px solid"
                  borderColor="#fecaca"
                  boxShadow="xs"
                >
                  <Flex
                    direction={{ base: "column", md: "row" }}
                    align={{ base: "stretch", md: "center" }}
                    justify="space-between"
                    gap={{ base: 2, md: 3 }}
                  >
                    {/* Info del Producto */}
                    <Box flex="1" minW={0}>
                      <Flex align="center" wrap="wrap" gap={1.5} mb={1}>
                        <Badge
                          fontFamily="mono"
                          fontSize="10px"
                          fontWeight="900"
                          bg="#fee2e2"
                          color="#991b1b"
                          border="1px solid"
                          borderColor="#fca5a5"
                          px={1.5}
                          py={0.2}
                          borderRadius="md"
                        >
                          {pCode}
                        </Badge>
                        {pSigla && (
                          <Badge colorScheme="blue" variant="subtle" fontSize="9.5px" fontWeight="800" px={1.5} py={0.2} borderRadius="md">
                            {pSigla}
                          </Badge>
                        )}
                        <Badge colorScheme="red" variant="solid" bg="#dc2626" color="white" fontSize="9.5px" fontWeight="800" px={1.5} py={0.2} borderRadius="md">
                          STK: 0 (IMPORTACIÓN)
                        </Badge>
                      </Flex>
                      <Text fontSize="xs" fontWeight="800" color="gray.900" lineHeight="short">
                        {pName}
                      </Text>
                    </Box>

                    {/* Controles de Cantidad y Acción */}
                    <Flex
                      align="center"
                      justify={{ base: "space-between", md: "flex-end" }}
                      wrap="wrap"
                      gap={1.5}
                      flexShrink={0}
                    >
                      <HStack spacing={1.5} align="center">
                        <Text fontSize="11px" fontWeight="800" color="gray.600" whiteSpace="nowrap">
                          Cant.:
                        </Text>
                        {isReadOnly ? (
                          <Flex
                            h="26px"
                            px={2.5}
                            align="center"
                            justify="center"
                            bg="gray.100"
                            borderRadius="md"
                            border="1px solid"
                            borderColor="gray.300"
                            fontWeight="800"
                            fontSize="xs"
                            color="gray.800"
                          >
                            {qty}
                          </Flex>
                        ) : (
                          <Input
                            size="xs"
                            h="26px"
                            w="52px"
                            type="text"
                            maxLength={6}
                            inputMode="numeric"
                            pattern="[0-9]*"
                            textAlign="center"
                            fontWeight="800"
                            fontSize="xs"
                            value={p.quantity ?? ""}
                            bg="white"
                            borderColor="#fca5a5"
                            _focus={{ borderColor: "red.500", boxShadow: "0 0 0 1px #ef4444" }}
                            borderRadius="md"
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, "").slice(0, 6);
                              if (val === "") {
                                onUpdateProduct(p.id, { quantity: "" });
                              } else {
                                const parsed = Math.min(999999, parseInt(val, 10));
                                onUpdateProduct(p.id, { quantity: parsed > 0 ? parsed : "" });
                              }
                            }}
                          />
                        )}
                        <PackagingHelper
                          itemName={pName}
                          sigla={pSigla}
                          raw={p.raw || p}
                          currentQuantity={qty}
                          onQuantityChange={(units) => onUpdateProduct(p.id, { quantity: units })}
                          isReadOnly={isReadOnly}
                        />
                      </HStack>

                      <HStack spacing={1.5} align="center" flexShrink={0}>
                        <Badge
                          colorScheme="red"
                          variant="solid"
                          bg="#b91c1c"
                          color="white"
                          fontSize="9px"
                          fontWeight="800"
                          px={2}
                          py={0.5}
                          borderRadius="md"
                          whiteSpace="nowrap"
                        >
                          BACK ORDER
                        </Badge>

                        {!isReadOnly && (
                          <Button
                            size="xs"
                            h="26px"
                            px={2.5}
                            flexShrink={0}
                            whiteSpace="nowrap"
                            leftIcon={<ArrowLeftRight size={12} />}
                            bg="#126C36"
                            color="white"
                            _hover={{ bg: "#0e572b" }}
                            borderRadius="md"
                            fontSize="10px"
                            fontWeight="800"
                            onClick={() => setAlternativesTarget(p)}
                          >
                            Sustituir
                          </Button>
                        )}

                        {!isReadOnly && (
                          <IconButton
                            aria-label="Quitar de Back Order"
                            icon={<Trash2 className="w-3.5 h-3.5 text-red-600" />}
                            size="xs"
                            h="26px"
                            w="26px"
                            minW="26px"
                            flexShrink={0}
                            colorScheme="red"
                            variant="ghost"
                            borderRadius="md"
                            title="Eliminar artículo de Back Order"
                            onClick={() => onRemoveProduct(p.id)}
                          />
                        )}
                      </HStack>
                    </Flex>
                  </Flex>

                  {/* ── APARTADO DE PRIORIZACIÓN DE IMPORTACIÓN (ADMINISTRADOR / COTIZADOR) ── */}
                  <Box mt={2} pt={1.5} borderTop="1px dashed" borderColor="#fecaca">
                    <Flex align="center" justify="space-between" wrap="wrap" gap={1.5}>
                      <HStack spacing={1.5}>
                        <Text fontSize="9.5px" fontWeight="800" color="gray.600" textTransform="uppercase">
                          Prioridad:
                        </Text>
                        {p.importPriority === "ALTA" ? (
                          <Badge colorScheme="red" variant="solid" bg="#dc2626" fontSize="9.5px" fontWeight="900" px={1.5} py={0.2} borderRadius="md">
                            🔴 PEDIR SÍ O SÍ
                          </Badge>
                        ) : p.importPriority === "PROXIMO" ? (
                          <Badge colorScheme="orange" variant="solid" bg="#ea580c" fontSize="9.5px" fontWeight="900" px={1.5} py={0.2} borderRadius="md">
                            🟡 PRÓXIMO EMBARQUE
                          </Badge>
                        ) : p.importPriority === "NO_PRIORITARIO" ? (
                          <Badge colorScheme="gray" variant="subtle" fontSize="9.5px" fontWeight="800" px={1.5} py={0.2} borderRadius="md">
                            ⚪ NO PRIORITARIO
                          </Badge>
                        ) : (
                          <Badge colorScheme="blue" variant="subtle" fontSize="9.5px" fontWeight="800" px={1.5} py={0.2} borderRadius="md">
                            🔵 EN EVALUACIÓN
                          </Badge>
                        )}
                      </HStack>

                      {isAdmin && (
                        <HStack spacing={1.5} w={{ base: "full", sm: "auto" }}>
                          <Text fontSize="9.5px" fontWeight="800" color="#991b1b" whiteSpace="nowrap">
                            Admin:
                          </Text>
                          <Select
                            size="xs"
                            h="24px"
                            w={{ base: "full", sm: "195px" }}
                            borderRadius="md"
                            fontWeight="800"
                            fontSize="10px"
                            bg="white"
                            borderColor="#fca5a5"
                            value={p.importPriority || "EVALUACION"}
                            onChange={(e) => onUpdateProduct(p.id, { importPriority: e.target.value })}
                          >
                            <option value="ALTA">🔴 CON PRIORIZACIÓN (Pedir Sí o Sí)</option>
                            <option value="PROXIMO">🟡 Próximo en Embarque</option>
                            <option value="EVALUACION">🔵 En Evaluación</option>
                            <option value="NO_PRIORITARIO">⚪ No Prioritario</option>
                          </Select>
                        </HStack>
                      )}
                    </Flex>
                  </Box>
                </Box>
              );
            })}
          </VStack>
        </Box>
      )}

      {/* Selector de Descuento Adicional Desplegable */}
      <DiscountPopoverModal
        isOpen={isDiscountModalOpen}
        onClose={() => setIsDiscountModalOpen(false)}
        item={selectedDiscountItem}
        onApplyDiscount={handleApplyDiscountFromModal}
        specialPricesMap={specialPricesMap}
        client={client}
      />

      {/* Catálogo de Precios Especiales por Convenio */}
      <ClientSpecialPricesModal
        isOpen={isSpecialPricesModalOpen}
        onClose={() => setIsSpecialPricesModalOpen(false)}
        specialPricesList={specialPricesList}
        clientName={client?.CardName || client?.name || ""}
        cardCode={clientCardCode}
        onSelectSpecialItem={handleAddFromSpecialModal}
        currentProducts={products}
        currency={currency}
        rateMultiplier={rateMultiplier}
      />

      {/* Modal informativo para confirmar Transacción Gratuita */}
      <TaxOnlyConfirmModal
        isOpen={isTaxOnlyConfirmOpen}
        onClose={() => setIsTaxOnlyConfirmOpen(false)}
        onConfirm={() => {
          setShowTaxOnlyControls(true);
          if (typeof onUpdateProduct === "function" && inStockProducts.length > 0 && !hasAnyTaxOnlyItem) {
            inStockProducts.forEach((p) => {
              onUpdateProduct(p.id, { isTaxOnly: true, taxOnly: true, TaxOnly: "tYES", taxCode: "I18" });
            });
          }
          setIsTaxOnlyConfirmOpen(false);
        }}
      />
      {/* Modal de equivalentes con stock (Kodo + SAP) para artículos agotados */}
      {alternativesTarget && (
        <KodoAlternativesModal
          isOpen={Boolean(alternativesTarget)}
          onClose={() => setAlternativesTarget(null)}
          code={alternativesTarget.code || alternativesTarget.itemCode || alternativesTarget.id || ""}
          sigla={alternativesTarget.sigla || alternativesTarget.Sigla || ""}
          marca={alternativesTarget.marca || alternativesTarget.Marca || ""}
          itemName={alternativesTarget.name || alternativesTarget.productName || alternativesTarget.description || ""}
          stockDisponible={Number(alternativesTarget.stock || 0)}
          actionLabel="Sustituir en cotización"
          onSelectReplacement={handleReplaceOutOfStockItem}
        />
      )}
    </Box>
  );
}
