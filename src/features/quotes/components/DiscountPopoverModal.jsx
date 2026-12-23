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
import { Plus, Minus, Tag, Eye, EyeOff, Pencil } from "lucide-react";
import { formatThousands } from "../../../shared/utils/quoteCalculator";
import { normalizeCurrency } from "../../../shared/utils/quoteCurrency";
import { useHasAccess } from "../../../shared/utils/permissions";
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

export function DiscountPopoverModal({
  isOpen,
  onClose,
  item,
  onApplyDiscount,
  specialPricesMap = {},
  client = null,
  currency = "USD",
  rateMultiplier = 1,
}) {
  const [currentDisc, setCurrentDisc] = useState(0);
  const [conIgvInputStr, setConIgvInputStr] = useState("0.00");
  const [netoInputStr, setNetoInputStr] = useState("0.00");
  const [priceMode, setPriceMode] = useState("CON_IGV"); // "CON_IGV" | "NETO"
  const [showNetoEditor, setShowNetoEditor] = useState(false);
  const hasAccess = useHasAccess();
  // Permiso granular en Cotizaciones para mostrar y editar Precio Unitario Neto (OC sin IGV)
  const canEditNetPrice = hasAccess("PUT:/quotes/net-price");
  const isNetoMode = priceMode === "NETO";
  const isNetoEditorVisible = canEditNetPrice && showNetoEditor;

  const isSol = normalizeCurrency(currency) === "SOL";
  const effectiveRate = isSol ? (Number(rateMultiplier) > 1 ? Number(rateMultiplier) : 3.45) : 1;
  const sym = isSol ? "S/ " : "$";
  const code = isSol ? "SOL" : "USD";
  const toDisplayPrice = (usdVal) => Number((Number(usdVal || 0) * effectiveRate).toFixed(2));
  const toUsdPrice = (dispVal) =>
    isSol
      ? Number((Number(dispVal || 0) / effectiveRate).toFixed(6))
      : Number(Number(dispVal || 0).toFixed(2));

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
  const priceFloorConIGV = isSpecial && effectiveSpecialPriceConIGV > 0
    ? effectiveSpecialPriceConIGV
    : (hasPromo && promoPriceConIGVFixed > 0
        ? promoPriceConIGVFixed
        : Number((priceFloorSinIGV * (1 + TAX_RATE)).toFixed(2)));

  // Precios límite en moneda de visualización (USD o SOL)
  const displayBasePrice = toDisplayPrice(basePrice);
  const displayBasePriceConIGV = toDisplayPrice(basePriceConIGV);
  const displayPriceWithBaseConIGV = toDisplayPrice(priceWithBaseConIGV);
  const displayPriceCeilingConIGV = toDisplayPrice(priceCeilingConIGV);
  const displayPriceFloorConIGV = toDisplayPrice(priceFloorConIGV);

  // Precios límite en modo Neto (OC) sin IGV
  const displayPriceWithBaseNeto = Number((displayPriceWithBaseConIGV / (1 + TAX_RATE)).toFixed(2));
  const displayPriceCeilingNeto = Number((displayPriceCeilingConIGV / (1 + TAX_RATE)).toFixed(2));
  const displayPriceFloorNeto = Number((displayPriceFloorConIGV / (1 + TAX_RATE)).toFixed(2));

  const activeBasePriceDisp = isNetoMode ? displayPriceWithBaseNeto : displayPriceWithBaseConIGV;
  const activeCeilingDisp = isNetoMode ? displayPriceCeilingNeto : displayPriceCeilingConIGV;
  const activeFloorDisp = isNetoMode ? displayPriceFloorNeto : displayPriceFloorConIGV;

  // Límites de ajuste de descuento adicional:
  // En artículos de convenio, maxAllowedAddDisc es 0 porque NO se permite superar el descuento pactado en SAP
  const maxAllowedAddDisc = isSpecial ? 0 : Math.max(0, Number((applicableCeiling - baseFixedDisc).toFixed(2)));
  const minAllowedAddDisc = Number((-baseFixedDisc).toFixed(2));

  useEffect(() => {
    if (item && isOpen) {
      const existingAddDisc = Math.min(maxAllowedAddDisc, Math.max(minAllowedAddDisc, Number(Number(item.lineDiscount || 0).toFixed(2))));
      setCurrentDisc(existingAddDisc);

      const hasSavedNetoSOL = isSol && Number(item.customPriceNetoSOL) > 0;
      const hasSavedNetoUSD = Number(item.customPriceNeto) > 0;
      if (hasSavedNetoSOL || hasSavedNetoUSD) {
        setPriceMode("NETO");
        setShowNetoEditor(canEditNetPrice);
        const initNeto = hasSavedNetoSOL
          ? Number(item.customPriceNetoSOL)
          : (isSol
              ? Number((Number(item.customPriceNeto) * effectiveRate).toFixed(2))
              : Number(Number(item.customPriceNeto).toFixed(2)));
        setNetoInputStr(initNeto.toFixed(2));
        setConIgvInputStr(Number((initNeto * (1 + TAX_RATE)).toFixed(2)).toFixed(2));
        return;
      }

      setPriceMode("CON_IGV");
      setShowNetoEditor(false);
      if (isSol && item.customPriceConIGVSOL && Number(item.customPriceConIGVSOL) > 0) {
        const initSolConIgv = Number(item.customPriceConIGVSOL);
        setConIgvInputStr(initSolConIgv.toFixed(2));
        setNetoInputStr(Number((initSolConIgv / (1 + TAX_RATE)).toFixed(2)).toFixed(2));
        return;
      }
      let initialUsdConIGV = 0;
      if (item.customPriceConIGV && Number(item.customPriceConIGV) > 0) {
        initialUsdConIGV = Number(item.customPriceConIGV);
      } else if (isSpecial && effectiveSpecialPriceConIGV > 0 && (!existingAddDisc || existingAddDisc === 0)) {
        initialUsdConIGV = Number(effectiveSpecialPriceConIGV);
      } else if (promoPriceConIGVFixed && (!existingAddDisc || existingAddDisc === 0)) {
        initialUsdConIGV = Number(promoPriceConIGVFixed);
      } else {
        const effectiveNetPrice = Number((basePrice * (1 - (baseFixedDisc + existingAddDisc) / 100)).toFixed(4));
        initialUsdConIGV = Number((effectiveNetPrice * (1 + TAX_RATE)).toFixed(2));
      }
      const initDispConIgv = Number((initialUsdConIGV * effectiveRate).toFixed(2));
      setConIgvInputStr(initDispConIgv.toFixed(2));
      setNetoInputStr(Number((initDispConIgv / (1 + TAX_RATE)).toFixed(2)).toFixed(2));
    }
  }, [item, isOpen, basePrice, baseFixedDisc, maxAllowedAddDisc, minAllowedAddDisc, isSpecial, effectiveSpecialPriceConIGV, promoPriceConIGVFixed, effectiveRate, isSol, canEditNetPrice]);

  if (!item) return null;

  // Precios activos en ambos inputs sincronizados (en moneda de visualización: USD o SOL):
  const parsedConIgvInput = parseFloat(conIgvInputStr);
  const hasValidConIgvInput = !isNaN(parsedConIgvInput) && parsedConIgvInput > 0;
  const parsedNetoInput = parseFloat(netoInputStr);
  const hasValidNetoInput = !isNaN(parsedNetoInput) && parsedNetoInput > 0;

  // En modo NETO (OC): el usuario edita el precio unitario neto exacto a 2 decimales
  const displayFinalNetUnit = isNetoMode
    ? (hasValidNetoInput ? Number(parsedNetoInput.toFixed(2)) : displayPriceWithBaseNeto)
    : (hasValidNetoInput ? Number(parsedNetoInput.toFixed(2)) : Number((displayPriceWithBaseConIGV / (1 + TAX_RATE)).toFixed(2)));
  const displayNetLineTotal = isNetoMode ? Number((displayFinalNetUnit * qty).toFixed(2)) : 0;
  const displayNetLineTax = isNetoMode ? Number((displayNetLineTotal * TAX_RATE).toFixed(2)) : 0;
  const displayNetLineGross = isNetoMode ? Number((displayNetLineTotal + displayNetLineTax).toFixed(2)) : 0;
  const displayRefUnitConIGVExact = isNetoMode ? Number((displayFinalNetUnit * (1 + TAX_RATE)).toFixed(3)) : 0;

  // Precio unitario con IGV en la moneda mostrada en el modal
  const displayFinalUnitPriceConIGV = isNetoMode
    ? Number((displayFinalNetUnit * (1 + TAX_RATE)).toFixed(2))
    : (hasValidConIgvInput
        ? Number(parsedConIgvInput.toFixed(2))
        : toDisplayPrice((basePrice * (1 - (baseFixedDisc + currentDisc) / 100)) * (1 + TAX_RATE)));

  // Desglose oficial en moneda activa
  const displayFinalUnitPriceSinIGV = isNetoMode
    ? displayFinalNetUnit
    : Number((displayFinalUnitPriceConIGV / (1 + TAX_RATE)).toFixed(6));
  const displayCalculatedTax = isNetoMode
    ? Number((displayFinalNetUnit * TAX_RATE).toFixed(6))
    : Number((displayFinalUnitPriceSinIGV * TAX_RATE).toFixed(6));
  const displayFinalLineTotalConIGV = isNetoMode
    ? displayNetLineGross
    : Number((displayFinalUnitPriceConIGV * qty).toFixed(2));

  // Equivalente canónico en USD para reglas de negocio y persistencia en el store:
  const finalUnitPriceConIGV = isNetoMode
    ? (isSol
        ? Number(((displayFinalNetUnit / effectiveRate) * (1 + TAX_RATE)).toFixed(6))
        : Number((displayFinalNetUnit * (1 + TAX_RATE)).toFixed(6)))
    : (isSol
        ? (Math.abs(displayFinalUnitPriceConIGV - displayPriceWithBaseConIGV) < 0.005
            ? priceWithBaseConIGV
            : toUsdPrice(displayFinalUnitPriceConIGV))
        : displayFinalUnitPriceConIGV);

  // Descuento total equivalente según el precio objetivo (c/IGV o Neto OC):
  const netTarget = isNetoMode
    ? (isSol ? Number((displayFinalNetUnit / effectiveRate).toFixed(6)) : displayFinalNetUnit)
    : roundSapNetUnitPrice(finalUnitPriceConIGV / (1 + TAX_RATE));
  const rawTotalDisc = basePrice > 0 ? ((basePrice - netTarget) / basePrice) * 100 : 0;
  const effectiveTotalDiscPct = Number(Math.max(0, Math.min(applicableCeiling, rawTotalDisc)).toFixed(2));

  const isExceedingCeiling = isNetoMode
    ? (displayPriceFloorNeto > 0
        ? (displayFinalNetUnit < displayPriceFloorNeto - 0.005)
        : (rawTotalDisc > applicableCeiling + 0.01))
    : (displayPriceFloorConIGV > 0
        ? (displayFinalUnitPriceConIGV < displayPriceFloorConIGV - 0.005)
        : (rawTotalDisc > applicableCeiling + 0.01));
  const isVolumeDiscount = isEligibleForVolume && effectiveTotalDiscPct > APPROVAL_DISCOUNT_THRESHOLD + 0.01;
  const isDiscountAboveThreshold = effectiveTotalDiscPct > APPROVAL_DISCOUNT_THRESHOLD + 0.009;
  const activeCurrentDispVal = isNetoMode ? displayFinalNetUnit : displayFinalUnitPriceConIGV;
  const isPriceDiscounted = activeCurrentDispVal < activeBasePriceDisp - 0.009;
  const isPriceHigher = activeCurrentDispVal > activeBasePriceDisp + 0.009;
  // Para convenios oficiales OSPP pactados en SAP B1, no requiere aprobación si cumple piso.
  const requiresApproval = isSpecial
    ? (finalUnitPriceConIGV < (specialPriceConIGV || priceWithBaseConIGV) - 0.05)
    : (isDiscountAboveThreshold || isVolumeDiscount);

  const updateDiscFromDispValue = (valNum, modeOverride = priceMode) => {
    const modeIsNeto = modeOverride === "NETO";
    const ceil = modeIsNeto ? displayPriceCeilingNeto : displayPriceCeilingConIGV;
    if (valNum >= ceil) {
      setCurrentDisc(minAllowedAddDisc);
      return;
    }
    if (basePrice > 0) {
      const usdVal = toUsdPrice(valNum);
      const computedNetTarget = modeIsNeto
        ? usdVal
        : roundSapNetUnitPrice(usdVal / (1 + TAX_RATE));
      const calculatedTotalDisc = ((basePrice - computedNetTarget) / basePrice) * 100;
      const rawAddDisc = calculatedTotalDisc - baseFixedDisc;
      const clampedAddDisc = Math.max(minAllowedAddDisc, Math.min(maxAllowedAddDisc, Number(rawAddDisc.toFixed(4))));
      setCurrentDisc(clampedAddDisc);
    }
  };

  const applySyncedPrice = (nextVal, targetMode) => {
    const exactPrice = Number(nextVal.toFixed(2));
    setPriceMode(targetMode);
    if (targetMode === "NETO") {
      setNetoInputStr(exactPrice.toFixed(2));
      setConIgvInputStr(Number((exactPrice * (1 + TAX_RATE)).toFixed(2)).toFixed(2));
    } else {
      setConIgvInputStr(exactPrice.toFixed(2));
      setNetoInputStr(Number((exactPrice / (1 + TAX_RATE)).toFixed(2)).toFixed(2));
      if (Math.abs(exactPrice - displayPriceWithBaseConIGV) < 0.005) {
        setCurrentDisc(0);
        return;
      }
    }
    updateDiscFromDispValue(exactPrice, targetMode);
  };

  // Manejo de escritura directa en el input de Precio c/IGV (sincroniza Neto en vivo)
  const handleConIgvInputChange = (e) => {
    const valStr = e.target.value.replace(/,/g, ".");
    if (!/^[0-9]*\.?[0-9]*$/.test(valStr)) return;

    setPriceMode("CON_IGV");
    setConIgvInputStr(valStr);

    if (valStr === "" || valStr === ".") {
      setCurrentDisc(0);
      return;
    }

    const valNum = parseFloat(valStr);
    if (isNaN(valNum)) return;

    setNetoInputStr(Number((valNum / (1 + TAX_RATE)).toFixed(2)).toFixed(2));
    updateDiscFromDispValue(valNum, "CON_IGV");
  };

  const handleConIgvBlur = () => {
    const rawNum = parseFloat(conIgvInputStr);
    if (conIgvInputStr === "" || conIgvInputStr === "." || isNaN(rawNum) || rawNum <= 0) {
      applySyncedPrice(displayPriceWithBaseConIGV, "CON_IGV");
      return;
    }
    let valNum = rawNum;
    if (valNum < displayPriceFloorConIGV - 0.005) {
      valNum = displayPriceFloorConIGV;
    } else if (valNum > displayPriceCeilingConIGV) {
      valNum = displayPriceCeilingConIGV;
    }
    applySyncedPrice(valNum, "CON_IGV");
  };

  // Manejo de escritura directa en el input de Precio Neto (OC) (sincroniza c/IGV en vivo)
  const handleNetoInputChange = (e) => {
    const valStr = e.target.value.replace(/,/g, ".");
    if (!/^[0-9]*\.?[0-9]*$/.test(valStr)) return;

    setPriceMode("NETO");
    setNetoInputStr(valStr);

    if (valStr === "" || valStr === ".") {
      setCurrentDisc(0);
      return;
    }

    const valNum = parseFloat(valStr);
    if (isNaN(valNum)) return;

    setConIgvInputStr(Number((valNum * (1 + TAX_RATE)).toFixed(2)).toFixed(2));
    updateDiscFromDispValue(valNum, "NETO");
  };

  const handleNetoBlur = () => {
    const rawNum = parseFloat(netoInputStr);
    if (netoInputStr === "" || netoInputStr === "." || isNaN(rawNum) || rawNum <= 0) {
      applySyncedPrice(displayPriceWithBaseNeto, "NETO");
      return;
    }
    let valNum = rawNum;
    if (valNum < displayPriceFloorNeto - 0.005) {
      valNum = displayPriceFloorNeto;
    } else if (valNum > displayPriceCeilingNeto) {
      valNum = displayPriceCeilingNeto;
    }
    applySyncedPrice(valNum, "NETO");
  };

  // Steppers independientes [-] y [+] para ambos campos (0.05 en c/IGV, 0.01 en Neto OC)
  const handleConIgvStepDown = () => {
    const currentVal = parseFloat(conIgvInputStr) || displayPriceWithBaseConIGV;
    const nextRaw = Number((Math.round((currentVal - 0.05) * 20) / 20).toFixed(2));
    let nextVal = Math.max(displayPriceFloorConIGV, nextRaw);
    if (currentVal > displayPriceWithBaseConIGV + 0.005 && nextVal < displayPriceWithBaseConIGV - 0.001 && displayPriceWithBaseConIGV >= displayPriceFloorConIGV - 0.005) {
      nextVal = displayPriceWithBaseConIGV;
    }
    applySyncedPrice(nextVal, "CON_IGV");
  };

  const handleConIgvStepUp = () => {
    const currentVal = parseFloat(conIgvInputStr) || displayPriceWithBaseConIGV;
    const nextRaw = Number((Math.round((currentVal + 0.05) * 20) / 20).toFixed(2));
    let nextVal = Math.min(displayPriceCeilingConIGV, nextRaw);
    if (currentVal < displayPriceWithBaseConIGV - 0.005 && nextVal > displayPriceWithBaseConIGV + 0.001 && displayPriceWithBaseConIGV <= displayPriceCeilingConIGV + 0.005) {
      nextVal = displayPriceWithBaseConIGV;
    }
    applySyncedPrice(nextVal, "CON_IGV");
  };

  const handleNetoStepDown = () => {
    const currentVal = parseFloat(netoInputStr) || displayPriceWithBaseNeto;
    const nextVal = Math.max(displayPriceFloorNeto, Number((currentVal - 0.01).toFixed(2)));
    applySyncedPrice(nextVal, "NETO");
  };

  const handleNetoStepUp = () => {
    const currentVal = parseFloat(netoInputStr) || displayPriceWithBaseNeto;
    const nextVal = Math.min(displayPriceCeilingNeto, Number((currentVal + 0.01).toFixed(2)));
    applySyncedPrice(nextVal, "NETO");
  };

  const handleConfirm = () => {
    if (isExceedingCeiling || (activeFloorDisp > 0 && activeCurrentDispVal < activeFloorDisp - 0.005)) {
      return;
    }
    const targetKey = item.id || item.productCode || item.code || item.itemCode;
    if (onApplyDiscount && targetKey) {
      if (isNetoMode) {
        const cleanDisc = Number(Number(currentDisc).toFixed(4));
        const netUnitDisp = Number(displayFinalNetUnit.toFixed(2));
        const netUnitUsd = isSol ? Number((netUnitDisp / effectiveRate).toFixed(6)) : netUnitDisp;
        onApplyDiscount(targetKey, cleanDisc, null, null, {
          customPriceNeto: netUnitUsd,
          customPriceNetoSOL: isSol ? netUnitDisp : null,
        });
      } else if (Math.abs(displayFinalUnitPriceConIGV - displayPriceWithBaseConIGV) < 0.005) {
        onApplyDiscount(targetKey, 0, null, null, {
          customPriceNeto: null,
          customPriceNetoSOL: null,
        });
      } else {
        const cleanDisc = Number(Number(currentDisc).toFixed(4));
        const exactSolTarget = isSol ? Number(displayFinalUnitPriceConIGV.toFixed(2)) : null;
        onApplyDiscount(targetKey, cleanDisc, finalUnitPriceConIGV, exactSolTarget, {
          customPriceNeto: null,
          customPriceNetoSOL: null,
        });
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
                      {sym}{formatThousands(displayPriceWithBaseConIGV)}
                    </Text>
                    <Text fontSize="xs" fontWeight="700" color="gray.400">{code}</Text>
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
                    {sym}{formatThousands(displayPriceCeilingConIGV)} {code}
                  </Text>
                </Box>
              </Flex>
            </Box>

            {/* 2. CONTROL PRINCIPAL DE PRECIO: STEPPER [-] [S/|$ X.XX] [+] */}
            <Box bg="white" p={3.5} borderRadius="xl" border="1.5px solid" borderColor={isNetoMode ? "blue.300" : isSpecial ? "teal.300" : "emerald.200"} boxShadow="xs">
              <VStack align="stretch" spacing={1.5} mb={2.5}>
                <Flex justify="space-between" align="center" wrap="wrap" gap={1}>
                  <Text fontSize="11px" fontWeight="800" color="gray.700" textTransform="uppercase" letterSpacing="wide">
                    {isNetoEditorVisible ? "Edita Precio c/IGV o Precio Neto (OC)" : "¿A cuánto deseas vender (c/IGV)?"}
                  </Text>
                  <HStack spacing={1.5}>
                    {canEditNetPrice && (
                      <Button
                        size="xs"
                        variant={isNetoEditorVisible || isNetoMode ? "solid" : "outline"}
                        bg={isNetoEditorVisible || isNetoMode ? "#eff6ff" : "white"}
                        color={isNetoEditorVisible || isNetoMode ? "#1d4ed8" : "gray.600"}
                        border="1px solid"
                        borderColor={isNetoEditorVisible || isNetoMode ? "#93c5fd" : "gray.300"}
                        _hover={{ bg: "#eff6ff", borderColor: "#3b82f6", color: "#1d4ed8" }}
                        fontSize="10px"
                        fontWeight="800"
                        h="22px"
                        px={2}
                        leftIcon={isNetoEditorVisible ? <EyeOff size={12} /> : <Eye size={12} />}
                        rightIcon={!isNetoEditorVisible ? <Pencil size={11} /> : undefined}
                        onClick={() => setShowNetoEditor((prev) => !prev)}
                        title={isNetoEditorVisible ? "Ocultar editor de Precio Neto (OC)" : "Mostrar y editar Precio Unitario Neto (OC)"}
                      >
                        {isNetoEditorVisible ? "Ocultar Neto" : "Editar Neto"}
                      </Button>
                    )}
                    {(isNetoMode || (Math.abs(displayFinalUnitPriceConIGV - displayPriceWithBaseConIGV) > 0.009 && displayPriceWithBaseConIGV > 0)) && (
                      <Button
                        size="xs"
                        variant="outline"
                        colorScheme={isSpecial ? "teal" : "green"}
                        fontSize="10px"
                        h="22px"
                        px={2}
                        onClick={() => {
                          applySyncedPrice(displayPriceWithBaseConIGV, "CON_IGV");
                          setShowNetoEditor(false);
                        }}
                      >
                        ↺ Restablecer ({sym}{formatThousands(displayPriceWithBaseConIGV)})
                      </Button>
                    )}
                  </HStack>
                </Flex>

                <Flex justify="space-between" align="center" fontSize="11px" wrap="wrap" gap={1.5}>
                  <Text color="gray.500" fontWeight="600">
                    {isSpecial
                      ? "Piso Convenio SAP: "
                      : hasPromo
                        ? "Piso Oferta: "
                        : "Piso Mínimo (55%): "}
                    <Text as="span" fontWeight="800" color={isSpecial ? "teal.800" : "gray.800"}>
                      {isNetoEditorVisible
                        ? `${sym}${formatThousands(displayPriceFloorConIGV)} c/IGV · ${sym}${formatThousands(displayPriceFloorNeto)} neto`
                        : `${sym}${formatThousands(displayPriceFloorConIGV)} ${code} (Inc. IGV)`}
                    </Text>
                  </Text>
                  {isSpecial && (
                    <Badge colorScheme="teal" bg="teal.50" color="teal.700" border="1px solid" borderColor="teal.200" fontSize="9px" fontWeight="800" px={1.5} py={0.2} borderRadius="sm">
                      Tope Máximo SAP: {specialDisc}%
                    </Badge>
                  )}
                </Flex>
              </VStack>

              {/* Dos campos sincronizados editables a la vez: Precio c/IGV y Precio Neto (OC) */}
              <VStack spacing={2} align="stretch">
                {/* Campo 1: Precio Unitario c/IGV */}
                <Box
                  p={2}
                  borderRadius="xl"
                  bg={!isNetoMode ? (isExceedingCeiling ? "#fff1f2" : "#f0fdfa") : "gray.50"}
                  border="1.5px solid"
                  borderColor={!isNetoMode ? (isExceedingCeiling ? "#f43f5e" : "#0f766e") : "gray.200"}
                  transition="all 0.15s ease"
                  onClick={() => {
                    if (isNetoMode) {
                      setPriceMode("CON_IGV");
                      const curConIgv = parseFloat(conIgvInputStr) || displayFinalUnitPriceConIGV;
                      updateDiscFromDispValue(curConIgv, "CON_IGV");
                    }
                  }}
                >
                  {(isNetoEditorVisible || (canEditNetPrice && isNetoMode)) && (
                    <Flex justify="space-between" align="center" mb={1}>
                      <Text fontSize="10px" fontWeight="800" color={!isNetoMode ? "#115e59" : "gray.500"} textTransform="uppercase" letterSpacing="wide">
                        Precio Unitario c/IGV
                      </Text>
                      <Badge
                        fontSize="9px"
                        fontWeight="800"
                        px={1.5}
                        py={0.2}
                        borderRadius="sm"
                        bg={!isNetoMode ? "#0f766e" : "gray.200"}
                        color={!isNetoMode ? "white" : "gray.600"}
                      >
                        {!isNetoMode ? "✓ ACTIVO PARA SAP" : "Editar c/IGV"}
                      </Badge>
                    </Flex>
                  )}
                  <Flex align="center" justify="space-between" gap={1.5}>
                    <IconButton
                      icon={<Minus size={16} strokeWidth={2.5} />}
                      aria-label="Disminuir precio c/IGV"
                      onClick={(e) => { e.stopPropagation(); handleConIgvStepDown(); }}
                      isDisabled={displayFinalUnitPriceConIGV <= displayPriceFloorConIGV + 0.001}
                      w="36px"
                      h="36px"
                      flexShrink={0}
                      borderRadius="lg"
                      bg="white"
                      color="#be123c"
                      boxShadow="xs"
                      border="1.5px solid"
                      borderColor="#fecdd3"
                      _hover={{ bg: "#fff1f2", borderColor: "#f43f5e", color: "#9f1239" }}
                      _disabled={{ opacity: 0.35, cursor: "not-allowed", borderColor: "gray.200", color: "gray.400" }}
                    />
                    <HStack spacing={1} justify="center" flex={1} minW={0}>
                      <Text fontSize="lg" fontWeight="700" color="gray.400" userSelect="none">{sym.trim()}</Text>
                      <Input
                        maxW="110px"
                        h="36px"
                        border="none"
                        p={0}
                        type="text"
                        inputMode="decimal"
                        value={conIgvInputStr}
                        onChange={handleConIgvInputChange}
                        onBlur={handleConIgvBlur}
                        onFocus={(e) => { setPriceMode("CON_IGV"); e.target.select(); }}
                        textAlign="center"
                        fontWeight="900"
                        fontSize={{ base: "lg", sm: "xl" }}
                        bg="transparent"
                        _focus={{ boxShadow: "none" }}
                        color={!isNetoMode && isExceedingCeiling ? "#be123c" : "#0f172a"}
                        fontFamily="mono"
                      />
                      <Text fontSize="xs" fontWeight="700" color={!isNetoMode ? "#0f766e" : "gray.400"} userSelect="none" whiteSpace="nowrap">
                        {code} c/IGV
                      </Text>
                    </HStack>
                    <IconButton
                      icon={<Plus size={16} strokeWidth={2.5} />}
                      aria-label="Aumentar precio c/IGV"
                      onClick={(e) => { e.stopPropagation(); handleConIgvStepUp(); }}
                      isDisabled={displayFinalUnitPriceConIGV >= displayPriceCeilingConIGV}
                      w="36px"
                      h="36px"
                      flexShrink={0}
                      borderRadius="lg"
                      bg="white"
                      color="#047857"
                      boxShadow="xs"
                      border="1.5px solid"
                      borderColor="#a7f3d0"
                      _hover={{ bg: "#ecfdf5", borderColor: "#10b981", color: "#064e3b" }}
                      _disabled={{ opacity: 0.35, cursor: "not-allowed", borderColor: "gray.200", color: "gray.400" }}
                    />
                  </Flex>
                </Box>

                {/* Campo 2: Precio Unitario Neto (OC sin IGV) — desplegable con botón ojito/lápiz */}
                {isNetoEditorVisible && (
                  <Box
                    p={2}
                    borderRadius="xl"
                    bg={isNetoMode ? (isExceedingCeiling ? "#fff1f2" : "#eff6ff") : "gray.50"}
                    border="1.5px solid"
                    borderColor={isNetoMode ? (isExceedingCeiling ? "#f43f5e" : "#1d4ed8") : "gray.200"}
                    transition="all 0.15s ease"
                    onClick={() => {
                      if (!isNetoMode) {
                        setPriceMode("NETO");
                        const curNeto = parseFloat(netoInputStr) || displayFinalNetUnit;
                        updateDiscFromDispValue(curNeto, "NETO");
                      }
                    }}
                  >
                    <Flex justify="space-between" align="center" mb={1}>
                      <Text fontSize="10px" fontWeight="800" color={isNetoMode ? "#1e40af" : "gray.500"} textTransform="uppercase" letterSpacing="wide">
                        Precio Unitario Neto (OC sin IGV)
                      </Text>
                      <Badge
                        fontSize="9px"
                        fontWeight="800"
                        px={1.5}
                        py={0.2}
                        borderRadius="sm"
                        bg={isNetoMode ? "#1d4ed8" : "gray.200"}
                        color={isNetoMode ? "white" : "gray.600"}
                      >
                        {isNetoMode ? "✓ ACTIVO PARA SAP" : "Editar Neto OC"}
                      </Badge>
                    </Flex>
                    <Flex align="center" justify="space-between" gap={1.5}>
                      <IconButton
                        icon={<Minus size={16} strokeWidth={2.5} />}
                        aria-label="Disminuir precio neto"
                        onClick={(e) => { e.stopPropagation(); handleNetoStepDown(); }}
                        isDisabled={displayFinalNetUnit <= displayPriceFloorNeto + 0.001}
                        w="36px"
                        h="36px"
                        flexShrink={0}
                        borderRadius="lg"
                        bg="white"
                        color="#be123c"
                        boxShadow="xs"
                        border="1.5px solid"
                        borderColor="#fecdd3"
                        _hover={{ bg: "#fff1f2", borderColor: "#f43f5e", color: "#9f1239" }}
                        _disabled={{ opacity: 0.35, cursor: "not-allowed", borderColor: "gray.200", color: "gray.400" }}
                      />
                      <HStack spacing={1} justify="center" flex={1} minW={0}>
                        <Text fontSize="lg" fontWeight="700" color="gray.400" userSelect="none">{sym.trim()}</Text>
                        <Input
                          maxW="110px"
                          h="36px"
                          border="none"
                          p={0}
                          type="text"
                          inputMode="decimal"
                          value={netoInputStr}
                          onChange={handleNetoInputChange}
                          onBlur={handleNetoBlur}
                          onFocus={(e) => { setPriceMode("NETO"); e.target.select(); }}
                          textAlign="center"
                          fontWeight="900"
                          fontSize={{ base: "lg", sm: "xl" }}
                          bg="transparent"
                          _focus={{ boxShadow: "none" }}
                          color={isNetoMode && isExceedingCeiling ? "#be123c" : "#0f172a"}
                          fontFamily="mono"
                        />
                        <Text fontSize="xs" fontWeight="700" color={isNetoMode ? "#1d4ed8" : "gray.400"} userSelect="none" whiteSpace="nowrap">
                          {code} neto
                        </Text>
                      </HStack>
                      <IconButton
                        icon={<Plus size={16} strokeWidth={2.5} />}
                        aria-label="Aumentar precio neto"
                        onClick={(e) => { e.stopPropagation(); handleNetoStepUp(); }}
                        isDisabled={displayFinalNetUnit >= displayPriceCeilingNeto}
                        w="36px"
                        h="36px"
                        flexShrink={0}
                        borderRadius="lg"
                        bg="white"
                        color="#047857"
                        boxShadow="xs"
                        border="1.5px solid"
                        borderColor="#a7f3d0"
                        _hover={{ bg: "#ecfdf5", borderColor: "#10b981", color: "#064e3b" }}
                        _disabled={{ opacity: 0.35, cursor: "not-allowed", borderColor: "gray.200", color: "gray.400" }}
                      />
                    </Flex>
                  </Box>
                )}
              </VStack>
            </Box>

            {/* 3. CAJA DE DESGLOSE / PREVIEW TRADUCIDO EN TIEMPO REAL */}
            <Box bg="white" p={3} borderRadius="xl" border="1px solid" borderColor={isNetoMode ? "blue.200" : "gray.200"} boxShadow="xs">
              <Flex justify="space-between" align="center" wrap="wrap" gap={1.5} mb={1.5}>
                <Text fontSize="10.5px" fontWeight="800" color={isNetoMode ? "blue.800" : "gray.700"} textTransform="uppercase" letterSpacing="wide">
                  {isNetoMode ? "📋 Cálculo Exacto Orden de Compra (Neto → IGV)" : "💡 Desglose de Venta (c/IGV) vs SAP (Neto)"}
                </Text>
                {qty > 1 && (
                  <Badge colorScheme={isNetoMode ? "blue" : "emerald"} bg={isNetoMode ? "#eff6ff" : "#ecfdf5"} color={isNetoMode ? "#1e40af" : "#065f46"} border="1px solid" borderColor={isNetoMode ? "#93c5fd" : "#a7f3d0"} fontSize="10px" fontWeight="800" px={2} py={0.5} borderRadius="full">
                    Total {qty} uds c/IGV: {sym}{formatThousands(displayFinalLineTotalConIGV)}
                  </Badge>
                )}
              </Flex>

              {isNetoMode ? (
                <VStack align="stretch" spacing={1} fontSize="11px">
                  <Flex justify="space-between" align="center" wrap="wrap" gap={1}>
                    <Text color="gray.600">
                      Base sin IGV (SAP):{" "}
                      <Text as="strong" color="#0f172a" fontFamily="mono">
                        {sym}{formatThousands(displayFinalNetUnit)} × {qty} = {sym}{formatThousands(displayNetLineTotal)}
                      </Text>
                    </Text>
                    <Text color="gray.600">
                      IGV (18%):{" "}
                      <Text as="strong" color="#0f172a" fontFamily="mono">
                        +{sym}{formatThousands(displayNetLineTax)}
                      </Text>
                    </Text>
                  </Flex>
                  <Flex justify="space-between" align="center" wrap="wrap" gap={1}>
                    <Text color="gray.700">
                      Total c/IGV ({qty} {qty === 1 ? "ud" : "uds"}):{" "}
                      <Text as="strong" color="#1d4ed8" fontFamily="mono">
                        {sym}{formatThousands(displayNetLineGross)}
                      </Text>
                    </Text>
                    <Text color="gray.500" fontSize="10.5px">
                      Ref. Unitario c/IGV:{" "}
                      <Text as="strong" color="gray.700" fontFamily="mono">
                        {sym}{formatThousands(displayRefUnitConIGVExact, displayRefUnitConIGVExact % 0.01 !== 0 ? 3 : 2)}
                      </Text>
                    </Text>
                  </Flex>
                </VStack>
              ) : (
                <Flex justify="space-between" align="center" wrap="wrap" gap={2} fontSize="11px">
                  <Text color="gray.700">
                    Precio c/IGV: <Text as="strong" color="#047857" fontFamily="mono">{sym}{formatThousands(displayFinalUnitPriceConIGV)}</Text>
                  </Text>
                  <Text color="gray.300">•</Text>
                  <Text color="gray.600">
                    Base sin IGV (SAP): <Text as="strong" color="#0f172a" fontFamily="mono">{sym}{formatThousands(displayFinalUnitPriceSinIGV)}</Text>
                  </Text>
                  <Text color="gray.300">•</Text>
                  <Text color="gray.600">
                    IGV (18%): <Text as="strong" color="#0f172a" fontFamily="mono">+{sym}{formatThousands(displayCalculatedTax)}</Text>
                  </Text>
                </Flex>
              )}

              <Text fontSize="10.5px" color="gray.500" mt={2} pt={1.5} borderTop="1px dashed" borderColor="gray.200">
                Descuento total equivalente: <Text as="strong" color="gray.800">{formatUiDecimal2(effectiveTotalDiscPct)}%</Text> sobre lista ({sym}{formatThousands(displayBasePriceConIGV)} c/IGV / {sym}{formatThousands(displayBasePrice)} sin IGV)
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
                        ? (isSpecial ? `Supera descuento de convenio (mínimo ${sym}${formatThousands(displayPriceFloorConIGV)} ${code})` : `Supera el límite (mínimo ${sym}${formatThousands(displayPriceFloorConIGV)} ${code})`)
                        : requiresApproval
                        ? (isSpecial ? `Rebaja bajo precio de convenio (${formatUiDecimal2(effectiveTotalDiscPct)}% desc.)` : `Requiere Aprobación Comercial (${formatUiDecimal2(effectiveTotalDiscPct)}% desc.)`)
                        : isPriceDiscounted
                        ? `Rebaja a ${sym}${formatThousands(displayFinalUnitPriceConIGV)} (Aprobación directa)`
                        : isPriceHigher
                        ? `Aumento a ${sym}${formatThousands(displayFinalUnitPriceConIGV)} (Mayor margen)`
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
                            ? `El convenio en SAP B1 solo autoriza hasta ${applicableCeiling}% de descuento (${sym}${formatThousands(displayPriceFloorConIGV)} ${code}). No se permite rebajar más allá del convenio.`
                            : hasPromo
                            ? `Precio mínimo delimitado por la promoción (${sym}${formatThousands(displayPriceFloorConIGV)} ${code}).`
                            : `El descuento comercial máximo permitido es ${applicableCeiling}%.`)
                        : requiresApproval
                        ? (isSpecial ? "Al superar el descuento de convenio se requerirá validación comercial." : "Al superar el 50% de descuento se enviará a validación comercial.")
                        : (isSpecial ? "Convenio corporativo oficial autorizado en SAP. Pase directo." : "Pase directo a SAP sin necesidad de aprobación previa.")}
                    </Text>
                  </Box>
                </HStack>

                <Box textAlign="right" flexShrink={0}>
                  <Text fontSize="10px" color="gray.500" fontWeight="700" textTransform="uppercase">
                    {isNetoMode ? "P. Unitario Neto" : "P. Unitario c/IGV"}
                  </Text>
                  <Text fontSize="md" fontWeight="900" color="gray.900" fontFamily="mono">
                    {sym}{formatThousands(isNetoMode ? displayFinalNetUnit : displayFinalUnitPriceConIGV)}
                  </Text>
                </Box>
              </Flex>

              {qty > 1 && (
                <Flex justify="space-between" align="center" mt={2} pt={2} borderTop="1px dashed" borderColor="rgba(0,0,0,0.1)" fontSize="11px">
                  <Text color="gray.600" fontWeight="600">
                    Total en la cotización ({qty} unidades con IGV):
                  </Text>
                  <Text fontWeight="800" color="gray.800" fontFamily="mono">
                    {sym}{formatThousands(displayFinalLineTotalConIGV)} {code}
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
            Confirmar Precio ({sym}{formatThousands(isNetoMode ? displayFinalNetUnit : displayFinalUnitPriceConIGV)}{isNetoMode ? " neto" : ""})
          </Button>
        </Flex>
      </ModalContent>
    </Modal>
  );
}

export default DiscountPopoverModal;
