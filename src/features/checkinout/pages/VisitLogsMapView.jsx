import {
    Box,
    Heading,
    VStack,
    HStack,
    Text,
    Badge,
    Spinner,
    Card,
    CardBody,
    useColorModeValue,
    Divider,
    Button,
    Input,
    Collapse,
    IconButton,
    Flex,
    SimpleGrid,
} from "@chakra-ui/react";
import { useState, useEffect, useMemo } from "react";
import { MapContainer, TileLayer, Polyline } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { useVisitLogs, useVisitingVendors } from "../hooks/queries/visitLogQueries";
import { TopHeaderBanner } from "../../../components/TopHeaderBanner";
import Select from "react-select";
import { getToday, getYesterday, getLastWeek, getFirstDayOfMonth, getLastDayOfMonth, formatDateForInput } from "../utils/datePresets";
import { formatDateTime, formatDate, formatTime, calculateDuration, calculateDurationSeconds, formatDurationCompact } from "../utils/dateUtils";
import { MIN_VALID_VISIT_SECONDS, getClientSegmentMeta, getVisitOutcomeMeta, getVisitPurposeMeta, isAutoClosedVisit } from "../utils/visitMetadata";
import MapMarkers from "../components/MapMarkers";
import "../map/leafletConfig";
import { VENDOR_COLOR_PALETTE } from "../constants/colors";
import { MapUpdater, MapBoundsUpdater } from "../map/utilsMap";
import Estadisticas from "../components/Estadisticas";
import {
    FiCalendar,
    FiFilter,
    FiMapPin,
    FiClock,
    FiRotateCcw,
    FiChevronDown,
    FiChevronUp,
    FiNavigation,
    FiActivity,
    FiAlertCircle,
} from "react-icons/fi";

const customSelectStyles = {
    control: (provided, state) => ({
        ...provided,
        minHeight: "38px",
        height: "38px",
        borderRadius: "10px",
        borderColor: state.isFocused ? "#0e572b" : "#e2e8f0",
        boxShadow: state.isFocused ? "0 0 0 1px #0e572b" : "none",
        "&:hover": {
            borderColor: "#cbd5e1",
        },
    }),
    valueContainer: (provided) => ({
        ...provided,
        height: "38px",
        padding: "0 10px",
        display: "flex",
        alignItems: "center",
    }),
    indicatorsContainer: (provided) => ({
        ...provided,
        height: "38px",
    }),
    singleValue: (provided) => ({
        ...provided,
        display: "flex",
        alignItems: "center",
        gap: "6px",
        margin: 0,
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
        fontWeight: "600",
        fontSize: "12px",
        color: "#1e293b",
    }),
    menuList: (provided) => ({
        ...provided,
        maxHeight: "200px",
        padding: "4px",
        overflowY: "auto",
    }),
    menu: (provided) => ({
        ...provided,
        zIndex: 9999,
        borderRadius: "12px",
        boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.1)",
        border: "1px solid #f1f5f9",
    }),
    option: (provided, state) => ({
        ...provided,
        borderRadius: "6px",
        padding: "6px 10px",
        fontSize: "12px",
        fontWeight: "500",
        backgroundColor: state.isSelected
            ? "#ecfdf5"
            : state.isFocused
            ? "#f8fafc"
            : "transparent",
        color: state.isSelected ? "#0e572b" : "#334155",
        cursor: "pointer",
    }),
};

function VendorRoute({ visits, color = "#0e572b" }) {
    if (!visits || visits.length < 2) return null;

    const positions = visits
        .filter(v => v && v.latitude !== null && v.longitude !== null && !isNaN(Number(v.latitude)) && !isNaN(Number(v.longitude)) && Number(v.latitude) !== 0 && Number(v.longitude) !== 0)
        .map(v => [Number(v.latitude), Number(v.longitude)]);

    if (positions.length < 2) return null;

    return (
        <>
            <Polyline
                positions={positions}
                color={color}
                weight={4}
                opacity={0.8}
            />
            <Polyline
                positions={positions}
                color="#ffffff"
                weight={2}
                opacity={0.9}
                dashArray="8, 12"
            />
        </>
    );
}

export default function VisitLogsMapView() {
    const [selectedVendor, setSelectedVendor] = useState("all");
    const [mapCenter, setMapCenter] = useState([-12.0464, -77.0428]);
    const [mapZoom, setMapZoom] = useState(13);
    const [showFilters, setShowFilters] = useState(true);
    const [hoveredStore, setHoveredStore] = useState(null);
    const [selectedStore, setSelectedStore] = useState(null);
    const [showVendorRoute, setShowVendorRoute] = useState(false);

    const todayStr = formatDateForInput(getToday());

    const [datePreset, setDatePreset] = useState("today");
    const [dateFrom, setDateFrom] = useState(todayStr);
    const [dateTo, setDateTo] = useState(todayStr);

    const [statusFilter, setStatusFilter] = useState("all");
    const [purposeFilter, setPurposeFilter] = useState("all");
    const [shortOnly, setShortOnly] = useState(false);
    const [autoClosedOnly, setAutoClosedOnly] = useState(false);
    const [visibleDaysCount, setVisibleDaysCount] = useState(5);

    useEffect(() => {
        setVisibleDaysCount(5);
    }, [selectedVendor, statusFilter, purposeFilter, shortOnly, autoClosedOnly, dateFrom, dateTo, datePreset]);

    const pageBg = useColorModeValue("gray.50", "gray.900");
    const cardBg = useColorModeValue("white", "gray.800");
    const borderColor = useColorModeValue("gray.100", "gray.700");
    const statBg = useColorModeValue("green.50", "green.900");
    const hoverBg = useColorModeValue("gray.50", "gray.700");
    const purpleHeaderBg = useColorModeValue("purple.50", "purple.900");

    // 1. Cargar vendedores activos que realizan visitas a terreno
    const { data: visitingVendors = [], isLoading: isLoadingSellers } = useVisitingVendors();

    const filters = {
        vendor: selectedVendor,
        dateFrom,
        dateTo,
    };
    const { data, isLoading, error } = useVisitLogs(filters);
    const visitLogs = data?.visits || [];

    // 2. Extraer y unificar los vendedores activos que realizan visitas a terreno
    const allVendorNames = useMemo(() => {
        const vendorList = Array.isArray(visitingVendors) ? visitingVendors : [];
        const visitLogNames = (visitLogs || []).map(v => v.vendorName).filter(Boolean);

        const setMap = new Map();
        [...vendorList, ...visitLogNames].forEach(name => {
            const clean = String(name).trim();
            const lower = clean.toLowerCase();
            // Descartar registros nulos, vacíos o administrativos/sistema
            if (
                !clean ||
                clean === "-" ||
                lower.includes("ningún empleado") ||
                lower.includes("ofic administración") ||
                lower.includes("administracion") ||
                lower.includes("contabilidad") ||
                lower.includes("sistemas")
            ) {
                return;
            }
            if (!setMap.has(lower)) {
                setMap.set(lower, clean);
            }
        });

        return Array.from(setMap.values()).sort((a, b) => a.localeCompare(b));
    }, [visitingVendors, visitLogs]);

    const vendorColorMap = useMemo(() => {
        const map = {};
        allVendorNames.forEach((vendor, index) => {
            map[vendor] = VENDOR_COLOR_PALETTE[index % VENDOR_COLOR_PALETTE.length];
        });
        return map;
    }, [allVendorNames]);

    const vendorOptions = useMemo(() => [
        { value: "all", label: "Todos los Vendedores", color: "#64748b" },
        ...allVendorNames.map((vendor) => ({
            value: vendor,
            label: vendor,
            color: vendorColorMap[vendor] || "#0e572b",
        })),
    ], [allVendorNames, vendorColorMap]);

    const customOption = (props) => {
        const { data, innerRef, innerProps } = props;
        return (
            <div
                ref={innerRef}
                {...innerProps}
                style={{
                    display: "flex",
                    alignItems: "center",
                    padding: "6px 10px",
                    cursor: "pointer",
                }}
            >
                <div
                    style={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        backgroundColor: data.color,
                        marginRight: 8,
                        flexShrink: 0,
                    }}
                />
                <span style={{ fontSize: "12px", fontWeight: "600" }}>{data.label}</span>
            </div>
        );
    };

    const customSingleValue = ({ data }) => (
        <div style={{ display: "flex", alignItems: "center" }}>
            <div
                style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    backgroundColor: data.color,
                    marginRight: 6,
                    flexShrink: 0,
                }}
            />
            <span>{data.label}</span>
        </div>
    );

    const handleDatePresetChange = (preset) => {
        setDatePreset(preset);
        switch (preset) {
            case "today":
                setDateFrom(formatDateForInput(getToday()));
                setDateTo(formatDateForInput(getToday()));
                break;
            case "yesterday":
                const yesterday = getYesterday();
                setDateFrom(formatDateForInput(yesterday));
                setDateTo(formatDateForInput(yesterday));
                break;
            case "last7days":
                setDateFrom(formatDateForInput(getLastWeek()));
                setDateTo(formatDateForInput(getToday()));
                break;
            case "last30days":
                setDateFrom(formatDateForInput(getFirstDayOfMonth()));
                setDateTo(formatDateForInput(getLastDayOfMonth()));
                break;
            case "all":
                setDateFrom("");
                setDateTo("");
                break;
            case "custom":
                break;
            default:
                break;
        }
    };

    const vendorFilteredGroups = useMemo(() => {
        let result = Array.isArray(visitLogs) ? visitLogs : [];

        // 1. Filtrado flexible por vendedor (coincidencia con o sin prefijo como "741.")
        if (selectedVendor && selectedVendor !== "all") {
            const cleanSelected = String(selectedVendor).replace(/^\d+\.\s*/, "").toLowerCase().trim();
            result = result.filter(g => {
                const vName = String(g.vendorName || g.in?.vendorName || g.out?.vendorName || "").toLowerCase().trim();
                const cleanVName = vName.replace(/^\d+\.\s*/, "");
                return vName.includes(cleanSelected) || cleanVName.includes(cleanSelected) || vName === String(selectedVendor).toLowerCase();
            });
        }

        return result;
    }, [visitLogs, selectedVendor]);

    const filteredGroups = useMemo(() => {
        let result = vendorFilteredGroups;

        // 2. Filtrado por estado de la visita (Todos, Completadas, Pendientes, Errores)
        if (statusFilter === "completed") {
            result = result.filter(g => g.in && g.out);
        } else if (statusFilter === "pending") {
            result = result.filter(g => g.in && !g.out);
        } else if (statusFilter === "errors") {
            result = result.filter(g => (!g.in && g.out) || g.in?.status === "FAILED" || g.out?.status === "FAILED");
        }

        // 3. Filtrado por motivo (Ventas / Cobranzas / Ambas)
        if (purposeFilter !== "all") {
            result = result.filter(g => (g.visitPurpose || g.out?.visitPurpose || g.in?.visitPurpose) === purposeFilter);
        }

        // 4. Filtrado por visitas cortas (< 5 min) en evaluación
        if (shortOnly) {
            result = result.filter(g => {
                if (!(g.in && g.out)) return false;
                const dur = g.durationSeconds ?? g.out?.durationSeconds ?? calculateDurationSeconds(g.in.createdAt, g.out.createdAt);
                const isAuto = Boolean(g.isAutoClosed || isAutoClosedVisit(g.out));
                if (isAuto) return false;
                return Boolean(g.isShortVisit || g.out?.isShortVisit || (dur !== null && dur < MIN_VALID_VISIT_SECONDS));
            });
        }

        // 5. Filtrado por cierres automáticos (7:30 PM - vendedor no cerró su visita)
        if (autoClosedOnly) {
            result = result.filter(g => Boolean(g.isAutoClosed || isAutoClosedVisit(g.out)));
        }

        return result;
    }, [vendorFilteredGroups, statusFilter, purposeFilter, shortOnly, autoClosedOnly]);

    const vendorRouteData = useMemo(() => {
        if (selectedVendor === "all" || !showVendorRoute) return null;

        const vendorVisits = filteredGroups
            .filter(g => g && g.in && g.in.latitude !== null && g.in.longitude !== null && !isNaN(Number(g.in.latitude)) && !isNaN(Number(g.in.longitude)) && Number(g.in.latitude) !== 0 && Number(g.in.longitude) !== 0)
            .map(g => ({
                ...g.in,
                latitude: Number(g.in.latitude),
                longitude: Number(g.in.longitude),
                storeName: g.storeName,
                groupId: g.id
            }))
            .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

        if (vendorVisits.length < 2) return null;

        return {
            visits: vendorVisits,
            bounds: vendorVisits.map(v => [v.latitude, v.longitude])
        };
    }, [selectedVendor, filteredGroups, showVendorRoute]);

    const groupsWithSequence = useMemo(() => {
        if (!vendorRouteData) return filteredGroups;

        return filteredGroups.map(group => {
            if (!group.in) return group;

            const sequenceIndex = vendorRouteData.visits.findIndex(
                v => v.groupId === group.id
            );

            return {
                ...group,
                sequenceNumber: sequenceIndex >= 0 ? sequenceIndex + 1 : null
            };
        });
    }, [filteredGroups, vendorRouteData]);

    const groupedByDay = useMemo(() => {
        const grouped = {};

        groupsWithSequence.forEach(group => {
            let visitDateTime = new Date(group.in?.createdAt || group.out?.createdAt);

            if (group.in?.createdAt && group.out?.createdAt) {
                const inDate = new Date(group.in.createdAt);
                const outDate = new Date(group.out.createdAt);

                // Si el Check-In y el Check-Out ocurrieron en días distintos (visita que cruzó la noche):
                if (inDate.toDateString() !== outDate.toDateString()) {
                    // Si se está filtrando un día específico que coincide con el Check-Out, agrupar bajo la fecha de Check-Out
                    if (dateFrom && (dateFrom === dateTo || !dateTo)) {
                        const filterDay = new Date(dateFrom.includes("T") ? dateFrom : `${dateFrom}T00:00:00`);
                        if (filterDay.toDateString() === outDate.toDateString()) {
                            visitDateTime = outDate;
                        } else {
                            visitDateTime = inDate;
                        }
                    } else {
                        // En vistas generales o de rango, agrupar por el día en que se completó (Check-Out)
                        visitDateTime = outDate;
                    }
                }
            }

            const localDate = new Date(visitDateTime.getFullYear(), visitDateTime.getMonth(), visitDateTime.getDate());
            const dateKey = formatDate(localDate);

            if (!grouped[dateKey]) {
                grouped[dateKey] = {
                    date: dateKey,
                    fullDate: localDate,
                    visits: []
                };
            }

            grouped[dateKey].visits.push(group);
        });

        return Object.values(grouped).sort((a, b) => b.fullDate - a.fullDate);
    }, [groupsWithSequence, dateFrom, dateTo]);

    const visibleDayGroups = useMemo(() => {
        return groupedByDay.slice(0, visibleDaysCount);
    }, [groupedByDay, visibleDaysCount]);

    const mapDisplayVisits = useMemo(() => {
        // Si hay muchas paradas, limitar en el mapa a las 100 más recientes para garantizar 60 FPS y mapa nítido
        const MAX_PINS = 100;
        if (groupsWithSequence.length > MAX_PINS) {
            const sortedDesc = [...groupsWithSequence].sort((a, b) => {
                const dateA = new Date(a.in?.createdAt || a.out?.createdAt || 0);
                const dateB = new Date(b.in?.createdAt || b.out?.createdAt || 0);
                return dateB - dateA;
            });
            return sortedDesc.slice(0, MAX_PINS);
        }
        return groupsWithSequence;
    }, [groupsWithSequence]);

    const stats = useMemo(() => {
        const completedVisits = vendorFilteredGroups.filter(g => g.in && g.out).length;
        const pendingCheckOut = vendorFilteredGroups.filter(g => g.in && !g.out).length;
        const orphanCheckOut = vendorFilteredGroups.filter(g => !g.in && g.out).length;
        const totalVisits = completedVisits + pendingCheckOut;

        let totalDurationSec = 0;
        let visitCount = 0;
        let shortVisitsCount = 0;
        let validVisitsCount = 0;
        let autoClosedCount = 0;
        let ventasCount = 0;
        let cobranzasCount = 0;
        let concretadoCount = 0;

        vendorFilteredGroups.forEach(g => {
            const purpose = g.visitPurpose || g.out?.visitPurpose || g.in?.visitPurpose;
            if (purpose === "VENTAS" || purpose === "VENTAS_Y_COBRANZAS") ventasCount++;
            if (purpose === "COBRANZAS" || purpose === "VENTAS_Y_COBRANZAS") cobranzasCount++;
            if ((g.visitOutcome || g.out?.visitOutcome) === "CONCRETADO_VENTA") concretadoCount++;

            if (g.in && g.out) {
                const isAuto = Boolean(g.isAutoClosed || isAutoClosedVisit(g.out));
                if (isAuto) {
                    autoClosedCount++;
                    return;
                }
                const durSec =
                    g.durationSeconds ??
                    g.out?.durationSeconds ??
                    calculateDurationSeconds(g.in.createdAt, g.out.createdAt);
                if (durSec !== null) {
                    totalDurationSec += durSec;
                    visitCount++;
                    const isShort = Boolean(g.isShortVisit || g.out?.isShortVisit || durSec < MIN_VALID_VISIT_SECONDS);
                    if (isShort) shortVisitsCount++;
                    else validVisitsCount++;
                }
            }
        });
        const avgDurationSec = visitCount > 0 ? Math.round(totalDurationSec / visitCount) : null;

        return {
            total: totalVisits,
            completed: completedVisits,
            pending: pendingCheckOut,
            errors: 0,
            totalVisits,
            completedVisits,
            pendingCheckOut,
            orphanCheckOut,
            shortVisitsCount,
            validVisitsCount,
            autoClosedCount,
            ventasCount,
            cobranzasCount,
            concretadoCount,
            avgDuration: avgDurationSec !== null ? formatDurationCompact(avgDurationSec) : "N/A",
        };
    }, [vendorFilteredGroups]);

    // Al filtrar por pendientes, centrar mapa en la primera visita pendiente con coordenadas válidas
    useEffect(() => {
        if (statusFilter === "pending" && filteredGroups.length > 0) {
            const firstWithCoords = filteredGroups.find(
                g => g.in && g.in.latitude && g.in.longitude && !isNaN(Number(g.in.latitude)) && Number(g.in.latitude) !== 0
            );
            if (firstWithCoords) {
                setMapCenter([Number(firstWithCoords.in.latitude), Number(firstWithCoords.in.longitude)]);
                setMapZoom(13);
            }
        }
    }, [statusFilter, filteredGroups]);

    useEffect(() => {
        if (selectedVendor !== "all") {
            setShowVendorRoute(true);
        } else {
            setShowVendorRoute(false);
        }
    }, [selectedVendor]);

    const handleMarkerClick = (group) => {
        setSelectedStore(group.id);
        const location = group.in || group.out;
        if (location) {
            setMapCenter([location.latitude, location.longitude]);
            setMapZoom(16);
        }
    };

    const handleCardClick = (group) => {
        setSelectedStore(group.id);
        const location = group.in || group.out;
        if (location) {
            setMapCenter([location.latitude, location.longitude]);
            setMapZoom(16);
        }
    };

    const clearFilters = () => {
        setSelectedVendor("all");
        setDatePreset("today");
        setDateFrom(todayStr);
        setDateTo(todayStr);
        setStatusFilter("all");
        setPurposeFilter("all");
        setShortOnly(false);
        setAutoClosedOnly(false);
        setShowVendorRoute(false);
    };

    const presetButtons = [
        { id: "today", label: "Hoy", icon: FiCalendar },
        { id: "yesterday", label: "Ayer", icon: FiClock },
        { id: "last7days", label: "7 días", icon: FiActivity },
        { id: "last30days", label: "Este Mes", icon: FiCalendar },
        { id: "all", label: "Todas", icon: FiFilter },
        { id: "custom", label: "F. Rango", icon: FiFilter },
    ];

    if (isLoading) {
        return (
            <Box textAlign="center" py={12} px={4}>
                <VStack spacing={3}>
                    <Spinner size="lg" color="green.600" thickness="3px" speed="0.75s" />
                    <Text fontSize="sm" fontWeight="bold" color="gray.700">
                        Cargando mapa de visitas...
                    </Text>
                </VStack>
            </Box>
        );
    }

    if (error) {
        return (
            <Box textAlign="center" py={10} px={4}>
                <Card bg="red.50" borderColor="red.200" maxW="450px" mx="auto" borderRadius="xl">
                    <CardBody p={5}>
                        <VStack spacing={2.5}>
                            <FiAlertCircle size={32} color="#e11d48" />
                            <Text color="red.700" fontWeight="bold" fontSize="sm">
                                ⚠️ Error al cargar las visitas de campo
                            </Text>
                            <Text color="red.600" fontSize="xs">
                                {error.message || "Por favor verifica la conexión con el servidor o reintenta."}
                            </Text>
                            <Button size="xs" colorScheme="red" borderRadius="lg" onClick={clearFilters}>
                                Reintentar
                            </Button>
                        </VStack>
                    </CardBody>
                </Card>
            </Box>
        );
    }

    return (
        <Box w="full" minH="100vh" bg={pageBg}>
            {/* 1. ENCABEZADO GLOBAL ESTÁNDAR COMPACTO DE LA APLICACIÓN */}
            <TopHeaderBanner
                title="Mapa y Rutas de Visitas"
                subtitle="Monitoreo geolocalizado y seguimiento de la fuerza de ventas en tiempo real"
                showBack={true}
                minH={{ base: "144px", sm: "156px", md: "155px" }}
                pt={{ base: 2.5, sm: 3, md: 4 }}
                pb={{ base: 2.5, sm: 3, md: 4 }}
                mb={0}
            />

            {/* 2. CONTENEDOR PRINCIPAL CENTRADO Y TOTALMENTE RESPONSIVO PARA MÓVIL Y DESKTOP */}
            <Box maxW="1200px" mx="auto" px={{ base: 2.5, sm: 4, md: 6 }} py={{ base: 3, md: 5 }}>
                <VStack spacing={{ base: 3, md: 4 }} align="stretch" w="full">

                    {/* PANEL DE FILTROS COMPACTO Y ALINEADO */}
                    <Card bg={cardBg} borderColor={borderColor} borderRadius="xl" boxShadow="0 4px 15px rgba(0,0,0,0.02)">
                        <CardBody p={{ base: 2.5, sm: 3, md: 3.5 }}>
                            <VStack align="stretch" spacing={2.5}>
                                <Flex justify="space-between" align="center" flexWrap="wrap" gap={2}>
                                    <HStack spacing={2}>
                                        <Flex w="26px" h="26px" borderRadius="md" bg="green.50" align="center" justify="center" color="green.600">
                                            <FiFilter size={13} />
                                        </Flex>
                                        <Text fontWeight="800" fontSize={{ base: "xs", sm: "sm" }} color="gray.800">
                                            Filtros de Búsqueda y Monitoreo
                                        </Text>
                                    </HStack>

                                    <HStack spacing={1.5}>
                                        <Button
                                            size="xs"
                                            variant="subtle"
                                            colorScheme="red"
                                            leftIcon={<FiRotateCcw size={11} />}
                                            onClick={clearFilters}
                                            fontSize="10px"
                                            fontWeight="700"
                                            borderRadius="md"
                                            px={2}
                                            h="24px"
                                        >
                                            Limpiar
                                        </Button>
                                        <IconButton
                                            size="xs"
                                            icon={showFilters ? <FiChevronUp size={14} /> : <FiChevronDown size={14} />}
                                            onClick={() => setShowFilters(!showFilters)}
                                            variant="ghost"
                                            borderRadius="md"
                                            h="24px"
                                            w="24px"
                                            aria-label="Toggle Filters"
                                        />
                                    </HStack>
                                </Flex>

                                <Collapse in={showFilters}>
                                    <VStack spacing={2.5} align="stretch" pt={0.5}>
                                        {/* Dropdowns de Vendedor y Estado */}
                                        <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={2.5}>
                                            <Box>
                                                <Text fontSize="11px" fontWeight="700" color="gray.700" mb={1}>
                                                     Fuerza de Ventas ({allVendorNames.length} Vendedores Activos)
                                                </Text>
                                                <Select
                                                    options={vendorOptions}
                                                    value={vendorOptions.find(opt => opt.value === selectedVendor)}
                                                    onChange={(option) => setSelectedVendor(option.value)}
                                                    components={{
                                                        Option: customOption,
                                                        SingleValue: customSingleValue,
                                                    }}
                                                    styles={customSelectStyles}
                                                    isLoading={isLoadingSellers}
                                                    placeholder="Seleccionar vendedor..."
                                                />
                                            </Box>

                                            <Box>
                                                <Text fontSize="11px" fontWeight="700" color="gray.700" mb={1}>
                                                    📊 Estado de la Visita
                                                </Text>
                                                <Select
                                                    options={[
                                                        { value: "all", label: "Todas las visitas" },
                                                        { value: "completed", label: "✅ Completadas (Check-In & Out)" },
                                                        { value: "pending", label: "⏳ En curso / Pendientes" },
                                                    ]}
                                                    value={{
                                                        value: statusFilter,
                                                        label:
                                                            statusFilter === "all"
                                                                ? "Todas las visitas"
                                                                : statusFilter === "completed"
                                                                    ? "✅ Completadas (Check-In & Out)"
                                                                    : "⏳ En curso / Pendientes",
                                                    }}
                                                    onChange={(option) => setStatusFilter(option.value)}
                                                    styles={customSelectStyles}
                                                />
                                            </Box>
                                        </SimpleGrid>

                                        <Divider borderColor="gray.100" />

                                        {/* FILTROS RÁPIDOS DE MOTIVO Y REGLA 5 MIN */}
                                        <Flex justify="space-between" align="center" flexWrap="wrap" gap={2}>
                                            <HStack spacing={1.5} flexWrap="wrap">
                                                {[
                                                    { value: "all", label: "Todos motivos" },
                                                    { value: "VENTAS", label: "Ventas" },
                                                    { value: "COBRANZAS", label: "Cobranzas" },
                                                ].map((item) => (
                                                    <Button
                                                        key={item.value}
                                                        size="xs"
                                                        h="26px"
                                                        px={2.5}
                                                        borderRadius="full"
                                                        fontSize="10px"
                                                        fontWeight="700"
                                                        colorScheme={purposeFilter === item.value ? "green" : "gray"}
                                                        variant={purposeFilter === item.value ? "solid" : "outline"}
                                                        onClick={() => setPurposeFilter(item.value)}
                                                    >
                                                        {item.label}
                                                    </Button>
                                                ))}
                                            </HStack>

                                            <HStack spacing={1.5} flexWrap="wrap">
                                                <Button
                                                    size="xs"
                                                    h="26px"
                                                    px={2.5}
                                                    borderRadius="full"
                                                    fontSize="10px"
                                                    fontWeight="800"
                                                    colorScheme={shortOnly ? "orange" : "gray"}
                                                    variant={shortOnly ? "solid" : "outline"}
                                                    onClick={() => {
                                                        setShortOnly((prev) => !prev);
                                                        setAutoClosedOnly(false);
                                                    }}
                                                >
                                                    {shortOnly ? "✓ Solo < 5 min" : "Solo < 5 min"} ({stats.shortVisitsCount})
                                                </Button>
                                                <Button
                                                    size="xs"
                                                    h="26px"
                                                    px={2.5}
                                                    borderRadius="full"
                                                    fontSize="10px"
                                                    fontWeight="800"
                                                    colorScheme={autoClosedOnly ? "red" : "gray"}
                                                    variant={autoClosedOnly ? "solid" : "outline"}
                                                    onClick={() => {
                                                        setAutoClosedOnly((prev) => !prev);
                                                        setShortOnly(false);
                                                    }}
                                                >
                                                    {autoClosedOnly ? "✓ No cerró (7:30 PM)" : "No cerró (7:30 PM)"} ({stats.autoClosedCount})
                                                </Button>
                                            </HStack>
                                        </Flex>

                                        {/* FILTRADO DE FECHA CON PASTILLAS VISUALES REORGANIZADAS PARA MÓVIL Y DESKTOP */}
                                        <Box>
                                            <Flex align="center" justify="space-between" mb={1.5}>
                                                <HStack spacing={1.5}>
                                                    <FiCalendar size={13} color="#0e572b" />
                                                    <Text fontSize="11px" fontWeight="800" color="gray.800">
                                                        Filtrar por Fecha de Visita
                                                    </Text>
                                                </HStack>
                                            </Flex>

                                            {/* Presets visuales organizados en SimpleGrid responsivo (3 cols móvil, 6 cols desktop) */}
                                            <SimpleGrid columns={{ base: 3, sm: 6 }} spacing={1.5} mb={2}>
                                                {presetButtons.map((btn) => {
                                                    const isActive = datePreset === btn.id;
                                                    const IconComp = btn.icon;
                                                    return (
                                                        <Button
                                                            key={btn.id}
                                                            size="xs"
                                                            h="28px"
                                                            px={1.5}
                                                            borderRadius="lg"
                                                            fontWeight="700"
                                                            fontSize="10px"
                                                            leftIcon={<IconComp size={11} />}
                                                            style={{
                                                                background: isActive
                                                                    ? "linear-gradient(135deg, #0e572b 0%, #126C36 100%)"
                                                                    : "#f1f5f9",
                                                                color: isActive ? "#ffffff" : "#475569",
                                                                boxShadow: isActive ? "0 2px 8px rgba(14, 87, 43, 0.2)" : "none",
                                                                transition: "all 0.15s ease-in-out",
                                                            }}
                                                            _hover={{
                                                                transform: "translateY(-1px)",
                                                                background: isActive
                                                                    ? "linear-gradient(135deg, #0b4a24 0%, #0e572b 100%)"
                                                                    : "#e2e8f0",
                                                            }}
                                                            onClick={() => handleDatePresetChange(btn.id)}
                                                        >
                                                            {btn.label}
                                                        </Button>
                                                    );
                                                })}
                                            </SimpleGrid>

                                            {/* Rango Personalizado */}
                                            {datePreset === "custom" && (
                                                <Box p={2.5} bg="gray.50" borderRadius="lg" border="1px solid" borderColor="gray.200" mb={2}>
                                                    <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={2}>
                                                        <Box>
                                                            <Text fontSize="10px" fontWeight="700" color="gray.600" mb={0.5}>Fecha Inicial:</Text>
                                                            <Input
                                                                type="date"
                                                                value={dateFrom}
                                                                onChange={(e) => setDateFrom(e.target.value)}
                                                                size="xs"
                                                                borderRadius="md"
                                                                bg="white"
                                                                borderColor="gray.300"
                                                                fontSize="11px"
                                                                h="28px"
                                                            />
                                                        </Box>
                                                        <Box>
                                                            <Text fontSize="10px" fontWeight="700" color="gray.600" mb={0.5}>Fecha Final:</Text>
                                                            <Input
                                                                type="date"
                                                                value={dateTo}
                                                                onChange={(e) => setDateTo(e.target.value)}
                                                                size="xs"
                                                                borderRadius="md"
                                                                bg="white"
                                                                borderColor="gray.300"
                                                                fontSize="11px"
                                                                h="28px"
                                                            />
                                                        </Box>
                                                    </SimpleGrid>
                                                </Box>
                                            )}

                                            {/* Barra de Período Activo */}
                                            {(dateFrom || dateTo) && (
                                                <Flex align="center" justify="space-between" p={2} bg="green.50" borderRadius="lg" border="1px solid" borderColor="green.200">
                                                    <HStack spacing={1.5} flexWrap="wrap">
                                                        <Text fontSize="10px" fontWeight="800" color="green.800">
                                                            📆 Período:
                                                        </Text>
                                                        <Badge colorScheme="green" variant="solid" borderRadius="md" px={1.5} fontSize="10px">
                                                            {dateFrom || "Inicio"}
                                                        </Badge>
                                                        <Text fontSize="10px" fontWeight="bold" color="green.700">→</Text>
                                                        <Badge colorScheme="green" variant="solid" borderRadius="md" px={1.5} fontSize="10px">
                                                            {dateTo || "Hoy"}
                                                        </Badge>
                                                    </HStack>
                                                </Flex>
                                            )}
                                        </Box>

                                        {/* Control de Ruta de Vendedor */}
                                        {selectedVendor !== "all" && (
                                            <HStack p={2.5} bg="blue.50" borderRadius="lg" border="1px solid" borderColor="blue.200" justify="space-between" flexWrap="wrap" gap={1.5}>
                                                <HStack spacing={1.5}>
                                                    <FiNavigation color="#2563eb" size={14} />
                                                    <Box>
                                                        <Text fontSize="11px" fontWeight="800" color="blue.900">
                                                            Traza de Ruta de {selectedVendor}
                                                        </Text>
                                                        <Text fontSize="10px" color="blue.700">
                                                            Muestra la secuencia de paradas en el mapa
                                                        </Text>
                                                    </Box>
                                                </HStack>
                                                <Button
                                                    size="xs"
                                                    colorScheme={showVendorRoute ? "blue" : "gray"}
                                                    borderRadius="md"
                                                    fontWeight="700"
                                                    h="24px"
                                                    fontSize="10px"
                                                    onClick={() => setShowVendorRoute(!showVendorRoute)}
                                                >
                                                    {showVendorRoute ? "✓ Ruta Activada" : "Activar Ruta"}
                                                </Button>
                                            </HStack>
                                        )}

                                        {/* Resumen de Trayectoria */}
                                        {vendorRouteData && showVendorRoute && (
                                            <Card bg="green.50" borderColor="green.200" borderRadius="lg">
                                                <CardBody p={2.5}>
                                                    <VStack align="stretch" spacing={1}>
                                                        <Text fontSize="11px" fontWeight="800" color="green.900">
                                                            📍 Trayectoria Calculada ({selectedVendor})
                                                        </Text>
                                                        <HStack spacing={1.5} flexWrap="wrap">
                                                            <Badge colorScheme="green" borderRadius="md" fontSize="9px">
                                                                {vendorRouteData.visits.length} paradas registradas
                                                            </Badge>
                                                            <Text fontSize="10px" color="green.800">
                                                                Los números señalan el orden cronológico
                                                            </Text>
                                                        </HStack>
                                                    </VStack>
                                                </CardBody>
                                            </Card>
                                        )}
                                    </VStack>
                                </Collapse>
                            </VStack>
                        </CardBody>
                    </Card>

                    {/* TARJETAS DE ESTADÍSTICAS RÁPIDAS OPTIMIZADAS E INTERACTIVAS */}
                    <Estadisticas
                        stats={stats}
                        activeFilter={statusFilter}
                        onFilterChange={setStatusFilter}
                        statBg={statBg}
                        borderColor={borderColor}
                    />

                    {/* RESUMEN DE PERMANENCIA Y RESULTADO COMERCIAL */}
                    <SimpleGrid columns={{ base: 2, md: 5 }} spacing={{ base: 2, md: 3 }} w="full">
                        <Box bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="xl" px={3} py={2.5}>
                            <Text fontSize="10px" fontWeight="700" color="gray.500">Promedio permanencia</Text>
                            <Text fontSize="md" fontWeight="900" color="gray.800">{stats.avgDuration}</Text>
                        </Box>
                        <Box bg="green.50" border="1px solid" borderColor="green.200" borderRadius="xl" px={3} py={2.5}>
                            <Text fontSize="10px" fontWeight="700" color="green.700">Válidas (≥ 5 min)</Text>
                            <Text fontSize="md" fontWeight="900" color="green.900">{stats.validVisitsCount}</Text>
                        </Box>
                        <Box
                            as="button"
                            type="button"
                            textAlign="left"
                            bg={shortOnly ? "orange.100" : "orange.50"}
                            border={shortOnly ? "2px solid" : "1px solid"}
                            borderColor={shortOnly ? "orange.500" : "orange.200"}
                            borderRadius="xl"
                            px={3}
                            py={2.5}
                            onClick={() => {
                                setShortOnly((prev) => !prev);
                                setAutoClosedOnly(false);
                            }}
                            transition="all 0.15s"
                        >
                            <Text fontSize="10px" fontWeight="700" color="orange.800">En evaluación (&lt; 5 min)</Text>
                            <Text fontSize="md" fontWeight="900" color="orange.900">{stats.shortVisitsCount}</Text>
                        </Box>
                        <Box
                            as="button"
                            type="button"
                            textAlign="left"
                            bg={autoClosedOnly ? "red.100" : stats.autoClosedCount > 0 ? "red.50" : cardBg}
                            border={autoClosedOnly ? "2px solid" : "1px solid"}
                            borderColor={autoClosedOnly ? "red.500" : stats.autoClosedCount > 0 ? "red.200" : borderColor}
                            borderRadius="xl"
                            px={3}
                            py={2.5}
                            onClick={() => {
                                setAutoClosedOnly((prev) => !prev);
                                setShortOnly(false);
                            }}
                            transition="all 0.15s"
                        >
                            <Text fontSize="10px" fontWeight="700" color={stats.autoClosedCount > 0 ? "red.800" : "gray.500"}>
                                Sin cierre (Auto 7:30 PM)
                            </Text>
                            <Text fontSize="md" fontWeight="900" color={stats.autoClosedCount > 0 ? "red.900" : "gray.700"}>
                                {stats.autoClosedCount}
                            </Text>
                        </Box>
                        <Box bg="emerald.50" border="1px solid" borderColor="emerald.200" borderRadius="xl" px={3} py={2.5}>
                            <Text fontSize="10px" fontWeight="700" color="emerald.700">Concretadas con venta</Text>
                            <Text fontSize="md" fontWeight="900" color="emerald.900">{stats.concretadoCount}</Text>
                        </Box>
                    </SimpleGrid>

                    {/* VISOR DE MAPA LEAFLET SATELITAL CON PINS SVG TEARDROP */}
                    <Card bg={cardBg} borderColor={borderColor} borderRadius="xl" boxShadow="0 4px 15px rgba(0,0,0,0.03)" overflow="hidden">
                        <CardBody p={0}>
                            <Box
                                height={{ base: "320px", sm: "400px", md: "460px" }}
                                position="relative"
                                sx={{
                                    '.leaflet-container': {
                                        touchAction: { base: 'pan-y', md: 'auto' }
                                    }
                                }}
                            >
                                {groupsWithSequence.length > 100 && (
                                    <Badge
                                        position="absolute"
                                        top={3}
                                        left="50%"
                                        transform="translateX(-50%)"
                                        zIndex={1000}
                                        bg="rgba(15, 23, 42, 0.9)"
                                        backdropFilter="blur(8px)"
                                        color="white"
                                        px={3.5}
                                        py={1.5}
                                        borderRadius="full"
                                        fontSize="11px"
                                        fontWeight="800"
                                        boxShadow="0 4px 15px rgba(0,0,0,0.3)"
                                        border="1px solid rgba(255,255,255,0.2)"
                                        pointerEvents="none"
                                    >
                                        ⚡ Modo Fluido (60 FPS): 100 visitas más recientes de {filteredGroups.length}
                                    </Badge>
                                )}
                                <MapContainer
                                    center={mapCenter}
                                    zoom={mapZoom}
                                    style={{ height: "100%", width: "100%" }}
                                    scrollWheelZoom={true}
                                    dragging={true}
                                    touchZoom={true}
                                    doubleClickZoom={true}
                                    zoomControl={true}
                                    boxZoom={true}
                                    keyboard={false}
                                >
                                    <TileLayer
                                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                                        maxZoom={19}
                                    />

                                    {vendorRouteData && showVendorRoute ? (
                                        <>
                                            <MapBoundsUpdater bounds={vendorRouteData.bounds} />
                                            <VendorRoute
                                                visits={vendorRouteData.visits}
                                                color={vendorColorMap[selectedVendor] || "#0e572b"}
                                            />
                                        </>
                                    ) : (
                                        <MapUpdater center={mapCenter} zoom={mapZoom} />
                                    )}

                                    <MapMarkers
                                        groupedVisits={mapDisplayVisits}
                                        selectedVendor={selectedVendor}
                                        hoveredStore={hoveredStore}
                                        onMarkerClick={handleMarkerClick}
                                        showRoute={showVendorRoute && selectedVendor !== "all"}
                                        vendorColorMap={vendorColorMap}
                                    />
                                </MapContainer>
                            </Box>
                        </CardBody>
                    </Card>

                    {/* LISTADO DETALLADO DE VISITAS AGRUPADO POR DÍA */}
                    <Box w="full" pt={1}>
                        <Flex justify="space-between" align="center" mb={2.5} flexWrap="wrap" gap={2}>
                            <HStack spacing={1.5}>
                                <FiMapPin color="#0e572b" size={16} />
                                <Heading size={{ base: "xs", md: "sm" }} color="gray.800" fontWeight="850">
                                    {showVendorRoute && selectedVendor !== "all" ? (
                                        <>Recorrido Detallado de {selectedVendor}</>
                                    ) : statusFilter === "pending" ? (
                                        <>Visitas Pendientes (Sin Check-Out)</>
                                    ) : statusFilter === "completed" ? (
                                        <>Visitas Completadas (Check-In & Out)</>
                                    ) : (
                                        <>Registro Cronológico de Visitas</>
                                    )}
                                </Heading>
                            </HStack>
                            <HStack spacing={1.5} flexWrap="wrap">
                                <Badge colorScheme="emerald" fontSize="11px" px={2} py={0.5} borderRadius="full" fontWeight="700">
                                    {filteredGroups.length} resultado{filteredGroups.length !== 1 ? 's' : ''}
                                </Badge>
                                {statusFilter !== "all" && (
                                    <Badge
                                        colorScheme="amber"
                                        bg="amber.100"
                                        color="amber.900"
                                        fontSize="11px"
                                        px={2.5}
                                        py={0.5}
                                        borderRadius="full"
                                        fontWeight="800"
                                        cursor="pointer"
                                        onClick={() => setStatusFilter("all")}
                                        _hover={{ bg: "amber.200" }}
                                    >
                                        ✕ Quitar filtro ({statusFilter === "pending" ? "Pendientes" : "Completadas"})
                                    </Badge>
                                )}
                                {groupedByDay.length > visibleDaysCount && (
                                    <Badge colorScheme="purple" fontSize="11px" px={2} py={0.5} borderRadius="full" fontWeight="700">
                                        Mostrando {visibleDaysCount} días
                                    </Badge>
                                )}
                            </HStack>
                        </Flex>

                        {/* Visitas agrupadas por día */}
                        <VStack spacing={{ base: 2.5, md: 3 }} align="stretch" w="full">
                            {groupedByDay.length === 0 ? (
                                <Card bg={cardBg} borderColor={borderColor} borderRadius="xl">
                                    <CardBody p={6} textAlign="center">
                                        <Text fontSize="sm" color="gray.600" fontWeight="bold">
                                            📭 No se encontraron visitas registradas con los filtros seleccionados
                                        </Text>
                                        <Button
                                            mt={3}
                                            colorScheme="emerald"
                                            size="xs"
                                            borderRadius="lg"
                                            onClick={clearFilters}
                                        >
                                            Restablecer Filtros
                                        </Button>
                                    </CardBody>
                                </Card>
                            ) : (
                                visibleDayGroups.map((dayGroup) => (
                                    <Box key={dayGroup.date} w="full">
                                        {/* Encabezado del día */}
                                        <HStack
                                            mb={2}
                                            p={2}
                                            bg={purpleHeaderBg}
                                            borderRadius="lg"
                                            spacing={2}
                                            border="1px solid"
                                            borderColor="purple.100"
                                        >
                                            <FiCalendar color="#7c3aed" size={14} />
                                            <Text fontWeight="800" fontSize="11px" color="purple.900">
                                                {dayGroup.date}
                                            </Text>
                                            <Badge colorScheme="purple" fontSize="9px" borderRadius="full" px={1.5}>
                                                {dayGroup.visits.length} visita{dayGroup.visits.length !== 1 ? 's' : ''}
                                            </Badge>
                                        </HStack>

                                        {/* Lista de Tarjetas del día */}
                                        <VStack spacing={2.5} align="stretch" w="full" pl={{ base: 0, md: 2.5 }}>
                                            {dayGroup.visits.map((group) => (
                                                <Card
                                                    key={group.id}
                                                    bg={cardBg}
                                                    borderColor={selectedStore === group.id ? "green.500" : borderColor}
                                                    borderWidth={selectedStore === group.id ? "2px" : "1px"}
                                                    borderRadius="lg"
                                                    cursor="pointer"
                                                    transition="all 0.2s"
                                                    _hover={{
                                                        bg: hoverBg,
                                                        transform: { base: "none", md: "translateY(-1px)" },
                                                        boxShadow: "0 4px 14px rgba(0,0,0,0.04)"
                                                    }}
                                                    onClick={() => handleCardClick(group)}
                                                    onMouseEnter={() => setHoveredStore(group.id)}
                                                    onMouseLeave={() => setHoveredStore(null)}
                                                    w="full"
                                                >
                                                    <CardBody p={{ base: 2.5, md: 3 }}>
                                                        <VStack align="stretch" spacing={2}>
                                                            <HStack justify="space-between" flexWrap="wrap" gap={1.5}>
                                                                <HStack spacing={1.5} minW={0} flex={1}>
                                                                    {group.sequenceNumber && (
                                                                        <Badge colorScheme="emerald" fontSize="10px" borderRadius="md" px={1.5}>
                                                                            #{group.sequenceNumber}
                                                                        </Badge>
                                                                    )}
                                                                    <Heading size="xs" color="gray.850" fontWeight="800" isTruncated fontSize="12px">
                                                                        📍 {group.storeName}
                                                                    </Heading>
                                                                </HStack>
                                                                <HStack spacing={1} flexWrap="wrap">
                                                                    {(() => {
                                                                        const missingGps =
                                                                            (group.in && (group.in.latitude == null || group.in.longitude == null)) ||
                                                                            (group.out && !isAutoClosedVisit(group.out) && (group.out.latitude == null || group.out.longitude == null));
                                                                        return missingGps ? (
                                                                            <Badge colorScheme="orange" variant="outline" borderRadius="full" px={1.5} fontSize="9px">
                                                                                Sin GPS
                                                                            </Badge>
                                                                        ) : null;
                                                                    })()}
                                                                    {group.in && group.out && Boolean(group.isAutoClosed || isAutoClosedVisit(group.out)) && (
                                                                        <Badge colorScheme="red" variant="solid" borderRadius="full" px={2} fontSize="9px">
                                                                            ⚠️ No cerró (Auto 7:30 PM)
                                                                        </Badge>
                                                                    )}
                                                                    {group.in && group.out && !Boolean(group.isAutoClosed || isAutoClosedVisit(group.out)) && (
                                                                        <Badge colorScheme="green" variant="solid" borderRadius="full" px={1.5} fontSize="9px">Completo</Badge>
                                                                    )}
                                                                    {group.in && !group.out && (
                                                                        <Badge colorScheme="orange" variant="solid" borderRadius="full" px={1.5} fontSize="9px">En Curso / Pendiente</Badge>
                                                                    )}
                                                                    {!group.in && group.out && (
                                                                        <Badge colorScheme="red" variant="solid" borderRadius="full" px={1.5} fontSize="9px">Sin Check-In</Badge>
                                                                    )}
                                                                </HStack>
                                                            </HStack>

                                                            <SimpleGrid columns={{ base: 1, sm: group.in && group.out ? 2 : 1 }} spacing={2}>
                                                                {group.in && (
                                                                    <Box p={2} bg="green.50" borderRadius="md" border="1px solid" borderColor="green.100">
                                                                        <HStack justify="space-between" mb={0.5} flexWrap="wrap" gap={1}>
                                                                            <HStack spacing={1}>
                                                                                <Badge colorScheme="green" fontSize="9px" fontWeight="800">✓ CHECK IN</Badge>
                                                                                {group.out && new Date(group.in.createdAt).toDateString() !== new Date(group.out.createdAt).toDateString() && (
                                                                                    <Badge colorScheme="purple" fontSize="8px" borderRadius="full">Día anterior</Badge>
                                                                                )}
                                                                            </HStack>
                                                                            <Text fontSize="10px" fontWeight="800" color="green.900">
                                                                                🕐 {formatTime(group.in.createdAt)}
                                                                            </Text>
                                                                        </HStack>
                                                                        <Text fontSize="10px" color="gray.600">
                                                                            📅 {formatDateTime(group.in.createdAt)}
                                                                        </Text>
                                                                        <Text fontSize="10px" fontWeight="700" color="gray.800" mt={0.5} isTruncated>
                                                                            👤 {group.vendorName}
                                                                        </Text>
                                                                        {group.in.imageUrl && (
                                                                            <HStack mt={1.5} flexWrap="wrap" gap={1.5}>
                                                                                <Badge colorScheme="blue" fontSize="9px">
                                                                                    🖼️ Con Evidencia
                                                                                </Badge>
                                                                                <Text
                                                                                    fontSize="10px"
                                                                                    color="blue.600"
                                                                                    fontWeight="bold"
                                                                                    cursor="pointer"
                                                                                    textDecoration="underline"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        window.open(group.in.imageUrl, '_blank');
                                                                                    }}
                                                                                >
                                                                                    Ver foto adjunta
                                                                                </Text>
                                                                            </HStack>
                                                                        )}
                                                                    </Box>
                                                                )}

                                                                {group.out && (
                                                                    <Box p={2} bg="red.50" borderRadius="md" border="1px solid" borderColor="red.100">
                                                                        <HStack justify="space-between" mb={0.5} flexWrap="wrap" gap={1}>
                                                                            <Badge colorScheme="red" fontSize="9px" fontWeight="800">✗ CHECK OUT</Badge>
                                                                            <Text fontSize="10px" fontWeight="800" color="red.900">
                                                                                🕐 {formatTime(group.out.createdAt)}
                                                                            </Text>
                                                                        </HStack>
                                                                        <Text fontSize="10px" color="gray.600">
                                                                            📅 {formatDateTime(group.out.createdAt)}
                                                                        </Text>
                                                                        <Text fontSize="10px" fontWeight="700" color="gray.800" mt={0.5} isTruncated>
                                                                            👤 {group.out.vendorName}
                                                                        </Text>
                                                                    </Box>
                                                                )}
                                                            </SimpleGrid>

                                                            {group.in && group.out && (() => {
                                                                const durSeconds =
                                                                    group.durationSeconds ??
                                                                    group.out?.durationSeconds ??
                                                                    calculateDurationSeconds(group.in.createdAt, group.out.createdAt);
                                                                const isAuto = Boolean(group.isAutoClosed || isAutoClosedVisit(group.out));
                                                                const isShort = !isAuto && Boolean(
                                                                    group.isShortVisit ||
                                                                    group.out?.isShortVisit ||
                                                                    (durSeconds !== null && durSeconds < MIN_VALID_VISIT_SECONDS)
                                                                );
                                                                const durLabel = durSeconds !== null
                                                                    ? formatDurationCompact(durSeconds)
                                                                    : calculateDuration(group.in.createdAt, group.out.createdAt);
                                                                const purposeMeta = getVisitPurposeMeta(group.visitPurpose || group.out?.visitPurpose || group.in?.visitPurpose);
                                                                const outcomeMeta = getVisitOutcomeMeta(group.visitOutcome || group.out?.visitOutcome);
                                                                const segMeta = getClientSegmentMeta(group.clientSegment || group.out?.clientSegment || group.in?.clientSegment);
                                                                const notes = group.outcomeNotes || group.out?.outcomeNotes;

                                                                return (
                                                                    <VStack align="stretch" spacing={1.5} pt={0.5}>
                                                                        {isAuto && (
                                                                            <Box bg="red.50" border="1px solid" borderColor="red.200" borderRadius="md" px={2} py={1}>
                                                                                <Text fontSize="10px" fontWeight="700" color="red.800">
                                                                                    ⚠️ El vendedor no registró Check-Out — cerrado automáticamente a las 7:30 PM.
                                                                                </Text>
                                                                            </Box>
                                                                        )}
                                                                        {(purposeMeta || (!isAuto && outcomeMeta) || (segMeta && segMeta.code !== "ACTIVO")) && (
                                                                            <HStack spacing={1} flexWrap="wrap">
                                                                                {purposeMeta && (
                                                                                    <Badge colorScheme={purposeMeta.colorScheme} variant="subtle" fontSize="9px" borderRadius="full" px={2}>
                                                                                        {purposeMeta.shortLabel}
                                                                                    </Badge>
                                                                                )}
                                                                                {!isAuto && outcomeMeta && (
                                                                                    <Badge colorScheme={outcomeMeta.colorScheme} variant="outline" fontSize="9px" borderRadius="full" px={2}>
                                                                                        {outcomeMeta.label}
                                                                                    </Badge>
                                                                                )}
                                                                                {segMeta && segMeta.code !== "ACTIVO" && (
                                                                                    <Badge colorScheme={segMeta.colorScheme} variant="subtle" fontSize="9px" borderRadius="full" px={2}>
                                                                                        {segMeta.shortLabel}
                                                                                    </Badge>
                                                                                )}
                                                                            </HStack>
                                                                        )}
                                                                        {notes && (
                                                                            <Text fontSize="10px" color="gray.600" fontStyle="italic" noOfLines={2}>
                                                                                Nota: {notes}
                                                                            </Text>
                                                                        )}
                                                                        <HStack justify="space-between" pt={0.5}>
                                                                            <Text fontSize="10px" fontWeight="700" color="gray.600">
                                                                                {isAuto ? "⏰ Estado de cierre:" : "⏱️ Tiempo de permanencia:"}
                                                                            </Text>
                                                                            <Badge
                                                                                colorScheme={isAuto ? "red" : isShort ? "orange" : "green"}
                                                                                fontSize="10px"
                                                                                px={2}
                                                                                py={0.5}
                                                                                borderRadius="md"
                                                                            >
                                                                                {isAuto
                                                                                    ? "No cerró · Auto 7:30 PM"
                                                                                    : isShort
                                                                                        ? `⚠️ ${durLabel} · En evaluación`
                                                                                        : durLabel}
                                                                            </Badge>
                                                                        </HStack>
                                                                    </VStack>
                                                                );
                                                            })()}
                                                            {group.in && !group.out && (() => {
                                                                const purposeMeta = getVisitPurposeMeta(group.visitPurpose || group.in?.visitPurpose);
                                                                const segMeta = getClientSegmentMeta(group.clientSegment || group.in?.clientSegment);
                                                                if (!purposeMeta && (!segMeta || segMeta.code === "ACTIVO")) return null;
                                                                return (
                                                                    <HStack spacing={1} flexWrap="wrap">
                                                                        {purposeMeta && (
                                                                            <Badge colorScheme={purposeMeta.colorScheme} variant="subtle" fontSize="9px" borderRadius="full" px={2}>
                                                                                {purposeMeta.shortLabel}
                                                                            </Badge>
                                                                        )}
                                                                        {segMeta && segMeta.code !== "ACTIVO" && (
                                                                            <Badge colorScheme={segMeta.colorScheme} variant="subtle" fontSize="9px" borderRadius="full" px={2}>
                                                                                {segMeta.shortLabel}
                                                                            </Badge>
                                                                        )}
                                                                    </HStack>
                                                                );
                                                            })()}
                                                        </VStack>
                                                    </CardBody>
                                                </Card>
                                            ))}
                                        </VStack>
                                    </Box>
                                ))
                            )}

                            {/* Botón para cargar más días y evitar congelamiento por miles de elementos */}
                            {groupedByDay.length > visibleDaysCount && (
                                <Box pt={2} pb={2} textAlign="center">
                                    <Button
                                        w="full"
                                        variant="outline"
                                        colorScheme="purple"
                                        size="sm"
                                        borderRadius="xl"
                                        py={5}
                                        fontWeight="800"
                                        fontSize="12px"
                                        onClick={() => setVisibleDaysCount((prev) => prev + 5)}
                                        _hover={{ bg: "purple.50", transform: "translateY(-1px)" }}
                                        transition="all 0.2s"
                                        boxShadow="sm"
                                    >
                                        ➕ Cargar más registros (+5 días • {groupedByDay.length - visibleDaysCount} días restantes)
                                    </Button>
                                </Box>
                            )}
                        </VStack>
                    </Box>
                </VStack>
            </Box>
        </Box>
    );
}