import { VStack, Button, Flex, Spinner, Icon, Text, Box, HStack } from "@chakra-ui/react";
import { FiMapPin, FiLogIn, FiLogOut, FiRefreshCw, FiAlertTriangle } from "react-icons/fi";

export function VisitActionButtons({
    hasActiveCheckIn,
    isCreatingVisit,
    isSubmitting,
    isPending,
    selectedClient,
    activeVisit,
    onCheckIn,
    onCheckOut,
    gpsStatus = "acquiring",
    gpsAccuracy = null,
    onRetryGps = null,
}) {
    const accuracyMeters =
        gpsAccuracy !== null && gpsAccuracy !== undefined && Number.isFinite(Number(gpsAccuracy))
            ? Math.round(Number(gpsAccuracy))
            : null;

    const gpsConfig = {
        ready: {
            bg: "green.50",
            borderColor: "green.200",
            textColor: "green.800",
            iconColor: "green.600",
            label: accuracyMeters !== null
                ? `Ubicación GPS lista (±${accuracyMeters}m)`
                : "Ubicación GPS lista",
            showRetry: false,
        },
        acquiring: {
            bg: "whiteAlpha.800",
            borderColor: "gray.200",
            textColor: "gray.700",
            iconColor: "blue.500",
            label: "Obteniendo ubicación GPS...",
            showRetry: false,
        },
        denied: {
            bg: "red.50",
            borderColor: "red.300",
            textColor: "red.800",
            iconColor: "red.600",
            label: "Permiso de ubicación desactivado — Actívalo en los ajustes del navegador",
            showRetry: true,
            retryScheme: "red",
        },
        unavailable: {
            bg: "orange.50",
            borderColor: "orange.300",
            textColor: "orange.800",
            iconColor: "orange.600",
            label: "Señal GPS no disponible — Verifica tu ubicación",
            showRetry: true,
            retryScheme: "orange",
        },
    };

    const currentGps = gpsConfig[gpsStatus] || gpsConfig.acquiring;

    return (
        <Box w="full" pt={2}>
            {/* Indicador real de estado GPS */}
            <Flex
                align="center"
                justify={currentGps.showRetry && onRetryGps ? "space-between" : "center"}
                wrap="wrap"
                gap={2}
                py={2.5}
                px={4}
                mb={4}
                bg={currentGps.bg}
                borderRadius="xl"
                border="1px solid"
                borderColor={currentGps.borderColor}
                boxShadow="0 2px 8px rgba(0,0,0,0.03)"
                role="status"
                aria-live="polite"
            >
                <HStack spacing={2} flex="1" justify={currentGps.showRetry && onRetryGps ? "flex-start" : "center"}>
                    {gpsStatus === "ready" && (
                        <Box
                            w="8px"
                            h="8px"
                            flexShrink={0}
                            borderRadius="full"
                            bg="green.500"
                            boxShadow="0 0 8px rgba(34, 197, 94, 0.8)"
                        />
                    )}
                    {gpsStatus === "acquiring" && (
                        <Spinner size="xs" color="blue.500" thickness="2px" flexShrink={0} />
                    )}
                    {(gpsStatus === "denied" || gpsStatus === "unavailable") ? (
                        <Icon as={FiAlertTriangle} color={currentGps.iconColor} boxSize={4} flexShrink={0} />
                    ) : (
                        <Icon as={FiMapPin} color={currentGps.iconColor} boxSize={4} flexShrink={0} />
                    )}
                    <Text fontSize="xs" fontWeight="700" color={currentGps.textColor}>
                        {currentGps.label}
                    </Text>
                </HStack>

                {currentGps.showRetry && onRetryGps && (
                    <Button
                        size="xs"
                        colorScheme={currentGps.retryScheme || "orange"}
                        variant="outline"
                        bg="white"
                        borderRadius="lg"
                        fontWeight="700"
                        leftIcon={<Icon as={FiRefreshCw} boxSize={3} />}
                        onClick={onRetryGps}
                        isDisabled={isSubmitting || isCreatingVisit}
                        flexShrink={0}
                    >
                        Reintentar GPS
                    </Button>
                )}
            </Flex>

            <VStack spacing={2.5}>
                {!hasActiveCheckIn && (
                    <Button
                        bg="linear-gradient(135deg, #14532d 0%, #166534 50%, #15803d 100%)"
                        color="white"
                        width="100%"
                        size="lg"
                        height="56px"
                        borderRadius="2xl"
                        fontSize="md"
                        fontWeight="800"
                        letterSpacing="wide"
                        onClick={onCheckIn}
                        isLoading={isCreatingVisit || isSubmitting}
                        isDisabled={isSubmitting || isPending}
                        loadingText="Registrando Check-In..."
                        boxShadow="0 8px 25px rgba(22, 101, 52, 0.35)"
                        _hover={{
                            bg: "#0d4226",
                            transform: "translateY(-2px)",
                            boxShadow: "0 12px 30px rgba(22, 101, 52, 0.45)",
                        }}
                        _active={{ transform: "translateY(0)" }}
                        transition="all 0.2s"
                        leftIcon={<Icon as={FiLogIn} boxSize={5} />}
                    >
                        Registrar Check In
                    </Button>
                )}

                {hasActiveCheckIn && (
                    <Button
                        bg="linear-gradient(135deg, #b91c1c 0%, #dc2626 50%, #ef4444 100%)"
                        color="white"
                        width="100%"
                        size="lg"
                        height="56px"
                        borderRadius="2xl"
                        fontSize="md"
                        fontWeight="800"
                        letterSpacing="wide"
                        onClick={onCheckOut}
                        isLoading={isCreatingVisit || isSubmitting}
                        isDisabled={isSubmitting || isPending}
                        loadingText="Registrando Check-Out..."
                        boxShadow="0 8px 25px rgba(220, 38, 38, 0.35)"
                        _hover={{
                            bg: "#991b1b",
                            transform: "translateY(-2px)",
                            boxShadow: "0 12px 30px rgba(220, 38, 38, 0.45)",
                        }}
                        _active={{ transform: "translateY(0)" }}
                        transition="all 0.2s"
                        leftIcon={<Icon as={FiLogOut} boxSize={5} />}
                    >
                        Registrar Check Out
                    </Button>
                )}
            </VStack>

            {isCreatingVisit && (
                <Flex justify="center" pt={4}>
                    <Spinner size="lg" color="green.600" thickness="3px" />
                </Flex>
            )}
        </Box>
    );
}