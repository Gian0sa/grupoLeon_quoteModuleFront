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

// Teléfonos confirmados de vendedores / empresa en SAP (SBO_PCVS_BASE.OCRD)
const SELLER_PHONE_CATALOG = {
  "979568074": "Marketing / Ventas Autopartes",
  "963108726": "541.Manuel Zapata",
  "918753446": "541.Manuel Zapata / Ventas",
  "923936357": "723.Arturo Jeri",
  "960237821": "Ventas (541 / 744)",
  "933222343": "729.Eder Vargas",
  "997450708": "540.Eric Acuña",
  "994068704": "540.Eric Acuña",
  "979572774": "552.Richard Talavera",
  "916821240": "552.Richard Talavera",
  "908888692": "727.Pedro Pazos",
  "922789107": "727.Pedro Pazos",
  "998375161": "432.Carlos Paz",
  "994067718": "439.Rene Villanueva",
  "997740295": "744.Martin Torres",
  "928153495": "734.Joel Rivera",
  "979804596": "005.Guillermo Alcas",
  "994068046": "548.Daniel Capuñay",
  "970558779": "548.Daniel Capuñay",
  "933219241": "711.Manuel Villalta",
  "959073752": "417.Gleen Rodriguez",
  "972522052": "062.Gerardo Phun",
  "994273258": "062.Gerardo Phun",
  "999850582": "032.Alberto Chamorro",
  "956809726": "520.Benny Borja",
  "922656296": "Administración Autopartes",
  "995282455": "535.Wilson Ramirez",
  "933222542": "738.Jaime Flores",
  "951005554": "739.Ronald Lavado",
  "985996081": "741.Yordy Sosa",
  "988488637": "David Santiago / Administración",
  "994068500": "552.Richard Talavera",
  "987383489": "711.Manuel Villalta",
  "922670828": "552.Richard Talavera",
  "930649579": "552.Richard Talavera",
  "957496251": "729.Eder Vargas",
  "980419875": "729.Eder Vargas",
  "948596460": "535.Wilson Ramirez / Ventas",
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
    const uniqueNums = [...new Set(matchedPhones.map((p) => p.normalized))];
    parts.push(`teléfono de vendedor/empresa (${uniqueNums.join(", ")})`);
    compactItems.push(...uniqueNums);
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
