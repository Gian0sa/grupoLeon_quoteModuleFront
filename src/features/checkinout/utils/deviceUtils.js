import { queryClient } from "../../../shared/lib/queryClient";
import { CAMERA_PENDING_KEY, readSessionValue, removeSessionValue, writeSessionValue } from "./checkinSession";

const previewUrls = new Set();
export const createImagePreviewUrl = (file) => {
    const url = URL.createObjectURL(file);
    previewUrls.add(url);
    return url;
};
export const revokeImagePreviewUrl = (url) => {
    if (url && previewUrls.delete(url)) URL.revokeObjectURL(url);
};
export const clearCameraPending = () => removeSessionValue(CAMERA_PENDING_KEY);
export const purgeMemoryBeforeCamera = () => {
    // 1. Revocar todas las URLs de objeto pendientes
    for (const url of previewUrls) URL.revokeObjectURL(url);
    previewUrls.clear();
    // 2. Eliminar queries inactivas del cache de React Query (conserva las activas observadas)
    try {
        queryClient.removeQueries({ type: "inactive" });
    } catch (error) {
        console.warn("Purga de queries previa a cámara falló:", error);
    }
    // 3. Sugerencia al GC de Chrome/V8 si está disponible
    if (typeof window !== "undefined" && typeof window.gc === "function") {
        try { window.gc(); } catch (_) {}
    }
    writeSessionValue(CAMERA_PENDING_KEY, String(Date.now()));
};
export const getDeviceQualityProfile = () => {
    // ─── Optimización Universal Estándar para TODOS los Dispositivos ───
    // Aplica resolución nítida de 800px con calidad balanceada:
    // - maxDimension: 800px (excelente definición para leer carteles, fachadas y productos)
    // - quality: 0.65 (pesa ~70-90 KB, subida en menos de 1 segundo en la calle con 3G/4G)
    // - RAM mínima: seguro y compatible con cualquier smartphone sin saturar memoria
    return {
        profile: "UNIVERSAL_OPTIMIZED",
        maxDimension: 800,
        quality: 0.65,
        label: "HD Optimizado (800px)",
        isLowEnd: true,
        isUltraLow: false,
    };
};
export const calculateTargetDimensions = (width, height, maxDimension) => {
    const scale = Math.min(1, maxDimension / Math.max(width, height));
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};
const readExifOrientation = (view, start, end) => {
    try {
        if (end - start < 14 || view.getUint32(start) !== 0x45786966 || view.getUint16(start + 4) !== 0) return 1;
        const tiff = start + 6;
        const byteOrder = view.getUint16(tiff);
        if (byteOrder !== 0x4949 && byteOrder !== 0x4D4D) return 1;
        const littleEndian = byteOrder === 0x4949;
        if (view.getUint16(tiff + 2, littleEndian) !== 42) return 1;
        const ifd = tiff + view.getUint32(tiff + 4, littleEndian);
        if (ifd < tiff + 8 || ifd + 2 > end) return 1;
        const entries = view.getUint16(ifd, littleEndian);
        for (let i = 0; i < entries; i++) {
            const offset = ifd + 2 + i * 12;
            if (offset + 12 > end) break;
            if (view.getUint16(offset, littleEndian) === 0x0112 &&
                view.getUint16(offset + 2, littleEndian) === 3 &&
                view.getUint32(offset + 4, littleEndian) === 1) {
                const orientation = view.getUint16(offset + 8, littleEndian);
                return orientation >= 1 && orientation <= 8 ? orientation : 1;
            }
        }
    } catch { /* EXIF incompleto: conservar la orientación por defecto. */ }
    return 1;
};
/** Lee la cabecera de la imagen sin decodificar píxeles en memoria.
 * Inicia leyendo 64 KiB y se expande dinámicamente si los metadatos EXIF/XMP de la cámara son extensos.
 */
export const getHeaderDimensions = async (file) => {
    if (!file || typeof file.slice !== "function" || (Number.isFinite(file.size) && file.size < 4)) return null;
    const totalSize = Number.isFinite(file.size) ? file.size : 65536;
    let sliceSize = Math.min(totalSize, 65536);
    let view = new DataView(await file.slice(0, sliceSize).arrayBuffer());
    let size = view.byteLength;

    // Detección de contenedor HEIC / HEIF / AVIF por cabecera ISO BMFF (ftyp)
    if (size >= 12 && view.getUint32(4) === 0x66747970) {
        const majorBrand = view.getUint32(8);
        const isHeicBrand = [
            0x68656963, // heic
            0x68656978, // heix
            0x68657663, // hevc
            0x68657678, // hevx
            0x6D696631, // mif1
            0x6D736631, // msf1
            0x6865696D, // heim
            0x68656973  // heis
        ].includes(majorBrand);
        if (isHeicBrand) {
            const err = new Error("HEIC_FORMAT");
            err.isHeic = true;
            throw err;
        }
    }

    if (size >= 4 && view.getUint16(0) === 0xFFD8) {
        const MAX_JPEG_HEADER_SCAN_BYTES = 1572864; // 1.5 MB para EXIF/XMP/GainMap de cámaras 50MP
        const sofMarkers = new Set([0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF]);
        let offset = 2;
        let dimensions = null;
        let orientation = 1;
        while (offset + 1 < size) {
            const markerStart = offset;
            if (view.getUint8(offset++) !== 0xFF) return null;
            while (offset < size && view.getUint8(offset) === 0xFF) offset++;
            if (offset >= size) {
                if (size < totalSize && size < MAX_JPEG_HEADER_SCAN_BYTES) {
                    sliceSize = Math.min(totalSize, Math.min(MAX_JPEG_HEADER_SCAN_BYTES, size + 131072));
                    view = new DataView(await file.slice(0, sliceSize).arrayBuffer());
                    size = view.byteLength;
                    offset = markerStart;
                    continue;
                }
                break;
            }
            const marker = view.getUint8(offset++);
            if (marker === 0xDA || marker === 0xD9) break;
            if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD8)) continue;
            if (offset + 2 > size) {
                if (size < totalSize && size < MAX_JPEG_HEADER_SCAN_BYTES) {
                    sliceSize = Math.min(totalSize, Math.min(MAX_JPEG_HEADER_SCAN_BYTES, size + 131072));
                    view = new DataView(await file.slice(0, sliceSize).arrayBuffer());
                    size = view.byteLength;
                    offset = markerStart;
                    continue;
                }
                break;
            }
            const length = view.getUint16(offset);
            if (length < 2) break;
            if (offset + length > size) {
                if (size < totalSize && size < MAX_JPEG_HEADER_SCAN_BYTES) {
                    sliceSize = Math.min(totalSize, Math.min(MAX_JPEG_HEADER_SCAN_BYTES, offset + length + 65536));
                    view = new DataView(await file.slice(0, sliceSize).arrayBuffer());
                    size = view.byteLength;
                    if (offset + length > size) break;
                } else {
                    break;
                }
            }
            if (marker === 0xE1 && length >= 8 && view.getUint32(offset + 2) === 0x45786966) {
                orientation = readExifOrientation(view, offset + 2, offset + length);
            }
            if (sofMarkers.has(marker) && length >= 8) {
                const height = view.getUint16(offset + 3);
                const width = view.getUint16(offset + 5);
                if (width && height) dimensions = { width, height };
            }
            offset += length;
        }
        if (!dimensions) return null;
        return orientation >= 5 ? { width: dimensions.height, height: dimensions.width } : dimensions;
    }
    if (size >= 33 && view.getUint32(0) === 0x89504E47 && view.getUint32(4) === 0x0D0A1A0A &&
        view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452) {
        const width = view.getUint32(16);
        const height = view.getUint32(20);
        return width && height ? { width, height } : null;
    }
    // WebP: VP8, VP8L y VP8X declaran las dimensiones sin decodificar.
    if (size >= 30 && view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) {
        const type = view.getUint32(12);
        const uint24 = (offset) => view.getUint8(offset) | view.getUint8(offset + 1) << 8 | view.getUint8(offset + 2) << 16;
        if (type === 0x56503858) return { width: uint24(24) + 1, height: uint24(27) + 1 };
        if (type === 0x56503820 && view.getUint8(23) === 0x9D && view.getUint8(24) === 1 && view.getUint8(25) === 0x2A) {
            const width = view.getUint16(26, true) & 0x3FFF;
            const height = view.getUint16(28, true) & 0x3FFF;
            return width && height ? { width, height } : null;
        }
        if (type === 0x5650384C && view.getUint8(20) === 0x2F) {
            const bits = view.getUint32(21, true);
            return { width: (bits & 0x3FFF) + 1, height: ((bits >>> 14) & 0x3FFF) + 1 };
        }
    }
    return null;
};
const checkAborted = (signal) => {
    if (signal?.aborted) throw new DOMException("Procesamiento cancelado", "AbortError");
};

/**
 * Decodifica usando Image + Canvas (alternativa a createImageBitmap).
 * Más tolerante en dispositivos de 1 GB RAM porque el navegador planifica el decode
 * de forma incremental, sin necesitar un bloque contiguo de ~47 MB en RAM.
 */
const decodeViaImageElement = (file, targetWidth, targetHeight) => {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        const cleanup = () => {
            URL.revokeObjectURL(url);
            img.src = "";
            img.onload = null;
            img.onerror = null;
        };
        img.onload = () => {
            let cv = null;
            try {
                cv = document.createElement("canvas");
                cv.width = targetWidth;
                cv.height = targetHeight;
                const ctx = cv.getContext("2d", { alpha: false });
                if (!ctx) {
                    cv.width = 0;
                    cv.height = 0;
                    cleanup();
                    reject(new Error("No hay memoria para el canvas"));
                    return;
                }
                ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
                cleanup();
                resolve(cv);
            } catch (e) {
                if (cv) {
                    cv.width = 0;
                    cv.height = 0;
                }
                cleanup();
                reject(e);
            }
        };
        img.onerror = () => { cleanup(); reject(new Error("Error al cargar la imagen")); };
        img.src = url;
    });
};

/**
 * Medición de rescate para imágenes válidas cuyas cabeceras binarias
 * no pudieron ser leídas de forma estándar (ej. formatos atípicos de app de cámara).
 * Carga sólo los metadatos visuales sin dibujar la imagen a un canvas completo.
 */
const measureViaImageElement = (file) => {
    return new Promise((resolve) => {
        try {
            if (typeof Image === "undefined" || !file || (Number.isFinite(file.size) && file.size < 100)) {
                return resolve(null);
            }
            const url = URL.createObjectURL(file);
            const img = new Image();
            let cleaned = false;
            const cleanup = () => {
                if (!cleaned) {
                    cleaned = true;
                    URL.revokeObjectURL(url);
                    img.src = "";
                    img.onload = null;
                    img.onerror = null;
                }
            };
            img.onload = () => {
                const width = img.naturalWidth || img.width;
                const height = img.naturalHeight || img.height;
                cleanup();
                if (width > 0 && height > 0) resolve({ width, height });
                else resolve(null);
            };
            img.onerror = () => {
                cleanup();
                resolve(null);
            };
            img.src = url;
        } catch {
            resolve(null);
        }
    });
};

const isMemoryError = (error) => {
    const text = String(error?.name || "") + " " + String(error?.message || "");
    return /memory|memoria|allocat|RangeError|QuotaExceeded/i.test(text);
};

/**
 * Antes cualquier fallo de decodificación se reportaba como "memoria insuficiente",
 * aunque la causa fuera un formato no soportado (HEIC) o un archivo dañado.
 * Ahora el mensaje refleja la causa y el error original viaja en `cause` para la telemetría.
 */
const buildDecodeError = (file, firstError, lastError) => {
    const type = String(file?.type || "").toLowerCase();
    const name = String(file?.name || "").toLowerCase();
    let message;
    let reason;
    if (/hei[cf]/.test(type) || /\.hei[cf]$/.test(name) || firstError?.isHeic || lastError?.isHeic) {
        reason = "UNSUPPORTED_FORMAT";
        message = "Tu cámara guardó la foto en formato HEIC, que el navegador no puede leer. " +
            "En los ajustes de la cámara cambia el formato a JPG (\"Más compatible\") y vuelve a tomar la foto.";
    } else if (isMemoryError(firstError) || isMemoryError(lastError)) {
        reason = "OUT_OF_MEMORY";
        message = "No hay suficiente memoria libre en el celular. Cierra otras apps (TikTok, YouTube, WhatsApp) " +
            "y vuelve a presionar Tomar Fotografía.";
    } else {
        reason = "DECODE_FAILED";
        message = "No se pudo leer la foto. Vuelve a tomarla con la cámara.";
    }
    const error = new Error(message);
    error.reason = reason;
    error.cause = lastError || firstError;
    error.firstCause = firstError;
    return error;
};

/**
 * Comprime la imagen según el perfil del dispositivo.
 * ULTRA_LITE (≤1 GB RAM): usa Image+Canvas para evitar el OOM que genera createImageBitmap
 * al decodificar la foto completa (~47 MB raw para una foto de 12 MP) antes de redimensionar.
 */
export const compressImage = async (file, customOptions = {}) => {
    const options = typeof customOptions === "number" ? { quality: customOptions } : customOptions;
    const signal = options.signal;
    let bitmap = null;
    let canvas = null;
    let firstDecodeError = null;
    try {
        if (!file) throw new Error("No se proporcionó ningún archivo");
        if (Number.isFinite(file.size) && file.size === 0) {
            throw new Error("No pudimos leer esta foto: la cámara devolvió un archivo vacío. Vuelve a presionar Tomar Fotografía.");
        }
        checkAborted(signal);
        let original = null;
        let isHeic = false;
        try {
            original = await getHeaderDimensions(file);
        } catch (headerErr) {
            if (headerErr?.isHeic) isHeic = true;
        }
        checkAborted(signal);
        if (!original && (isHeic || /hei[cf]/i.test(String(file.type) + String(file.name)))) {
            throw buildDecodeError(file, { isHeic: true }, null);
        }
        if (!original) {
            // Medición de rescate para fotos con cabeceras no convencionales
            original = await measureViaImageElement(file);
        }
        checkAborted(signal);
        if (!original) throw new Error("No pudimos leer esta foto de forma segura. Utiliza una imagen JPEG, PNG o WebP con menor resolución.");
        if (typeof createImageBitmap !== "function" && typeof Image === "undefined") {
            throw new Error("Actualiza tu navegador para procesar fotografías de forma segura.");
        }
        const profile = getDeviceQualityProfile();
        const maxDimension = Number.isFinite(options.maxDimension)
            ? Math.max(1, Math.min(1024, Math.round(options.maxDimension))) : profile.maxDimension;
        const quality = Number.isFinite(options.quality) ? Math.max(0.1, Math.min(1, options.quality)) : profile.quality;
        const target = calculateTargetDimensions(original.width, original.height, maxDimension);
        let activeTarget = target;
        let usedFallback = false;

        // ─── Ruta preferida universal: createImageBitmap con resizeWidth/resizeHeight ───
        // Permite a Chromium/libjpeg-turbo submuestrear al decodificar sin asignar un
        // buffer RGBA completo de ~200 MB en fotos de 12–50 MP (>1.5 MB).
        if (typeof createImageBitmap === "function") {
            try {
                bitmap = await createImageBitmap(file, {
                    resizeWidth: activeTarget.width,
                    resizeHeight: activeTarget.height,
                    resizeQuality: "low",
                    imageOrientation: "from-image",
                });
            } catch (bitmapError) {
                checkAborted(signal);
                firstDecodeError = bitmapError;
                // Intento 2 — 480px tras pausa breve para liberar el decodificador anterior
                activeTarget = calculateTargetDimensions(original.width, original.height, 480);
                try {
                    await new Promise((r) => setTimeout(r, 200));
                    checkAborted(signal);
                    bitmap = await createImageBitmap(file, {
                        resizeWidth: activeTarget.width,
                        resizeHeight: activeTarget.height,
                        resizeQuality: "low",
                        imageOrientation: "from-image",
                    });
                } catch (retryBitmapError) {
                    checkAborted(signal);
                    // Intento 2b — Compatibilidad OEM WebView (Honor MagicOS / Huawei / MIUI):
                    // algunos WebViews rechazan combinar imageOrientation + resizeWidth; reintentar
                    // solo con resizeWidth/resizeHeight mantiene el submuestreo nativo sin 200-400 MB RAM.
                    try {
                        bitmap = await createImageBitmap(file, {
                            resizeWidth: activeTarget.width,
                            resizeHeight: activeTarget.height,
                        });
                    } catch (minimalBitmapError) {
                        checkAborted(signal);
                        // Intento 3 — Rescate a 360px mediante Image + Canvas
                        try {
                            await new Promise((r) => setTimeout(r, 300));
                            checkAborted(signal);
                            activeTarget = calculateTargetDimensions(original.width, original.height, 360);
                            canvas = await decodeViaImageElement(file, activeTarget.width, activeTarget.height);
                            usedFallback = true;
                        } catch (fallbackError) {
                            if (fallbackError?.name === "AbortError") throw fallbackError;
                            throw buildDecodeError(
                                file,
                                firstDecodeError,
                                fallbackError || minimalBitmapError || retryBitmapError
                            );
                        }
                    }
                }
            }
        } else {
            // Navegadores sin createImageBitmap: usar Image + Canvas con rescate a 360px
            try {
                canvas = await decodeViaImageElement(file, activeTarget.width, activeTarget.height);
            } catch (imgError) {
                checkAborted(signal);
                firstDecodeError = imgError;
                try {
                    await new Promise((r) => setTimeout(r, 200));
                    checkAborted(signal);
                    activeTarget = calculateTargetDimensions(original.width, original.height, 360);
                    canvas = await decodeViaImageElement(file, activeTarget.width, activeTarget.height);
                    usedFallback = true;
                } catch (fallbackError) {
                    if (fallbackError?.name === "AbortError") throw fallbackError;
                    throw buildDecodeError(file, firstDecodeError, fallbackError);
                }
            }
        }

        checkAborted(signal);

        if (bitmap) {
            const maxAllowedDim = Math.max(activeTarget.width, activeTarget.height) + 4;
            const matchesExpected =
                Math.abs(bitmap.width - activeTarget.width) <= 4 &&
                Math.abs(bitmap.height - activeTarget.height) <= 4;
            const matchesSwapped =
                Math.abs(bitmap.width - activeTarget.height) <= 4 &&
                Math.abs(bitmap.height - activeTarget.width) <= 4;
            const isSafelyDownscaled =
                matchesExpected ||
                matchesSwapped ||
                (bitmap.width <= maxAllowedDim && bitmap.height <= maxAllowedDim && Math.max(bitmap.width, bitmap.height) <= 1024);

            if (!isSafelyDownscaled) {
                throw new Error("El navegador no redujo la foto de forma segura. Actualiza el navegador o toma una foto con menor resolución.");
            }

            const drawWidth = bitmap.width;
            const drawHeight = bitmap.height;
            activeTarget = { width: drawWidth, height: drawHeight };

            canvas = document.createElement("canvas");
            canvas.width = drawWidth;
            canvas.height = drawHeight;
            const context = canvas.getContext("2d", { alpha: false, desynchronized: true });
            if (!context) throw new Error("No hay memoria disponible para procesar la foto. Intenta nuevamente.");
            context.drawImage(bitmap, 0, 0, drawWidth, drawHeight);
            bitmap.close();
            bitmap = null;
        }

        const encodeQuality = usedFallback ? Math.min(quality, 0.55) : quality;
        const blob = await new Promise((resolve, reject) => {
            canvas.toBlob(
                (v) => v ? resolve(v) : reject(new Error("No se pudo comprimir la foto")),
                "image/jpeg",
                encodeQuality
            );
        });
        checkAborted(signal);
        const fileName = file.name ? file.name.replace(/\.[^/.]+$/, "") + ".jpg" : "foto_checkin.jpg";
        const result = new File([blob], fileName, { type: "image/jpeg", lastModified: Date.now() });
        result.optimizedInfo = {
            profile: usedFallback ? "FALLBACK" : profile.profile,
            profileLabel: usedFallback ? "Modo compatibilidad" : profile.label,
            originalSizeKB: Math.round(file.size / 1024),
            sizeKB: Math.round(blob.size / 1024),
            width: activeTarget.width,
            height: activeTarget.height,
        };
        return result;
    } finally {
        if (bitmap) {
            try { bitmap.close(); } catch (_) {}
        }
        if (canvas) { canvas.width = 0; canvas.height = 0; }
        clearCameraPending();
    }
};

// Memoria en sesión para coordenadas recientes válidas (evita demoras en campo)
const LOCATION_CACHE_KEY = "gl_checkin_location";
const LOCATION_MAX_AGE_MS = 2 * 60 * 1000;
let cachedLocation = null;
let cachedTimestamp = 0;

const isValidCoordinates = (latitude, longitude) => {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return false;
    // Rechazar "Null Island" (0, 0) devuelto por receptores sin señal real
    if (lat === 0 && lon === 0) return false;
    return true;
};

export const checkGpsPermissionState = async () => {
    try {
        if (typeof navigator === "undefined" || !navigator.permissions?.query) {
            return "unknown";
        }
        const status = await navigator.permissions.query({ name: "geolocation" });
        if (status?.state === "granted" || status?.state === "prompt" || status?.state === "denied") {
            return status.state;
        }
        return "unknown";
    } catch {
        return "unknown";
    }
};

export const getCachedLocation = () => {
    const now = Date.now();
    if (!cachedLocation) {
        try {
            const saved = JSON.parse(readSessionValue(LOCATION_CACHE_KEY));
            const age = saved && Number.isFinite(saved.timestamp) ? now - saved.timestamp : Infinity;
            if (
                saved &&
                age > -5000 &&
                age < LOCATION_MAX_AGE_MS &&
                isValidCoordinates(saved.location?.latitude, saved.location?.longitude)
            ) {
                cachedLocation = {
                    latitude: Number(saved.location.latitude),
                    longitude: Number(saved.location.longitude),
                    accuracy: saved.location.accuracy ?? null,
                };
                cachedTimestamp = saved.timestamp;
            }
        } catch { /* Coordenadas ausentes o inválidas. */ }
    }
    const currentAge = now - cachedTimestamp;
    if (
        cachedLocation &&
        currentAge > -5000 &&
        currentAge < LOCATION_MAX_AGE_MS &&
        isValidCoordinates(cachedLocation.latitude, cachedLocation.longitude)
    ) {
        return cachedLocation;
    }
    cachedLocation = null;
    cachedTimestamp = 0;
    return null;
};

/**
 * Obtención de ubicación ultra-robusta y tolerante a fallos para móviles:
 * 1. Intento de alta precisión (GPS por satélite).
 * 2. Fallback automático a precisión de red (antenas celulares / Wi-Fi).
 * 3. Escucha activa (watchPosition) en modo normal para chips GPS despertando.
 * 4. Respaldo de última ubicación válida de los últimos 2 minutos.
 * Aborta inmediatamente si el navegador devuelve PERMISSION_DENIED (code === 1).
 */
export const getLocation = async (options = {}) => {
    if (typeof window === "undefined" || !navigator.geolocation) {
        throw new Error("GEOLOCATION_NOT_SUPPORTED");
    }

    const fast = Boolean(options?.fast);
    const l1Timeout = fast ? 3500 : 7000;
    const l2Timeout = fast ? 2500 : 5000;
    const l3Timeout = 5000;
    let lastErrorCode = null;

    const saveAndReturn = (posOrCoords) => {
        const coords = posOrCoords?.coords || posOrCoords;
        if (!coords || !isValidCoordinates(coords.latitude, coords.longitude)) {
            return null;
        }
        const loc = {
            latitude: Number(coords.latitude),
            longitude: Number(coords.longitude),
            accuracy: Number.isFinite(Number(coords.accuracy)) ? Number(coords.accuracy) : null,
            altitude: coords.altitude !== null && coords.altitude !== undefined && Number.isFinite(Number(coords.altitude))
                ? Number(coords.altitude)
                : null,
            altitudeAccuracy: coords.altitudeAccuracy !== null && coords.altitudeAccuracy !== undefined && Number.isFinite(Number(coords.altitudeAccuracy))
                ? Number(coords.altitudeAccuracy)
                : null,
            speed: coords.speed !== null && coords.speed !== undefined && Number.isFinite(Number(coords.speed))
                ? Number(coords.speed)
                : null,
            heading: coords.heading !== null && coords.heading !== undefined && Number.isFinite(Number(coords.heading))
                ? Number(coords.heading)
                : null,
            gpsTimestamp: Number.isFinite(Number(posOrCoords?.timestamp)) ? Number(posOrCoords.timestamp) : Date.now(),
        };
        cachedLocation = loc;
        cachedTimestamp = Date.now();
        writeSessionValue(LOCATION_CACHE_KEY, JSON.stringify({ location: loc, timestamp: cachedTimestamp }));
        console.log("📍 Coordenadas GPS obtenidas exitosamente:", loc);
        return loc;
    };

    const tryPosition = (highAccuracy, timeoutMs, maxAgeMs) => {
        return new Promise((res, rej) => {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    if (!pos?.coords || !isValidCoordinates(pos.coords.latitude, pos.coords.longitude)) {
                        const err = new Error("INVALID_COORDS");
                        err.code = 2;
                        return rej(err);
                    }
                    res(pos);
                },
                (err) => rej(err),
                {
                    enableHighAccuracy: highAccuracy,
                    timeout: timeoutMs,
                    maximumAge: maxAgeMs,
                }
            );
        });
    };

    // 1. Intentar GPS de alta precisión (satelital)
    try {
        console.log(`📡 Solicitando GPS (Nivel 1 - Alta precisión, ${l1Timeout}ms)...`);
        const coords = await tryPosition(true, l1Timeout, 15000);
        const saved = saveAndReturn(coords);
        if (saved) return saved;
    } catch (err1) {
        if (err1?.code === 1) {
            // En Android 12+ con "ubicación aproximada" permitida, enableHighAccuracy:true
            // puede fallar con code 1 aunque el permiso esté en "granted"; solo en ese caso probar Nivel 2.
            const permState = await checkGpsPermissionState();
            if (permState !== "granted") {
                throw new Error("PERMISSION_DENIED");
            }
        }
        if (err1?.code) lastErrorCode = err1.code;
        console.warn("⚠️ GPS alta precisión falló o demoró, intentando Nivel 2 (Red/Wi-Fi)...", err1?.message || err1);
    }

    // 2. Intentar ubicación por red móvil / Wi-Fi
    try {
        console.log(`📡 Solicitando ubicación (Nivel 2 - Red/Wi-Fi, ${l2Timeout}ms)...`);
        const coords = await tryPosition(false, l2Timeout, 60000);
        const saved = saveAndReturn(coords);
        if (saved) return saved;
    } catch (err2) {
        if (err2?.code === 1) throw new Error("PERMISSION_DENIED");
        if (err2?.code) lastErrorCode = err2.code;
        console.warn("⚠️ Ubicación por red falló...", err2?.message || err2);
    }

    // 3. Escucha activa (watchPosition) solo en modo normal (omitida en fast retry)
    if (!fast) {
        try {
            const watchCoords = await new Promise((res, rej) => {
                let watchId = null;
                let settled = false;
                const finish = (fn, val) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
                    fn(val);
                };

                const timer = setTimeout(() => {
                    const timeoutErr = new Error("TIMEOUT");
                    timeoutErr.code = 3;
                    finish(rej, timeoutErr);
                }, l3Timeout);

                watchId = navigator.geolocation.watchPosition(
                    (pos) => {
                        if (!pos?.coords || !isValidCoordinates(pos.coords.latitude, pos.coords.longitude)) {
                            return;
                        }
                        finish(res, pos);
                    },
                    (err) => {
                        if (err?.code === 1) {
                            finish(rej, err);
                            return;
                        }
                        if (err?.code) lastErrorCode = err.code;
                        console.log("watchPosition esperando señal de GPS...", err?.code);
                    },
                    {
                        enableHighAccuracy: false,
                        timeout: l3Timeout,
                        maximumAge: 30000,
                    }
                );
            });
            const saved = saveAndReturn(watchCoords);
            if (saved) return saved;
        } catch (err3) {
            if (err3?.code === 1) throw new Error("PERMISSION_DENIED");
            if (err3?.code) lastErrorCode = err3.code;
            console.warn("⚠️ watchPosition agotó tiempo:", err3?.message || err3);
        }
    }

    // 4. Última ubicación válida reciente en caché (hasta 2 min)
    const cached = getCachedLocation();
    if (cached) {
        console.log("📍 Utilizando ubicación reciente en caché:", cached);
        return cached;
    }

    // Si fallaron todos los niveles, propagar el motivo real (TIMEOUT vs POSITION_UNAVAILABLE)
    console.error("❌ No se pudo obtener ubicación en ningún nivel. lastErrorCode:", lastErrorCode);
    if (lastErrorCode === 1) throw new Error("PERMISSION_DENIED");
    if (lastErrorCode === 3) throw new Error("TIMEOUT");
    throw new Error("POSITION_UNAVAILABLE");
};

const haversineMeters = (lat1, lng1, lat2, lng2) => {
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const isLikelyMobileDevice = () => {
    if (typeof navigator === "undefined") return false;
    const ua = String(navigator.userAgent || "");
    if (/Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua)) return true;
    return false;
};

const isIntegerAccuracy = (acc) =>
    acc !== null && Number.isFinite(acc) && Math.abs(acc - Math.round(acc)) < 1e-6;

/**
 * Verificación Anti-Fake-GPS para Web / PWA en móviles.
 * Cuando el GPS reporta alta precisión (<20m) en un smartphone, toma una segunda
 * lectura fresca (maximumAge: 0) para detectar coordenadas congeladas bit-a-bit
 * con precisión/altitud artificial típicas de apps Fake GPS en Android.
 * En PC / Wi-Fi / ubicación gruesa (>=25m) no bloquea para evitar falsos positivos.
 */
export const verifyLocationIntegrity = async (firstLocation, options = {}) => {
    const isMobile = typeof options.isMobile === "boolean" ? options.isMobile : isLikelyMobileDevice();
    const toFinite = (val) => (val !== null && val !== undefined && val !== "" && Number.isFinite(Number(val)) ? Number(val) : null);
    const acc = toFinite(firstLocation?.accuracy);
    const baseMeta = {
        accuracy: acc,
        altitude: toFinite(firstLocation?.altitude),
        altitudeAccuracy: toFinite(firstLocation?.altitudeAccuracy),
        speed: toFinite(firstLocation?.speed),
        heading: toFinite(firstLocation?.heading),
        gpsTimestamp: toFinite(firstLocation?.gpsTimestamp) ?? Date.now(),
        sampleCount: 1,
        driftMeters: null,
        timestampDeltaMs: null,
        isExactZeroDrift: false,
        isMobile,
        isMockFlag: firstLocation?.isMockFlag === true,
        isVpnFlag: firstLocation?.isVpnFlag === true,
        source: firstLocation?.source || "web",
    };

    const signals = [];
    if (baseMeta.isMockFlag) {
        return {
            ...firstLocation,
            locationMeta: baseMeta,
            spoofDetected: true,
            spoofSignals: ["FAKE_GPS_MOCK_FLAG"],
            spoofReason: "Se detectó una aplicación de ubicación simulada (Fake GPS). Desactívala para registrar tu visita.",
        };
    }

    if (!isMobile || !firstLocation || !isValidCoordinates(firstLocation.latitude, firstLocation.longitude)) {
        return { ...firstLocation, locationMeta: baseMeta, spoofDetected: false, spoofSignals: [], spoofReason: null };
    }

    // Precisión exactamente 0m en smartphone real es una firma directa de emulación GPS
    if (acc === 0) {
        return {
            ...firstLocation,
            locationMeta: baseMeta,
            spoofDetected: true,
            spoofSignals: ["ZERO_ACCURACY"],
            spoofReason: "Se detectó una señal GPS artificial (precisión 0 m). Desactiva cualquier app de ubicación falsa e intenta de nuevo.",
        };
    }

    // No penalizar ubicaciones de red/Wi-Fi gruesas (>= 20m)
    if (acc === null || acc >= 20 || typeof navigator === "undefined" || !navigator.geolocation) {
        return { ...firstLocation, locationMeta: baseMeta, spoofDetected: false, spoofSignals: [], spoofReason: null };
    }

    const delayMs = Number.isFinite(options.sampleDelayMs) ? options.sampleDelayMs : 950;
    const sampleTimeoutMs = Number.isFinite(options.sampleTimeoutMs) ? options.sampleTimeoutMs : 2200;

    let secondPos = null;
    try {
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        secondPos = await new Promise((res, rej) => {
            navigator.geolocation.getCurrentPosition(
                (pos) => res(pos),
                (err) => rej(err),
                { enableHighAccuracy: true, timeout: sampleTimeoutMs, maximumAge: 0 }
            );
        });
    } catch {
        // Sin segunda muestra fresca: no bloquear, enviar solo metadatos de la primera lectura
    }

    if (secondPos?.coords && isValidCoordinates(secondPos.coords.latitude, secondPos.coords.longitude)) {
        const secondTs = Number.isFinite(Number(secondPos.timestamp)) ? Number(secondPos.timestamp) : Date.now();
        const tsDelta = Math.abs(secondTs - baseMeta.gpsTimestamp);
        const drift = haversineMeters(
            Number(firstLocation.latitude),
            Number(firstLocation.longitude),
            Number(secondPos.coords.latitude),
            Number(secondPos.coords.longitude)
        );
        const exactZeroDrift = tsDelta >= 500 && drift === 0;
        baseMeta.sampleCount = 2;
        baseMeta.driftMeters = Number(drift.toFixed(4));
        baseMeta.timestampDeltaMs = Math.round(tsDelta);
        baseMeta.isExactZeroDrift = exactZeroDrift;

        const hasFakeAlt = (baseMeta.altitude === null || baseMeta.altitude === 0) && baseMeta.altitudeAccuracy === null;
        if (exactZeroDrift && acc < 15 && isIntegerAccuracy(acc) && acc <= 10 && hasFakeAlt) {
            signals.push("STATIC_ARTIFICIAL_MOCK");
            return {
                ...firstLocation,
                locationMeta: baseMeta,
                spoofDetected: true,
                spoofSignals: signals,
                spoofReason: `Se detectó una posible app de Fake GPS (coordenadas congeladas y precisión artificial de ${Math.round(acc)} m). Desactívala e intenta con tu GPS real.`,
            };
        }
        if (exactZeroDrift && acc < 15) {
            signals.push("ZERO_DRIFT_SUSPECT");
        }
    }

    return {
        ...firstLocation,
        locationMeta: baseMeta,
        spoofDetected: false,
        spoofSignals: signals,
        spoofReason: null,
    };
};