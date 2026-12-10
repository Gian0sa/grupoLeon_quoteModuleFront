import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Box,
  Flex,
  HStack,
  IconButton,
  Input,
  InputGroup,
  InputRightElement,
  Spinner,
  Text,
} from "@chakra-ui/react";
import { Check, ChevronDown, X } from "lucide-react";

/**
 * Selector desplegable buscable con scroll completo para medidas y roscas de Kodo.
 * Permite escribir libremente (para búsquedas con ± tolerancia) o elegir de la lista completa con scroll.
 */
export function KodoMeasureCombobox({
  value = "",
  onChange,
  options = [],
  placeholder = "Seleccionar o escribir...",
  emptyText = "Sin opciones disponibles en Kodo",
  unitLabel = "opciones",
  isLoading = false,
  allowFreeInput = true,
  inputMode = "text",
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [filterText, setFilterText] = useState("");
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
        setFilterText("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const normalizedFilter = useMemo(
    () => String(filterText || "").trim().toLowerCase(),
    [filterText]
  );

  const filteredOptions = useMemo(() => {
    if (!Array.isArray(options) || options.length === 0) return [];
    if (!normalizedFilter) return options;
    const compactFilter = normalizedFilter.replace(/[^a-z0-9/.]/g, "");
    return options.filter((opt) => {
      const label = String(opt?.label || opt?.value || "").toLowerCase();
      const val = String(opt?.value || "").toLowerCase();
      const variants = Array.isArray(opt?.variants)
        ? opt.variants.join(" ").toLowerCase()
        : "";
      if (
        label.includes(normalizedFilter) ||
        val.includes(normalizedFilter) ||
        variants.includes(normalizedFilter)
      ) {
        return true;
      }
      if (compactFilter.length >= 2) {
        const compactHaystack = `${label} ${val} ${variants}`.replace(/[^a-z0-9/.]/g, "");
        return compactHaystack.includes(compactFilter);
      }
      return false;
    });
  }, [options, normalizedFilter]);

  const handleInputChange = (e) => {
    const nextVal = e.target.value;
    setFilterText(nextVal);
    setIsOpen(true);
    if (allowFreeInput) {
      onChange?.(nextVal);
    } else if (!nextVal.trim()) {
      onChange?.("");
    }
  };

  const handleSelect = (optValue) => {
    onChange?.(optValue);
    setFilterText("");
    setIsOpen(false);
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange?.("");
    setFilterText("");
  };

  const handleToggle = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) setFilterText("");
      return next;
    });
  };

  const displayInputValue = allowFreeInput
    ? value
    : isOpen && filterText
    ? filterText
    : value;

  return (
    <Box ref={containerRef} position="relative" w="100%">
      <InputGroup size="sm">
        <Input
          size="sm"
          borderRadius="lg"
          bg="gray.50"
          borderColor={isOpen ? "green.500" : "gray.200"}
          _hover={{ borderColor: "green.400" }}
          _focus={{ bg: "white", borderColor: "green.500", boxShadow: "0 0 0 1px #2f855a" }}
          placeholder={placeholder}
          inputMode={inputMode}
          value={displayInputValue}
          pr={value ? "52px" : "30px"}
          onFocus={() => {
            setFilterText("");
            setIsOpen(true);
          }}
          onChange={handleInputChange}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setIsOpen(false);
              setFilterText("");
            } else if (e.key === "Enter" && isOpen && filteredOptions.length === 1) {
              e.preventDefault();
              handleSelect(filteredOptions[0].value);
            }
          }}
        />
        <InputRightElement width={value ? "50px" : "28px"} gap={0.5} pr={1}>
          {value && (
            <IconButton
              aria-label="Limpiar medida"
              icon={<X size={12} />}
              size="xs"
              variant="ghost"
              color="gray.500"
              h="20px"
              minW="20px"
              onClick={handleClear}
            />
          )}
          <IconButton
            aria-label="Desplegar listado de medidas Kodo"
            icon={
              <ChevronDown
                size={14}
                style={{
                  transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                  transition: "transform 0.15s ease",
                }}
              />
            }
            size="xs"
            variant="ghost"
            color="gray.600"
            h="22px"
            minW="22px"
            onClick={handleToggle}
          />
        </InputRightElement>
      </InputGroup>

      {isOpen && (
        <Box
          position="absolute"
          top="calc(100% + 4px)"
          left={0}
          right={0}
          minW={{ base: "220px", sm: "250px" }}
          zIndex={50}
          bg="white"
          border="1px solid"
          borderColor="green.200"
          borderRadius="xl"
          boxShadow="0 14px 30px rgba(15, 23, 42, 0.14)"
          overflow="hidden"
        >
          {/* Cabecera fija dentro del scroll */}
          <Flex
            px={2.5}
            py={1.5}
            bg="gray.50"
            borderBottom="1px solid"
            borderColor="gray.100"
            align="center"
            justify="space-between"
            gap={2}
          >
            <Text fontSize="10px" fontWeight="800" color="gray.600" textTransform="uppercase">
              {isLoading && options.length === 0
                ? "Cargando medidas Kodo..."
                : normalizedFilter
                ? `${filteredOptions.length} de ${options.length} ${unitLabel}`
                : `${options.length} ${unitLabel} en Kodo`}
            </Text>
            {value && (
              <Text
                as="button"
                type="button"
                fontSize="10px"
                fontWeight="800"
                color="green.700"
                _hover={{ textDecoration: "underline" }}
                onClick={handleClear}
              >
                Ver todas
              </Text>
            )}
          </Flex>

          {/* Listado completo con scroll */}
          <Box
            maxH="270px"
            overflowY="auto"
            sx={{
              "&::-webkit-scrollbar": { width: "6px" },
              "&::-webkit-scrollbar-track": { background: "#f8fafc" },
              "&::-webkit-scrollbar-thumb": {
                background: "#cbd5e1",
                borderRadius: "9999px",
              },
              "&::-webkit-scrollbar-thumb:hover": { background: "#94a3b8" },
            }}
          >
            {isLoading && options.length === 0 ? (
              <Flex align="center" justify="center" gap={2} py={6} px={3}>
                <Spinner size="xs" color="green.600" />
                <Text fontSize="xs" color="gray.600" fontWeight="600">
                  Indexando catálogo completo de Kodo...
                </Text>
              </Flex>
            ) : filteredOptions.length === 0 ? (
              <Box py={4} px={3} textAlign="center">
                <Text fontSize="xs" color="gray.500" fontWeight="600">
                  {emptyText}
                </Text>
              </Box>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected =
                  String(value || "").trim().toLowerCase() ===
                  String(opt.value || "").trim().toLowerCase();
                const variantsPreview =
                  Array.isArray(opt.variants) && opt.variants.length > 0
                    ? opt.variants.join(" · ")
                    : "";
                return (
                  <Flex
                    key={`${opt.value}-${opt.label}`}
                    as="button"
                    type="button"
                    w="100%"
                    px={2.5}
                    py={2}
                    align="center"
                    justify="space-between"
                    gap={2}
                    textAlign="left"
                    bg={isSelected ? "green.50" : "white"}
                    borderBottom="1px solid"
                    borderColor="gray.50"
                    _hover={{ bg: isSelected ? "green.100" : "gray.50" }}
                    transition="background 0.12s"
                    onClick={() => handleSelect(opt.value)}
                  >
                    <Box minW={0} flex={1}>
                      <HStack spacing={1.5}>
                        {isSelected && <Check size={12} color="#15803d" />}
                        <Text
                          fontSize="xs"
                          fontWeight={isSelected ? "800" : "700"}
                          color={isSelected ? "green.800" : "gray.800"}
                          noOfLines={1}
                        >
                          {opt.label || opt.value}
                        </Text>
                      </HStack>
                      {variantsPreview && variantsPreview !== opt.label && (
                        <Text fontSize="10px" color="gray.500" noOfLines={1} mt={0.5}>
                          {variantsPreview}
                        </Text>
                      )}
                    </Box>
                    {opt.count !== undefined && (
                      <Badge
                        colorScheme={isSelected ? "green" : "gray"}
                        variant={isSelected ? "solid" : "subtle"}
                        borderRadius="full"
                        px={1.5}
                        fontSize="10px"
                        fontWeight="800"
                        flexShrink={0}
                      >
                        {opt.count}
                      </Badge>
                    )}
                  </Flex>
                );
              })
            )}
          </Box>
        </Box>
      )}
    </Box>
  );
}
