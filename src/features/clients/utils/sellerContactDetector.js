/**
 * Detector centralizado de datos de contacto pertenecientes a vendedores o a la
 * propia empresa (Autopartes / Grupo León) cargados erróneamente en la ficha de
 * clientes SAP (OCRD).
 *
 * Fuente: cruce verificado contra SAP HANA (SBO_PCVS_BASE.OSLP / OCRD / OCPR) y
 * la nómina de vendedores activos.
 */

const INTERNAL_EMAIL_DOMAINS = [
  "@autopartes.pe",
  "@autopartes",
  "@autopartes,pe",
  "@leon.pe",
  "@guruverso.com",
];

// Correos personales / externos de vendedores activos detectados en SAP OSLP / OCRD
const KNOWN_SELLER_EMAILS = new Set([
  "wilsonramirezvillanueva@hotmail.com",
  "galcas1944@hotmail.com",
  "bennyjuanborjasantacruz@outlook.com",
  "bennyjuanborja@hotmail.com",
  "albertochamorro68@hotmail.com",
  "glenallfilter@hotmail.com",
  "geriroes@hotmail.com",
  "ofic_administracion@gmail.com",
  "manuel.azm@hotmail.com",
  "erickacunaroque@gmail.com",
]);

// Teléfonos corporativos oficiales (nómina Entel Autopartes - 46 líneas activas)
// + líneas anteriores de vendedores confirmadas por duplicidad masiva (>= 5 clientes con correo @autopartes.pe en SAP OCRD/OCPR)
const SELLER_PHONE_CATALOG = {
  // === 1. Líneas corporativas oficiales Entel (Autopartes) ===
  "933817281": "Hugo Romero (Chofer Admin)",
  "979572774": "552.Richard Talavera",
  "981019443": "FastLane Web",
  "946543279": "Antonio Gutierrez (Almacén)",
  "960237821": "744.Martin Torres (Comercial)",
  "994156119": "Alberto Laura (Tesorero)",
  "981038976": "Ricardo Ramos (Posventa)",
  "933222542": "738.Jaime Flores",
  "923173678": "James Rupay (Chofer Admin)",
  "981092537": "Jean Louis Fernald (Seminuevos)",
  "998375164": "Rafael Nolasco (Almacén)",
  "981022822": "Joselyn Li (RRHH)",
  "981018821": "Carmen Quispe (Administración)",
  "994066515": "Francisco Davalos (Servicio)",
  "998375161": "432.Carlos Paz",
  "908888692": "727.Pedro Pazos",
  "981039095": "Enrique Chaman (Sistemas)",
  "924289202": "Cesar Zevallos (Gerencia General)",
  "994177534": "Juan Pun (Gerente Operaciones)",
  "908888715": "David Nieto (Almacén)",
  "933990353": "741.Yordi Sosa",
  "923174101": "Patrick Holbrook (Almacén)",
  "994009282": "Omar Gelacio (Almacén)",
  "912623042": "Línea Corporativa Autopartes",
  "924272275": "Jeferson Cardenas (Autopartes)",
  "994068704": "540.Eric Acuña",
  "942774200": "Sandra Nakamura (Marketing)",
  "981016732": "GuruBOT (Autopartes)",
  "922656296": "Angela Rocha (Administración)",
  "994067718": "439.Renee Villanueva",
  "908888706": "Línea Corporativa Autopartes",
  "981017779": "Victoria Ochante (Gerente Admin)",
  "979571524": "Daniel Valdivia (Almacén)",
  "994068046": "548.Daniel Capuñay",
  "960125311": "Juana Timoteo (Administración)",
  "979568074": "Karina Cherres (Marketing)",
  "933222343": "729.Eder Vargas",
  "923936357": "723.Arturo Jeri",
  "923652943": "Antonio Sisinarro (Mantenimiento)",
  "933219241": "711.Manuel Villalta",
  "998372187": "Celia Salazar (Administración)",
  "981018870": "Recepción Fastlane",
  "934040986": "Josepham Ruiz (Ventas Baterías)",
  "977471172": "Andrea Babiche (Ventas)",
  "924272358": "Línea Corporativa Autopartes",
  "922022544": "541.Manuel Zapata",

  // === 2. Líneas anteriores de vendedores confirmadas por duplicidad en SAP (>= 5 clientes) ===
  "963108726": "541.Manuel Zapata (línea anterior)",
  "918753446": "541.Manuel Zapata (línea anterior)",
  "997450708": "540.Eric Acuña (línea anterior)",
  "997740295": "744.Martin Torres (línea anterior)",
  "928153495": "734.Joel Rivera (línea anterior)",
  "979804596": "005.Guillermo Alcas",
  "999850582": "032.Alberto Chamorro",
  "959073752": "417.Gleen Rodriguez",
  "916821240": "552.Richard Talavera (línea anterior)",
  "972522052": "062.Gerardo Phun",
  "956809726": "520.Benny Borja",
  "948596460": "535.Wilson Ramirez (línea anterior)",
};

// Fichas personales de los propios vendedores en OCRD (excluir para no bloquear su propia ficha)
const OWN_SELLER_CARD_CODES = new Set([
  "CL10411246944",
  "CL41124694",
  "CL09464012",
  "CL10068249762",
  "CL06824976",
  "CL10164460423",
  "CL16446042",
  "CL10074127679",
  "CL07412767",
  "CL09975962",
  "CL47711046",
  "CL10085796513",
  "CL08579651",
  "CL46564746",
  "CL10090514933",
  "CL09051493",
  "CL43279597",
  "CL03652845",
  "CL09675618",
  "CL09258692",
  "CL41443074",
  "CL09838349",
  "CL42091649",
  "CL09734255",
  "CL47870753",
  "CL47604737",
  "CL43740353",
]);

export function normalizePhoneDigits(rawPhone) {
  if (!rawPhone) return "";
  let digits = String(rawPhone).replace(/\D/g, "");
  // Normalizar prefijo país Perú +51 / 51 cuando viene con 11 dígitos (51 + 9XXXXXXXX)
  if (digits.length === 11 && digits.startsWith("51") && digits[2] === "9") {
    digits = digits.slice(2);
  }
  return digits;
}

export function isSellerEmail(rawEmail) {
  const email = String(rawEmail || "").trim().toLowerCase();
  if (!email || !email.includes("@")) return false;
  if (KNOWN_SELLER_EMAILS.has(email)) return true;
  return INTERNAL_EMAIL_DOMAINS.some((domain) => email.endsWith(domain));
}

export function getSellerPhoneOwner(rawPhone) {
  const digits = normalizePhoneDigits(rawPhone);
  if (!digits) return null;
  return SELLER_PHONE_CATALOG[digits] || null;
}

export function isSellerPhone(rawPhone) {
  return Boolean(getSellerPhoneOwner(rawPhone));
}

/**
 * Analiza un objeto cliente (perfil SAP o cliente normalizado) para detectar si
 * su correo o teléfono de cabecera pertenecen a un vendedor o a la empresa.
 */
export function detectSellerContactInClient(clientInput) {
  const emptyResult = {
    hasSellerData: false,
    hasSellerEmail: false,
    hasSellerPhone: false,
    matchedEmail: null,
    matchedPhones: [],
    sellerLabels: [],
    reasonText: "",
  };

  if (!clientInput || typeof clientInput !== "object") {
    return emptyResult;
  }

  // Combinar propiedades de raíz y de `raw` si viene adaptado
  const raw = clientInput.raw && typeof clientInput.raw === "object" ? clientInput.raw : {};
  const cardCode = String(
    clientInput.CardCode || clientInput.sapCode || clientInput.cardCode || raw.CardCode || ""
  )
    .trim()
    .toUpperCase();

  if (!cardCode || cardCode.startsWith("CL-TEMP") || OWN_SELLER_CARD_CODES.has(cardCode)) {
    return emptyResult;
  }

  const emailCandidate = String(
    clientInput.EmailAddress ?? raw.EmailAddress ?? clientInput.email ?? ""
  ).trim();
  const hasSellerEmail = isSellerEmail(emailCandidate);

  const phoneFields = [
    { field: "Cellular", value: clientInput.Cellular ?? raw.Cellular },
    { field: "Phone1", value: clientInput.Phone1 ?? raw.Phone1 },
    { field: "Phone2", value: clientInput.Phone2 ?? raw.Phone2 },
  ];

  const matchedPhones = [];
  const seenDigits = new Set();
  const sellerLabelsSet = new Set();

  for (const item of phoneFields) {
    const valStr = String(item.value || "").trim();
    if (!valStr) continue;
    const owner = getSellerPhoneOwner(valStr);
    if (owner) {
      const normalized = normalizePhoneDigits(valStr);
      sellerLabelsSet.add(owner);
      if (!seenDigits.has(`${item.field}:${normalized}`)) {
        seenDigits.add(`${item.field}:${normalized}`);
        matchedPhones.push({
          field: item.field,
          value: valStr,
          normalized,
          owner,
        });
      }
    }
  }

  const hasSellerPhone = matchedPhones.length > 0;
  const hasSellerData = hasSellerEmail || hasSellerPhone;

  if (!hasSellerData) {
    return emptyResult;
  }

  const parts = [];
  const compactItems = [];
  if (hasSellerEmail) {
    parts.push(`correo interno/vendedor (${emailCandidate})`);
    compactItems.push(emailCandidate);
  }
  if (hasSellerPhone) {
    const uniquePhoneEntries = [];
    const seenNormalized = new Set();
    for (const p of matchedPhones) {
      if (seenNormalized.has(p.normalized)) continue;
      seenNormalized.add(p.normalized);
      uniquePhoneEntries.push(p.owner ? `${p.normalized} (${p.owner})` : p.normalized);
    }
    parts.push(`teléfono de vendedor/empresa (${uniquePhoneEntries.join(", ")})`);
    compactItems.push(...uniquePhoneEntries);
  }

  return {
    hasSellerData: true,
    hasSellerEmail,
    hasSellerPhone,
    matchedEmail: hasSellerEmail ? emailCandidate : null,
    matchedPhones,
    sellerLabels: [...sellerLabelsSet],
    shortReasonText: `Dato de vendedor detectado: ${compactItems.join(" • ")}`,
    reasonText: `Tiene registrado ${parts.join(" y ")} en SAP. Actualiza sus datos reales.`,
  };
}
