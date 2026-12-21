import { useEffect, useState } from "react";
import { Badge, Box, Flex, HStack, Icon, Text } from "@chakra-ui/react";
import { FiAlertTriangle, FiClock, FiTag } from "react-icons/fi";
import {
    getElapsedSecondsSince,
    getVisitPurposeMeta,
    isApproachingAutoClosePeru,
} from "../utils/visitMetadata";
import { formatLiveTimer } from "../utils/dateUtils";

export function ActiveVisitAlert({ activeVisit }) {
    const [elapsedSeconds, setElapsedSeconds] = useState(() =>
        getElapsedSecondsSince(activeVisit?.createdAt)
    );

    useEffect(() => {
        if (!activeVisit?.createdAt) return undefined;
        setElapsedSeconds(getElapsedSecondsSince(activeVisit.createdAt));
        const intervalId = setInterval(() => {
            setElapsedSeconds(getElapsedSecondsSince(activeVisit.createdAt));
        }, 1000);
        return () => clearInterval(intervalId);
    }, [activeVisit?.createdAt]);

    if (!activeVisit) return null;

    // Tres situaciones distintas que antes se veían casi igual:
    // confirmada en servidor, pendiente de subir, o rechazada y a la espera de
    // que alguien la concilie.
    const needsReview = activeVisit.needsReview || activeVisit.status === "NEEDS_REVIEW";
    const tone = needsReview ? "red" : activeVisit.isLocal ? "yellow" : "orange";
    const purposeMeta = getVisitPurposeMeta(activeVisit.visitPurpose);
    const approachingAutoClose = isApproachingAutoClosePeru();

    const titulo = needsReview ? (
        <>
            Tu <strong>Check-In en {activeVisit.storeName}</strong> necesita revisión
        </>
    ) : activeVisit.isLocal ? (
        <>
            Tienes un <strong>Check-In sin enviar</strong> en{" "}
            <strong>{activeVisit.storeName}</strong>
        </>
    ) : (
        <>
            Tienes un <strong>Check-In activo</strong> en{" "}
            <strong>{activeVisit.storeName}</strong>
        </>
    );

    const detalle = needsReview
        ? activeVisit.errorMessage || "Quedó guardado. Puedes reintentarlo desde la lista de pendientes."
        : activeVisit.isLocal
        ? "Guardado en el teléfono. Se enviará solo al recuperar señal; puedes seguir trabajando."
        : "No olvides marcar tu Check-Out";

    return (
        <Box mx={4} mt={4}>
            <Box
                bg={`${tone}.50`}
                borderLeft="4px solid"
                borderColor={`${tone}.400`}
                p={3}
                borderRadius="md"
            >
                <Flex justify="space-between" align="center" gap={2}>
                    <Box flex={1} minW={0}>
                        <Text fontSize="sm" color={`${tone}.800`} mb={1}>
                            {titulo}
                        </Text>
                        <Text fontSize="xs" color={`${tone}.700`} mb={1.5}>
                            Desde {new Date(activeVisit.createdAt).toLocaleTimeString()} • {detalle}
                        </Text>
                        <HStack spacing={2} flexWrap="wrap">
                            <Badge
                                colorScheme="orange"
                                variant="subtle"
                                borderRadius="full"
                                px={2.5}
                                py={0.5}
                                fontSize="10px"
                                fontFamily="mono"
                                fontWeight="800"
                            >
                                <HStack as="span" spacing={1}>
                                    <Icon as={FiClock} boxSize={3} />
                                    <span>En curso · {formatLiveTimer(elapsedSeconds)}</span>
                                </HStack>
                            </Badge>
                            {purposeMeta && (
                                <Badge
                                    colorScheme={purposeMeta.colorScheme}
                                    variant="subtle"
                                    borderRadius="full"
                                    px={2.5}
                                    py={0.5}
                                    fontSize="10px"
                                    fontWeight="800"
                                >
                                    <HStack as="span" spacing={1}>
                                        <Icon as={FiTag} boxSize={3} />
                                        <span>{purposeMeta.label}</span>
                                    </HStack>
                                </Badge>
                            )}
                            {approachingAutoClose && (
                                <Badge
                                    colorScheme="red"
                                    variant="solid"
                                    borderRadius="full"
                                    px={2.5}
                                    py={0.5}
                                    fontSize="10px"
                                    fontWeight="800"
                                >
                                    <HStack as="span" spacing={1}>
                                        <Icon as={FiAlertTriangle} boxSize={3} />
                                        <span>Cierre automático a las 7:30 PM</span>
                                    </HStack>
                                </Badge>
                            )}
                        </HStack>
                    </Box>
                    {activeVisit.imageUrl && (
                        <Box
                            ml={3}
                            w="60px"
                            h="60px"
                            borderRadius="md"
                            overflow="hidden"
                            border="2px solid"
                            borderColor="orange.300"
                            flexShrink={0}
                        >
                            <img
                                src={activeVisit.imageUrl}
                                alt="Check-In"
                                style={{ width: "100%", height: "100%", objectFit: "cover" }}
                            />
                        </Box>
                    )}
                </Flex>
            </Box>
        </Box>
    );
}