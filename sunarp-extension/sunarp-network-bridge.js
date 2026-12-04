(() => {
  const installedKey = "__autopartesSunarpJsonBridgeV1";
  if (window[installedKey]) return;
  Object.defineProperty(window, installedKey, { value: true, configurable: false });

  const key = (value) => String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const plateKeys = new Set(["numplaca", "numeroPlaca", "nroPlaca", "placa", "placaactual", "placavigente"].map(key));
  const makeKeys = new Set(["marca", "desmarca", "descripmarca", "descripcionmarca", "nombremarca", "marcavehiculo"].map(key));
  const modelKeys = new Set(["modelo", "desmodelo", "descripmodelo", "descripcionmodelo", "nombremodelo", "modelovehiculo"].map(key));
  const imageKeys = new Set(["imagen", "imagenbase64", "base64imagen", "imagenvehiculo", "imagenconsulta"].map(key));

  function normalizePlate(value) {
    return String(value || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
  }

  function readScalar(value) {
    if (typeof value === "string" || typeof value === "number") return String(value).trim();
    if (!value || typeof value !== "object" || Array.isArray(value)) return "";
    for (const preferred of ["descripcion", "description", "nombre", "name", "valor", "value", "label"]) {
      const child = Object.entries(value).find(([field]) => key(field) === key(preferred))?.[1];
      const text = readScalar(child);
      if (text) return text;
    }
    return "";
  }

  function findField(object, aliases) {
    for (const [field, value] of Object.entries(object || {})) {
      if (!aliases.has(key(field))) continue;
      const text = readScalar(value);
      if (text) return text;
    }
    return "";
  }

  function findPlate(value, depth = 0) {
    if (!value || typeof value !== "object" || depth > 6) return "";
    if (Array.isArray(value)) {
      for (const child of value) {
        const plate = findPlate(child, depth + 1);
        if (plate) return plate;
      }
      return "";
    }
    for (const [field, item] of Object.entries(value)) {
      if (plateKeys.has(key(field))) {
        const plate = normalizePlate(readScalar(item));
        if (plate) return plate;
      }
    }
    for (const item of Object.values(value)) {
      const plate = findPlate(item, depth + 1);
      if (plate) return plate;
    }
    return "";
  }

  function findVehicle(value, requestedPlate, depth = 0) {
    if (!value || typeof value !== "object" || depth > 8) return null;
    if (Array.isArray(value)) {
      for (const child of value) {
        const match = findVehicle(child, requestedPlate, depth + 1);
        if (match) return match;
      }
      return null;
    }

    const responsePlate = findField(value, plateKeys);
    const marca = findField(value, makeKeys);
    const modelo = findField(value, modelKeys);
    if (marca && modelo && (!responsePlate || normalizePlate(responsePlate) === requestedPlate)) {
      return { placa: requestedPlate, marca, modelo };
    }

    for (const child of Object.values(value)) {
      const match = findVehicle(child, requestedPlate, depth + 1);
      if (match) return match;
    }
    return null;
  }

  function normalizeImage(value) {
    const image = String(value || "").replace(/\s+/g, "");
    if (/^data:image\/(?:png|jpeg|jpg|webp);base64,/i.test(image)) return image;
    if (image.length < 1000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) return "";
    return `data:image/png;base64,${image}`;
  }

  function findVehicleImage(value, depth = 0) {
    if (!value || typeof value !== "object" || depth > 8) return "";
    if (Array.isArray(value)) {
      for (const child of value) {
        const image = findVehicleImage(child, depth + 1);
        if (image) return image;
      }
      return "";
    }
    for (const [field, item] of Object.entries(value)) {
      if (imageKeys.has(key(field))) {
        const image = normalizeImage(readScalar(item));
        if (image) return image;
      }
    }
    for (const item of Object.values(value)) {
      const image = findVehicleImage(item, depth + 1);
      if (image) return image;
    }
    return "";
  }

  function parseBody(body) {
    if (!body) return null;
    if (typeof body === "object" && !(body instanceof URLSearchParams) && !(body instanceof FormData)) return body;
    if (body instanceof URLSearchParams || body instanceof FormData) {
      return Object.fromEntries(body.entries());
    }
    if (typeof body === "string") {
      try { return JSON.parse(body); } catch { return null; }
    }
    return null;
  }

  function requestPlate(url, body) {
    const fromBody = findPlate(parseBody(body));
    if (fromBody) return fromBody;
    try {
      const params = new URL(url, location.href).searchParams;
      for (const [field, value] of params.entries()) {
        if (plateKeys.has(key(field))) {
          const plate = normalizePlate(value);
          if (plate) return plate;
        }
      }
    } catch { /* ignore invalid URL */ }
    return "";
  }

  function isSunarpOrigin(url) {
    try {
      const host = new URL(url, location.href).hostname.toLowerCase();
      return host === "sunarp.gob.pe" || host.endsWith(".sunarp.gob.pe");
    }
    catch { return false; }
  }

  function publishIfVehicleResponse(url, body, json) {
    if (!isSunarpOrigin(url)) return;
    const placa = requestPlate(url, body);
    if (!placa) return;
    const image = findVehicleImage(json);
    if (image) {
      window.postMessage({
        source: "autopartes-sunarp-json-bridge",
        type: "VEHICLE_IMAGE",
        placa,
        dataUrl: image
      }, location.origin);
      return;
    }
    const vehicle = findVehicle(json, placa);
    if (!vehicle) return;
    window.postMessage({
      source: "autopartes-sunarp-json-bridge",
      type: "VEHICLE_MODEL",
      placa: vehicle.placa,
      marca: vehicle.marca.slice(0, 80),
      modelo: vehicle.modelo.slice(0, 120)
    }, location.origin);
  }

  function parseResponse(response) {
    if (response && typeof response === "object") return response;
    if (typeof response !== "string") return null;
    try { return JSON.parse(response); } catch { return null; }
  }

  const originalFetch = window.fetch;
  if (typeof originalFetch === "function") {
    window.fetch = function (...args) {
      const request = args[0];
      const url = request instanceof Request ? request.url : String(request || "");
      const body = args[1]?.body ?? (
        request instanceof Request
          ? request.clone().text().catch(() => null)
          : null
      );
      const result = originalFetch.apply(this, args);
      result.then((response) => {
        if (!response.ok) return;
        const copy = response.clone();
        Promise.all([Promise.resolve(body), copy.json()])
          .then(([requestBody, json]) => publishIfVehicleResponse(url, requestBody, json))
          .catch(() => {});
      }).catch(() => {});
      return result;
    };
  }

  const xhrMetadata = new WeakMap();
  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    xhrMetadata.set(this, { url: String(url || ""), body: null });
    return originalOpen.call(this, method, url, ...rest);
  };

  const originalSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    const metadata = xhrMetadata.get(this);
    if (metadata) metadata.body = body;
    this.addEventListener("load", () => {
      const request = xhrMetadata.get(this);
      if (!request || !isSunarpOrigin(request.url) || this.status < 200 || this.status >= 300) return;
      let response = null;
      try {
        response = this.responseType === "json" ? this.response : parseResponse(this.responseText);
      } catch { return; }
      publishIfVehicleResponse(request.url, request.body, response);
    }, { once: true });
    return originalSend.call(this, body);
  };
})();
