import React, { useState, useMemo } from "react";
import {
  Box,
  Card,
  CardBody,
  Text,
  Input,
  Textarea,
  Button,
  VStack,
  HStack,
  SimpleGrid,
  Grid,
  GridItem,
  Flex,
  Badge,
  Switch,
  Skeleton,
  IconButton,
  Tooltip,
  useToast,
} from "@chakra-ui/react";
import { DeleteIcon, EditIcon } from "@chakra-ui/icons";
import {
  Bell,
  BellRing,
  Send,
  Smartphone,
  Radio,
  Megaphone,
  CheckCircle2,
  Users,
  RefreshCw,
  Info,
  AlertTriangle,
  Globe,
  Briefcase,
  FileText,
  Shield,
  Tag,
  Clock,
  Inbox,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { TopHeaderBanner } from "../../../components/TopHeaderBanner";
import { useHeaderTheme } from "../../../hooks/useHeaderTheme";
import {
  useCreateNotification,
  useDeleteNotification,
  useUpdateNotification,
} from "../hooks/mutations/dashboardMutations";
import { useNotifications, usePushStats } from "../hooks/queries/dashboardQueries";
import { useAuthStore } from "../../auth/stores/useAuthStore";
import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_TYPES,
  getAudienceMeta,
  getAnnouncementTypeMeta,
} from "../utils/announcementUtils";
import {
  broadcastAnnouncementPush,
  deleteAnnouncementMeta,
  getNotificationPermission,
  subscribeToPush,
  testPushNotification,
} from "../../../shared/services/pushNotificationService";

const QUICK_TEMPLATES = [
  {
    label: "Oferta del Mes",
    icon: Tag,
    title: "Nuevas Ofertas del Mes disponibles",
    message:
      "Ya se encuentran cargados los precios promocionales actualizados en el cotizador. ¡Aprovechen la campaña vigente!",
    type: "info",
    targetAudience: "VENDEDORES",
  },
  {
    label: "Corte Facturación",
    icon: Clock,
    title: "Cierre de facturación del día",
    message:
      "Por favor enviar sus cotizaciones aprobadas antes de las 5:30 p. m. para garantizar la emisión en SAP en el día.",
    type: "warn",
    targetAudience: "ALL",
  },
  {
    label: "Aviso Urgente",
    icon: AlertTriangle,
    title: "Comunicado importante de Gerencia",
    message:
      "Revisar de inmediato el detalle operativo vigente para cotizaciones y despachos de hoy.",
    type: "alert",
    targetAudience: "ALL",
  },
];

const TYPE_ICONS = {
  info: Info,
  warn: AlertTriangle,
  alert: BellRing,
};

const AUDIENCE_ICONS = {
  globe: Globe,
  briefcase: Briefcase,
  file: FileText,
  shield: Shield,
};

export function NotificationPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { username, role, userId } = useAuthStore();
  const { theme } = useHeaderTheme();
  const isGreen = !theme?.key || theme.key === "green";
  const brandPrimary = isGreen ? "#126C36" : theme?.accentColor || "#126C36";
  const brandGradient = isGreen
    ? "linear-gradient(135deg, #0e572b 0%, #126C36 100%)"
    : `linear-gradient(135deg, ${brandPrimary} 0%, ${theme?.accentHoverColor || brandPrimary} 100%)`;

  const { data: notifications = [], isLoading, refetch } = useNotifications();
  const { data: pushStats, refetch: refetchStats } = usePushStats(true);

  const createNotification = useCreateNotification();
  const deleteNotification = useDeleteNotification();
  const updateNotification = useUpdateNotification();

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [type, setType] = useState("info");
  const [targetAudience, setTargetAudience] = useState("ALL");
  const [sendPushNow, setSendPushNow] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [resendingId, setResendingId] = useState(null);
  const [isTestingSelf, setIsTestingSelf] = useState(false);
  const [permState, setPermState] = useState(() => getNotificationPermission());

  const metaById = pushStats?.metaById || {};
  const totalDevices = pushStats?.totalDevices ?? 0;
  const uniqueUsers = pushStats?.uniqueUsers ?? 0;
  const byRole = pushStats?.byRole || { VENDEDORES: 0, FACTURACION: 0, ADMIN: 0 };
  const vapidConfigured = pushStats?.vapidConfigured ?? false;

  const selectedTypeMeta = useMemo(() => getAnnouncementTypeMeta(type), [type]);
  const selectedAudienceMeta = useMemo(() => getAudienceMeta(targetAudience), [targetAudience]);
  const SelectedTypeIcon = TYPE_ICONS[selectedTypeMeta.iconKey] || Info;
  const SelectedAudienceIcon = AUDIENCE_ICONS[selectedAudienceMeta.iconKey] || Globe;

  const resetForm = () => {
    setTitle("");
    setMessage("");
    setType("info");
    setTargetAudience("ALL");
    setSendPushNow(true);
    setEditingId(null);
  };

  const applyTemplate = (tpl) => {
    setTitle(tpl.title);
    setMessage(tpl.message);
    setType(tpl.type);
    setTargetAudience(tpl.targetAudience);
    setSendPushNow(true);
  };

  const handleEnableOnThisDevice = async () => {
    setIsTestingSelf(true);
    try {
      await subscribeToPush({ id: userId, username, role });
      setPermState(getNotificationPermission());
      await testPushNotification(username);
      refetchStats();
      toast({
        title: "Dispositivo suscrito y probado",
        description: "Deberías ver y escuchar la alerta nativa de prueba en este equipo.",
        status: "success",
        duration: 4000,
        isClosable: true,
      });
    } catch (err) {
      setPermState(getNotificationPermission());
      toast({
        title: "No se pudo activar Web Push",
        description: err?.message || "Verifica los permisos de notificaciones en tu navegador.",
        status: "warning",
        duration: 4500,
        isClosable: true,
      });
    } finally {
      setIsTestingSelf(false);
    }
  };

  const handleBroadcastPush = async ({ announcementId, cleanTitle, cleanMessage, notifType, audience }) => {
    try {
      const res = await broadcastAnnouncementPush({
        announcementId,
        title: cleanTitle,
        message: cleanMessage,
        type: notifType,
        targetAudience: audience,
        sendPush: true,
      });
      queryClient.invalidateQueries({ queryKey: ["pushStats"] });
      queryClient.invalidateQueries({ queryKey: ["announcementMeta"] });
      toast({
        title: "Alerta enviada en tiempo real",
        description:
          res?.delivered > 0
            ? `Notificación push entregada a ${res.delivered} dispositivo(s) y emitida en vivo.`
            : "Emitida en vivo a sesiones abiertas.",
        status: "success",
        duration: 4500,
        isClosable: true,
        position: "top-right",
      });
    } catch (err) {
      toast({
        title: "Comunicado guardado, aviso en difusión",
        description: err?.response?.data?.message || "Se guardó el comunicado pero falló la difusión Push.",
        status: "warning",
        duration: 4500,
        isClosable: true,
      });
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanMessage = message.trim();
    if (!cleanTitle || !cleanMessage) return;

    if (editingId) {
      updateNotification.mutate(
        {
          id: editingId,
          data: { title: cleanTitle, message: cleanMessage, type, updatedBy: username || "Admin" },
        },
        {
          onSuccess: async () => {
            if (sendPushNow) {
              await handleBroadcastPush({
                announcementId: editingId,
                cleanTitle,
                cleanMessage,
                notifType: type,
                audience: targetAudience,
              });
            }
            resetForm();
          },
        }
      );
    } else {
      createNotification.mutate(
        { title: cleanTitle, message: cleanMessage, type, createdBy: username || "Admin" },
        {
          onSuccess: async (res) => {
            const newId = res?.notification?.id || res?.id || null;
            if (sendPushNow) {
              await handleBroadcastPush({
                announcementId: newId,
                cleanTitle,
                cleanMessage,
                notifType: type,
                audience: targetAudience,
              });
            } else if (newId) {
              await broadcastAnnouncementPush({
                announcementId: newId,
                title: cleanTitle,
                message: cleanMessage,
                type,
                targetAudience,
                sendPush: false,
              }).catch(() => {});
            }
            resetForm();
          },
        }
      );
    }
  };

  const handleDelete = (id) => {
    deleteNotification.mutate(id, {
      onSuccess: () => {
        deleteAnnouncementMeta(id);
      },
    });
  };

  const handleEdit = (n) => {
    const meta = metaById[String(n.id)] || {};
    setTitle(n.title || "");
    setMessage(n.message || "");
    setType(n.type || "info");
    setTargetAudience(meta.targetAudience || "ALL");
    setSendPushNow(false);
    setEditingId(n.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleResendPush = async (n) => {
    const meta = metaById[String(n.id)] || {};
    setResendingId(n.id);
    try {
      await handleBroadcastPush({
        announcementId: n.id,
        cleanTitle: n.title,
        cleanMessage: n.message,
        notifType: n.type || "info",
        audience: meta.targetAudience || "ALL",
      });
    } finally {
      setResendingId(null);
    }
  };

  return (
    <Box w="full" minH="100vh" bg="gray.50" pb="72px">
      <TopHeaderBanner
        title="Comunicados y Alertas Push"
        subtitle="Difusión de avisos al Dashboard y notificaciones en tiempo real al equipo"
        showBack
        backTo="/dashboard"
        minH={{ base: "128px", sm: "145px", md: "160px" }}
        mb={0}
        refreshQueries={[["systemAnnouncements"], ["pushStats"]]}
      />

      <Box maxW="1200px" mx="auto" px={{ base: 2.5, sm: 3.5, md: 6 }} py={{ base: 3.5, md: 6 }}>
        <VStack align="stretch" spacing={{ base: 3.5, md: 5 }}>
          {/* ─── 3 TARJETAS KPI COMPACTAS ESTILO AUTOPARTES ─────────────────────── */}
          <SimpleGrid columns={{ base: 1, md: 3 }} spacing={{ base: 2.5, md: 4 }} alignItems="stretch">
            {/* Dispositivos Suscritos */}
            <Card bg="white" borderRadius="2xl" boxShadow="xs" border="1px solid" borderColor="gray.200" overflow="hidden" position="relative">
              <Box position="absolute" top="-16px" right="-16px" w="64px" h="64px" borderRadius="full" bg="green.50" opacity={0.6} pointerEvents="none" zIndex={0} />
              <CardBody position="relative" zIndex={1} p={{ base: 3, md: 4 }} display="flex" flexDirection="column" justifyContent="space-between">
                <Flex align="start" justify="space-between" gap={2}>
                  <Box minW={0}>
                    <HStack spacing={1.5} mb={0.5}>
                      <Box w="6px" h="6px" borderRadius="full" bg="green.500" flexShrink={0} />
                      <Text fontSize="10.5px" fontWeight="800" color="gray.500" textTransform="uppercase" letterSpacing="wider">
                        Dispositivos Push
                      </Text>
                    </HStack>
                    <HStack align="baseline" spacing={1.5}>
                      <Text fontSize={{ base: "xl", md: "2xl" }} fontWeight="900" color="green.700" lineHeight="1.1">
                        {totalDevices}
                      </Text>
                      <Text fontSize="11px" color="gray.500" fontWeight="600">
                        ({uniqueUsers} {uniqueUsers === 1 ? "usuario" : "usuarios"})
                      </Text>
                    </HStack>
                  </Box>
                  <Button
                    size="xs"
                    h="26px"
                    px={2.5}
                    colorScheme="green"
                    variant="outline"
                    borderRadius="lg"
                    fontSize="11px"
                    fontWeight="700"
                    leftIcon={<Bell size={12} />}
                    isLoading={isTestingSelf}
                    onClick={handleEnableOnThisDevice}
                  >
                    {permState === "granted" ? "Probar aquí" : "Activar aquí"}
                  </Button>
                </Flex>
                <HStack spacing={1.5} mt={2.5} wrap="wrap">
                  <Badge colorScheme="blue" variant="subtle" fontSize="10px" borderRadius="md" px={2} py={0.5} fontWeight="700">
                    {byRole.VENDEDORES || 0} Vendedores
                  </Badge>
                  <Badge colorScheme="purple" variant="subtle" fontSize="10px" borderRadius="md" px={2} py={0.5} fontWeight="700">
                    {byRole.FACTURACION || 0} Facturación
                  </Badge>
                  <Badge colorScheme="gray" variant="subtle" fontSize="10px" borderRadius="md" px={2} py={0.5} fontWeight="700">
                    {byRole.ADMIN || 0} Admin
                  </Badge>
                </HStack>
              </CardBody>
            </Card>

            {/* Canal de Entrega */}
            <Card bg="white" borderRadius="2xl" boxShadow="xs" border="1px solid" borderColor="gray.200" overflow="hidden" position="relative">
              <Box position="absolute" top="-16px" right="-16px" w="64px" h="64px" borderRadius="full" bg="green.50" opacity={0.6} pointerEvents="none" zIndex={0} />
              <CardBody position="relative" zIndex={1} p={{ base: 3, md: 4 }} display="flex" flexDirection="column" justifyContent="space-between">
                <Flex align="start" justify="space-between" gap={2}>
                  <Box minW={0}>
                    <HStack spacing={1.5} mb={0.5}>
                      <Radio size={13} color={vapidConfigured ? "#16a34a" : "#15803d"} />
                      <Text fontSize="10.5px" fontWeight="800" color="gray.500" textTransform="uppercase" letterSpacing="wider">
                        Canal en Tiempo Real
                      </Text>
                    </HStack>
                    <Badge
                      mt={1}
                      colorScheme="green"
                      variant="subtle"
                      fontSize="10.5px"
                      px={2}
                      py={0.5}
                      borderRadius="md"
                      fontWeight="800"
                    >
                      {vapidConfigured ? "Push 2do Plano + Vivo" : "Alertas en Vivo Activas"}
                    </Badge>
                  </Box>
                  <Flex w="36px" h="36px" borderRadius="xl" bg="green.100" color="green.700" align="center" justify="center" flexShrink={0}>
                    <Smartphone size={17} />
                  </Flex>
                </Flex>
                <Text fontSize="11px" color="gray.500" mt={2.5} lineHeight="short">
                  {vapidConfigured
                    ? "Envía alertas sonoras al dispositivo incluso con el navegador minimizado."
                    : "Notifica con sonido en sesiones abiertas y en el Dashboard de cada usuario."}
                </Text>
              </CardBody>
            </Card>

            {/* Comunicados Publicados */}
            <Card bg="white" borderRadius="2xl" boxShadow="xs" border="1px solid" borderColor="gray.200" overflow="hidden" position="relative">
              <Box position="absolute" top="-16px" right="-16px" w="64px" h="64px" borderRadius="full" bg="green.50" opacity={0.6} pointerEvents="none" zIndex={0} />
              <CardBody position="relative" zIndex={1} p={{ base: 3, md: 4 }} display="flex" flexDirection="column" justifyContent="space-between">
                <Flex align="start" justify="space-between" gap={2}>
                  <Box minW={0}>
                    <HStack spacing={1.5} mb={0.5}>
                      <Megaphone size={13} color="#126C36" />
                      <Text fontSize="10.5px" fontWeight="800" color="gray.500" textTransform="uppercase" letterSpacing="wider">
                        Comunicados Activos
                      </Text>
                    </HStack>
                    <HStack align="baseline" spacing={1.5}>
                      <Text fontSize={{ base: "xl", md: "2xl" }} fontWeight="900" color="gray.800" lineHeight="1.1">
                        {notifications.length}
                      </Text>
                      <Text fontSize="11px" color="gray.500" fontWeight="600">
                        publicados
                      </Text>
                    </HStack>
                  </Box>
                  <Flex w="36px" h="36px" borderRadius="xl" bg="green.100" color="green.700" align="center" justify="center" flexShrink={0}>
                    <Users size={17} />
                  </Flex>
                </Flex>
                <Text fontSize="11px" color="gray.500" mt={2.5} lineHeight="short">
                  Los avisos recientes (7 días) se muestran en Dashboard y Campanita.
                </Text>
              </CardBody>
            </Card>
          </SimpleGrid>

          {/* ─── GRID PRINCIPAL 2 COLUMNAS COMPACTAS Y EQUILIBRADAS ───────────────── */}
          <Grid
            templateColumns={{ base: "1fr", lg: "1.05fr 0.95fr" }}
            gap={{ base: 3.5, md: 4 }}
            alignItems="stretch"
          >
            {/* IZQUIERDA: FORMULARIO */}
            <GridItem minW={0} display="flex">
              <Card w="full" bg="white" borderRadius="2xl" border="1px solid" borderColor="gray.200" boxShadow="xs">
                <CardBody p={{ base: 3.5, md: 5 }} display="flex" flexDirection="column">
                  <Flex justify="space-between" align="center" mb={3} wrap="wrap" gap={2}>
                    <HStack spacing={2.5}>
                      <Flex w="34px" h="34px" borderRadius="xl" bg="green.50" color="green.700" align="center" justify="center" flexShrink={0}>
                        <Megaphone size={17} />
                      </Flex>
                      <Box>
                        <Text fontSize="sm" fontWeight="800" color="gray.800" lineHeight="tight">
                          {editingId ? "Editar Comunicado" : "Nuevo Comunicado"}
                        </Text>
                        <Text fontSize="11px" color="gray.500">
                          Redacta un aviso para el equipo o dispara una alerta push
                        </Text>
                      </Box>
                    </HStack>
                    {editingId && (
                      <Button size="xs" variant="ghost" colorScheme="gray" onClick={resetForm}>
                        Cancelar edición
                      </Button>
                    )}
                  </Flex>

                  {!editingId && (
                    <Box mb={3.5} p={2.5} bg="gray.50" borderRadius="xl" border="1px solid" borderColor="gray.200">
                      <Text fontSize="10.5px" fontWeight="800" color="gray.500" textTransform="uppercase" letterSpacing="wide" mb={1.5}>
                        Plantillas rápidas
                      </Text>
                      <HStack spacing={2} wrap="wrap">
                        {QUICK_TEMPLATES.map((tpl) => {
                          const TplIcon = tpl.icon;
                          const tplScheme = tpl.type === "alert" ? "red" : tpl.type === "warn" ? "orange" : "blue";
                          return (
                            <Button
                              key={tpl.label}
                              size="xs"
                              h="28px"
                              variant="subtle"
                              colorScheme={tplScheme}
                              bg={`${tplScheme}.50`}
                              color={`${tplScheme}.700`}
                              border="1px solid"
                              borderColor={`${tplScheme}.200`}
                              _hover={{ bg: `${tplScheme}.100` }}
                              borderRadius="lg"
                              fontSize="11px"
                              fontWeight="700"
                              leftIcon={<TplIcon size={12} />}
                              onClick={() => applyTemplate(tpl)}
                            >
                              {tpl.label}
                            </Button>
                          );
                        })}
                      </HStack>
                    </Box>
                  )}

                  <VStack as="form" spacing={3} align="stretch" flex={1} onSubmit={handleSubmit}>
                    <Box>
                      <Text mb={1} fontSize="xs" fontWeight="700" color="gray.700">
                        Título
                      </Text>
                      <Input
                        size="sm"
                        bg="gray.50"
                        _focus={{ bg: "white" }}
                        placeholder="Ej. Nuevas ofertas del mes / Cierre de facturación"
                        value={title}
                        maxLength={120}
                        borderRadius="xl"
                        focusBorderColor="green.600"
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </Box>

                    <Box>
                      <Flex justify="space-between" mb={1}>
                        <Text fontSize="xs" fontWeight="700" color="gray.700">
                          Mensaje
                        </Text>
                        <Text fontSize="11px" color="gray.400">
                          {message.length}/400
                        </Text>
                      </Flex>
                      <Textarea
                        size="sm"
                        bg="gray.50"
                        _focus={{ bg: "white" }}
                        placeholder="Escribe el comunicado que verá y escuchará tu equipo..."
                        value={message}
                        maxLength={400}
                        rows={3}
                        borderRadius="xl"
                        focusBorderColor="green.600"
                        onChange={(e) => setMessage(e.target.value)}
                      />
                    </Box>

                    <Box p={2.5} bg="gray.50" borderRadius="xl" border="1px solid" borderColor="gray.200">
                      <Text mb={1.5} fontSize="xs" fontWeight="700" color="gray.700">
                        Prioridad
                      </Text>
                      <SimpleGrid columns={3} spacing={2}>
                        {ANNOUNCEMENT_TYPES.map((t) => {
                          const active = type === t.value;
                          const IconComp = TYPE_ICONS[t.iconKey] || Info;
                          return (
                            <Button
                              key={t.value}
                              type="button"
                              size="xs"
                              h="34px"
                              variant={active ? "solid" : "outline"}
                              colorScheme={t.colorScheme}
                              bg={active ? undefined : t.bgHex}
                              borderColor={active ? undefined : t.borderHex}
                              _hover={active ? undefined : { opacity: 0.9 }}
                              borderRadius="xl"
                              fontSize="11px"
                              fontWeight="700"
                              leftIcon={<IconComp size={13} />}
                              onClick={() => setType(t.value)}
                            >
                              {t.label}
                            </Button>
                          );
                        })}
                      </SimpleGrid>
                    </Box>

                    <Box p={2.5} bg="gray.50" borderRadius="xl" border="1px solid" borderColor="gray.200">
                      <Text mb={1.5} fontSize="xs" fontWeight="700" color="gray.700">
                        Destinatarios
                      </Text>
                      <SimpleGrid columns={{ base: 2, sm: 4 }} spacing={2}>
                        {ANNOUNCEMENT_AUDIENCES.map((aud) => {
                          const active = targetAudience === aud.value;
                          const AudIcon = AUDIENCE_ICONS[aud.iconKey] || Globe;
                          return (
                            <Button
                              key={aud.value}
                              type="button"
                              size="xs"
                              h="34px"
                              variant={active ? "solid" : "outline"}
                              colorScheme={aud.colorScheme}
                              bg={active ? undefined : `${aud.colorScheme}.50`}
                              borderColor={active ? undefined : `${aud.colorScheme}.200`}
                              _hover={active ? undefined : { bg: `${aud.colorScheme}.100` }}
                              borderRadius="xl"
                              fontSize="11px"
                              fontWeight="700"
                              leftIcon={<AudIcon size={12} />}
                              onClick={() => setTargetAudience(aud.value)}
                            >
                              {aud.shortLabel}
                            </Button>
                          );
                        })}
                      </SimpleGrid>
                    </Box>

                    <Flex
                      align="center"
                      justify="space-between"
                      px={3}
                      py={2.5}
                      borderRadius="xl"
                      bg={sendPushNow ? "green.50" : "gray.50"}
                      border="1px solid"
                      borderColor={sendPushNow ? "green.200" : "gray.200"}
                      gap={3}
                    >
                      <HStack spacing={2.5} minW={0}>
                        <Flex
                          w="30px"
                          h="30px"
                          borderRadius="lg"
                          bg={sendPushNow ? "green.600" : "gray.400"}
                          color="white"
                          align="center"
                          justify="center"
                          flexShrink={0}
                        >
                          <BellRing size={15} />
                        </Flex>
                        <Box minW={0}>
                          <Text fontSize="xs" fontWeight="800" color="gray.800">
                            Enviar alerta Push con sonido
                          </Text>
                          <Text fontSize="11px" color="gray.600" lineHeight="short">
                            Notifica al instante a {selectedAudienceMeta.label.toLowerCase()}.
                          </Text>
                        </Box>
                      </HStack>
                      <Switch
                        colorScheme="green"
                        size="md"
                        isChecked={sendPushNow}
                        onChange={(e) => setSendPushNow(e.target.checked)}
                      />
                    </Flex>

                    <Button
                      mt="auto"
                      type="submit"
                      size="sm"
                      h="40px"
                      bg={brandGradient}
                      color="white"
                      _hover={{ opacity: 0.92 }}
                      _disabled={{ opacity: 0.5, cursor: "not-allowed" }}
                      borderRadius="xl"
                      fontSize="xs"
                      fontWeight="800"
                      leftIcon={sendPushNow ? <Send size={15} /> : <CheckCircle2 size={15} />}
                      isDisabled={!title.trim() || !message.trim()}
                      isLoading={editingId ? updateNotification.isPending : createNotification.isPending}
                    >
                      {editingId
                        ? sendPushNow
                          ? "Guardar y Reenviar Alerta"
                          : "Guardar Cambios"
                        : sendPushNow
                        ? "Publicar y Enviar Alerta"
                        : "Publicar en Dashboard"}
                    </Button>
                  </VStack>
                </CardBody>
              </Card>
            </GridItem>

            {/* DERECHA: VISTA PREVIA LIMPIA + HISTORIAL */}
            <GridItem minW={0} display="flex" flexDirection="column" gap={{ base: 3.5, md: 4 }}>
              {/* Vista previa limpia en estilo institucional claro */}
              <Card bg="white" borderRadius="2xl" border="1px solid" borderColor="gray.200" boxShadow="xs">
                <CardBody p={{ base: 3, md: 4 }}>
                  <Flex justify="space-between" align="center" mb={2}>
                    <HStack spacing={1.5}>
                      <Smartphone size={14} color="#126C36" />
                      <Text fontSize="11px" fontWeight="800" color="gray.500" textTransform="uppercase" letterSpacing="wide">
                        Vista previa de alerta
                      </Text>
                    </HStack>
                    <Badge colorScheme={selectedAudienceMeta.colorScheme} variant="subtle" fontSize="10px" borderRadius="md" px={2}>
                      <HStack spacing={1}>
                        <SelectedAudienceIcon size={10} />
                        <Text>{selectedAudienceMeta.shortLabel}</Text>
                      </HStack>
                    </Badge>
                  </Flex>

                  <Box
                    p={3}
                    borderRadius="xl"
                    bg={selectedTypeMeta.bgHex}
                    border="1px solid"
                    borderColor={selectedTypeMeta.borderHex}
                    borderLeft="4px solid"
                    borderLeftColor={selectedTypeMeta.accentHex}
                  >
                    <HStack spacing={2.5} align="start">
                      <Flex
                        w="32px"
                        h="32px"
                        borderRadius="lg"
                        bg={brandGradient}
                        color="white"
                        align="center"
                        justify="center"
                        flexShrink={0}
                      >
                        <SelectedTypeIcon size={15} />
                      </Flex>
                      <Box minW={0} flex={1}>
                        <Flex justify="space-between" align="center" gap={2}>
                          <Text fontSize="10.5px" fontWeight="800" color="green.700">
                            Autopartes León • Ahora
                          </Text>
                          <Badge colorScheme={selectedTypeMeta.colorScheme} fontSize="9.5px" borderRadius="md" px={1.5}>
                            {selectedTypeMeta.shortLabel}
                          </Badge>
                        </Flex>
                        <Text fontSize="xs" fontWeight="800" color="gray.900" mt={0.5} noOfLines={1}>
                          {title.trim() || "Título de tu comunicado"}
                        </Text>
                        <Text fontSize="11.5px" color="gray.600" mt={0.5} noOfLines={2} lineHeight="short">
                          {message.trim() || "Aquí aparecerá el mensaje que recibirá el equipo en su pantalla."}
                        </Text>
                      </Box>
                    </HStack>
                  </Box>
                </CardBody>
              </Card>

              {/* Historial de comunicados */}
              <Card flex={1} bg="white" borderRadius="2xl" border="1px solid" borderColor="gray.200" boxShadow="xs" display="flex" flexDirection="column">
                <CardBody p={{ base: 3.5, md: 4 }} display="flex" flexDirection="column" flex={1}>
                  <Flex justify="space-between" align="center" mb={3}>
                    <HStack spacing={2}>
                      <Users size={16} color="#126C36" />
                      <Text fontSize="sm" fontWeight="800" color="gray.800">
                        Comunicados Recientes ({notifications.length})
                      </Text>
                    </HStack>
                    <Tooltip label="Actualizar lista" hasArrow>
                      <IconButton
                        aria-label="Actualizar comunicados"
                        icon={<RefreshCw size={14} />}
                        size="xs"
                        variant="ghost"
                        onClick={() => {
                          refetch();
                          refetchStats();
                        }}
                      />
                    </Tooltip>
                  </Flex>

                  {isLoading ? (
                    <VStack spacing={2.5} align="stretch" flex={1}>
                      {[1, 2, 3].map((i) => (
                        <Skeleton key={i} height="76px" borderRadius="xl" />
                      ))}
                    </VStack>
                  ) : notifications.length === 0 ? (
                    <Flex
                      flex={1}
                      minH="180px"
                      direction="column"
                      align="center"
                      justify="center"
                      px={4}
                      py={6}
                      textAlign="center"
                      bg="gray.50"
                      borderRadius="xl"
                      border="1.5px dashed"
                      borderColor="gray.200"
                    >
                      <Box color="gray.400" mb={2}>
                        <Inbox size={26} />
                      </Box>
                      <Text fontWeight="700" fontSize="xs" color="gray.700">
                        Sin comunicados publicados aún
                      </Text>
                      <Text fontSize="11px" color="gray.500" mt={0.5} maxW="260px" lineHeight="short">
                        Crea un aviso en el panel izquierdo para notificar a vendedores o facturación.
                      </Text>
                    </Flex>
                  ) : (
                    <VStack align="stretch" spacing={2.5} flex={1} maxH={{ lg: "375px" }} overflowY="auto" pr={{ lg: 1 }}>
                      {notifications.map((n) => {
                        const tMeta = getAnnouncementTypeMeta(n.type);
                        const meta = metaById[String(n.id)] || {};
                        const audMeta = getAudienceMeta(meta.targetAudience || "ALL");
                        const TypeIcon = TYPE_ICONS[tMeta.iconKey] || Info;
                        const AudIcon = AUDIENCE_ICONS[audMeta.iconKey] || Globe;
                        const isResending = resendingId === n.id;

                        return (
                          <Box
                            key={n.id}
                            p={3}
                            borderRadius="xl"
                            border="1px solid"
                            borderColor="gray.200"
                            borderLeft="4px solid"
                            borderLeftColor={tMeta.accentHex}
                            bg="white"
                            _hover={{ boxShadow: "xs", borderColor: tMeta.borderHex }}
                            transition="all 0.15s"
                          >
                            <Flex justify="space-between" align="start" gap={2} mb={1} wrap="wrap">
                              <HStack spacing={1.5} wrap="wrap">
                                <Badge colorScheme={tMeta.colorScheme} fontSize="10px" borderRadius="md" px={1.5} py={0.5} fontWeight="700">
                                  <HStack spacing={1}>
                                    <TypeIcon size={10} />
                                    <Text>{tMeta.shortLabel.toUpperCase()}</Text>
                                  </HStack>
                                </Badge>
                                <Badge colorScheme={audMeta.colorScheme} variant="subtle" fontSize="10px" borderRadius="md" px={1.5} py={0.5} fontWeight="600">
                                  <HStack spacing={1}>
                                    <AudIcon size={10} />
                                    <Text>{audMeta.shortLabel}</Text>
                                  </HStack>
                                </Badge>
                                {typeof meta.deliveredCount === "number" && (
                                  <Badge colorScheme="gray" variant="outline" fontSize="10px" borderRadius="md" px={1.5} py={0.5}>
                                    Push: {meta.deliveredCount}
                                  </Badge>
                                )}
                              </HStack>

                              <HStack spacing={1}>
                                <Tooltip label="Reenviar alerta Push ahora" hasArrow>
                                  <Button
                                    size="xs"
                                    h="24px"
                                    colorScheme="green"
                                    variant="subtle"
                                    fontSize="10.5px"
                                    leftIcon={<Send size={10} />}
                                    isLoading={isResending}
                                    onClick={() => handleResendPush(n)}
                                  >
                                    Push
                                  </Button>
                                </Tooltip>
                                <Tooltip label="Editar comunicado" hasArrow>
                                  <IconButton
                                    aria-label="Editar comunicado"
                                    icon={<EditIcon />}
                                    colorScheme="yellow"
                                    variant="ghost"
                                    size="xs"
                                    onClick={() => handleEdit(n)}
                                  />
                                </Tooltip>
                                <Tooltip label="Eliminar comunicado" hasArrow>
                                  <IconButton
                                    aria-label="Eliminar comunicado"
                                    icon={<DeleteIcon />}
                                    colorScheme="red"
                                    variant="ghost"
                                    size="xs"
                                    onClick={() => handleDelete(n.id)}
                                    isLoading={deleteNotification.isPending}
                                  />
                                </Tooltip>
                              </HStack>
                            </Flex>

                            <Text fontWeight="800" fontSize="xs" color="gray.900" lineHeight="short">
                              {n.title}
                            </Text>
                            <Text fontSize="11.5px" color="gray.600" mt={0.5} whiteSpace="pre-line">
                              {n.message}
                            </Text>

                            <Flex justify="space-between" align="center" mt={2} pt={1.5} borderTop="1px dashed" borderColor="gray.100" fontSize="10px" color="gray.400">
                              <Text fontWeight="600">Por: {n.createdBy || "Admin"}</Text>
                              <Text>
                                {n.createdAt
                                  ? new Date(n.createdAt).toLocaleString("es-PE", {
                                      day: "2-digit",
                                      month: "short",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })
                                  : ""}
                              </Text>
                            </Flex>
                          </Box>
                        );
                      })}
                    </VStack>
                  )}
                </CardBody>
              </Card>
            </GridItem>
          </Grid>
        </VStack>
      </Box>
    </Box>
  );
}
