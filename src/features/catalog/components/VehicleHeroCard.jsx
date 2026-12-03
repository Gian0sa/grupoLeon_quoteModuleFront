import React, { useEffect, useState } from "react";
import { Box, Flex, HStack, VStack, Text, Badge, Image, Divider, Spinner } from "@chakra-ui/react";
import { Car, CheckCircle2, Layers, Package } from "lucide-react";

export function BrandLogoBadge({ logoUrl, brandName, size = "28px" }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  if (logoUrl && !failed) {
    return (
      <Flex
        w={size}
        h={size}
        borderRadius="lg"
        bg="white"
        border="1px solid"
        borderColor="gray.200"
        align="center"
        justify="center"
        p="3px"
        flexShrink={0}
        overflow="hidden"
      >
        <Image
          src={logoUrl}
          alt={brandName || "Marca"}
          w="full"
          h="full"
          objectFit="contain"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      </Flex>
    );
  }

  const initials = String(brandName || "V")
    .trim()
    .slice(0, 2)
    .toUpperCase();

  return (
    <Flex
      w={size}
      h={size}
      borderRadius="lg"
      bg="green.50"
      border="1px solid"
      borderColor="green.200"
      color="green.800"
      align="center"
      justify="center"
      fontSize="10px"
      fontWeight="900"
      flexShrink={0}
    >
      {initials}
    </Flex>
  );
}

export default function VehicleHeroCard({
  visual,
  make = "",
  model = "",
  year = "",
  motor = "",
  isLoadingVisual = false,
  hasSearched = false,
  totalProducts = 0,
  inStockCount = 0,
  kitsCount = 0,
  activeFilter = "all",
  onSelectFilter = null,
}) {
  const [primaryFailed, setPrimaryFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setPrimaryFailed(false);
    setFallbackFailed(false);
  }, [visual?.imageUrl, visual?.fallbackImageUrl]);

  const displayMake = String(make || visual?.make || "").trim();
  const displayModel = String(model || visual?.model || "").trim();
  const displayTitle = displayModel ? `${displayMake} ${displayModel}` : displayMake || "Selecciona un vehículo";
  const bodyLabel = visual?.bodyLabel || "Vehículo";

  const showingFallback = primaryFailed || !visual?.imageUrl;
  const activeImageUrl = !showingFallback
    ? visual?.imageUrl
    : !fallbackFailed
      ? visual?.fallbackImageUrl
      : null;

  const isStudio3D =
    !activeImageUrl ||
    activeImageUrl.includes("/vehicles_3d/") ||
    (!visual?.isRealModelPhoto && showingFallback);

  return (
    <Box
      bg="white"
      border="1px solid"
      borderColor="gray.200"
      borderRadius="2xl"
      overflow="hidden"
      boxShadow="sm"
    >
      <Flex
        direction={{ base: "column", md: "row" }}
        align="stretch"
        justify="space-between"
      >
        {/* Escenario visual del vehículo (Foto real del modelo en BD o Render 3D en DO Spaces CDN) */}
        <Flex
          flex={{ base: "none", md: "0 0 380px" }}
          bg="white"
          align="center"
          justify="center"
          px={isStudio3D ? { base: 4, md: 6 } : 3}
          py={isStudio3D ? { base: 3, md: 4 } : 3}
          position="relative"
          borderBottom={{ base: "1px solid", md: "none" }}
          borderRight={{ base: "none", md: "1px solid" }}
          borderColor="gray.100"
          minH={{ base: "165px", md: "185px" }}
        >
          {activeImageUrl ? (
            <Image
              key={activeImageUrl}
              src={activeImageUrl}
              alt={`${displayTitle} - ${bodyLabel}`}
              maxH={{ base: "145px", md: "165px" }}
              w="full"
              objectFit={isStudio3D ? "contain" : "cover"}
              borderRadius={isStudio3D ? "none" : "xl"}
              style={isStudio3D ? { mixBlendMode: "multiply" } : undefined}
              transition="transform 0.25s ease"
              _hover={{ transform: "scale(1.02)" }}
              onError={() => {
                if (!primaryFailed) {
                  setPrimaryFailed(true);
                } else {
                  setFallbackFailed(true);
                }
              }}
            />
          ) : (
            <Flex
              w="full"
              h="130px"
              align="center"
              justify="center"
              color="gray.300"
              direction="column"
              gap={1}
            >
              <Car size={44} />
              <Text fontSize="xs" color="gray.400" fontWeight="700">
                {bodyLabel}
              </Text>
            </Flex>
          )}

          {/* Badge discreto de carrocería */}
          <Badge
            position="absolute"
            top={3}
            left={3}
            bg="whiteAlpha.900"
            color="gray.800"
            border="1px solid"
            borderColor="gray.200"
            px={2.5}
            py={0.5}
            borderRadius="full"
            fontSize="10px"
            fontWeight="800"
            letterSpacing="wide"
            boxShadow="xs"
          >
            {bodyLabel}
          </Badge>

          {isLoadingVisual && (
            <HStack
              position="absolute"
              bottom={2.5}
              right={2.5}
              bg="whiteAlpha.900"
              border="1px solid"
              borderColor="green.200"
              px={2}
              py={0.5}
              borderRadius="full"
              spacing={1.5}
              boxShadow="xs"
            >
              <Spinner size="xs" color="green.600" />
              <Text fontSize="10px" fontWeight="700" color="green.800">
                Cargando modelo...
              </Text>
            </HStack>
          )}
        </Flex>

        {/* Información institucional + métricas SAP */}
        <Flex
          flex="1"
          direction="column"
          justify="space-between"
          p={{ base: 4, md: 5 }}
          bg="linear-gradient(180deg, #ffffff 0%, #f8faf9 100%)"
          gap={3}
        >
          <VStack align="start" spacing={2}>
            <HStack spacing={3} align="center" wrap="wrap">
              <BrandLogoBadge
                logoUrl={visual?.logoUrl}
                brandName={displayMake}
                size="40px"
              />
              <VStack align="start" spacing={0}>
                <HStack spacing={2} wrap="wrap">
                  <Text
                    fontSize={{ base: "lg", md: "xl" }}
                    fontWeight="900"
                    color="gray.900"
                    lineHeight="1.15"
                    letterSpacing="tight"
                  >
                    {displayTitle}
                  </Text>
                  {year && (
                    <Badge
                      bg="green.700"
                      color="white"
                      px={2.5}
                      py={0.5}
                      borderRadius="full"
                      fontSize="11px"
                      fontWeight="800"
                    >
                      Año {year}
                    </Badge>
                  )}
                  {motor && (
                    <Badge
                      bg="green.50"
                      color="green.800"
                      border="1px solid"
                      borderColor="green.300"
                      px={2.5}
                      py={0.5}
                      borderRadius="full"
                      fontSize="11px"
                      fontWeight="800"
                    >
                      Motor {motor}
                    </Badge>
                  )}
                </HStack>
                <Text fontSize="xs" color="gray.500" fontWeight="600">
                  {displayModel
                    ? `Segmento ${bodyLabel} · Compatibilidad Kodo + Stock SAP en tiempo real`
                    : `Mostrando categoría base (${bodyLabel}) · Selecciona un modelo para ver su ficha visual y kits`}
                </Text>
              </VStack>
            </HStack>
          </VStack>

          <Divider borderColor="gray.200" />

          {hasSearched ? (
            <HStack spacing={{ base: 2, sm: 3 }} wrap="wrap" align="center">
              {[
                {
                  key: "in_stock",
                  count: inStockCount,
                  label: "Con stock SAP",
                  icon: <CheckCircle2 size={15} />,
                  idleBg: "green.50",
                  idleBorder: "green.200",
                  idleIconColor: "green.700",
                  idleNumColor: "green.900",
                  idleLabelColor: "green.700",
                  activeBg: "#126C36",
                  activeBorder: "#0e572b",
                },
                {
                  key: "all_parts",
                  count: totalProducts,
                  label: "Repuestos compatibles",
                  icon: <Package size={15} />,
                  idleBg: "white",
                  idleBorder: "gray.200",
                  idleIconColor: "gray.600",
                  idleNumColor: "gray.900",
                  idleLabelColor: "gray.600",
                  activeBg: "gray.800",
                  activeBorder: "gray.900",
                },
                {
                  key: "kits",
                  count: kitsCount,
                  label: "Kits de mantenimiento",
                  icon: <Layers size={15} />,
                  idleBg: "white",
                  idleBorder: "gray.200",
                  idleIconColor: "green.700",
                  idleNumColor: "gray.900",
                  idleLabelColor: "gray.600",
                  activeBg: "#126C36",
                  activeBorder: "#0e572b",
                },
              ].map((pill) => {
                const isClickable = typeof onSelectFilter === "function";
                const isActive = isClickable && activeFilter === pill.key;
                return (
                  <HStack
                    key={pill.key}
                    as={isClickable ? "button" : "div"}
                    type={isClickable ? "button" : undefined}
                    onClick={isClickable ? () => onSelectFilter(pill.key) : undefined}
                    aria-pressed={isClickable ? isActive : undefined}
                    bg={isActive ? pill.activeBg : pill.idleBg}
                    border="1.5px solid"
                    borderColor={isActive ? pill.activeBorder : pill.idleBorder}
                    px={3}
                    py={1.5}
                    borderRadius="xl"
                    spacing={2}
                    cursor={isClickable ? "pointer" : "default"}
                    transition="all 0.15s ease"
                    boxShadow={isActive ? "sm" : "none"}
                    _hover={
                      isClickable
                        ? {
                            borderColor: isActive ? pill.activeBorder : "green.500",
                            boxShadow: "sm",
                            transform: "translateY(-1px)",
                          }
                        : undefined
                    }
                  >
                    <Box color={isActive ? "white" : pill.idleIconColor}>
                      {pill.icon}
                    </Box>
                    <VStack align="start" spacing={0}>
                      <Text
                        fontSize="sm"
                        fontWeight="900"
                        color={isActive ? "white" : pill.idleNumColor}
                        lineHeight="1"
                      >
                        {pill.count}
                      </Text>
                      <Text
                        fontSize="10px"
                        fontWeight="700"
                        color={isActive ? "whiteAlpha.900" : pill.idleLabelColor}
                      >
                        {pill.label}
                      </Text>
                    </VStack>
                  </HStack>
                );
              })}
              {typeof onSelectFilter === "function" && activeFilter !== "all" && (
                <Box
                  as="button"
                  type="button"
                  onClick={() => onSelectFilter("all")}
                  fontSize="11px"
                  fontWeight="800"
                  color="green.700"
                  px={2}
                  py={1}
                  borderRadius="lg"
                  _hover={{ bg: "green.50", textDecoration: "underline" }}
                >
                  Ver todo
                </Box>
              )}
            </HStack>
          ) : (
            <HStack spacing={2} color="gray.600">
              <Box w="8px" h="8px" borderRadius="full" bg="green.500" />
              <Text fontSize="xs" fontWeight="600">
                Presiona <strong>Buscar por vehículo</strong> para ver kits de mantenimiento y repuestos con stock real en SAP.
              </Text>
            </HStack>
          )}
        </Flex>
      </Flex>
    </Box>
  );
}
