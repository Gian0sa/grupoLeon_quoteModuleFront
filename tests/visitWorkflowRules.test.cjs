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

test("InAppCameraModal nunca dispara cámara nativa automática y HTML/SW usan v20 sin esperar load", () => {
  const cameraModalSrc = fs.readFileSync(
    path.join(root, "src/features/checkinout/components/InAppCameraModal.jsx"),
    "utf8"
  );
  const uploadCardSrc = fs.readFileSync(
    path.join(root, "src/features/checkinout/components/ImageUploadCard.jsx"),
    "utf8"
  );
  const visitPageSrc = fs.readFileSync(
    path.join(root, "src/features/checkinout/pages/VisitLogPage.jsx"),
    "utf8"
  );
  const indexHtmlSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const swSrc = fs.readFileSync(path.join(root, "public/sw.js"), "utf8");

  // Solo el clic explícito en "Usar cámara del celular" (USER_SELECTED_NATIVE) puede invocar onFallbackRef
  assert.match(cameraModalSrc, /reason:\s*"USER_SELECTED_NATIVE"/);
  assert.match(cameraModalSrc, /Usar cámara del celular/);
  assert.match(cameraModalSrc, /autoFallbackDisabled/);
  const fallbackInvocations = cameraModalSrc.match(/onFallbackRef\.current\?\.\(\)/g) || [];
  assert.equal(fallbackInvocations.length, 1);

  // ImageUploadCard abre InAppCameraModal cuando recibe onDirectImage y VisitLogPage siempre lo pasa
  assert.match(uploadCardSrc, /typeof onDirectImage === "function"/);
  assert.match(visitPageSrc, /onDirectImage=\{setDirectImage\}/);

  // Registro inmediato de SW v20, guardas offline y protección CAMERA_PENDING_KEY
  assert.match(indexHtmlSrc, /autopartes-pwa-v20-/);
  assert.match(swSrc, /autopartes-pwa-v20-__SW_BUILD_VERSION__/);
  assert.doesNotMatch(indexHtmlSrc, /window\.addEventListener\('load'[\s\S]*navigator\.serviceWorker\.register/);
  assert.match(indexHtmlSrc, /isProdHtml && navigator\.onLine !== false && typeof caches !== 'undefined'/);

  const updaterSrc = fs.readFileSync(path.join(root, "src/hooks/useAppUpdater.js"), "utf8");
  assert.match(updaterSrc, /isPendingOnly = hasCameraPending \|\| \(isProtected && !allowReloadWithDraft\)/);
});

test("Service Worker v20 ejecuta fast-path offline al navegar y conserva keepCache en PURGE_ALL_CACHE", async () => {
  const swSource = fs
    .readFileSync(path.join(root, "public/sw.js"), "utf8")
    .replace(/__SW_BUILD_VERSION__/g, "999999");

  const listeners = new Map();
  const storedCaches = new Map([
    ["autopartes-pwa-v16-111", new Map([["/visitLog", { body: "OLD" }]])],
    ["autopartes-pwa-v20-999999", new Map([["/index.html", { body: "NEW_V20_SHELL" }]])],
  ]);

  let fetchCalls = 0;
  const mockSelf = {
    location: { origin: "https://pruebas.autopartes.pe" },
    navigator: { onLine: false },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    skipWaiting() {},
    clients: { claim() {} },
  };
  mockSelf.self = mockSelf;

  const mockCaches = {
    async keys() {
      return Array.from(storedCaches.keys());
    },
    async delete(key) {
      return storedCaches.delete(key);
    },
    async match(key) {
      for (const cache of storedCaches.values()) {
        if (cache.has(key)) return cache.get(key);
      }
      return undefined;
    },
    async open(name) {
      if (!storedCaches.has(name)) storedCaches.set(name, new Map());
      const bucket = storedCaches.get(name);
      return {
        async put(k, v) {
          bucket.set(k, v);
        },
        async keys() {
          return Array.from(bucket.keys());
        },
      };
    },
  };

  vm.runInNewContext(swSource, {
    self: mockSelf,
    caches: mockCaches,
    URL,
    Response: class {
      constructor(body, init = {}) {
        this.body = body;
        this.status = init.status || 200;
      }
    },
    fetch() {
      fetchCalls += 1;
      return Promise.reject(new Error("NETWORK_DOWN"));
    },
    console,
    setTimeout,
    clearTimeout,
  });

  // 1) Offline navigate debe responder con /index.html sin invocar fetch ni demoras de reintento
  let responsePromise = null;
  listeners.get("fetch")({
    request: {
      method: "GET",
      mode: "navigate",
      url: "https://pruebas.autopartes.pe/visitLog",
    },
    respondWith(p) {
      responsePromise = p;
    },
  });
  const navRes = await responsePromise;
  assert.equal(fetchCalls, 0);
  assert.equal(navRes.body, "NEW_V20_SHELL");

  // 2) PURGE_ALL_CACHE con keepCache elimina v16 pero preserva autopartes-pwa-v20-999999
  let waitPromise = null;
  listeners.get("message")({
    data: { type: "PURGE_ALL_CACHE", keepCache: "autopartes-pwa-v20-999999" },
    waitUntil(p) {
      waitPromise = p;
    },
  });
  await waitPromise;
  assert.equal(storedCaches.has("autopartes-pwa-v16-111"), false);
  assert.equal(storedCaches.has("autopartes-pwa-v20-999999"), true);
});

test("index.html transformado por Vite Build activa pre-boot gate y registra /sw.js?v=<buildTime>", () => {
  const rawHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const buildId = "1797969999999";
  const builtHtml = rawHtml.replace(/__HTML_BUILD_TIME__/g, buildId);
  const inlineScripts = [...builtHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(inlineScripts.length, 3);

  const metaEl = { getAttribute: (name) => (name === "content" ? buildId : null) };
  const loaderEl = { style: {}, parentNode: { removeChild() {} } };
  const textEl = { textContent: "" };
  const versionFetchUrls = [];
  const registeredSw = [];

  const mockWindow = {
    location: { href: "https://pruebas.autopartes.pe/visitLog", replace() {}, reload() {} },
    history: { replaceState() {} },
    addEventListener() {},
    dispatchEvent() {},
  };
  mockWindow.window = mockWindow;

  const mockDocument = {
    visibilityState: "visible",
    getElementById: (id) =>
      id === "autopartes-boot-loader" ? loaderEl : id === "autopartes-boot-text" ? textEl : null,
    querySelector: (sel) => (sel === 'meta[name="app-build-time"]' ? metaEl : null),
    addEventListener() {},
  };

  const mockNavigator = {
    onLine: true,
    serviceWorker: {
      controller: null,
      addEventListener() {},
      getRegistrations: async () => [],
      register: async (url, opts) => {
        registeredSw.push({ url, opts });
        return { waiting: null, addEventListener() {}, update: async () => {} };
      },
    },
  };

  const sandbox = {
    window: mockWindow,
    document: mockDocument,
    navigator: mockNavigator,
    sessionStorage: createStorage(),
    localStorage: createStorage(),
    caches: { keys: async () => [], delete: async () => true },
    URL,
    CustomEvent: function CustomEvent(type, init) {
      this.type = type;
      this.detail = init?.detail;
    },
    Event: function Event(type) {
      this.type = type;
    },
    fetch: async (url) => {
      versionFetchUrls.push(url);
      return { ok: true, json: async () => ({ buildTime: buildId }) };
    },
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
  };

  // Ejecutar bloque 1 (pre-boot gate) y bloque 3 (SW registration)
  vm.runInNewContext(inlineScripts[0], sandbox);
  vm.runInNewContext(inlineScripts[2], sandbox);

  assert.equal(versionFetchUrls.length, 1);
  assert.match(versionFetchUrls[0], /^\/version\.json\?t=\d+$/);
  assert.equal(registeredSw.length, 1);
  assert.equal(registeredSw[0].url, `/sw.js?v=${buildId}`);
  assert.equal(registeredSw[0].opts.updateViaCache, "none");
});
