/**
 * Utilidades puras para cálculo de diferencias (Antes → Después), etiquetas y
 * sincronización de perfiles de clientes/contactos SAP B1 sin dependencias de React/DOM.
 */

export const CLIENT_FIELD_LABELS = {
  CardName: "Razón Social / Nombre",
  CardForeignName: "Nombre Extranjero",
  U_VS_NOMCOM: "Nombre Comercial",
  U_TQC_TPSN: "Tipo SN (Segmento)",
  U_VS_MAIL_SEC: "Correo Secundario",
  Phone1: "Teléfono Fijo",
  Phone2: "Teléfono Secundario",
  Cellular: "Teléfono Móvil / Celular",
  EmailAddress: "Correo Principal",
  ContactPerson: "Contacto Principal",
  Notes: "Observaciones Comerciales",
  AddressName: "Nombre de Dirección",
  AddressType: "Tipo de Dirección",
  Street: "Dirección",
  Block: "Referencia / Urbanización",
  City: "Provincia",
  County: "Distrito",
  State: "Departamento",
  ZipCode: "Ubigeo / GLN",
  Country: "País",
  Name: "Nombre Completo",
  Position: "Cargo / Posición",
  MobilePhone: "Celular",
  E_Mail: "Correo Electrónico",
  Active: "Estado en SAP",
  Frozen: "Estado del Cliente",
};

const HEADER_DIFF_FIELDS = [
  "CardName",
  "CardForeignName",
  "U_VS_NOMCOM",
  "U_TQC_TPSN",
  "U_VS_MAIL_SEC",
  "Phone1",
  "Phone2",
  "Cellular",
  "EmailAddress",
  "ContactPerson",
  "Notes",
];

const ADDRESS_DIFF_FIELDS = [
  "AddressName",
  "AddressType",
  "Street",
  "Block",
  "City",
  "County",
  "State",
  "ZipCode",
  "Country",
];

const CONTACT_DIFF_FIELDS = [
  "Name",
  "Position",
  "MobilePhone",
  "Phone1",
  "E_Mail",
];

const REQUEST_TYPE_META = {
  UPDATE_CLIENT: {
    label: "Actualización de Cliente",
    shortLabel: "Datos Cliente",
    colorScheme: "blue",
  },
  UPDATE_CONTACT: {
    label: "Edición de Contacto",
    shortLabel: "Editar Contacto",
    colorScheme: "teal",
  },
  ADD_CONTACT: {
    label: "Nuevo Contacto",
    shortLabel: "Nuevo Contacto",
    colorScheme: "green",
  },
  DEACTIVATE_CONTACT: {
    label: "Desactivación de Contacto",
    shortLabel: "Desactivar Contacto",
    colorScheme: "orange",
  },
  DELETE_CONTACT: {
    label: "Eliminación de Contacto",
    shortLabel: "Eliminar Contacto",
    colorScheme: "red",
  },
  FREEZE_CLIENT: {
    label: "Inactivación / Congelación",
    shortLabel: "Inactivar Cliente",
    colorScheme: "red",
  },
  REACTIVATE_CLIENT: {
    label: "Reactivación de Cliente",
    shortLabel: "Reactivar Cliente",
    colorScheme: "emerald",
  },
};

const REQUEST_STATUS_META = {
  PENDIENTE: {
    label: "Pendiente de Aprobación",
    shortLabel: "Pendiente",
    colorScheme: "orange",
  },
  APROBADO: {
    label: "Aprobado y Sincronizado",
    shortLabel: "Aprobado",
    colorScheme: "green",
  },
  RECHAZADO: {
    label: "Rechazado",
    shortLabel: "Rechazado",
    colorScheme: "red",
  },
  ERROR_SAP: {
    label: "Error al Sincronizar SAP",
    shortLabel: "Error SAP",
    colorScheme: "purple",
  },
};

function normalizeText(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function formatAddressTypeDisplay(val) {
  const norm = normalizeText(val);
  if (norm === "bo_BillTo") return "Fiscal (Facturación)";
  if (norm === "bo_ShipTo") return "Entrega (Despacho)";
  return norm;
}

/**
 * Calcula los cambios de cabecera del Socio de Negocio respecto al perfil actual en SAP.
 */
export function computeClientHeaderDiff(originalProfile = {}, formValues = {}) {
  const source = originalProfile && typeof originalProfile === "object" ? originalProfile : {};
  const next = formValues && typeof formValues === "object" ? formValues : {};

  const headerChanges = {};
  const diffItems = [];

  for (const field of HEADER_DIFF_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(next, field)) continue;
    const before = normalizeText(source[field]);
    const after = normalizeText(next[field]);
    if (before !== after) {
      headerChanges[field] = after;
      diffItems.push({
        field,
        label: CLIENT_FIELD_LABELS[field] || field,
        before,
        after,
      });
    }
  }

  return {
    hasChanges: diffItems.length > 0,
    headerChanges,
    diffItems,
  };
}

/**
 * Calcula los cambios sobre una dirección (BPAddresses), soportando edición por RowNum
 * o alta de nueva dirección (isNew: true).
 */
export function computeAddressDiff(originalAddress = null, editedAddress = {}) {
  const edited = editedAddress && typeof editedAddress === "object" ? editedAddress : {};
  const isNew = !originalAddress || Boolean(edited.isNew);
  const diffItems = [];

  const addressPayload = {
    AddressName: normalizeText(edited.AddressName || (isNew ? "ALMACEN" : originalAddress?.AddressName)),
    AddressType: normalizeText(edited.AddressType || (isNew ? "bo_ShipTo" : originalAddress?.AddressType || "bo_ShipTo")),
    Street: normalizeText(edited.Street),
    Block: normalizeText(edited.Block),
    City: normalizeText(edited.City),
    County: normalizeText(edited.County),
    State: normalizeText(edited.State),
    ZipCode: normalizeText(edited.ZipCode),
    Country: normalizeText(edited.Country || originalAddress?.Country || "PE"),
  };

  if (isNew) {
    addressPayload.isNew = true;
    for (const field of ADDRESS_DIFF_FIELDS) {
      const after = addressPayload[field];
      if (!after) continue;
      if (field === "Country" && after === "PE" && !normalizeText(edited.Street)) continue;
      diffItems.push({
        field: `address.${field}`,
        label: `Nueva Dirección · ${CLIENT_FIELD_LABELS[field] || field}`,
        before: "",
        after: field === "AddressType" ? formatAddressTypeDisplay(after) : after,
      });
    }
    const changed = Boolean(addressPayload.Street);
    return { changed, addressPayload, diffItems: changed ? diffItems : [] };
  }

  if (originalAddress.RowNum !== undefined && originalAddress.RowNum !== null) {
    addressPayload.RowNum = Number(originalAddress.RowNum);
  }

  const addrTag = normalizeText(originalAddress.AddressName || addressPayload.AddressName || "Dirección");
  for (const field of ADDRESS_DIFF_FIELDS) {
    const before = normalizeText(originalAddress[field]);
    const after = addressPayload[field];
    if (before !== after) {
      diffItems.push({
        field: `address.${field}`,
        label: `Dirección (${addrTag}) · ${CLIENT_FIELD_LABELS[field] || field}`,
        before: field === "AddressType" ? formatAddressTypeDisplay(before) : before,
        after: field === "AddressType" ? formatAddressTypeDisplay(after) : after,
      });
    }
  }

  return {
    changed: diffItems.length > 0,
    addressPayload,
    diffItems,
  };
}

/**
 * Calcula los cambios de una Persona de Contacto (ContactEmployees), preservando
 * InternalCode cuando se edita un contacto existente.
 */
export function computeContactDiff(originalContact = null, editedContact = {}) {
  const edited = editedContact && typeof editedContact === "object" ? editedContact : {};
  const isNew = !originalContact;
  const diffItems = [];

  const contactPayload = {
    Name: normalizeText(edited.Name),
    Position: normalizeText(edited.Position),
    MobilePhone: normalizeText(edited.MobilePhone),
    Phone1: normalizeText(edited.Phone1),
    E_Mail: normalizeText(edited.E_Mail),
  };

  if (!isNew && originalContact.InternalCode !== undefined && originalContact.InternalCode !== null) {
    contactPayload.InternalCode = Number(originalContact.InternalCode);
  }

  const wasInactive = !isNew && String(originalContact.Active || "").toUpperCase() === "TNO";
  if (wasInactive) {
    contactPayload.Active = "tYES";
    diffItems.push({
      field: "Active",
      label: "Estado del Contacto",
      before: "Inactivo",
      after: "Activo",
    });
  }

  for (const field of CONTACT_DIFF_FIELDS) {
    const before = isNew ? "" : normalizeText(originalContact[field]);
    const after = contactPayload[field];
    if (before !== after) {
      diffItems.push({
        field,
        label: CLIENT_FIELD_LABELS[field] || field,
        before,
        after,
      });
    }
  }

  return {
    changed: wasInactive || diffItems.length > 0,
    contactPayload,
    diffItems,
  };
}

export function formatRequestTypeLabel(requestType) {
  const key = normalizeText(requestType).toUpperCase();
  return REQUEST_TYPE_META[key]?.label || key || "Solicitud de Cambio";
}

export function getRequestTypeMeta(requestType) {
  const key = normalizeText(requestType).toUpperCase();
  return (
    REQUEST_TYPE_META[key] || {
      label: key || "Solicitud de Cambio",
      shortLabel: key || "Cambio",
      colorScheme: "gray",
    }
  );
}

export function getRequestStatusMeta(status) {
  const key = normalizeText(status).toUpperCase();
  return (
    REQUEST_STATUS_META[key] || {
      label: key || "Desconocido",
      shortLabel: key || "Desconocido",
      colorScheme: "gray",
    }
  );
}

/**
 * Genera filas uniformes { field, label, before, after } para visualizar cualquier
 * solicitud de cambio en el historial del cliente o en la bandeja de aprobaciones.
 */
export function extractRequestDiffRows(request = {}) {
  if (!request || typeof request !== "object") return [];

  if (Array.isArray(request.diffSummary) && request.diffSummary.length > 0) {
    return request.diffSummary.map((item, idx) => ({
      field: item.field || `field_${idx}`,
      label: item.label || CLIENT_FIELD_LABELS[item.field] || item.field || "Campo",
      before: normalizeText(item.before),
      after: normalizeText(item.after),
    }));
  }

  const type = normalizeText(request.requestType).toUpperCase();
  const rawSnapshot = request.beforeSnapshot || request.currentSnapshot;
  const snapshot = rawSnapshot && typeof rawSnapshot === "object"
    ? rawSnapshot
    : {};
  const proposed = request.proposedChanges && typeof request.proposedChanges === "object"
    ? request.proposedChanges
    : {};

  const rows = [];

  if (type === "UPDATE_CLIENT") {
    const header = proposed.header && typeof proposed.header === "object" ? proposed.header : {};
    for (const [field, nextVal] of Object.entries(header)) {
      rows.push({
        field,
        label: CLIENT_FIELD_LABELS[field] || field,
        before: normalizeText(snapshot[field]),
        after: normalizeText(nextVal),
      });
    }

    const addresses = Array.isArray(proposed.addresses) ? proposed.addresses : [];
    const snapAddresses = Array.isArray(snapshot.BPAddresses) ? snapshot.BPAddresses : [];
    for (const addr of addresses) {
      const match = !addr?.isNew
        ? snapAddresses.find(
            (s) =>
              (addr?.RowNum !== undefined && Number(s.RowNum) === Number(addr.RowNum)) ||
              (addr?.AddressName && s.AddressName === addr.AddressName && s.AddressType === addr.AddressType)
          )
        : null;
      const addrDiff = computeAddressDiff(match || null, addr);
      rows.push(...addrDiff.diffItems);
    }
    return rows;
  }

  if (type === "ADD_CONTACT") {
    const contact = proposed.contact && typeof proposed.contact === "object" ? proposed.contact : {};
    return computeContactDiff(null, contact).diffItems;
  }

  if (type === "UPDATE_CONTACT") {
    const contact = proposed.contact && typeof proposed.contact === "object" ? proposed.contact : {};
    const snapContacts = Array.isArray(snapshot.ContactEmployees) ? snapshot.ContactEmployees : [];
    const match =
      snapshot.contact ||
      snapContacts.find(
        (c) => contact.InternalCode !== undefined && Number(c.InternalCode) === Number(contact.InternalCode)
      ) ||
      {};
    return computeContactDiff(match, contact).diffItems;
  }

  if (type === "DEACTIVATE_CONTACT") {
    const contact = proposed.contact && typeof proposed.contact === "object" ? proposed.contact : {};
    return [
      {
        field: "Contact.Active",
        label: `Contacto (${normalizeText(contact.Name || `#${contact.InternalCode ?? ""}`)})`,
        before: "Activo (tYES)",
        after: "Inactivo (tNO)",
      },
    ];
  }

  if (type === "DELETE_CONTACT") {
    const contact = proposed.contact && typeof proposed.contact === "object" ? proposed.contact : {};
    return [
      {
        field: "Contact.Delete",
        label: `Contacto (${normalizeText(contact.Name || `#${contact.InternalCode ?? ""}`)})`,
        before: "Registrado en SAP",
        after: "Eliminado permanentemente de SAP",
      },
    ];
  }

  if (type === "FREEZE_CLIENT") {
    return [
      {
        field: "Frozen",
        label: CLIENT_FIELD_LABELS.Frozen,
        before: "Activo en SAP",
        after: "Inactivo / Congelado (Frozen: tYES)",
      },
    ];
  }

  if (type === "REACTIVATE_CLIENT") {
    return [
      {
        field: "Frozen",
        label: CLIENT_FIELD_LABELS.Frozen,
        before: "Inactivo / Congelado",
        after: "Activo en SAP (Valid: tYES)",
      },
    ];
  }

  return rows;
}

/**
 * Fusiona un perfil SAP recién sincronizado dentro del objeto `client` en memoria
 * (useQuoteStore) preservando propiedades auxiliares (crédito, saldos, flags locales).
 */
export function mergeUpdatedSapProfileIntoClient(currentClient, sapProfile) {
  if (!sapProfile || typeof sapProfile !== "object") {
    return currentClient || null;
  }

  const base = currentClient && typeof currentClient === "object" ? currentClient : {};
  const baseRaw = base.raw && typeof base.raw === "object" ? base.raw : {};

  const nextAddresses = Array.isArray(sapProfile.BPAddresses)
    ? sapProfile.BPAddresses
    : (base.BPAddresses || baseRaw.BPAddresses || []);

  const nextContacts = Array.isArray(sapProfile.ContactEmployees)
    ? sapProfile.ContactEmployees
    : (base.ContactEmployees || baseRaw.ContactEmployees || []);

  const fiscalAddr =
    nextAddresses.find((a) => a?.AddressType === "bo_BillTo") ||
    nextAddresses[0] ||
    null;

  const resolvedAddress =
    normalizeText(sapProfile.Address) ||
    normalizeText(fiscalAddr?.Street) ||
    normalizeText(base.Address);

  const geoParts = [
    resolvedAddress,
    normalizeText(fiscalAddr?.County || sapProfile.County),
    normalizeText(fiscalAddr?.City || sapProfile.City),
  ].filter(Boolean);
  const resolvedFullAddress =
    geoParts.length > 0 ? geoParts.join(" - ") : (base.fullAddress || resolvedAddress);

  const resolvedCardCode = normalizeText(sapProfile.CardCode || base.CardCode || base.cardCode);
  const resolvedCardName = normalizeText(sapProfile.CardName || base.CardName || base.cardName);
  const resolvedTaxId = normalizeText(
    sapProfile.FederalTaxID || base.FederalTaxID || base.LicTradNum || base.clientRuc
  );

  const mergedRaw = {
    ...baseRaw,
    ...sapProfile,
    CardCode: resolvedCardCode,
    CardName: resolvedCardName,
    Address: resolvedAddress,
    BPAddresses: nextAddresses,
    ContactEmployees: nextContacts,
  };

  return {
    ...base,
    CardCode: resolvedCardCode,
    cardCode: resolvedCardCode,
    CardName: resolvedCardName,
    cardName: resolvedCardName,
    clientName: resolvedCardName,
    name: resolvedCardName,
    CardForeignName: sapProfile.CardForeignName ?? base.CardForeignName ?? "",
    U_VS_NOMCOM: sapProfile.U_VS_NOMCOM ?? base.U_VS_NOMCOM ?? "",
    U_TQC_TPSN: sapProfile.U_TQC_TPSN ?? base.U_TQC_TPSN ?? "",
    U_VS_MAIL_SEC: sapProfile.U_VS_MAIL_SEC ?? base.U_VS_MAIL_SEC ?? "",
    FederalTaxID: resolvedTaxId || base.FederalTaxID,
    LicTradNum: resolvedTaxId || base.LicTradNum,
    clientRuc: resolvedTaxId || base.clientRuc,
    Phone1: sapProfile.Phone1 ?? base.Phone1 ?? "",
    Phone2: sapProfile.Phone2 ?? base.Phone2 ?? "",
    Cellular: sapProfile.Cellular ?? base.Cellular ?? "",
    EmailAddress: sapProfile.EmailAddress ?? base.EmailAddress ?? "",
    ContactPerson: sapProfile.ContactPerson ?? base.ContactPerson ?? "",
    Address: resolvedAddress,
    MailAddress: sapProfile.MailAddress ?? base.MailAddress ?? resolvedAddress,
    fullAddress: resolvedFullAddress,
    Notes: sapProfile.Notes ?? base.Notes ?? "",
    Valid: sapProfile.Valid ?? base.Valid,
    Frozen: sapProfile.Frozen ?? base.Frozen,
    BPAddresses: nextAddresses,
    ContactEmployees: nextContacts,
    raw: mergedRaw,
  };
}
