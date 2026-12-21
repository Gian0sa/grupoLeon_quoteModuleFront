import { useEffect, useState } from "react";
import { Badge, Box, Button, Flex, HStack, Icon, Text, VStack } from "@chakra-ui/react";
import { FiAlertOctagon, FiCheck, FiClock, FiList } from "react-icons/fi";
import { useNavigate } from "react-router-dom";
import { formatDate, formatTime } from "../utils/dateUtils";

const ACK_KEY_PREFIX = "gl_autoclose_ack_";

function readAck(id) {
  if (!id) return true;
  try {
    return localStorage.getItem(`${ACK_KEY_PREFIX}${id}`) === "1";
  } catch {
    return false;
  }
}

function saveAck(id) {
  if (!id) return;
  try {
    localStorage.setItem(`${ACK_KEY_PREFIX}${id}`, "1");
  } catch {
    // Storage puede estar bloqueado por privacidad
  }
}

export function AutoCloseAlertBanner({ lastAutoClosedVisit }) {
  const navigate = useNavigate();
  const visitId = lastAutoClosedVisit?.id || null;
  const [dismissed, setDismissed] = useState(() => readAck(visitId));

  useEffect(() => {
    setDismissed(readAck(visitId));
  }, [visitId]);

  if (!lastAutoClosedVisit || !visitId || dismissed) return null;

  const storeName = lastAutoClosedVisit.storeName || "cliente visitado";
  const dateLabel = formatDate(lastAutoClosedVisit.checkInAt || lastAutoClosedVisit.autoClosedAt);
  const autoTimeLabel = formatTime(lastAutoClosedVisit.autoClosedAt);

  const handleDismiss = () => {
    saveAck(visitId);
    setDismissed(true);
  };

  return (
    <Box mx={4} mt={4}>
      <Box
        bg="red.50"
        border="1.5px solid"
        borderColor="red.300"
        borderLeft="5px solid"
        borderLeftColor="red.600"
        p={{ base: 3.5, md: 4 }}
        borderRadius="xl"
        boxShadow="0 6px 20px rgba(220, 38, 38, 0.12)"
      >
        <Flex
          direction={{ base: "column", md: "row" }}
          justify="space-between"
          align={{ base: "stretch", md: "center" }}
          gap={3}
        >
          <HStack align="flex-start" spacing={3} flex={1} minW={0}>
            <Flex
              w="36px"
              h="36px"
              borderRadius="xl"
              bg="red.600"
              color="white"
              align="center"
              justify="center"
              flexShrink={0}
              mt={0.5}
            >
              <Icon as={FiAlertOctagon} boxSize={5} />
            </Flex>
            <VStack align="flex-start" spacing={1} minW={0}>
              <HStack spacing={2} flexWrap="wrap">
                <Badge
                  colorScheme="red"
                  variant="solid"
                  borderRadius="full"
                  px={2.5}
                  py={0.5}
                  fontSize="10px"
                  fontWeight="800"
                >
                  NO CERRÓ SU VISITA · CIERRE AUTOMÁTICO 7:30 PM
                </Badge>
              </HStack>
              <Text fontSize="sm" fontWeight="800" color="red.900" lineHeight="1.3">
                Tu visita en <strong>{storeName}</strong> ({dateLabel}) se cerró automáticamente a las{" "}
                {autoTimeLabel}
              </Text>
              <HStack spacing={1.5} color="red.800" fontSize="xs" fontWeight="600">
                <Icon as={FiClock} boxSize={3.5} flexShrink={0} />
                <Text>
                  No registraste tu Check-Out antes de las 7:30 PM y quedó marcada para revisión. Recuerda cerrar cada visita al finalizar.
                </Text>
              </HStack>
            </VStack>
          </HStack>

          <HStack spacing={2} flexShrink={0} justify={{ base: "flex-end", md: "flex-end" }}>
            <Button
              size="xs"
              variant="outline"
              colorScheme="red"
              bg="white"
              borderRadius="lg"
              fontWeight="700"
              leftIcon={<Icon as={FiList} />}
              onClick={() => navigate("/my-visits")}
            >
              Ver Mis Visitas
            </Button>
            <Button
              size="xs"
              colorScheme="red"
              borderRadius="lg"
              fontWeight="800"
              leftIcon={<Icon as={FiCheck} />}
              onClick={handleDismiss}
            >
              Entendido
            </Button>
          </HStack>
        </Flex>
      </Box>
    </Box>
  );
}
