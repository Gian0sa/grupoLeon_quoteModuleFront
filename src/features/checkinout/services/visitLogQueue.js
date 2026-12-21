import { openDB } from "idb";

const DB_NAME = "checkin-offline-db";
const STORE_NAME = "pending-checkins";
export const VISIT_QUEUE_CHANGED_EVENT = "gl-visit-queue-changed";

let memoryQueue = [];
let nextMemoryId = 1000000000;
let flushingMemoryPromise = null;

export const notifyVisitQueueChanged = () => {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    try {
      window.dispatchEvent(new CustomEvent(VISIT_QUEUE_CHANGED_EVENT));
    } catch {
      // Fallback para entornos sin CustomEvent
    }
  }
};

const getDB = async () => {
  try {
    if (typeof window === "undefined" || !window.indexedDB) return null;
    return await openDB(DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, {
            keyPath: "id",
            autoIncrement: true,
          });
        }
      },
    });
  } catch (err) {
    return null;
  }
};

// Reconcilia ítems guardados en memoria cuando IndexedDB vuelve a estar disponible
const flushMemoryQueueToDB = async (db) => {
  if (!db || memoryQueue.length === 0) return;
  if (flushingMemoryPromise) {
    await flushingMemoryPromise;
    return;
  }
  flushingMemoryPromise = (async () => {
    const snapshot = [...memoryQueue];
    const remaining = [];
    for (const item of snapshot) {
      try {
        const { id: _memId, ...rest } = item;
        await db.add(STORE_NAME, rest);
      } catch {
        remaining.push(item);
      }
    }
    memoryQueue = remaining;
  })();
  try {
    await flushingMemoryPromise;
  } finally {
    flushingMemoryPromise = null;
  }
};

/**
 * Elimina los File/Blob binarios de los ítems para evitar retener decenas de
 * fotografías en memoria de React (SyncQueueProvider). Conserva metadatos livianos.
 */
export const stripQueueItemBlobs = (items) => {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    if (!item || typeof item !== "object") return item;
    const { image, ...rest } = item;
    if (image && image.__type === "File") {
      return {
        ...rest,
        hasImage: true,
        imageName: image.name || null,
        imageSize: image.blob?.size ?? image.size ?? null,
      };
    }
    return {
      ...rest,
      hasImage: Boolean(item.hasImage || item.existingImageUrl),
      imageName: item.imageName || null,
      imageSize: item.imageSize ?? null,
    };
  });
};

/**
 * Obtiene el objeto de imagen binario (File/Blob) directamente desde IndexedDB
 * (o memoria de respaldo) para un ítem específico de la cola.
 */
export const getQueueItemBlob = async (id) => {
  try {
    const db = await getDB();
    if (db) {
      const item = await db.get(STORE_NAME, id);
      if (item?.image?.__type === "File") return item.image;
    }
  } catch {
    // fallback a memoryQueue
  }
  const memItem = memoryQueue.find((i) => i.id === id);
  return memItem?.image?.__type === "File" ? memItem.image : null;
};

// FormData → objeto guardable en IndexedDB (preserva el File/Blob)
export const formDataToStorable = async (formData) => {
  const obj = {};
  for (const [key, value] of formData.entries()) {
    if (value instanceof File) {
      obj[key] = {
        __type: "File",
        blob: value,
        name: value.name,
        mime: value.type,
      };
    } else {
      obj[key] = value;
    }
  }
  return obj;
};

// Objeto de IndexedDB → FormData para reenviar al backend
export const storableToFormData = (obj) => {
  const fd = new FormData();
  for (const [key, value] of Object.entries(obj)) {
    if (value?.__type === "File") {
      try {
        const file = new File([value.blob], value.name || "foto_checkin.jpg", {
          type: value.mime || "image/jpeg",
        });
        fd.append(key, file);
      } catch {
        fd.append(key, value.blob, value.name || "foto_checkin.jpg");
      }
    } else {
      fd.append(key, value);
    }
  }
  return fd;
};

export const addToQueue = async (formData) => {
  const storable = await formDataToStorable(formData);
  try {
    const db = await getDB();
    if (db) {
      await flushMemoryQueueToDB(db);
      const id = await db.add(STORE_NAME, {
        ...storable,
        status: "PENDING",
        _queuedAt: Date.now(),
      });
      console.log("📦 Check-in guardado offline con id:", id);
      notifyVisitQueueChanged();
      return id;
    }
  } catch (err) {
    // fallback
  }
  const id = nextMemoryId++;
  memoryQueue.push({
    id,
    ...storable,
    status: "PENDING",
    _queuedAt: Date.now(),
  });
  notifyVisitQueueChanged();
  return id;
};

export const getQueue = async () => {
  try {
    const db = await getDB();
    if (db) {
      await flushMemoryQueueToDB(db);
      const dbItems = await db.getAll(STORE_NAME);
      if (memoryQueue.length > 0) {
        return [...dbItems, ...memoryQueue];
      }
      return dbItems;
    }
  } catch (err) {
    // fallback
  }
  return [...memoryQueue];
};

export const removeFromQueue = async (id) => {
  try {
    const db = await getDB();
    if (db) {
      await db.delete(STORE_NAME, id);
    }
  } catch (err) {
    // fallback
  }
  memoryQueue = memoryQueue.filter((item) => item.id !== id);
};

export const clearAllQueue = async () => {
  try {
    const db = await getDB();
    if (db) {
      await db.clear(STORE_NAME);
    }
  } catch (err) {
    // fallback
  }
  memoryQueue = [];
};

export const getQueueCount = async () => {
  try {
    const db = await getDB();
    if (db) {
      await flushMemoryQueueToDB(db);
      const dbCount = await db.count(STORE_NAME);
      return dbCount + memoryQueue.length;
    }
  } catch (err) {
    // fallback
  }
  return memoryQueue.length;
};

export const updateQueueItem = async (id, updates) => {
  let updatedInDb = false;
  try {
    const db = await getDB();
    if (db) {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const item = await store.get(id);
      if (item) {
        Object.assign(item, updates);
        await store.put(item);
        updatedInDb = true;
      }
      await tx.done;
    }
  } catch (err) {
    // fallback
  }
  if (!updatedInDb) {
    const item = memoryQueue.find((i) => i.id === id);
    if (item) {
      Object.assign(item, updates);
    }
  }
};

// Estados de un ítem en cola.
// PENDING / SYNCING → se reintentan solos.
// NEEDS_REVIEW      → el servidor lo rechazó por regla de negocio. NO se borra
//                     automáticamente ni se reintenta a ciegas: requiere que el
//                     vendedor o un admin lo concilie, para no perder la visita.
export const QUEUE_STATUS = {
  PENDING: "PENDING",
  SYNCING: "SYNCING",
  SYNCED: "SYNCED",
  NEEDS_REVIEW: "NEEDS_REVIEW",
};

// Un ítem sigue "en vuelo" mientras no esté confirmado por el servidor.
export const isUnsynced = (item) => item.status !== QUEUE_STATUS.SYNCED;

const norm = (v) => String(v ?? "").trim().toLowerCase();
const isValidCode = (c) => c !== null && c !== undefined && String(c).trim() !== "" && String(c).trim() !== "null" && String(c).trim() !== "undefined";

// El vendedor se identifica sin distinguir mayúsculas y aceptando el código SAP
// como respaldo: al reiniciar sesión el nombre puede volver con otra grafía y
// antes eso volvía "invisible" su propia cola.
export const belongsToVendor = (item, vendorName, vendorCode) => {
  if (isValidCode(vendorCode) && isValidCode(item.vendorCode) && norm(item.vendorCode) === norm(vendorCode)) {
    return true;
  }
  return !!vendorName && norm(item.vendorName) === norm(vendorName);
};

/**
 * Devuelve los ítems del vendedor que aún no están confirmados por el servidor.
 * Es la base de la regla "si hay algo en vuelo, se encola" de useVisitSubmit.
 */
export const getUnsyncedForVendor = async (vendorName, vendorCode) => {
  const queue = await getQueue();
  return queue
    .filter((i) => belongsToVendor(i, vendorName, vendorCode) && isUnsynced(i))
    .sort((a, b) => a.id - b.id);
};

/**
 * Fusiona el estado del servidor con la cola local para decidir si hay un
 * Check-In abierto. La cola manda sobre el servidor porque puede contener marcas
 * que aún no viajaron.
 */
export const getActiveVisitState = async (vendorName, serverActiveVisitData, vendorCode) => {
  let hasActiveCheckIn = serverActiveVisitData?.active || false;
  let activeVisit = serverActiveVisitData?.visit || null;

  const queue = await getQueue();
  const vendorQueue = queue
    .filter((item) => belongsToVendor(item, vendorName, vendorCode))
    .sort((a, b) => a.id - b.id);

  for (const item of vendorQueue) {
    // Un ítem ya confirmado no aporta: el servidor ya lo refleja.
    if (item.status === QUEUE_STATUS.SYNCED) continue;

    if (item.type === "IN") {
      hasActiveCheckIn = true;
      activeVisit = {
        id: `local-${item.id}`,
        storeName: item.storeName,
        sapCode: item.sapCode || null,
        newClientId: item.newClientId || null,
        latitude: item.latitude,
        longitude: item.longitude,
        createdAt: item.createdAt || item._queuedAt || Date.now(),
        visitGroupId: item.visitGroupId || null,
        visitPurpose: item.visitPurpose || null,
        clientSegment: item.clientSegment || null,
        lastPurchaseDate: item.lastPurchaseDate || null,
        daysSinceLastPurchase:
          item.daysSinceLastPurchase !== undefined && item.daysSinceLastPurchase !== null && item.daysSinceLastPurchase !== ""
            ? Number(item.daysSinceLastPurchase)
            : null,
        isLocal: true,
        status: item.status || QUEUE_STATUS.PENDING,
        needsReview: item.status === QUEUE_STATUS.NEEDS_REVIEW,
        errorMessage: item.errorMessage || null,
      };
    } else if (item.type === "OUT") {
      hasActiveCheckIn = false;
      activeVisit = null;
    }
  }

  return {
    active: hasActiveCheckIn,
    visit: activeVisit,
    lastAutoClosedVisit: serverActiveVisitData?.lastAutoClosedVisit || null,
  };
};

/**
 * visitGroupId del Check-In abierto, para que el Check-Out se empareje con él.
 * Busca primero en la cola local y cae al dato del servidor.
 */
export const getOpenVisitGroupId = async (vendorName, vendorCode, serverActiveVisit) => {
  const queue = await getQueue();
  const vendorQueue = queue
    .filter((item) => belongsToVendor(item, vendorName, vendorCode))
    .sort((a, b) => a.id - b.id);

  let groupId = serverActiveVisit?.visitGroupId || null;
  for (const item of vendorQueue) {
    if (item.status === QUEUE_STATUS.SYNCED) continue;
    if (item.type === "IN") groupId = item.visitGroupId || groupId;
    else if (item.type === "OUT") groupId = null;
  }
  return groupId;
};