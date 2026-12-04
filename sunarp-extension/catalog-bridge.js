(() => {
  if (typeof window.__autopartesSunarpBridgeCleanup === "function") {
    try {
      window.__autopartesSunarpBridgeCleanup();
    } catch {
      // continuar con registro limpio
    }
  }

  const safeSendRuntimeMessage = (payload, callback) => {
    try {
      chrome.runtime.sendMessage(payload, (response) => {
        const err = chrome.runtime.lastError;
        if (err) {
          callback?.({ ok: false, message: err.message });
          return;
        }
        callback?.(response);
      });
    } catch (error) {
      const msg = String(error?.message || "");
      const friendly = /context invalidated/i.test(msg)
        ? "La extensión SUNARP se actualizó o recargó. Presiona F5 en esta pestaña para reconectarla."
        : msg || "No se pudo comunicar con la extensión SUNARP.";
      callback?.({ ok: false, message: friendly });
    }
  };

  const onWindowMessage = (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const message = event.data || {};

    if (message.type === "AUTOPARTES_SUNARP_PING") {
      safeSendRuntimeMessage({ type: "SUNARP_PING" }, (response) => {
        if (!response?.ok) {
          window.postMessage(
            {
              type: "AUTOPARTES_SUNARP_ERROR",
              requestId: String(message.requestId || ""),
              message: response?.message || "No se pudo conectar con la extensión SUNARP."
            },
            window.location.origin
          );
          return;
        }
        window.postMessage(
          {
            type: "AUTOPARTES_SUNARP_PONG",
            requestId: String(message.requestId || ""),
            version: String(response.version || "")
          },
          window.location.origin
        );
      });
      return;
    }

    if (message.type === "AUTOPARTES_SUNARP_CANCEL") {
      safeSendRuntimeMessage(
        {
          type: "SUNARP_LOOKUP_CANCEL",
          requestId: String(message.requestId || "")
        },
        () => {}
      );
      return;
    }

    if (message.type !== "AUTOPARTES_SUNARP_START") return;

    safeSendRuntimeMessage(
      {
        type: "SUNARP_LOOKUP_START",
        requestId: String(message.requestId || ""),
        placa: String(message.placa || "")
      },
      (response) => {
        if (!response?.ok) {
          window.postMessage(
            {
              type: "AUTOPARTES_SUNARP_ERROR",
              requestId: String(message.requestId || ""),
              message: response?.message || "No se pudo iniciar la extensión."
            },
            window.location.origin
          );
          return;
        }
        window.postMessage(
          {
            type: "AUTOPARTES_SUNARP_ACK",
            requestId: String(message.requestId || "")
          },
          window.location.origin
        );
      }
    );
  };

  const onRuntimeMessage = (message) => {
    if (message?.type === "SUNARP_TAB_CLOSED") {
      window.postMessage(
        {
          type: "AUTOPARTES_SUNARP_CLOSED",
          requestId: String(message.requestId || "")
        },
        window.location.origin
      );
      return;
    }
    if (message?.type === "SUNARP_IMAGE_ONLY") {
      window.postMessage(
        {
          type: "AUTOPARTES_SUNARP_IMAGE_ONLY",
          requestId: String(message.requestId || "")
        },
        window.location.origin
      );
      return;
    }
    if (message?.type === "SUNARP_RESULT_IMAGE") {
      window.postMessage(
        {
          type: "AUTOPARTES_SUNARP_RESULT_IMAGE",
          requestId: String(message.requestId || ""),
          placa: String(message.placa || ""),
          dataUrl: String(message.dataUrl || "")
        },
        window.location.origin
      );
      return;
    }
    if (message?.type !== "SUNARP_MODEL_RESULT") return;
    window.postMessage(
      {
        type: "AUTOPARTES_SUNARP_RESULT",
        requestId: String(message.requestId || ""),
        placa: String(message.placa || ""),
        marca: String(message.marca || ""),
        modelo: String(message.modelo || "")
      },
      window.location.origin
    );
  };

  window.addEventListener("message", onWindowMessage);
  try {
    chrome.runtime.onMessage.addListener(onRuntimeMessage);
  } catch {
    // contexto invalidado
  }

  window.__autopartesSunarpBridgeCleanup = () => {
    window.removeEventListener("message", onWindowMessage);
    try {
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
    } catch {
      // contexto invalidado
    }
  };

  try {
    window.postMessage({ type: "AUTOPARTES_SUNARP_READY" }, window.location.origin);
  } catch {
    // ignorar si document aún está inicializando
  }
})();
