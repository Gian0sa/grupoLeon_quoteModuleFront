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
import { getDeviceQualityProfile } from "../utils/deviceUtils";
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
    const [isStarting, setIsStarting] = useState(false);
    const [isCapturing, setIsCapturing] = useState(false);
    const [facingMode, setFacingMode] = useState("environment");
    const [videoReady, setVideoReady] = useState(false);
    const [cameraError, setCameraError] = useState(null);

    const stopStream = useCallback(() => {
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

    const triggerFallback = useCallback(
        (reason, err) => {
            stopStream();
            void sendDeviceTelemetry("IN_APP_CAMERA_FALLBACK", {
                reason,
                errorName: err?.name || null,
                errorMessage: err?.message || null,
                deviceMemory: typeof navigator !== "undefined" ? navigator.deviceMemory ?? null : null,
            });
            onClose?.();
            onFallbackToNative?.();
        },
        [stopStream, onClose, onFallbackToNative]
    );

    const startStream = useCallback(
        async (requestedFacing) => {
            stopStream();
            setIsStarting(true);
            setCameraError(null);

            if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
                triggerFallback("UNSUPPORTED_GET_USER_MEDIA");
                return;
            }

            const constraintsList = [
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
                    try {
                        const stream = await navigator.mediaDevices.getUserMedia(constraints);
                        if (stream) return stream;
                    } catch (err) {
                        lastErr = err;
                        // Si el usuario denegó permiso explícitamente, no insistir con otros constraints
                        if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
                            break;
                        }
                    }
                }
                return null;
            };

            mediaStream = await tryAcquire();

            // En Android, al volver rápido de otra app el hardware de cámara puede tardar ~400ms
            // en liberarse (NotReadableError / AbortError). Reintentar 1 vez antes de caer a nativa.
            if (
                !mediaStream &&
                mountedRef.current &&
                lastErr?.name !== "NotAllowedError" &&
                lastErr?.name !== "PermissionDeniedError"
            ) {
                await new Promise((r) => setTimeout(r, 450));
                if (mountedRef.current) {
                    mediaStream = await tryAcquire();
                }
            }

            if (!mountedRef.current) {
                if (mediaStream) {
                    mediaStream.getTracks().forEach((t) => {
                        try { t.stop(); } catch (_) {}
                    });
                }
                return;
            }

            if (!mediaStream) {
                setIsStarting(false);
                // Caer automáticamente a la cámara nativa del celular sin trabar al vendedor
                triggerFallback(lastErr?.name || "STREAM_INIT_FAILED", lastErr);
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
                    // En algunos navegadores autoPlay ya inicia en onLoadedMetadata
                }
            }
        },
        [stopStream, triggerFallback]
    );

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            stopStream();
        };
    }, [stopStream]);

    useEffect(() => {
        if (!isOpen) {
            stopStream();
            return;
        }
        startStream(facingMode);

        // Si el usuario minimiza la app o cambia de pestaña, liberar cámara para evitar fugas de RAM
        const handleVisibility = () => {
            if (document.visibilityState === "hidden") {
                stopStream();
                onClose?.();
            }
        };
        document.addEventListener("visibilitychange", handleVisibility);
        return () => {
            document.removeEventListener("visibilitychange", handleVisibility);
            stopStream();
        };
    }, [isOpen, facingMode, startStream, stopStream, onClose]);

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
            const capturedFile = new File([blob], `checkin_${timestamp}.jpg`, {
                type: "image/jpeg",
                lastModified: timestamp,
            });
            capturedFile.captureSource = "in_app_camera";
            capturedFile.optimizedInfo = {
                profile: `${label} (Cámara rápida)`,
                width: targetW,
                height: targetH,
                sizeKB: Math.round(capturedFile.size / 1024),
                captureSource: "in_app_camera",
            };

            onClose?.();
            onCapture?.(capturedFile);
        } catch (err) {
            if (canvas) {
                canvas.width = 0;
                canvas.height = 0;
            }
            triggerFallback("CAPTURE_FRAME_FAILED", err);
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
            <ModalContent bg="black" m={0} borderRadius={0} overflow="hidden">
                <Flex direction="column" h="100dvh" w="100%" bg="black" position="relative">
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
                            style={{
                                width: "100%",
                                height: "100%",
                                objectFit: "cover",
                                transform: facingMode === "user" ? "scaleX(-1)" : "none",
                            }}
                        />

                        {(isStarting || !videoReady) && (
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
                                    Iniciando cámara...
                                </Text>
                            </Flex>
                        )}

                        {cameraError && (
                            <Box
                                position="absolute"
                                bottom={4}
                                left={4}
                                right={4}
                                bg="red.600"
                                color="white"
                                px={4}
                                py={2.5}
                                borderRadius="xl"
                                textAlign="center"
                            >
                                <Text fontSize="xs" fontWeight="700">{cameraError}</Text>
                            </Box>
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
                            onClick={() => triggerFallback("USER_SELECTED_NATIVE")}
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
