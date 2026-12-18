import { useState, useRef, useEffect, lazy, Suspense } from "react";
import { useNavigate } from "react-router-dom";
import { 
  Box, 
  Text, 
  Flex,
  Grid,
  SimpleGrid,
  HStack,
  VStack,
  IconButton,
  Skeleton,
  useBreakpointValue,
  useColorModeValue,
  Select,
  Button,
  Alert,
  AlertIcon,
  AlertTitle,
  AlertDescription,
  Badge,
  Progress,
} from "@chakra-ui/react";
import { ChevronLeftIcon, ChevronRightIcon } from "@chakra-ui/icons";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { Calendar, RotateCcw, UserCheck, X as CloseIcon, Info, AlertTriangle, BellRing } from "lucide-react";

import { useAuthStore } from "../../../features/auth/stores/useAuthStore";
import { useHeaderTheme } from "../../../hooks/useHeaderTheme";
import { useHasAccess, useIsAdmin } from "../../../shared/utils/permissions";
import { useIsFetching } from "@tanstack/react-query";
import {
  useQuotesSellers,
  useQuotesSellersAdmin,
  useNotifications as useSystemAnnouncements,
  useAnnouncementMeta,
} from "../hooks/queries/dashboardQueries";
import {
  filterVisibleAnnouncements,
  getDismissedAnnouncementIds,
  dismissAnnouncementForUser,
  getAnnouncementTypeMeta,
  getAudienceMeta,
} from "../utils/announcementUtils";
import { QUERY_KEYS } from "../../../shared/utils/queryKeys";

import { TopHeaderBanner } from "../../../components/TopHeaderBanner";
import { QuickActions } from "../components/QuickActions";
import { SalesSummary } from "../components/SalesSummary";
import { SalesStats } from "../components/SalesStats";
import { DashboardCommercialPanel } from "../components/DashboardCommercialPanel";
import SellerSelect from "../../../components/SellerSelect";

// recharts (~500 KB) se descarga solo cuando la gráfica se muestra, no en cada arranque de la app.
// En modo offline evita tumbar todo el Dashboard si el chunk aún no está en caché.
const SurfaceChartCard = lazy(() =>
  import("../components/SurfaceChartCard")
    .then((m) => ({ default: m.SurfaceChartCard }))
    .catch(() => ({ default: () => null }))
);

const MONTH_NAMES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

// Calcula los últimos N meses desde hoy (incluyendo el actual)
function getLastNMonths(n = 3) {
  const today = new Date();
  const result = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    result.push({
      month: d.getMonth() + 1,
      year: d.getFullYear(),
      label: `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`,
    });
  }
  return result;
}

export function DashboardPage() {
  const navigate = useNavigate();

  const { salesEmployeeCode, username, role } = useAuthStore();
  const isMobileLayout = useBreakpointValue({ base: true, md: false });
  const { theme } = useHeaderTheme();
  const isGreen = !theme?.key || theme.key === "green";
  const carouselRef = useRef(null);
  const [activeCardIndex, setActiveCardIndex] = useState(0);

  const hasAccess = useHasAccess();
  const isAdmin = useIsAdmin();

  const { data: systemAnnouncements = [] } = useSystemAnnouncements();
  const { data: announcementMetaMap = {} } = useAnnouncementMeta();
  const [dismissedAnnouncementIds, setDismissedAnnouncementIds] = useState(() =>
    getDismissedAnnouncementIds(username)
  );

  useEffect(() => {
    setDismissedAnnouncementIds(getDismissedAnnouncementIds(username));
    const syncDismissed = () => setDismissedAnnouncementIds(getDismissedAnnouncementIds(username));
    window.addEventListener("localAnnouncementsUpdated", syncDismissed);
    return () => window.removeEventListener("localAnnouncementsUpdated", syncDismissed);
  }, [username]);

  const visibleAnnouncements = filterVisibleAnnouncements({
    announcements: systemAnnouncements,
    metaById: announcementMetaMap,
    role: role || localStorage.getItem("role") || "",
    username,
    isAdmin,
    dismissedIds: dismissedAnnouncementIds,
  });

  // Roles y Permisos Granulares
  const isVendedor = !isAdmin && !!(salesEmployeeCode && Number(salesEmployeeCode) > 0 && Number(salesEmployeeCode) !== 20);

  const hasAdminQuotesAccess =
    hasAccess("GET /AdminQuotesSellers/:slpCode/:month") ||
    hasAccess("GET:/AdminQuotesSellers/:slpCode/:month");

  const hasQuotesAccess =
    hasAccess("GET /quotesSellers/:slpCode/:month") ||
    hasAccess("GET:/quotesSellers/:slpCode/:month");

  const hasSellersAccess =
    hasAccess("GET /sellers") ||
    hasAccess("GET:/sellers");

  // Acceso al panel comercial global (Supervisor / Admin)
  const canFilterSellers =
    isAdmin || (hasSellersAccess && hasAdminQuotesAccess);

  // Permiso para ver métricas / metas comerciales (propias o globales)
  const canViewMetrics =
    isAdmin ||
    canFilterSellers ||
    hasQuotesAccess ||
    hasAdminQuotesAccess ||
    isVendedor;

  // Ver barra de selección de período comercial: Exclusivo para Administradores o con permiso explícito (Global/Admin)
  const canViewCommercialPeriod =
    isAdmin ||
    canFilterSellers ||
    hasAdminQuotesAccess;

  // 🗓️ Años dinámicos que CONTIENEN datos reales en SAP (2024 excluido por no tener registros)
  const currentRealYear = new Date().getFullYear();
  const currentRealMonth = new Date().getMonth() + 1;
  const AVAILABLE_YEARS = [currentRealYear, 2025]; // 2024 no se muestra al no tener registros en SAP

  // Estado para Vendedor (Últimos 3 Meses)
  const last3Months = getLastNMonths(3);
  const [selectedPeriodIdx, setSelectedPeriodIdx] = useState(0);

  // Estado para Administrador / Supervisores — Selección explícita de Mes y Año con datos
  const [adminYear, setAdminYear] = useState(currentRealYear);
  const [adminMonth, setAdminMonth] = useState(currentRealMonth);

  // Ocultar meses futuros en el año en curso (ej. de Septiembre a Diciembre en 2026)
  const maxMonthForAdminYear = adminYear === currentRealYear ? currentRealMonth : 12;
  const availableAdminMonths = MONTH_NAMES.slice(0, maxMonthForAdminYear);

  const handleAdminYearChange = (newYear) => {
    setAdminYear(newYear);
    if (newYear === currentRealYear && adminMonth > currentRealMonth) {
      setAdminMonth(currentRealMonth);
    }
  };

  // Derivar año y mes según rol y permisos
  const selectedPeriod = last3Months[selectedPeriodIdx] || last3Months[0];
  const selectedYear  = canViewCommercialPeriod ? adminYear : selectedPeriod.year;
  const selectedMonth = canViewCommercialPeriod ? adminMonth : selectedPeriod.month;

  // ⚠️ Siempre monthFrom === monthTo para evitar descuadres con SAP
  const yearFrom  = selectedYear;
  const monthFrom = selectedMonth;
  const monthTo   = selectedMonth;

  const [selectedSellerCode, setSelectedSellerCode] = useState(isVendedor && !canFilterSellers ? salesEmployeeCode : 0);
  const [selectedSellerOption, setSelectedSellerOption] = useState({ value: 0, label: "Todos los vendedores" });

  const querySlpCode = canFilterSellers ? (selectedSellerCode || 0) : (salesEmployeeCode || 0);

  const isCurrentMonthView = selectedYear === currentRealYear && selectedMonth === currentRealMonth;

  const handleSelectCurrentMonth = () => {
    if (canViewCommercialPeriod) {
      setAdminYear(currentRealYear);
      setAdminMonth(currentRealMonth);
    } else {
      setSelectedPeriodIdx(0);
    }
  };

  const handleSelectPrevMonth = () => {
    if (canViewCommercialPeriod) {
      if (adminMonth === 1) {
        const prevYear = adminYear - 1;
        if (AVAILABLE_YEARS.includes(prevYear)) {
          setAdminYear(prevYear);
          setAdminMonth(12);
        } else {
          setAdminMonth(1);
        }
      } else {
        setAdminMonth((m) => m - 1);
      }
    } else {
      setSelectedPeriodIdx((i) => Math.min(i + 1, last3Months.length - 1));
    }
  };

  const handleScroll = () => {
    if (!carouselRef.current) return;
    const scrollLeft = carouselRef.current.scrollLeft;
    const width = carouselRef.current.clientWidth;
    const index = Math.round(scrollLeft / (width * 0.85));
    setActiveCardIndex(Math.min(Math.max(index, 0), 2));
  };

  const scrollToCard = (index) => {
    if (!carouselRef.current) return;
    const width = carouselRef.current.clientWidth;
    const cardWidth = width * 0.85 + 16;
    carouselRef.current.scrollTo({
      left: index * cardWidth,
      behavior: "smooth",
    });
    setActiveCardIndex(index);
  };

  const handlePrev = () => scrollToCard(Math.max(activeCardIndex - 1, 0));
  const handleNext = () => scrollToCard(Math.min(activeCardIndex + 1, 2));

  // ✅ Queries V3 enviando siempre consulta directa y fresca por usuario
  const {
    data: vendedorData, 
    isLoading: vendedorLoading, 
    error: vendedorError 
  } = useQuotesSellers(
    { 
      slpCode: querySlpCode, 
      yearFrom, 
      monthFrom, 
      monthTo 
    }, 
    { enabled: canViewMetrics && !canFilterSellers }
  );

  const { 
    data: adminData, 
    isLoading: adminLoading, 
    error: adminError 
  } = useQuotesSellersAdmin(
    { 
      slpCode: querySlpCode, 
      yearFrom, 
      monthFrom, 
      monthTo 
    }, 
    { enabled: canViewMetrics && canFilterSellers }
  );

  const isLoading = canFilterSellers ? adminLoading : vendedorLoading;
  const error = canFilterSellers ? adminError : vendedorError;

  let resumenData = null;
  if (!canFilterSellers && vendedorData) {
    resumenData = Array.isArray(vendedorData) ? vendedorData[0] : vendedorData;
  } else if (canFilterSellers && adminData) {
    resumenData = Array.isArray(adminData) ? adminData[0] : adminData;
  }

  // Preservar el nombre real del vendedor si SAP devuelve "Sin datos" (ej. vendedor nuevo en mes anterior)
  if (resumenData && resumenData.VENDEDOR === "Sin datos") {
    const fallbackName = !canFilterSellers 
      ? username 
      : (selectedSellerOption && selectedSellerOption.value !== 0 ? selectedSellerOption.label : null);
    if (fallbackName) {
      resumenData = { ...resumenData, VENDEDOR: fallbackName };
    }
  }

  // Comprobar inicio de mes en cero
  const isStartOfMonthZero = isCurrentMonthView && resumenData && 
    Number(resumenData.AVANCE_MES_USD || 0) === 0 && 
    Number(resumenData.PEDIDOS_MES_USD || 0) === 0;

  const today = format(new Date(), "EEEE, d 'de' MMMM 'del' yyyy", { locale: es });
  const todayIso = format(new Date(), "yyyy-MM-dd");

  const refreshQueries = [
    [QUERY_KEYS.quotesSellers, querySlpCode, yearFrom, monthFrom, monthTo],
    [QUERY_KEYS.quotesSellersAdmin, querySlpCode, yearFrom, monthFrom, monthTo],
    ['topProducts'],
    ['promotions'],
    ['history'],
    ['dashboardMotives'],
    ['ordersCancelated'],
    ['topCanceledProducts'],
    ['topSelledProducts'],
    ['accountsReceivable'],
    [QUERY_KEYS.notifications],
    [QUERY_KEYS.exchangeRate, "USD", todayIso],
  ];

  const pageBg = useColorModeValue("gray.50", "gray.900");

  return (
    <Box w="full" minH="100vh" bg={pageBg} position="relative" overflowX="hidden">
      {/* Indicador de carga superior sutil y no invasivo */}
      {isLoading && (
        <Progress
          size="xs"
          isIndeterminate
          colorScheme={isGreen ? "green" : (theme?.accentColorScheme || "green")}
          position="fixed"
          top={0}
          left={0}
          right={0}
          zIndex={9999}
          bg="transparent"
        />
      )}

      {/* Header Integrado */}
      <TopHeaderBanner
        title={`Hola, ${username}.`}
        subtitle={today}
        showBack={false}
        showExchangeRate={true}
        refreshQueries={refreshQueries}
        mb={0}
      >
        <QuickActions />
      </TopHeaderBanner>

      {/* Sección Principales Métricas */}
      <Box maxW="1200px" mx="auto" px={{ base: 2, sm: 3.5, md: 4 }} py={{ base: 1.5, md: 6 }}>
        {/* Barra Superior de Filtros y Selección de Período Comercial (Concedido por Permisos o Admin) */}
        {canViewCommercialPeriod && (
          <Box
            bg="white"
            p={{ base: 2, sm: 3, md: 4 }}
            borderRadius={{ base: "xl", md: "2xl" }}
            boxShadow="sm"
            border="1px solid"
            borderColor="gray.100"
            mb={{ base: 2.5, md: 6 }}
            w="full"
          >
            {/* VISTA DESKTOP (lg y superior: todo en 1 fila elegante) */}
            <Flex
              display={{ base: "none", lg: "flex" }}
              justify="space-between"
              align="center"
              gap={3}
              w="full"
            >
              <HStack spacing={3}>
                <Box
                  p={2.5}
                  borderRadius="xl"
                  bg={isCurrentMonthView ? (isGreen ? "green.50" : (theme?.accentLightBg || "green.50")) : "gray.100"}
                  color={isCurrentMonthView ? (isGreen ? "green.700" : (theme?.accentTextColor || "green.700")) : "gray.600"}
                >
                  <Calendar size={20} />
                </Box>
                <VStack align="start" spacing={0}>
                  <HStack spacing={2}>
                    <Text fontWeight="800" fontSize="sm" color="gray.800">
                      Período Comercial
                    </Text>
                    <Badge
                      colorScheme={isCurrentMonthView ? (isGreen ? "green" : (theme?.accentColorScheme || "green")) : "blue"}
                      borderRadius="full"
                      px={2.5}
                      py={0.5}
                      fontSize="xs"
                    >
                      {isCurrentMonthView ? "Mes Actual" : `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`}
                    </Badge>
                  </HStack>
                  <Text fontSize="xs" color="gray.500">
                    Resumen de avance de ventas, pedidos y meta por vendedor
                  </Text>
                </VStack>
              </HStack>

              <HStack spacing={2}>
                <HStack spacing={1.5}>
                  <Button
                    size="xs"
                    h="36px"
                    px={3}
                    fontSize="xs"
                    fontWeight="700"
                    variant={isCurrentMonthView ? "solid" : "outline"}
                    colorScheme={isGreen ? "green" : (theme?.accentColorScheme || "green")}
                    bg={isCurrentMonthView ? (isGreen ? undefined : (theme?.accentColor || undefined)) : undefined}
                    _hover={isCurrentMonthView && !isGreen ? { bg: theme?.accentHoverColor || theme?.accentColor } : undefined}
                    borderRadius="xl"
                    onClick={handleSelectCurrentMonth}
                  >
                    Mes Actual
                  </Button>
                  <Button
                    size="xs"
                    h="36px"
                    px={3}
                    fontSize="xs"
                    fontWeight="700"
                    variant={!isCurrentMonthView ? "solid" : "outline"}
                    colorScheme="blue"
                    borderRadius="xl"
                    leftIcon={<RotateCcw size={14} />}
                    onClick={handleSelectPrevMonth}
                  >
                    Mes Anterior
                  </Button>
                </HStack>

                <HStack spacing={1.5}>
                  <Select
                    size="sm"
                    h="36px"
                    borderRadius="xl"
                    bg="gray.50"
                    borderColor="gray.200"
                    fontSize="xs"
                    fontWeight="600"
                    value={adminMonth}
                    onChange={(e) => setAdminMonth(Number(e.target.value))}
                    w="120px"
                  >
                    {availableAdminMonths.map((name, i) => (
                      <option key={i + 1} value={i + 1}>{name}</option>
                    ))}
                  </Select>
                  <Select
                    size="sm"
                    h="36px"
                    borderRadius="xl"
                    bg="gray.50"
                    borderColor="gray.200"
                    fontSize="xs"
                    fontWeight="600"
                    value={adminYear}
                    onChange={(e) => handleAdminYearChange(Number(e.target.value))}
                    w="95px"
                  >
                    {AVAILABLE_YEARS.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </Select>
                </HStack>

                {canFilterSellers && (
                  <Box w="210px">
                    <SellerSelect
                      selectedSeller={selectedSellerOption}
                      setSelectedSeller={(sel) => {
                        setSelectedSellerOption(sel);
                        setSelectedSellerCode(sel ? sel.value : 0);
                      }}
                      setValue={() => {}}
                      hideLabel={true}
                      size="sm"
                      placeholder="Filtrar por Vendedor"
                    />
                  </Box>
                )}
              </HStack>
            </Flex>

            {/* VISTA MÓVIL Y TABLET (base a md: orden vertical compacto y estilizado) */}
            <VStack
              display={{ base: "flex", lg: "none" }}
              spacing={1.5}
              align="stretch"
              w="full"
            >
              {/* Encabezado: Título + Badge */}
              <Flex justify="space-between" align="center" gap={2}>
                <HStack spacing={1.5}>
                  <Box
                    p={1}
                    borderRadius="md"
                    bg={isCurrentMonthView ? (isGreen ? "green.50" : (theme?.accentLightBg || "green.50")) : "gray.100"}
                    color={isCurrentMonthView ? (isGreen ? "green.700" : (theme?.accentTextColor || "green.700")) : "gray.600"}
                  >
                    <Calendar size={13} />
                  </Box>
                  <Text fontWeight="800" fontSize="11px" color="gray.800">
                    Período Comercial
                  </Text>
                </HStack>
                <Badge
                  colorScheme={isCurrentMonthView ? (isGreen ? "green" : (theme?.accentColorScheme || "green")) : "blue"}
                  borderRadius="full"
                  px={2}
                  py={0.2}
                  fontSize="9.5px"
                  fontWeight="800"
                >
                  {isCurrentMonthView ? "Mes Actual" : `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`}
                </Badge>
              </Flex>

              {/* Fila 1: Botones Mes Actual / Mes Anterior (50% cada uno) */}
              <Grid templateColumns="repeat(2, 1fr)" gap={1.5} w="full">
                <Button
                  size="xs"
                  h="28px"
                  fontSize="10.5px"
                  fontWeight="700"
                  variant={isCurrentMonthView ? "solid" : "outline"}
                  colorScheme={isGreen ? "green" : (theme?.accentColorScheme || "green")}
                  bg={isCurrentMonthView ? (isGreen ? undefined : (theme?.accentColor || undefined)) : undefined}
                  _hover={isCurrentMonthView && !isGreen ? { bg: theme?.accentHoverColor || theme?.accentColor } : undefined}
                  borderRadius="md"
                  onClick={handleSelectCurrentMonth}
                >
                  Mes Actual
                </Button>
                <Button
                  size="xs"
                  h="28px"
                  fontSize="10.5px"
                  fontWeight="700"
                  variant={!isCurrentMonthView ? "solid" : "outline"}
                  colorScheme="blue"
                  borderRadius="md"
                  leftIcon={<RotateCcw size={11} />}
                  onClick={handleSelectPrevMonth}
                >
                  Mes Anterior
                </Button>
              </Grid>

              {/* Fila 2: Selectores de Mes y Año en móvil */}
              <Grid templateColumns="1.3fr 1fr" gap={1.5} w="full">
                <Select
                  size="xs"
                  h="28px"
                  borderRadius="md"
                  bg="gray.50"
                  borderColor="gray.200"
                  fontSize="10.5px"
                  fontWeight="600"
                  value={adminMonth}
                  onChange={(e) => setAdminMonth(Number(e.target.value))}
                >
                  {availableAdminMonths.map((name, i) => (
                    <option key={i + 1} value={i + 1}>{name}</option>
                  ))}
                </Select>
                <Select
                  size="xs"
                  h="28px"
                  borderRadius="md"
                  bg="gray.50"
                  borderColor="gray.200"
                  fontSize="10.5px"
                  fontWeight="600"
                  value={adminYear}
                  onChange={(e) => handleAdminYearChange(Number(e.target.value))}
                >
                  {AVAILABLE_YEARS.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </Select>
              </Grid>

              {/* Fila 3: Selector de Vendedor (100% de ancho en móvil) */}
              {canFilterSellers && (
                <Box w="full" mt={0.5}>
                  <SellerSelect
                    selectedSeller={selectedSellerOption}
                    setSelectedSeller={(sel) => {
                      setSelectedSellerOption(sel);
                      setSelectedSellerCode(sel ? sel.value : 0);
                    }}
                    setValue={() => {}}
                    hideLabel={true}
                    size="sm"
                    placeholder="Filtrar por Vendedor"
                  />
                </Box>
              )}
            </VStack>
          </Box>
        )}

        {/* Comunicados / Alertas vigentes enviadas por Gerencia o Admin */}
        {visibleAnnouncements.length > 0 && (
          <VStack align="stretch" spacing={2} mb={4}>
            {visibleAnnouncements.slice(0, 3).map((ann) => {
              const tMeta = getAnnouncementTypeMeta(ann.type);
              const audMeta = getAudienceMeta(ann.targetAudience);
              const AnnIcon = tMeta.iconKey === "alert" ? BellRing : tMeta.iconKey === "warn" ? AlertTriangle : Info;
              return (
                <Box
                  key={ann.id}
                  bg={tMeta.bgHex}
                  border="1px solid"
                  borderColor={tMeta.borderHex}
                  borderLeft="4px solid"
                  borderLeftColor={tMeta.accentHex}
                  borderRadius="2xl"
                  px={{ base: 3, md: 4 }}
                  py={{ base: 2.5, md: 2.5 }}
                  boxShadow="xs"
                >
                  <Flex justify="space-between" align="start" gap={2.5}>
                    <HStack align="start" spacing={2.5} minW={0} flex={1}>
                      <Flex
                        w="28px"
                        h="28px"
                        borderRadius="lg"
                        bg="white"
                        border="1px solid"
                        borderColor={tMeta.borderHex}
                        color={tMeta.accentHex}
                        align="center"
                        justify="center"
                        flexShrink={0}
                        mt={0.5}
                      >
                        <AnnIcon size={15} />
                      </Flex>
                      <Box minW={0} flex={1}>
                        <HStack spacing={1.5} wrap="wrap" mb={0.5}>
                          <Text fontSize="xs" fontWeight="800" color="gray.900">
                            {ann.title}
                          </Text>
                          <Badge colorScheme={tMeta.colorScheme} fontSize="9.5px" borderRadius="md" px={1.5} fontWeight="700">
                            {tMeta.shortLabel.toUpperCase()}
                          </Badge>
                          <Badge colorScheme={audMeta.colorScheme} variant="subtle" fontSize="9.5px" borderRadius="md" px={1.5}>
                            {audMeta.shortLabel}
                          </Badge>
                        </HStack>
                        <Text fontSize="xs" color="gray.700" lineHeight="short" whiteSpace="pre-line">
                          {ann.message}
                        </Text>
                        <Text fontSize="10px" color="gray.500" mt={0.5} fontWeight="600">
                          {ann.createdBy ? `Por ${ann.createdBy} • ` : ""}
                          {ann.createdAt
                            ? new Date(ann.createdAt).toLocaleString("es-PE", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : ""}
                        </Text>
                      </Box>
                    </HStack>
                    <IconButton
                      aria-label="Cerrar comunicado"
                      icon={<CloseIcon size={14} />}
                      size="xs"
                      variant="ghost"
                      color="gray.500"
                      _hover={{ bg: "blackAlpha.100", color: "gray.800" }}
                      onClick={() =>
                        setDismissedAnnouncementIds(dismissAnnouncementForUser(username, ann.id))
                      }
                    />
                  </Flex>
                </Box>
              );
            })}
          </VStack>
        )}

        {/* Banner Informativo si el inicio del mes está en $0.00 */}
        {isStartOfMonthZero && (
          <Alert status="info" borderRadius="2xl" mb={6} border="1px solid" borderColor="blue.200" bg="blue.50">
            <AlertIcon />
            <Box flex="1">
              <AlertTitle fontSize="sm" fontWeight="800" color="blue.900">
                ¡Inicio de Mes {MONTH_NAMES[(new Date().getMonth())]}!
              </AlertTitle>
              <AlertDescription display="block" fontSize="xs" color="blue.700" mt={0.5}>
                Aún no se registran pedidos ni avance de ventas en el mes en curso. Puedes consultar la actividad y cumplimiento del mes anterior con un clic.
              </AlertDescription>
            </Box>
            <Button
              size="xs"
              colorScheme="blue"
              borderRadius="xl"
              fontWeight="700"
              leftIcon={<RotateCcw size={13} />}
              onClick={handleSelectPrevMonth}
            >
              Ver Mes Anterior
            </Button>
          </Alert>
        )}

        {/* Durante la carga directa de datos del usuario, mostrar Skeletons limpios */}
        {canViewMetrics && isLoading && (
          <SimpleGrid columns={{ base: 1, md: 3 }} spacing={6} w="full">
            <Skeleton h="240px" borderRadius="3xl" startColor="gray.100" endColor="gray.200" />
            <Skeleton h="240px" borderRadius="3xl" startColor="gray.100" endColor="gray.200" />
            <Skeleton h="240px" borderRadius="3xl" startColor="gray.100" endColor="gray.200" />
          </SimpleGrid>
        )}

        {canViewMetrics && error && !isLoading && (
          <Box textAlign="center" py={8}>
            <Text color="red.500">Error al consultar datos: {error.message}</Text>
          </Box>
        )}

        {canViewMetrics && !isLoading && !error && !resumenData && (
          <Box textAlign="center" py={8}>
            <Text color="orange.500">No hay datos disponibles para este usuario</Text>
          </Box>
        )}

        {/* Cuando los datos frescos del usuario actual estén disponibles */}
        {!isLoading && resumenData && (
          <>
            {/* VISTA PC (Grid 3 columnas) */}
            <SimpleGrid 
              columns={{ base: 1, md: 3 }} 
              spacing={{ base: 4, lg: 6 }} 
              display={{ base: "none", md: "grid" }}
              alignItems="stretch"
            >
              <SalesSummary data={resumenData} />
              <SalesStats data={resumenData} />
              {!isMobileLayout && (
                <Suspense fallback={null}><SurfaceChartCard data={resumenData} isCurrentMonth={isCurrentMonthView} /></Suspense>
              )}
            </SimpleGrid>

            {/* VISTA MÓVIL (Carrusel deslizable asistido con flechas y dots) */}
            <Box display={{ base: "block", md: "none" }} position="relative" w="full">
              <Flex
                ref={carouselRef}
                onScroll={handleScroll}
                overflowX="auto"
                scrollSnapType="x mandatory"
                gap={{ base: 1.5, sm: 3.5 }}
                py={{ base: 0.5, md: 2 }}
                px={1}
                sx={{
                  "&::-webkit-scrollbar": { display: "none" },
                  scrollbarWidth: "none",
                  msOverflowStyle: "none",
                }}
              >
                <Box flexShrink={0} w="84vw" maxW="335px" scrollSnapAlign="center">
                  <SalesSummary data={resumenData} />
                </Box>
                <Box flexShrink={0} w="84vw" maxW="335px" scrollSnapAlign="center">
                  <SalesStats data={resumenData} />
                </Box>
                <Box flexShrink={0} w="84vw" maxW="335px" scrollSnapAlign="center">
                  {isMobileLayout && (
                    <Suspense fallback={null}><SurfaceChartCard data={resumenData} isCurrentMonth={isCurrentMonthView} /></Suspense>
                  )}
                </Box>
              </Flex>

              {/* Flechas circulares flotantes (solo visibles en pantallas táctiles más anchas / PC) */}
              <IconButton
                display={{ base: "none", sm: "flex" }}
                aria-label="Anterior"
                icon={<ChevronLeftIcon w={6} h={6} />}
                position="absolute"
                left={-1}
                top="50%"
                transform="translateY(-50%)"
                zIndex={2}
                size="sm"
                borderRadius="full"
                bg="white"
                boxShadow="md"
                border="1px solid"
                borderColor="gray.100"
                onClick={handlePrev}
                isDisabled={activeCardIndex === 0}
                opacity={activeCardIndex === 0 ? 0.3 : 1}
              />

              <IconButton
                display={{ base: "none", sm: "flex" }}
                aria-label="Siguiente"
                icon={<ChevronRightIcon w={6} h={6} />}
                position="absolute"
                right={-1}
                top="50%"
                transform="translateY(-50%)"
                zIndex={2}
                size="sm"
                borderRadius="full"
                bg="white"
                boxShadow="md"
                border="1px solid"
                borderColor="gray.100"
                onClick={handleNext}
                isDisabled={activeCardIndex === 2}
                opacity={activeCardIndex === 2 ? 0.3 : 1}
              />

              {/* Dots indicadores de tarjeta activa */}
              <HStack justify="center" spacing={1.5} mt={{ base: 0.5, md: 3 }}>
                {[0, 1, 2].map((idx) => (
                  <Box
                    key={idx}
                    w={activeCardIndex === idx ? "16px" : "6px"}
                    h="6px"
                    borderRadius="full"
                    bg={activeCardIndex === idx ? (isGreen ? "green.600" : (theme?.accentColor || "green.600")) : "gray.300"}
                    transition="all 0.3s"
                    cursor="pointer"
                    onClick={() => scrollToCard(idx)}
                  />
                ))}
              </HStack>
            </Box>
          </>
        )}

        {/* Paneles Informativos Inferiores */}
        <DashboardCommercialPanel 
          selectedSeller={selectedSellerOption}
          selectedSellerCode={querySlpCode}
          selectedYear={selectedYear}
          selectedMonth={selectedMonth}
          canFilterSellers={canFilterSellers}
        />
      </Box>
    </Box>
  );
}