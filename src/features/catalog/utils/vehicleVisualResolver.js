const LOGO_CDN_BASE =
  "https://cdn.jsdelivr.net/gh/filippofilip95/car-logos-dataset@master/logos/thumb";

const DO_VEHICLES_3D_BASE =
  "https://autopartesappbucket.nyc3.cdn.digitaloceanspaces.com/vehicles_3d";

export const VEHICLE_BODY_META = {
  sedan: { label: "Sedán", imageUrl: `${DO_VEHICLES_3D_BASE}/sedan.png` },
  hatchback: { label: "Hatchback", imageUrl: `${DO_VEHICLES_3D_BASE}/hatchback.png` },
  suv: { label: "SUV / Todo Terreno", imageUrl: `${DO_VEHICLES_3D_BASE}/suv.png` },
  pickup: { label: "Pickup", imageUrl: `${DO_VEHICLES_3D_BASE}/pickup.png` },
  van: { label: "Furgón / Van", imageUrl: `${DO_VEHICLES_3D_BASE}/van.png` },
  minivan: { label: "Minivan / Familiar", imageUrl: `${DO_VEHICLES_3D_BASE}/minivan.png` },
  coupe: { label: "Coupé", imageUrl: `${DO_VEHICLES_3D_BASE}/coupe.png` },
  truck: { label: "Camión Comercial", imageUrl: `${DO_VEHICLES_3D_BASE}/truck.png` },
  machinery: { label: "Maquinaria Pesada", imageUrl: `${DO_VEHICLES_3D_BASE}/machinery.png` },
};

const BRAND_LOGO_SLUGS = {
  ACURA: "acura",
  "ALFA ROMEO": "alfa-romeo",
  AUDI: "audi",
  BMW: "bmw",
  BUICK: "buick",
  BYD: "byd",
  CADILLAC: "cadillac",
  CHANGAN: "changan",
  CHERY: "chery",
  CHEVROLET: "chevrolet",
  CHRYSLER: "chrysler",
  CITROEN: "citroen",
  CUPRA: "cupra",
  DAEWOO: "daewoo",
  DAF: "daf",
  DAIHATSU: "daihatsu",
  DFSK: "dfsk",
  DODGE: "dodge",
  FIAT: "fiat",
  FORD: "ford",
  FOTON: "foton",
  FREIGHTLINER: "freightliner",
  GEELY: "geely",
  GMC: "gmc",
  "GREAT WALL": "great-wall",
  GWM: "great-wall",
  HAVAL: "haval",
  HINO: "hino",
  HONDA: "honda",
  HUMMER: "hummer",
  HYUNDAI: "hyundai",
  INFINITI: "infiniti",
  INTERNATIONAL: "international",
  ISUZU: "isuzu",
  IVECO: "iveco",
  JAC: "jac",
  JAGUAR: "jaguar",
  JEEP: "jeep",
  KIA: "kia",
  LADA: "lada",
  "LAND ROVER": "land-rover",
  LEXUS: "lexus",
  LIFAN: "lifan",
  LINCOLN: "lincoln",
  MACK: "mack",
  MAHINDRA: "mahindra",
  MAN: "man",
  MAZDA: "mazda",
  "MERCEDES-BENZ": "mercedes-benz",
  "MERCEDES BENZ": "mercedes-benz",
  MERCURY: "mercury",
  MG: "mg",
  MINI: "mini",
  MITSUBISHI: "mitsubishi",
  NISSAN: "nissan",
  OLDSMOBILE: "oldsmobile",
  PETERBILT: "peterbilt",
  PEUGEOT: "peugeot",
  PONTIAC: "pontiac",
  PORSCHE: "porsche",
  RAM: "ram",
  RENAULT: "renault",
  SATURN: "saturn",
  SCANIA: "scania",
  SEAT: "seat",
  SMART: "smart",
  SSANGYONG: "ssangyong",
  SUBARU: "subaru",
  SUZUKI: "suzuki",
  TOYOTA: "toyota",
  VOLKSWAGEN: "volkswagen",
  VOLVO: "volvo",
};

const MACHINERY_BRANDS = new Set([
  "AGCO",
  "ATLAS-COPCO",
  "BOBCAT",
  "BOMAG",
  "CARRIER TRANSICOLD",
  "CASE",
  "CATERPILLAR",
  "CLAAS",
  "CLARK",
  "COMPAIR",
  "CUMMINS",
  "DEUTZ",
  "DOOSAN",
  "DYNAPAC",
  "FG WILSON",
  "FIAT ALLIS",
  "FURUKAWA",
  "GARDNER DENVER",
  "GEHL",
  "GROVE",
  "HITACHI",
  "HYSTER",
  "INGERSOLL RAND",
  "JACTO",
  "JCB",
  "JOHN DEERE",
  "KOBELCO",
  "KOMATSU",
  "LIEBHERR",
  "LINK BELT",
  "LIUGONG",
  "LOMBARDINI",
  "MANITOWOC",
  "MASSEY FERGUSON",
  "NEW HOLLAND",
  "POCLAIN",
  "SANY",
  "SULLAIR",
  "TADANO",
  "TEREX",
  "THERMO KING",
  "VALMET",
  "WABCO",
  "WIRTGEN",
  "XCMG",
  "YANMAR",
  "ZOOMLION",
]);

const TRUCK_BRANDS = new Set([
  "AGRALE",
  "DAF",
  "FOTON",
  "FREIGHTLINER",
  "HINO",
  "HOWO",
  "INTERNATIONAL",
  "ISUZU",
  "IVECO",
  "JMC",
  "KING LONG",
  "MACK",
  "MAN",
  "NAVISTAR",
  "PETERBILT",
  "RANDON",
  "SCANIA",
  "SETRA",
  "SINOTRUK",
  "VOLARE",
]);

const norm = (v) =>
  String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();

const BRAND_OFFICIAL_DOMAINS = {
  AGCO: "agcocorp.com",
  AGRALE: "agrale.com.br",
  "ASIA MOTORS": "kia.com",
  "ATLAS-COPCO": "atlascopco.com",
  BOBCAT: "bobcat.com",
  BOMAG: "bomag.com",
  "CARRIER TRANSICOLD": "carrier.com",
  CASE: "casece.com",
  CATERPILLAR: "cat.com",
  CHIREY: "chery.com",
  CLAAS: "claas.com",
  CLARK: "clarkmhc.com",
  COMPAIR: "compair.com",
  CUMMINS: "cummins.com",
  DEUTZ: "deutz.com",
  DOOSAN: "doosan.com",
  DYNAPAC: "dynapac.com",
  EFFA: "effamotors.com.br",
  "FG WILSON": "fgwilson.com",
  "FIAT ALLIS": "newholland.com",
  FURUKAWA: "furukawaelectric.com",
  "GARDNER DENVER": "gardnerdenver.com",
  GEHL: "gehl.com",
  GROVE: "manitowoc.com",
  "HARLEY DAVIDSON": "harley-davidson.com",
  HITACHI: "hitachicm.com",
  HOWO: "sinotruk.com",
  HYSTER: "hyster.com",
  "INGERSOLL RAND": "ingersollrand.com",
  JACTO: "jacto.com",
  JAECOO: "omodaglobal.com",
  JCB: "jcb.com",
  JMC: "jmc-global.com",
  "JOHN DEERE": "deere.com",
  KAWASAKI: "kawasaki.com",
  "KING LONG": "king-long.com",
  KOBELCO: "kobelco-usa.com",
  KOMATSU: "komatsu.com",
  LIEBHERR: "liebherr.com",
  "LINK BELT": "linkbelt.com",
  LIUGONG: "liugong.com",
  LOMBARDINI: "kohlerpower.com",
  MANITOWOC: "manitowoc.com",
  "MASSEY FERGUSON": "masseyferguson.com",
  NAVISTAR: "navistar.com",
  "NEW HOLLAND": "newholland.com",
  OMODA: "omodaglobal.com",
  POCLAIN: "poclain-hydraulics.com",
  RANDON: "randon.com.br",
  SANY: "sanyglobal.com",
  SETRA: "setra-bus.com",
  SINOTRUK: "sinotruk.com",
  SULLAIR: "sullair.com",
  TADANO: "tadano.com",
  TEREX: "terex.com",
  "THERMO KING": "thermoking.com",
  TROLLER: "ford.com",
  VALMET: "valtra.com",
  VOLARE: "volare.com.br",
  WABCO: "zf.com",
  WIRTGEN: "wirtgen-group.com",
  XCMG: "xcmg.com",
  YAMAHA: "yamaha-motor.com",
  YANMAR: "yanmar.com",
  ZOOMLION: "zoomlion.com",
};

export const getBrandLogoUrl = (make) => {
  const key = norm(make);
  if (!key) return null;
  const slug = BRAND_LOGO_SLUGS[key];
  if (slug) return `${LOGO_CDN_BASE}/${slug}.png`;
  const domain = BRAND_OFFICIAL_DOMAINS[key];
  if (domain) return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
  return null;
};

export const classifyVehicleBodyType = (make = "", model = "") => {
  const mk = norm(make);
  const md = norm(model);
  const full = `${mk} ${md}`.trim();

  if (MACHINERY_BRANDS.has(mk)) return "machinery";

  if (
    /\b(HINO|NKR|NPR|NQR|FTR|FVR|FRR|ELF|FORWARD|CANTER|FUSO|ACTROS|ATEGO|ACCELO|AXOR|AROCS|HD65|HD72|HD78|HD45|HD35|HD120|MIGHTY|XCIENT|COUNTY|K2700|K3000|BONGO|FH|FM|FMX|VM|CARGO|CONSTELLATION|DELIVERY|WORKER|AUMARK|OLLIN|TGL|TGM|TGS|TGX|DAILY|STRALIS|EUROCARGO|COASTER|ROSA)\b/.test(
      full
    )
  ) {
    return "truck";
  }

  if (
    /\b(HILUX|L200|TRITON|FRONTIER|NAVARA|NP300|D21|D22|D-MAX|DMAX|RANGER|F-150|F150|F-250|F-350|AMAROK|SAVEIRO|STRADA|TORO|S10|COLORADO|SILVERADO|MONTANA|BT-50|BT50|TUNDRA|TACOMA|TITAN|RIDGELINE|WINGLE|POER|TUNLAND|T6|T8|VIGUS|RICH|RAM 1500|RAM 2500|RAM 700|DAKOTA|GLADIATOR|ACTYON SPORTS|MUSSO|PICKUP|PICK-UP)\b/.test(
      full
    )
  ) {
    return "pickup";
  }

  if (TRUCK_BRANDS.has(mk)) return "truck";

  if (
    /\b(HIACE|H1|H-1|H100|STAREX|STARIA|URVAN|NV350|NV200|SPRINTER|VITO|TRANSIT|TOURNEO|BOXER|PARTNER|EXPERT|DUCATO|FIORINO|DOBLO|MASTER|KANGOO|TRAFIC|BERLINGO|JUMPER|JUMPY|CADDY|CRAFTER|TRANSPORTER|N300|N400|C35|C37|K01|K07|VIEW|PANEL|FURGON|VAN)\b/.test(
      full
    )
  ) {
    return "van";
  }

  if (
    /\b(AVANZA|INNOVA|SIENNA|PREVIA|NOAH|VOXY|ALPHARD|ERTIGA|XL7|CARENS|CARNIVAL|SEDONA|ODYSSEY|XPANDER|SPIN|ORLANDO|TOURAN|SHARAN|ZAFIRA|SCENIC|ESPACE|GLORY 580|GLORY 330|MPV|MINIVAN)\b/.test(
      full
    )
  ) {
    return "minivan";
  }

  if (
    /\b(TT|A5|S5|RS5|R8|MUSTANG|CAMARO|CORVETTE|CHALLENGER|CHARGER|370Z|350Z|GT-R|GTR|86|GR86|SUPRA|CELICA|BRZ|911|CAYMAN|BOXSTER|VELOSTER|GENESIS COUPE|Z4|M4|SERIE 4|RC|LC|COUPE|CABRIO|ROADSTER|MX-5|MIATA)\b/.test(
      full
    )
  ) {
    return "coupe";
  }

  if (
    /\b(RAV4|RAV 4|FORTUNER|LAND CRUISER|PRADO|4RUNNER|FJ|HIGHLANDER|COROLLA CROSS|C-HR|RUSH|RAIZE|TUCSON|SANTA FE|CRETA|KONA|PALISADE|VENUE|TERRACAN|VERACRUZ|SPORTAGE|SORENTO|SELTOS|STONIC|SONET|SOUL|NIRO|MOHAVE|Q2|Q3|Q5|Q7|Q8|ALLROAD|X1|X2|X3|X4|X5|X6|X7|GLA|GLB|GLC|GLE|GLS|ML|CR-V|CRV|HR-V|HRV|PILOT|WR-V|CX-3|CX-30|CX-5|CX-60|CX-9|CX3|CX5|CX9|FORESTER|XV|CROSSTREK|OUTBACK|TRIBECA|OUTLANDER|MONTERO|PAJERO|ASX|ECLIPSE CROSS|NATIVA|X-TRAIL|XTRAIL|QASHQAI|KICKS|PATHFINDER|PATROL|MURANO|JUKE|TERRANO|TRACKER|CAPTIVA|TRAX|EQUINOX|TRAVERSE|TAHOE|SUBURBAN|GROOVE|TIGGO|H6|H2|JOLION|DARGO|CS35|CS55|CS75|UNI-T|DUSTER|KOLEOS|CAPTUR|STEPWAY|KARDIAN|TIGUAN|T-CROSS|TAOS|NIVUS|TOUAREG|TERAMONT|VITARA|GRAND VITARA|JIMNY|S-CROSS|SX4|IGNIS|2008|3008|5008|C3 AIRCROSS|C5 AIRCROSS|WRANGLER|CHEROKEE|GRAND CHEROKEE|COMPASS|RENEGADE|PATRIOT|DISCOVERY|DEFENDER|EVOQUE|RANGE ROVER|MACAN|CAYENNE|ESCAPE|EXPLORER|ECOSPORT|TERRITORY|BRONCO|EDGE|EXPEDITION|DURANGO|JOURNEY|COOLRAY|AZKARRA|OKAVANGO|GX3|X7|ZS|HS|RX5|KORANDO|REXTON|TIVOLI|SUV|4X4)\b/.test(
      full
    )
  ) {
    return "suv";
  }

  if (
    /\b(PICANTO|MORNING|RIO|I10|GRAND I10|I20|I30|HB20|GETZ|ATOS|SWIFT|ALTO|CELERIO|BALENO|S-PRESSO|SPARK|BEAT|AVEO HATCH|SONIC|GOL|POLO|GOLF|UP|FOX|A1|A3|S3|SERIE 1|CLASE A|208|308|206|207|C3|CLIO|SANDERO|KWID|MEGANE|MARCH|MICRA|NOTE|FIT|JAZZ|MAZDA 2|MAZDA2|YARIS HATCH|AURIS|STARLET|VITZ|AGYA|WIGO|PRIUS C|AQUA|MIRAGE|COLT|FIESTA|FOCUS|KA|PUNTO|UNO|MOBI|ARGO|500|IBIZA|LEON|MINI|COOPER|FABIA|HATCH|HB)\b/.test(
      full
    )
  ) {
    return "hatchback";
  }

  if (mk === "JEEP" || mk === "LAND ROVER" || mk === "HAVAL" || mk === "SSANGYONG") return "suv";
  if (mk === "RAM") return "pickup";
  if (mk === "MINI" || mk === "SMART") return "hatchback";
  if (mk === "PORSCHE") return "coupe";

  return "sedan";
};

export const resolveVehicleVisualLocal = (make = "", model = "", serverVisual = null) => {
  if (serverVisual && serverVisual.imageUrl) {
    return serverVisual;
  }
  const bodyType = classifyVehicleBodyType(make, model);
  const meta = VEHICLE_BODY_META[bodyType] || VEHICLE_BODY_META.sedan;
  return {
    make: String(make || "").trim(),
    model: String(model || "").trim(),
    bodyType,
    bodyLabel: meta.label,
    imageUrl: meta.imageUrl,
    logoUrl: getBrandLogoUrl(make),
    source: "classifier",
  };
};

export const FEATURED_VEHICLES = [
  { make: "Toyota", model: "Hilux", subtitle: "Pickup 4x4 · Filtros de aceite, aire y petróleo" },
  { make: "Toyota", model: "Corolla", subtitle: "Sedán · Kits y equivalencias Daruma / Tecfil" },
  { make: "Hyundai", model: "Tucson", subtitle: "SUV · Cabina, aire, aceite y combustible" },
  { make: "Kia", model: "Rio", subtitle: "Hatchback · Alta rotación y stock SAP" },
  { make: "Isuzu", model: "NKR", subtitle: "Camión · Filtros de servicio pesado" },
  { make: "Audi", model: "A3", subtitle: "Hatchback · Kits europeos y cruces OEM" },
];
