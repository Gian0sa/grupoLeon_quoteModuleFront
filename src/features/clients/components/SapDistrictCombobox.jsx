import React, { useState, useMemo, useRef } from "react";
import {
  Box,
  Flex,
  Input,
  InputGroup,
  InputRightElement,
  Badge,
  Text,
  Spinner,
} from "@chakra-ui/react";
import { ChevronDown } from "lucide-react";

/**
 * Selector buscable de Distritos conectado al catálogo oficial @VS_CE13 de SAP B1
 * (replica la búsqueda formateada TQC.Distrito filtrada por Departamento + Provincia,
 * con búsqueda global de los 1,875 distritos del Perú).
 */
export default function SapDistrictCombobox({
  value = "",
  onChangeText,
  onSelectOption,
  departmentCode = "",
  province = "",
  searchDistricts,
  getDistricts,
  isSapLoaded = false,
  isLoading = false,
  isLocked = false,
  placeholder = "Seleccionar o buscar distrito...",
  size = "sm",
  inputProps = {},
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [browseAllInScope, setBrowseAllInScope] = useState(false);
  const blurTimerRef = useRef(null);

  const scopedCount = useMemo(() => {
    if (!getDistricts || !departmentCode) return 0;
    return getDistricts(departmentCode, province).length;
  }, [getDistricts, departmentCode, province]);

  const options = useMemo(() => {
    if (!searchDistricts) return [];
    const query = browseAllInScope ? "" : value;
    return searchDistricts(query, departmentCode, province, 100);
  }, [searchDistricts, browseAllInScope, value, departmentCode, province]);

  const openMenu = (showAll = false) => {
    if (isLocked) return;
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    setBrowseAllInScope(showAll);
    setIsOpen(true);
  };

  const closeMenuDelayed = () => {
    blurTimerRef.current = setTimeout(() => {
      setIsOpen(false);
      setBrowseAllInScope(false);
    }, 160);
  };

  const handleToggleChevron = (ev) => {
    ev.preventDefault();
    if (isLocked) return;
    if (isOpen && browseAllInScope) {
      setIsOpen(false);
      setBrowseAllInScope(false);
    } else {
      openMenu(true);
    }
  };

  const headerLabel = useMemo(() => {
    if (province && scopedCount > 0 && (browseAllInScope || !String(value || "").trim())) {
      return `TQC.Distrito SAP (${province} • ${scopedCount})`;
    }
    if (isSapLoaded) {
      return `Catálogo SAP @VS_CE13 (${options.length} coincidencia${options.length === 1 ? "" : "s"})`;
    }
    return `Distritos (${options.length})`;
  }, [province, scopedCount, browseAllInScope, value, isSapLoaded, options.length]);

  return (
    <Box position="relative">
      <InputGroup size={size}>
        <Input
          borderRadius="md"
          autoComplete="off"
          textTransform="uppercase"
          placeholder={placeholder}
          value={value}
          pr="28px"
          onFocus={() => openMenu(true)}
          onBlur={closeMenuDelayed}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setIsOpen(false);
              setBrowseAllInScope(false);
            }
          }}
          onChange={(e) => {
            if (isLocked) return;
            setBrowseAllInScope(false);
            setIsOpen(true);
            if (onChangeText) onChangeText(e.target.value);
          }}
          {...inputProps}
        />
        {!isLocked && (
          <InputRightElement
            w="28px"
            h="100%"
            cursor="pointer"
            color="gray.500"
            _hover={{ color: "#166534" }}
            onMouseDown={handleToggleChevron}
            title="Ver lista de distritos SAP"
          >
            {isLoading ? <Spinner size="xs" color="#166534" /> : <ChevronDown size={14} />}
          </InputRightElement>
        )}
      </InputGroup>

      {!isLocked && isOpen && (
        <Box
          position="absolute"
          top="100%"
          left={0}
          right={0}
          mt={1}
          bg="white"
          border="1px solid"
          borderColor="#86efac"
          borderRadius="lg"
          boxShadow="lg"
          zIndex={40}
          maxH="215px"
          overflowY="auto"
          minW="210px"
        >
          <Flex
            px={2.5}
            py={1}
            bg="#f0fdf4"
            borderBottom="1px solid"
            borderColor="#dcfce7"
            justify="space-between"
            align="center"
            position="sticky"
            top={0}
            zIndex={1}
          >
            <Text fontSize="9.5px" fontWeight="800" color="#166534" isTruncated>
              {headerLabel}
            </Text>
          </Flex>

          {options.length === 0 ? (
            <Text fontSize="xs" color="gray.500" px={3} py={2.5} textAlign="center">
              Sin coincidencias para "{value}"
            </Text>
          ) : (
            <Box py={1}>
              {options.map((item) => {
                const isSelected =
                  String(item.district || "").toUpperCase() === String(value || "").trim().toUpperCase() &&
                  (!province || String(item.province || "").toUpperCase() === String(province || "").trim().toUpperCase());
                return (
                  <Flex
                    key={item.ubigeo}
                    px={2.5}
                    py={1.5}
                    justify="space-between"
                    align="center"
                    gap={2}
                    cursor="pointer"
                    bg={isSelected ? "#f0fdf4" : "transparent"}
                    _hover={{ bg: "#f0fdf4" }}
                    onMouseDown={(ev) => {
                      ev.preventDefault();
                      if (onSelectOption) onSelectOption(item);
                      setIsOpen(false);
                      setBrowseAllInScope(false);
                    }}
                  >
                    <Box minW="0" flex="1">
                      <Text fontSize="xs" fontWeight={isSelected ? "800" : "700"} color="gray.800" isTruncated>
                        {item.district}
                      </Text>
                      <Text fontSize="9.5px" color="gray.500" isTruncated>
                        {item.province} • {item.department}
                      </Text>
                    </Box>
                    <Badge
                      bg="#dcfce7"
                      color="#166534"
                      fontSize="9px"
                      px={1.5}
                      borderRadius="sm"
                      flexShrink={0}
                      fontFamily="mono"
                    >
                      {item.ubigeo}
                    </Badge>
                  </Flex>
                );
              })}
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}
