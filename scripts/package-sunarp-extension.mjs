import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");
const SOURCE_DIR = path.join(PROJECT_ROOT, "sunarp-extension");
const DIST_ROOT = path.join(PROJECT_ROOT, "dist-extension");
const UNPACKED_DIR = path.join(DIST_ROOT, "sunarp-extension");

const FORBIDDEN_EXTENSIONS = new Set([".pem", ".key", ".p12", ".pfx", ".env", ".crx"]);
const FORBIDDEN_SECRET_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  /\b(?:YUPAY_API_TOKEN|GEMINI_API_KEY|KODO_API_KEY|JWT_SECRET_KEY|REFRESH_TOKEN_SECRET|SAP_PASSWORD)\s*=/,
  /\bypk_[A-Za-z0-9]{16,}\b/,
  /\bkodo_live_[A-Za-z0-9]{16,}\b/,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
];

// Tabla CRC-32 estándar (IEEE 802.3) para generación reproducible de ZIP
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Construye un archivo ZIP estándar (DEFLATE) con rutas POSIX y fecha fija
 * para garantizar empaquetado 100% reproducible entre Windows, macOS y Linux.
 */
function buildDeterministicZip(entries) {
  const dosTime = 0; // 00:00:00
  const dosDate = ((2020 - 1980) << 9) | (1 << 5) | 1; // 2020-01-01
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.zipPath, "utf8");
    const uncompressed = entry.content;
    const compressed = zlib.deflateRawSync(uncompressed, { level: 9 });
    const checksum = crc32(uncompressed);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // General purpose flag (UTF-8)
    localHeader.writeUInt16LE(8, 8); // Compression method: DEFLATE
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra field length

    localParts.push(localHeader, nameBytes, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8
    centralHeader.writeUInt16LE(8, 10); // DEFLATE
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra length
    centralHeader.writeUInt16LE(0, 32); // Comment length
    centralHeader.writeUInt16LE(0, 34); // Disk start
    centralHeader.writeUInt16LE(0, 36); // Internal attrs
    centralHeader.writeUInt32LE(0, 38); // External attrs
    centralHeader.writeUInt32LE(offset, 42); // Local header offset

    centralParts.push(centralHeader, nameBytes);
    offset += localHeader.length + nameBytes.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0); // EOCD signature
  endRecord.writeUInt16LE(0, 4); // Disk number
  endRecord.writeUInt16LE(0, 6); // Central dir start disk
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDirectory.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20); // Comment length

  return Buffer.concat([...localParts, centralDirectory, endRecord]);
}

function collectManifestFiles(manifest) {
  const files = new Set(["manifest.json"]);

  if (manifest.background?.service_worker) {
    files.add(manifest.background.service_worker);
  }
  if (Array.isArray(manifest.content_scripts)) {
    for (const cs of manifest.content_scripts) {
      for (const jsFile of cs.js || []) files.add(jsFile);
      for (const cssFile of cs.css || []) files.add(cssFile);
    }
  }
  if (manifest.icons && typeof manifest.icons === "object") {
    for (const iconPath of Object.values(manifest.icons)) {
      if (typeof iconPath === "string") files.add(iconPath);
    }
  }
  if (manifest.action?.default_icon) {
    const icon = manifest.action.default_icon;
    if (typeof icon === "string") files.add(icon);
    else if (typeof icon === "object") {
      for (const iconPath of Object.values(icon)) {
        if (typeof iconPath === "string") files.add(iconPath);
      }
    }
  }
  if (manifest.action?.default_popup) {
    files.add(manifest.action.default_popup);
  }

  return [...files]
    .map((rel) => rel.replace(/\\/g, "/").replace(/^\/+/, ""))
    .sort((a, b) => a.localeCompare(b));
}

function assertSafeRelativeFile(relPath) {
  const absPath = path.resolve(SOURCE_DIR, relPath);
  if (!absPath.startsWith(SOURCE_DIR + path.sep)) {
    throw new Error(`Ruta fuera de sunarp-extension no permitida: ${relPath}`);
  }
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    throw new Error(`Archivo declarado en manifest.json no encontrado: ${relPath}`);
  }
  const ext = path.extname(relPath).toLowerCase();
  if (FORBIDDEN_EXTENSIONS.has(ext) || path.basename(relPath).startsWith(".env")) {
    throw new Error(`Archivo sensible no permitido en el paquete: ${relPath}`);
  }
  return absPath;
}

function scanForSecrets(relPath, buffer) {
  const text = buffer.toString("utf8");
  for (const pattern of FORBIDDEN_SECRET_PATTERNS) {
    if (pattern.test(text)) {
      throw new Error(`Se detectó un posible secreto o clave privada en ${relPath}; empaquetado cancelado.`);
    }
  }
}

function main() {
  const manifestPath = path.join(SOURCE_DIR, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`No existe ${manifestPath}`);
  }

  const manifestRaw = fs.readFileSync(manifestPath, "utf8");
  const manifest = JSON.parse(manifestRaw);

  if (manifest.manifest_version !== 3) {
    throw new Error(`Se esperaba manifest_version 3, se encontró ${manifest.manifest_version}`);
  }
  const version = String(manifest.version || "").trim();
  if (!/^\d+\.\d+\.\d+(?:\.\d+)?$/.test(version)) {
    throw new Error(`Versión inválida en manifest.json: "${version}"`);
  }

  const relativeFiles = collectManifestFiles(manifest);
  const entries = relativeFiles.map((relPath) => {
    const absPath = assertSafeRelativeFile(relPath);
    const content = fs.readFileSync(absPath);
    scanForSecrets(relPath, content);
    return { zipPath: relPath, absPath, content };
  });

  // Limpiar artefactos anteriores para garantizar una salida limpia
  fs.rmSync(DIST_ROOT, { recursive: true, force: true });
  fs.mkdirSync(UNPACKED_DIR, { recursive: true });

  for (const entry of entries) {
    const dest = path.join(UNPACKED_DIR, entry.zipPath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, entry.content);
  }

  const zipName = `sunarp-extension-v${version}.zip`;
  const zipPath = path.join(DIST_ROOT, zipName);
  const zipBuffer = buildDeterministicZip(entries);
  fs.writeFileSync(zipPath, zipBuffer);

  const sha256 = crypto.createHash("sha256").update(zipBuffer).digest("hex");

  console.log(
    JSON.stringify(
      {
        ok: true,
        name: manifest.name,
        version,
        unpackedDir: UNPACKED_DIR,
        zipPath,
        zipBytes: zipBuffer.length,
        sha256,
        files: entries.map((e) => ({ file: e.zipPath, bytes: e.content.length })),
      },
      null,
      2
    )
  );
}

main();
