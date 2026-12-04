const SUNARP_URL = "https://consultavehicular.sunarp.gob.pe/consulta-vehicular/inicio";
const LOOKUP_KEY_PREFIX = "sunarpLookup:";
const APP_URL_PATTERNS = [
  "https://app.autopartes.pe/*",
  "https://pruebas.autopartes.pe/*",
  "http://localhost/*",
  "http://127.0.0.1/*"
];
const activeRequests = new Map();

function getStorageArea() {
  return chrome.storage?.session || chrome.storage.local;
}

function activeRequestKey(appTabId, requestId) {
  return `${appTabId}:${requestId}`;
}

function lookupKey(tabId) {
  return `${LOOKUP_KEY_PREFIX}${tabId}`;
}

async function saveLookup(tabId, lookup) {
  await getStorageArea().set({
    [lookupKey(tabId)]: { ...lookup, updatedAt: Date.now() }
  });
}

async function getLookup(tabId) {
  const key = lookupKey(tabId);
  const stored = await getStorageArea().get(key);
  const item = stored[key] || null;
  if (item && item.updatedAt && Date.now() - item.updatedAt > 30 * 60 * 1000) {
    await getStorageArea().remove(key).catch(() => {});
    return null;
  }
  return item;
}

async function removeLookup(tabId) {
  await getStorageArea().remove(lookupKey(tabId));
}

async function injectBridgeIntoOpenTabs() {
  if (!chrome.scripting?.executeScript) return;
  try {
    const tabs = await chrome.tabs.query({ url: APP_URL_PATTERNS });
    for (const tab of tabs) {
      if (!Number.isInteger(tab.id)) continue;
      await chrome.scripting
        .executeScript({
          target: { tabId: tab.id },
          files: ["catalog-bridge.js"]
        })
        .catch(() => {});
    }
  } catch {
    // ignorar si aún no hay permisos o pestañas listas
  }
}

chrome.runtime.onInstalled.addListener(() => {
  injectBridgeIntoOpenTabs();
});

chrome.runtime.onStartup.addListener(() => {
  injectBridgeIntoOpenTabs();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "SUNARP_PING") {
    const version = chrome.runtime.getManifest?.().version || "1.0.4";
    sendResponse({ ok: true, version });
    return false;
  }

  if (message?.type === "SUNARP_LOOKUP_START") {
    const appTabId = sender.tab?.id;
    const requestId = String(message.requestId || "");
    const placa = String(message.placa || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
    if (!Number.isInteger(appTabId) || !requestId || placa.length < 5 || placa.length > 8) {
      sendResponse({ ok: false, message: "La placa o la pestaña de origen no son válidas." });
      return false;
    }
    const requestKey = activeRequestKey(appTabId, requestId);
    const activeRequest = { cancelled: false };
    activeRequests.set(requestKey, activeRequest);

    (async () => {
      let tabId = null;
      try {
        // Se crea inactiva; el content script puede completar la búsqueda sin traerla al frente.
        const tab = await chrome.tabs.create({ url: "about:blank", active: false });
        tabId = tab.id;
        if (activeRequest.cancelled) {
          await chrome.tabs.remove(tabId).catch(() => {});
          sendResponse({ ok: false, message: "La consulta fue cancelada." });
          return;
        }

        await saveLookup(tabId, { appTabId, placa, requestId, searchArmed: false });
        if (activeRequest.cancelled) {
          await removeLookup(tabId);
          await chrome.tabs.remove(tabId).catch(() => {});
          sendResponse({ ok: false, message: "La consulta fue cancelada." });
          return;
        }

        await chrome.tabs.update(tabId, { url: SUNARP_URL, active: false });
        sendResponse({ ok: true });
      } catch (error) {
        if (Number.isInteger(tabId)) {
          await removeLookup(tabId).catch(() => {});
          await chrome.tabs.remove(tabId).catch(() => {});
        }
        sendResponse({ ok: false, message: error.message });
      } finally {
        activeRequests.delete(requestKey);
      }
    })();
    return true;
  }

  if (message?.type === "SUNARP_PAGE_READY") {
    (async () => {
      const tabId = sender.tab?.id;
      const lookup = Number.isInteger(tabId) ? await getLookup(tabId) : null;
      if (lookup) {
        sendResponse({
          ok: true,
          placa: lookup.placa,
          searchArmed: Boolean(lookup.searchArmed)
        });
        return;
      }
      sendResponse({ ok: true, placa: "", searchArmed: false });
    })().catch((error) => sendResponse({ ok: false, message: error.message }));
    return true;
  }

  if (message?.type === "SUNARP_SEARCH_ARMED") {
    (async () => {
      const tabId = sender.tab?.id;
      if (Number.isInteger(tabId)) {
        const lookup = await getLookup(tabId);
        if (lookup) {
          await saveLookup(tabId, { ...lookup, searchArmed: true });
        }
      }
      sendResponse({ ok: true });
    })().catch((error) => sendResponse({ ok: false, message: error.message }));
    return true;
  }

  if (message?.type === "SUNARP_MODEL_FOUND") {
    (async () => {
      const tabId = sender.tab?.id;
      const lookup = Number.isInteger(tabId) ? await getLookup(tabId) : null;
      if (lookup) {
        try {
          await chrome.tabs.sendMessage(lookup.appTabId, {
            type: "SUNARP_MODEL_RESULT",
            requestId: lookup.requestId,
            placa: lookup.placa,
            marca: String(message.marca || "").slice(0, 80),
            modelo: String(message.modelo || "").slice(0, 120)
          });
        } finally {
          await removeLookup(tabId);
          await chrome.tabs.remove(tabId).catch(() => {});
        }
      }
      sendResponse({ ok: true });
    })().catch((error) => sendResponse({ ok: false, message: error.message }));
    return true;
  }

  if (message?.type === "SUNARP_RESULT_IMAGE") {
    (async () => {
      const tabId = sender.tab?.id;
      const lookup = Number.isInteger(tabId) ? await getLookup(tabId) : null;
      const dataUrl = String(message.dataUrl || "");
      if (lookup && dataUrl.startsWith("data:image/")) {
        try {
          await chrome.tabs.sendMessage(lookup.appTabId, {
            type: "SUNARP_RESULT_IMAGE",
            requestId: lookup.requestId,
            placa: lookup.placa,
            dataUrl
          });
        } finally {
          await removeLookup(tabId);
          await chrome.tabs.remove(tabId).catch(() => {});
        }
      }
      sendResponse({ ok: true });
    })().catch((error) => sendResponse({ ok: false, message: error.message }));
    return true;
  }

  if (message?.type === "SUNARP_IMAGE_ONLY") {
    (async () => {
      const tabId = sender.tab?.id;
      const lookup = Number.isInteger(tabId) ? await getLookup(tabId) : null;
      if (lookup) {
        await chrome.tabs
          .sendMessage(lookup.appTabId, {
            type: "SUNARP_IMAGE_ONLY",
            requestId: lookup.requestId
          })
          .catch(() => {});
      }
      sendResponse({ ok: true });
    })().catch((error) => sendResponse({ ok: false, message: error.message }));
    return true;
  }

  if (message?.type === "SUNARP_LOOKUP_CANCEL") {
    const appTabId = sender.tab?.id;
    const requestId = String(message.requestId || "");
    const activeRequest = activeRequests.get(activeRequestKey(appTabId, requestId));
    if (activeRequest) activeRequest.cancelled = true;

    (async () => {
      const stored = await getStorageArea().get(null);
      const matches = Object.entries(stored).filter(([key, lookup]) =>
        key.startsWith(LOOKUP_KEY_PREFIX) &&
        lookup?.appTabId === appTabId &&
        lookup?.requestId === requestId
      );
      for (const [key] of matches) {
        const tabId = Number(key.slice(LOOKUP_KEY_PREFIX.length));
        await removeLookup(tabId);
        await chrome.tabs.remove(tabId).catch(() => {});
      }
      sendResponse({ ok: true });
    })().catch((error) => sendResponse({ ok: false, message: error.message }));
    return true;
  }

  if (message?.type === "SUNARP_LOOKUP_EXPIRED") {
    (async () => {
      if (Number.isInteger(sender.tab?.id)) {
        await removeLookup(sender.tab.id);
        await chrome.tabs.remove(sender.tab.id).catch(() => {});
      }
      sendResponse({ ok: true });
    })().catch((error) => sendResponse({ ok: false, message: error.message }));
    return true;
  }

  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  (async () => {
    const lookup = await getLookup(tabId);
    if (lookup) {
      await chrome.tabs.sendMessage(lookup.appTabId, {
        type: "SUNARP_TAB_CLOSED",
        requestId: lookup.requestId
      }).catch(() => {});
    }
    await removeLookup(tabId);
  })().catch(() => {});
});
