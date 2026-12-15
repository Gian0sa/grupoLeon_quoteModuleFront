import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Box, Flex, Input, Button, Text, VStack, HStack, Spinner, Badge, Tooltip, useToast
} from "@chakra-ui/react";
import { FiSearch, FiX, FiCheckCircle, FiUserPlus, FiEdit2 } from "react-icons/fi";
import { useClientQueries, useClientQueriesByName } from "../../clients/hooks/queries/clientQueries";
import { adaptClientFromApi } from "../../clients/adapters/clientAdapter";
import { fetchClientByCode } from "../../clients/services/clientService";
import { useDebounce } from "../../../shared/hooks/useDebounce";
import { normalizeQuoteClient } from "../stores/quoteStore";
import { formatClientFullAddress } from "../../../shared/utils/quoteLogisticsFormatters";
import CreateBusinessPartnerModal from "../../clients/components/CreateBusinessPartnerModal";
import EditBusinessPartnerModal from "../../clients/components/EditBusinessPartnerModal";
import { mergeUpdatedSapProfileIntoClient } from "../../clients/utils/clientUpdateDiff";
import { detectSellerContactInClient } from "../../clients/utils/sellerContactDetector";

export default function ClientAutocomplete({
  client,
  setClient,
  debtSummary,
  onClear,
  externalEditOpen,
  onExternalEditOpenChange,
}) {
  const toast = useToast();
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [isSearchingByCode, setIsSearchingByCode] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditClientModalOpen, setIsEditClientModalOpen] = useState(false);
  const [contactOnlyModal, setContactOnlyModal] = useState(false);
  const lastAlertedCardCodeRef = useRef("");

  const editModalOpen = Boolean(externalEditOpen) || isEditClientModalOpen;
  const isContactOnlyActive = Boolean(externalEditOpen) || contactOnlyModal;
  const setEditModalOpen = (nextVal, contactOnly = false) => {
    setContactOnlyModal(Boolean(nextVal && contactOnly));
    setIsEditClientModalOpen(Boolean(nextVal));
    if (!nextVal && typeof onExternalEditOpenChange === "function") {
      onExternalEditOpenChange(false);
    }
  };

  const sellerContactDetection = useMemo(
    () => detectSellerContactInClient(client?.raw || client),
    [client]
  );

  useEffect(() => {
    const cardCode = client?.CardCode || client?.cardCode || client?.raw?.CardCode || "";
    if (!cardCode) {
      lastAlertedCardCodeRef.current = "";
      return;
    }
    const hasContactSnapshot =
      Boolean(client?.creditChecked) ||
      client?.raw?.EmailAddress !== undefined ||
      client?.raw?.Cellular !== undefined ||
      client?.raw?.Phone1 !== undefined;

    if (
      hasContactSnapshot &&
      sellerContactDetection.hasSellerData &&
      lastAlertedCardCodeRef.current !== cardCode
    ) {
      lastAlertedCardCodeRef.current = cardCode;
      toast({
        title: "Actualizar datos del cliente",
        description: sellerContactDetection.shortReasonText || "Tiene datos de vendedor en SAP.",
        status: "warning",
        duration: 3200,
        isClosable: true,
        position: "top",
        containerStyle: { maxWidth: "340px" },
      });
    }
  }, [client, sellerContactDetection, toast]);

  // Debounce de 500ms para evitar saturar el Service Layer en cada pulsación
  const debouncedSearchInput = useDebounce(searchInput, 500);

  useEffect(() => {
    const trimmed = debouncedSearchInput.trim();
    if (!trimmed) {
      setSearchTerm("");
      return;
    }

    const isNumeric = /^\d+$/.test(trimmed) || /^CL/i.test(trimmed);

    // Buenas prácticas ERP: No enviar búsquedas de 1 o 2 letras (provocan escaneo masivo de miles de clientes)
    if (!isNumeric && trimmed.length < 3) {
      return;
    }
    if (isNumeric && /^\d+$/.test(trimmed) && trimmed.length < 4) {
      return;
    }

    setIsSearchingByCode(isNumeric);

    let finalTerm = trimmed;
    if (isNumeric && /^\d+$/.test(trimmed)) {
      finalTerm = `CL${trimmed}`;
    }

    setSearchTerm(finalTerm);
  }, [debouncedSearchInput]);

  const { data: dataByCode, isLoading: isLoadingByCode, error: errorByCode } =
    useClientQueries(isSearchingByCode && searchTerm ? searchTerm : null);

  const { data: dataByName, isLoading: isLoadingByName, error: errorByName } =
    useClientQueriesByName(!isSearchingByCode && searchTerm ? searchTerm : null);

  const isSearching = isSearchingByCode ? isLoadingByCode : isLoadingByName;
  const searchError = isSearchingByCode ? errorByCode : errorByName;

  // Extracción de la lista de clientes
  const activeNameList = useMemo(() => {
    if (!dataByName) return [];
    if (Array.isArray(dataByName.value)) return dataByName.value;
    if (Array.isArray(dataByName.clients)) return dataByName.clients;
    if (Array.isArray(dataByName.clients?.clients)) return dataByName.clients.clients;
    if (Array.isArray(dataByName)) return dataByName;
    return [];
  }, [dataByName]);

  const triggerSearch = () => {
    const trimmed = searchInput.trim();
    if (!trimmed || trimmed.length < 2) return;

    const isNumeric = /^\d+$/.test(trimmed) || /^CL/i.test(trimmed);
    setIsSearchingByCode(isNumeric);

    let finalTerm = trimmed;
    if (isNumeric && /^\d+$/.test(trimmed)) {
      finalTerm = `CL${trimmed}`;
    }

    setSearchTerm(finalTerm);
  };

  const handleKeyPress = (e) => {
    if (e.key === "Enter") triggerSearch();
  };

  const handleSelectClient = async (clientData) => {
    const adapted = adaptClientFromApi(clientData);
    const cardCode = adapted.id || clientData.CardCode || clientData.cardCode;

    // Asignación inmediata para feedback visual rápido
    const rawLimitInit = Number(clientData.U_TQC_LMCRED ?? clientData.CreditLimit ?? 0);
    const rawCommitInit = Number(clientData.MaxCommitment ?? 0);
    const effectiveLimitInit = rawLimitInit > 0
      ? rawLimitInit
      : (rawCommitInit > 0 ? Number((rawCommitInit / 3.40).toFixed(2)) : 0);

    const initialClient = normalizeQuoteClient({
      ...clientData,
      CardCode: cardCode,
      CardName: adapted.firstName || clientData.CardName || clientData.clientName,
      Address: adapted.address || clientData.Address || clientData.address,
      U_TQC_LMCRED: effectiveLimitInit,
      CreditLimit: effectiveLimitInit,
      creditLimit: effectiveLimitInit,
      MaxCommitment: rawCommitInit,
      CurrentAccountBalance: clientData.CurrentAccountBalance,
      OpenOrdersBalance: clientData.OpenOrdersBalance,
      OpenDeliveryNotesBalance: clientData.OpenDeliveryNotesBalance,
      raw: clientData,
    });

    setClient(initialClient);
    setSearchTerm("");
    setSearchInput("");

    // Cargar la ficha completa por CardCode para obtener ContactEmployees, ContactPerson y BPAddresses
    if (cardCode) {
      try {
        const fullData = await fetchClientByCode(cardCode);
        if (fullData) {
          const fullAdapted = adaptClientFromApi(fullData);
          const rawLimitUSD = Number(fullData.U_TQC_LMCRED ?? fullData.CreditLimit ?? 0);
          const rawCommitPEN = Number(fullData.MaxCommitment ?? 0);
          const effectiveLimitUSD = rawLimitUSD > 0
            ? rawLimitUSD
            : (rawCommitPEN > 0 ? Number((rawCommitPEN / 3.40).toFixed(2)) : 0);

          const fullNormalizedClient = normalizeQuoteClient({
            ...fullData,
            CardCode: fullAdapted?.id || fullData.CardCode || cardCode,
            CardName: fullAdapted?.firstName || fullData.CardName || initialClient.CardName,
            Address: fullAdapted?.address || fullData.Address || initialClient.Address,
            ContactEmployees: fullData.ContactEmployees || fullAdapted?.contactEmployees || [],
            ContactPerson: fullData.ContactPerson || fullAdapted?.contactPerson || null,
            U_TQC_LMCRED: effectiveLimitUSD,
            CreditLimit: effectiveLimitUSD,
            creditLimit: effectiveLimitUSD,
            MaxCommitment: rawCommitPEN,
            CurrentAccountBalance: fullData.CurrentAccountBalance ?? initialClient.CurrentAccountBalance,
            OpenOrdersBalance: fullData.OpenOrdersBalance ?? initialClient.OpenOrdersBalance,
            OpenDeliveryNotesBalance: fullData.OpenDeliveryNotesBalance ?? initialClient.OpenDeliveryNotesBalance,
            creditChecked: true,
            raw: fullData,
          });
          setClient(fullNormalizedClient);
        }
      } catch (err) {
        console.warn("No se pudieron cargar detalles adicionales de cliente:", err);
      }
    }
  };

  const handleClear = () => {
    if (typeof onClear === "function") {
      onClear();
    } else if (typeof setClient === "function") {
      setClient(null);
    }
    setSearchInput("");
    setSearchTerm("");
  };

  // 1. VISTA CUANDO EL CLIENTE YA ESTÁ SELECCIONADO
  if (client) {
    const normalizedClient = normalizeQuoteClient(client) || client;
    const cardCode = normalizedClient.CardCode || "No registrado";
    const documentNumber = normalizedClient.LicTradNum || normalizedClient.clientRuc || "No registrado";
    return (
      <Box
        p={{ base: 2.5, md: 3 }}
        bg="white"
        borderRadius="xl"
        border="1px solid"
        borderColor="gray.200"
        borderLeft="4px solid #166534"
        boxShadow="sm"
        w="full"
      >
        <Flex justify="space-between" align="center" wrap="wrap" gap={1.5} mb={1.5}>
          <Badge bg="#166534" color="white" px={2} py={0.2} borderRadius="full" fontSize="9px" fontWeight="700">
            Cliente Seleccionado
          </Badge>
          <HStack spacing={1}>
            {normalizedClient.CardCode && (
              <Tooltip label="Ver / Editar datos del cliente en SAP" hasArrow>
                <Button
                  size="xs"
                  colorScheme="green"
                  variant="ghost"
                  bg="#f0fdf4"
                  color="#166534"
                  _hover={{ bg: "#dcfce7" }}
                  borderRadius="full"
                  onClick={() => setEditModalOpen(true, false)}
                  leftIcon={<FiEdit2 size={11} />}
                  fontWeight="700"
                  h="22px"
                  fontSize="10px"
                  px={2}
                >
                  Editar
                </Button>
              </Tooltip>
            )}
            <Button
              size="xs"
              colorScheme="red"
              variant="ghost"
              borderRadius="full"
              onClick={handleClear}
              leftIcon={<FiX />}
              fontWeight="700"
              h="22px"
              fontSize="10px"
            >
              Cambiar Cliente
            </Button>
          </HStack>
        </Flex>

        <Text fontWeight="800" fontSize={{ base: "xs", md: "sm" }} color="gray.900" mb={0.5} wordBreak="break-word">
          {normalizedClient.CardName || "Cliente seleccionado"}
        </Text>

        {(normalizedClient.CardCode || normalizedClient.LicTradNum) && (
          <Text fontSize="10.5px" color="gray.600" mb={0.5} wordBreak="break-word">
            <strong style={{ color: "#334155" }}>Código:</strong> {cardCode} <strong style={{ color: "#334155" }}>• RUC / Doc:</strong> {documentNumber}
          </Text>
        )}

        {(normalizedClient.fullAddress || normalizedClient.Address) && (
          <Text fontSize="10.5px" color="gray.500" wordBreak="break-word" whiteSpace="normal">
            <strong style={{ color: "#334155" }}>Dirección:</strong> {normalizedClient.fullAddress || normalizedClient.Address}
          </Text>
        )}

        {sellerContactDetection.hasSellerData && (
          <Flex
            mt={2}
            px={2.5}
            py={1.5}
            bg="#fffbeb"
            borderRadius="lg"
            border="1px solid"
            borderColor="#f59e0b"
            borderLeft="3px solid #d97706"
            align="center"
            justify="space-between"
            gap={2}
            wrap="wrap"
          >
            <Box minW="0" flex="1">
              <Text fontSize="10.5px" fontWeight="800" color="#92400e" lineHeight="1.2">
                Actualizar contacto del cliente
              </Text>
              <Text fontSize="10px" color="#78350f" noOfLines={2} lineHeight="1.2" mt={0.5}>
                {sellerContactDetection.shortReasonText || sellerContactDetection.reasonText}
              </Text>
            </Box>
            <Button
              size="xs"
              h="24px"
              px={2.5}
              bg="#d97706"
              color="white"
              _hover={{ bg: "#b45309" }}
              borderRadius="md"
              fontSize="10px"
              fontWeight="800"
              flexShrink={0}
              onClick={() => setEditModalOpen(true, true)}
            >
              Actualizar
            </Button>
          </Flex>
        )}

        <EditBusinessPartnerModal
          isOpen={editModalOpen}
          onClose={() => setEditModalOpen(false, false)}
          client={normalizedClient}
          initialTab={0}
          focusSellerContactUpdate={isContactOnlyActive}
          contactOnlyMode={isContactOnlyActive}
          onClientSynced={(updatedProfile) => {
            if (typeof setClient === "function" && updatedProfile) {
              const merged = mergeUpdatedSapProfileIntoClient(client, updatedProfile);
              setClient(normalizeQuoteClient(merged) || merged);
            }
          }}
        />
      </Box>
    );
  }

  const is404OrEmpty =
    !isSearching &&
    searchTerm &&
    ((isSearchingByCode && !dataByCode) || (!isSearchingByCode && activeNameList.length === 0));

  // 2. BUSCADOR ÚNICO INTELIGENTE (Diseño Limpio, Robusto y Original)
  return (
    <Box w="full">
      <Box p={{ base: 3, md: 3.5 }} bg="white" borderRadius="xl" border="1px solid" borderColor="gray.200" boxShadow="xs">
        <Flex justify="space-between" align="center" gap={2} mb={2.5}>
          <Flex align="center" gap={1.5} minW="0" flex="1">
            <Box color="#166534" flexShrink={0}>
              <FiSearch size={14} />
            </Box>
            <Text
              fontSize={{ base: "11px", md: "11px" }}
              fontWeight="800"
              color="#166534"
              letterSpacing="wider"
              textTransform="uppercase"
              isTruncated
            >
              Búsqueda Inteligente
            </Text>
            <Badge
              display={{ base: "none", md: "inline-flex" }}
              colorScheme="emerald"
              variant="subtle"
              fontSize="9px"
              px={2}
              py={0.5}
              borderRadius="md"
              fontWeight="700"
            >
              RUC • DNI • RAZÓN SOCIAL
            </Badge>
          </Flex>

          <HStack
            as="button"
            type="button"
            spacing={1}
            h="20px"
            px={2}
            bg="#f0fdf4"
            color="#166534"
            border="1px solid"
            borderColor="#86efac"
            _hover={{ bg: "#dcfce7", borderColor: "#166534" }}
            _active={{ bg: "#bbf7d0" }}
            borderRadius="md"
            fontSize="10px"
            fontWeight="700"
            cursor="pointer"
            onClick={() => setIsCreateModalOpen(true)}
            flexShrink={0}
            transition="all 0.15s ease"
          >
            <FiUserPlus size={11} />
            <Text as="span">
              Nuevo<Text as="span" display={{ base: "none", sm: "inline" }}> Socio</Text>
            </Text>
          </HStack>
        </Flex>

        <Flex gap={2} align="center">
          <Input
            flex="1"
            minW="0"
            size="sm"
            borderRadius="md"
            placeholder="Escribe RUC, DNI o Razón Social..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value.toUpperCase())}
            onKeyPress={handleKeyPress}
            bg="white"
            borderColor="gray.300"
            fontSize="xs"
            fontWeight="600"
            _focus={{ borderColor: "#166534", boxShadow: "0 0 0 1px #166534" }}
          />
          <Button
            size="sm"
            bg="#166534"
            color="white"
            _hover={{ bg: "#0f5132" }}
            _active={{ bg: "#14532d" }}
            px={4}
            onClick={triggerSearch}
            leftIcon={isSearching ? <Spinner size="xs" color="white" speed="0.6s" /> : <FiSearch size={14} />}
            fontSize="xs"
            fontWeight="800"
            flexShrink={0}
            boxShadow="sm"
          >
            Buscar
          </Button>
        </Flex>

        <Text fontSize="10px" color="gray.500" fontWeight="500" mt={2}>
          💡 Escribe el documento o nombre del cliente para consultar datos comerciales
        </Text>
      </Box>

      {/* INDICADOR DE BÚSQUEDA EN CURSO */}
      {isSearching && (
        <Flex align="center" gap={2} mt={1.5} px={2.5} py={1.5} bg="#f8fafc" borderRadius="md" border="1px solid" borderColor="gray.200">
          <Spinner color="#166534" size="xs" speed="0.6s" flexShrink={0} />
          <Text fontSize="11px" color="#166534" fontWeight="700" isTruncated>
            Consultando "{searchTerm || searchInput.trim()}" en el sistema...
          </Text>
        </Flex>
      )}

      {/* MENSAJE SIN RESULTADOS */}
      {is404OrEmpty && (
        <Box p={3} bg="amber.50" borderRadius="md" border="1px solid" borderColor="amber.200" mt={2}>
          <Text color="amber.900" fontSize="xs" fontWeight="700">
            Cliente no encontrado
          </Text>
          <Text color="amber.800" fontSize="0.7rem" mt={0.5}>
            No se encontraron coincidencias para la búsqueda ingresada.
          </Text>
        </Box>
      )}

      {/* RESULTADO ÚNICO POR CÓDIGO / RUC / DNI */}
      {!isSearching && isSearchingByCode && dataByCode && !client && (
        <Box
          mt={2}
          p={3}
          bg="white"
          borderRadius="lg"
          border="1px solid"
          borderColor="gray.200"
          borderLeft="3px solid #166534"
          cursor="pointer"
          onClick={() => handleSelectClient(dataByCode)}
          _hover={{ bg: "#f8fafc", borderColor: "#166534" }}
          shadow="sm"
          transition="all 0.15s ease"
        >
          <Flex justify="space-between" align={{ base: "flex-start", sm: "center" }} wrap="wrap" gap={1.5} mb={1}>
            <Text fontWeight="800" fontSize="xs" color="gray.900" flex="1" minW="140px" wordBreak="break-word">
              {dataByCode.CardName || dataByCode.firstName}
            </Text>
            <Badge colorScheme="green" bg="#dcfce7" color="#166534" fontSize="0.65rem" flexShrink={0}>ACTIVO</Badge>
          </Flex>
          <Text fontSize="0.75rem" color="gray.600" fontWeight="700">
            Código: {dataByCode.CardCode || dataByCode.id}
          </Text>
          <Text fontSize="0.7rem" color="gray.500" wordBreak="break-word">
            {formatClientFullAddress(dataByCode) || dataByCode.Address || dataByCode.address || "Sin dirección registrada"}
          </Text>
        </Box>
      )}

      {/* LISTA DE RESULTADOS POR NOMBRE / RAZÓN SOCIAL */}
      {!isSearching && !isSearchingByCode && activeNameList.length > 0 && !client && (
        <VStack spacing={1.5} maxH="240px" overflowY="auto" mt={2} p={1} bg="white" borderRadius="lg" shadow="lg" border="1px solid" borderColor="gray.200" align="stretch">
          {activeNameList.map((clientData, idx) => {
            const adapted = adaptClientFromApi(clientData);
            const cardCode = adapted.id || clientData.CardCode || clientData.cardCode;
            const cardName = adapted.firstName || clientData.CardName || clientData.clientName;
            const address = adapted.fullAddress || adapted.address || clientData.Address || clientData.address || "Sin dirección";

            return (
              <Box
                key={cardCode || idx}
                w="100%"
                p={2.5}
                bg="#f8fafc"
                borderRadius="md"
                border="1px solid"
                borderColor="gray.200"
                cursor="pointer"
                onClick={() => handleSelectClient(clientData)}
                _hover={{ bg: "white", borderColor: "#166534", shadow: "xs" }}
                transition="all 0.15s ease"
              >
                <Flex justify="space-between" align={{ base: "flex-start", sm: "center" }} wrap="wrap" gap={1.5} mb={0.5}>
                  <Text fontWeight="700" fontSize="xs" color="gray.900" flex="1" minW="150px" wordBreak="break-word">
                    {cardName}
                  </Text>
                  <Flex gap={1} align="center" flexShrink={0} wrap="wrap">
                    {clientData.FederalTaxID && (
                      <Badge colorScheme="purple" fontSize="0.65rem" px={1.5} py={0.5} borderRadius="sm">
                        {clientData.FederalTaxID}
                      </Badge>
                    )}
                    <Badge colorScheme="green" bg="#dcfce7" color="#166534" fontSize="0.65rem" px={1.5} py={0.5} borderRadius="sm">
                      {cardCode}
                    </Badge>
                  </Flex>
                </Flex>
                <Text fontSize="0.7rem" color="gray.500" noOfLines={2} wordBreak="break-word">
                  {address}
                </Text>
              </Box>
            );
          })}
        </VStack>
      )}

      {/* Modal para crear nuevo socio de negocio en SAP Service Layer */}
      <CreateBusinessPartnerModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        defaultDocument={searchInput}
        onSuccess={(created) => handleSelectClient(created)}
      />
    </Box>
  );
}
