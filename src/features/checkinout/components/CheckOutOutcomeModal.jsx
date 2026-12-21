import { useEffect, useState } from "react";
import {
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Text,
  Textarea,
  VStack,
} from "@chakra-ui/react";
import {
  FiAlertTriangle,
  FiCheckCircle,
  FiClock,
  FiCompass,
  FiDollarSign,
  FiLogOut,
  FiMessageSquare,
  FiTag,
} from "react-icons/fi";
import {
  MIN_VALID_VISIT_SECONDS,
  VISIT_OUTCOME_OPTIONS,
  buildCommercialStatusFromVisit,
  getElapsedSecondsSince,
  getVisitPurposeMeta,
} from "../utils/visitMetadata";
import { formatLiveTimer } from "../utils/dateUtils";
import { ClientCommercialStatusBanner } from "../../clients/components/ClientCommercialStatusBanner";

const OUTCOME_ICONS = {
  CONCRETADO_VENTA: FiCheckCircle,
  GESTION_COBRANZA: FiDollarSign,
  NO_CONCRETADO: FiClock,
  PROSPECTO_SIN_FACTURAR: FiCompass,
};

export function CheckOutOutcomeModal({
  isOpen,
  onClose,
  activeVisit,
  selectedClient,
  commercialStatus,
  isLoadingCommercialStatus = false,
  isSubmitting = false,
  onConfirm,
}) {
  const [visitOutcome, setVisitOutcome] = useState("");
  const [outcomeNotes, setOutcomeNotes] = useState("");
  const [elapsedSeconds, setElapsedSeconds] = useState(() =>
    getElapsedSecondsSince(activeVisit?.createdAt)
  );

  // Actualizar reloj en vivo mientras el modal esté abierto
  useEffect(() => {
    if (!isOpen) return undefined;
    setElapsedSeconds(getElapsedSecondsSince(activeVisit?.createdAt));
    const intervalId = setInterval(() => {
      setElapsedSeconds(getElapsedSecondsSince(activeVisit?.createdAt));
    }, 1000);
    return () => clearInterval(intervalId);
  }, [isOpen, activeVisit?.createdAt]);

  // Priorizar visitGroupId para que una sincronización en segundo plano
  // (que cambia id de "local-N" al id real de BD) NO borre lo que eligió el vendedor.
  const visitKey = activeVisit?.visitGroupId || activeVisit?.id || "";
  useEffect(() => {
    setVisitOutcome("");
    setOutcomeNotes("");
  }, [visitKey]);

  const isShortVisit = elapsedSeconds < MIN_VALID_VISIT_SECONDS;
  const purposeMeta = getVisitPurposeMeta(activeVisit?.visitPurpose);
  const effectiveStatus =
    commercialStatus || buildCommercialStatusFromVisit(activeVisit);
  const isNewClient = Boolean(
    selectedClient?.type === "NEW" ||
      selectedClient?.type === "NEW_TEMP" ||
      selectedClient?.isTemporary ||
      activeVisit?.newClientId ||
      String(activeVisit?.sapCode || "").startsWith("CL-TEMP")
  );

  const suggestedOutcome =
    effectiveStatus?.segment === "PROSPECTO" || isNewClient
      ? "PROSPECTO_SIN_FACTURAR"
      : activeVisit?.visitPurpose === "COBRANZAS"
        ? "GESTION_COBRANZA"
        : null;

  const storeName =
    activeVisit?.storeName || selectedClient?.firstName || "Cliente";

  const handleConfirm = () => {
    if (!visitOutcome || isSubmitting) return;
    onConfirm?.({
      visitOutcome,
      outcomeNotes: outcomeNotes.trim(),
      onReset: () => {
        setVisitOutcome("");
        setOutcomeNotes("");
      },
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSubmitting ? () => {} : onClose}
      size={{ base: "full", sm: "lg" }}
      isCentered
      scrollBehavior="inside"
    >
      <ModalOverlay bg="blackAlpha.600" backdropFilter="blur(4px)" />
      <ModalContent borderRadius={{ base: "none", sm: "2xl" }} overflow="hidden">
        <ModalHeader
          bg="linear-gradient(135deg, #14532d 0%, #166534 100%)"
          color="white"
          py={4}
          px={5}
        >
          <VStack align="flex-start" spacing={1} pr={6}>
            <HStack spacing={2} flexWrap="wrap">
              <Icon as={FiLogOut} boxSize="18px" />
              <Text fontSize="md" fontWeight="800">
                Cerrar Visita (Check-Out)
              </Text>
            </HStack>
            <HStack spacing={2} flexWrap="wrap">
              <Text fontSize="xs" color="green.100" fontWeight="600" noOfLines={1}>
                {storeName}
              </Text>
              {purposeMeta && (
                <Badge
                  bg="whiteAlpha.250"
                  color="white"
                  borderRadius="full"
                  px={2}
                  py={0.2}
                  fontSize="10px"
                  fontWeight="700"
                >
                  <HStack as="span" spacing={1}>
                    <Icon as={FiTag} boxSize={3} />
                    <span>{purposeMeta.label}</span>
                  </HStack>
                </Badge>
              )}
            </HStack>
          </VStack>
        </ModalHeader>
        <ModalCloseButton color="white" isDisabled={isSubmitting} mt={1.5} />

        <ModalBody px={{ base: 4, sm: 5 }} py={4}>
          <VStack align="stretch" spacing={4}>
            {/* Indicador de duración en vivo (regla interna no bloqueante, sin revelar mínimo) */}
            {isShortVisit ? (
              <Box
                bg="orange.50"
                border="1.5px solid"
                borderColor="orange.300"
                borderRadius="xl"
                p={3}
              >
                <HStack align="flex-start" spacing={2.5}>
                  <Icon
                    as={FiAlertTriangle}
                    color="orange.600"
                    boxSize={5}
                    flexShrink={0}
                    mt={0.5}
                  />
                  <Box flex={1}>
                    <Flex justify="space-between" align="center" wrap="wrap" gap={1} mb={0.5}>
                      <Text fontSize="xs" fontWeight="800" color="orange.900">
                        Visita en evaluación
                      </Text>
                      <Badge
                        colorScheme="orange"
                        variant="solid"
                        borderRadius="full"
                        px={2}
                        py={0.2}
                        fontSize="10px"
                        fontFamily="mono"
                      >
                        {formatLiveTimer(elapsedSeconds)}
                      </Badge>
                    </Flex>
                    <Text fontSize="xs" color="orange.800" lineHeight="1.35">
                      Esta visita no será considerada y pasará a evaluación.
                    </Text>
                  </Box>
                </HStack>
              </Box>
            ) : (
              <HStack
                bg="green.50"
                border="1.5px solid"
                borderColor="green.300"
                borderRadius="xl"
                px={3.5}
                py={2.5}
                justify="space-between"
              >
                <HStack spacing={2}>
                  <Icon as={FiCheckCircle} color="green.600" boxSize="18px" />
                  <Text fontSize="xs" fontWeight="800" color="green.900">
                    Tiempo de visita registrado
                  </Text>
                </HStack>
                <Badge
                  colorScheme="green"
                  variant="solid"
                  borderRadius="full"
                  px={2.5}
                  py={0.5}
                  fontSize="xs"
                  fontFamily="mono"
                >
                  {formatLiveTimer(elapsedSeconds)}
                </Badge>
              </HStack>
            )}

            {/* Estado comercial informativo del cliente */}
            <ClientCommercialStatusBanner
              commercialStatus={effectiveStatus}
              isLoading={isLoadingCommercialStatus}
              isNewClient={isNewClient}
              compact={true}
            />

            {/* Resultado de la visita */}
            <Box>
              <Flex justify="space-between" align="center" mb={2}>
                <Text fontSize="sm" fontWeight="800" color="gray.800">
                  ¿Cómo concluyó la visita?
                </Text>
                <Badge
                  colorScheme={visitOutcome ? "green" : "orange"}
                  variant="subtle"
                  borderRadius="full"
                  fontSize="9px"
                  fontWeight="800"
                  px={2}
                >
                  {visitOutcome ? "SELECCIONADO" : "OBLIGATORIO"}
                </Badge>
              </Flex>

              <VStack spacing={2} align="stretch">
                {VISIT_OUTCOME_OPTIONS.map((option) => {
                  const IconComp = OUTCOME_ICONS[option.value] || FiCheckCircle;
                  const isSelected = visitOutcome === option.value;
                  const isSuggested = suggestedOutcome === option.value;

                  return (
                    <Box
                      key={option.value}
                      as="button"
                      type="button"
                      onClick={() => setVisitOutcome(option.value)}
                      w="full"
                      textAlign="left"
                      p={3}
                      borderRadius="xl"
                      border="2px solid"
                      borderColor={isSelected ? option.borderColor : "gray.200"}
                      bg={isSelected ? option.softBg : "white"}
                      transition="all 0.15s"
                      _hover={{
                        borderColor: isSelected ? option.borderColor : "gray.300",
                        bg: isSelected ? option.softBg : "gray.50",
                      }}
                    >
                      <Flex justify="space-between" align="center" gap={3}>
                        <HStack spacing={3} minW={0}>
                          <Flex
                            w="34px"
                            h="34px"
                            borderRadius="lg"
                            bg={isSelected ? option.accentHex : "gray.100"}
                            color={isSelected ? "white" : "gray.600"}
                            align="center"
                            justify="center"
                            flexShrink={0}
                          >
                            <Icon as={IconComp} boxSize={4} />
                          </Flex>
                          <Box minW={0}>
                            <HStack spacing={2} flexWrap="wrap">
                              <Text fontSize="sm" fontWeight="800" color="gray.900" lineHeight="1.2">
                                {option.label}
                              </Text>
                              {isSuggested && (
                                <Badge
                                  colorScheme={option.colorScheme}
                                  variant="outline"
                                  borderRadius="full"
                                  fontSize="9px"
                                  px={1.5}
                                >
                                  Sugerido
                                </Badge>
                              )}
                            </HStack>
                            <Text fontSize="xs" color="gray.600" lineHeight="1.25">
                              {option.description}
                            </Text>
                          </Box>
                        </HStack>

                        <Icon
                          as={FiCheckCircle}
                          boxSize={5}
                          color={isSelected ? option.accentHex : "gray.200"}
                          flexShrink={0}
                        />
                      </Flex>
                    </Box>
                  );
                })}
              </VStack>
            </Box>

            {/* Nota breve opcional */}
            <Box>
              <Flex justify="space-between" align="center" mb={1.5}>
                <HStack spacing={1.5}>
                  <Icon as={FiMessageSquare} boxSize={3.5} color="gray.500" />
                  <Text fontSize="xs" fontWeight="700" color="gray.700">
                    Nota breve de cierre (opcional)
                  </Text>
                </HStack>
                <Text fontSize="10px" color="gray.500" fontFamily="mono">
                  {outcomeNotes.length}/300
                </Text>
              </Flex>
              <Textarea
                value={outcomeNotes}
                onChange={(e) => setOutcomeNotes(e.target.value.slice(0, 300))}
                placeholder="Ej: Cliente pidió regresar el lunes, pagó factura pendiente, cotización enviada..."
                rows={2}
                maxLength={300}
                borderRadius="xl"
                fontSize="sm"
                resize="none"
                focusBorderColor="green.500"
              />
            </Box>
          </VStack>
        </ModalBody>

        <ModalFooter borderTop="1px solid" borderColor="gray.100" gap={2.5} py={3.5}>
          <Button
            variant="ghost"
            borderRadius="xl"
            onClick={onClose}
            isDisabled={isSubmitting}
          >
            Cancelar
          </Button>
          <Button
            bg="linear-gradient(135deg, #b91c1c 0%, #dc2626 50%, #ef4444 100%)"
            color="white"
            borderRadius="xl"
            fontWeight="800"
            leftIcon={<Icon as={FiLogOut} />}
            isDisabled={!visitOutcome || isSubmitting}
            isLoading={isSubmitting}
            loadingText="Cerrando..."
            _hover={{ bg: "#991b1b" }}
            onClick={handleConfirm}
          >
            Confirmar Check-Out
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
