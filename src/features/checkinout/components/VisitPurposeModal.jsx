import { useEffect } from "react";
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
  VStack,
} from "@chakra-ui/react";
import {
  FiCheckCircle,
  FiDollarSign,
  FiLogIn,
  FiShoppingBag,
  FiTag,
} from "react-icons/fi";
import { VISIT_PURPOSE_OPTIONS } from "../utils/visitMetadata";
import { ClientCommercialStatusBanner } from "../../clients/components/ClientCommercialStatusBanner";

const PURPOSE_ICONS = {
  VENTAS: FiShoppingBag,
  COBRANZAS: FiDollarSign,
};

export function VisitPurposeModal({
  isOpen,
  onClose,
  value = "",
  onChange,
  selectedClient = null,
  commercialStatus = null,
  isLoadingCommercialStatus = false,
  isNewClient = false,
  isSubmitting = false,
  onConfirm,
}) {
  // Asegurar que la tecla Enter solo dispare cuando ya hay una opción elegida
  useEffect(() => {
    if (!isOpen || !value || isSubmitting) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Enter" && e.target?.tagName !== "TEXTAREA") {
        e.preventDefault();
        onConfirm?.(value);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, value, isSubmitting, onConfirm]);

  const hasSelection = Boolean(value);
  const clientName = selectedClient?.firstName || selectedClient?.storeName || "Cliente seleccionado";

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSubmitting ? () => {} : onClose}
      size={{ base: "full", sm: "md" }}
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
            <HStack spacing={2}>
              <Icon as={FiTag} boxSize="18px" />
              <Text fontSize="md" fontWeight="800">
                Motivo de la Visita
              </Text>
            </HStack>
            <Text fontSize="xs" color="green.100" fontWeight="600" noOfLines={1}>
              {clientName}
            </Text>
          </VStack>
        </ModalHeader>
        <ModalCloseButton color="white" isDisabled={isSubmitting} mt={1.5} />

        <ModalBody px={{ base: 4, sm: 5 }} py={4}>
          <VStack align="stretch" spacing={4}>
            {/* Estado comercial informativo del cliente (si ya está cargado o es prospecto) */}
            {(commercialStatus || isLoadingCommercialStatus || isNewClient) && (
              <ClientCommercialStatusBanner
                commercialStatus={commercialStatus}
                isLoading={isLoadingCommercialStatus}
                isNewClient={isNewClient}
                compact={true}
              />
            )}

            <Box>
              <Flex justify="space-between" align="center" mb={2.5}>
                <Text fontSize="sm" fontWeight="800" color="gray.800">
                  Elige Ventas o Cobranzas para continuar
                </Text>
                <Badge
                  colorScheme={hasSelection ? "green" : "orange"}
                  variant="subtle"
                  borderRadius="full"
                  px={2.5}
                  py={0.5}
                  fontSize="9px"
                  fontWeight="800"
                >
                  {hasSelection ? "LISTO" : "OBLIGATORIO"}
                </Badge>
              </Flex>

              <VStack spacing={2.5} align="stretch">
                {VISIT_PURPOSE_OPTIONS.map((option) => {
                  const IconComp = PURPOSE_ICONS[option.value] || FiTag;
                  const isSelected = value === option.value;

                  return (
                    <Box
                      key={option.value}
                      as="button"
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => onChange?.(option.value)}
                      w="full"
                      textAlign="left"
                      p={3.5}
                      borderRadius="xl"
                      border="2px solid"
                      borderColor={isSelected ? option.borderColor : "gray.200"}
                      bg={isSelected ? option.softBg : "white"}
                      transition="all 0.15s"
                      _hover={{
                        borderColor: isSelected ? option.borderColor : "gray.300",
                        bg: isSelected ? option.softBg : "gray.50",
                      }}
                      _focusVisible={{
                        outline: "2px solid",
                        outlineColor: option.accentHex,
                        outlineOffset: "1px",
                      }}
                    >
                      <Flex align="center" justify="space-between" gap={3}>
                        <HStack spacing={3} minW={0}>
                          <Flex
                            w="36px"
                            h="36px"
                            borderRadius="lg"
                            bg={isSelected ? option.accentHex : "gray.100"}
                            color={isSelected ? "white" : "gray.600"}
                            align="center"
                            justify="center"
                            flexShrink={0}
                          >
                            <Icon as={IconComp} boxSize="18px" />
                          </Flex>
                          <Box minW={0}>
                            <Text
                              fontSize="sm"
                              fontWeight="800"
                              color={isSelected ? "gray.900" : "gray.800"}
                              lineHeight="1.2"
                            >
                              {option.label}
                            </Text>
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
            bg="linear-gradient(135deg, #14532d 0%, #166534 50%, #15803d 100%)"
            color="white"
            borderRadius="xl"
            fontWeight="800"
            leftIcon={<Icon as={FiLogIn} />}
            isDisabled={!hasSelection || isSubmitting}
            isLoading={isSubmitting}
            loadingText="Registrando..."
            _hover={{ bg: "#0d4226" }}
            onClick={() => onConfirm?.(value)}
          >
            Continuar y Registrar
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
