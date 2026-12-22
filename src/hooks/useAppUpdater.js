import { useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { socket } from '../shared/lib/socket';
import { CAMERA_PENDING_KEY, CHECKIN_DRAFT_KEY } from '../features/checkinout/utils/checkinSession';

const LOCAL_STORAGE_KEY = 'autopartes_installed_build_time';
const LOCAL_STORAGE_VERSION_KEY = 'autopartes_installed_version';
const LAST_RELOAD_BUILD_KEY = 'autopartes_last_forced_build';
const LAST_RELOAD_TS_KEY = 'autopartes_last_forced_ts';
const RELOAD_COOLDOWN_MS = 60 * 1000;
const CHECK_INTERVAL_MS = 2.5 * 60 * 1000; // Verificación periódica cada 2.5 minutos
// Build time real incrustado en este bundle JS durante `vite build`
/* global __APP_BUILD_TIME__ */
const RUNNING_BUNDLE_BUILD_TIME =
  typeof __APP_BUILD_TIME__ !== 'undefined' && __APP_BUILD_TIME__
    ? String(__APP_BUILD_TIME__)
    : '';
// Pantallas donde recargar destruye cotización o historial activo.
const ALWAYS_PROTECTED_PATHS = ['/newquotes', '/clientebusqueda'];

/**
 * Al volver de la cámara nativa el navegador dispara visibilitychange con la RAM al mínimo.
 * Recargar en ese instante (o sin internet) pierde la foto / lanza ERR_INTERNET_DISCONNECTED.
 * En /visitlog solo bloqueamos recarga si hay cámara pendiente o borrador activo; si está
 * limpia, permitimos actualizar la app al volver de otras apps para no quedar en versión vieja.
 */
const isReloadUnsafe = (path) => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const normalized = String(path || '').toLowerCase();
  try {
    if (sessionStorage.getItem(CAMERA_PENDING_KEY)) return true;
    if (
      (normalized === '/visitlog' || normalized.startsWith('/visitlog/')) &&
      sessionStorage.getItem(CHECKIN_DRAFT_KEY)
    ) {
      return true;
    }
  } catch (_) {
    if (normalized === '/visitlog' || normalized.startsWith('/visitlog/')) return true;
  }
  return ALWAYS_PROTECTED_PATHS.some((p) => normalized === p || normalized.startsWith(p + '/'));
};

/**
 * Hook para Auto-Refresh Inteligente (100% Automático y Seguro)
 * Sin ningún modal ni botón para evitar problemas con fuentes gigantes de Android.
 * 
 * Criterios de actualización inteligente:
 * 1. Si está en el Login ('/' o '/login'): Se recarga de inmediato de forma transparente.
 * 2. Si el vendedor bloquea el teléfono o minimiza la app: Al volver a desbloquearla
 *    (visibilitychange: visible), se refresca sola con la última versión limpia sin interrumpirle nada.
 * 3. Si está navegando o cambiando de menú: Se aplica el refresh al cambiar de página
 *    para que nunca le corte una cotización ni formulario en progreso.
 */
export function useAppUpdater() {
  const location = useLocation();
  const locationRef = useRef(location.pathname);
  locationRef.current = location.pathname;

  const prevPathRef = useRef(location.pathname);
  const pendingUpdateRef = useRef(null);
  const isReloadingRef = useRef(false);
  const checkingRef = useRef(false);
  const justResumedRef = useRef(false);
  const resumeTimerRef = useRef(null);

  /**
   * Ejecuta la purga total de caché y recarga limpia de la aplicación
   */
  const performCleanReload = useCallback(async (remoteData) => {
    if (isReloadingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      pendingUpdateRef.current = remoteData || pendingUpdateRef.current;
      console.log('⚠️ [AutoUpdater] Sin conexión: recarga pospuesta hasta recuperar internet.');
      return;
    }
    isReloadingRef.current = true;
    const targetBuild = String(remoteData?.buildTime || Date.now());
    try {
      sessionStorage.setItem(LAST_RELOAD_BUILD_KEY, targetBuild);
      sessionStorage.setItem(LAST_RELOAD_TS_KEY, String(Date.now()));
    } catch (_) {}

    console.log('🔄 [AutoUpdater] Ejecutando refresh limpio y automático hacia versión:', remoteData?.version);

    try {
      // 1. Guardar la nueva versión en localStorage PRIMERO para evitar bucle de recarga
      if (remoteData?.buildTime) {
        localStorage.setItem(LOCAL_STORAGE_KEY, String(remoteData.buildTime));
      } else {
        localStorage.setItem(LOCAL_STORAGE_KEY, String(Date.now()));
      }
      if (remoteData?.version) {
        localStorage.setItem(LOCAL_STORAGE_VERSION_KEY, String(remoteData.version));
      }

      // 2. Activar el Service Worker nuevo y purgar cachés anteriores para que nunca
      //    sirva un index.html o chunk obsoleto al volver a la PWA desde otras apps.
      if (typeof navigator !== 'undefined' && navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.update().catch(() => {});
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          if (reg.active) {
            reg.active.postMessage({ type: 'PURGE_ALL_CACHE' });
            reg.active.postMessage({ type: 'SKIP_WAITING' });
          }
        }
      }
      if (typeof caches !== 'undefined' && caches.keys) {
        const keys = await caches.keys().catch(() => []);
        await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})));
      }

      // 3. Desconectar socket limpiamente para evitar polling huérfano con error 400
      try {
        socket.disconnect();
      } catch (_) {}

    } catch (err) {
      console.warn('⚠️ [AutoUpdater] Error durante la purga preliminar:', err);
    }

    // 4. Recarga limpia con cache-busting (_v=) para saltarse caché HTTP heurística de Nginx
    if (typeof window !== 'undefined') {
      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('_v', targetBuild);
        window.location.replace(nextUrl.toString());
        return;
      } catch (_) {}
      window.location.reload();
    }
  }, []);

  /**
   * Consulta el archivo /version.json sin usar caché de red.
   * `allowReloadWithDraft`: usado al seleccionar un cliente en /visitLog (antes de tomar foto)
   * para asegurar la versión más reciente sin perder al cliente elegido.
   */
  const checkForUpdates = useCallback(async ({ allowReloadWithDraft = false, onBeforeReload = null } = {}) => {
    if (checkingRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    // Si ya había una actualización pendiente y el caller autoriza recarga segura conservando borrador
    if (allowReloadWithDraft && pendingUpdateRef.current) {
      let hasCameraPending = false;
      try { hasCameraPending = Boolean(sessionStorage.getItem(CAMERA_PENDING_KEY)); } catch (_) {}
      if (!hasCameraPending) {
        const updateToApply = pendingUpdateRef.current;
        pendingUpdateRef.current = null;
        try { onBeforeReload?.(); } catch (_) {}
        performCleanReload(updateToApply);
        return;
      }
    }

    checkingRef.current = true;
    try {
      const response = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache'
        }
      });

      if (!response.ok) return;

      const remoteData = await response.json();
      const remoteBuildStr = remoteData?.buildTime ? String(remoteData.buildTime) : '';
      const installedBuildTime = localStorage.getItem(LOCAL_STORAGE_KEY);
      const installedVersion = localStorage.getItem(LOCAL_STORAGE_VERSION_KEY);

      // Si tenemos el buildTime real incrustado en este bundle JS, comparamos contra la
      // verdad en memoria (nunca confiamos solo en localStorage, que pudo quedar desfasado
      // si Nginx devolvió index.html cacheado).
      let isNewerBuild = false;
      if (RUNNING_BUNDLE_BUILD_TIME && remoteBuildStr) {
        isNewerBuild = remoteBuildStr !== RUNNING_BUNDLE_BUILD_TIME;
        if (!isNewerBuild) {
          localStorage.setItem(LOCAL_STORAGE_KEY, RUNNING_BUNDLE_BUILD_TIME);
        }
      } else {
        if (!installedBuildTime) {
          localStorage.setItem(LOCAL_STORAGE_KEY, remoteBuildStr || String(Date.now()));
          localStorage.setItem(LOCAL_STORAGE_VERSION_KEY, remoteData.version || '2.4.0');
          return;
        }
        isNewerBuild = Boolean(remoteBuildStr && Number(remoteBuildStr) > Number(installedBuildTime));
      }

      const isNewerVersion = remoteData.version && installedVersion && remoteData.version !== installedVersion;

      if (isNewerBuild || isNewerVersion) {
        // Guardia anti-bucle: si ya intentamos recargar a este build hace < 60s, esperar
        try {
          const lastForcedBuild = sessionStorage.getItem(LAST_RELOAD_BUILD_KEY);
          const lastForcedTs = Number(sessionStorage.getItem(LAST_RELOAD_TS_KEY) || 0);
          if (lastForcedBuild && lastForcedBuild === remoteBuildStr && Date.now() - lastForcedTs < RELOAD_COOLDOWN_MS) {
            return;
          }
        } catch (_) {}

        if (pendingUpdateRef.current && pendingUpdateRef.current.buildTime === remoteData.buildTime) {
          return;
        }
        console.log('🚀 [AutoUpdater] Nueva versión detectada en servidor:', remoteBuildStr || remoteData.version || 'latest');

        let hasCameraPending = false;
        try {
          hasCameraPending = Boolean(sessionStorage.getItem(CAMERA_PENDING_KEY));
        } catch (_) {}
        const currentPath = locationRef.current;
        const isProtected = isReloadUnsafe(currentPath);
        const isPendingOnly = hasCameraPending || (isProtected && !allowReloadWithDraft);

      // En Login o pantalla segura (o al seleccionar cliente en /visitLog), actualizar al instante.
      if (!isPendingOnly) {
        console.log('🟢 [AutoUpdater] Aplicando refresh limpio hacia versión:', remoteBuildStr);
        try { onBeforeReload?.(); } catch (_) {}
        performCleanReload(remoteData);
        return;
      }

        // 🟢 Criterio 2: Si el usuario acaba de desbloquear el teléfono o volver a la app
        // (salvo que vuelva de la cámara o esté en el check-in: ahí se pospone)
        if (justResumedRef.current && !isReloadUnsafe(currentPath)) {
          console.log('🟢 [AutoUpdater] Teléfono desbloqueado / app restaurada. Aplicando refresh limpio...');
          performCleanReload(remoteData);
          return;
        }

        // 🟢 Criterio 3: En cualquier otra vista activa (ej: cotización en progreso),
        // guardamos la actualización pendiente para aplicarla al cambiar de página
        console.log('⏳ [AutoUpdater] Cotización o pantalla activa. Actualización pospuesta hasta cambio de menú o bloqueo de pantalla.');
        pendingUpdateRef.current = remoteData;
      }
    } catch (err) {
      console.warn('⚠️ [AutoUpdater] No se pudo verificar version.json:', err);
    } finally {
      checkingRef.current = false;
    }
  }, [performCleanReload]);

  /**
   * Criterio 3: Detección de navegación o cambio de menú
   */
  useEffect(() => {
    if (prevPathRef.current !== location.pathname) {
      const from = prevPathRef.current;
      const to = location.pathname;
      prevPathRef.current = to;

      if (pendingUpdateRef.current && !isReloadUnsafe(to)) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        console.log(`🚀 [AutoUpdater] Navegando de "${from}" a "${to}". Aplicando refresh automático con última versión...`);
        const updateToApply = pendingUpdateRef.current;
        pendingUpdateRef.current = null;
        performCleanReload(updateToApply);
      }
    }
  }, [location.pathname, performCleanReload]);

  /**
   * Monitoreo de eventos: visibilidad, periodicidad y WebSocket
   */
  useEffect(() => {
    const healLegacyServiceWorker = async () => {
      if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const expectedToken = RUNNING_BUNDLE_BUILD_TIME
        ? `v=${encodeURIComponent(String(RUNNING_BUNDLE_BUILD_TIME))}`
        : '';
      if (!expectedToken) return;

      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) {
          const activeUrl = reg?.active?.scriptURL || '';
          const waitingUrl = reg?.waiting?.scriptURL || '';
          const hasMatchingActive = Boolean(activeUrl && activeUrl.includes(expectedToken));
          const hasMatchingWaiting = Boolean(waitingUrl && waitingUrl.includes(expectedToken));

          if (!hasMatchingActive) {
            const expectedCacheName = `autopartes-pwa-v20-${String(RUNNING_BUNDLE_BUILD_TIME)}`;
            if (typeof caches !== 'undefined' && caches.keys) {
              const keys = await caches.keys();
              await Promise.all(
                keys.filter((k) => k !== expectedCacheName).map((k) => caches.delete(k).catch(() => {}))
              );
            }
            reg.active?.postMessage({ type: 'PURGE_ALL_CACHE', keepCache: expectedCacheName });
            if (reg.waiting) {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
            if (!hasMatchingWaiting) {
              await reg.update().catch(() => {});
            }
          } else if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        }
      } catch {
        // Silencioso si el navegador restringe acceso a Service Worker / Storage
      }
    };

    // 1. Verificación inicial al cargar (solo si hay red, SIN cancelar el registro de listeners)
    if (typeof navigator === 'undefined' || navigator.onLine) {
      checkForUpdates();
      healLegacyServiceWorker();
    }

    // 2. Verificación periódica en segundo plano
    const interval = setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        checkForUpdates();
      }
    }, CHECK_INTERVAL_MS);

    // 3. Criterio 2: Evento visibilitychange (bloquear/desbloquear o minimizar/volver)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        // Si ya teníamos una actualización pendiente detectada mientras trabajaba
        if (pendingUpdateRef.current) {
          // Volver de la cámara o sin conexión: no recargar encima del flujo.
          if (isReloadUnsafe(locationRef.current)) return;
          if (typeof navigator !== 'undefined' && !navigator.onLine) return;
          console.log('🟢 [AutoUpdater] Pantalla desbloqueada con actualización pendiente. Aplicando refresh limpio...');
          const updateToApply = pendingUpdateRef.current;
          pendingUpdateRef.current = null;
          performCleanReload(updateToApply);
          return;
        }

        // Si no había pendiente, marcamos bandera temporal y comprobamos en servidor
        justResumedRef.current = true;
        if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = setTimeout(() => {
          justResumedRef.current = false;
        }, 10000); // 10 segundos de ventana de desbloqueo seguro

        if (typeof navigator !== 'undefined' && navigator.onLine) {
          checkForUpdates();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // 3b. Al recuperar señal móvil o despertar la radio tras arranque en frío
    const handleOnline = () => {
      checkForUpdates();
      healLegacyServiceWorker();
    };
    window.addEventListener('online', handleOnline);

    // 4. Señal remota por WebSocket o verificación explícita al seleccionar cliente
    const handleRemoteSignal = (event) => {
      const detail = event?.detail || {};
      console.log('⚡ [AutoUpdater] Verificación de versión solicitada.');
      checkForUpdates({
        allowReloadWithDraft: Boolean(detail.allowReloadWithDraft),
        onBeforeReload: typeof detail.onBeforeReload === 'function' ? detail.onBeforeReload : null,
      });
    };
    window.addEventListener('app:check_updates_now', handleRemoteSignal);

    // 5. Utilidad de prueba para la consola de desarrollo
    window.__triggerAppUpdateMock = (newVersion = '2.5.0-mock') => {
      const mockData = { version: newVersion, buildTime: Date.now() + 100000 };
      if (locationRef.current === '/' || locationRef.current === '/login' || justResumedRef.current) {
        performCleanReload(mockData);
      } else {
        pendingUpdateRef.current = mockData;
        console.log('🧪 [AutoUpdater Mock] Actualización pendiente registrada. Cambia de menú o bloquea/desbloquea la pantalla para ver el refresh.');
      }
    };

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('app:check_updates_now', handleRemoteSignal);
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
      delete window.__triggerAppUpdateMock;
    };
  }, [checkForUpdates, performCleanReload]);

  return {
    checkForUpdates,
    performCleanReload,
    isUpdateAvailable: false,
  };
}
