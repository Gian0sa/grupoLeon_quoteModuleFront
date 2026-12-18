import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  AlertDescription,
  AlertIcon,
  Badge,
  Box,
  Button,
  Divider,
  Flex,
  HStack,
  Icon,
  IconButton,
  Input,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  ModalOverlay,
  Skeleton,
  Spinner,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  VStack,
  useBreakpointValue,
  useDisclosure,
} from "@chakra-ui/react";
import {
  FiCalendar,
  FiChevronDown,
  FiChevronLeft,
  FiChevronRight,
  FiPackage,
  FiRefreshCw,
  FiSearch,
  FiX,
} from "react-icons/fi";
import { useClientHistoryDateProducts } from "../hooks/queries/clientQueries";
import { useProductsPriceList } from "../../products/hooks/queries/productQueries";

const MONTHS_ES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

const WEEKDAYS_ES = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];

function parseLocalDate(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const clean = dateStr.trim().slice(0, 10);
  const parts = clean.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [year, month, day] = parts;
  return new Date(year, month - 1, day);
}

function formatDisplayDate(dateStr) {
  const localDate = parseLocalDate(dateStr);
  if (!localDate) {
    return { label: dateStr || "Sin fecha", weekday: "" };
  }
  const day = String(localDate.getDate()).padStart(2, "0");
  const month = MONTHS_ES[localDate.getMonth()] || "";
  const year = localDate.getFullYear();
  const weekday = WEEKDAYS_ES[localDate.getDay()] || "";
  return {
    label: `${day} ${month} ${year}`,
    weekday,
  };
}

function getRelativeTimeMeta(dateStr) {
  const localDate = parseLocalDate(dateStr);
  if (!localDate) return null;

  const now = new Date();
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = todayLocal.getTime() - localDate.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) {
    return { label: "Hoy", colorScheme: "green", isOld: false };
  }
  if (diffDays === 1) {
    return { label: "Ayer · 1 día", colorScheme: "green", isOld: false };
  }
  if (diffDays > 30) {
    return { label: `Hace ${diffDays} días`, colorScheme: "orange", isOld: true };
  }
  return { label: `Hace ${diffDays} días`, colorScheme: "gray", isOld: false };
}

function extractDocPreview(item) {
  const raw =
    item?.docNums ||
    item?.documentNumbers ||
    item?.documents ||
    item?.invoices ||
    [];

  if (!Array.isArray(raw) || raw.length === 0) return "";

  const labels = raw
    .map((entry) => {
      if (typeof entry === "string" || typeof entry === "number") {
        return String(entry).trim();
      }
      if (entry && typeof entry === "object") {
        return String(
          entry.displayNumber ||
            entry.numAtCard ||
            entry.formattedDocNum ||
            entry.folio ||
            entry.documentNumber ||
            entry.docNum ||
            entry.number ||
            ""
        ).trim();
      }
      return "";
    })
    .filter(Boolean);

  if (labels.length === 0) return "";
  if (labels.length === 1) return labels[0];
  return `${labels[0]} +${labels.length - 1}`;
}

function formatNumber(num, decimals = 0) {
  const value = Number(num ?? 0);
  if (Number.isNaN(value)) return "0";
  return value.toLocaleString("es-PE", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function getVisiblePages(currentPage, totalPages) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  if (currentPage <= 3) {
    return [1, 2, 3, 4, "...", totalPages];
  }
  if (currentPage >= totalPages - 2) {
    return [1, "...", totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }
  return [1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages];
}

function DayProductsPanel({ cardCode, date, docEntries, onSelectProduct }) {
  const isMobile = useBreakpointValue({ base: true, md: false });
  const [productFilter, setProductFilter] = useState("");

  const { data, isLoading, error, refetch } = useClientHistoryDateProducts({
    cardCode,
    date,
    docEntries,
    enabled: true,
  });

  const normalizedProducts = useMemo(() => {
    const rawProducts = Array.isArray(data?.products) ? data.products : [];
    return rawProducts.map((product) => ({
      productCode: String(
        product.productCode || product.itemCode || product.code || ""
      ).trim(),
      productName: String(
        product.productName ||
          product.itemName ||
          product.description ||
          product.name ||
          "Sin descripción"
      ).trim(),
      quantity: Number(product.quantity ?? product.totalQuantity ?? product.qty ?? 0),
    }));
  }, [data]);

  const filteredProducts = useMemo(() => {
    const term = productFilter.trim().toLowerCase();
    if (!term) return normalizedProducts;
    return normalizedProducts.filter(
      (product) =>
        product.productCode.toLowerCase().includes(term) ||
        product.productName.toLowerCase().includes(term)
    );
  }, [normalizedProducts, productFilter]);

  const totalProducts = data?.totalProducts ?? normalizedProducts.length;
  const totalQuantity =
    data?.totalQuantity ??
    normalizedProducts.reduce((acc, product) => acc + (product.quantity || 0), 0);

  if (isLoading) {
    return (
      <Flex justify="center" align="center" py={6} gap={3}>
        <Spinner size="sm" color="green.600" thickness="3px" />
        <Text fontSize="sm" color="gray.600" fontWeight="500">
          Cargando productos del día...
        </Text>
      </Flex>
    );
  }

  if (error) {
    const errorMsg =
      error?.response?.data?.message ||
      error?.message ||
      "No se pudieron cargar los productos de esta fecha.";
    return (
      <Alert
        status="error"
        variant="subtle"
        borderRadius="xl"
        flexDirection={{ base: "column", sm: "row" }}
        alignItems={{ base: "stretch", sm: "center" }}
        justifyContent="space-between"
        gap={3}
        py={3}
      >
        <Flex align="center">
          <AlertIcon />
          <AlertDescription fontSize="xs" color="red.800">
            {errorMsg}
          </AlertDescription>
        </Flex>
        <Button
          size="xs"
          leftIcon={<Icon as={FiRefreshCw} />}
          bg="linear-gradient(135deg, #14532d 0%, #166534 50%, #15803d 100%)"
          color="white"
          _hover={{ bg: "#0d4226" }}
          borderRadius="lg"
          onClick={() => refetch()}
          flexShrink={0}
        >
          Reintentar
        </Button>
      </Alert>
    );
  }

  return (
    <VStack align="stretch" spacing={3}>
      <Flex
        justify="space-between"
        align={{ base: "stretch", sm: "center" }}
        direction={{ base: "column", sm: "row" }}
        gap={2}
      >
        <HStack spacing={2} flexWrap="wrap">
          <Badge
            colorScheme="green"
            borderRadius="full"
            px={2.5}
            py={0.5}
            fontSize="xs"
            fontWeight="700"
          >
            {totalProducts} {totalProducts === 1 ? "producto" : "productos"}
          </Badge>
          <Badge
            bg="green.700"
            color="white"
            borderRadius="full"
            px={2.5}
            py={0.5}
            fontSize="xs"
            fontWeight="700"
          >
            {formatNumber(totalQuantity)}{" "}
            {totalQuantity === 1 ? "unidad" : "unidades"}
          </Badge>
        </HStack>

        {normalizedProducts.length > 6 && (
          <InputGroup size="sm" maxW={{ base: "100%", sm: "260px" }}>
            <InputLeftElement pointerEvents="none">
              <Icon as={FiSearch} color="gray.400" boxSize={3.5} />
            </InputLeftElement>
            <Input
              placeholder="Buscar producto de este día..."
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              bg="white"
              borderRadius="lg"
              borderColor="gray.200"
              _focus={{ borderColor: "green.600", bg: "white" }}
              fontSize="xs"
            />
            {productFilter && (
              <InputRightElement>
                <IconButton
                  aria-label="Limpiar búsqueda de producto"
                  icon={<FiX />}
                  size="xs"
                  variant="ghost"
                  color="gray.500"
                  onClick={() => setProductFilter("")}
                />
              </InputRightElement>
            )}
          </InputGroup>
        )}
      </Flex>

      {filteredProducts.length === 0 ? (
        <Box
          bg="white"
          borderRadius="xl"
          border="1px solid"
          borderColor="gray.200"
          py={5}
          px={4}
          textAlign="center"
        >
          <Text fontSize="xs" color="gray.500">
            {normalizedProducts.length === 0
              ? "No se registran productos para esta fecha."
              : "No se encontraron productos que coincidan con tu filtro."}
          </Text>
        </Box>
      ) : !isMobile ? (
        <Box
          bg="white"
          borderRadius="xl"
          border="1px solid"
          borderColor="gray.200"
          overflowX="auto"
        >
          <Table size="sm" variant="simple">
            <Thead bg="green.50">
              <Tr>
                <Th color="green.800" fontSize="xs" py={2.5}>
                  CÓDIGO
                </Th>
                <Th color="green.800" fontSize="xs" py={2.5}>
                  PRODUCTO
                </Th>
                <Th color="green.800" fontSize="xs" py={2.5} isNumeric>
                  CANTIDAD
                </Th>
              </Tr>
            </Thead>
            <Tbody>
              {filteredProducts.map((product, idx) => (
                <Tr
                  key={`${product.productCode}-${idx}`}
                  cursor="pointer"
                  onClick={() =>
                    onSelectProduct({
                      code: product.productCode,
                      name: product.productName,
                    })
                  }
                  _hover={{ bg: "green.50" }}
                  transition="background 0.15s"
                >
                  <Td fontWeight="bold" color="green.700" whiteSpace="nowrap">
                    <HStack spacing={2}>
                      <Icon as={FiPackage} color="green.600" boxSize={4} />
                      <Text fontFamily="mono" fontSize="xs">
                        {product.productCode}
                      </Text>
                    </HStack>
                  </Td>
                  <Td maxW="420px">
                    <Text
                      fontSize="sm"
                      fontWeight="500"
                      color="gray.800"
                      noOfLines={2}
                    >
                      {product.productName}
                    </Text>
                  </Td>
                  <Td isNumeric fontWeight="800" fontSize="sm" color="gray.800">
                    {formatNumber(product.quantity)}
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
        </Box>
      ) : (
        <VStack align="stretch" spacing={2}>
          {filteredProducts.map((product, idx) => (
            <Box
              key={`${product.productCode}-${idx}`}
              bg="white"
              p={3}
              borderRadius="xl"
              border="1px solid"
              borderColor="gray.200"
              cursor="pointer"
              _active={{ bg: "green.50" }}
              onClick={() =>
                onSelectProduct({
                  code: product.productCode,
                  name: product.productName,
                })
              }
            >
              <Flex justify="space-between" align="center" gap={2} mb={1.5}>
                <HStack spacing={1.5} minW={0}>
                  <Icon as={FiPackage} color="green.600" boxSize={3.5} flexShrink={0} />
                  <Text
                    fontSize="xs"
                    fontWeight="700"
                    color="green.700"
                    fontFamily="mono"
                    noOfLines={1}
                  >
                    {product.productCode}
                  </Text>
                </HStack>
                <Badge
                  bg="green.700"
                  color="white"
                  borderRadius="full"
                  px={2.5}
                  py={0.5}
                  fontSize="xs"
                  fontWeight="700"
                  flexShrink={0}
                >
                  {formatNumber(product.quantity)} und.
                </Badge>
              </Flex>
              <Text fontSize="sm" fontWeight="600" color="gray.800" noOfLines={2}>
                {product.productName}
              </Text>
            </Box>
          ))}
        </VStack>
      )}

      {filteredProducts.length > 0 && (
        <Text fontSize="2xs" color="gray.500" textAlign="right">
          Toca un producto para ver stock y precios actuales
        </Text>
      )}
    </VStack>
  );
}

export function ClientHistoryByDateList({
  client,
  dates = [],
  pagination,
  isLoading,
  isFetching,
  page = 1,
  onPageChange,
  searchFilter = "",
  onSearchFilterChange,
}) {
  const [expandedDate, setExpandedDate] = useState(null);
  const [localFilter, setLocalFilter] = useState(searchFilter);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const { isOpen, onOpen, onClose } = useDisclosure();
  const listTopRef = useRef(null);

  const resolvedCardCode = client?.cardCode || client?.clientCode || "";
  const selectedItemCode = selectedProduct?.code || null;

  const { data: productDetailData, isLoading: isLoadingProductDetail } =
    useProductsPriceList({
      itemCode: selectedItemCode ?? "",
      page: 1,
      enabled: !!selectedItemCode,
    });

  // Sync local filter when reset externally (e.g., new client search)
  useEffect(() => {
    setLocalFilter(searchFilter || "");
  }, [searchFilter]);

  // Debounce date/invoice filter updates
  useEffect(() => {
    const trimmedLocal = localFilter.trim();
    const trimmedProp = (searchFilter || "").trim();
    if (trimmedLocal === trimmedProp) return;

    const timer = setTimeout(() => {
      onSearchFilterChange?.(trimmedLocal);
    }, 350);

    return () => clearTimeout(timer);
  }, [localFilter, searchFilter, onSearchFilterChange]);

  // Collapse expanded row when page, client, or active filter changes
  useEffect(() => {
    setExpandedDate(null);
  }, [page, resolvedCardCode, searchFilter]);

  const totalDates = pagination?.totalDates ?? dates.length;
  const totalInvoices = pagination?.totalInvoices ?? 0;
  const totalPages = pagination?.totalPages ?? (dates.length > 0 ? 1 : 0);

  const hasActiveFilter = Boolean((searchFilter || "").trim());
  const showFilterInput =
    totalDates > 0 || dates.length > 0 || hasActiveFilter || Boolean(localFilter);

  const handleClearFilter = () => {
    setLocalFilter("");
    onSearchFilterChange?.("");
  };

  const handleToggleDate = (dateStr) => {
    setExpandedDate((prev) => (prev === dateStr ? null : dateStr));
  };

  const handleOpenProduct = (product) => {
    if (!product?.code) return;
    setSelectedProduct(product);
    onOpen();
  };

  const handleCloseModal = () => {
    onClose();
    setSelectedProduct(null);
  };

  const handlePageSelect = (nextPage) => {
    if (nextPage < 1 || nextPage > totalPages || nextPage === page) return;
    onPageChange?.(nextPage);
    if (listTopRef.current) {
      listTopRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const visiblePages = useMemo(
    () => getVisiblePages(page, totalPages),
    [page, totalPages]
  );

  return (
    <VStack
      ref={listTopRef}
      scrollMarginTop={{ base: "210px", md: "165px" }}
      align="stretch"
      spacing={4}
      w="100%"
    >
      {/* TOP SUMMARY & LIGHTWEIGHT FILTER BAR */}
      <Flex
        bg="white"
        p={{ base: 3, md: 4 }}
        borderRadius="2xl"
        border="1px solid"
        borderColor="gray.100"
        boxShadow="0 4px 15px rgba(0,0,0,0.04)"
        direction={{ base: "column", md: "row" }}
        align={{ base: "stretch", md: "center" }}
        justify="space-between"
        gap={3}
      >
        {showFilterInput ? (
          <InputGroup flex={1} maxW={{ base: "100%", md: "380px" }}>
            <InputLeftElement h="40px" pointerEvents="none">
              <Icon as={FiSearch} color="gray.400" boxSize={4} />
            </InputLeftElement>
            <Input
              h="40px"
              placeholder="Filtrar por fecha o comprobante..."
              value={localFilter}
              onChange={(e) => setLocalFilter(e.target.value)}
              bg="gray.50"
              borderRadius="xl"
              border="1px solid"
              borderColor="gray.200"
              fontSize="sm"
              _focus={{ bg: "white", borderColor: "green.600" }}
            />
            {localFilter && (
              <InputRightElement h="40px">
                <IconButton
                  aria-label="Limpiar filtro"
                  icon={<FiX />}
                  size="xs"
                  variant="ghost"
                  color="gray.500"
                  onClick={handleClearFilter}
                />
              </InputRightElement>
            )}
          </InputGroup>
        ) : (
          <Text fontSize="sm" fontWeight="700" color="gray.700">
            Historial por fechas
          </Text>
        )}

        <HStack spacing={2} justify={{ base: "flex-start", md: "flex-end" }} flexWrap="wrap">
          {isFetching && !isLoading && (
            <Spinner size="xs" color="green.600" mr={1} />
          )}
          <Badge
            colorScheme="green"
            borderRadius="full"
            px={3}
            py={1}
            fontSize="xs"
            fontWeight="700"
          >
            {totalDates} {totalDates === 1 ? "FECHA" : "FECHAS"}
          </Badge>
          <Badge
            bg="green.700"
            color="white"
            borderRadius="full"
            px={3}
            py={1}
            fontSize="xs"
            fontWeight="700"
          >
            {totalInvoices} {totalInvoices === 1 ? "PEDIDO" : "PEDIDOS"}
          </Badge>
        </HStack>
      </Flex>

      {/* INITIAL LOADING SKELETONS */}
      {isLoading && dates.length === 0 && (
        <VStack align="stretch" spacing={3}>
          {[0, 1, 2, 3].map((idx) => (
            <Box
              key={idx}
              bg="white"
              p={{ base: 3.5, md: 5 }}
              borderRadius="2xl"
              border="1px solid"
              borderColor="gray.100"
              boxShadow="0 2px 10px rgba(0,0,0,0.03)"
            >
              <Flex justify="space-between" align="center" gap={3}>
                <HStack spacing={3} flex={1}>
                  <Skeleton w="42px" h="42px" borderRadius="xl" />
                  <VStack align="start" spacing={2} flex={1}>
                    <Skeleton h="16px" w="160px" borderRadius="md" />
                    <Skeleton h="12px" w="95px" borderRadius="full" />
                  </VStack>
                </HStack>
                <Skeleton h="22px" w="110px" borderRadius="full" />
              </Flex>
            </Box>
          ))}
        </VStack>
      )}

      {/* EMPTY STATES */}
      {!isLoading && dates.length === 0 && (
        <Box
          textAlign="center"
          py={10}
          px={6}
          bg="white"
          borderRadius="2xl"
          border="1px solid"
          borderColor="gray.100"
          boxShadow="0 4px 15px rgba(0,0,0,0.04)"
        >
          <Flex justify="center" mb={3}>
            <Flex
              w="56px"
              h="56px"
              borderRadius="2xl"
              bg="green.50"
              align="center"
              justify="center"
              border="1px solid"
              borderColor="green.100"
            >
              <Icon
                as={hasActiveFilter ? FiSearch : FiCalendar}
                boxSize={7}
                color="green.600"
              />
            </Flex>
          </Flex>
          <Text color="gray.800" fontWeight="800" fontSize="md" mb={1}>
            {hasActiveFilter
              ? "No se encontraron fechas"
              : "Sin historial de compras"}
          </Text>
          <Text color="gray.500" fontSize="xs" maxW="420px" mx="auto">
            {hasActiveFilter
              ? `No hay fechas ni comprobantes que coincidan con "${searchFilter}".`
              : "Este cliente no registra compras ni comprobantes anteriores en el sistema. Puedes proceder con la toma de pedido o cotización directamente."}
          </Text>
          {hasActiveFilter && (
            <Button
              mt={4}
              size="sm"
              bg="linear-gradient(135deg, #14532d 0%, #166534 50%, #15803d 100%)"
              color="white"
              borderRadius="xl"
              fontWeight="700"
              _hover={{ bg: "#0d4226" }}
              onClick={handleClearFilter}
            >
              Limpiar filtro
            </Button>
          )}
        </Box>
      )}

      {/* DATE ACCORDION LIST */}
      {dates.length > 0 && (
        <VStack
          align="stretch"
          spacing={3}
          opacity={isFetching && !isLoading ? 0.72 : 1}
          transition="opacity 0.2s"
        >
          {dates.map((item) => {
            const isExpanded = expandedDate === item.date;
            const { label: formattedDate, weekday } = formatDisplayDate(item.date);
            const relativeMeta = getRelativeTimeMeta(item.date);
            const invoiceCount = Number(
              item.invoiceCount ?? item.docEntries?.length ?? 0
            );
            const docPreview = extractDocPreview(item);

            return (
              <Box
                key={item.date}
                bg="white"
                borderRadius="2xl"
                border="1px solid"
                borderColor={isExpanded ? "green.400" : "gray.100"}
                boxShadow={
                  isExpanded
                    ? "0 6px 20px rgba(18, 108, 54, 0.10)"
                    : "0 4px 15px rgba(0,0,0,0.04)"
                }
                overflow="hidden"
                transition="all 0.2s"
              >
                <Box
                  as="button"
                  type="button"
                  w="100%"
                  textAlign="left"
                  aria-expanded={isExpanded}
                  px={{ base: 3.5, md: 5 }}
                  py={{ base: 3, md: 4 }}
                  bg={isExpanded ? "green.50" : "white"}
                  _hover={{ bg: isExpanded ? "green.50" : "gray.50" }}
                  transition="background 0.15s"
                  onClick={() => handleToggleDate(item.date)}
                >
                  <Flex
                    justify="space-between"
                    align={{ base: "flex-start", sm: "center" }}
                    gap={3}
                  >
                    {/* LEFT: Calendar Icon + Date + Weekday + Relative Badge */}
                    <HStack spacing={3} align="center" minW={0} flex={1}>
                      <Flex
                        w={{ base: "38px", md: "42px" }}
                        h={{ base: "38px", md: "42px" }}
                        borderRadius="xl"
                        bg={isExpanded ? "#126C36" : "green.50"}
                        color={isExpanded ? "white" : "green.700"}
                        border="1px solid"
                        borderColor={isExpanded ? "#126C36" : "green.100"}
                        align="center"
                        justify="center"
                        flexShrink={0}
                        transition="all 0.2s"
                      >
                        <Icon as={FiCalendar} boxSize={{ base: 4, md: 5 }} />
                      </Flex>

                      <VStack align="start" spacing={1} minW={0} flex={1}>
                        <HStack spacing={2} flexWrap="wrap" align="baseline">
                          <Text
                            fontSize={{ base: "sm", md: "md" }}
                            fontWeight="800"
                            color="gray.800"
                            lineHeight="1.2"
                          >
                            {formattedDate}
                          </Text>
                          {weekday && (
                            <Text
                              fontSize="xs"
                              fontWeight="500"
                              color="gray.500"
                            >
                              {weekday}
                            </Text>
                          )}
                        </HStack>

                        <HStack spacing={2} flexWrap="wrap">
                          {relativeMeta && (
                            <Badge
                              colorScheme={relativeMeta.colorScheme}
                              borderRadius="full"
                              fontSize="2xs"
                              px={2}
                              py={0.5}
                              fontWeight="600"
                            >
                              {relativeMeta.label}
                            </Badge>
                          )}

                          {/* Mobile compact invoice count + preview */}
                          <Badge
                            display={{ base: "inline-flex", sm: "none" }}
                            colorScheme="green"
                            variant="subtle"
                            borderRadius="full"
                            fontSize="2xs"
                            px={2}
                            py={0.5}
                            fontWeight="700"
                          >
                            {invoiceCount}{" "}
                            {invoiceCount === 1 ? "comprobante" : "comprobantes"}
                          </Badge>
                        </HStack>

                        {docPreview && (
                          <Text
                            display={{ base: "block", sm: "none" }}
                            fontSize="2xs"
                            color="gray.500"
                            fontFamily="mono"
                            noOfLines={1}
                          >
                            {docPreview}
                          </Text>
                        )}
                      </VStack>
                    </HStack>

                    {/* RIGHT: Invoice Count Badge + Doc Preview + Chevron */}
                    <HStack spacing={3} align="center" flexShrink={0}>
                      <VStack
                        display={{ base: "none", sm: "flex" }}
                        align="flex-end"
                        spacing={1}
                      >
                        <Badge
                          colorScheme="green"
                          variant="subtle"
                          borderRadius="full"
                          px={2.5}
                          py={0.5}
                          fontSize="xs"
                          fontWeight="700"
                        >
                          {invoiceCount}{" "}
                          {invoiceCount === 1 ? "comprobante" : "comprobantes"}
                        </Badge>
                        {docPreview && (
                          <Text
                            fontSize="xs"
                            color="gray.500"
                            fontFamily="mono"
                            noOfLines={1}
                            maxW="220px"
                          >
                            {docPreview}
                          </Text>
                        )}
                      </VStack>

                      <Icon
                        as={FiChevronDown}
                        boxSize={5}
                        color={isExpanded ? "green.700" : "gray.400"}
                        transform={isExpanded ? "rotate(180deg)" : "rotate(0deg)"}
                        transition="transform 0.2s"
                      />
                    </HStack>
                  </Flex>
                </Box>

                {/* ON-DEMAND EXPANDED DAY PRODUCTS */}
                {isExpanded && (
                  <Box
                    borderTop="1px solid"
                    borderColor="green.100"
                    bg="gray.50"
                    p={{ base: 3, md: 4 }}
                  >
                    <DayProductsPanel
                      cardCode={resolvedCardCode || item.cardCode || ""}
                      date={item.date}
                      docEntries={item.docEntries}
                      onSelectProduct={handleOpenProduct}
                    />
                  </Box>
                )}
              </Box>
            );
          })}
        </VStack>
      )}

      {/* BOTTOM PAGINATION — ONLY WHEN totalPages > 1 */}
      {totalPages > 1 && (
        <Flex
          bg="white"
          p={{ base: 3, md: 4 }}
          borderRadius="2xl"
          border="1px solid"
          borderColor="gray.100"
          boxShadow="0 4px 15px rgba(0,0,0,0.04)"
          direction="column"
          align="center"
          gap={2.5}
        >
          <Flex
            w="100%"
            justify="space-between"
            align="center"
            gap={2}
            flexWrap="wrap"
          >
            <Button
              size="sm"
              variant="outline"
              colorScheme="green"
              borderRadius="xl"
              leftIcon={<Icon as={FiChevronLeft} />}
              isDisabled={page <= 1 || isFetching}
              onClick={() => handlePageSelect(page - 1)}
            >
              Anterior
            </Button>

            <HStack spacing={1} justify="center" flexWrap="wrap">
              {visiblePages.map((entry, idx) =>
                entry === "..." ? (
                  <Text
                    key={`ellipsis-${idx}`}
                    px={1.5}
                    fontSize="xs"
                    color="gray.400"
                    userSelect="none"
                  >
                    ...
                  </Text>
                ) : (
                  <Button
                    key={entry}
                    size="sm"
                    minW={{ base: "32px", md: "36px" }}
                    h={{ base: "32px", md: "36px" }}
                    px={2}
                    borderRadius="xl"
                    fontSize="xs"
                    fontWeight={entry === page ? "800" : "600"}
                    bg={entry === page ? "#126C36" : "transparent"}
                    color={entry === page ? "white" : "gray.700"}
                    _hover={{
                      bg: entry === page ? "#0d4226" : "green.50",
                      color: entry === page ? "white" : "green.700",
                    }}
                    isDisabled={isFetching}
                    onClick={() => handlePageSelect(entry)}
                    aria-current={entry === page ? "page" : undefined}
                  >
                    {entry}
                  </Button>
                )
              )}
            </HStack>

            <Button
              size="sm"
              variant="outline"
              colorScheme="green"
              borderRadius="xl"
              rightIcon={<Icon as={FiChevronRight} />}
              isDisabled={page >= totalPages || isFetching}
              onClick={() => handlePageSelect(page + 1)}
            >
              Siguiente
            </Button>
          </Flex>

          <Text fontSize="xs" color="gray.500" fontWeight="600">
            Página {page} de {totalPages}
          </Text>
        </Flex>
      )}

      {/* PRODUCT DETAIL MODAL (MATCHING InvoiceHistoryTab.jsx) */}
      <Modal isOpen={isOpen} onClose={handleCloseModal} size="lg" isCentered>
        <ModalOverlay />
        <ModalContent mx={{ base: 3, md: 0 }} borderRadius="2xl">
          <ModalHeader
            fontWeight="bold"
            fontSize="lg"
            color="gray.800"
            lineHeight="1.2"
            pb={2}
            width="95%"
          >
            {isLoadingProductDetail
              ? selectedProduct?.name || "Cargando..."
              : productDetailData?.records?.[0]?.ITEM_NAME ||
                selectedProduct?.name ||
                "Detalle del producto"}
          </ModalHeader>
          <ModalCloseButton />

          <ModalBody pb={6}>
            {isLoadingProductDetail && (
              <Flex justify="center" align="center" py={12}>
                <VStack spacing={3}>
                  <Spinner size="xl" color="green.600" thickness="3px" />
                  <Text color="gray.500">Cargando información...</Text>
                </VStack>
              </Flex>
            )}

            {!isLoadingProductDetail &&
              productDetailData?.records?.[0] &&
              (() => {
                const p = productDetailData.records[0];
                const discountPct = Number(p.DESCUENTO_PCT || 0);
                const hasDiscount = discountPct > 0;
                const listPrice = Number(p.PRECIO_LISTA || 0);
                const finalPrice = Number(
                  hasDiscount ? p.PRECIO_DESCUENTO : p.PRECIO_LISTA
                );
                const availableStock = Number(p.STOCK_DISPONIBLE ?? 0);

                return (
                  <VStack align="stretch" spacing={4}>
                    {/* Información del producto */}
                    <VStack spacing={0.5} align="stretch">
                      {p.SIGLA && (
                        <HStack>
                          <Text
                            fontSize="md"
                            color="green.600"
                            fontWeight="medium"
                            minW="80px"
                          >
                            Sigla:
                          </Text>
                          <Text fontSize="md" color="gray.700" fontFamily="mono">
                            {p.SIGLA}
                          </Text>
                        </HStack>
                      )}

                      {p.ITEM_CODE && (
                        <HStack>
                          <Text
                            fontSize="md"
                            color="green.600"
                            fontWeight="medium"
                            minW="80px"
                          >
                            Código:
                          </Text>
                          <Text fontSize="md" color="gray.700" fontFamily="mono">
                            {p.ITEM_CODE}
                          </Text>
                        </HStack>
                      )}

                      <HStack>
                        <Text
                          fontSize="xs"
                          color="green.600"
                          fontWeight="medium"
                          minW="80px"
                        >
                          Marca:
                        </Text>
                        <Text fontSize="xs" color="gray.700">
                          {p.MARCA || "Sin marca"}
                        </Text>
                      </HStack>

                      {p.TIPO && (
                        <HStack>
                          <Text
                            fontSize="xs"
                            color="green.600"
                            fontWeight="medium"
                            minW="80px"
                          >
                            Tipo:
                          </Text>
                          <Text fontSize="xs" color="gray.700">
                            {p.TIPO}
                          </Text>
                        </HStack>
                      )}

                      {p.SUBTIPO && (
                        <HStack>
                          <Text
                            fontSize="xs"
                            color="green.600"
                            fontWeight="medium"
                            minW="80px"
                          >
                            Subtipo:
                          </Text>
                          <Text fontSize="xs" color="gray.700">
                            {p.SUBTIPO}
                          </Text>
                        </HStack>
                      )}
                    </VStack>

                    <Divider />

                    {/* Precios */}
                    <VStack spacing={1.5} align="stretch">
                      <Flex align="center" justify="space-between" gap={2} flexWrap="wrap">
                        <Box
                          bg="blue.200"
                          fontSize="xs"
                          px={4}
                          py={2}
                          borderRadius="full"
                          fontWeight="medium"
                          color="gray.800"
                        >
                          Precio Listado: $ {listPrice.toFixed(2)}
                        </Box>
                        {hasDiscount && (
                          <Box
                            bg="red.800"
                            color="white"
                            fontSize="xs"
                            px={4}
                            py={2}
                            borderRadius="full"
                            fontWeight="medium"
                          >
                            Descuento: {discountPct}%
                          </Box>
                        )}
                      </Flex>

                      <Box
                        bg="green.700"
                        color="white"
                        fontSize="lg"
                        fontWeight="bold"
                        py={3}
                        px={4}
                        borderRadius="full"
                        textAlign="center"
                      >
                        Precio Final: $ {(Number.isNaN(finalPrice) ? 0 : finalPrice).toFixed(2)}
                      </Box>
                    </VStack>

                    {/* Stock */}
                    <Box
                      bg="gray.50"
                      px={3}
                      py={2}
                      borderRadius="md"
                      border="1px"
                      borderColor="gray.200"
                    >
                      <HStack justify="space-between" align="center">
                        <Text fontSize="xs" color="green.600" fontWeight="bold">
                          Stock:
                        </Text>
                        <Badge
                          colorScheme={
                            availableStock === 0
                              ? "red"
                              : availableStock <= 5
                                ? "yellow"
                                : "green"
                          }
                          variant="solid"
                          fontSize="xs"
                          px={2}
                          py={1}
                          borderRadius="md"
                          fontWeight="bold"
                        >
                          {formatNumber(availableStock)} und.
                        </Badge>
                      </HStack>
                    </Box>
                  </VStack>
                );
              })()}

            {!isLoadingProductDetail && !productDetailData?.records?.[0] && (
              <Box textAlign="center" py={8}>
                <Icon as={FiPackage} boxSize={12} color="gray.300" mb={3} />
                <Text color="gray.500">
                  No se encontró información adicional del producto
                </Text>
              </Box>
            )}
          </ModalBody>
        </ModalContent>
      </Modal>
    </VStack>
  );
}
