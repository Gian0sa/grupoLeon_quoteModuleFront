import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  VStack,
  HStack,
  Flex,
  Text,
  Badge,
  Button,
  IconButton,
  Input,
  InputGroup,
  InputLeftElement,
  InputRightElement,
  Select,
  SimpleGrid,
  Spinner,
  Switch,
  Tabs,
  TabList,
  Tab,
  TabPanels,
  TabPanel,
  useToast,
  FormControl,
  FormLabel,
  Divider,
} from "@chakra-ui/react";
import {
  AlertTriangle,
  Car,
  Search,
  Ruler,
  Package,
  ArrowLeftRight,
  Layers,
  Copy,
  Droplet,
  Wind,
  Fuel,
  Filter,
  Orbit,
  LayoutGrid,
  X,
  RotateCcw,
  Check,
  ChevronRight,
  CreditCard,
} from "lucide-react";
import {
  useKodoSearch,
  useKodoVehicleBrands,
  useKodoVehicleVisual,
  useKodoVehicleModels,
  useKodoVehicleSearch,
  useKodoDimensionFacets,
  useKodoDimensionsSearch,
} from "../hooks/queries/catalogQueries";
import { KodoAlternativesModal } from "../../products/components/KodoAlternativesModal";
import ProductPhotoLightbox, {
  ProductThumbnailButton,
} from "../../products/components/ProductPhotoLightbox";
import { computeNetUnitPercentage } from "../../quotes/utils/discountBreakdown";
import VehicleHeroCard, { BrandLogoBadge } from "./VehicleHeroCard";
import BrandOrbitalCarousel from "./BrandOrbitalCarousel";
import PlateLookupTabPanel from "./PlateLookupTabPanel";
import { KodoMeasureCombobox } from "./KodoMeasureCombobox";
import {
  getBrandLogoUrl,
  resolveVehicleVisualLocal,
} from "../utils/vehicleVisualResolver";
import {
  SapClasificacionBadge,
  SetContextBanner,
  SetPartsCompactList,
  SetRoleBadge,
  SetRoleFilterPills,
  countSetRoles,
  getSetRoleBadgeStyle,
  matchesSetRoleFilter,
} from "../utils/setRoleHelpers";

const ORBITAL_TOP_BRANDS = [
  { make: "Toyota", tag: "Autos · Pickups" },
  { make: "Hyundai", tag: "Autos · SUV · Vans" },
  { make: "Kia", tag: "Autos · SUV" },
  { make: "Nissan", tag: "Autos · Pickups" },
  { make: "Chevrolet", tag: "Autos · Utilitarios" },
  { make: "Mitsubishi", tag: "Pickups · SUV" },
  { make: "Ford", tag: "Pickups · SUV" },
  { make: "Mazda", tag: "Autos · SUV" },
  { make: "Suzuki", tag: "Compactos · SUV" },
  { make: "Volkswagen", tag: "Autos · Utilitarios" },
  { make: "Audi", tag: "Premium" },
  { make: "Isuzu", tag: "Camiones · Pickups" },
];

const SHOWCASE_BRANDS = [
  { make: "Toyota", tag: "Autos · Pickups" },
  { make: "Hyundai", tag: "Autos · SUV · Vans" },
  { make: "Kia", tag: "Autos · SUV" },
  { make: "Nissan", tag: "Autos · Pickups" },
  { make: "Chevrolet", tag: "Autos · Utilitarios" },
  { make: "Mitsubishi", tag: "Pickups · SUV" },
  { make: "Ford", tag: "Pickups · SUV" },
  { make: "Mazda", tag: "Autos · SUV" },
  { make: "Suzuki", tag: "Compactos · SUV" },
  { make: "Volkswagen", tag: "Autos · Utilitarios" },
  { make: "Honda", tag: "Autos · SUV" },
  { make: "Subaru", tag: "AWD · SUV" },
  { make: "Audi", tag: "Premium" },
  { make: "BMW", tag: "Premium" },
  { make: "Mercedes-Benz", tag: "Autos · Camiones" },
  { make: "Volvo", tag: "SUV · Pesado" },
  { make: "Isuzu", tag: "Camiones · Pickups" },
  { make: "Hino", tag: "Camiones" },
  { make: "Renault", tag: "Autos · Vans" },
  { make: "Peugeot", tag: "Autos · Vans" },
  { make: "Jeep", tag: "4x4 · SUV" },
  { make: "Chery", tag: "SUV · Sedán" },
  { make: "Changan", tag: "SUV · Utilitarios" },
  { make: "JAC", tag: "Camiones · SUV" },
];

const KODO_VEHICLE_MAKES = [
  "Acco",
  "Acura",
  "Adams",
  "Agco",
  "Agrale",
  "Ahlmann",
  "Alfa Romeo",
  "Amhoist",
  "Arctic Cat / Dafra",
  "Asia Motors",
  "Atlas-Copco",
  "Audi",
  "Austin Western",
  "BAM Bozzi",
  "Barber Green",
  "BMW",
  "Bobcat",
  "Bomag",
  "Brastoft",
  "Bucyrus Erie",
  "Buick",
  "BYD",
  "Cadillac",
  "Carrier Transicold",
  "Case",
  "Caterpillar",
  "CBT",
  "Changan",
  "Chery",
  "Chevrolet",
  "Chicago Pneumatic",
  "Chirey",
  "Chrysler",
  "Ciber",
  "Cifali",
  "Citroen",
  "Claas",
  "Clark",
  "Compair",
  "Csi",
  "Cummins",
  "Cupra",
  "Daewoo",
  "DAF",
  "Daihatsu",
  "Deutz",
  "DFSK",
  "Dodge",
  "Doosan",
  "Dynapac",
  "Eaton Yale",
  "Effa",
  "Engesa",
  "FG Wilson",
  "Fiat",
  "Fiat Allis",
  "Fiat Hitachi",
  "Ford",
  "Foton",
  "Freightliner",
  "Furukawa",
  "Galion",
  "Gardner Denver",
  "Geely",
  "Gehl",
  "GMC",
  "Great Wall",
  "Grove",
  "Gurgel",
  "GWM",
  "Harley Davidson",
  "Haval",
  "Hino",
  "Hitachi",
  "Hobart",
  "Holman",
  "Honda",
  "Hoss Voegele",
  "Howo",
  "Huber Wabco",
  "Hummer",
  "Hyster",
  "Hyundai",
  "Ideal",
  "Infiniti",
  "Ingersoll Rand",
  "International",
  "Isuzu",
  "Iveco",
  "JAC",
  "Jacto",
  "Jaecoo",
  "Jaguar",
  "JCB",
  "Jeep",
  "JMC",
  "John Deere",
  "Kawasaki",
  "Kia",
  "King Long",
  "Kobelco",
  "Komatsu",
  "Krane KAR",
  "Lada",
  "Land Rover",
  "Lexus",
  "Liebherr",
  "Lifan",
  "Lima",
  "Lincoln",
  "Link Belt",
  "Liugong",
  "Lombardini",
  "Lorain",
  "Macdon",
  "Mack",
  "Madal",
  "Mahindra",
  "MAN",
  "Manitowoc",
  "Mannesmann",
  "Maraton",
  "Massey Ferguson",
  "Mazda",
  "Mercedes-Benz",
  "Mercury",
  "MG",
  "Michigan",
  "Mini",
  "Mitsubishi",
  "Muller",
  "Navistar",
  "New Holland",
  "Nissan",
  "Oldsmobile",
  "Omoda",
  "Perlini",
  "Peterbilt",
  "Pettibone",
  "Peugeot",
  "Poclain",
  "Pontiac",
  "Porsche",
  "Powerlink",
  "Powerscreen",
  "PPM",
  "PSA",
  "Puma",
  "Putzmeister",
  "RAM",
  "Randon",
  "Renault",
  "Santa Matilde",
  "Santal",
  "Sany",
  "Saturn",
  "Scania",
  "Schwing Siwa",
  "Seat",
  "Setra",
  "Simon Group",
  "Sinotruk",
  "Smart",
  "SsangYong",
  "Subaru",
  "Sullair",
  "Suzuki",
  "Tadano",
  "Taishan",
  "Tema Terra",
  "Terex",
  "Thermo King",
  "Torneau Wabco",
  "Toyota",
  "Troller",
  "Valmet",
  "Villares",
  "Volare",
  "Volkswagen",
  "Volvo",
  "Wabco",
  "Wirtgen",
  "Woodgate",
  "Worthington",
  "XCMG",
  "Yamaha",
  "Yanmar",
  "Yingtai",
  "Zoomlion",
];

const formatMoney = (val) => {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "0.00";
  return n.toLocaleString("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

function inferFilterVisualFallback(item) {
  const txt = `${item?.tipo || ""} ${item?.descripcion || ""} ${item?.codigo || ""}`.toUpperCase();
  if (/BATER[IÍ]A|AGM|CCA|\b(LN\d|S5\d{3,4}|S70|S80)/.test(txt)) {
    return { label: "BATERÍA", color: "purple.700", bg: "purple.50", Icon: Package };
  }
  if (/ACEITE|LUBRIC|\b(SFO|DL|PSL|PH|OF)/.test(txt)) {
    return { label: "ACEITE", color: "amber.700", bg: "amber.50", Icon: Droplet };
  }
  if (/CABINA|POLEN|\b(SFC|DC|ACP)/.test(txt)) {
    return { label: "CABINA", color: "teal.700", bg: "teal.50", Icon: Wind };
  }
  if (/AIRE|\b(SFA|DA|ARL|AF)/.test(txt)) {
    return { label: "AIRE", color: "blue.700", bg: "blue.50", Icon: Wind };
  }
  if (/COMBUST|DIESEL|PETROL|GASOLIN|\b(SFF|DP|PEC|GI|FF)/.test(txt)) {
    return { label: "COMB.", color: "orange.700", bg: "orange.50", Icon: Fuel };
  }
  return { label: "FILTRO", color: "green.700", bg: "green.50", Icon: Filter };
}

function KodoProductResultCard({ item, onOpenDetail, onCopyCode, onSearchPartCode = null }) {
  const [lightboxState, setLightboxState] = useState(null);
  const sm = item?.sapMatch || null;
  const inStock = Boolean(sm?.enStock);
  const isPromo = Boolean(sm?.isPromo || (sm?.promoPriceConIgv && Number(sm.promoPriceConIgv) > 0));
  const promoPriceConIgv = isPromo ? Number(sm?.promoPriceConIgv || 0) : 0;
  const regularPriceConIgv = Number(sm?.precioListaConIgv || sm?.precioDescuentoConIgv || 0);
  const priceConIgv = isPromo
    ? promoPriceConIgv
    : Number(sm?.precioFinalConIgv || sm?.precioListaConIgv || 0);
  const promoPct = Number(
    sm?.promoDiscountPct ||
      (isPromo && regularPriceConIgv > promoPriceConIgv
        ? computeNetUnitPercentage({
            precioSinIgv: sm?.precioLista,
            costoSinIgv: sm?.promoPriceNeto ?? sm?.promoPrice,
            precioConIgv: regularPriceConIgv,
            costoConIgv: promoPriceConIgv,
          })
        : 0)
  );
  const displayCode = sm?.sigla || item.codigo;
  const fallbackMeta = inferFilterVisualFallback(item);
  const FallbackIcon = fallbackMeta.Icon;

  return (
    <Box
      bg="white"
      border="1px solid"
      borderColor={inStock ? "green.200" : "gray.200"}
      borderRadius="xl"
      p={3.5}
      boxShadow="xs"
      transition="all 0.15s"
      _hover={{ borderColor: inStock ? "green.400" : "gray.300", boxShadow: "sm" }}
    >
      <Flex direction="column" justify="space-between" h="full" gap={2.5}>
        <Flex gap={3} align="start" w="full">
          {/* Foto del producto (Kodo CDN -> PostgreSQL DO Spaces -> Surefilter CDN -> Badge técnico) */}
          <ProductThumbnailButton
            product={item}
            boxSize="74px"
            imagePadding="4px"
            bg="white"
            borderColor="gray.200"
            alt={displayCode || "Producto"}
            onOpenGallery={({ images, initialIndex }) =>
              setLightboxState({
                images,
                initialIndex,
                title: [displayCode, sm?.marca || item.marca]
                  .filter(Boolean)
                  .join(" • "),
                subtitle: sm?.itemName || item.descripcion || "",
              })
            }
            fallback={
              <Flex
                w="74px"
                h="74px"
                borderRadius="lg"
                bg={fallbackMeta.bg}
                border="1px solid"
                borderColor="gray.200"
                align="center"
                justify="center"
                overflow="hidden"
                flexShrink={0}
                p={1}
              >
                <VStack spacing={0.5} color={fallbackMeta.color}>
                  <FallbackIcon size={20} />
                  <Text fontSize="9px" fontWeight="900" letterSpacing="wider">
                    {fallbackMeta.label}
                  </Text>
                </VStack>
              </Flex>
            }
          />

          <VStack align="start" spacing={1.5} flex="1" minW={0}>
            <Flex justify="space-between" align="start" w="full" gap={2}>
              <HStack spacing={1.5} wrap="wrap" minW={0} align="center">
                <Text fontSize="sm" fontWeight="900" color="gray.900">
                  {sm?.sigla || item.codigo}
                </Text>
                <SapClasificacionBadge rotacion={sm?.rotacion} fontSize="9px" />
                <Badge colorScheme="green" variant="subtle" fontSize="10px" fontWeight="800">
                  {sm?.marca || item.marca}
                </Badge>
                {item.tipo && (
                  <Badge bg="gray.100" color="gray.700" fontSize="9.5px" fontWeight="700">
                    {item.tipo}
                  </Badge>
                )}
                <SetRoleBadge setRole={item.setRole} />
              </HStack>

              {sm ? (
                <Badge
                  bg={inStock ? "green.600" : "red.500"}
                  color="white"
                  px={2}
                  py={0.5}
                  borderRadius="md"
                  fontSize="10px"
                  fontWeight="800"
                  display="flex"
                  alignItems="center"
                  gap={1}
                  flexShrink={0}
                >
                  <Package size={11} />
                  {inStock ? `${Number(sm.stockDisponible)} UND` : "SIN STOCK"}
                </Badge>
              ) : (
                <Badge bg="gray.100" color="gray.600" px={2} py={0.5} borderRadius="md" fontSize="10px" fontWeight="700" flexShrink={0}>
                  Ref. Kodo
                </Badge>
              )}
            </Flex>

            <Text fontSize="xs" color="gray.700" fontWeight="600" noOfLines={2}>
              {sm?.itemName || item.descripcion || "Sin descripción registrada"}
            </Text>

            <HStack spacing={1.5} wrap="wrap">
              {sm?.itemCode && (
                <Badge bg="gray.100" color="gray.700" fontSize="10px" fontWeight="700">
                  #{sm.itemCode}
                </Badge>
              )}
              {isPromo && (
                <Badge bg="red.50" color="red.700" border="1px solid" borderColor="red.200" fontSize="9.5px" fontWeight="800">
                  OFERTA SAP{promoPct > 0 ? ` -${promoPct.toFixed(2)}%` : ""}
                </Badge>
              )}
              {item.matchReason && (
                <Badge bg="blue.50" color="blue.700" fontSize="9.5px" fontWeight="700">
                  {item.matchReason}
                </Badge>
              )}
              {item.dimensionWarning && (
                <Badge
                  bg="orange.50"
                  color="orange.800"
                  border="1px solid"
                  borderColor="orange.200"
                  fontSize="9.5px"
                  fontWeight="700"
                >
                  {item.dimensionWarning}
                </Badge>
              )}
              {item.setBox && (
                <Badge bg="yellow.50" color="yellow.900" border="1px solid" borderColor="yellow.300" fontSize="9.5px" fontWeight="700">
                  Caja: {item.setBox}
                </Badge>
              )}
              {!item.isSet && item.parentSet?.code && (
                <Badge
                  bg="gray.100"
                  color="gray.700"
                  fontSize="9.5px"
                  fontWeight="700"
                  cursor={onSearchPartCode ? "pointer" : "default"}
                  _hover={onSearchPartCode ? { bg: "green.50", color: "green.800" } : undefined}
                  onClick={onSearchPartCode ? () => onSearchPartCode(item.parentSet.code) : undefined}
                >
                  Del SET: {item.parentSet.code}
                </Badge>
              )}
            </HStack>

            {item.isSet && Array.isArray(item.setParts) && item.setParts.length > 0 && (
              <Box w="full" pt={0.5}>
                <SetPartsCompactList
                  parts={item.setParts}
                  onSelectPartCode={onSearchPartCode}
                  columns={1}
                />
              </Box>
            )}

            {item.medidas && (
              <HStack spacing={1} color="gray.600" align="start">
                <Box mt={0.5} flexShrink={0}>
                  <Ruler size={12} />
                </Box>
                <Text fontSize="11px" fontWeight="600" whiteSpace="normal" lineHeight="1.35">
                  {item.medidas}
                </Text>
              </HStack>
            )}
          </VStack>
        </Flex>

        <Divider borderColor="gray.100" />

        <Flex justify="space-between" align="center" gap={2} wrap="wrap">
          {sm && priceConIgv > 0 ? (
            <HStack spacing={1.5} align="baseline" wrap="wrap">
              <Text fontSize="sm" fontWeight="900" color={isPromo ? "green.700" : "green.800"}>
                $ {formatMoney(priceConIgv)}
              </Text>
              <Text fontSize="10px" color="gray.500" fontWeight="700">
                c/IGV
              </Text>
              {isPromo && regularPriceConIgv > priceConIgv && (
                <Text fontSize="10.5px" color="gray.400" fontWeight="600" textDecoration="line-through">
                  $ {formatMoney(regularPriceConIgv)}
                </Text>
              )}
            </HStack>
          ) : (
            <Text fontSize="11px" color="gray.500" fontWeight="600">
              {sm ? "Consultar precio" : "No enlazado en SAP"}
            </Text>
          )}

          <HStack spacing={1.5}>
            {displayCode && (
              <Button
                size="xs"
                variant="ghost"
                color="gray.600"
                _hover={{ bg: "gray.100", color: "gray.900" }}
                leftIcon={<Copy size={12} />}
                fontWeight="700"
                borderRadius="lg"
                onClick={() => onCopyCode(displayCode)}
              >
                Copiar
              </Button>
            )}
            <Button
              size="xs"
              bg="#126C36"
              color="white"
              _hover={{ bg: "#0e572b" }}
              leftIcon={<ArrowLeftRight size={12} />}
              fontWeight="800"
              borderRadius="lg"
              onClick={() => onOpenDetail(item)}
            >
              Equivalentes y vehículos
            </Button>
          </HStack>
        </Flex>
      </Flex>

      {lightboxState && (
        <ProductPhotoLightbox
          isOpen={Boolean(lightboxState)}
          onClose={() => setLightboxState(null)}
          images={lightboxState.images}
          title={lightboxState.title}
          subtitle={lightboxState.subtitle}
          initialIndex={lightboxState.initialIndex}
        />
      )}
    </Box>
  );
}

export default function KodoCatalogExplorer() {
  const toast = useToast();

  // Estado del modal de detalle/equivalentes
  const [detailTarget, setDetailTarget] = useState(null);

  // Tab 1: Por Vehículo (flujo dinámico en cascada Marca -> Modelo -> Año)
  const [vehMake, setVehMake] = useState("");
  const [makeDropdownOpen, setMakeDropdownOpen] = useState(false);
  const [vehModel, setVehModel] = useState("");
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [vehYear, setVehYear] = useState("");
  const [yearDropdownOpen, setYearDropdownOpen] = useState(false);
  const [vehSearchParams, setVehSearchParams] = useState(null);
  const [vehOnlyInStock, setVehOnlyInStock] = useState(false);
  const [vehViewFilter, setVehViewFilter] = useState("all"); // "all" | "in_stock" | "all_parts" | "kits"
  const [vehMotor, setVehMotor] = useState("");
  const [showAllVehKits, setShowAllVehKits] = useState(false);
  const [brandBrowseMode, setBrandBrowseMode] = useState("orbital"); // "orbital" | "all"
  const [allBrandsFilter, setAllBrandsFilter] = useState("");

  const modelInputRef = useRef(null);
  const yearInputRef = useRef(null);

  const RECENT_YEARS = useMemo(() => {
    const current = new Date().getFullYear() + 1;
    const arr = [];
    for (let y = current; y >= 1985; y--) arr.push(String(y));
    return arr;
  }, []);

  // Queries de marcas dinámicas (186+ marcas Kodo + DB visual)
  const { data: brandsRes } = useKodoVehicleBrands();
  const dynamicMakes = useMemo(() => {
    const byUpper = new Map();
    for (const m of KODO_VEHICLE_MAKES) {
      byUpper.set(m.toUpperCase(), m);
    }
    for (const b of brandsRes?.marcas || []) {
      const mk = String(b?.make || "").trim();
      if (!mk) continue;
      if (!byUpper.has(mk.toUpperCase())) {
        byUpper.set(mk.toUpperCase(), mk);
      } else {
        byUpper.set(mk.toUpperCase(), mk);
      }
    }
    return Array.from(byUpper.values()).sort((a, b) => a.localeCompare(b));
  }, [brandsRes]);

  const filteredMakes = useMemo(() => {
    const q = vehMake.trim().toLowerCase();
    // Si el valor actual ya es una marca exacta seleccionada, mostrar todas al abrir para facilitar cambio
    const isExactSelected = dynamicMakes.some((m) => m.toLowerCase() === q);
    if (!q || isExactSelected) return dynamicMakes;
    return dynamicMakes.filter((m) => m.toLowerCase().includes(q));
  }, [vehMake, dynamicMakes]);

  // Tab 2: Por Código / OEM
  const [codeInput, setCodeInput] = useState("");
  const [submittedCode, setSubmittedCode] = useState("");
  const [codeOnlyInStock, setCodeOnlyInStock] = useState(false);
  const [codeSetRoleFilter, setCodeSetRoleFilter] = useState("all");
  const [codeRefFilter, setCodeRefFilter] = useState("");
  const [codeRefRoleFilter, setCodeRefRoleFilter] = useState("all");
  const [showAllCodeRefs, setShowAllCodeRefs] = useState(false);

  // Tab 3: Por Medidas
  const [dimForm, setDimForm] = useState({
    cat: "",
    alt: "",
    od: "",
    id: "",
    largo: "",
    ancho: "",
    rosca: "",
    tol: "2",
  });
  const [submittedDims, setSubmittedDims] = useState(null);
  const [dimOnlyInStock, setDimOnlyInStock] = useState(false);
  const [dimDisplayLimit, setDimDisplayLimit] = useState(60);

  const brandLogoMap = useMemo(() => {
    const map = new Map();
    for (const b of brandsRes?.marcas || []) {
      if (b?.make && b?.logoUrl) {
        map.set(String(b.make).toUpperCase(), b.logoUrl);
      }
    }
    return map;
  }, [brandsRes]);

  const resolveLogo = (makeName) =>
    brandLogoMap.get(String(makeName || "").trim().toUpperCase()) || getBrandLogoUrl(makeName);

  const orbitalBrandsData = useMemo(
    () =>
      ORBITAL_TOP_BRANDS.map((b) => ({
        ...b,
        logoUrl: resolveLogo(b.make),
      })),
    [brandLogoMap]
  );

  const filteredAllGridBrands = useMemo(() => {
    const q = allBrandsFilter.trim().toLowerCase();
    const list =
      (brandsRes?.marcas?.length || 0) > 0
        ? brandsRes.marcas.map((b) => ({ make: b.make, logoUrl: b.logoUrl || getBrandLogoUrl(b.make) }))
        : dynamicMakes.map((m) => ({ make: m, logoUrl: getBrandLogoUrl(m) }));
    if (!q) return list;
    return list.filter((b) => b.make.toLowerCase().includes(q));
  }, [brandsRes, dynamicMakes, allBrandsFilter]);

  const {
    data: modelsRes,
    isLoading: loadingModels,
    isFetching: fetchingModels,
  } = useKodoVehicleModels(vehMake, Boolean(vehMake.trim().length >= 2));

  const vehicleModels = useMemo(() => {
    const raw = modelsRes?.modelos || [];
    const noise = new Set(["MOTORS", "AUTOMOTIVE", "GENERAL MOTORS", "MOTOR", "VEHICLES"]);
    return raw.filter((mod) => {
      const clean = String(mod || "").trim();
      return clean.length >= 2 && !noise.has(clean.toUpperCase());
    });
  }, [modelsRes]);

  const filteredModels = useMemo(() => {
    const q = vehModel.trim().toLowerCase();
    const isExact = vehicleModels.some((mod) => String(mod).toLowerCase() === q);
    if (!q || isExact) return vehicleModels;
    return vehicleModels.filter((mod) => String(mod).toLowerCase().includes(q));
  }, [vehicleModels, vehModel]);

  const filteredYears = useMemo(() => {
    const q = vehYear.trim();
    if (!q || q.length === 4) return RECENT_YEARS;
    return RECENT_YEARS.filter((y) => y.includes(q));
  }, [RECENT_YEARS, vehYear]);

  // Debounce visual lookup mientras se escribe el modelo para evitar peticiones por cada letra (ej. "Y", "YZ")
  const [debouncedVisualModel, setDebouncedVisualModel] = useState("");
  useEffect(() => {
    const clean = vehModel.trim();
    if (!clean) {
      setDebouncedVisualModel("");
      return undefined;
    }
    const isExactKnown = vehicleModels.some((m) => String(m).toLowerCase() === clean.toLowerCase());
    const isSubmitted = vehSearchParams?.model?.trim().toLowerCase() === clean.toLowerCase();
    if (isExactKnown || isSubmitted) {
      setDebouncedVisualModel(clean);
      return undefined;
    }
    if (clean.length < 2) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setDebouncedVisualModel(clean);
    }, 450);
    return () => clearTimeout(timer);
  }, [vehModel, vehicleModels, vehSearchParams]);

  // Consulta en vivo de imagen/carrocería del modelo exacto desde PostgreSQL (auto-guarda la primera vez)
  const {
    data: liveVehicleVisual,
    isFetching: loadingLiveVisual,
  } = useKodoVehicleVisual(vehMake, debouncedVisualModel, Boolean(vehMake.trim().length >= 2));

  const {
    data: vehRes,
    isLoading: loadingVeh,
    isFetching: fetchingVeh,
  } = useKodoVehicleSearch(vehSearchParams || {}, Boolean(vehSearchParams));

  const {
    data: codeRes,
    isLoading: loadingCode,
    isFetching: fetchingCode,
  } = useKodoSearch(submittedCode, { onlyActive: false, withStock: true }, Boolean(submittedCode));

  const {
    data: dimFacets,
    isLoading: loadingDimFacets,
    isFetching: fetchingDimFacets,
  } = useKodoDimensionFacets(dimForm, true);

  const {
    data: dimRes,
    isLoading: loadingDim,
    isFetching: fetchingDim,
  } = useKodoDimensionsSearch(submittedDims || {}, Boolean(submittedDims));

  const handleCopyCode = (codeText) => {
    const clean = String(codeText || "").trim();
    if (!clean) return;
    navigator.clipboard?.writeText(clean).catch(() => {});
    toast({
      title: `Código copiado: ${clean}`,
      status: "info",
      duration: 1800,
      isClosable: true,
      position: "top-right",
    });
  };

  const vehProducts = useMemo(() => {
    const list = vehRes?.productos || [];
    return vehOnlyInStock ? list.filter((p) => p.sapMatch?.enStock) : list;
  }, [vehRes, vehOnlyInStock]);

  const vehKits = vehRes?.kits || [];
  const vehProductsMap = vehRes?.productosMap || {};
  const vehAvailableMotors = vehRes?.availableMotors || [];
  const vehAppliedMotor = vehRes?.appliedMotor || vehMotor;
  const vehMotorFallbackUsed = Boolean(vehRes?.motorFallbackUsed);
  const visibleVehKits = vehViewFilter === "kits" || showAllVehKits ? vehKits : vehKits.slice(0, 8);

  const activeVehicleVisual = useMemo(() => {
    const serverVis =
      liveVehicleVisual?.imageUrl
        ? liveVehicleVisual
        : vehSearchParams &&
            vehSearchParams.make.toLowerCase() === vehMake.trim().toLowerCase() &&
            vehSearchParams.model.toLowerCase() === vehModel.trim().toLowerCase()
          ? vehRes?.vehicleVisual
          : null;
    const resolved = resolveVehicleVisualLocal(vehMake, vehModel, serverVis);
    return {
      ...resolved,
      logoUrl: resolved.logoUrl || resolveLogo(vehMake),
    };
  }, [vehMake, vehModel, liveVehicleVisual, vehSearchParams, vehRes?.vehicleVisual, brandLogoMap]);

  const handleSelectHeroFilter = (nextKey) => {
    const resolved = nextKey === "all" || vehViewFilter === nextKey ? "all" : nextKey;
    setVehViewFilter(resolved);
    if (resolved === "in_stock") {
      setVehOnlyInStock(true);
    } else if (resolved === "all_parts" || resolved === "all") {
      setVehOnlyInStock(false);
    }
  };

  const handleSelectMotorFilter = (nextMotor) => {
    const cleanMotor = String(nextMotor || "").trim();
    const resolved = cleanMotor && cleanMotor === vehMotor ? "" : cleanMotor;
    setVehMotor(resolved);
    setShowAllVehKits(false);
    setVehViewFilter("all");
    setVehOnlyInStock(false);
    if (vehMake.trim()) {
      setVehSearchParams({
        make: vehMake.trim(),
        model: vehModel.trim(),
        year: vehYear.trim(),
        motor: resolved,
        withStock: true,
      });
    }
  };

  const handleSelectShowcaseBrand = (make) => {
    setVehMake(make);
    setVehModel("");
    setVehYear("");
    setVehMotor("");
    setShowAllVehKits(false);
    setMakeDropdownOpen(false);
    setVehViewFilter("all");
    setVehOnlyInStock(false);
    setVehSearchParams({
      make,
      model: "",
      year: "",
      motor: "",
      withStock: true,
    });
    // Enfocar automáticamente el paso 2 (Modelo) para un flujo dinámico en cascada
    setTimeout(() => {
      modelInputRef.current?.focus();
      setModelDropdownOpen(true);
    }, 120);
  };

  const handleSelectModelDynamic = (selectedModel) => {
    const cleanModel = String(selectedModel || "").trim();
    setVehModel(cleanModel);
    setVehMotor("");
    setShowAllVehKits(false);
    setModelDropdownOpen(false);
    setVehViewFilter("all");
    setVehOnlyInStock(false);
    if (vehMake.trim()) {
      setVehSearchParams({
        make: vehMake.trim(),
        model: cleanModel,
        year: vehYear.trim(),
        motor: "",
        withStock: true,
      });
    }
    if (cleanModel) {
      setTimeout(() => {
        yearInputRef.current?.focus();
      }, 100);
    }
  };

  const handleSelectYearDynamic = (selectedYear) => {
    const cleanYear = String(selectedYear || "").replace(/\D/g, "").slice(0, 4);
    setVehYear(cleanYear);
    setShowAllVehKits(false);
    setYearDropdownOpen(false);
    setVehViewFilter("all");
    setVehOnlyInStock(false);
    if (vehMake.trim()) {
      setVehSearchParams({
        make: vehMake.trim(),
        model: vehModel.trim(),
        year: cleanYear,
        motor: vehMotor.trim(),
        withStock: true,
      });
    }
  };

  const handleResetVehicleHome = () => {
    setVehMake("");
    setVehModel("");
    setVehYear("");
    setVehMotor("");
    setShowAllVehKits(false);
    setMakeDropdownOpen(false);
    setModelDropdownOpen(false);
    setYearDropdownOpen(false);
    setVehSearchParams(null);
    setVehOnlyInStock(false);
    setVehViewFilter("all");
  };

  const codeBaseProducts = useMemo(() => {
    const list = codeRes?.productos || [];
    return codeOnlyInStock ? list.filter((p) => p.sapMatch?.enStock) : list;
  }, [codeRes, codeOnlyInStock]);

  const codeRoleCounts = useMemo(() => countSetRoles(codeBaseProducts), [codeBaseProducts]);

  const codeProducts = useMemo(
    () => codeBaseProducts.filter((p) => matchesSetRoleFilter(p, codeSetRoleFilter)),
    [codeBaseProducts, codeSetRoleFilter]
  );

  const codeCrossRefs = codeRes?.crossReferences || [];
  const codeCrossRefsTotal = codeRes?.crossReferencesTotal || codeCrossRefs.length;
  const codeCrossRefsSource = codeRes?.crossReferencesSource || null;
  const codeCrossRefRoleCounts = useMemo(() => countSetRoles(codeCrossRefs), [codeCrossRefs]);

  const filteredCodeCrossRefs = useMemo(() => {
    const q = codeRefFilter.trim().toUpperCase();
    return codeCrossRefs.filter((r) => {
      if (!matchesSetRoleFilter(r, codeRefRoleFilter)) return false;
      if (!q) return true;
      return (
        String(r.marca || "").toUpperCase().includes(q) ||
        String(r.codigo || "").toUpperCase().includes(q)
      );
    });
  }, [codeCrossRefs, codeRefFilter, codeRefRoleFilter]);

  const dimProducts = useMemo(() => {
    const list = dimRes?.productos || [];
    return dimOnlyInStock ? list.filter((p) => p.sapMatch?.enStock) : list;
  }, [dimRes, dimOnlyInStock]);

  const handleSubmitVehicle = (e) => {
    e?.preventDefault();
    if (!vehMake.trim()) return;
    setVehViewFilter("all");
    setVehOnlyInStock(false);
    setShowAllVehKits(false);
    setVehSearchParams({
      make: vehMake.trim(),
      model: vehModel.trim(),
      year: vehYear.trim(),
      motor: vehMotor.trim(),
      withStock: true,
    });
  };

  const handleSubmitCode = (e) => {
    e?.preventDefault();
    const clean = codeInput.trim();
    if (clean.length < 2) return;
    setSubmittedCode(clean);
    setCodeSetRoleFilter("all");
    setCodeRefRoleFilter("all");
    setCodeRefFilter("");
    setShowAllCodeRefs(false);
  };

  const handleQuickSearchPartCode = (partCode) => {
    const clean = String(partCode || "").trim();
    if (clean.length < 2) return;
    setCodeInput(clean);
    setSubmittedCode(clean);
    setCodeSetRoleFilter("all");
    setCodeRefRoleFilter("all");
    setCodeRefFilter("");
    setShowAllCodeRefs(false);
  };

  const handleSubmitDims = (e) => {
    e?.preventDefault();
    const hasAny = Boolean(
      dimForm.cat || dimForm.alt || dimForm.od || dimForm.id || dimForm.largo || dimForm.ancho || dimForm.rosca
    );
    if (!hasAny) {
      toast({
        title: "Selecciona al menos una categoría, medida o rosca",
        status: "warning",
        duration: 2500,
        position: "top-right",
      });
      return;
    }
    setDimDisplayLimit(60);
    setSubmittedDims({ ...dimForm, withStock: true });
  };

  return (
    <Box>
      <Tabs variant="unstyled" colorScheme="green" isLazy>
        {/* Selector de pestañas institucional */}
        <TabList
          bg="white"
          p={1.5}
          borderRadius="xl"
          border="1px solid"
          borderColor="gray.200"
          boxShadow="xs"
          mb={4}
          gap={1.5}
          flexWrap="wrap"
        >
          <Tab
            flex={{ base: "1 1 auto", sm: "1" }}
            borderRadius="lg"
            py={2}
            px={3}
            fontSize="xs"
            fontWeight="800"
            color="gray.600"
            _selected={{ bg: "#126C36", color: "white", boxShadow: "sm" }}
            _hover={{ bg: "green.50", color: "green.800" }}
            display="flex"
            alignItems="center"
            justifyContent="center"
            gap={2}
          >
            <Search size={15} />
            Por Código / OEM
          </Tab>
          <Tab
            flex={{ base: "1 1 auto", sm: "1" }}
            borderRadius="lg"
            py={2}
            px={3}
            fontSize="xs"
            fontWeight="800"
            color="gray.600"
            _selected={{ bg: "#126C36", color: "white", boxShadow: "sm" }}
            _hover={{ bg: "green.50", color: "green.800" }}
            display="flex"
            alignItems="center"
            justifyContent="center"
            gap={2}
          >
            <Car size={15} />
            Por Vehículo y Kits
          </Tab>
          <Tab
            flex={{ base: "1 1 auto", sm: "1" }}
            borderRadius="lg"
            py={2}
            px={3}
            fontSize="xs"
            fontWeight="800"
            color="gray.600"
            _selected={{ bg: "#126C36", color: "white", boxShadow: "sm" }}
            _hover={{ bg: "green.50", color: "green.800" }}
            display="flex"
            alignItems="center"
            justifyContent="center"
            gap={2}
          >
            <CreditCard size={15} />
            Por Placa
          </Tab>
          <Tab
            flex={{ base: "1 1 auto", sm: "1" }}
            borderRadius="lg"
            py={2}
            px={3}
            fontSize="xs"
            fontWeight="800"
            color="gray.600"
            _selected={{ bg: "#126C36", color: "white", boxShadow: "sm" }}
            _hover={{ bg: "green.50", color: "green.800" }}
            display="flex"
            alignItems="center"
            justifyContent="center"
            gap={2}
          >
            <Ruler size={15} />
            Por Medidas (mm / Rosca)
          </Tab>
        </TabList>

        <TabPanels>
          {/* ================= TAB 1: POR CÓDIGO / OEM ================= */}
          <TabPanel p={0}>
            <VStack spacing={4} align="stretch">
              <Box
                as="form"
                onSubmit={handleSubmitCode}
                bg="white"
                p={4}
                borderRadius="xl"
                border="1px solid"
                borderColor="gray.200"
                boxShadow="xs"
              >
                <Flex direction={{ base: "column", sm: "row" }} gap={2.5} align="stretch">
                  <InputGroup size="sm" flex="1">
                    <InputLeftElement pointerEvents="none" color="gray.400">
                      <Search size={15} />
                    </InputLeftElement>
                    <Input
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      placeholder="Ingresa código OEM, Daruma, Tecfil, Wix, Mann, Fleetguard... (Ej: DA10087, 90915-YZZD2)"
                      bg="gray.50"
                      borderRadius="lg"
                      fontWeight="600"
                    />
                  </InputGroup>
                  <Button
                    type="submit"
                    size="sm"
                    px={5}
                    bg="#126C36"
                    color="white"
                    _hover={{ bg: "#0e572b" }}
                    borderRadius="lg"
                    fontWeight="800"
                    isLoading={loadingCode || fetchingCode}
                  >
                    Buscar equivalencias
                  </Button>
                </Flex>
              </Box>

              {submittedCode && (
                <VStack spacing={3} align="stretch">
                  {loadingCode ? (
                    <VStack py={10} spacing={2}>
                      <Spinner color="green.600" size="lg" />
                      <Text fontSize="xs" color="gray.600" fontWeight="700">
                        Buscando cruces para "{submittedCode}" y verificando stock SAP...
                      </Text>
                    </VStack>
                  ) : (
                    <>
                      <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
                        <HStack spacing={2}>
                          <Text fontSize="sm" fontWeight="800" color="gray.800">
                            Resultados para "{submittedCode}" ({codeProducts.length})
                          </Text>
                          <Badge colorScheme="green" variant="subtle" borderRadius="full" px={2} fontSize="11px">
                            {codeRes?.inStockCount || 0} con stock SAP
                          </Badge>
                        </HStack>
                        <HStack spacing={2}>
                          <Switch
                            size="sm"
                            colorScheme="green"
                            isChecked={codeOnlyInStock}
                            onChange={(e) => setCodeOnlyInStock(e.target.checked)}
                          />
                          <Text fontSize="xs" fontWeight="700" color="gray.700">
                            Solo con Stock SAP
                          </Text>
                        </HStack>
                      </Flex>

                      {codeRes?.setContext?.parts?.length > 0 ? (
                        <SetContextBanner
                          setContext={codeRes.setContext}
                          roleCounts={codeRoleCounts}
                          roleFilter={codeSetRoleFilter}
                          onChangeRoleFilter={setCodeSetRoleFilter}
                          onSearchPartCode={handleQuickSearchPartCode}
                        />
                      ) : (
                        codeRoleCounts.hasRoles && (
                          <Box bg="white" px={3} py={2} borderRadius="xl" border="1px solid" borderColor="gray.200">
                            <SetRoleFilterPills
                              value={codeSetRoleFilter}
                              onChange={setCodeSetRoleFilter}
                              counts={codeRoleCounts}
                            />
                          </Box>
                        )
                      )}

                      {codeProducts.length === 0 ? (
                        <Box bg="white" p={6} borderRadius="xl" border="1px solid" borderColor="gray.200" textAlign="center">
                          <Text fontSize="sm" fontWeight="700" color="gray.700">
                            Sin coincidencias para "{submittedCode}"{codeSetRoleFilter !== "all" ? " en este filtro de SET" : ""}.
                          </Text>
                        </Box>
                      ) : (
                        <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} spacing={3}>
                          {codeProducts.map((item, idx) => (
                            <KodoProductResultCard
                              key={item.catalogo_id || item.sapMatch?.itemCode || `${item.codigo}-${idx}`}
                              item={item}
                              onOpenDetail={setDetailTarget}
                              onCopyCode={handleCopyCode}
                              onSearchPartCode={handleQuickSearchPartCode}
                            />
                          ))}
                        </SimpleGrid>
                      )}

                      {/* TODAS LAS EQUIVALENCIAS CRUZADAS OEM / OTRAS MARCAS EN KODO (WIX, BOSCH, MANN, CARQUEST, ETC.) */}
                      {codeCrossRefs.length > 0 && (
                        <Box bg="white" p={4} borderRadius="xl" border="1px solid" borderColor="gray.200" boxShadow="xs" mt={2}>
                          <Flex justify="space-between" align="center" mb={3} gap={2} wrap="wrap">
                            <HStack spacing={2} wrap="wrap">
                              <Box color="green.700">
                                <ArrowLeftRight size={16} />
                              </Box>
                              <Text fontSize="sm" fontWeight="800" color="gray.800">
                                Todas las equivalencias OEM y otras marcas
                                {codeCrossRefsSource ? ` (${codeCrossRefsSource.marca} ${codeCrossRefsSource.codigo})` : ""}
                              </Text>
                              <Badge colorScheme="green" variant="subtle" borderRadius="full" px={2} fontSize="11px" fontWeight="800">
                                {codeCrossRefsTotal}
                              </Badge>
                              {codeCrossRefRoleCounts.hasRoles && (
                                <SetRoleFilterPills
                                  value={codeRefRoleFilter}
                                  onChange={(val) => {
                                    setCodeRefRoleFilter(val);
                                    setShowAllCodeRefs(false);
                                  }}
                                  counts={codeCrossRefRoleCounts}
                                />
                              )}
                            </HStack>

                            <InputGroup size="xs" maxW="260px">
                              <InputLeftElement pointerEvents="none" color="gray.400">
                                <Search size={13} />
                              </InputLeftElement>
                              <Input
                                value={codeRefFilter}
                                onChange={(e) => {
                                  setCodeRefFilter(e.target.value);
                                  setShowAllCodeRefs(false);
                                }}
                                placeholder="Filtrar marca o código (WIX, BOSCH, 51394...)"
                                bg="gray.50"
                                borderRadius="lg"
                                fontSize="xs"
                              />
                            </InputGroup>
                          </Flex>

                          {filteredCodeCrossRefs.length === 0 ? (
                            <Text fontSize="xs" color="gray.500">
                              No se encontraron referencias que coincidan con "{codeRefFilter || codeRefRoleFilter}".
                            </Text>
                          ) : (
                            <>
                              <SimpleGrid columns={{ base: 2, sm: 3, md: 4, lg: 5 }} spacing={2}>
                                {(showAllCodeRefs ? filteredCodeCrossRefs : filteredCodeCrossRefs.slice(0, 60)).map((ref, idx) => {
                                  const refRoleStyle = getSetRoleBadgeStyle(ref.setRole);
                                  return (
                                    <Box
                                      key={`${ref.marca}-${ref.codigo}-${idx}`}
                                      bg="gray.50"
                                      border="1px solid"
                                      borderColor="gray.200"
                                      borderRadius="lg"
                                      px={3}
                                      py={2}
                                      cursor="pointer"
                                      transition="all 0.12s"
                                      _hover={{ bg: "green.50", borderColor: "green.400" }}
                                      onClick={() => handleCopyCode(ref.codigo)}
                                      title="Clic para copiar código"
                                    >
                                      <Flex justify="space-between" align="center" gap={1}>
                                        <Text fontSize="9.5px" fontWeight="800" color="gray.500" noOfLines={1} textTransform="uppercase">
                                          {ref.marca}
                                        </Text>
                                        <HStack spacing={1} flexShrink={0}>
                                          {refRoleStyle && (
                                            <Badge
                                              bg={refRoleStyle.bg}
                                              color={refRoleStyle.color}
                                              fontSize="8.5px"
                                              fontWeight="800"
                                              px={1}
                                              borderRadius="sm"
                                            >
                                              {refRoleStyle.shortLabel}
                                            </Badge>
                                          )}
                                          <Copy size={11} color="#64748b" />
                                        </HStack>
                                      </Flex>
                                      <Text fontSize="xs" fontWeight="900" color="gray.900" noOfLines={1} mt={0.5}>
                                        {ref.codigo}
                                      </Text>
                                    </Box>
                                  );
                                })}
                              </SimpleGrid>

                              {filteredCodeCrossRefs.length > 60 && !showAllCodeRefs && (
                                <Flex justify="center" mt={3}>
                                  <Button
                                    size="xs"
                                    variant="outline"
                                    borderColor="green.400"
                                    color="green.800"
                                    _hover={{ bg: "green.50" }}
                                    onClick={() => setShowAllCodeRefs(true)}
                                  >
                                    Mostrar todas las {filteredCodeCrossRefs.length} equivalencias
                                  </Button>
                                </Flex>
                              )}
                            </>
                          )}
                        </Box>
                      )}
                    </>
                  )}
                </VStack>
              )}
            </VStack>
          </TabPanel>

          {/* ================= TAB 2: POR VEHÍCULO Y KITS ================= */}
          <TabPanel p={0}>
            <VStack spacing={4} align="stretch">
              <Box
                as="form"
                onSubmit={handleSubmitVehicle}
                position="relative"
                zIndex={200}
                bg="white"
                p={4}
                borderRadius="xl"
                border="1px solid"
                borderColor="gray.200"
                boxShadow="xs"
              >
                {/* Indicador dinámico de pasos: 1. Marca -> 2. Modelo -> 3. Año */}
                <Flex align="center" justify="space-between" mb={3} wrap="wrap" gap={2}>
                  <HStack spacing={1.5} flexWrap="wrap">
                    <HStack
                      spacing={1}
                      px={2.5}
                      py={0.5}
                      borderRadius="full"
                      bg={vehMake.trim() ? "green.50" : "green.700"}
                      color={vehMake.trim() ? "green.800" : "white"}
                      border="1px solid"
                      borderColor={vehMake.trim() ? "green.300" : "green.700"}
                      fontSize="10.5px"
                      fontWeight="800"
                    >
                      {vehMake.trim() ? <Check size={11} /> : null}
                      <Text>1. Marca</Text>
                    </HStack>

                    <Box color="gray.400">
                      <ChevronRight size={13} />
                    </Box>

                    <HStack
                      spacing={1}
                      px={2.5}
                      py={0.5}
                      borderRadius="full"
                      bg={
                        vehModel.trim()
                          ? "green.50"
                          : vehMake.trim()
                            ? "green.700"
                            : "gray.100"
                      }
                      color={
                        vehModel.trim()
                          ? "green.800"
                          : vehMake.trim()
                            ? "white"
                            : "gray.500"
                      }
                      border="1px solid"
                      borderColor={
                        vehModel.trim()
                          ? "green.300"
                          : vehMake.trim()
                            ? "green.700"
                            : "gray.200"
                      }
                      fontSize="10.5px"
                      fontWeight="800"
                    >
                      {loadingModels || fetchingModels ? (
                        <Spinner size="xs" w="10px" h="10px" />
                      ) : vehModel.trim() ? (
                        <Check size={11} />
                      ) : null}
                      <Text>2. Modelo</Text>
                    </HStack>

                    <Box color="gray.400">
                      <ChevronRight size={13} />
                    </Box>

                    <HStack
                      spacing={1}
                      px={2.5}
                      py={0.5}
                      borderRadius="full"
                      bg={
                        vehYear.trim()
                          ? "green.50"
                          : vehModel.trim()
                            ? "green.700"
                            : "gray.100"
                      }
                      color={
                        vehYear.trim()
                          ? "green.800"
                          : vehModel.trim()
                            ? "white"
                            : "gray.500"
                      }
                      border="1px solid"
                      borderColor={
                        vehYear.trim()
                          ? "green.300"
                          : vehModel.trim()
                            ? "green.700"
                            : "gray.200"
                      }
                      fontSize="10.5px"
                      fontWeight="800"
                    >
                      {vehYear.trim() ? <Check size={11} /> : null}
                      <Text>3. Año (opcional)</Text>
                    </HStack>
                  </HStack>

                  {/* Mini animación de carga en vivo cuando actualiza modelos, visual o stock SAP */}
                  {(loadingModels || fetchingModels || fetchingVeh || loadingLiveVisual) && (
                    <HStack
                      spacing={1.5}
                      px={2.5}
                      py={0.5}
                      borderRadius="full"
                      bg="green.50"
                      border="1px solid"
                      borderColor="green.200"
                      color="green.800"
                    >
                      <Spinner size="xs" w="11px" h="11px" color="green.600" speed="0.65s" />
                      <Text fontSize="10.5px" fontWeight="800">
                        {loadingModels || fetchingModels
                          ? `Cargando modelos de ${vehMake}...`
                          : "Actualizando repuestos y stock SAP..."}
                      </Text>
                    </HStack>
                  )}
                </Flex>

                <SimpleGrid columns={{ base: 1, md: 4 }} spacing={3} alignItems="end">
                  {/* PASO 1: Marca con buscador instantáneo + logo oficial + botón limpiar */}
                  <FormControl position="relative">
                    <FormLabel fontSize="xs" fontWeight="800" color="gray.700" mb={1}>
                      Marca del vehículo ({dynamicMakes.length})
                    </FormLabel>
                    <InputGroup size="sm">
                      <InputLeftElement pointerEvents="none" w="36px">
                        <BrandLogoBadge
                          logoUrl={resolveLogo(vehMake)}
                          brandName={vehMake}
                          size="22px"
                        />
                      </InputLeftElement>
                      <Input
                        pl="40px"
                        pr={vehMake ? "30px" : "10px"}
                        borderRadius="lg"
                        bg="gray.50"
                        borderColor={vehMake ? "green.400" : "gray.200"}
                        fontWeight="700"
                        placeholder="Escribe o elige marca (Ej. Audi, Kia, Toyota...)"
                        value={vehMake}
                        onFocus={() => setMakeDropdownOpen(true)}
                        onBlur={() => setTimeout(() => setMakeDropdownOpen(false), 160)}
                        onChange={(e) => {
                          setVehMake(e.target.value);
                          setVehModel("");
                          setVehYear("");
                          setMakeDropdownOpen(true);
                        }}
                      />
                      {vehMake && (
                        <InputRightElement width="28px">
                          <IconButton
                            aria-label="Limpiar marca"
                            icon={<X size={13} />}
                            size="xs"
                            variant="ghost"
                            color="gray.400"
                            _hover={{ color: "red.500", bg: "red.50" }}
                            borderRadius="full"
                            h="20px"
                            minW="20px"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleResetVehicleHome();
                            }}
                          />
                        </InputRightElement>
                      )}
                    </InputGroup>
                    {makeDropdownOpen && filteredMakes.length > 0 && (
                      <Box
                        position="absolute"
                        top="100%"
                        left={0}
                        right={0}
                        mt={1}
                        bg="white"
                        border="1px solid"
                        borderColor="gray.200"
                        borderRadius="xl"
                        boxShadow="lg"
                        maxH="250px"
                        overflowY="auto"
                        zIndex={300}
                        py={1}
                      >
                        {filteredMakes.slice(0, 120).map((m) => (
                          <Flex
                            key={m}
                            px={3}
                            py={1.5}
                            align="center"
                            gap={2.5}
                            fontSize="xs"
                            fontWeight={vehMake.toLowerCase() === m.toLowerCase() ? "800" : "600"}
                            bg={vehMake.toLowerCase() === m.toLowerCase() ? "green.50" : "transparent"}
                            color={vehMake.toLowerCase() === m.toLowerCase() ? "green.800" : "gray.800"}
                            _hover={{ bg: "green.50", color: "green.800" }}
                            cursor="pointer"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              handleSelectShowcaseBrand(m);
                            }}
                          >
                            <BrandLogoBadge logoUrl={resolveLogo(m)} brandName={m} size="20px" />
                            <Text>{m}</Text>
                          </Flex>
                        ))}
                      </Box>
                    )}
                  </FormControl>

                  {/* PASO 2: Modelo o Motor dinámico (se habilita y auto-abre al elegir marca) */}
                  <FormControl position="relative">
                    <FormLabel fontSize="xs" fontWeight="800" color={vehMake.trim() ? "gray.700" : "gray.400"} mb={1}>
                      Modelo o motor{" "}
                      {loadingModels || fetchingModels ? (
                        <Text as="span" color="green.600">
                          (cargando...)
                        </Text>
                      ) : (
                        `(${vehicleModels.length})`
                      )}
                    </FormLabel>
                    <InputGroup size="sm">
                      <Input
                        ref={modelInputRef}
                        pr={vehModel || loadingModels ? "30px" : "10px"}
                        borderRadius="lg"
                        bg={vehMake.trim() ? "white" : "gray.50"}
                        borderColor={
                          vehModel
                            ? "green.400"
                            : vehMake.trim()
                              ? "green.300"
                              : "gray.200"
                        }
                        fontWeight="600"
                        isDisabled={!vehMake.trim()}
                        placeholder={
                          !vehMake.trim()
                            ? "Primero elige una marca"
                            : loadingModels
                              ? "Cargando modelos..."
                              : `Elige o escribe modelo (${vehicleModels.length})...`
                        }
                        value={vehModel}
                        onFocus={() => setModelDropdownOpen(true)}
                        onBlur={() => setTimeout(() => setModelDropdownOpen(false), 160)}
                        onChange={(e) => {
                          setVehModel(e.target.value);
                          setVehMotor("");
                          setModelDropdownOpen(true);
                        }}
                      />
                      <InputRightElement width="28px">
                        {loadingModels || fetchingModels ? (
                          <Spinner size="xs" color="green.600" />
                        ) : vehModel ? (
                          <IconButton
                            aria-label="Limpiar modelo"
                            icon={<X size={13} />}
                            size="xs"
                            variant="ghost"
                            color="gray.400"
                            _hover={{ color: "red.500", bg: "red.50" }}
                            borderRadius="full"
                            h="20px"
                            minW="20px"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectModelDynamic("");
                            }}
                          />
                        ) : null}
                      </InputRightElement>
                    </InputGroup>
                    {modelDropdownOpen && vehMake.trim() && filteredModels.length > 0 && (
                      <Box
                        position="absolute"
                        top="100%"
                        left={0}
                        right={0}
                        mt={1}
                        bg="white"
                        border="1px solid"
                        borderColor="gray.200"
                        borderRadius="xl"
                        boxShadow="lg"
                        maxH="250px"
                        overflowY="auto"
                        zIndex={300}
                        py={1}
                      >
                        <Box
                          px={3}
                          py={1.5}
                          fontSize="xs"
                          fontWeight="700"
                          color="gray.500"
                          _hover={{ bg: "gray.50" }}
                          cursor="pointer"
                          onMouseDown={(ev) => {
                            ev.preventDefault();
                            handleSelectModelDynamic("");
                          }}
                        >
                          Todos los modelos de {vehMake}
                        </Box>
                        {filteredModels.slice(0, 150).map((mod) => (
                          <Flex
                            key={mod}
                            px={3}
                            py={1.5}
                            align="center"
                            justify="space-between"
                            fontSize="xs"
                            fontWeight={vehModel.toLowerCase() === String(mod).toLowerCase() ? "800" : "600"}
                            bg={vehModel.toLowerCase() === String(mod).toLowerCase() ? "green.50" : "transparent"}
                            color={vehModel.toLowerCase() === String(mod).toLowerCase() ? "green.800" : "gray.800"}
                            _hover={{ bg: "green.50", color: "green.800" }}
                            cursor="pointer"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              handleSelectModelDynamic(String(mod));
                            }}
                          >
                            <Text>{mod}</Text>
                            {vehModel.toLowerCase() === String(mod).toLowerCase() && (
                              <Check size={13} />
                            )}
                          </Flex>
                        ))}
                        {filteredModels.length > 150 && (
                          <Box px={3} py={1.5} fontSize="10.5px" fontWeight="700" bg="gray.50" color="gray.500" borderTop="1px solid" borderColor="gray.100">
                            Mostrando 150 de {filteredModels.length} modelos · Escribe arriba para filtrar
                          </Box>
                        )}
                      </Box>
                    )}
                  </FormControl>

                  {/* PASO 3: Año dinámico con desplegable rápido + botón limpiar */}
                  <FormControl position="relative">
                    <FormLabel fontSize="xs" fontWeight="800" color={vehMake.trim() ? "gray.700" : "gray.400"} mb={1}>
                      Año (opcional)
                    </FormLabel>
                    <InputGroup size="sm">
                      <Input
                        ref={yearInputRef}
                        pr={vehYear ? "30px" : "10px"}
                        borderRadius="lg"
                        bg={vehMake.trim() ? "white" : "gray.50"}
                        borderColor={vehYear ? "green.400" : "gray.200"}
                        fontWeight="600"
                        isDisabled={!vehMake.trim()}
                        placeholder={!vehMake.trim() ? "Elige marca primero" : "Ej. 2019 (o elige)"}
                        maxLength={4}
                        value={vehYear}
                        onFocus={() => setYearDropdownOpen(true)}
                        onBlur={() => setTimeout(() => setYearDropdownOpen(false), 160)}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, "").slice(0, 4);
                          setVehYear(val);
                          setYearDropdownOpen(true);
                          if (val.length === 4 || val.length === 0) {
                            handleSelectYearDynamic(val);
                          }
                        }}
                      />
                      {vehYear && (
                        <InputRightElement width="28px">
                          <IconButton
                            aria-label="Limpiar año"
                            icon={<X size={13} />}
                            size="xs"
                            variant="ghost"
                            color="gray.400"
                            _hover={{ color: "red.500", bg: "red.50" }}
                            borderRadius="full"
                            h="20px"
                            minW="20px"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectYearDynamic("");
                            }}
                          />
                        </InputRightElement>
                      )}
                    </InputGroup>
                    {yearDropdownOpen && vehMake.trim() && filteredYears.length > 0 && (
                      <Box
                        position="absolute"
                        top="100%"
                        left={0}
                        right={0}
                        mt={1}
                        bg="white"
                        border="1px solid"
                        borderColor="gray.200"
                        borderRadius="xl"
                        boxShadow="lg"
                        maxH="210px"
                        overflowY="auto"
                        zIndex={300}
                        py={1}
                      >
                        <Box
                          px={3}
                          py={1.5}
                          fontSize="xs"
                          fontWeight="700"
                          color="gray.500"
                          _hover={{ bg: "gray.50" }}
                          cursor="pointer"
                          onMouseDown={(ev) => {
                            ev.preventDefault();
                            handleSelectYearDynamic("");
                          }}
                        >
                          Todos los años
                        </Box>
                        {filteredYears.map((yr) => (
                          <Box
                            key={yr}
                            px={3}
                            py={1.5}
                            fontSize="xs"
                            fontWeight={vehYear === yr ? "800" : "600"}
                            bg={vehYear === yr ? "green.50" : "transparent"}
                            color={vehYear === yr ? "green.800" : "gray.800"}
                            _hover={{ bg: "green.50", color: "green.800" }}
                            cursor="pointer"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              handleSelectYearDynamic(yr);
                            }}
                          >
                            {yr}
                          </Box>
                        ))}
                      </Box>
                    )}
                  </FormControl>

                  {/* Botones de acción: Buscar + Limpiar */}
                  <HStack spacing={2} w="full">
                    <Button
                      type="submit"
                      flex="1"
                      size="sm"
                      h="32px"
                      bg="#126C36"
                      color="white"
                      _hover={{ bg: "#0e572b" }}
                      borderRadius="lg"
                      fontWeight="800"
                      leftIcon={<Search size={14} />}
                      isDisabled={!vehMake.trim()}
                      isLoading={loadingVeh || fetchingVeh}
                      loadingText="Buscando..."
                    >
                      Buscar
                    </Button>
                    {(vehMake || vehModel || vehYear || vehSearchParams) && (
                      <Button
                        type="button"
                        size="sm"
                        h="32px"
                        px={3}
                        variant="outline"
                        borderColor="gray.300"
                        color="gray.700"
                        bg="white"
                        _hover={{ bg: "red.50", borderColor: "red.300", color: "red.700" }}
                        borderRadius="lg"
                        fontWeight="700"
                        leftIcon={<RotateCcw size={13} />}
                        onClick={handleResetVehicleHome}
                      >
                        Limpiar
                      </Button>
                    )}
                  </HStack>
                </SimpleGrid>

                {/* Accesos rápidos compactos solo cuando ya hay una búsqueda activa */}
                {vehSearchParams && (
                  <Flex align="center" justify="space-between" mt={3} pt={2.5} borderTop="1px solid" borderColor="gray.100" wrap="wrap" gap={2}>
                    <HStack spacing={1.5} flexWrap="wrap">
                      <Text fontSize="11px" color="gray.500" fontWeight="800" mr={1}>
                        Cambiar rápido:
                      </Text>
                      {["Toyota", "Hyundai", "Kia", "Nissan", "Chevrolet", "Audi", "Isuzu", "Hino"].map((mk) => {
                        const isSelected = vehMake.toLowerCase() === mk.toLowerCase();
                        return (
                          <Button
                            key={mk}
                            size="xs"
                            h="26px"
                            px={2}
                            borderRadius="full"
                            variant={isSelected ? "solid" : "outline"}
                            bg={isSelected ? "#126C36" : "white"}
                            color={isSelected ? "white" : "gray.700"}
                            borderColor={isSelected ? "#126C36" : "gray.200"}
                            _hover={{ bg: isSelected ? "#0e572b" : "green.50", borderColor: "green.400" }}
                            fontSize="10.5px"
                            fontWeight="700"
                            leftIcon={
                              <BrandLogoBadge
                                logoUrl={resolveLogo(mk)}
                                brandName={mk}
                                size="16px"
                              />
                            }
                            onClick={() => handleSelectShowcaseBrand(mk)}
                          >
                            {mk}
                          </Button>
                        );
                      })}
                    </HStack>

                    <Button
                      size="xs"
                      variant="ghost"
                      color="green.800"
                      fontWeight="800"
                      _hover={{ bg: "green.50" }}
                      onClick={handleResetVehicleHome}
                    >
                      Ver todas las marcas
                    </Button>
                  </Flex>
                )}
              </Box>

              {/* TARJETA VISUAL HERO DEL VEHÍCULO: SOLO APARECE CUANDO EL USUARIO ELIGE MODELO O BUSCA */}
              {(vehSearchParams || (vehMake.trim().length >= 2 && vehModel.trim().length >= 1)) && (
                <VehicleHeroCard
                  visual={activeVehicleVisual}
                  make={vehMake}
                  model={vehModel}
                  year={vehYear}
                  motor={vehAppliedMotor}
                  isLoadingVisual={loadingLiveVisual}
                  hasSearched={Boolean(vehSearchParams) && !loadingVeh}
                  totalProducts={vehRes?.total || 0}
                  inStockCount={vehRes?.inStockCount || 0}
                  kitsCount={vehKits.length}
                  activeFilter={vehViewFilter}
                  onSelectFilter={handleSelectHeroFilter}
                />
              )}

              {/* PORTADA INICIAL: CARRUSEL ORBITAL TOP 14 + TOGGLE GRILLA COMPLETA (136+) */}
              {!vehSearchParams && (
                <VStack spacing={3.5} align="stretch">
                  <Flex align="center" justify="space-between" wrap="wrap" gap={2}>
                    <HStack spacing={2} wrap="wrap">
                      <Box color="green.700">
                        <Car size={16} />
                      </Box>
                      <Text fontSize="sm" fontWeight="800" color="gray.800">
                        Explora por marca de vehículo
                      </Text>
                      <Badge colorScheme="green" variant="subtle" borderRadius="full" px={2} fontSize="10.5px" fontWeight="800">
                        {dynamicMakes.length} marcas disponibles
                      </Badge>
                    </HStack>

                    {/* Toggle Vista Orbital vs Ver todas (136+) */}
                    <HStack
                      spacing={1}
                      bg="white"
                      p={1}
                      borderRadius="full"
                      border="1px solid"
                      borderColor="gray.200"
                      boxShadow="xs"
                    >
                      <Button
                        size="xs"
                        h="26px"
                        px={3}
                        borderRadius="full"
                        leftIcon={<Orbit size={13} />}
                        bg={brandBrowseMode === "orbital" ? "#126C36" : "transparent"}
                        color={brandBrowseMode === "orbital" ? "white" : "gray.600"}
                        _hover={{ bg: brandBrowseMode === "orbital" ? "#0e572b" : "green.50" }}
                        fontWeight="800"
                        onClick={() => setBrandBrowseMode("orbital")}
                      >
                        Órbita Top
                      </Button>
                      <Button
                        size="xs"
                        h="26px"
                        px={3}
                        borderRadius="full"
                        leftIcon={<LayoutGrid size={13} />}
                        bg={brandBrowseMode === "all" ? "#126C36" : "transparent"}
                        color={brandBrowseMode === "all" ? "white" : "gray.600"}
                        _hover={{ bg: brandBrowseMode === "all" ? "#0e572b" : "green.50" }}
                        fontWeight="800"
                        onClick={() => setBrandBrowseMode("all")}
                      >
                        Ver todas ({dynamicMakes.length})
                      </Button>
                    </HStack>
                  </Flex>

                  {brandBrowseMode === "orbital" ? (
                    <BrandOrbitalCarousel
                      brands={orbitalBrandsData}
                      onSelectBrand={handleSelectShowcaseBrand}
                    />
                  ) : (
                    <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="2xl" p={4} boxShadow="xs">
                      <Flex justify="space-between" align="center" mb={3} gap={2} wrap="wrap">
                        <Text fontSize="xs" fontWeight="800" color="gray.700">
                          Mostrando {filteredAllGridBrands.length} marcas
                        </Text>
                        <InputGroup size="xs" maxW="260px">
                          <InputLeftElement pointerEvents="none" color="gray.400">
                            <Search size={13} />
                          </InputLeftElement>
                          <Input
                            value={allBrandsFilter}
                            onChange={(e) => setAllBrandsFilter(e.target.value)}
                            placeholder="Filtrar marca (Ej. Audi, Cat, Hino...)"
                            bg="gray.50"
                            borderRadius="lg"
                            fontSize="xs"
                          />
                        </InputGroup>
                      </Flex>

                      <SimpleGrid columns={{ base: 2, sm: 3, md: 4, lg: 6 }} spacing={2.5} maxH="430px" overflowY="auto" pr={1}>
                        {filteredAllGridBrands.map((brand) => {
                          const isSelected = vehMake.toLowerCase() === brand.make.toLowerCase();
                          const showcaseMeta = SHOWCASE_BRANDS.find(
                            (s) => s.make.toLowerCase() === brand.make.toLowerCase()
                          );
                          return (
                            <Box
                              key={brand.make}
                              bg="gray.50"
                              border="1.5px solid"
                              borderColor={isSelected ? "green.500" : "gray.200"}
                              borderRadius="xl"
                              p={3}
                              cursor="pointer"
                              transition="all 0.15s ease"
                              _hover={{
                                borderColor: "green.500",
                                bg: "green.50",
                                boxShadow: "sm",
                                transform: "translateY(-1px)",
                              }}
                              onClick={() => handleSelectShowcaseBrand(brand.make)}
                            >
                              <VStack spacing={1.5} align="center" justify="center">
                                <BrandLogoBadge
                                  logoUrl={brand.logoUrl}
                                  brandName={brand.make}
                                  size="44px"
                                />
                                <Text
                                  fontSize="xs"
                                  fontWeight="800"
                                  color="gray.900"
                                  textAlign="center"
                                  noOfLines={1}
                                >
                                  {brand.make}
                                </Text>
                                {showcaseMeta?.tag && (
                                  <Text
                                    fontSize="9.5px"
                                    fontWeight="600"
                                    color="gray.500"
                                    textAlign="center"
                                    noOfLines={1}
                                  >
                                    {showcaseMeta.tag}
                                  </Text>
                                )}
                              </VStack>
                            </Box>
                          );
                        })}
                      </SimpleGrid>
                    </Box>
                  )}
                </VStack>
              )}

              {vehSearchParams && (
                <VStack spacing={4} align="stretch">
                  {loadingVeh ? (
                    <VStack py={10} spacing={2}>
                      <Spinner color="green.600" size="lg" />
                      <Text fontSize="xs" color="gray.600" fontWeight="700">
                        Consultando aplicaciones vehiculares Kodo y stock real SAP...
                      </Text>
                    </VStack>
                  ) : vehRes?.isMotorcycle ? (
                    <Box bg="orange.50" border="1px solid" borderColor="orange.200" borderRadius="xl" p={5}>
                      <HStack spacing={3} align="start">
                        <Box color="orange.600" mt={0.5}>
                          <AlertTriangle size={20} />
                        </Box>
                        <VStack align="start" spacing={1}>
                          <Text fontSize="sm" fontWeight="800" color="orange.900">
                            No trabajamos repuestos ni filtros para motocicletas
                          </Text>
                          <Text fontSize="xs" color="orange.800">
                            {vehRes.unsupportedReason ||
                              "Este vehículo corresponde a una motocicleta. El catálogo está orientado a autos, camionetas, SUVs, buses, camiones y maquinaria pesada."}
                          </Text>
                        </VStack>
                      </HStack>
                    </Box>
                  ) : (
                    <>
                      {/* SELECTOR DINÁMICO DE MOTOR / VERSIÓN */}
                      {(vehAvailableMotors.length > 0 || vehAppliedMotor) && (
                        <Box bg="white" p={3} borderRadius="xl" border="1px solid" borderColor="gray.200">
                          <Flex align="center" gap={2} wrap="wrap">
                            <Text fontSize="11px" fontWeight="800" color="gray.600" textTransform="uppercase" letterSpacing="wide" mr={1}>
                              Motor / Versión:
                            </Text>
                            <Button
                              size="xs"
                              h="26px"
                              px={2.5}
                              borderRadius="full"
                              bg={!vehAppliedMotor ? "#126C36" : "gray.50"}
                              color={!vehAppliedMotor ? "white" : "gray.700"}
                              border="1px solid"
                              borderColor={!vehAppliedMotor ? "#126C36" : "gray.200"}
                              _hover={{ bg: !vehAppliedMotor ? "#0e572b" : "green.50", borderColor: "green.400" }}
                              fontSize="11px"
                              fontWeight="800"
                              onClick={() => handleSelectMotorFilter("")}
                            >
                              Todos ({vehAvailableMotors.length || 1})
                            </Button>
                            {vehAvailableMotors.map((m) => {
                              const isActiveMotor =
                                Boolean(vehAppliedMotor) &&
                                (vehAppliedMotor.toLowerCase() === m.value.toLowerCase() ||
                                  vehAppliedMotor.toLowerCase().includes(m.value.toLowerCase()));
                              return (
                                <Button
                                  key={m.value}
                                  size="xs"
                                  h="26px"
                                  px={2.5}
                                  borderRadius="full"
                                  bg={isActiveMotor ? "#126C36" : "white"}
                                  color={isActiveMotor ? "white" : "gray.700"}
                                  border="1px solid"
                                  borderColor={isActiveMotor ? "#126C36" : "gray.200"}
                                  _hover={{ bg: isActiveMotor ? "#0e572b" : "green.50", borderColor: "green.400" }}
                                  fontSize="11px"
                                  fontWeight="700"
                                  onClick={() => handleSelectMotorFilter(m.value)}
                                >
                                  {m.label} ({m.count})
                                </Button>
                              );
                            })}
                            {vehAppliedMotor &&
                              !vehAvailableMotors.some(
                                (m) =>
                                  vehAppliedMotor.toLowerCase() === m.value.toLowerCase() ||
                                  vehAppliedMotor.toLowerCase().includes(m.value.toLowerCase())
                              ) && (
                                <Button
                                  size="xs"
                                  h="26px"
                                  px={2.5}
                                  borderRadius="full"
                                  bg="#126C36"
                                  color="white"
                                  rightIcon={<X size={11} />}
                                  fontSize="11px"
                                  fontWeight="800"
                                  onClick={() => handleSelectMotorFilter("")}
                                >
                                  Motor: {vehAppliedMotor}
                                </Button>
                              )}
                          </Flex>
                          {vehMotorFallbackUsed && (
                            <Text fontSize="11px" color="orange.700" fontWeight="600" mt={2}>
                              No encontramos un kit exacto solo para "{vehAppliedMotor}"; mostrando las aplicaciones compatibles del modelo base para validar cruce.
                            </Text>
                          )}
                        </Box>
                      )}

                      {/* KITS COMPLETOS DEL VEHÍCULO */}
                      {vehKits.length > 0 && (vehViewFilter === "all" || vehViewFilter === "kits") && (
                        <Box bg="white" p={4} borderRadius="xl" border="1px solid" borderColor="green.200">
                          <Flex justify="space-between" align="center" mb={3} gap={2} wrap="wrap">
                            <HStack spacing={2}>
                              <Box color="green.700">
                                <Layers size={16} />
                              </Box>
                              <Text fontSize="sm" fontWeight="800" color="gray.800">
                                Kits de mantenimiento encontrados ({vehKits.length})
                              </Text>
                            </HStack>
                            {vehViewFilter !== "kits" && vehKits.length > 8 && (
                              <Button
                                size="xs"
                                variant="ghost"
                                color="green.700"
                                fontWeight="800"
                                onClick={() => setShowAllVehKits((prev) => !prev)}
                              >
                                {showAllVehKits ? "Mostrar menos" : `Ver todos (${vehKits.length})`}
                              </Button>
                            )}
                          </Flex>
                          <SimpleGrid columns={{ base: 1, lg: 2 }} spacing={3}>
                            {visibleVehKits.map((kit, idx) => {
                              let itemsList = [];
                              if (Array.isArray(kit.items)) {
                                itemsList = kit.items;
                              } else {
                                try {
                                  const parsed = typeof kit.items_json === "string" ? JSON.parse(kit.items_json) : [];
                                  if (Array.isArray(parsed)) itemsList = parsed;
                                } catch {
                                  itemsList = [];
                                }
                              }
                              const kitTitle = `${kit.marca || ""} ${kit.modelo || ""}`.trim() || kit.vehiculo || kit.codigo;
                              const kitYear = kit.anio || kit.anos || "";
                              return (
                                <Box
                                  key={kit.codigo || kit.id || idx}
                                  bg="gray.50"
                                  border="1px solid"
                                  borderColor="gray.200"
                                  borderRadius="xl"
                                  p={3}
                                >
                                  <Flex justify="space-between" align="start" mb={2} gap={2} wrap="wrap">
                                    <VStack align="start" spacing={0}>
                                      <Text fontSize="xs" fontWeight="900" color="gray.900">
                                        {kitTitle}
                                      </Text>
                                      {kitYear && (
                                        <Text fontSize="11px" fontWeight="600" color="gray.600">
                                          {kitYear}
                                        </Text>
                                      )}
                                    </VStack>
                                    {kit.codigo && (
                                      <Badge bg="gray.200" color="gray.700" fontSize="9px" fontWeight="700">
                                        {kit.codigo}
                                      </Badge>
                                    )}
                                  </Flex>
                                  {itemsList.length > 0 ? (
                                    <VStack spacing={1.5} align="stretch">
                                      {itemsList.map((ki, kIdx) => {
                                        const pids = Array.isArray(ki.pids)
                                          ? ki.pids
                                          : ki.catalogo_id
                                            ? [ki.catalogo_id]
                                            : [];
                                        const mappedProducts = pids
                                          .map((pid) => vehProductsMap[pid])
                                          .filter(Boolean);
                                        return (
                                          <Box
                                            key={kIdx}
                                            bg="white"
                                            px={2.5}
                                            py={2}
                                            borderRadius="lg"
                                            border="1px solid"
                                            borderColor="gray.200"
                                          >
                                            <HStack spacing={2} mb={mappedProducts.length > 0 ? 1.5 : 0} wrap="wrap">
                                              <Badge colorScheme="green" variant="subtle" fontSize="9.5px" fontWeight="800">
                                                {ki.tipo || ki.cat || ki.rol || "FILTRO"}
                                              </Badge>
                                              {ki.codigo && (
                                                <Text fontSize="10.5px" color="gray.500" fontWeight="700">
                                                  Ref: {ki.codigo}
                                                </Text>
                                              )}
                                            </HStack>
                                            {mappedProducts.length > 0 ? (
                                              <HStack spacing={1.5} flexWrap="wrap">
                                                {mappedProducts.map((mp) => {
                                                  const sm = mp.sapMatch || null;
                                                  const hasStk = Boolean(sm?.enStock);
                                                  return (
                                                    <Button
                                                      key={mp.catalogo_id}
                                                      size="xs"
                                                      h="24px"
                                                      px={2}
                                                      borderRadius="md"
                                                      bg={hasStk ? "green.600" : "gray.100"}
                                                      color={hasStk ? "white" : "gray.800"}
                                                      _hover={{ bg: hasStk ? "green.700" : "gray.200" }}
                                                      fontSize="10px"
                                                      fontWeight="800"
                                                      onClick={() => setDetailTarget(mp)}
                                                    >
                                                      {sm?.sigla || mp.codigo}
                                                      {hasStk
                                                        ? ` · ${sm.stockDisponible} UND ($${formatMoney(sm.precioFinalConIgv || sm.precioListaConIgv)})`
                                                        : sm
                                                          ? " · 0 UND"
                                                          : ` (${mp.marca})`}
                                                    </Button>
                                                  );
                                                })}
                                              </HStack>
                                            ) : (
                                              <Text fontSize="10.5px" color="gray.500">
                                                Sin equivalentes directos vinculados
                                              </Text>
                                            )}
                                          </Box>
                                        );
                                      })}
                                    </VStack>
                                  ) : (
                                    <Text fontSize="11px" color="gray.600">
                                      {kit.motor || kit.resumen || "Kit vehicular disponible"}
                                    </Text>
                                  )}
                                </Box>
                              );
                            })}
                          </SimpleGrid>
                        </Box>
                      )}

                      {vehViewFilter === "kits" && vehKits.length === 0 && (
                        <Box
                          p={5}
                          borderRadius="xl"
                          bg="gray.50"
                          border="1px dashed"
                          borderColor="gray.300"
                          textAlign="center"
                        >
                          <Text fontSize="sm" fontWeight="700" color="gray.700" mb={1}>
                            No hay kits de mantenimiento armados para este vehículo
                          </Text>
                          <Text fontSize="xs" color="gray.500" mb={3}>
                            Puedes revisar todos los filtros individuales disponibles en la sección de repuestos compatibles.
                          </Text>
                          <Button
                            size="xs"
                            colorScheme="green"
                            variant="outline"
                            borderRadius="lg"
                            onClick={() => handleSelectHeroFilter("all")}
                          >
                            Ver todo
                          </Button>
                        </Box>
                      )}

                      {/* BARRA DE RESULTADOS DE PRODUCTOS */}
                      {vehViewFilter !== "kits" && (
                        <>
                      <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
                        <HStack spacing={2}>
                          <Text fontSize="sm" fontWeight="800" color="gray.800">
                            Repuestos compatibles ({vehProducts.length})
                          </Text>
                          <Badge colorScheme="green" variant="subtle" borderRadius="full" px={2} fontSize="11px">
                            {vehRes?.inStockCount || 0} con stock SAP
                          </Badge>
                        </HStack>
                        <HStack spacing={2}>
                          <Switch
                            size="sm"
                            colorScheme="green"
                            isChecked={vehOnlyInStock}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setVehOnlyInStock(checked);
                              setVehViewFilter(checked ? "in_stock" : "all");
                            }}
                          />
                          <Text fontSize="xs" fontWeight="700" color="gray.700">
                            Solo con Stock SAP
                          </Text>
                        </HStack>
                      </Flex>

                      {vehProducts.length === 0 ? (
                        <Box bg="white" p={6} borderRadius="xl" border="1px solid" borderColor="gray.200" textAlign="center">
                          <Text fontSize="sm" fontWeight="700" color="gray.700">
                            No se encontraron repuestos para los filtros seleccionados.
                          </Text>
                          <Text fontSize="xs" color="gray.500" mt={1}>
                            Prueba quitando el filtro de año o desactivando "Solo con Stock SAP".
                          </Text>
                        </Box>
                      ) : (
                        <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} spacing={3}>
                          {vehProducts.map((item) => (
                            <KodoProductResultCard
                              key={item.catalogo_id}
                              item={item}
                              onOpenDetail={setDetailTarget}
                              onCopyCode={handleCopyCode}
                            />
                          ))}
                        </SimpleGrid>
                      )}
                        </>
                      )}
                    </>
                  )}
                </VStack>
              )}
            </VStack>
          </TabPanel>

          {/* ================= TAB 3: POR PLACA (CACHÉ BD + LECTURA IA TIVe/SUNARP + API) ================= */}
          <TabPanel p={0}>
            <PlateLookupTabPanel
              allMakes={dynamicMakes}
              resolveLogo={resolveLogo}
              onSelectDetailProduct={setDetailTarget}
              renderProductCard={(item) => (
                <KodoProductResultCard
                  key={item.catalogo_id || item.sapMatch?.itemCode || item.codigo}
                  item={item}
                  onOpenDetail={setDetailTarget}
                  onCopyCode={handleCopyCode}
                />
              )}
            />
          </TabPanel>

          {/* ================= TAB 4: POR MEDIDAS (MM / ROSCA) ================= */}
          <TabPanel p={0}>
            <VStack spacing={4} align="stretch">
              <Box
                as="form"
                onSubmit={handleSubmitDims}
                bg="white"
                p={4}
                borderRadius="xl"
                border="1px solid"
                borderColor="gray.200"
                boxShadow="xs"
              >
                <SimpleGrid columns={{ base: 2, sm: 4 }} spacing={3}>
                  <FormControl>
                    <FormLabel fontSize="11px" fontWeight="800" color="gray.700" mb={1}>
                      Categoría
                    </FormLabel>
                    <KodoMeasureCombobox
                      value={dimForm.cat}
                      onChange={(val) => setDimForm((f) => ({ ...f, cat: val }))}
                      options={dimFacets?.categorias || []}
                      placeholder="Todas las categorías..."
                      emptyText="Sin categorías disponibles"
                      unitLabel="categorías"
                      isLoading={loadingDimFacets}
                      allowFreeInput={false}
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="11px" fontWeight="800" color="gray.700" mb={1}>
                      Alto (mm)
                    </FormLabel>
                    <KodoMeasureCombobox
                      value={dimForm.alt}
                      onChange={(val) => setDimForm((f) => ({ ...f, alt: val }))}
                      options={dimFacets?.altos || []}
                      placeholder="Ej. 102"
                      emptyText="Sin alturas coincidentes"
                      unitLabel="alturas"
                      isLoading={loadingDimFacets}
                      inputMode="decimal"
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="11px" fontWeight="800" color="gray.700" mb={1}>
                      Ø Exterior (mm)
                    </FormLabel>
                    <KodoMeasureCombobox
                      value={dimForm.od}
                      onChange={(val) => setDimForm((f) => ({ ...f, od: val }))}
                      options={dimFacets?.ods || []}
                      placeholder="Ej. 76"
                      emptyText="Sin Ø exterior coincidente"
                      unitLabel="Ø ext."
                      isLoading={loadingDimFacets}
                      inputMode="decimal"
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="11px" fontWeight="800" color="gray.700" mb={1}>
                      Ø Interior (mm)
                    </FormLabel>
                    <KodoMeasureCombobox
                      value={dimForm.id}
                      onChange={(val) => setDimForm((f) => ({ ...f, id: val }))}
                      options={dimFacets?.ids || []}
                      placeholder="Ej. 62"
                      emptyText="Sin Ø interior coincidente"
                      unitLabel="Ø int."
                      isLoading={loadingDimFacets}
                      inputMode="decimal"
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="11px" fontWeight="800" color="gray.700" mb={1}>
                      Largo (mm)
                    </FormLabel>
                    <KodoMeasureCombobox
                      value={dimForm.largo}
                      onChange={(val) => setDimForm((f) => ({ ...f, largo: val }))}
                      options={dimFacets?.largos || []}
                      placeholder="Panel"
                      emptyText="Sin largos coincidentes"
                      unitLabel="largos"
                      isLoading={loadingDimFacets}
                      inputMode="decimal"
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="11px" fontWeight="800" color="gray.700" mb={1}>
                      Ancho (mm)
                    </FormLabel>
                    <KodoMeasureCombobox
                      value={dimForm.ancho}
                      onChange={(val) => setDimForm((f) => ({ ...f, ancho: val }))}
                      options={dimFacets?.anchos || []}
                      placeholder="Panel"
                      emptyText="Sin anchos coincidentes"
                      unitLabel="anchos"
                      isLoading={loadingDimFacets}
                      inputMode="decimal"
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="11px" fontWeight="800" color="gray.700" mb={1}>
                      <Flex align="center" justify="space-between" gap={1}>
                        <Text as="span">Rosca</Text>
                        {(dimFacets?.roscas?.length || 0) > 0 && (
                          <Badge colorScheme="green" variant="subtle" fontSize="9px" borderRadius="full" px={1.5}>
                            {dimFacets.roscas.length} tipos
                          </Badge>
                        )}
                      </Flex>
                    </FormLabel>
                    <KodoMeasureCombobox
                      value={dimForm.rosca}
                      onChange={(val) => setDimForm((f) => ({ ...f, rosca: val }))}
                      options={dimFacets?.roscas || []}
                      placeholder="Ej. 3/4-16 o M20 x 1.5"
                      emptyText="Sin roscas coincidentes"
                      unitLabel="roscas"
                      isLoading={loadingDimFacets}
                    />
                  </FormControl>

                  <FormControl>
                    <FormLabel fontSize="11px" fontWeight="800" color="gray.700" mb={1}>
                      Tolerancia (±mm)
                    </FormLabel>
                    <Select
                      size="sm"
                      borderRadius="lg"
                      bg="gray.50"
                      value={dimForm.tol}
                      onChange={(e) => setDimForm((f) => ({ ...f, tol: e.target.value }))}
                    >
                      <option value="1">± 1 mm</option>
                      <option value="2">± 2 mm</option>
                      <option value="3">± 3 mm</option>
                      <option value="5">± 5 mm</option>
                    </Select>
                  </FormControl>
                </SimpleGrid>

                <Flex justify="space-between" align="center" wrap="wrap" gap={2} mt={3}>
                  <HStack spacing={2} flexWrap="wrap">
                    {dimFacets?.totalCatalogProducts > 0 ? (
                      <Badge colorScheme="green" variant="subtle" borderRadius="full" px={2.5} py={0.5} fontSize="10.5px">
                        {dimFacets.matchingCount.toLocaleString("es-PE")} productos coinciden en Kodo
                      </Badge>
                    ) : loadingDimFacets ? (
                      <HStack spacing={1.5}>
                        <Spinner size="xs" color="green.600" />
                        <Text fontSize="11px" color="gray.500" fontWeight="600">
                          Cargando listado completo de medidas Kodo...
                        </Text>
                      </HStack>
                    ) : null}
                    {fetchingDimFacets && dimFacets?.totalCatalogProducts > 0 && (
                      <Spinner size="xs" color="green.500" />
                    )}
                  </HStack>

                  <HStack spacing={2}>
                    <Button
                      size="sm"
                      variant="ghost"
                      color="gray.600"
                      onClick={() => {
                        setDimForm({ cat: "", alt: "", od: "", id: "", largo: "", ancho: "", rosca: "", tol: "2" });
                        setSubmittedDims(null);
                        setDimDisplayLimit(60);
                      }}
                    >
                      Limpiar
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      px={5}
                      bg="#126C36"
                      color="white"
                      _hover={{ bg: "#0e572b" }}
                      borderRadius="lg"
                      fontWeight="800"
                      leftIcon={<Ruler size={14} />}
                      isLoading={loadingDim || fetchingDim}
                    >
                      Buscar por medidas
                    </Button>
                  </HStack>
                </Flex>
              </Box>

              {submittedDims && (
                <VStack spacing={3} align="stretch">
                  {loadingDim ? (
                    <VStack py={10} spacing={2}>
                      <Spinner color="green.600" size="lg" />
                      <Text fontSize="xs" color="gray.600" fontWeight="700">
                        Comparando medidas en Kodo y validando stock en SAP...
                      </Text>
                    </VStack>
                  ) : (
                    <>
                      <Flex justify="space-between" align="center" wrap="wrap" gap={2}>
                        <HStack spacing={2}>
                          <Text fontSize="sm" fontWeight="800" color="gray.800">
                            Coincidencias por medida ({dimProducts.length})
                          </Text>
                          <Badge colorScheme="green" variant="subtle" borderRadius="full" px={2} fontSize="11px">
                            {dimRes?.inStockCount || 0} con stock SAP
                          </Badge>
                        </HStack>
                        <HStack spacing={2}>
                          <Switch
                            size="sm"
                            colorScheme="green"
                            isChecked={dimOnlyInStock}
                            onChange={(e) => setDimOnlyInStock(e.target.checked)}
                          />
                          <Text fontSize="xs" fontWeight="700" color="gray.700">
                            Solo con Stock SAP
                          </Text>
                        </HStack>
                      </Flex>

                      {dimProducts.length === 0 ? (
                        <Box bg="white" p={6} borderRadius="xl" border="1px solid" borderColor="gray.200" textAlign="center">
                          <Text fontSize="sm" fontWeight="700" color="gray.700">
                            Sin productos dentro de la tolerancia indicada.
                          </Text>
                        </Box>
                      ) : (
                        <>
                          <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} spacing={3}>
                            {dimProducts.slice(0, dimDisplayLimit).map((item) => (
                              <KodoProductResultCard
                                key={item.catalogo_id}
                                item={item}
                                onOpenDetail={setDetailTarget}
                                onCopyCode={handleCopyCode}
                              />
                            ))}
                          </SimpleGrid>

                          {dimProducts.length > dimDisplayLimit && (
                            <Flex justify="center" gap={2} pt={2}>
                              <Button
                                size="sm"
                                variant="outline"
                                colorScheme="green"
                                onClick={() => setDimDisplayLimit((prev) => prev + 60)}
                              >
                                Mostrar 60 más ({dimProducts.length - dimDisplayLimit} restantes)
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                colorScheme="green"
                                onClick={() => setDimDisplayLimit(dimProducts.length)}
                              >
                                Ver todos ({dimProducts.length})
                              </Button>
                            </Flex>
                          )}
                        </>
                      )}
                    </>
                  )}
                </VStack>
              )}
            </VStack>
          </TabPanel>
        </TabPanels>
      </Tabs>

      {/* Modal de equivalentes + vehículos del producto seleccionado */}
      {detailTarget && (
        <KodoAlternativesModal
          isOpen={Boolean(detailTarget)}
          onClose={() => setDetailTarget(null)}
          code={detailTarget.sapMatch?.itemCode || detailTarget.codigo || ""}
          sigla={detailTarget.sapMatch?.sigla || detailTarget.codigo || ""}
          marca={detailTarget.sapMatch?.marca || detailTarget.marca || ""}
          itemName={detailTarget.sapMatch?.itemName || detailTarget.descripcion || ""}
          catalogoId={detailTarget.catalogo_id || ""}
          stockDisponible={
            detailTarget.sapMatch ? Number(detailTarget.sapMatch.stockDisponible || 0) : null
          }
          precioConIgv={
            detailTarget.sapMatch
              ? Number(detailTarget.sapMatch.precioFinalConIgv || detailTarget.sapMatch.precioListaConIgv || 0)
              : null
          }
        />
      )}
    </Box>
  );
}
