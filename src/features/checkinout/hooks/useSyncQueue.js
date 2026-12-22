import { useEffect, useCallback, useState, useRef } from "react";
import { useToast } from "@chakra-ui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "../../auth/stores/useAuthStore";
import {
  getQueue,
  removeFromQueue,
  clearAllQueue,
  updateQueueItem,
  QUEUE_STATUS,
  isUnsynced,
  belongsToVendor,
  stripQueueItemBlobs,
  VISIT_QUEUE_CHANGED_EVENT,
} from "../services/visitLogQueue";
import { createBulkVisitLogs } from "../services/visitLogService";

const SYNC_INTERVAL_MS = 45 * 1000;

/**
 * Agrupa ítems en lotes de hasta `maxBatchSize` sin dividir nunca registros
 * que comparten el mismo `visitGroupId` (ej. IN + OUT de la misma visita).
 */
const buildAtomicBatches = (items, maxBatchSize) => {
  const batches = [];
  const consumed = new Set();
  let currentBatch = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (consumed.has(item.id)) continue;

    const unit = item.visitGroupId
      ? items.filter(
          (candidate) =>
            !consumed.has(candidate.id) &&
            candidate.visitGroupId === item.visitGroupId
        )
      : [item];

    unit.forEach((u) => consumed.add(u.id));

    if (currentBatch.length > 0 && currentBatch.length + unit.length > maxBatchSize) {
      batches.push(currentBatch);
      currentBatch = [];
    }

    currentBatch.push(...unit);

    if (currentBatch.length >= maxBatchSize) {
      batches.push(currentBatch);
      currentBatch = [];
    }
  }

  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }
  return batches;
};

const filterForCurrentVendor = (items, username, salesEmployeeCode) => {
  if (!username && !salesEmployeeCode) return items || [];
  return (items || []).filter((item) =>
    belongsToVendor(item, username, salesEmployeeCode)
  );
};

export const useSyncQueue = ({ enabled = true } = {}) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const username = useAuthStore((s) => s.username);
  const salesEmployeeCode = useAuthStore((s) => s.salesEmployeeCode);
  const [pendingCount, setPendingCount] = useState(0);
  const [queueItems, setQueueItems] = useState([]);
  const [isSyncing, setIsSyncing] = useState(false);

  const isSyncingRef = useRef(false);
  // Se leen dentro de syncPending/refreshQueue para no recrear callbacks en cada cambio.
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const vendorRef = useRef({ username, salesEmployeeCode });
  vendorRef.current = { username, salesEmployeeCode };

  const refreshQueue = useCallback(async () => {
    try {
      const items = await getQueue();
      const scoped = filterForCurrentVendor(
        items,
        vendorRef.current.username,
        vendorRef.current.salesEmployeeCode
      );
      const sortedItems = scoped.sort((a, b) => a.id - b.id);
      const lightItems = stripQueueItemBlobs(sortedItems);
      setPendingCount(lightItems.filter(isUnsynced).length);
      setQueueItems(lightItems);
    } catch (error) {
      // Ignorar silenciosamente si el navegador bloquea el almacenamiento local
    }
  }, []);

  const syncPending = useCallback(async (forceAll = false) => {
    if (isSyncingRef.current) return;
    if (!enabledRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return;
    }

    const { username: currentUser, salesEmployeeCode: currentCode } = vendorRef.current;

    isSyncingRef.current = true;
    try {
      const allItems = await getQueue();
      const items = filterForCurrentVendor(allItems, currentUser, currentCode);

      if (!items || items.length === 0) {
        setPendingCount(0);
        setQueueItems([]);
        return;
      }

      let syncedCount = 0;

      // Limpieza inmediata de items ya sincronizados y recuperación de bloqueos en SYNCING
      const STUCK_SYNCING = 30 * 1000;
      const now = Date.now();
      for (const item of items) {
        if (item.status === QUEUE_STATUS.SYNCED) {
          await removeFromQueue(item.id);
          continue;
        }
        if (
          item.status === QUEUE_STATUS.SYNCING &&
          now - (item._syncStartedAt || item._queuedAt || 0) > STUCK_SYNCING
        ) {
          await updateQueueItem(item.id, {
            status: QUEUE_STATUS.PENDING,
            errorMessage: null,
          });
        }
      }

      const freshAll = await getQueue();
      const currentItems = filterForCurrentVendor(freshAll, currentUser, currentCode);
      if (!currentItems || currentItems.length === 0) {
        setPendingCount(0);
        setQueueItems([]);
        return;
      }

      // Orden cronológico por ID (equivale al orden en que el vendedor marcó)
      const sortedQueue = currentItems.sort((a, b) => a.id - b.id);

      // Filtrar items listos para enviar respetando dependencias (IN antes que su OUT)
      const itemsToProcess = [];
      for (const item of sortedQueue) {
        if (item.status === QUEUE_STATUS.SYNCED) {
          await removeFromQueue(item.id);
          continue;
        }
        if (item.status === QUEUE_STATUS.SYNCING) continue;

        // Si no se fuerza sincronización total, omitir items marcados para revisión o fallidos
        if (
          (item.status === QUEUE_STATUS.NEEDS_REVIEW || item.status === "FAILED") &&
          !forceAll
        ) {
          continue;
        }

        if (item.type === "OUT") {
          const matchingIn = sortedQueue.find(
            (i) =>
              i.type === "IN" &&
              i.id < item.id &&
              (item.visitGroupId
                ? i.visitGroupId === item.visitGroupId
                : i.storeName === item.storeName)
          );

          // Si el Check-In aún no viajó y tampoco entra en esta tanda, se posterga
          if (
            matchingIn &&
            matchingIn.status !== QUEUE_STATUS.SYNCED &&
            !itemsToProcess.some((i) => i.id === matchingIn.id)
          ) {
            console.warn(`⏳ Postergando Check-Out de "${item.storeName}": esperando Check-In.`);
            await updateQueueItem(item.id, {
              status: QUEUE_STATUS.PENDING,
              errorMessage: "Esperando sincronización previa de Check-In",
            });
            continue;
          }
        }

        itemsToProcess.push(item);
      }

      if (itemsToProcess.length === 0) {
        await refreshQueue();
        return;
      }

      setIsSyncing(true);
      console.log(`🔄 Sincronizando ${itemsToProcess.length} check-in(s)/out(s) pendientes...`);
      const configuredBatchSize = Number.parseInt(import.meta.env.VITE_SYNC_BATCH_SIZE, 10);
      const batchSize = Number.isFinite(configuredBatchSize)
        ? Math.min(100, Math.max(1, configuredBatchSize))
        : 30;

      const batches = buildAtomicBatches(itemsToProcess, batchSize);

      for (const batch of batches) {
        const batchFormData = new FormData();
        const logsArray = [];
        const validBatch = [];

        for (const item of batch) {
          const { id, _queuedAt, _syncStartedAt, status, errorMessage, ...data } = item;

          if (data.image && data.image.__type === "File") {
            try {
              if (!data.image.blob) {
                throw new Error("Blob de imagen ausente o inaccesible");
              }
              const safeName = data.image.name || "foto_checkin.jpg";
              const safeMime = data.image.mime || "image/jpeg";
              try {
                const file = new File([data.image.blob], safeName, { type: safeMime });
                batchFormData.append(`image_${data.uuid}`, file);
              } catch {
                batchFormData.append(`image_${data.uuid}`, data.image.blob, safeName);
              }
              delete data.image;
            } catch (fileErr) {
              console.error(`❌ Error leyendo foto local del item ${item.id}:`, fileErr);
              await updateQueueItem(item.id, {
                status: "FAILED",
                errorMessage:
                  "No se pudo leer la fotografía almacenada localmente. Vuelve a registrar la visita o elimina este elemento.",
              });
              continue;
            }
          }

          await updateQueueItem(item.id, {
            status: QUEUE_STATUS.SYNCING,
            _syncStartedAt: Date.now(),
          });

          validBatch.push(item);
          logsArray.push(data);
        }

        if (logsArray.length === 0) continue;

        batchFormData.append("logs", JSON.stringify(logsArray));

        try {
          const response = await createBulkVisitLogs(batchFormData);
          const { syncedUuids = [], failedUuids = [] } = response;

          for (const item of validBatch) {
            if (syncedUuids.includes(item.uuid)) {
              // Sincronizado exitosamente en el servidor -> eliminar de la cola local inmediatamente
              await removeFromQueue(item.id);
              syncedCount++;
            } else {
              const failure = failedUuids.find((f) => f.uuid === item.uuid);
              const msg = failure?.reason || "No se pudo sincronizar el registro";

              // Si este Check-Out todavía tiene su Check-In hermano sin confirmar en la cola/lote,
              // NUNCA borrarlo como huérfano: dejarlo en PENDING hasta que el Check-In termine de subir.
              const hasUnsyncedMatchingIn =
                item.type === "OUT" &&
                sortedQueue.some(
                  (qItem) =>
                    qItem.id !== item.id &&
                    qItem.type === "IN" &&
                    qItem.status !== QUEUE_STATUS.SYNCED &&
                    !syncedUuids.includes(qItem.uuid) &&
                    (item.visitGroupId
                      ? qItem.visitGroupId === item.visitGroupId
                      : qItem.storeName === item.storeName)
                );

              if (hasUnsyncedMatchingIn) {
                console.warn(`⏳ Manteniendo Check-Out ${item.id} en cola esperando su Check-In previo.`);
                await updateQueueItem(item.id, {
                  status: QUEUE_STATUS.PENDING,
                  errorMessage: "Esperando sincronización previa de Check-In",
                });
                continue;
              }

              // Si es un Check-Out rechazado con "sin un Check-In previo" y NO tiene ningún Check-In hermano pendiente,
              // significa que la visita ya fue cerrada previamente en el servidor.
              if (item.type === "OUT" && msg.includes("sin un Check-In previo")) {
                console.log(`ℹ️ Check-Out ${item.id} conciliado con el servidor. Eliminando de cola.`);
                await removeFromQueue(item.id);
                syncedCount++;
                continue;
              }

              // Conflicto de Check-In activo en servidor: NO borrar en silencio ni contar como sincronizado,
              // porque podría tratarse de otra visita distinta. Marcar para revisión visible al vendedor.
              if (item.type === "IN" && msg.includes("Ya tienes un Check-In activo")) {
                console.warn(`⚠️ Check-In ${item.id} marcado para revisión por conflicto de Check-In activo.`);
                await updateQueueItem(item.id, {
                  status: QUEUE_STATUS.NEEDS_REVIEW,
                  errorMessage: `${msg}. Revisa o cierra tu visita activa para no perder este registro.`,
                });
                continue;
              }

              // Colisión exacta de UUID idempotente: el registro ya existe en el servidor
              if (item.type === "IN" && (msg.includes("VisitLog_uuid_key") || msg.includes("ya registrado"))) {
                console.log(`ℹ️ Check-In ${item.id} ya existía en el servidor (UUID). Eliminando de cola.`);
                await removeFromQueue(item.id);
                syncedCount++;
                continue;
              }

              const retryable = failure?.retryable !== false;
              await updateQueueItem(item.id, {
                status: retryable ? QUEUE_STATUS.PENDING : QUEUE_STATUS.NEEDS_REVIEW,
                errorMessage: msg,
              });
              console.error(`❌ Item ${item.id} no sincronizado (retryable=${retryable}):`, msg);
            }
          }
        } catch (err) {
          const status = err.response?.status;
          const isTransient =
            !err.response ||
            err.code === "ECONNABORTED" ||
            /Network|timeout/i.test(err.message || "") ||
            status === 401 ||
            status === 403 ||
            status === 408 ||
            status === 429 ||
            status >= 500;

          const msg = err.response?.data?.message || err.message || "Error del servidor";

          for (const item of validBatch) {
            await updateQueueItem(item.id, {
              status: isTransient ? QUEUE_STATUS.PENDING : QUEUE_STATUS.NEEDS_REVIEW,
              errorMessage: isTransient ? "Sin conexión o sesión expirada. Se reintentará." : msg,
            });
          }

          if (isTransient) break;
        }
      }

      await refreshQueue();

      if (syncedCount > 0) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["activeVisit"] }),
          queryClient.invalidateQueries({ queryKey: ["visitLogs"] }),
          queryClient.invalidateQueries({ queryKey: ["myVisitLogs"] }),
        ]);
      }

      if (syncedCount > 0 && enabledRef.current) {
        if (toast.isActive("sync-queue-success-toast")) {
          toast.close("sync-queue-success-toast");
        }
        toast({
          title: `${syncedCount} marca(s) sincronizada(s)`,
          description: "Se enviaron los registros de visita pendientes correctamente al servidor.",
          status: "success",
          duration: 3500,
          isClosable: true,
          position: "top",
        });
      }

      // Si quedaron ítems postergados del vendedor actual que ahora pueden enviarse, encadenar pasada adicional SOLO si hubo éxito previo
      if (syncedCount > 0) {
        const remainingAll = await getQueue();
        const remainingItems = filterForCurrentVendor(remainingAll, currentUser, currentCode);
        if (remainingItems.some((i) => i.status === QUEUE_STATUS.PENDING)) {
          setTimeout(() => {
            syncPending().catch(() => {});
          }, 1000);
        }
      }
    } catch (error) {
      console.warn("⚠️ No se pudo procesar la cola offline; se reintentará:", error?.message || error);
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, [toast, queryClient, refreshQueue]);

  const onSyncAll = useCallback(async () => {
    try {
      const currentAll = await getQueue();
      const current = filterForCurrentVendor(
        currentAll,
        vendorRef.current.username,
        vendorRef.current.salesEmployeeCode
      );
      for (const it of current) {
        if (it.status === QUEUE_STATUS.NEEDS_REVIEW || it.status === "FAILED") {
          await updateQueueItem(it.id, { status: QUEUE_STATUS.PENDING, errorMessage: null });
        }
      }
      await refreshQueue();
      await syncPending(true);
    } catch (e) {
      console.error("Error en onSyncAll:", e);
    }
  }, [refreshQueue, syncPending]);

  const retryItem = useCallback(async (id) => {
    await updateQueueItem(id, { status: QUEUE_STATUS.PENDING, errorMessage: null });
    await refreshQueue();
    syncPending(true);
  }, [refreshQueue, syncPending]);

  const retryGroup = useCallback(async (inId, outId) => {
    if (inId) await updateQueueItem(inId, { status: QUEUE_STATUS.PENDING, errorMessage: null });
    if (outId) await updateQueueItem(outId, { status: QUEUE_STATUS.PENDING, errorMessage: null });
    await refreshQueue();
    syncPending(true);
  }, [refreshQueue, syncPending]);

  const removeItem = useCallback(async (id) => {
    await removeFromQueue(id);
    await refreshQueue();
    queryClient.invalidateQueries({ queryKey: ["activeVisit"] });
    queryClient.invalidateQueries({ queryKey: ["visitLogs"] });
    queryClient.invalidateQueries({ queryKey: ["myVisitLogs"] });
  }, [refreshQueue, queryClient]);

  const clearAll = useCallback(async () => {
    await clearAllQueue();
    await refreshQueue();
    queryClient.invalidateQueries({ queryKey: ["activeVisit"] });
    queryClient.invalidateQueries({ queryKey: ["visitLogs"] });
    queryClient.invalidateQueries({ queryKey: ["myVisitLogs"] });
  }, [refreshQueue, queryClient]);

  useEffect(() => {
    if (toast.isActive("sync-queue-success-toast")) {
      toast.close("sync-queue-success-toast");
    }
    refreshQueue().catch(() => {});

    const onQueueChanged = () => {
      refreshQueue().catch(() => {});
    };
    window.addEventListener(VISIT_QUEUE_CHANGED_EVENT, onQueueChanged);

    if (!enabled) {
      return () => {
        window.removeEventListener(VISIT_QUEUE_CHANGED_EVENT, onQueueChanged);
      };
    }

    syncPending().catch(() => {});
    const onOnline = () => {
      syncPending().catch(() => {});
    };
    window.addEventListener("online", onOnline);

    const interval = setInterval(async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (isSyncingRef.current || !enabledRef.current) return;
      try {
        const allItems = await getQueue();
        const scoped = filterForCurrentVendor(
          allItems,
          vendorRef.current.username,
          vendorRef.current.salesEmployeeCode
        );
        const hasRetryable = scoped.some(
          (item) =>
            item.status === QUEUE_STATUS.PENDING ||
            item.status === QUEUE_STATUS.SYNCING ||
            item.status === QUEUE_STATUS.SYNCED
        );
        if (!hasRetryable) return;
        await syncPending();
      } catch {
        // Ignorar silenciosamente si el almacenamiento no está disponible
      }
    }, SYNC_INTERVAL_MS);

    return () => {
      window.removeEventListener(VISIT_QUEUE_CHANGED_EVENT, onQueueChanged);
      window.removeEventListener("online", onOnline);
      clearInterval(interval);
    };
  }, [enabled, username, salesEmployeeCode, syncPending, refreshQueue]);

  return {
    pendingCount,
    queueItems,
    isSyncing,
    syncPending,
    onSyncAll,
    retryItem,
    retryGroup,
    removeItem,
    clearAll,
    refreshQueue,
  };
};
