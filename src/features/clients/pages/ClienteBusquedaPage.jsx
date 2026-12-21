import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AlertDescription,
  AlertIcon,
  AlertTitle,
  Badge,
  Box,
  Button,
  Container,
  Flex,
  Heading,
  HStack,
  Icon,
  Input,
  InputGroup,
  InputLeftElement,
  Text,
  VStack,
} from "@chakra-ui/react";
import { FiArrowLeft, FiLock, FiRefreshCw, FiSearch, FiWifiOff } from "react-icons/fi";
import { useNavigate, useSearchParams } from "react-router-dom";
import { BackButton } from "../../../components/BackButton";
import { useClientHistoryDates } from "../hooks/queries/clientQueries";
import { ClientHistoryByDateList } from "../components/ClientHistoryByDateList";
import { ClientCommercialStatusBanner } from "../components/ClientCommercialStatusBanner";
import { buildLocalProspectStatus } from "../../checkinout/utils/visitMetadata";

const PAGE_SIZE = 10;

export default function ClienteBusquedaPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== "undefined" && !navigator.onLine
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);
  const storeNameFromUrl = (searchParams.get("storeName") || "").trim();
  const clientCodeFromUrl = (
    searchParams.get("clientCode") ||
    searchParams.get("sapCode") ||
    searchParams.get("cardCode") ||
    ""
  ).trim();
  const returnToFromUrl = searchParams.get("returnTo") || "/visitLog";
  const visitPurposeFromUrl = (searchParams.get("visitPurpose") || "").trim();
  const isProspectFromUrl = searchParams.get("isProspect") === "1";

  const initialDisplay = storeNameFromUrl || clientCodeFromUrl;
  const initialQuery = clientCodeFromUrl || storeNameFromUrl;
  const hasUrlClient = Boolean(initialDisplay);

  const [search, setSearch] = useState(initialDisplay);
  const [clientQuery, setClientQuery] = useState(initialQuery);
  const [isLockedFromUrl, setIsLockedFromUrl] = useState(hasUrlClient);
  const [page, setPage] = useState(1);
  const [dateFilter, setDateFilter] = useState("");

  const urlKey = `${storeNameFromUrl}::${clientCodeFromUrl}`;
  const prevUrlKeyRef = useRef(urlKey);

  useEffect(() => {
    if (prevUrlKeyRef.current === urlKey) return;
    prevUrlKeyRef.current = urlKey;

    const nextDisplay = storeNameFromUrl || clientCodeFromUrl;
    const nextQuery = clientCodeFromUrl || storeNameFromUrl;
    if (nextDisplay) {
      setSearch(nextDisplay);
      setClientQuery(nextQuery);
      setIsLockedFromUrl(true);
    } else {
      setIsLockedFromUrl(false);
    }
    setPage(1);
    setDateFilter("");
  }, [urlKey, storeNameFromUrl, clientCodeFromUrl]);

  const { data, isLoading, isFetching, error, refetch, refresh } =
    useClientHistoryDates({
      clientQuery,
      page,
      pageSize: PAGE_SIZE,
      search: dateFilter,
    });

  const client = data?.client || null;
  const dates = Array.isArray(data?.dates) ? data.dates : [];
  const pagination = data?.pagination || {
    page,
    pageSize: PAGE_SIZE,
    totalDates: dates.length,
    totalInvoices: 0,
    totalPages: 0,
  };

  useEffect(() => {
    if (pagination.totalPages > 0 && page > pagination.totalPages) {
      setPage(pagination.totalPages);
    }
  }, [pagination.totalPages, page]);

  const resolvedCardCode =
    client?.cardCode || client?.clientCode || clientCodeFromUrl || "";
  const resolvedCardName = client?.cardName || client?.clientName || "";
  const isTempOrProspect = Boolean(
    isProspectFromUrl ||
    resolvedCardCode.toUpperCase().startsWith("CL-TEMP") ||
    clientCodeFromUrl.toUpperCase().startsWith("CL-TEMP")
  );
  const effectiveCommercialStatus =
    data?.commercialStatus || (isTempOrProspect ? buildLocalProspectStatus() : null);

  const lockedDisplayValue =
    storeNameFromUrl || resolvedCardName || clientCodeFromUrl || search;

  const handleSearch = () => {
    if (isLockedFromUrl) return;
    const trimmed = search.trim();
    if (!trimmed) return;

    const normalizedQuery = trimmed;
    const isSameClient = normalizedQuery === clientQuery;
    const alreadyReset = page === 1 && dateFilter === "";

    if (!alreadyReset) {
      setPage(1);
      setDateFilter("");
    }

    if (isSameClient) {
      if (alreadyReset) {
        refresh();
      }
    } else {
      setClientQuery(normalizedQuery);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      handleSearch();
    }
  };

  const handleRefreshLockedClient = () => {
    if (!clientQuery) return;
    refresh();
  };

  const handleDateFilterChange = useCallback((nextFilter) => {
    setDateFilter(nextFilter);
    setPage(1);
  }, []);

  const errorMessage =
    typeof navigator !== "undefined" && !navigator.onLine
      ? "Modo sin conexión: No se pudo consultar SAP en este momento. Puedes volver a Registro de Visitas con el botón superior."
      : error?.response?.status === 504
        ? "El servidor tardó demasiado en responder."
        : error?.response?.data?.message ||
          error?.message ||
          "Ocurrió un error al consultar el historial";

  return (
    <Container
      maxW="container.xl"
      py={{ base: 3, md: 8 }}
      px={{ base: 2, sm: 3, md: 6 }}
    >
      <VStack
        bg="green.50"
        p={{ base: 3, sm: 4, md: 8 }}
        borderRadius={{ base: "lg", md: "2xl" }}
        spacing={{ base: 4, md: 6 }}
        boxShadow="xl"
        w="100%"
        align="stretch"
      >
        {/* STICKY HEADER + CLIENT BAR */}
        <VStack
          position="sticky"
          top={{ base: 2, md: 3 }}
          zIndex={20}
          bg="green.50"
          spacing={{ base: 3, md: 4 }}
          w="100%"
          align="stretch"
          pt={1}
          pb={2}
          borderRadius={{ base: "xl", md: "2xl" }}
          boxShadow="0 10px 20px -14px rgba(18, 108, 54, 0.35)"
        >
          {/* HEADER BAR */}
          <Flex
            bg="#126C36"
            color="white"
            align="center"
            justify="center"
            w="100%"
            minH={{ base: "48px", md: "56px" }}
            px={{ base: 3, md: 4 }}
            borderRadius={{ base: "xl", md: "2xl" }}
            position="relative"
            boxShadow="0 4px 15px rgba(18, 108, 54, 0.25)"
          >
            <Box position="absolute" left={3}>
              <BackButton color="white" to={returnToFromUrl} />
            </Box>

            <Heading
              textAlign="center"
              fontSize={{ base: "md", sm: "lg", md: "xl" }}
              fontWeight="800"
              noOfLines={1}
              px={{ base: 12, md: 16 }}
            >
              Búsqueda e Historial de Cliente
            </Heading>
          </Flex>

          {/* CLIENT SEARCH / LOCKED CLIENT CARD */}
          <Box
            bg="white"
            p={{ base: 3, md: 4 }}
            borderRadius="2xl"
            w="100%"
            boxShadow="0 4px 15px rgba(0,0,0,0.04)"
            border="1px solid"
            borderColor="gray.100"
          >
            {isLockedFromUrl ? (
              <Flex
                gap={3}
                direction={{ base: "column", md: "row" }}
                align={{ base: "stretch", md: "center" }}
              >
                <Box flex={1} minW={0}>
                  <InputGroup>
                    <InputLeftElement h="46px" pointerEvents="none">
                      <Icon as={FiLock} color="green.700" boxSize={4} />
                    </InputLeftElement>
                    <Input
                      value={lockedDisplayValue}
                      isReadOnly
                      tabIndex={-1}
                      pointerEvents="none"
                      cursor="default"
                      userSelect="none"
                      onMouseDown={(e) => e.preventDefault()}
                      onFocus={(e) => e.target.blur()}
                      aria-label="Cliente fijado en modo solo lectura"
                      h="46px"
                      borderRadius="xl"
                      fontSize={{ base: "sm", md: "md" }}
                      fontWeight="700"
                      color="gray.800"
                      bg="green.50"
                      border="1px solid"
                      borderColor="green.200"
                      _hover={{ borderColor: "green.200" }}
                      _focus={{ boxShadow: "none", borderColor: "green.200" }}
                    />
                  </InputGroup>

                  {resolvedCardCode && (
                    <HStack spacing={2} mt={1.5} px={1} flexWrap="wrap">
                      <Badge
                        colorScheme="green"
                        borderRadius="full"
                        px={2.5}
                        py={0.5}
                        fontSize="2xs"
                        fontWeight="700"
                        fontFamily="mono"
                      >
                        {resolvedCardCode}
                      </Badge>
                      <Text fontSize="2xs" color="gray.500">
                        Cliente seleccionado desde visita
                      </Text>
                    </HStack>
                  )}
                </Box>

                <Button
                  leftIcon={<Icon as={FiRefreshCw} />}
                  bg="linear-gradient(135deg, #14532d 0%, #166534 50%, #15803d 100%)"
                  color="white"
                  px={{ base: 4, md: 7 }}
                  h="46px"
                  borderRadius="xl"
                  fontWeight="700"
                  onClick={handleRefreshLockedClient}
                  isLoading={isFetching}
                  loadingText="Actualizando"
                  w={{ base: "100%", md: "auto" }}
                  fontSize={{ base: "sm", md: "md" }}
                  boxShadow="0 4px 14px rgba(22, 101, 52, 0.25)"
                  _hover={{ bg: "#0d4226" }}
                  flexShrink={0}
                >
                  Actualizar
                </Button>
              </Flex>
            ) : (
              <VStack align="stretch" spacing={2}>
                <Flex
                  gap={3}
                  direction={{ base: "column", md: "row" }}
                  align={{ base: "stretch", md: "center" }}
                >
                  <InputGroup flex={1}>
                    <InputLeftElement h="46px" pointerEvents="none">
                      <Icon as={FiSearch} color="gray.400" boxSize={4} />
                    </InputLeftElement>
                    <Input
                      placeholder="Nombre, apellido o código del cliente..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={handleKeyDown}
                      h="46px"
                      borderRadius="xl"
                      fontSize={{ base: "sm", md: "md" }}
                      bg="gray.50"
                      border="1px solid"
                      borderColor="gray.200"
                      _focus={{ bg: "white", borderColor: "green.600" }}
                    />
                  </InputGroup>

                  <Button
                    bg="linear-gradient(135deg, #14532d 0%, #166534 50%, #15803d 100%)"
                    color="white"
                    px={{ base: 4, md: 8 }}
                    h="46px"
                    borderRadius="xl"
                    fontWeight="700"
                    onClick={handleSearch}
                    isLoading={isLoading}
                    isDisabled={!search.trim()}
                    w={{ base: "100%", md: "auto" }}
                    fontSize={{ base: "sm", md: "md" }}
                    boxShadow="0 4px 14px rgba(22, 101, 52, 0.25)"
                    _hover={{ bg: "#0d4226" }}
                    flexShrink={0}
                  >
                    Buscar cliente
                  </Button>
                </Flex>

                {resolvedCardCode && (
                  <HStack spacing={2} px={1} flexWrap="wrap">
                    <Badge
                      colorScheme="green"
                      borderRadius="full"
                      px={2.5}
                      py={0.5}
                      fontSize="2xs"
                      fontWeight="700"
                      fontFamily="mono"
                    >
                      {resolvedCardCode}
                    </Badge>
                    {resolvedCardName && (
                      <Text
                        fontSize="xs"
                        color="gray.600"
                        fontWeight="600"
                        noOfLines={1}
                      >
                        {resolvedCardName}
                      </Text>
                    )}
                  </HStack>
                )}
              </VStack>
            )}
          </Box>
        </VStack>

        {/* OFFLINE STATE WHEN NO CACHED DATA YET */}
        {isOffline && clientQuery && !data && !error && (
          <Alert
            status="warning"
            borderRadius="2xl"
            flexDirection={{ base: "column", sm: "row" }}
            alignItems={{ base: "stretch", sm: "center" }}
            justifyContent="space-between"
            gap={3}
            p={4}
            bg="orange.50"
            border="1px solid"
            borderColor="orange.200"
            boxShadow="sm"
          >
            <Flex align="flex-start" gap={3}>
              <Icon as={FiWifiOff} color="orange.600" boxSize={5} mt={0.5} flexShrink={0} />
              <Box>
                <AlertTitle fontSize="sm" color="orange.900">
                  Modo sin conexión
                </AlertTitle>
                <AlertDescription fontSize="xs" display="block" color="orange.800">
                  Tu Check-In quedó guardado en el teléfono. El historial de compras en SAP se cargará automáticamente cuando recuperes señal.
                </AlertDescription>
              </Box>
            </Flex>
            <Button
              size="sm"
              leftIcon={<Icon as={FiArrowLeft} />}
              bg="linear-gradient(135deg, #14532d 0%, #166534 50%, #15803d 100%)"
              color="white"
              borderRadius="xl"
              fontWeight="700"
              _hover={{ bg: "#0d4226" }}
              onClick={() => navigate(returnToFromUrl)}
              flexShrink={0}
            >
              Volver a Visitas
            </Button>
          </Alert>
        )}

        {/* OFFLINE NOTICE WHEN SHOWING CACHED DATA */}
        {isOffline && clientQuery && Boolean(data) && !error && (
          <Alert status="warning" borderRadius="xl" py={2} px={3} bg="orange.50" border="1px solid" borderColor="orange.200">
            <Icon as={FiWifiOff} color="orange.600" boxSize={4} mr={2} />
            <Text fontSize="xs" color="orange.900" fontWeight="600">
              Sin conexión — mostrando última consulta guardada en caché.
            </Text>
          </Alert>
        )}

        {/* ERROR STATE */}
        {error && (
          <Alert
            status="error"
            borderRadius="2xl"
            flexDirection={{ base: "column", sm: "row" }}
            alignItems={{ base: "stretch", sm: "center" }}
            justifyContent="space-between"
            gap={3}
            p={4}
            boxShadow="sm"
          >
            <Flex align="flex-start">
              <AlertIcon mt={0.5} />
              <Box>
                <AlertTitle fontSize="sm">Error al consultar historial</AlertTitle>
                <AlertDescription fontSize="xs" display="block">
                  {errorMessage}
                </AlertDescription>
              </Box>
            </Flex>
            <Button
              size="sm"
              leftIcon={<Icon as={FiRefreshCw} />}
              bg="linear-gradient(135deg, #14532d 0%, #166534 50%, #15803d 100%)"
              color="white"
              borderRadius="xl"
              fontWeight="700"
              _hover={{ bg: "#0d4226" }}
              onClick={() => refetch()}
              flexShrink={0}
            >
              Reintentar
            </Button>
          </Alert>
        )}

        {/* IDLE PROMPT WHEN NO CLIENT SELECTED YET */}
        {!clientQuery && !error && (
          <Box
            bg="white"
            borderRadius="2xl"
            border="1px solid"
            borderColor="gray.100"
            boxShadow="0 4px 15px rgba(0,0,0,0.04)"
            py={10}
            px={6}
            textAlign="center"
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
                <Icon as={FiSearch} boxSize={7} color="green.600" />
              </Flex>
            </Flex>
            <Text fontWeight="800" color="gray.800" fontSize="md" mb={1}>
              Consulta el historial por fechas
            </Text>
            <Text color="gray.500" fontSize="xs" maxW="420px" mx="auto">
              Ingresa el nombre, apellido o código SAP del cliente para ver sus
              fechas de compra y explorar los productos de cada pedido.
            </Text>
          </Box>
        )}

        {/* COMMERCIAL STATUS BANNER (6m inactivity / Prospect / Active) */}
        {clientQuery && !error && (effectiveCommercialStatus || isLoading || isTempOrProspect) && (
          <ClientCommercialStatusBanner
            commercialStatus={effectiveCommercialStatus}
            visitPurpose={visitPurposeFromUrl}
            isLoading={isLoading && !isOffline && !effectiveCommercialStatus}
            isNewClient={isTempOrProspect}
          />
        )}

        {/* HISTORY BY DATE LIST */}
        {clientQuery && !error && (!isOffline || Boolean(data)) && (
          <ClientHistoryByDateList
            client={client}
            dates={dates}
            pagination={pagination}
            isLoading={isLoading && !isOffline}
            isFetching={isFetching && !isOffline}
            page={pagination.totalPages > 0 ? Math.min(page, pagination.totalPages) : page}
            onPageChange={setPage}
            searchFilter={dateFilter}
            onSearchFilterChange={handleDateFilterChange}
          />
        )}
      </VStack>
    </Container>
  );
}
