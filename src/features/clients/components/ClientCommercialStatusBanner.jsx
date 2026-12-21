import {
  Badge,
  Box,
  Flex,
  HStack,
  Icon,
  Skeleton,
  Text,
  VStack,
} from "@chakra-ui/react";
import {
  FiAlertTriangle,
  FiCheckCircle,
  FiCompass,
  FiTag,
} from "react-icons/fi";
import {
  buildLocalProspectStatus,
  getVisitPurposeMeta,
} from "../../checkinout/utils/visitMetadata";

function formatDmy(isoDate) {
  if (!isoDate) return "";
  const clean = String(isoDate).slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return clean;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function ClientCommercialStatusBanner({
  commercialStatus = null,
  visitPurpose = "",
  isLoading = false,
  isNewClient = false,
  compact = false,
}) {
  const effectiveStatus =
    commercialStatus || (isNewClient ? buildLocalProspectStatus() : null);
  const purposeMeta = getVisitPurposeMeta(visitPurpose);

  if (isLoading && !effectiveStatus) {
    return <Skeleton height={compact ? "44px" : "68px"} borderRadius="xl" w="full" />;
  }

  if (!effectiveStatus) return null;

  const isInactive = effectiveStatus.segment === "INACTIVO_6M";
  const isProspect = effectiveStatus.segment === "PROSPECTO";

  const tone = isInactive
    ? {
        bg: "orange.50",
        border: "orange.300",
        badgeScheme: "orange",
        icon: FiAlertTriangle,
        iconBg: "orange.500",
        titleColor: "orange.900",
        subColor: "orange.800",
        badgeText: "INACTIVO +6 MESES",
      }
    : isProspect
      ? {
          bg: "purple.50",
          border: "purple.300",
          badgeScheme: "purple",
          icon: FiCompass,
          iconBg: "purple.500",
          titleColor: "purple.900",
          subColor: "purple.800",
          badgeText: "PROSPECTO SIN FACTURAR",
        }
      : {
          bg: "green.50",
          border: "green.200",
          badgeScheme: "green",
          icon: FiCheckCircle,
          iconBg: "green.600",
          titleColor: "green.900",
          subColor: "green.800",
          badgeText: "CLIENTE ACTIVO",
        };

  const lastDateDmy = formatDmy(effectiveStatus.lastPurchaseDate);
  const headline = isInactive
    ? `Cliente dejó de comprar hace ${effectiveStatus.elapsedLabel || "más de 6 meses"}`
    : isProspect
      ? "Cliente prospecto — aún no registra facturación en SAP"
      : effectiveStatus.daysSinceLastPurchase === 0
        ? "Última compra registrada hoy"
        : `Última compra hace ${effectiveStatus.elapsedLabel || `${effectiveStatus.daysSinceLastPurchase ?? 0} días`}`;

  const subtextParts = [];
  if (isInactive) {
    if (lastDateDmy) subtextParts.push(`Última factura: ${lastDateDmy}`);
    if (effectiveStatus.daysSinceLastPurchase != null) {
      subtextParts.push(`${effectiveStatus.daysSinceLastPurchase} días sin comprar`);
    }
    if (effectiveStatus.totalInvoices > 0) {
      subtextParts.push(`${effectiveStatus.totalInvoices} facturas históricas`);
    }
  } else if (isProspect) {
    subtextParts.push("Ideal para seguimiento comercial o primera venta.");
  } else {
    if (lastDateDmy) subtextParts.push(`Última factura: ${lastDateDmy}`);
    if (effectiveStatus.totalInvoices > 0) {
      subtextParts.push(`${effectiveStatus.totalInvoices} facturas registradas`);
    }
  }

  const subtext = subtextParts.join(" · ");

  return (
    <Box
      bg={tone.bg}
      border="1.5px solid"
      borderColor={tone.border}
      borderRadius={compact ? "xl" : "2xl"}
      px={compact ? 3 : { base: 3.5, md: 4 }}
      py={compact ? 2.5 : { base: 3, md: 3.5 }}
      w="full"
      boxShadow={compact ? "none" : "0 4px 12px rgba(0, 0, 0, 0.04)"}
    >
      <Flex
        direction={{ base: "column", sm: "row" }}
        justify="space-between"
        align={{ base: "flex-start", sm: "center" }}
        gap={compact ? 2 : 3}
      >
        <HStack spacing={compact ? 2.5 : 3} align="flex-start" flex={1} minW={0}>
          <Flex
            w={compact ? "28px" : "36px"}
            h={compact ? "28px" : "36px"}
            borderRadius={compact ? "lg" : "xl"}
            bg={tone.iconBg}
            color="white"
            align="center"
            justify="center"
            flexShrink={0}
            mt={0.5}
          >
            <Icon as={tone.icon} boxSize={compact ? 4 : 5} />
          </Flex>

          <VStack align="flex-start" spacing={0.5} minW={0}>
            <HStack spacing={2} flexWrap="wrap">
              <Badge
                colorScheme={tone.badgeScheme}
                variant="solid"
                borderRadius="full"
                px={2}
                py={0.2}
                fontSize="9px"
                fontWeight="800"
                letterSpacing="0.4px"
              >
                {tone.badgeText}
              </Badge>
              {compact && purposeMeta && (
                <Badge
                  colorScheme={purposeMeta.colorScheme}
                  variant="subtle"
                  borderRadius="full"
                  px={2}
                  py={0.2}
                  fontSize="9px"
                  fontWeight="700"
                >
                  {purposeMeta.shortLabel}
                </Badge>
              )}
            </HStack>

            <Text
              fontSize={compact ? "xs" : { base: "sm", md: "md" }}
              fontWeight="800"
              color={tone.titleColor}
              lineHeight="1.25"
            >
              {headline}
            </Text>

            {subtext && (
              <Text fontSize={compact ? "11px" : "xs"} color={tone.subColor} fontWeight="600">
                {subtext}
              </Text>
            )}
          </VStack>
        </HStack>

        {!compact && purposeMeta && (
          <HStack
            spacing={1.5}
            bg="white"
            border="1px solid"
            borderColor="gray.200"
            px={3}
            py={1.5}
            borderRadius="full"
            flexShrink={0}
          >
            <Icon as={FiTag} boxSize={3.5} color={purposeMeta.accentHex} />
            <Text fontSize="xs" fontWeight="800" color="gray.800" whiteSpace="nowrap">
              Visita actual: {purposeMeta.label}
            </Text>
          </HStack>
        )}
      </Flex>
    </Box>
  );
}
