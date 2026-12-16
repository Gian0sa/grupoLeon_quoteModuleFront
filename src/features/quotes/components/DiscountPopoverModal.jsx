import React, { useState, useEffect } from "react";
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalBody,
  ModalCloseButton,
  Box,
  Flex,
  Text,
  Button,
  IconButton,
  Input,
  Badge,
  VStack,
  HStack,
} from "@chakra-ui/react";
import { Plus, Minus, Tag } from "lucide-react";
import { formatThousands } from "../../../shared/utils/quoteCalculator";
import {
  isSpecialAgreementItem,
  resolveSpecialDiscountPct,
  computeNetUnitPercentage,
  roundSapNetUnitPrice,
  formatUiDecimal2,
} from "../utils/discountBreakdown";

export const APPROVAL_DISCOUNT_THRESHOLD = 50.0; // Umbral de activación de aprobación comercial (50.0%)
export const REGULAR_DISCOUNT_CEILING = 55.0;    // Tope comercial estándar para artículos regulares (55.0%)
export const STANDARD_DISCOUNT_CEILING = 55.0;   // Compatibilidad (55.0%)
export const MAX_DISCOUNT_CEILING = 55.0;        // Tope regular base (55.0%)
export const VOLUME_MIN_QUANTITY = 100;          // Cantidad referencial para mayoreo (>100 uds)
export const TAX_RATE = 0.18;                     // Tasa oficial de IGV (18%)

export function DiscountPopoverModal({ isOpen, onClose, item, onApplyDiscount, specialPricesMap = {}, client = null }) {
  const [currentDisc, setCurrentDisc] = useState(0);
  const [priceInputStr, setPriceInputStr] = useState("0.00");

  const itemCode = item?.code || item?.productCode || item?.itemCode || item?.id || "";
  const spItem = (specialPricesMap && (specialPricesMap[itemCode] || specialPricesMap[item?.id] || specialPricesMap[item?.code])) || null;
  const isSpecial = isSpecialAgreementItem(item, spItem);
  const specialDisc = resolveSpecialDiscountPct(item, spItem);
  const specialPriceNeto = isSpecial ? Number(item?.specialPrice ?? item?.specialPriceNeto ?? spItem?.specialPrice ?? 0) : null;
  const specialPriceConIGV = isSpecial ? Number(item?.specialPriceConIGV ?? spItem?.specialPriceConIGV ?? (specialPriceNeto ? Number((specialPriceNeto * (1 + TAX_RATE)).toFixed(2)) : 0)) : null;

  const rawBasePrice = isSpecial && spItem?.listPrice && Number(item?.price || item?.unitPrice || 0) === 0
    ? Number(spItem.listPrice)
    : Number(item?.price || item?.unitPrice || 0);
  const basePrice = rawBasePrice; // Precio Lista sin IGV de SAP
  const basePriceConIGV = Number((basePrice * (1 + TAX_RATE)).toFixed(2));
  const sapDisc = Number(item?.discount || item?.sapDiscount || 0);
  const promoDisc = isSpecial ? 0 : Number(item?.promoDiscount || 0);

  // Oferta del Mes: U_US_PROMO es el precio final CON IGV. Es el precio exacto que se envía a SAP,
  // así que se muestra tal cual (calcularlo desde lista × % daba 117.89 en vez de 117.90).
  const promoPriceConIGVFixed = !isSpecial && Number(item?.promoPriceConIGV || item?.U_US_PROMO || 0) > 0
    ? Number(Number(item.promoPriceConIGV || item.U_US_PROMO).toFixed(2))
    : null;

  const hasPromo = Boolean(!isSpecial && (promoDisc > 0 || item?.promoPrice || item?.U_US_PROMO || promoPriceConIGVFixed));
  const explicitPromoNeto = Number(item?.promoPriceNeto ?? item?.promoPrice ?? 0);
  const promoNetoSap = promoPriceConIGVFixed > 0
    ? roundSapNetUnitPrice(promoPriceConIGVFixed / (1 + TAX_RATE))
    : roundSapNetUnitPrice(explicitPromoNeto);
  const exactPromoPctFromPrice =
    hasPromo && (promoNetoSap > 0 || promoPriceConIGVFixed > 0) && (basePrice > 0 || basePriceConIGV > 0)
      ? computeNetUnitPercentage({
          precioSinIgv: basePrice,
          costoSinIgv: promoNetoSap > 0 ? promoNetoSap : explicitPromoNeto,
          precioConIgv: basePriceConIGV,
          costoConIgv: promoPriceConIGVFixed,
          taxFactor: 1 + TAX_RATE,
        })
      : 0;

  // Para artículos de convenio (OSPP) es specialDisc; para Oferta del Mes es el % exacto alineado con SAP (54.48%)
  const baseFixedDisc = isSpecial
    ? specialDisc
    : (hasPromo && exactPromoPctFromPrice > 0
        ? Number(exactPromoPctFromPrice.toFixed(2))
        : Number((sapDisc + promoDisc).toFixed(2)));

  const qty = Number(item?.quantity || item?.Quantity || 1);

  // REGLA DE NEGOCIO GRUPO LEÓN:
  // 1. Con Convenio Cliente (OSPP): Se respeta rigurosamente el rango oficial que manda SAP B1 (ej. 59.35%).
  //    El descuento de convenio ES EL TECHO MÁXIMO / PISO DE PRECIO y no se permite rebajar más allá de ese valor ("hasta ahí nomás").
  // 2. Con Promoción: El piso está anclado al precio de la promoción. No se permite bajar más allá de la promo.
  // 3. Regular: Tope de descuento comercial hasta 55.0%.
  // Precios sugeridos con descuento base (SAP / Convenio + Promo)
  // Respetar precio de lista y lógica inversa del IGV para artículos de convenio
  const calculatedSpecialPriceConIGV = isSpecial && basePriceConIGV > 0 && specialDisc > 0
    ? Number((basePriceConIGV * (1 - specialDisc / 100)).toFixed(2))
    : null;
  const effectiveSpecialPriceConIGV = isSpecial
    ? (calculatedSpecialPriceConIGV || specialPriceConIGV)
    : null;
  const effectiveSpecialPriceNeto = isSpecial && effectiveSpecialPriceConIGV > 0
    ? Number((effectiveSpecialPriceConIGV / (1 + TAX_RATE)).toFixed(2))
    : specialPriceNeto;

  const effectivePromoCeiling = Math.max(baseFixedDisc, Number(exactPromoPctFromPrice.toFixed(2)));

  const isEligibleForVolume = qty > VOLUME_MIN_QUANTITY;
  const applicableCeiling = isSpecial
    ? Math.max(specialDisc, REGULAR_DISCOUNT_CEILING)
    : (hasPromo
        ? effectivePromoCeiling
        : Math.max(REGULAR_DISCOUNT_CEILING, sapDisc));

  const priceWithBaseSinIGV = isSpecial && effectiveSpecialPriceNeto > 0
    ? effectiveSpecialPriceNeto
    : promoPriceConIGVFixed
      ? Number((promoPriceConIGVFixed / (1 + TAX_RATE)).toFixed(2))
      : Number((basePrice * (1 - baseFixedDisc / 100)).toFixed(2));
  const priceWithBaseConIGV = isSpecial && effectiveSpecialPriceConIGV > 0
    ? effectiveSpecialPriceConIGV
    : promoPriceConIGVFixed || Number((priceWithBaseSinIGV * (1 + TAX_RATE)).toFixed(2));

  // Precios límite oficiales con IGV
  const priceCeilingConIGV = basePriceConIGV;
  const priceFloorSinIGV = isSpecial && effectiveSpecialPriceNeto > 0
    ? effectiveSpecialPriceNeto
    : (hasPromo && promoPriceConIGVFixed > 0
        ? Number((promoPriceConIGVFixed / (1 + TAX_RATE)).toFixed(2))
        : Number((basePrice * (1 - applicableCeiling / 100)).toFixed(2)));
  const computedFloorConIGV = Number((priceFloorSinIGV * (1 + TAX_RATE)).toFixed(2));
  const priceFloorConIGV = isSpecial && effectiveSpecialPriceConIGV > 0
    ? effectiveSpecialPriceConIGV
    : (hasPromo && promoPriceConIGVFixed > 0
        ? promoPriceConIGVFixed
        : computedFloorConIGV);

  // Límites de ajuste de descuento adicional:
  // En artículos de convenio, maxAllowedAddDisc es 0 porque NO se permite superar el descuento pactado en SAP
  const maxAllowedAddDisc = isSpecial ? 0 : Math.max(0, Number((applicableCeiling - baseFixedDisc).toFixed(2)));
  const minAllowedAddDisc = Number((-baseFixedDisc).toFixed(2));

  useEffect(() => {
    if (item && isOpen) {
      const existingAddDisc = Math.min(maxAllowedAddDisc, Math.max(minAllowedAddDisc, Number(Number(item.lineDiscount || 0).toFixed(2))));
      setCurrentDisc(existingAddDisc);
      if (item.customPriceConIGV && Number(item.customPriceConIGV) > 0) {
        setPriceInputStr(Number(item.customPriceConIGV).toFixed(2));
      } else if (isSpecial && effectiveSpecialPriceConIGV > 0 && (!existingAddDisc || existingAddDisc === 0)) {
        setPriceInputStr(Number(effectiveSpecialPriceConIGV).toFixed(2));
      } else if (promoPriceConIGVFixed && (!existingAddDisc || existingAddDisc === 0)) {
        setPriceInputStr(promoPriceConIGVFixed.toFixed(2));
      } else {
        const effectiveNetPrice = Number((basePrice * (1 - (baseFixedDisc + existingAddDisc) / 100)).toFixed(4));
        setPriceInputStr((effectiveNetPrice * (1 + TAX_RATE)).toFixed(2));
      }
    }
  }, [item, isOpen, basePrice, baseFixedDisc, maxAllowedAddDisc, minAllowedAddDisc, isSpecial, effectiveSpecialPriceConIGV, promoPriceConIGVFixed]);

  if (!item) return null;

  // Precio con IGV activo en el modal:
  const parsedInputPrice = parseFloat(priceInputStr);
  const hasValidInputPrice = !isNaN(parsedInputPrice) && parsedInputPrice > 0;

  // Desglose oficial de Neto e IGV con regla de simulación 18% SUNAT / SAP B1 con hasta 6 decimales
  const rawUnitPriceConIGV = hasValidInputPrice
    ? Number(parsedInputPrice.toFixed(2))
    : Number(((basePrice * (1 - (baseFixedDisc + currentDisc) / 100)) * (1 + TAX_RATE)).toFixed(2));

  // Base neta unitaria (hasta 6 decimales): 98.50 / 1.18 = 83.474576
  const finalUnitPriceSinIGV = Number((rawUnitPriceConIGV / (1 + TAX_RATE)).toFixed(6));
  // IGV oficial SAP (18%) con precisión:
  const calculatedTax = Number((finalUnitPriceSinIGV * TAX_RATE).toFixed(6));
  // Total oficial con IGV que respeta el monto exacto ingresado:
  const finalUnitPriceConIGV = hasValidInputPrice
    ? rawUnitPriceConIGV
    : Number((finalUnitPriceSinIGV * (1 + TAX_RATE)).toFixed(2));
  const finalLineTotalConIGV = Number((finalUnitPriceConIGV * qty).toFixed(2));

  // Descuento total equivalente según el precio objetivo con IGV (usando neto SAP a 2 decimales):
  const netTarget = roundSapNetUnitPrice(finalUnitPriceConIGV / (1 + TAX_RATE));
  const rawTotalDisc = basePrice > 0 ? ((basePrice - netTarget) / basePrice) * 100 : 0;
  const effectiveTotalDiscPct = Number(Math.max(0, Math.min(applicableCeiling, rawTotalDisc)).toFixed(2));

  const isExceedingCeiling = priceFloorConIGV > 0
    ? (finalUnitPriceConIGV < priceFloorConIGV - 0.005)
    : (rawTotalDisc > applicableCeiling + 0.01);
  const isVolumeDiscount = isEligibleForVolume && effectiveTotalDiscPct > APPROVAL_DISCOUNT_THRESHOLD + 0.01;
  const isDiscountAboveThreshold = effectiveTotalDiscPct > APPROVAL_DISCOUNT_THRESHOLD + 0.009;
  const isPriceDiscounted = finalUnitPriceConIGV < priceWithBaseConIGV - 0.009;
  const isPriceHigher = finalUnitPriceConIGV > priceWithBaseConIGV + 0.009;
  // Para convenios oficiales OSPP pactados en SAP B1, el precio de convenio acordado (ej. 59.35%)
  // ya cuenta con autorización comercial. Solo requiere aprobación si se rebaja AÚN MÁS allá del convenio.
  const requiresApproval = isSpecial
    ? (finalUnitPriceConIGV < (specialPriceConIGV || priceWithBaseConIGV) - 0.05)
    : (isDiscountAboveThreshold || isVolumeDiscount);

  // Manejo de escritura en el input de precio con IGV
  const handlePriceInputChange = (e) => {
    let valStr = e.target.value.replace(/,/g, ".");
    if (!/^[0-9]*\.?[0-9]*$/.test(valStr)) return;

    setPriceInputStr(valStr);

    if (valStr === "" || valStr === ".") {
      setCurrentDisc(0);
      return;
    }

    const valNum = parseFloat(valStr);
    if (isNaN(valNum)) return;

    if (valNum >= priceCeilingConIGV) {
      setCurrentDisc(minAllowedAddDisc);
      return;
    }

    if (basePrice > 0) {
      const netTarget = roundSapNetUnitPrice(valNum / (1 + TAX_RATE));
      const calculatedTotalDisc = ((basePrice - netTarget) / basePrice) * 100;
      const rawAddDisc = calculatedTotalDisc - baseFixedDisc;
      const clampedAddDisc = Math.max(minAllowedAddDisc, Math.min(maxAllowedAddDisc, Number(rawAddDisc.toFixed(4))));
      setCurrentDisc(clampedAddDisc);
    }
  };

  // Al salir del input, redondear a 2 decimales limpios y aplicar límites con IGV
  const handlePriceBlur = () => {
    if (priceInputStr === "" || priceInputStr === ".") {
      setPriceInputStr(priceWithBaseConIGV.toFixed(2));
      setCurrentDisc(0);
      return;
    }

    let valNum = parseFloat(priceInputStr);
    if (isNaN(valNum) || valNum <= 0) {
      setPriceInputStr(priceWithBaseConIGV.toFixed(2));
      setCurrentDisc(0);
      return;
    }

    if (valNum < priceFloorConIGV - 0.005) {
      valNum = priceFloorConIGV;
    } else if (valNum > priceCeilingConIGV) {
      valNum = priceCeilingConIGV;
    }

    // Mantener el precio ingresado a 2 decimales exactos sin recortar el cálculo del neto:
    const exactPrice = Number(valNum.toFixed(2));
    setPriceInputStr(exactPrice.toFixed(2));

    if (basePrice > 0) {
      const netTarget = roundSapNetUnitPrice(exactPrice / (1 + TAX_RATE));
      const calculatedTotalDisc = ((basePrice - netTarget) / basePrice) * 100;
      const rawAddDisc = calculatedTotalDisc - baseFixedDisc;
      const clampedAddDisc = Math.max(minAllowedAddDisc, Math.min(maxAllowedAddDisc, Number(rawAddDisc.toFixed(4))));
      setCurrentDisc(clampedAddDisc);
    }
  };

  // Botones Stepper [-] y [+] ($0.05 por clic sobre precio con IGV, aterrizando exacto en el precio sugerido)
  const applyTargetPriceValue = (nextVal) => {
    const exactPrice = Number(nextVal.toFixed(2));
    setPriceInputStr(exactPrice.toFixed(2));
    if (Math.abs(exactPrice - priceWithBaseConIGV) < 0.005) {
      setCurrentDisc(0);
      return;
    }
    if (basePrice > 0) {
      const netTarget = roundSapNetUnitPrice(exactPrice / (1 + TAX_RATE));
      const calculatedTotalDisc = ((basePrice - netTarget) / basePrice) * 100;
      const rawAddDisc = calculatedTotalDisc - baseFixedDisc;
      const clampedAddDisc = Math.max(minAllowedAddDisc, Math.min(maxAllowedAddDisc, Number(rawAddDisc.toFixed(4))));
      setCurrentDisc(clampedAddDisc);
    }
  };

  const handleStepDown = () => {
    const currentVal = parseFloat(priceInputStr) || priceWithBaseConIGV;
    const roundedStep = Math.round((currentVal - 0.05) * 20) / 20;
    let nextVal = Math.max(priceFloorConIGV, Number(roundedStep.toFixed(2)));
    // Si al bajar cruzaría o saltaría el precio sugerido exacto (ej. 13.70 -> 13.65 saltándose 13.68), detenerse en 13.68
    if (currentVal > priceWithBaseConIGV + 0.005 && nextVal < priceWithBaseConIGV - 0.001 && priceWithBaseConIGV >= priceFloorConIGV - 0.005) {
      nextVal = priceWithBaseConIGV;
    }
    applyTargetPriceValue(nextVal);
  };

  const handleStepUp = () => {
    const currentVal = parseFloat(priceInputStr) || priceWithBaseConIGV;
    const roundedStep = Math.round((currentVal + 0.05) * 20) / 20;
    let nextVal = Math.min(priceCeilingConIGV, Number(roundedStep.toFixed(2)));
    // Si al subir cruzaría el precio sugerido exacto, detenerse exactamente en el sugerido
    if (currentVal < priceWithBaseConIGV - 0.005 && nextVal > priceWithBaseConIGV + 0.001 && priceWithBaseConIGV <= priceCeilingConIGV + 0.005) {
      nextVal = priceWithBaseConIGV;
    }
    applyTargetPriceValue(nextVal);
  };

  const handleConfirm = () => {
    if (isExceedingCeiling || (priceFloorConIGV > 0 && finalUnitPriceConIGV < priceFloorConIGV - 0.005)) {
      return;
    }
    const targetKey = item.id || item.productCode || item.code || item.itemCode;
    if (onApplyDiscount && targetKey) {
      if (Math.abs(finalUnitPriceConIGV - priceWithBaseConIGV) < 0.005) {
        onApplyDiscount(targetKey, 0, null);
      } else {
        const cleanDisc = Number(Number(currentDisc).toFixed(4));
        onApplyDiscount(targetKey, cleanDisc, finalUnitPriceConIGV);
      }
    }
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isCentered
      scrollBehavior="inside"
      motionPreset="slideInBottom"
    >
      <ModalOverlay bg="blackAlpha.600" backdropFilter="blur(3px)" />
      <ModalContent
        borderRadius={{ base: "xl", sm: "2xl" }}
        mx={{ base: 2, sm: "auto" }}
        my={{ base: "auto", sm: "auto" }}
        maxW={{ base: "calc(100vw - 16px)", sm: "440px" }}
        maxH={{ base: "calc(100dvh - 24px)", sm: "90vh" }}
        overflow="hidden"
        boxShadow="0 20px 40px -15px rgba(0,0,0,0.3)"
        border="1px solid"
        borderColor="gray.200"
        bg="white"
      >
        {/* CABECERA */}
        <Box bg="linear-gradient(135deg, #064e3b 0%, #0f5132 100%)" color="white" py={{ base: 3, sm: 3.5 }} px={{ base: 3, sm: 4 }}>
          <Flex align="center" justify="space-between">
            <HStack spacing={2.5} minW={0} flex={1}>
              <Flex
                w="32px"
                h="32px"
                flexShrink={0}
                borderRadius="lg"
                bg="whiteAlpha.200"
                align="center"
                justify="center"
                color="#a7f3d0"
              >
                <Tag size={18} />
              </Flex>
              <Box minW={0} flex={1}>
                <Text fontSize={{ base: "13px", sm: "sm" }} fontWeight="800" color="white" isTruncated>
                  Ajustar Precio Unitario {isSpecial ? "• Convenio Cliente" : isVolumeDiscount ? "• Mayoreo" : ""}
                </Text>
                <Text fontSize={{ base: "10.5px", sm: "11px" }} color="#a7f3d0" fontWeight="600" isTruncated maxW="100%">
                  {item.code || item.productCode || item.itemCode} • {item.name || item.description}
                </Text>
              </Box>
            </HStack>
            <ModalCloseButton
              color="whiteAlpha.800"
              _hover={{ bg: "whiteAlpha.200", color: "white" }}
              position="static"
              borderRadius="lg"
              ml={2}
            />
          </Flex>
        </Box>

        <ModalBody p={{ base: 3, sm: 4 }} bg="#f8fafc" overflowY="auto">
          <VStack align="stretch" spacing={3}>
            {/* 1. TARJETA DE REFERENCIA: PRECIO SUGERIDO ACTUAL (CON IGV) */}
            <Box bg="white" p={3} borderRadius="xl" border="1px solid" borderColor={isSpecial ? "teal.200" : "gray.200"} boxShadow="xs">
              <Flex justify="space-between" align="center">
                <Box>
                  <Text fontSize="10.5px" fontWeight="700" color="gray.500" textTransform="uppercase" letterSpacing="wider">
                    {isSpecial ? "Precio Convenio Cliente (Con IGV)" : "Precio Sugerido (Con IGV)"}
                  </Text>
                  <HStack spacing={1.5} align="baseline" mt={0.5}>
                    <Text fontSize="xl" fontWeight="900" color={isSpecial ? "teal.700" : "#064e3b"} fontFamily="mono">
                      ${formatThousands(priceWithBaseConIGV)}
                    </Text>
                    <Text fontSize="xs" fontWeight="700" color="gray.400">USD</Text>
                    <Badge colorScheme={isSpecial ? "teal" : "green"} bg={isSpecial ? "teal.50" : "#ecfdf5"} color={isSpecial ? "teal.700" : "#047857"} border={isSpecial ? "1px solid" : "none"} borderColor={isSpecial ? "teal.300" : "transparent"} fontSize="10px" fontWeight="800" px={1.5} py={0.2} borderRadius="md">
                      {isSpecial ? `🏢 ${formatUiDecimal2(baseFixedDisc)}% CONVENIO` : `${formatUiDecimal2(baseFixedDisc)}% desc.`}
                    </Badge>
                  </HStack>
                </Box>

                <Box textAlign="right" borderLeft="1px solid" borderColor="gray.100" pl={3}>
                  <Text fontSize="10.5px" fontWeight="700" color="gray.400" textTransform="uppercase">
                    Precio Lista (c/IGV)
                  </Text>
                  <Text fontSize="sm" fontWeight="700" color="gray.400" fontFamily="mono" textDecoration="line-through">
                    ${formatThousands(priceCeilingConIGV)} USD
                  </Text>
                </Box>
              </Flex>
            </Box>

            {/* 2. CONTROL PRINCIPAL DE PRECIO: STEPPER [-] [$ X.XX] [+] */}
            <Box bg="white" p={3.5} borderRadius="xl" border="1.5px solid" borderColor={isSpecial ? "teal.300" : "emerald.200"} boxShadow="xs">
              <VStack align="stretch" spacing={1.5} mb={2.5}>
                <Flex justify="space-between" align="center" wrap="wrap" gap={1}>
                  <Text fontSize="11px" fontWeight="800" color="gray.700" textTransform="uppercase" letterSpacing="wide">
                    ¿A cuánto deseas vender (c/IGV)?
                  </Text>
                  {Math.abs(finalUnitPriceConIGV - priceWithBaseConIGV) > 0.009 && priceWithBaseConIGV > 0 && (
                    <Button
                      size="xs"
                      variant="outline"
                      colorScheme={isSpecial ? "teal" : "green"}
                      fontSize="10px"
                      h="22px"
                      px={2}
                      onClick={() => {
                        setPriceInputStr(Number(priceWithBaseConIGV).toFixed(2));
                        setCurrentDisc(0);
                      }}
                    >
                      ↺ Restablecer (${formatThousands(priceWithBaseConIGV)})
                    </Button>
                  )}
                </Flex>

                <Flex justify="space-between" align="center" fontSize="11px" wrap="wrap" gap={1}>
                  <Text color="gray.500" fontWeight="600">
                    {isSpecial ? "Piso Convenio SAP: " : hasPromo ? "Piso Oferta: " : "Piso Mínimo (55%): "}
                    <Text as="span" fontWeight="800" color={isSpecial ? "teal.800" : "gray.800"}>
                      ${formatThousands(priceFloorConIGV)} USD (Inc. IGV)
                    </Text>
                  </Text>
                  {isSpecial && (
                    <Badge colorScheme="teal" bg="teal.50" color="teal.700" border="1px solid" borderColor="teal.200" fontSize="9px" fontWeight="800" px={1.5} py={0.2} borderRadius="sm">
                      Tope Máximo SAP: {specialDisc}%
                    </Badge>
                  )}
                </Flex>
              </VStack>

              {/* Stepper interactivo con touch target táctil optimizado */}
              <Flex
                align="center"
                justify="space-between"
                bg={isExceedingCeiling ? "#fff1f2" : "gray.50"}
                p={1.5}
                borderRadius="xl"
                border="1.5px solid"
                borderColor={isExceedingCeiling ? "#f43f5e" : "gray.200"}
              >
                <IconButton
                  icon={<Minus size={18} strokeWidth={2.5} />}
                  aria-label="Disminuir precio"
                  onClick={handleStepDown}
                  isDisabled={finalUnitPriceConIGV <= priceFloorConIGV + 0.001}
                  w={{ base: "44px", sm: "42px" }}
                  h={{ base: "44px", sm: "42px" }}
                  flexShrink={0}
                  borderRadius="lg"
                  bg="white"
                  color="#be123c"
                  boxShadow="xs"
                  border="1.5px solid"
                  borderColor="#fecdd3"
                  _hover={{
                    bg: "#fff1f2",
                    borderColor: "#f43f5e",
                    color: "#9f1239",
                    transform: "scale(1.06)",
                    boxShadow: "0 2px 8px rgba(225, 29, 72, 0.2)",
                  }}
                  _active={{ transform: "scale(0.95)" }}
                  _disabled={{ opacity: 0.35, cursor: "not-allowed", borderColor: "gray.200", color: "gray.400" }}
                  transition="all 0.15s ease"
                />

                <HStack spacing={1} justify="center" flex={1} minW={0}>
                  <Text fontSize="xl" fontWeight="700" color="gray.400" userSelect="none">$</Text>
                  <Input
                    maxW="115px"
                    h="40px"
                    border="none"
                    p={0}
                    type="text"
                    inputMode="decimal"
                    value={priceInputStr}
                    onChange={handlePriceInputChange}
                    onBlur={handlePriceBlur}
                    onFocus={(e) => e.target.select()}
                    textAlign="center"
                    fontWeight="900"
                    fontSize={{ base: "xl", sm: "2xl" }}
                    bg="transparent"
                    _focus={{ boxShadow: "none" }}
                    color={isExceedingCeiling ? "#be123c" : "#0f172a"}
                    fontFamily="mono"
                  />
                  <Text fontSize="xs" fontWeight="700" color="gray.400" userSelect="none">USD</Text>
                </HStack>

                <IconButton
                  icon={<Plus size={18} strokeWidth={2.5} />}
                  aria-label="Aumentar precio"
                  onClick={handleStepUp}
                  isDisabled={finalUnitPriceConIGV >= priceCeilingConIGV}
                  w={{ base: "44px", sm: "42px" }}
                  h={{ base: "44px", sm: "42px" }}
                  flexShrink={0}
                  borderRadius="lg"
                  bg="white"
                  color="#047857"
                  boxShadow="xs"
                  border="1.5px solid"
                  borderColor="#a7f3d0"
                  _hover={{
                    bg: "#ecfdf5",
                    borderColor: "#10b981",
                    color: "#064e3b",
                    transform: "scale(1.06)",
                    boxShadow: "0 2px 8px rgba(5, 150, 105, 0.2)",
                  }}
                  _active={{ transform: "scale(0.95)" }}
                  _disabled={{ opacity: 0.35, cursor: "not-allowed", borderColor: "gray.200", color: "gray.400" }}
                  transition="all 0.15s ease"
                />
              </Flex>
            </Box>

            {/* 3. CAJA DE DESGLOSE / PREVIEW TRADUCIDO EN TIEMPO REAL */}
            <Box bg="white" p={3} borderRadius="xl" border="1px solid" borderColor="gray.200" boxShadow="xs">
              <Flex justify="space-between" align="center" wrap="wrap" gap={1.5} mb={1.5}>
                <Text fontSize="10.5px" fontWeight="800" color="gray.700" textTransform="uppercase" letterSpacing="wide">
                  💡 Desglose de Venta (c/IGV) vs SAP (Neto)
                </Text>
                {qty > 1 && (
                  <Badge colorScheme="emerald" bg="#ecfdf5" color="#065f46" border="1px solid #a7f3d0" fontSize="10px" fontWeight="800" px={2} py={0.5} borderRadius="full">
                    Total {qty} uds c/IGV: ${formatThousands(finalLineTotalConIGV)}
                  </Badge>
                )}
              </Flex>

              <Flex justify="space-between" align="center" wrap="wrap" gap={2} fontSize="11px">
                <Text color="gray.700">
                  Precio c/IGV: <Text as="strong" color="#047857" fontFamily="mono">${formatThousands(finalUnitPriceConIGV)}</Text>
                </Text>
                <Text color="gray.300">•</Text>
                <Text color="gray.600">
                  Base sin IGV (SAP): <Text as="strong" color="#0f172a" fontFamily="mono">${formatThousands(finalUnitPriceSinIGV)}</Text>
                </Text>
                <Text color="gray.300">•</Text>
                <Text color="gray.600">
                  IGV (18%): <Text as="strong" color="#0f172a" fontFamily="mono">+${formatThousands(calculatedTax)}</Text>
                </Text>
              </Flex>

              <Text fontSize="10.5px" color="gray.500" mt={2} pt={1.5} borderTop="1px dashed" borderColor="gray.200">
                Descuento total equivalente: <Text as="strong" color="gray.800">{formatUiDecimal2(effectiveTotalDiscPct)}%</Text> sobre lista (${formatThousands(basePriceConIGV)} c/IGV / ${formatThousands(basePrice)} sin IGV)
                {!isSpecial && sapDisc > 0 && effectiveTotalDiscPct < sapDisc - 0.01 ? (
                  <Text as="span" color="emerald.700" fontWeight="700">
                    {" "}(Lista SAP: {sapDisc}% • Mayor margen: +{(sapDisc - effectiveTotalDiscPct).toFixed(2)}%)
                  </Text>
                ) : currentDisc !== 0 && (
                  <Text as="span" color={currentDisc > 0 ? "orange.700" : "blue.700"} fontWeight="700">
                    {" "}(Base: {formatUiDecimal2(baseFixedDisc)}% {currentDisc > 0 ? `+ Ajuste: ${currentDisc.toFixed(2)}%` : `- Aumento: ${Math.abs(currentDisc).toFixed(2)}%`})
                  </Text>
                )}
              </Text>
            </Box>

            {/* 4. RESUMEN CLARO Y ESTADO DE APROBACIÓN */}
            <Box
              p={3}
              borderRadius="xl"
              bg={
                isExceedingCeiling
                  ? "#fff1f2"
                  : requiresApproval
                  ? "#fffbeb"
                  : "#f0fdf4"
              }
              border="1px solid"
              borderColor={
                isExceedingCeiling
                  ? "#fecdd3"
                  : requiresApproval
                  ? "#fde68a"
                  : "#bbf7d0"
              }
            >
              <Flex justify="space-between" align="center" gap={2}>
                <HStack spacing={2} minW={0} flex={1}>
                  <Text fontSize="16px" flexShrink={0}>
                    {isExceedingCeiling ? "⛔" : requiresApproval ? "⚠️" : "✅"}
                  </Text>
                  <Box minW={0} flex={1}>
                    <Text
                      fontSize="11.5px"
                      fontWeight="800"
                      color={
                        isExceedingCeiling
                          ? "#9f1239"
                          : requiresApproval
                          ? "#92400e"
                          : "#065f46"
                      }
                      isTruncated
                    >
                      {isExceedingCeiling
                        ? (isSpecial ? `Supera descuento de convenio (mínimo $${formatThousands(priceFloorConIGV)} USD)` : `Supera el límite (mínimo $${formatThousands(priceFloorConIGV)} USD)`)
                        : requiresApproval
                        ? (isSpecial ? `Rebaja bajo precio de convenio (${formatUiDecimal2(effectiveTotalDiscPct)}% desc.)` : `Requiere Aprobación Comercial (${formatUiDecimal2(effectiveTotalDiscPct)}% desc.)`)
                        : isPriceDiscounted
                        ? `Rebaja a $${formatThousands(finalUnitPriceConIGV)} (Aprobación directa)`
                        : isPriceHigher
                        ? `Aumento a $${formatThousands(finalUnitPriceConIGV)} (Mayor margen)`
                        : isSpecial
                        ? `Precio de convenio oficial pactado en SAP B1 (-${baseFixedDisc}%)`
                        : "Precio estándar sin modificaciones"}
                    </Text>
                    <Text
                      fontSize="10.5px"
                      color={
                        isExceedingCeiling
                          ? "#be123c"
                          : requiresApproval
                          ? "#b45309"
                          : "#047857"
                      }
                      fontWeight="600"
                    >
                      {isExceedingCeiling
                        ? (isSpecial
                            ? `El convenio en SAP B1 solo autoriza hasta ${applicableCeiling}% de descuento ($${formatThousands(priceFloorConIGV)} USD). No se permite rebajar más allá del convenio.`
                            : hasPromo 
                            ? `Precio mínimo delimitado por la promoción ($${formatThousands(priceFloorConIGV)} USD).` 
                            : `El descuento comercial máximo permitido es ${applicableCeiling}%.`)
                        : requiresApproval
                        ? (isSpecial ? "Al superar el descuento de convenio se requerirá validación comercial." : "Al superar el 50% de descuento se enviará a validación comercial.")
                        : (isSpecial ? "Convenio corporativo oficial autorizado en SAP. Pase directo." : "Pase directo a SAP sin necesidad de aprobación previa.")}
                    </Text>
                  </Box>
                </HStack>

                <Box textAlign="right" flexShrink={0}>
                  <Text fontSize="10px" color="gray.500" fontWeight="700" textTransform="uppercase">
                    P. Unitario c/IGV
                  </Text>
                  <Text fontSize="md" fontWeight="900" color="gray.900" fontFamily="mono">
                    ${formatThousands(finalUnitPriceConIGV)}
                  </Text>
                </Box>
              </Flex>

              {qty > 1 && (
                <Flex justify="space-between" align="center" mt={2} pt={2} borderTop="1px dashed" borderColor="rgba(0,0,0,0.1)" fontSize="11px">
                  <Text color="gray.600" fontWeight="600">
                    Total en la cotización ({qty} unidades con IGV):
                  </Text>
                  <Text fontWeight="800" color="gray.800" fontFamily="mono">
                    ${formatThousands(finalLineTotalConIGV)} USD
                  </Text>
                </Flex>
              )}
            </Box>
          </VStack>
        </ModalBody>

        {/* FOOTER ERGONÓMICO MÓVIL */}
        <Flex
          justify="space-between"
          align="center"
          p={{ base: 2.5, sm: 3.5 }}
          pb={{ base: "calc(env(safe-area-inset-bottom, 0px) + 12px)", sm: 3.5 }}
          bg="white"
          borderTop="1px solid"
          borderColor="gray.100"
          gap={2}
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            fontWeight="700"
            color="gray.600"
            _hover={{ bg: "gray.100" }}
            px={{ base: 2.5, sm: 3 }}
          >
            Cancelar
          </Button>
          <Button
            size="sm"
            h={{ base: "42px", sm: "38px" }}
            bg={requiresApproval ? "#d97706" : "#0f766e"}
            _hover={{ bg: requiresApproval ? "#b45309" : "#115e59" }}
            color="white"
            onClick={handleConfirm}
            isDisabled={isExceedingCeiling}
            fontWeight="800"
            fontSize={{ base: "xs", sm: "sm" }}
            px={{ base: 3, sm: 4 }}
            flex={{ base: 1, sm: "initial" }}
            borderRadius="lg"
            boxShadow="xs"
            whiteSpace="normal"
            textAlign="center"
            lineHeight="1.2"
          >
            Confirmar Precio (${formatThousands(finalUnitPriceConIGV)})
          </Button>
        </Flex>
      </ModalContent>
    </Modal>
  );
}

export default DiscountPopoverModal;
