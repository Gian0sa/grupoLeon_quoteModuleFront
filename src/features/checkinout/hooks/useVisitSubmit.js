import { useState, useRef } from "react";
import { useToast } from "@chakra-ui/react";
import { useCreateVisitLog } from "../../checkinout/hooks/mutations/visitLogMutations";
import { getLocation, verifyLocationIntegrity } from "../utils/deviceUtils";
import { useNavigate } from "react-router-dom";
import {
    addToQueue,
    getUnsyncedForVendor,
    getOpenVisitGroupId,
} from "../services/visitLogQueue";
import { sendDeviceTelemetry } from "../services/telemetryService";

const LOCATION_ERRORS = {
    GEOLOCATION_NOT_SUPPORTED: {
        title: "Geolocalización no disponible",
        description: "Tu navegador no soporta geolocalización",
    },
    PERMISSION_DENIED: {
        title: "Permiso de ubicación denegado",
        description:
            "Activa el permiso de ubicación en los ajustes del navegador o del teléfono (ícono de candado junto a la dirección web → Permisos → Ubicación → Permitir) y vuelve a intentarlo.",
    },
    POSITION_UNAVAILABLE: {
        title: "Ubicación no disponible",
        description: "No se pudo determinar tu ubicación. Verifica que el GPS esté encendido",
    },
    TIMEOUT: {
        title: "Tiempo agotado",
        description: "Tardó mucho en obtener la ubicación. Intenta de nuevo",
    },
};

const isRetryableVisitError = (error) => {
    if (!error?.response) return true;
    if (error.code === "ECONNABORTED" || /Network|timeout/i.test(error.message || "")) return true;
    const status = error.response.status;
    return status >= 500 || status === 408 || status === 429;
};

export function useVisitSubmit({
    username,
    userCode,
    hasActiveCheckIn,
    activeVisit,
    selectedClient,
    image,
    existingImageData,
    onGpsUpdate,
    onQueueUpdated,
}) {
    const [isSubmitting, setIsSubmitting] = useState(false);
    // `isSubmitting` solo bloquea el botón tras un re-render; en un teléfono un
    // doble toque rápido entra antes de eso. Este candado es síncrono.
    const inFlightRef = useRef(false);
    const lastGpsWarningTimeRef = useRef(0);
    const lastGpsErrorRef = useRef(null);
    const { mutate: createVisit, isLoading: isCreatingVisit, isPending } = useCreateVisitLog();
    const toast = useToast();
    const navigate = useNavigate();

    const validate = (type) => {
        if (type === "IN" && hasActiveCheckIn) {
            toast({
                title: "Check-In ya registrado",
                description: `Tienes un Check-In activo en "${activeVisit.storeName}" desde ${new Date(
                    activeVisit.createdAt
                ).toLocaleTimeString()}. Debes hacer Check-Out primero.`,
                status: "warning",
                duration: 5000,
                isClosable: true,
            });
            return false;
        }

        if (type === "OUT" && !hasActiveCheckIn) {
            toast({
                title: "Sin Check-In activo",
                description: "No tienes un Check-In abierto. Debes hacer Check-In primero.",
                status: "warning",
                duration: 4000,
                isClosable: true,
            });
            return false;
        }

        if (type === "IN" && !image) {
            const hasValidExisting = existingImageData?.hasImage && existingImageData?.isValid;
            if (!hasValidExisting) {
                toast({
                    title: "Imagen requerida",
                    description: "Debes subir una imagen para el Check-In",
                    status: "warning",
                    duration: 3000,
                    isClosable: true,
                });
                return false;
            }
        }

        if (!selectedClient) {
            toast({
                title: "Cliente requerido",
                description: "Debes buscar y seleccionar un cliente",
                status: "warning",
                duration: 3000,
                isClosable: true,
            });
            return false;
        }

        return true;
    };

    // Libera el candado síncrono junto con el estado visible del botón.
    const finishSubmit = () => {
        inFlightRef.current = false;
        setIsSubmitting(false);
    };

    const submit = async (type, { onSuccess, onError }) => {
        if (inFlightRef.current) {
            console.warn("Envío ignorado: ya hay una marca en curso");
            return;
        }
        if (!validate(type)) return;

        inFlightRef.current = true;
        setIsSubmitting(true);

        try {
            let location = null;
            let reviewReason = null;
            const now = Date.now();
            // Si el usuario ya fue advertido de falta de señal GPS en los últimos 30s,
            // se realiza primero un reintento rápido por si acaba de encender el GPS.
            const isGpsBypass = now - lastGpsWarningTimeRef.current < 30000;

            if (isGpsBypass) {
                try {
                    location = await getLocation({ fast: true });
                    lastGpsWarningTimeRef.current = 0;
                    lastGpsErrorRef.current = null;
                    reviewReason = null;
                    onGpsUpdate?.("ready", location?.accuracy ?? null);
                } catch (retryErr) {
                    const retryCode = retryErr?.message || lastGpsErrorRef.current || "POSITION_UNAVAILABLE";
                    if (retryCode === "PERMISSION_DENIED") {
                        lastGpsWarningTimeRef.current = 0;
                        lastGpsErrorRef.current = retryCode;
                        onGpsUpdate?.("denied", null);
                        void sendDeviceTelemetry("GPS_FAILURE", {
                            code: "PERMISSION_DENIED",
                            type,
                            phase: "retry",
                            storeName: selectedClient?.firstName || null,
                        });
                        toast({
                            title: LOCATION_ERRORS.PERMISSION_DENIED.title,
                            description: LOCATION_ERRORS.PERMISSION_DENIED.description,
                            status: "error",
                            duration: 8000,
                            isClosable: true,
                            position: "top",
                        });
                        finishSubmit();
                        return;
                    }

                    lastGpsWarningTimeRef.current = 0;
                    lastGpsErrorRef.current = null;
                    location = null;
                    reviewReason = "Sin ubicación: Confirmado por vendedor en interior / sin señal GPS";
                    onGpsUpdate?.("unavailable", null);
                    void sendDeviceTelemetry("GPS_BYPASS_USED", {
                        type,
                        lastError: retryCode,
                        storeName: selectedClient?.firstName || null,
                    });
                    toast({
                        title: "Registrando sin coordenadas",
                        description: "La marca se registrará sin GPS y quedará señalada para revisión.",
                        status: "info",
                        duration: 4000,
                        isClosable: true,
                        position: "top",
                    });
                }
            } else {
                try {
                    location = await getLocation();
                    lastGpsErrorRef.current = null;
                    onGpsUpdate?.("ready", location?.accuracy ?? null);
                } catch (locErr) {
                    const code = locErr?.message || "POSITION_UNAVAILABLE";
                    lastGpsErrorRef.current = code;
                    void sendDeviceTelemetry("GPS_FAILURE", {
                        code,
                        type,
                        storeName: selectedClient?.firstName || null,
                    });

                    if (code === "PERMISSION_DENIED") {
                        // Permiso denegado: no disfrazar como falta de señal en interiores
                        lastGpsWarningTimeRef.current = 0;
                        onGpsUpdate?.("denied", null);
                        toast({
                            title: LOCATION_ERRORS.PERMISSION_DENIED.title,
                            description: LOCATION_ERRORS.PERMISSION_DENIED.description,
                            status: "error",
                            duration: 8000,
                            isClosable: true,
                            position: "top",
                        });
                        finishSubmit();
                        return;
                    }

                    // Primer intento fallido por señal/timeout: avisar al usuario para que active GPS o confirme
                    lastGpsWarningTimeRef.current = Date.now();
                    onGpsUpdate?.("unavailable", null);
                    finishSubmit();

                    const info = LOCATION_ERRORS[code];
                    toast({
                        title: "📍 Enciende tu GPS / Ubicación",
                        description:
                            (info?.description || "No se detectaron coordenadas.") +
                            " Si estás en un local cerrado sin señal, pulsa nuevamente dentro de 30s para registrar sin GPS.",
                        status: "warning",
                        duration: 7000,
                        isClosable: true,
                        position: "top",
                    });
                    return;
                }
            }

            // El Check-In abre un grupo; el Check-Out reutiliza el del Check-In
            // abierto. Este identificador es el que empareja ambas marcas en el
            // servidor, con independencia de cuándo se sincronicen.
            const visitGroupId =
                type === "IN"
                    ? `grp-${crypto.randomUUID()}`
                    : (await getOpenVisitGroupId(username, userCode, activeVisit)) || null;

            const formData = new FormData();
            formData.append("type", type);
            formData.append("vendorName", username);
            formData.append("vendorCode", userCode);
            formData.append("storeName", selectedClient.firstName);
            formData.append("createdAt", new Date().toISOString());
            formData.append("uuid", crypto.randomUUID());
            if (visitGroupId) formData.append("visitGroupId", visitGroupId);
            if (reviewReason) formData.append("reviewReason", reviewReason);

            // Caso SAP
            if (selectedClient.type === "SAP") {
                formData.append("sapCode", selectedClient.sapCode);
            }
            // Caso cliente nuevo temporal ya existente
            else if (selectedClient.type === "NEW_TEMP" || selectedClient.newClientId) {
                if (selectedClient.sapCode) {
                    formData.append("sapCode", selectedClient.sapCode);
                }
                if (selectedClient.newClientId) {
                    formData.append("newClientId", selectedClient.newClientId);
                }
            }
            // Caso cliente nuevo (registro nuevo por primera vez)
            else if (selectedClient.type === "NEW") {
                formData.append(
                    "newClientData",
                    JSON.stringify({
                        fullName: selectedClient.firstName,
                        personType: selectedClient.personType,
                        documentType: selectedClient.documentType,
                        documentNumber: selectedClient.documentNumber,
                        phone: selectedClient.phone,
                        email: selectedClient.email,
                    })
                );
            }
            if (location) {
                const integrity = await verifyLocationIntegrity(location);
                if (integrity?.spoofDetected) {
                    lastGpsWarningTimeRef.current = 0;
                    lastGpsErrorRef.current = "FAKE_GPS_BLOCKED";
                    void sendDeviceTelemetry("FAKE_GPS_BLOCKED", {
                        type,
                        signals: integrity.spoofSignals || [],
                        locationMeta: integrity.locationMeta || null,
                        storeName: selectedClient?.firstName || null,
                    });
                    toast({
                        title: "Ubicación simulada detectada (Fake GPS)",
                        description:
                            integrity.spoofReason ||
                            "Desactiva cualquier aplicación de ubicación falsa e intenta nuevamente con tu GPS real.",
                        status: "error",
                        duration: 9000,
                        isClosable: true,
                        position: "top",
                    });
                    finishSubmit();
                    return;
                }
                if (integrity?.spoofSignals?.length > 0) {
                    void sendDeviceTelemetry("FAKE_GPS_SUSPECTED", {
                        type,
                        signals: integrity.spoofSignals,
                        locationMeta: integrity.locationMeta || null,
                        storeName: selectedClient?.firstName || null,
                    });
                }
                formData.append("latitude", location.latitude);
                formData.append("longitude", location.longitude);
                if (integrity?.locationMeta) {
                    formData.append("locationMeta", JSON.stringify(integrity.locationMeta));
                }
            }

            if (type === "IN" && image) {
                formData.append("image", image);
            } else if (type === "IN" && !image && existingImageData?.hasImage && existingImageData?.isValid) {
                formData.append("existingImageUrl", existingImageData.imageUrl);
            }

            const redirectToHistory = () => {
                const clientCodeParam = selectedClient?.sapCode || selectedClient?.cardCode || selectedClient?.clientCode || "";
                const storeNameParam = selectedClient?.firstName || selectedClient?.storeName || "";
                navigate(`/clienteBusqueda?storeName=${encodeURIComponent(storeNameParam)}&clientCode=${encodeURIComponent(clientCodeParam)}&returnTo=/visitLog`);
            };

            // REGLA DURA: si el vendedor tiene CUALQUIER marca sin confirmar por el
            // servidor, esta también se encola. Nunca se envía directo.
            //
            // Antes solo se contaban PENDING y SYNCING, así que un Check-In en
            // FAILED daba cero y el Check-Out salía directo al servidor — que,
            // sin el Check-In registrado, lo rechazaba con "sin Check-In previo"
            // y dejaba al vendedor trabado. Contar también los fallidos y los
            // que esperan revisión cierra esa vía.
            const unsynced = await getUnsyncedForVendor(username, userCode);
            if (unsynced.length > 0) {
                const localId = await addToQueue(formData);
                onQueueUpdated?.();
                toast({
                    title: `Check-${type === "IN" ? "In" : "Out"} guardado localmente`,
                    description: type === "IN"
                        ? "Check-In guardado en tu teléfono. Redirigiendo a Historial del Cliente..."
                        : "Tienes marcas pendientes de enviar. Esta se sincronizará junto con ellas, en orden.",
                    status: "warning",
                    duration: 5000,
                    isClosable: true,
                    position: "top",
                });
                finishSubmit();
                onSuccess?.({ isLocal: true, id: localId }, type);
                if (type === "IN") {
                    redirectToHistory();
                }
                return;
            }

            createVisit(formData, {
                onSuccess: async (data) => {
                    toast({
                        title: type === "IN" ? "Check-in registrado" : "Check-out registrado",
                        description: type === "IN"
                            ? "Check-In registrado. Redirigiendo a Historial de Cliente..."
                            : "Check-Out registrado correctamente.",
                        status: "success",
                        duration: 3000,
                        isClosable: true,
                        position: "top",
                    });
                    finishSubmit();
                    onSuccess?.(data, type);
                    if (type === "IN") {
                        redirectToHistory();
                    }
                },
                onError: async (error) => {
                    if (!isRetryableVisitError(error)) {
                        const serverMessage =
                            error?.response?.data?.message ||
                            error?.response?.data?.error ||
                            error?.message ||
                            "El servidor rechazó el registro. Verifica los datos e intenta nuevamente.";
                        toast({
                            title: "No se pudo registrar la visita",
                            description: serverMessage,
                            status: "error",
                            duration: 6000,
                            isClosable: true,
                            position: "top",
                        });
                        finishSubmit();
                        onError?.(error);
                        return;
                    }

                    try {
                        const localId = await addToQueue(formData);
                        onQueueUpdated?.();
                        toast({
                            title: `Check-${type === "IN" ? "In" : "Out"} guardado localmente`,
                            description: type === "IN"
                                ? "Check-In guardado en tu teléfono (sin conexión). Redirigiendo a Historial de Cliente..."
                                : "Check-Out guardado en tu teléfono. Se sincronizará automáticamente al recuperar internet.",
                            status: "warning",
                            duration: 5000,
                            isClosable: true,
                            position: "top",
                        });
                        finishSubmit();
                        onSuccess?.({ isLocal: true, id: localId }, type);
                        if (type === "IN") {
                            redirectToHistory();
                        }
                    } catch (queueError) {
                        console.error("Failed to add to queue:", queueError);
                        toast({
                            title: "Error al registrar",
                            description: error?.response?.data?.message || error?.message || "Error al registrar y guardar",
                            status: "error",
                            duration: 5000,
                            isClosable: true,
                            position: "top",
                        });
                        finishSubmit();
                        onError?.(error);
                    }
                },
            });
        } catch (error) {
            const locationError = LOCATION_ERRORS[error.message];
            toast({
                title: locationError?.title || "Error",
                description: locationError?.description || error.message || "Error desconocido",
                status: "error",
                duration: 5000,
                isClosable: true,
            });
            finishSubmit();
        }
    };

    return { submit, isCreatingVisit, isPending, isSubmitting };
}