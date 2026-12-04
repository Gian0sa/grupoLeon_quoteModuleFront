let resultSent = false;
let imageNotified = false;
let imageCapturing = false;
let searchArmed = false;
let expectedPlate = "";
let listenersAttached = false;
let autoSubmitAttempted = false;
let autoSubmitTimer = null;

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalized(value) {
  return cleanText(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[:.]+$/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function normalizePlate(value) {
  return String(value || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
}

function findPlateInput() {
  const candidates = [...document.querySelectorAll('input[type="text"], input:not([type])')].filter((el) => {
    if (!el || el.disabled || el.readOnly) return false;
    const hint = normalized(`${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.getAttribute("aria-label") || ""}`);
    if (/captcha|seguridad|verific|codigo/.test(hint)) return false;
    return true;
  });
  const preferred = candidates.find((el) => {
    const hint = normalized(`${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.getAttribute("aria-label") || ""}`);
    return /placa|abc/.test(hint);
  });
  return preferred || candidates[0] || null;
}

function setPlate(plate) {
  const input = findPlateInput();
  if (!input) return false;
  if (normalizePlate(input.value) === plate) return true;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  input.dispatchEvent(new Event("focus", { bubbles: true }));
  if (setter) setter.call(input, plate);
  else input.value = plate;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  input.dispatchEvent(new Event("blur", { bubbles: true }));
  return true;
}

function findFields(labels, scope = document) {
  const targets = new Set((Array.isArray(labels) ? labels : [labels]).map(normalized));
  const matchesLabel = (txt) => {
    const norm = normalized(txt);
    if (!norm) return false;
    if (targets.has(norm)) return true;
    for (const t of targets) {
      if (norm === `${t}:` || norm.startsWith(`${t} `) || norm.startsWith(`${t}:`)) {
        return norm.length <= t.length + 12;
      }
    }
    return false;
  };

  const fields = [];
  for (const row of [...scope.querySelectorAll("tr")]) {
    const cells = [...row.querySelectorAll("th, td")];
    const index = cells.findIndex((cell) => matchesLabel(cell.textContent));
    if (index >= 0 && cells[index + 1]) {
      fields.push({ value: cleanText(cells[index + 1].textContent), node: row });
    }
  }

  for (const term of [...scope.querySelectorAll("dt")]) {
    if (matchesLabel(term.textContent) && term.nextElementSibling?.matches("dd")) {
      fields.push({ value: cleanText(term.nextElementSibling.textContent), node: term.parentElement || term });
    }
  }

  const labelNodes = [...scope.querySelectorAll("label, strong, b, th, span, div, p")];
  for (const node of labelNodes) {
    if (node.children.length > 0 && cleanText(node.textContent).length > 35) continue;
    if (!matchesLabel(node.textContent)) continue;
    const parent = node.parentElement;
    if (!parent) continue;
    const sibling = node.nextElementSibling;
    if (sibling && !matchesLabel(sibling.textContent)) {
      const candidate = cleanText(sibling.value || sibling.textContent);
      if (candidate) fields.push({ value: candidate, node: parent });
    }
    const input = parent.querySelector("input, textarea");
    if (input && input.value) {
      fields.push({ value: cleanText(input.value), node: parent });
    }
    const parts = [...parent.children]
      .filter((child) => child !== node)
      .map((child) => cleanText(child.value || child.textContent))
      .filter(Boolean);
    if (parts.length) fields.push({ value: parts.join(" "), node: parent });
  }

  return fields;
}

function findField(labels, scope = document) {
  return findFields(labels, scope)[0] || null;
}

function findResultContainer() {
  const plateField = findFields([
    "Número de placa",
    "Numero de placa",
    "N° de placa",
    "N° placa",
    "Nro de placa",
    "Nro. placa",
    "Placa vigente",
    "Placa actual",
    "Placa"
  ]).find((field) => normalizePlate(field.value) === expectedPlate);

  if (!plateField) return null;

  const table = plateField.node?.closest?.("table");
  if (table && findFields(["Marca"], table).length && findFields(["Modelo"], table).length) {
    return table;
  }

  let container = plateField.node;
  for (let depth = 0; depth < 5 && container?.parentElement; depth += 1) {
    container = container.parentElement;
    if (findFields(["Marca"], container).length && findFields(["Modelo"], container).length) {
      return container;
    }
  }
  return null;
}

function findRenderedResultImage() {
  const img = document.querySelector(".container-data-vehiculo img");
  if (!img || img.complete === false) return null;
  const src = String(img.currentSrc || img.src || img.getAttribute("src") || "");
  const rect = img.getBoundingClientRect();
  const largeEnough =
    (rect.width >= 260 && rect.height >= 180) ||
    (img.naturalWidth >= 260 && img.naturalHeight >= 180);
  return largeEnough && (src.startsWith("data:image/") || src.startsWith("blob:")) ? img : null;
}

async function captureResultImageDataUrl(img) {
  if (!img) return "";
  const src = String(img.currentSrc || img.src || img.getAttribute("src") || "");
  if (src.startsWith("data:image/")) return src;
  try {
    const canvas = document.createElement("canvas");
    const rect = img.getBoundingClientRect();
    const width = img.naturalWidth || Math.round(rect.width) || 0;
    const height = img.naturalHeight || Math.round(rect.height) || 0;
    if (width < 200 || height < 150) return "";
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/png");
  } catch {
    return "";
  }
}

function armSearch() {
  if (!searchArmed) {
    searchArmed = true;
    chrome.runtime.sendMessage({ type: "SUNARP_SEARCH_ARMED" }, () => {
      void chrome.runtime.lastError;
    });
  }
  window.setTimeout(inspectResult, 600);
  window.setTimeout(inspectResult, 1800);
  window.setTimeout(inspectResult, 3500);
}

function sendVehicleModel(marca, modelo, placa = expectedPlate) {
  const cleanMarca = cleanText(marca).slice(0, 80);
  const cleanModelo = cleanText(modelo).slice(0, 120);
  const cleanResultPlate = normalizePlate(placa || expectedPlate);
  if (
    resultSent || !searchArmed || !expectedPlate || cleanResultPlate !== expectedPlate ||
    !cleanMarca || !cleanModelo || /captcha|verificaci[oó]n|buscar/i.test(`${cleanMarca} ${cleanModelo}`)
  ) return false;

  resultSent = true;
  if (autoSubmitTimer) window.clearInterval(autoSubmitTimer);
  autoSubmitTimer = null;
  chrome.runtime.sendMessage({ type: "SUNARP_MODEL_FOUND", marca: cleanMarca, modelo: cleanModelo });
  return true;
}

function sendVehicleImage(placa, dataUrl) {
  const cleanResultPlate = normalizePlate(placa || expectedPlate);
  if (
    resultSent || !searchArmed || !expectedPlate || cleanResultPlate !== expectedPlate ||
    !/^data:image\/(?:png|jpeg|jpg|webp);base64,/i.test(String(dataUrl || ""))
  ) return false;

  resultSent = true;
  if (autoSubmitTimer) window.clearInterval(autoSubmitTimer);
  autoSubmitTimer = null;
  chrome.runtime.sendMessage({ type: "SUNARP_RESULT_IMAGE", dataUrl });
  return true;
}

window.addEventListener("message", (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const message = event.data || {};
  if (message.source !== "autopartes-sunarp-json-bridge") return;
  if (message.type === "VEHICLE_MODEL") {
    sendVehicleModel(message.marca, message.modelo, message.placa);
  } else if (message.type === "VEHICLE_IMAGE") {
    sendVehicleImage(message.placa, message.dataUrl);
  }
});

function hasSuccessfulSecurityCheck() {
  const responseFields = document.querySelectorAll(
    'textarea[name="cf-turnstile-response"], input[name="cf-turnstile-response"], textarea[name="g-recaptcha-response"], input[name="g-recaptcha-response"]'
  );
  const hasResponseToken = [...responseFields].some((field) =>
    String(field.value || field.textContent || "").trim().length > 0
  );
  const pageText = normalized(document.body?.innerText || "");
  return hasResponseToken || /operacion exitosa|verificacion completada|verification successful/.test(pageText);
}

function findSearchButton() {
  return [...document.querySelectorAll("button, input[type='submit'], input[type='button']")].find((control) => {
    const label = normalized(
      `${control.textContent || ""} ${control.value || ""} ${control.getAttribute("aria-label") || ""}`
    );
    return /realizar\s+busqueda|\bbuscar\b|\bconsultar\b/.test(label);
  }) || null;
}

function tryAutoSubmitSearch() {
  if (searchArmed || autoSubmitAttempted || !expectedPlate || resultSent) return;
  const plateInput = findPlateInput();
  if (normalizePlate(plateInput?.value || "") !== expectedPlate) return;
  if (!hasSuccessfulSecurityCheck()) return;

  const button = findSearchButton();
  if (!button || button.matches(":disabled") || button.getAttribute("aria-disabled") === "true") return;

  autoSubmitAttempted = true;
  armSearch();
  button.click();
}

function inspectPageChanges() {
  tryAutoSubmitSearch();
  inspectResult();
}

async function inspectResult() {
  if (resultSent || !searchArmed || !expectedPlate) return;
  const resultContainer = findResultContainer();
  if (resultContainer) {
    const marca = findField(["Marca"], resultContainer)?.value || "";
    const modelo = findField(["Modelo"], resultContainer)?.value || "";
    if (!marca || !modelo || marca.length > 80 || modelo.length > 120) return;
    sendVehicleModel(marca, modelo);
    return;
  }

  const resultImg = findRenderedResultImage();
  if (resultImg && !imageCapturing && !resultSent) {
    imageCapturing = true;
    try {
      const dataUrl = await captureResultImageDataUrl(resultImg);
      if (dataUrl && dataUrl.startsWith("data:image/") && !resultSent) {
        resultSent = true;
        chrome.runtime.sendMessage({ type: "SUNARP_RESULT_IMAGE", dataUrl });
        return;
      }
    } finally {
      imageCapturing = false;
    }
  }

  if (resultImg && !imageNotified && !resultSent) {
    imageNotified = true;
    chrome.runtime.sendMessage({ type: "SUNARP_IMAGE_ONLY" });
  }
}

function startLookupWatcher(placa, initialArmed = false) {
  const clean = normalizePlate(placa);
  if (clean.length < 5 || clean.length > 8) return;
  expectedPlate = clean;
  resultSent = false;
  imageNotified = false;
  imageCapturing = false;
  autoSubmitAttempted = false;
  if (initialArmed) searchArmed = true;

  if (!listenersAttached) {
    listenersAttached = true;
    document.addEventListener(
      "click",
      (event) => {
        const control = event.target?.closest?.("button, input[type='submit'], a");
        const label = cleanText(control?.textContent || control?.value || "");
        if (/realizar\s+b[uú]squeda|\bbuscar\b|\bconsultar\b/i.test(label)) {
          armSearch();
        }
      },
      true
    );
    document.addEventListener("submit", () => armSearch(), true);
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Enter" && event.target?.matches?.("input")) {
          armSearch();
        }
      },
      true
    );

    const observer = new MutationObserver(inspectPageChanges);
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    window.setTimeout(() => {
      observer.disconnect();
      if (autoSubmitTimer) window.clearInterval(autoSubmitTimer);
      autoSubmitTimer = null;
      chrome.runtime.sendMessage({ type: "SUNARP_LOOKUP_EXPIRED" }, () => {
        void chrome.runtime.lastError;
      });
    }, 10 * 60 * 1000);
  }

  if (!initialArmed && !autoSubmitTimer) {
    autoSubmitTimer = window.setInterval(tryAutoSubmitSearch, 700);
  }

  let attempts = 0;
  const fillTimer = window.setInterval(() => {
    attempts += 1;
    if (setPlate(clean) || attempts >= 30) {
      window.clearInterval(fillTimer);
      tryAutoSubmitSearch();
    }
  }, 400);

  inspectPageChanges();
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "SUNARP_SET_PLATE") {
    startLookupWatcher(message.placa, message.searchArmed);
  }
});

chrome.runtime.sendMessage({ type: "SUNARP_PAGE_READY" }, (response) => {
  if (chrome.runtime.lastError) return;
  if (response?.placa) {
    startLookupWatcher(response.placa, response.searchArmed);
  }
});
