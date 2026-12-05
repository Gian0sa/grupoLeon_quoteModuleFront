import React from "react";
import { Badge, Box, Button, Flex, HStack, Image, SimpleGrid, Text, VStack } from "@chakra-ui/react";
import { Layers, Package, Search } from "lucide-react";

export function SapClasificacionBadge({ rotacion = null, fontSize = "9px" }) {
  const clean = String(rotacion || "").trim().toUpperCase();
  if (!clean) return null;
  const palette = {
    A: { bg: "#15803d", label: "Alta" },
    B: { bg: "#22c55e", label: "Media-Alta" },
    C: { bg: "#f97316", label: "Media" },
    D: { bg: "#dc2626", label: "Baja" },
    N: { bg: "#334155", label: "Nuevo" },
  };
  const cfg = palette[clean] || { bg: "#64748b", label: "SAP" };
  return (
    <Badge
      bg={cfg.bg}
      color="white"
      fontSize={fontSize}
      fontWeight="900"
      minW="17px"
      h="17px"
      px={1.5}
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      lineHeight="1"
      borderRadius="full"
      title={`Clasificación SAP (Rotación): ${clean} (${cfg.label})`}
      flexShrink={0}
    >
      {clean}
    </Badge>
  );
}

export const SET_ROLE_FILTER_OPTIONS = [
  { key: "all", label: "Todos" },
  { key: "set", label: "Set completo" },
  { key: "primario", label: "Primario" },
  { key: "secundario", label: "Secundario" },
];

export function getSetRoleBadgeStyle(setRole) {
  if (setRole === "Set completo") {
    return {
      label: "SET COMPLETO",
      shortLabel: "SET",
      bg: "purple.50",
      color: "purple.800",
      borderColor: "purple.200",
    };
  }
  if (setRole === "Primario") {
    return {
      label: "PRIMARIO",
      shortLabel: "PRIM.",
      bg: "blue.50",
      color: "blue.800",
      borderColor: "blue.200",
    };
  }
  if (setRole === "Secundario") {
    return {
      label: "SECUNDARIO",
      shortLabel: "SEC.",
      bg: "teal.50",
      color: "teal.800",
      borderColor: "teal.200",
    };
  }
  return null;
}

export function matchesSetRoleFilter(item, roleFilter = "all") {
  if (!roleFilter || roleFilter === "all") return true;
  if (roleFilter === "set") {
    return item?.setRole === "Set completo" || Boolean(item?.isSet);
  }
  if (roleFilter === "primario") {
    return item?.setRole === "Primario";
  }
  if (roleFilter === "secundario") {
    return item?.setRole === "Secundario";
  }
  return true;
}

export function countSetRoles(items = []) {
  let setCount = 0;
  let primarioCount = 0;
  let secundarioCount = 0;
  for (const it of items || []) {
    if (!it) continue;
    if (it.setRole === "Set completo" || (it.isSet && !it.setRole)) setCount++;
    else if (it.setRole === "Primario") primarioCount++;
    else if (it.setRole === "Secundario") secundarioCount++;
  }
  return {
    all: (items || []).length,
    set: setCount,
    primario: primarioCount,
    secundario: secundarioCount,
    hasRoles: [setCount, primarioCount, secundarioCount].filter((c) => c > 0).length >= 2,
  };
}

export function SetRoleBadge({ setRole, fontSize = "9.5px" }) {
  const style = getSetRoleBadgeStyle(setRole);
  if (!style) return null;
  return (
    <Badge
      bg={style.bg}
      color={style.color}
      border="1px solid"
      borderColor={style.borderColor}
      fontSize={fontSize}
      fontWeight="800"
      px={1.5}
      borderRadius="md"
    >
      {style.label}
    </Badge>
  );
}

export function SetRoleFilterPills({ value = "all", onChange, counts, size = "xs" }) {
  if (!counts || !counts.hasRoles) return null;
  return (
    <HStack spacing={1.5} wrap="wrap">
      {SET_ROLE_FILTER_OPTIONS.map((opt) => {
        const count = counts[opt.key] ?? 0;
        if (opt.key !== "all" && count === 0) return null;
        const active = value === opt.key;
        return (
          <Button
            key={opt.key}
            size={size}
            h="24px"
            px={2.5}
            borderRadius="full"
            fontWeight="800"
            fontSize="11px"
            variant={active ? "solid" : "outline"}
            bg={active ? "#126C36" : "white"}
            color={active ? "white" : "gray.700"}
            borderColor={active ? "#126C36" : "gray.300"}
            _hover={{ bg: active ? "#0e572b" : "gray.100" }}
            onClick={() => onChange(opt.key === value && opt.key !== "all" ? "all" : opt.key)}
          >
            {opt.label} ({count})
          </Button>
        );
      })}
    </HStack>
  );
}

export function SetPartsCompactList({
  parts = [],
  onSelectPartCode = null,
  onFilterRole = null,
  activeRoleFilter = "all",
  columns = 1,
}) {
  if (!Array.isArray(parts) || parts.length === 0) return null;
  return (
    <SimpleGrid columns={columns} spacing={1.5} w="full">
      {parts.map((pt, idx) => {
        const isSec = pt.role === "Secundario";
        const roleFilterKey = isSec ? "secundario" : "primario";
        const isActive = activeRoleFilter === roleFilterKey;
        const sapStock = pt.sapMatch ? Number(pt.sapMatch.stockDisponible || 0) : null;
        return (
          <Flex
            key={`${pt.role}-${pt.code}-${idx}`}
            align="center"
            justify="space-between"
            gap={2}
            bg={isActive ? (isSec ? "teal.50" : "blue.50") : "gray.50"}
            border="1px solid"
            borderColor={isActive ? (isSec ? "teal.400" : "blue.400") : "gray.200"}
            borderRadius="lg"
            px={2}
            py={1.5}
            cursor={onFilterRole || onSelectPartCode ? "pointer" : "default"}
            transition="all 0.12s"
            _hover={
              onFilterRole || onSelectPartCode
                ? { borderColor: isSec ? "teal.400" : "blue.400", bg: isSec ? "teal.50" : "blue.50" }
                : undefined
            }
            onClick={() => {
              if (onFilterRole) {
                onFilterRole(isActive ? "all" : roleFilterKey);
              } else if (onSelectPartCode && pt.code) {
                onSelectPartCode(pt.code);
              }
            }}
            title={
              onFilterRole
                ? `Filtrar equivalentes de ${pt.role}: ${pt.code}`
                : onSelectPartCode
                  ? `Buscar código ${pt.code}`
                  : undefined
            }
          >
            <HStack spacing={2} minW={0} flex="1">
              {pt.foto_url && (
                <Flex
                  w="30px"
                  h="30px"
                  borderRadius="md"
                  bg="white"
                  border="1px solid"
                  borderColor="gray.200"
                  align="center"
                  justify="center"
                  overflow="hidden"
                  p={0.5}
                  flexShrink={0}
                >
                  <Image
                    src={pt.foto_url}
                    alt={pt.code || pt.role}
                    w="full"
                    h="full"
                    objectFit="contain"
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                </Flex>
              )}
              <VStack align="start" spacing={0} minW={0} flex="1">
                <HStack spacing={1.5} wrap="wrap">
                  <Text
                    fontSize="10px"
                    fontWeight="900"
                    color={isSec ? "teal.700" : "blue.700"}
                    textTransform="uppercase"
                  >
                    {pt.role}:
                  </Text>
                  <Text fontSize="11px" fontWeight="900" color="gray.900" noOfLines={1}>
                    {pt.code}
                  </Text>
                  {sapStock !== null && (
                    <Badge
                      bg={sapStock > 0 ? "green.600" : "gray.200"}
                      color={sapStock > 0 ? "white" : "gray.700"}
                      fontSize="9px"
                      fontWeight="800"
                      px={1.5}
                      borderRadius="sm"
                      display="flex"
                      alignItems="center"
                      gap={0.5}
                    >
                      <Package size={9} />
                      {sapStock > 0 ? `${sapStock} UND` : "0 UND"}
                    </Badge>
                  )}
                  <SapClasificacionBadge rotacion={pt.sapMatch?.rotacion} fontSize="8.5px" />
                </HStack>
                {pt.med && (
                  <Text fontSize="10.5px" color="gray.700" fontWeight="600" whiteSpace="normal" lineHeight="1.35">
                    {pt.med}
                  </Text>
                )}
              </VStack>
            </HStack>

            {onSelectPartCode && pt.code && (
              <Button
                size="xs"
                h="22px"
                px={2}
                variant="ghost"
                color="gray.700"
                _hover={{ bg: "white" }}
                leftIcon={<Search size={10} />}
                fontSize="10px"
                fontWeight="800"
                flexShrink={0}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectPartCode(pt.code);
                }}
              >
                Ver
              </Button>
            )}
          </Flex>
        );
      })}
    </SimpleGrid>
  );
}

export function SetContextBanner({
  setContext,
  roleCounts,
  roleFilter,
  onChangeRoleFilter,
  onSearchPartCode,
}) {
  if (!setContext || !Array.isArray(setContext.parts) || setContext.parts.length === 0) {
    return null;
  }
  return (
    <Box
      bg="white"
      border="1px solid"
      borderColor="green.200"
      borderRadius="xl"
      p={3.5}
      boxShadow="xs"
    >
      <Flex justify="space-between" align="center" gap={2} wrap="wrap" mb={2.5}>
        <HStack spacing={2} wrap="wrap">
          <Flex
            w="26px"
            h="26px"
            borderRadius="md"
            bg="green.50"
            color="green.700"
            align="center"
            justify="center"
          >
            <Layers size={14} />
          </Flex>
          <Text fontSize="xs" fontWeight="900" color="gray.800" textTransform="uppercase">
            Desglose SET · {setContext.setMarca} {setContext.setCodigo}
          </Text>
          {setContext.box && (
            <Badge bg="orange.50" color="orange.800" border="1px solid" borderColor="orange.200" fontSize="10px" fontWeight="700">
              Caja: {setContext.box}
            </Badge>
          )}
        </HStack>

        <SetRoleFilterPills
          value={roleFilter}
          onChange={onChangeRoleFilter}
          counts={roleCounts}
        />
      </Flex>

      <SetPartsCompactList
        parts={setContext.parts}
        columns={{ base: 1, md: Math.min(2, setContext.parts.length) }}
        activeRoleFilter={roleFilter}
        onFilterRole={roleCounts?.hasRoles ? onChangeRoleFilter : null}
        onSelectPartCode={onSearchPartCode}
      />
    </Box>
  );
}
