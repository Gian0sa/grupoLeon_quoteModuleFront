const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const moduleApi = require("node:module");
const { pathToFileURL } = require("node:url");

const diffUtilUrl = pathToFileURL(
  path.resolve(__dirname, "../src/features/clients/utils/clientUpdateDiff.js")
).href;

const permissionsUrl = pathToFileURL(
  path.resolve(__dirname, "../src/shared/utils/permissions.js")
).href;

test("computeClientHeaderDiff detects only modified fields and normalizes whitespace", async () => {
  const { computeClientHeaderDiff, CLIENT_FIELD_LABELS } = await import(diffUtilUrl);

  const original = {
    CardCode: "CL20604174563",
    CardName: "DISTRIBUIDORA LEON S.A.C.",
    CardForeignName: "DIST LEON",
    Phone1: "01-4450000",
    Phone2: "",
    Cellular: "999888777",
    EmailAddress: "ventas@leon.com.pe",
    ContactPerson: "CARLOS PEREZ",
    Notes: "Cliente VIP",
  };

  const formValues = {
    CardName: "DISTRIBUIDORA LEON S.A.C.  ", // solo espacios extra -> no cambió
    CardForeignName: "DIST LEON",
    Phone1: "01-4450000",
    Phone2: "01-4450099", // cambió
    Cellular: "987654321", // cambió
    EmailAddress: "facturacion@leon.com.pe", // cambió
    ContactPerson: "CARLOS PEREZ",
    Notes: "Cliente VIP - Enviar factura electrónica", // cambió
  };

  const result = computeClientHeaderDiff(original, formValues);
  assert.equal(result.hasChanges, true);
  assert.deepEqual(result.headerChanges, {
    Phone2: "01-4450099",
    Cellular: "987654321",
    EmailAddress: "facturacion@leon.com.pe",
    Notes: "Cliente VIP - Enviar factura electrónica",
  });
  assert.equal(result.diffItems.length, 4);
  assert.equal(result.diffItems[0].field, "Phone2");
  assert.equal(result.diffItems[0].label, CLIENT_FIELD_LABELS.Phone2);
  assert.equal(result.diffItems[0].before, "");
  assert.equal(result.diffItems[0].after, "01-4450099");

  // Sin cambios
  const noChange = computeClientHeaderDiff(original, {
    Phone1: "01-4450000",
    Cellular: "999888777",
  });
  assert.equal(noChange.hasChanges, false);
  assert.deepEqual(noChange.headerChanges, {});
  assert.deepEqual(noChange.diffItems, []);
});

test("computeAddressDiff handles editing existing address with RowNum and creating a new delivery address", async () => {
  const { computeAddressDiff } = await import(diffUtilUrl);

  const originalAddr = {
    RowNum: 0,
    AddressName: "FISCAL",
    AddressType: "bo_BillTo",
    Street: "AV. INDUSTRIAL 100",
    Block: "MZ A",
    County: "ATE",
    City: "LIMA",
    State: "15",
    ZipCode: "15001",
    Country: "PE",
  };

  const editedAddr = {
    ...originalAddr,
    Street: "AV. INDUSTRIAL 250",
    County: "SANTA ANITA",
  };

  const editResult = computeAddressDiff(originalAddr, editedAddr);
  assert.equal(editResult.changed, true);
  assert.equal(editResult.addressPayload.RowNum, 0);
  assert.equal(editResult.addressPayload.Street, "AV. INDUSTRIAL 250");
  assert.equal(editResult.addressPayload.County, "SANTA ANITA");
  assert.equal(editResult.diffItems.length, 2);

  // Nueva dirección
  const newAddrResult = computeAddressDiff(null, {
    AddressName: "ALMACEN_NORTE",
    AddressType: "bo_ShipTo",
    Street: "AV. PANAMERICANA NORTE KM 18",
    County: "LOS OLIVOS",
    City: "LIMA",
    State: "15",
    ZipCode: "15301",
    Country: "PE",
    isNew: true,
  });
  assert.equal(newAddrResult.changed, true);
  assert.equal(newAddrResult.addressPayload.isNew, true);
  assert.equal(newAddrResult.addressPayload.AddressName, "ALMACEN_NORTE");
  assert.ok(newAddrResult.diffItems.some((d) => d.field === "address.Street" && d.before === ""));

  // Nueva dirección sin calle no marca cambio
  const emptyNew = computeAddressDiff(null, { AddressName: "ALMACEN", Street: "" });
  assert.equal(emptyNew.changed, false);
  assert.deepEqual(emptyNew.diffItems, []);
});

test("computeContactDiff preserves InternalCode on update and produces diff for new contact", async () => {
  const { computeContactDiff } = await import(diffUtilUrl);

  const existingContact = {
    InternalCode: 42,
    Name: "MARIA LOPEZ",
    Position: "ASISTENTE",
    MobilePhone: "999111222",
    Phone1: "01-3334444",
    E_Mail: "maria@cliente.pe",
    Active: "tYES",
  };

  const editDiff = computeContactDiff(existingContact, {
    Name: "MARIA LOPEZ",
    Position: "JEFA DE COMPRAS",
    MobilePhone: "999777888",
    Phone1: "01-3334444",
    E_Mail: "maria.lopez@cliente.pe",
  });

  assert.equal(editDiff.changed, true);
  assert.equal(editDiff.contactPayload.InternalCode, 42);
  assert.equal(editDiff.contactPayload.Position, "JEFA DE COMPRAS");
  assert.equal(editDiff.diffItems.length, 3);

  const addDiff = computeContactDiff(null, {
    Name: "KEVIN MORI",
    Position: "LOGISTICA",
    MobilePhone: "905468311",
    Phone1: "",
    E_Mail: "kmori@cliente.pe",
  });
  assert.equal(addDiff.changed, true);
  assert.equal(addDiff.contactPayload.InternalCode, undefined);
  assert.equal(addDiff.diffItems.length, 4);

  // Contacto con InternalCode: 0 e inactivo (Active: "tNO") -> reactivación explícita sin cambiar texto
  const inactiveZeroContact = {
    InternalCode: 0,
    Name: "CONTACTO CERO",
    Position: "GERENTE",
    MobilePhone: "999000111",
    Phone1: "01-2223333",
    E_Mail: "cero@cliente.pe",
    Active: "tNO",
  };
  const reactivateDiff = computeContactDiff(inactiveZeroContact, {
    Name: "CONTACTO CERO",
    Position: "GERENTE",
    MobilePhone: "999000111",
    Phone1: "01-2223333",
    E_Mail: "cero@cliente.pe",
  });
  assert.equal(reactivateDiff.changed, true);
  assert.equal(reactivateDiff.contactPayload.InternalCode, 0);
  assert.equal(reactivateDiff.contactPayload.Active, "tYES");
  assert.equal(reactivateDiff.diffItems.length, 1);
  assert.deepEqual(reactivateDiff.diffItems[0], {
    field: "Active",
    label: "Estado del Contacto",
    before: "Inactivo",
    after: "Activo",
  });
});

test("formatRequestTypeLabel, getRequestStatusMeta and extractRequestDiffRows return structured metadata", async () => {
  const {
    formatRequestTypeLabel,
    getRequestStatusMeta,
    extractRequestDiffRows,
  } = await import(diffUtilUrl);

  assert.equal(formatRequestTypeLabel("UPDATE_CLIENT"), "Actualización de Cliente");
  assert.equal(formatRequestTypeLabel("DEACTIVATE_CONTACT"), "Desactivación de Contacto");
  assert.equal(formatRequestTypeLabel("FREEZE_CLIENT"), "Inactivación / Congelación");

  assert.equal(getRequestStatusMeta("PENDIENTE").colorScheme, "orange");
  assert.equal(getRequestStatusMeta("APROBADO").colorScheme, "green");
  assert.equal(getRequestStatusMeta("RECHAZADO").colorScheme, "red");
  assert.equal(getRequestStatusMeta("ERROR_SAP").colorScheme, "purple");

  const rows = extractRequestDiffRows({
    requestType: "UPDATE_CLIENT",
    currentSnapshot: { Phone1: "01-1111111", EmailAddress: "old@test.pe" },
    proposedChanges: { header: { Phone1: "01-2222222", EmailAddress: "new@test.pe" } },
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].before, "01-1111111");
  assert.equal(rows[0].after, "01-2222222");

  // Soporte explícito para beforeSnapshot (persistido por el backend)
  const rowsFromBeforeSnapshot = extractRequestDiffRows({
    requestType: "UPDATE_CLIENT",
    beforeSnapshot: { Cellular: "911111111", Notes: "Antes" },
    proposedChanges: { header: { Cellular: "922222222", Notes: "Después" } },
  });
  assert.equal(rowsFromBeforeSnapshot.length, 2);
  assert.equal(rowsFromBeforeSnapshot[0].before, "911111111");
  assert.equal(rowsFromBeforeSnapshot[0].after, "922222222");
  assert.equal(rowsFromBeforeSnapshot[1].before, "Antes");
  assert.equal(rowsFromBeforeSnapshot[1].after, "Después");

  // DEACTIVATE_CONTACT con InternalCode: 0 sin Name
  const deactivateZeroRows = extractRequestDiffRows({
    requestType: "DEACTIVATE_CONTACT",
    proposedChanges: { contact: { InternalCode: 0 } },
  });
  assert.equal(deactivateZeroRows.length, 1);
  assert.equal(deactivateZeroRows[0].label, "Contacto (#0)");

  const freezeRows = extractRequestDiffRows({ requestType: "FREEZE_CLIENT" });
  assert.equal(freezeRows.length, 1);
  assert.ok(freezeRows[0].after.includes("Frozen: tYES"));
});

test("mergeUpdatedSapProfileIntoClient updates SAP fields & raw without losing auxiliary credit data or mutating original", async () => {
  const { mergeUpdatedSapProfileIntoClient } = await import(diffUtilUrl);

  const currentClient = {
    CardCode: "CL20604174563",
    CardName: "NOMBRE ANTERIOR S.A.C.",
    Phone1: "01-1000000",
    Cellular: "900000000",
    EmailAddress: "antes@empresa.pe",
    U_TQC_LMCRED: 35000,
    CreditLimit: 35000,
    creditLimit: 35000,
    MaxCommitment: 120000,
    CurrentAccountBalance: 4500.25,
    creditChecked: true,
    raw: {
      CardCode: "CL20604174563",
      CardName: "NOMBRE ANTERIOR S.A.C.",
      U_TQC_LMCRED: 35000,
      ContactEmployees: [{ InternalCode: 1, Name: "CONTACTO VIEJO", Active: "tYES" }],
    },
  };

  const updatedSapProfile = {
    CardCode: "CL20604174563",
    CardName: "NOMBRE NUEVO S.A.C.",
    Phone1: "01-9999999",
    Cellular: "988777666",
    EmailAddress: "despues@empresa.pe",
    ContactPerson: "ANA TORRES",
    Address: "AV. NUEVA 500",
    BPAddresses: [
      {
        RowNum: 0,
        AddressName: "FISCAL",
        AddressType: "bo_BillTo",
        Street: "AV. NUEVA 500",
        County: "MIRAFLORES",
        City: "LIMA",
        State: "15",
      },
    ],
    ContactEmployees: [
      { InternalCode: 1, Name: "CONTACTO VIEJO", Active: "tNO" },
      { InternalCode: 2, Name: "ANA TORRES", MobilePhone: "988777666", Active: "tYES" },
    ],
  };

  const merged = mergeUpdatedSapProfileIntoClient(currentClient, updatedSapProfile);

  // Original no mutado
  assert.equal(currentClient.CardName, "NOMBRE ANTERIOR S.A.C.");
  assert.equal(currentClient.raw.ContactEmployees.length, 1);

  // Datos SAP actualizados
  assert.equal(merged.CardName, "NOMBRE NUEVO S.A.C.");
  assert.equal(merged.clientName, "NOMBRE NUEVO S.A.C.");
  assert.equal(merged.Phone1, "01-9999999");
  assert.equal(merged.Cellular, "988777666");
  assert.equal(merged.EmailAddress, "despues@empresa.pe");
  assert.equal(merged.Address, "AV. NUEVA 500");
  assert.equal(merged.fullAddress, "AV. NUEVA 500 - MIRAFLORES - LIMA");
  assert.equal(merged.ContactEmployees.length, 2);
  assert.equal(merged.raw.ContactEmployees.length, 2);
  assert.equal(merged.BPAddresses.length, 1);

  // Propiedades auxiliares preservadas
  assert.equal(merged.U_TQC_LMCRED, 35000);
  assert.equal(merged.CreditLimit, 35000);
  assert.equal(merged.MaxCommitment, 120000);
  assert.equal(merged.CurrentAccountBalance, 4500.25);
  assert.equal(merged.creditChecked, true);
});

test("canApproveClientUpdates grants Admin/Gerencia/Facturacion/MasterIDs and denies Vendedor/Asesor/Comercial", async () => {
  if (typeof moduleApi.registerHooks === "function") {
    moduleApi.registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier.includes("useAuthStore")) {
          return {
            shortCircuit: true,
            url: "data:text/javascript,export const useAuthStore = () => ({});",
          };
        }
        return nextResolve(specifier, context);
      },
    });
  }

  const { canApproveClientUpdates, MASTER_ADMIN_IDS } = await import(permissionsUrl);

  // Vendedores / Asesores / Comerciales -> FALSE (incluso si username coincide con un alias admin)
  assert.equal(canApproveClientUpdates({ userId: 99, role: "VENDEDOR", username: "carlos" }), false);
  assert.equal(canApproveClientUpdates({ userId: 101, role: "ASESOR_VENTAS", username: "maria" }), false);
  assert.equal(canApproveClientUpdates({ userId: 103, role: "ASESOR_VENTAS", username: "jorge" }), false);
  assert.equal(canApproveClientUpdates({ userId: 102, role: "COMERCIAL", username: "jorge" }), false);
  assert.equal(canApproveClientUpdates({ userId: 104, role: "LOGISTICA", username: "jorge" }), false);

  // Vendedor con wildcard '*' explícito sí puede (alineado con backend)
  assert.equal(
    canApproveClientUpdates({ userId: 105, role: "VENDEDOR", username: "carlos", endpoints: ["*"] }),
    true
  );

  // MASTER_ADMIN_IDS prevalece incluso con otro rol
  assert.equal(
    canApproveClientUpdates({ userId: MASTER_ADMIN_IDS[0], role: "VENDEDOR", username: "master" }),
    true
  );

  // Facturación SÍ puede aprobar cambios de clientes
  assert.equal(canApproveClientUpdates({ userId: 55, role: "FACTURACION", username: "angela" }), true);
  assert.equal(canApproveClientUpdates({ userId: 56, role: "FACTURACIÓN", username: "celia" }), true);

  // Gerencia / Gerente / Admin / Administrador / Master -> TRUE
  assert.equal(canApproveClientUpdates({ userId: 60, role: "GERENCIA", username: "juan" }), true);
  assert.equal(canApproveClientUpdates({ userId: 61, role: "GERENTE", username: "roberto" }), true);
  assert.equal(canApproveClientUpdates({ userId: 62, role: "ADMIN", username: "soporte" }), true);
  assert.equal(canApproveClientUpdates({ userId: 63, role: "ADMINISTRADOR", username: "operador" }), true);
  assert.equal(canApproveClientUpdates({ userId: 64, role: "MASTER", username: "root" }), true);

  // Permiso explícito PUT:/profile/admin/:userId (case-insensitive) -> TRUE, sin privilegios por username suelto
  assert.equal(
    canApproveClientUpdates({
      userId: 70,
      role: "SUPERVISOR",
      username: "soporte",
      endpoints: ["PUT:/profile/admin/:userId"],
    }),
    true
  );
  assert.equal(
    canApproveClientUpdates({
      userId: 71,
      role: "LOGISTICA",
      username: "almacenero",
      endpoints: ["GET /quotes"],
    }),
    false
  );
});
