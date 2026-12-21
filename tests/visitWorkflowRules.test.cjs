const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { buildSync } = require("esbuild");

const root = path.resolve(__dirname, "..");

function createStorage() {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: (key) => entries.delete(key),
  };
}

function loadModule(relative, globals = {}) {
  const filename = path.join(root, relative);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = buildSync({
    stdin: { contents: source, resolveDir: path.dirname(filename), sourcefile: filename },
    bundle: true,
    format: "cjs",
    platform: "node",
    write: false,
  }).outputFiles[0].text;
  const module = { exports: {} };
  const context = vm.createContext({
    module,
    exports: module.exports,
    require,
    console,
    Date,
    ...globals,
  });
  vm.runInContext(compiled, context);
  return module.exports;
}

test("visitMetadata helpers: propósito, resultado, duración y estado comercial offline", () => {
  const meta = loadModule("src/features/checkinout/utils/visitMetadata.js");

  assert.equal(meta.MIN_VALID_VISIT_SECONDS, 300);
  assert.equal(meta.getVisitPurposeMeta("VENTAS")?.label, "Ventas");
  assert.equal(meta.getVisitPurposeMeta("ambos")?.shortLabel, "Ventas y Cobranzas");
  assert.equal(meta.getVisitPurposeMeta("NO_EXISTE"), null);

  assert.equal(meta.getVisitOutcomeMeta("CONCRETADO_VENTA")?.label, "Concretado con venta");
  assert.equal(meta.getVisitOutcomeMeta("GESTION_COBRANZA")?.shortLabel, "Cobranza");
  assert.equal(meta.getVisitOutcomeMeta("NO_CONCRETADO")?.shortLabel, "Sin venta");
  assert.equal(meta.getVisitOutcomeMeta("PROSPECTO_SIN_FACTURAR")?.shortLabel, "Prospecto");

  assert.equal(meta.isShortVisitDuration(0), true);
  assert.equal(meta.isShortVisitDuration(299), true);
  assert.equal(meta.isShortVisitDuration(300), false);
  assert.equal(meta.isShortVisitDuration(null), false);

  const now = Date.parse("2026-12-21T16:00:00.000Z");
  assert.equal(meta.getElapsedSecondsSince("2026-12-21T15:57:30.000Z", now), 150);
  assert.equal(meta.getElapsedSecondsSince("2026-12-21T16:01:00.000Z", now), 0);

  const prospect = meta.buildLocalProspectStatus();
  assert.equal(prospect.segment, "PROSPECTO");
  assert.equal(prospect.isProspect, true);

  const inactive = meta.buildCommercialStatusFromVisit({
    clientSegment: "INACTIVO_6M",
    lastPurchaseDate: "2026-05-01T12:00:00.000Z",
    daysSinceLastPurchase: 234,
  });
  assert.equal(inactive.segment, "INACTIVO_6M");
  assert.equal(inactive.isInactive6Months, true);
  assert.match(inactive.message, /01\/05\/2026/);

  const active = meta.buildCommercialStatusFromVisit({
    clientSegment: "ACTIVO",
    lastPurchaseDate: "2026-12-10T12:00:00.000Z",
    daysSinceLastPurchase: 11,
  });
  assert.equal(active.segment, "ACTIVO");
  assert.equal(active.isInactive6Months, false);

  assert.equal(meta.buildCommercialStatusFromVisit({ clientSegment: null }), null);
});

test("dateUtils helpers: calculateDurationSeconds, formatDurationCompact, formatLiveTimer", () => {
  const dateUtils = loadModule("src/features/checkinout/utils/dateUtils.js");

  assert.equal(
    dateUtils.calculateDurationSeconds("2026-12-21T15:00:00Z", "2026-12-21T15:04:59Z"),
    299
  );
  assert.equal(
    dateUtils.calculateDurationSeconds("2026-12-21T15:05:00Z", "2026-12-21T15:04:00Z"),
    0
  );
  assert.equal(dateUtils.calculateDurationSeconds(null, "2026-12-21T15:04:00Z"), null);

  assert.equal(dateUtils.formatDurationCompact(42), "42s");
  assert.equal(dateUtils.formatDurationCompact(180), "3m");
  assert.equal(dateUtils.formatDurationCompact(195), "3m 15s");
  assert.equal(dateUtils.formatDurationCompact(3900), "1h 5m");

  assert.equal(dateUtils.formatLiveTimer(0), "00:00");
  assert.equal(dateUtils.formatLiveTimer(299), "04:59");
  assert.equal(dateUtils.formatLiveTimer(3661), "01:01:01");

  assert.equal(
    dateUtils.calculateDuration("2026-12-21T15:00:00Z", "2026-12-21T15:02:30Z"),
    "2m 30s"
  );
  assert.equal(
    dateUtils.calculateDuration("2026-12-21T15:00:00Z", "2026-12-21T17:15:00Z"),
    "2h 15m"
  );
});

test("checkinSession preserva visitPurpose en borrador tras recarga", () => {
  const sessionStorage = createStorage();
  const session = loadModule("src/features/checkinout/utils/checkinSession.js", {
    sessionStorage,
  });

  const owner = session.getCheckinDraftOwner("741.Yordy", "741");
  const saved = session.saveCheckinDraft({
    owner,
    selectedClient: null,
    inputValue: "",
    initialClientData: null,
    comment: "",
    visitPurpose: "COBRANZAS",
  });
  assert.equal(saved, true);

  const restored = session.readCheckinDraft(owner);
  assert.ok(restored);
  assert.equal(restored.visitPurpose, "COBRANZAS");

  session.clearCheckinDraft();
  assert.equal(session.readCheckinDraft(owner), null);
});

test("compatibilidad teléfonos muy antiguos: UUID, AbortController, File fallback y fechas MySQL", () => {
  // Simula navegador/WebView muy antiguo sin crypto.randomUUID, sin crypto.getRandomValues, sin AbortController y sin constructor File
  const legacyDevice = loadModule("src/features/checkinout/utils/deviceUtils.js", {
    crypto: {},
    AbortController: undefined,
    File: undefined,
    sessionStorage: createStorage(),
    setTimeout,
    clearTimeout,
  });

  const uuid1 = legacyDevice.generateSafeUuid();
  const uuid2 = legacyDevice.generateSafeUuid();
  assert.match(uuid1, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.notEqual(uuid1, uuid2);

  const ctrl = legacyDevice.createSafeAbortController();
  assert.equal(ctrl.signal.aborted, false);
  ctrl.abort();
  assert.equal(ctrl.signal.aborted, true);

  const rawBlob = { size: 1024, type: "image/jpeg" };
  const safeFile = legacyDevice.createSafeImageFile(rawBlob, "legacy.jpg", "image/jpeg");
  assert.equal(safeFile.name, "legacy.jpg");

  // Validación estricta de coordenadas (rechaza Null Island, vacíos y fuera de rango)
  assert.equal(legacyDevice.isValidCoordinates(-12.0464, -77.0428), true);
  assert.equal(legacyDevice.isValidCoordinates(0, 0), false);
  assert.equal(legacyDevice.isValidCoordinates(null, -77.04), false);
  assert.equal(legacyDevice.isValidCoordinates("", ""), false);
  assert.equal(legacyDevice.isValidCoordinates(95, -77.04), false);

  // Fechas MySQL con espacio ("YYYY-MM-DD HH:mm:ss") en Safari/WebView antiguo
  const dateUtils = loadModule("src/features/checkinout/utils/dateUtils.js");
  assert.equal(
    dateUtils.calculateDurationSeconds("2026-12-21 15:00:00", "2026-12-21 15:06:00"),
    360
  );

  // Detección de cierre automático y ventana de aviso 7:00 PM - 7:29 PM PET
  const meta = loadModule("src/features/checkinout/utils/visitMetadata.js");
  assert.equal(meta.isAutoClosedVisit({ createdBy: "Sistema (Cierre Automático)" }), true);
  assert.equal(meta.isAutoClosedVisit({ visitOutcome: "CIERRE_AUTOMATICO" }), true);
  assert.equal(meta.getVisitOutcomeMeta("CIERRE_AUTOMATICO")?.colorScheme, "red");
  assert.equal(meta.isApproachingAutoClosePeru(Date.parse("2026-12-21T23:59:00.000Z")), false); // 18:59 PET
  assert.equal(meta.isApproachingAutoClosePeru(Date.parse("2026-12-22T00:15:00.000Z")), true);  // 19:15 PET
  assert.equal(meta.isApproachingAutoClosePeru(Date.parse("2026-12-22T00:30:00.000Z")), false); // 19:30 PET
});

test("GPS getLocation usa vía rápida de caché fresca y corta colgados con hard timeout JS", async () => {
  const sessionStorage = createStorage();
  let calls = 0;

  // Caso 1: GPS funciona -> guarda en caché y segunda llamada dentro de 45s usa fast path sin reconsultar hardware
  const devWithGps = loadModule("src/features/checkinout/utils/deviceUtils.js", {
    window: {},
    sessionStorage,
    setTimeout,
    clearTimeout,
    navigator: {
      geolocation: {
        getCurrentPosition(success) {
          calls += 1;
          success({ coords: { latitude: -12.0464, longitude: -77.0428, accuracy: 25 } });
        },
        watchPosition() { return 1; },
        clearWatch() {},
      },
    },
  });

  const loc1 = await devWithGps.getLocation();
  assert.equal(loc1.latitude, -12.0464);
  assert.equal(calls, 1);

  const loc2 = await devWithGps.getLocation();
  assert.equal(loc2.longitude, -77.0428);
  assert.equal(calls, 1); // Reutilizó caché reciente (< 45s)

  // forceFresh sí consulta nuevamente el hardware (ej. botón "Reintentar GPS")
  await devWithGps.getLocation({ forceFresh: true });
  assert.equal(calls, 2);

  // Caso 2: Navegador sin navigator.geolocation -> GEOLOCATION_NOT_SUPPORTED
  const devNoGeo = loadModule("src/features/checkinout/utils/deviceUtils.js", {
    window: {},
    sessionStorage: createStorage(),
    setTimeout,
    clearTimeout,
    navigator: {},
  });
  await assert.rejects(() => devNoGeo.getLocation(), /GEOLOCATION_NOT_SUPPORTED/);
});
