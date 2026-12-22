import React, { useEffect, useRef, useState, useCallback } from "react";
import {
    Box,
    Button,
    Flex,
    HStack,
    Icon,
    IconButton,
    Modal,
    ModalContent,
    ModalOverlay,
    Spinner,
    Text,
    VStack,
} from "@chakra-ui/react";
import { FiCamera, FiRefreshCw, FiSmartphone, FiX } from "react-icons/fi";
import { getDeviceQualityProfile, createSafeImageFile } from "../utils/deviceUtils";
import { sendDeviceTelemetry } from "../services/telemetryService";

/**
 * InAppCameraModal
 * Cámara trasera integrada en la misma pestaña del navegador vía getUserMedia.
 * Evita abrir la app externa de cámara (50-108 MP / 500-900 MB RAM) y mantiene a Chrome
 * en primer plano, eliminando los cierres por "Memoria insuficiente" (Android LMK) en
 * celulares de 4-6 GB RAM. Si falla o el usuario prefiere, cae automáticamente a la cámara nativa.
 */
export function InAppCameraModal({
    isOpen,
    onClose,
    onCapture,
    onFallbackToNative,
}) {
    const videoRef = useRef(null);
    const streamRef = useRef(null);
    const mountedRef = useRef(false);
    const startTokenRef = useRef(0);
    const startingSinceRef = useRef(0);
    const resumeTimerRef = useRef(null);
    const readyWatchRef = useRef(null);
    const facingModeRef = useRef("environment");
    const onCloseRef = useRef(onClose);
    const onCaptureRef = useRef(onCapture);
    const onFallbackRef = useRef(onFallbackToNative);
    onCloseRef.current = onClose;
    onCaptureRef.current = onCapture;
    onFallbackRef.current = onFallbackToNative;

    const [isStarting, setIsStarting] = useState(false);
    const [isCapturing, setIsCapturing] = useState(false);
    const [facingMode, setFacingMode] = useState("environment");
    const [videoReady, setVideoReady] = useState(false);
    const [cameraError, setCameraError] = useState(null);
    facingModeRef.current = facingMode;

    const stopStream = useCallback(() => {
        if (resumeTimerRef.current) {
            clearTimeout(resumeTimerRef.current);
            resumeTimerRef.current = null;
        }
        if (readyWatchRef.current) {
            clearInterval(readyWatchRef.current);
            readyWatchRef.current = null;
        }
        const stream = streamRef.current;
        streamRef.current = null;
        if (stream) {
            try {
                stream.getTracks().forEach((track) => {
                    try { track.stop(); } catch (_) {}
                });
            } catch (_) {}
        }
        if (videoRef.current) {
            try {
                videoRef.current.pause();
                videoRef.current.srcObject = null;
            } catch (_) {}
        }
        setVideoReady(false);
    }, []);

    // La cámara nativa SOLO se abre si el usuario toca explícitamente "Usar cámara del celular".
    const handleManualNativeCamera = useCallback(() => {
        startTokenRef.current += 1;
        stopStream();
        void sendDeviceTelemetry("IN_APP_CAMERA_FALLBACK", {
            reason: "USER_SELECTED_NATIVE",
            errorName: null,
            errorMessage: null,
            deviceMemory: typeof navigator !== "undefined" ? navigator.deviceMemory ?? null : null,
        });
        onCloseRef.current?.();
        onFallbackRef.current?.();
    }, [stopStream]);

    const startStream = useCallback(
        async (requestedFacing) => {
            const myToken = ++startTokenRef.current;
            startingSinceRef.current = Date.now();
            stopStream();
            setIsStarting(true);
            setCameraError(null);

            if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
                setIsStarting(false);
                const msg =
                    typeof window !== "undefined" && window.isSecureContext === false
                        ? "La cámara integrada requiere abrir el sistema por HTTPS seguro."
                        : "Este navegador no expone acceso directo de cámara. Toca «Reintentar cámara» o «Usar cámara del celular».";
                setCameraError(msg);
                return;
            }

            // En dispositivos gama baja / 2-4 GB RAM (ej. Redmi 9C), pedir primero 800x600
            // acelera la apertura del sensor MIUI y evita consumo excesivo de RAM YUV.
            const { maxDimension } = getDeviceQualityProfile();
            const isLowRamProfile = maxDimension <= 640;

            const constraintsList = isLowRamProfile
                ? [
                    {
                        audio: false,
                        video: {
                            facingMode: { ideal: requestedFacing },
                            width: { ideal: 800, max: 1280 },
                            height: { ideal: 600, max: 960 },
                        },
                    },
                    {
                        audio: false,
                        video: { facingMode: requestedFacing },
                    },
                    { audio: false, video: true },
                ]
                : [
                    {
                        audio: false,
                        video: {
                            facingMode: { ideal: requestedFacing },
                            width: { ideal: 1280, max: 1600 },
                            height: { ideal: 960, max: 1200 },
                        },
                    },
                    {
                        audio: false,
                        video: {
                            facingMode: requestedFacing,
                            width: { ideal: 800 },
                            height: { ideal: 600 },
                        },
                    },
                    { audio: false, video: true },
                ];

            let mediaStream = null;
            let lastErr = null;
            const tryAcquire = async () => {
                for (const constraints of constraintsList) {
                    if (!mountedRef.current || startTokenRef.current !== myToken) return null;
                    try {
                        const stream = await navigator.mediaDevices.getUserMedia(constraints);
                        if (stream) return stream;
                    } catch (err) {
                        lastErr = err;
                        if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
                            break;
                        }
                    }
                }
                return null;
            };

            // Hasta 3 intentos con pausas crecientes (400ms, 800ms) por si Android tarda
            // en liberar el sensor tras volver de otra app (NotReadableError / AbortError).
            const retryDelays = [0, 400, 800];
            for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
                if (retryDelays[attempt] > 0) {
                    await new Promise((r) => setTimeout(r, retryDelays[attempt]));
                }
                if (!mountedRef.current || startTokenRef.current !== myToken) {
                    return;
                }
                mediaStream = await tryAcquire();
                if (mediaStream) break;
                if (lastErr?.name === "NotAllowedError" || lastErr?.name === "PermissionDeniedError") {
                    break;
                }
            }

            // Si el modal se cerró o se inició otro intento mientras esperábamos, liberar tracks al instante
            if (!mountedRef.current || startTokenRef.current !== myToken) {
                if (mediaStream) {
                    mediaStream.getTracks().forEach((t) => {
                        try { t.stop(); } catch (_) {}
                    });
                }
                return;
            }

            if (!mediaStream) {
                setIsStarting(false);
                const isDenied =
                    lastErr?.name === "NotAllowedError" || lastErr?.name === "PermissionDeniedError";
                void sendDeviceTelemetry("IN_APP_CAMERA_FALLBACK", {
                    reason: lastErr?.name || "STREAM_INIT_FAILED",
                    errorName: lastErr?.name || null,
                    errorMessage: lastErr?.message || null,
                    autoFallbackDisabled: true,
                    deviceMemory: typeof navigator !== "undefined" ? navigator.deviceMemory ?? null : null,
                });
                setCameraError(
                    isDenied
                        ? "Permiso de cámara bloqueado. Actívalo en el navegador y toca «Reintentar cámara»."
                        : "No se pudo iniciar la cámara en este momento. Toca «Reintentar cámara»."
                );
                return;
            }

            streamRef.current = mediaStream;
            setIsStarting(false);

            const videoEl = videoRef.current;
            if (videoEl) {
                videoEl.srcObject = mediaStream;
                try {
                    await videoEl.play();
                } catch (_) {
                    // En algunos navegadores autoPlay ya inicia en onLoadedMetadata / onCanPlay
                }
                if (
                    mountedRef.current &&
                    startTokenRef.current === myToken &&
                    (videoEl.readyState >= 2 || videoEl.videoWidth > 0)
                ) {
                    setVideoReady(true);
                } else {
                    // Respaldo MIUI/Chrome: verificar dimensiones hasta 2.5s por si omite eventos
                    let polls = 0;
                    readyWatchRef.current = setInterval(() => {
                        polls += 1;
                        if (!mountedRef.current || startTokenRef.current !== myToken) {
                            clearInterval(readyWatchRef.current);
                            readyWatchRef.current = null;
                            return;
                        }
                        if (videoEl.videoWidth > 0 && videoEl.readyState >= 2) {
                            setVideoReady(true);
                            clearInterval(readyWatchRef.current);
                            readyWatchRef.current = null;
                        } else if (polls >= 18) {
                            clearInterval(readyWatchRef.current);
                            readyWatchRef.current = null;
                        }
                    }, 150);
                }
            }
        },
        [stopStream]
    );

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            startTokenRef.current += 1;
            stopStream();
        };
    }, [stopStream]);

    useEffect(() => {
        if (!isOpen) {
            startTokenRef.current += 1;
            stopStream();
            setCameraError(null);
            return;
        }
        startStream(facingMode);

        // Si el usuario sale a otra app: liberar el sensor al ocultarse y reanudar
        // automáticamente la cámara integrada al volver (SIN cerrar ni saltar a cámara nativa).
        const handleVisibility = () => {
            if (document.visibilityState === "hidden") {
                // Evitar cortar si MIUI está mostrando brevemente el diálogo nativo de permiso
                const msSinceStart = Date.now() - startingSinceRef.current;
                if (!streamRef.current && msSinceStart < 2500) {
                    return;
                }
                startTokenRef.current += 1;
                stopStream();
            } else if (document.visibilityState === "visible" && mountedRef.current) {
                if (streamRef.current && videoRef.current?.srcObject) {
                    return;
                }
                if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
                resumeTimerRef.current = setTimeout(() => {
                    resumeTimerRef.current = null;
                    if (mountedRef.current) {
                        startStream(facingModeRef.current);
                    }
                }, 350);
            }
        };
        document.addEventListener("visibilitychange", handleVisibility);
        return () => {
            document.removeEventListener("visibilitychange", handleVisibility);
            startTokenRef.current += 1;
            stopStream();
        };
    }, [isOpen, facingMode, startStream, stopStream]);

    const handleCapture = async () => {
        const video = videoRef.current;
        if (!video || isCapturing || !videoReady) return;

        const videoW = video.videoWidth || 0;
        const videoH = video.videoHeight || 0;
        if (videoW <= 0 || videoH <= 0) {
            setCameraError("La cámara aún está enfocando. Intenta nuevamente.");
            return;
        }

        setIsCapturing(true);
        let canvas = null;
        try {
            const { maxDimension, quality, label } = getDeviceQualityProfile();
            const scale = Math.min(1, maxDimension / Math.max(videoW, videoH));
            const targetW = Math.max(1, Math.round(videoW * scale));
            const targetH = Math.max(1, Math.round(videoH * scale));

            canvas = document.createElement("canvas");
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext("2d", { alpha: false });
            if (!ctx) {
                throw new Error("No hay memoria para el canvas");
            }

            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(video, 0, 0, targetW, targetH);

            // Detener cámara ANTES de codificar el JPEG para liberar los buffers de video de inmediato
            stopStream();

            const blob = await new Promise((resolve) =>
                canvas.toBlob((result) => resolve(result), "image/jpeg", quality)
            );
            canvas.width = 0;
            canvas.height = 0;
            canvas = null;

            if (!blob || blob.size === 0) {
                throw new Error("Error al generar imagen JPEG desde cámara integrada");
            }

            const timestamp = Date.now();
            const capturedFile = createSafeImageFile(
                blob,
                `checkin_${timestamp}.jpg`,
                "image/jpeg"
            );
            capturedFile.captureSource = "in_app_camera";
            capturedFile.optimizedInfo = {
                profile: `${label} (Cámara rápida)`,
                width: targetW,
                height: targetH,
                sizeKB: Math.round(capturedFile.size / 1024),
                captureSource: "in_app_camera",
            };

            onCloseRef.current?.();
            onCaptureRef.current?.(capturedFile);
        } catch (err) {
            if (canvas) {
                canvas.width = 0;
                canvas.height = 0;
            }
            void sendDeviceTelemetry("IN_APP_CAMERA_FALLBACK", {
                reason: "CAPTURE_FRAME_FAILED",
                errorName: err?.name || null,
                errorMessage: err?.message || null,
                autoFallbackDisabled: true,
                deviceMemory: typeof navigator !== "undefined" ? navigator.deviceMemory ?? null : null,
            });
            setCameraError("No se pudo capturar la foto. Toca «Reintentar cámara».");
        } finally {
            if (mountedRef.current) setIsCapturing(false);
        }
    };

    const handleToggleCamera = () => {
        setFacingMode((prev) => (prev === "environment" ? "user" : "environment"));
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={() => {
                stopStream();
                onClose?.();
            }}
            size="full"
            motionPreset="none"
            closeOnOverlayClick={false}
        >
            <ModalOverlay bg="black" />
            <ModalContent bg="black" m={0} borderRadius={0} overflow="hidden" userSelect="none">
                <Flex direction="column" h="100dvh" w="100%" bg="black" position="relative" userSelect="none">
                    {/* Barra superior */}
                    <Flex
                        px={4}
                        py={3}
                        align="center"
                        justify="space-between"
                        bg="blackAlpha.700"
                        color="white"
                        zIndex={2}
                    >
                        <VStack align="start" spacing={0}>
                            <Text fontSize="sm" fontWeight="700">
                                Cámara de Verificación
                            </Text>
                            <Text fontSize="2xs" color="green.300" fontWeight="600">
                                Modo bajo consumo de memoria
                            </Text>
                        </VStack>
                        <HStack spacing={2}>
                            <IconButton
                                aria-label="Cambiar cámara"
                                icon={<Icon as={FiRefreshCw} boxSize={4} />}
                                size="sm"
                                variant="ghost"
                                color="white"
                                _hover={{ bg: "whiteAlpha.200" }}
                                onClick={handleToggleCamera}
                                isDisabled={isStarting || isCapturing}
                            />
                            <IconButton
                                aria-label="Cerrar cámara"
                                icon={<Icon as={FiX} boxSize={5} />}
                                size="sm"
                                variant="ghost"
                                color="white"
                                _hover={{ bg: "whiteAlpha.200" }}
                                onClick={() => {
                                    stopStream();
                                    onClose?.();
                                }}
                            />
                        </HStack>
                    </Flex>

                    {/* Visor en vivo */}
                    <Flex flex="1" position="relative" align="center" justify="center" overflow="hidden" bg="black">
                        <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            onLoadedMetadata={() => setVideoReady(true)}
                            onCanPlay={() => setVideoReady(true)}
                            onPlaying={() => setVideoReady(true)}
                            style={{
                                width: "100%",
                                height: "100%",
                                objectFit: "cover",
                                transform: facingMode === "user" ? "scaleX(-1)" : "none",
                            }}
                        />

                        {(isStarting || isCapturing || !videoReady) && !cameraError && (
                            <Flex
                                position="absolute"
                                inset={0}
                                align="center"
                                justify="center"
                                bg="blackAlpha.800"
                                direction="column"
                                gap={3}
                            >
                                <Spinner color="green.400" size="lg" thickness="3px" />
                                <Text color="whiteAlpha.900" fontSize="sm" fontWeight="600">
                                    {isCapturing ? "Procesando foto..." : "Iniciando cámara..."}
                                </Text>
                            </Flex>
                        )}

                        {cameraError && (
                            <Flex
                                position="absolute"
                                inset={0}
                                align="center"
                                justify="center"
                                bg="blackAlpha.850"
                                px={6}
                            >
                                <VStack
                                    spacing={3.5}
                                    bg="gray.900"
                                    border="1px solid"
                                    borderColor="whiteAlpha.200"
                                    p={5}
                                    borderRadius="2xl"
                                    maxW="320px"
                                    w="full"
                                    textAlign="center"
                                >
                                    <Text fontSize="sm" fontWeight="700" color="white">
                                        {cameraError}
                                    </Text>
                                    <Button
                                        size="sm"
                                        colorScheme="green"
                                        borderRadius="xl"
                                        fontWeight="800"
                                        leftIcon={<Icon as={FiRefreshCw} boxSize={4} />}
                                        onClick={() => startStream(facingMode)}
                                        w="full"
                                    >
                                        Reintentar cámara
                                    </Button>
                                </VStack>
                            </Flex>
                        )}
                    </Flex>

                    {/* Controles inferiores */}
                    <Flex
                        direction="column"
                        align="center"
                        justify="center"
                        py={5}
                        px={4}
                        pb="calc(20px + env(safe-area-inset-bottom, 0px))"
                        bg="blackAlpha.900"
                        gap={3}
                        zIndex={2}
                    >
                        <Button
                            onClick={handleCapture}
                            isDisabled={!videoReady || isStarting || isCapturing}
                            isLoading={isCapturing}
                            w="72px"
                            h="72px"
                            borderRadius="full"
                            bg="white"
                            color="green.700"
                            border="4px solid"
                            borderColor="green.400"
                            boxShadow="0 0 0 4px rgba(255,255,255,0.2)"
                            _hover={{ bg: "green.50", transform: "scale(1.03)" }}
                            _active={{ transform: "scale(0.95)" }}
                            aria-label="Capturar fotografía"
                        >
                            <Icon as={FiCamera} boxSize={7} />
                        </Button>

                        <Button
                            size="xs"
                            variant="ghost"
                            color="whiteAlpha.800"
                            _hover={{ bg: "whiteAlpha.200", color: "white" }}
                            leftIcon={<Icon as={FiSmartphone} boxSize={3.5} />}
                            onClick={handleManualNativeCamera}
                            isDisabled={isCapturing}
                        >
                            Usar cámara del celular
                        </Button>
                    </Flex>
                </Flex>
            </ModalContent>
        </Modal>
    );
}

export default InAppCameraModal;
