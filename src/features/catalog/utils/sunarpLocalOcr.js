const INVALID_FIELD_WORDS = new Set([
  "NINGUNO",
  "NINGUNA",
  "N/A",
  "NA",
  "S/N",
  "SN",
  "COLOR",
  "SERIE",
  "VIN",
  "MOTOR",
  "ESTADO",
  "ANOTACIONES",
  "SEDE",
  "PROPIETARIO",
  "PROPIETARIOS",
  "SUNARP",
  "PLACA",
  "VIGENTE",
  "ANTERIOR",
]);

function normalizeLabel(label = "") {
  return String(label)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\bM\s*[A4]R\s*C\s*A\b/g, "MARCA")
    .replace(/\bM\s*[O0]\s*D\s*E\s*[L1I]\s*[O0]\b/g, "MODELO");
}

function cleanValue(val = "") {
  return String(val || "")
    .replace(/[|_~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[|:;.,\-\s]+|[|:;.,\-\s]+$/g, "");
}

function normalizePlateCandidate(val = "") {
  const cleaned = String(val || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return cleaned.length >= 5 && cleaned.length <= 8 ? cleaned : "";
}

function isUsefulVehicleToken(val = "") {
  const cleaned = cleanValue(val);
  if (cleaned.length < 2) return false;
  const upper = cleaned.toUpperCase().replace(/[^A-Z0-9/]/g, "");
  return !INVALID_FIELD_WORDS.has(upper);
}

function isVehicleFieldLabel(value = "") {
  return /^(?:PLACA(?:\s+VIGENTE)?|MARCA|MODELO|ANO(?:\s+DE\s+MODELO)?|ANIO(?:\s+DE\s+MODELO)?|MOTOR|VIN|SERIE|COMBUSTIBLE|COLOR|PROPIETARIO(?:S)?)$/.test(
    normalizeLabel(value)
  );
}

/**
 * Extrae datos técnicos vehiculares desde texto OCR de una ficha SUNARP o TIVe.
 * Ignora explícitamente propietarios y evita inventar campos vacíos (como AÑO DE MODELO sin valor).
 */
export function parseSunarpOcrText(rawText = "", fallbackPlate = "") {
  const lines = String(rawText || "")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => cleanValue(line))
    .filter(Boolean);

  let placaVigente = "";
  let placaPrimary = "";
  let marca = "";
  let modelo = "";
  let anio = "";
  let motor = "";
  let vin = "";
  let serie = "";
  let combustible = "";
  const safeLines = [];

  for (const line of lines) {
    const lineLabel = normalizeLabel(line);
    // Cortar al llegar a propietarios para no leer ni guardar datos personales
    if (/^PROPIETARIO/.test(lineLabel)) break;
    safeLines.push(line);

    const colonIdx = line.indexOf(":");
    if (colonIdx !== -1) {
      const label = normalizeLabel(line.slice(0, colonIdx));
      const value = cleanValue(line.slice(colonIdx + 1));

      if (/^PLACA\s+VIGENTE$/.test(label)) {
        placaVigente = normalizePlateCandidate(value) || placaVigente;
      } else if (/^(?:N[A-Z]?\s*)?PLACA$/.test(label)) {
        placaPrimary = normalizePlateCandidate(value) || placaPrimary;
      } else if (/^MARCA$/.test(label) && isUsefulVehicleToken(value)) {
        marca = value.slice(0, 80);
      } else if (/^MODELO$/.test(label) && isUsefulVehicleToken(value)) {
        modelo = value.slice(0, 120);
      } else if (/^(?:A.?O|ANO|ANIO)(?:\s+DE\s+MODELO)?$/.test(label)) {
        const yearMatch = value.match(/\b(19\d{2}|20\d{2})\b/);
        if (yearMatch) anio = yearMatch[1];
      } else if (/^(?:N[A-Z]?\s*)?MOTOR$/.test(label) && isUsefulVehicleToken(value)) {
        motor = value.slice(0, 60);
      } else if (/^(?:N[A-Z]?\s*)?VIN$/.test(label)) {
        const vinMatch = value.toUpperCase().replace(/[^A-Z0-9]/g, "").match(/^[A-HJ-NPR-Z0-9]{11,17}$/);
        if (vinMatch) vin = vinMatch[0];
      } else if (/^(?:N[A-Z]?\s*)?SERIE$/.test(label)) {
        const serieMatch = value.toUpperCase().replace(/[^A-Z0-9]/g, "").match(/^[A-HJ-NPR-Z0-9]{11,17}$/);
        if (serieMatch) serie = serieMatch[0];
      } else if (/^COMBUSTIBLE$/.test(label) && isUsefulVehicleToken(value)) {
        combustible = value.slice(0, 40);
      }
      continue;
    }

    // Respaldo si Tesseract omitió ":" en una línea clara
    if (!marca) {
      const m = line.match(/^MARCA\s+([A-Z0-9][A-Z0-9\s.\-/]{1,40})$/i);
      if (m && isUsefulVehicleToken(m[1])) marca = cleanValue(m[1]);
    }
    if (!modelo && !/A.?O\s+DE\s+MODELO/i.test(line)) {
      const m = line.match(/^MODELO\s+([A-Z0-9][A-Z0-9\s.\-/]{1,60})$/i);
      if (m && isUsefulVehicleToken(m[1])) modelo = cleanValue(m[1]);
    }
  }

  // Algunas fichas devuelven cada etiqueta y su valor en líneas separadas.
  for (let i = 0; i < safeLines.length; i += 1) {
    const label = normalizeLabel(safeLines[i]).replace(/:$/, "");
    if (label !== "MARCA" && label !== "MODELO") continue;
    const nextValue = cleanValue(safeLines[i + 1] || "");
    if (isVehicleFieldLabel(nextValue) || !isUsefulVehicleToken(nextValue)) continue;
    if (label === "MARCA" && !marca) marca = nextValue.slice(0, 80);
    if (label === "MODELO" && !modelo) modelo = nextValue.slice(0, 120);
  }

  // Respaldo para OCR que junta varias columnas en una sola línea.
  if (!marca || !modelo) {
    const safeText = normalizeLabel(safeLines.join(" "));
    const fieldPattern = /\b(PLACA VIGENTE|PLACA|MARCA|MODELO|ANIO DE MODELO|ANIO|ANO DE MODELO|ANO|MOTOR|COMBUSTIBLE|VIN|SERIE|COLOR)\b/g;
    const fields = [...safeText.matchAll(fieldPattern)];
    for (let i = 0; i < fields.length; i += 1) {
      const field = fields[i][1];
      if (field !== "MARCA" && field !== "MODELO") continue;
      const start = fields[i].index + fields[i][0].length;
      const end = i + 1 < fields.length ? fields[i + 1].index : safeText.length;
      const value = cleanValue(safeText.slice(start, end));
      if (!isUsefulVehicleToken(value)) continue;
      if (field === "MARCA" && !marca) marca = value.slice(0, 80);
      if (field === "MODELO" && !modelo) modelo = value.slice(0, 120);
    }
  }

  if (!marca || !modelo) return null;

  const placa = placaVigente || placaPrimary || normalizePlateCandidate(fallbackPlate);
  return {
    placa,
    marca,
    modelo,
    anio,
    motor,
    vin: vin || serie,
    combustible,
    source: "tesseract_local",
  };
}

/**
 * Convierte un Data URL (por ejemplo capturado desde la pestaña de SUNARP) en un File estándar.
 */
export function dataUrlToFile(dataUrl, filename = "ficha-sunarp.png") {
  const parts = String(dataUrl || "").split(",");
  if (parts.length < 2) {
    throw new Error("Data URL de imagen inválido");
  }
  const mimeMatch = parts[0].match(/data:([^;]+);base64/i);
  const mime = mimeMatch ? mimeMatch[1] : "image/png";
  const binary = atob(parts[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const ext = (mime.split("/")[1] || "png").replace(/[^a-z0-9]/gi, "");
  return new File([bytes], filename.includes(".") ? filename : `${filename}.${ext}`, {
    type: mime,
  });
}

async function createOcrVariants(file) {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    return [file];
  }
  let bitmap = null;
  try {
    bitmap = await createImageBitmap(file);
    if (!bitmap.width || !bitmap.height) return [file];
    const scale = Math.min(
      2.5,
      1600 / bitmap.width,
      Math.sqrt(6_000_000 / (bitmap.width * bitmap.height))
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return [file];
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const gray =
        pixels.data[i] * 0.299 +
        pixels.data[i + 1] * 0.587 +
        pixels.data[i + 2] * 0.114;
      const contrast = Math.max(0, Math.min(255, (gray - 120) * 1.65 + 128));
      pixels.data[i] = contrast;
      pixels.data[i + 1] = contrast;
      pixels.data[i + 2] = contrast;
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return [file];
    const enhanced = new File([blob], "sunarp-ocr-enhanced.png", { type: "image/png" });
    return [file, enhanced];
  } catch (_) {
    return [file];
  } finally {
    bitmap?.close?.();
  }
}

/**
 * Ejecuta OCR local en el navegador con Tesseract.js para fichas SUNARP/TIVe
 * sin consumir cuota externa; retorna null si no identifica marca y modelo con claridad.
 */
export async function extractSunarpFromImageFile(file, fallbackPlate = "", timeoutMs = 30000) {
  if (!file) return null;
  const variants = await createOcrVariants(file);
  const { createWorker } = await import("tesseract.js");

  let worker = null;
  let timerId = null;
  try {
    const runPromise = (async () => {
      worker = await createWorker("spa");
      const recognizedTexts = [];
      const passes = [
        { image: variants[0], pageMode: "6" },
        ...(variants[1] ? [{ image: variants[1], pageMode: "6" }, { image: variants[1], pageMode: "11" }] : []),
      ];

      for (const pass of passes) {
        await worker.setParameters({
          tessedit_pageseg_mode: pass.pageMode,
          preserve_interword_spaces: "1",
          user_defined_dpi: "300",
        });
        const result = await worker.recognize(pass.image);
        const text = result?.data?.text || "";
        recognizedTexts.push(text);
        const vehicle = parseSunarpOcrText(text, fallbackPlate);
        if (vehicle) return vehicle;
      }

      return parseSunarpOcrText(recognizedTexts.join("\n"), fallbackPlate);
    })();

    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(() => {
        reject(new Error("Tiempo de espera agotado en OCR local"));
      }, timeoutMs);
    });

    return await Promise.race([runPromise, timeoutPromise]);
  } finally {
    if (timerId) clearTimeout(timerId);
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}
