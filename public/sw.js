const CACHE_NAME = 'autopartes-pwa-v20-__SW_BUILD_VERSION__';
const MAX_STATIC_CACHE_ENTRIES = 80;
const APP_SHELL_KEY = '/index.html';

const OFFLINE_FALLBACK_HTML = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Sin conexión — Autopartes App</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: linear-gradient(160deg, #0e572b 0%, #126c36 55%, #0b4a24 100%);
      color: #ffffff;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      background: #ffffff;
      color: #1a202c;
      border-radius: 24px;
      padding: 28px 24px;
      width: 100%;
      max-width: 360px;
      text-align: center;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
    }
    .badge {
      display: inline-block;
      background: #fef2f2;
      color: #b91c1c;
      font-size: 11px;
      font-weight: 800;
      padding: 5px 12px;
      border-radius: 999px;
      margin-bottom: 14px;
      letter-spacing: 0.4px;
    }
    h1 { font-size: 20px; font-weight: 800; margin-bottom: 8px; color: #0f172a; }
    p { font-size: 14px; line-height: 1.5; color: #475569; margin-bottom: 22px; }
    button {
      width: 100%;
      border: none;
      border-radius: 14px;
      background: #126c36;
      color: #ffffff;
      font-size: 15px;
      font-weight: 700;
      padding: 14px 18px;
      cursor: pointer;
    }
    button:active { opacity: 0.88; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">SIN CONEXIÓN</div>
    <h1>No pudimos conectar con Autopartes</h1>
    <p>Verifica tu conexión a Wi-Fi o datos móviles e intenta ingresar nuevamente.</p>
    <button onclick="window.location.reload()">Reintentar conexión</button>
  </div>
  <script>
    window.addEventListener('online', function () { window.location.reload(); });
  </script>
</body>
</html>`;

async function trimCache(cacheName, maxItems) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxItems) {
      // FIFO: eliminar las entradas más antiguas para mantener bajo el uso de almacenamiento y RAM
      const deleteCount = keys.length - maxItems;
      for (let i = 0; i < deleteCount; i++) {
        await cache.delete(keys[i]);
      }
    }
  } catch (err) {
    console.warn('[SW] Error al recortar caché:', err);
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        fetch('/?sw_install=' + Date.now(), { cache: 'no-store' })
          .then((res) => {
            const ct = (res?.headers?.get('content-type') || '').toLowerCase();
            if (res && res.status === 200 && ct.includes('text/html')) {
              return cache.put(APP_SHELL_KEY, res.clone());
            }
          })
          .catch(() => {})
      )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'PURGE_ALL_CACHE') {
    const keepCache = event.data.keepCache ? String(event.data.keepCache) : '';
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(
          keys
            .filter((key) => !keepCache || key !== keepCache)
            .map((key) => caches.delete(key))
        )
      ).then(() => {
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({ success: true });
        }
      })
    );
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 1. Solo interceptar peticiones GET
  if (request.method !== 'GET') return;

  // 2. Ignorar peticiones a microservicios, APIs externas, recursos públicos subidos y WebSockets
  if (
    url.pathname.includes('/authModule/') ||
    url.pathname.includes('/quoteModule/') ||
    url.pathname.includes('/reportModule/') ||
    url.pathname.includes('/catalogModule/') ||
    url.pathname.includes('/api/') ||
    url.pathname.startsWith('/public/') ||
    url.pathname.includes('/socket.io') ||
    url.origin !== self.location.origin
  ) {
    return;
  }

  // 2.1 Ignorar en desarrollo (Vite HMR, recargas locales de módulos y depuración)
  if (
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.search.includes('t=') ||
    url.search.includes('import')
  ) {
    return;
  }

  // 3. Archivos estáticos inmutables (/assets/* con hash, fuentes, iconos): Cache-First con validación MIME
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.webp') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.ico')
  ) {
    event.respondWith(
      caches.match(request)
        .then((cachedResponse) => {
          if (cachedResponse) {
            const cachedType = (cachedResponse.headers.get('content-type') || '').toLowerCase();
            if (!cachedType.includes('text/html') || url.pathname.endsWith('.html')) {
              return cachedResponse;
            }
            caches.open(CACHE_NAME).then((cache) => cache.delete(request));
          }
          return fetch(request).then((networkResponse) => {
            const contentType = (networkResponse?.headers?.get('content-type') || '').toLowerCase();
            const isAssetScriptOrStyle =
              url.pathname.startsWith('/assets/') ||
              url.pathname.endsWith('.js') ||
              url.pathname.endsWith('.mjs') ||
              url.pathname.endsWith('.css');

            // Si Nginx SPA fallback devolvió index.html (text/html) para un chunk obsoleto/eliminado,
            // nunca cachearlo ni entregarlo como JS/CSS.
            if (isAssetScriptOrStyle && contentType.includes('text/html')) {
              return new Response(null, { status: 404, statusText: 'Asset Not Found' });
            }

            if (networkResponse && networkResponse.status === 200) {
              const responseToCache = networkResponse.clone();
              caches.open(CACHE_NAME)
                .then(async (cache) => {
                  await cache.put(request, responseToCache);
                  trimCache(CACHE_NAME, MAX_STATIC_CACHE_ENTRIES);
                })
                .catch(() => {});
            }
            return networkResponse;
          });
        })
        .catch(async () => {
          // Si el fetch falla (offline o error de red), intentar devolver caché existente
          const fallbackCache = await caches.match(request);
          if (fallbackCache) return fallbackCache;
          // Retornar una Response válida para evitar TypeError: Failed to convert value to 'Response'
          return new Response(null, { status: 404, statusText: 'Not Found' });
        })
    );
    return;
  }

  // 4. Navegación principal (HTML): Network-First sin HTTP cache para evitar index.html obsoleto.
  //    Reintenta hasta 2 veces (350ms y 800ms) por si la radio móvil despertaba al volver de otra app,
  //    salta de inmediato a APP_SHELL_KEY si el equipo está offline, y cachea SOLO una copia canónica.
  if (request.mode === 'navigate') {
    const isOfflineNow = () =>
      typeof self !== 'undefined' && self.navigator && self.navigator.onLine === false;

    const fetchFreshHtml = (attempt = 0) => {
      if (isOfflineNow()) {
        return Promise.reject(new Error('OFFLINE_FAST_PATH'));
      }
      return fetch(request, { cache: 'no-store' })
        .then((res) => {
          const ct = (res?.headers?.get('content-type') || '').toLowerCase();
          if (!res || res.status !== 200 || !ct.includes('text/html')) {
            throw new Error('INVALID_HTML_RESPONSE');
          }
          return res;
        })
        .catch((err) => {
          if (isOfflineNow() || attempt >= 2) throw err;
          const delayMs = attempt === 0 ? 350 : 800;
          return new Promise((resolve) => setTimeout(resolve, delayMs)).then(() =>
            fetchFreshHtml(attempt + 1)
          );
        });
    };

    event.respondWith(
      fetchFreshHtml(0)
        .then((networkResponse) => {
          const responseForShell = networkResponse.clone();
          caches.open(CACHE_NAME)
            .then((cache) => cache.put(APP_SHELL_KEY, responseForShell))
            .catch(() => {});
          return networkResponse;
        })
        .catch(async () => {
          const cachedHtml =
            (await caches.match(APP_SHELL_KEY)) ||
            (await caches.match('/'));
          if (cachedHtml) return cachedHtml;
          return new Response(OFFLINE_FALLBACK_HTML, {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          });
        })
    );
  }
});


// ═══════════════════════════════════════════════════════════════════════
// 5. Web Push Notifications (Nivel 2 - Windows, Android & iOS PWA)
// ═══════════════════════════════════════════════════════════════════════

self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (_) {
      data = {
        title: 'Grupo León',
        body: event.data.text() || 'Tienes una nueva notificación.',
      };
    }
  } else {
    data = {
      title: 'Grupo León',
      body: 'Nueva actualización en el sistema de cotizaciones.',
    };
  }

  const title = data.title || 'Grupo León - Notificación';
  const options = {
    body: data.body || 'Tienes una nueva actualización en cotizaciones.',
    icon: data.icon || '/icon-192.png',
    badge: data.badge || '/icon-192.png',
    vibrate: data.vibrate || [200, 100, 200],
    tag: data.tag || 'grupo-leon-quote-notification',
    renotify: true,
    requireInteraction: false,
    data: data.data || { url: '/historyquotes' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'close') {
    return;
  }

  const notifData = event.notification.data || {};
  const targetUrl = notifData.url || '/historyquotes';
  const quoteId = notifData.quoteId || null;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // 1. Si ya existe una ventana abierta de la app, enfocarla y navegar
      for (const client of clientList) {
        if ('focus' in client) {
          if (client.url && client.url.includes(self.location.origin)) {
            client.postMessage({ type: 'NAVIGATE_TO', url: targetUrl, quoteId });
            return client.focus();
          }
        }
      }
      // 2. Si la app estaba cerrada, abrir una nueva ventana
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
