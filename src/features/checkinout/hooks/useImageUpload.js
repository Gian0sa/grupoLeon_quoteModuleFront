import { useState, useCallback, useEffect, useRef } from "react";
import { useToast } from "@chakra-ui/react";
import {
    compressImage,
    createImagePreviewUrl,
    revokeImagePreviewUrl,
    clearCameraPending,
    purgeMemoryBeforeCamera,
} from "../utils/deviceUtils";
import { sendDeviceTelemetry } from "../services/telemetryService";

const createSafeAbortController = () =>
    typeof AbortController !== "undefined"
        ? new AbortController()
        : { signal: { aborted: false }, abort() { this.signal.aborted = true; } };

const toSafeImageFile = (fileOrBlob) => {
    if (typeof File === "function" && fileOrBlob instanceof File) return fileOrBlob;
    const name = fileOrBlob?.name || "foto_checkin.jpg";
    const type = fileOrBlob?.type || "image/jpeg";
    try {
        if (typeof File === "function") return new File([fileOrBlob], name, { type });
    } catch { /* WebViews antiguos sin constructor File */ }
    try {
        if (fileOrBlob && typeof fileOrBlob === "object" && !fileOrBlob.name) {
            fileOrBlob.name = name;
        }
    } catch { /* ignore */ }
    return fileOrBlob;
};

export function useImageUpload() {
    const [image, setImage] = useState(null);
    const [imagePreview, setImagePreview] = useState(null);
    const [imageInfo, setImageInfo] = useState(null);
    const [isProcessingImage, setIsProcessingImage] = useState(false);
    const [hasError, setHasError] = useState(false);
    const [fileInputKey, setFileInputKey] = useState(0);
    const mountedRef = useRef(false);
    const imageRef = useRef(null);
    const previewRef = useRef(null);
    const operationRef = useRef(null);
    const toast = useToast();

    const releasePreview = useCallback(() => {
        revokeImagePreviewUrl(previewRef.current);
        previewRef.current = null;
    }, []);
    const replacePreview = useCallback((file) => {
        releasePreview();
        const url = file ? createImagePreviewUrl(file) : null;
        previewRef.current = url;
        setImagePreview(url);
    }, [releasePreview]);
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            operationRef.current?.abort();
            releasePreview();
            imageRef.current = null;
        };
    }, [releasePreview]);

    const processImage = useCallback(async (fileOrBlob) => {
        // El candado permanece hasta que el decodificador termina, también tras reset.
        if (!fileOrBlob || operationRef.current || !mountedRef.current) return;
        const operation = createSafeAbortController();
        operationRef.current = operation;
        setIsProcessingImage(true);
        setHasError(false);
        try {
            const file = toSafeImageFile(fileOrBlob);
            const isPreOptimizedInApp =
                fileOrBlob?.captureSource === "in_app_camera" &&
                Boolean(fileOrBlob?.optimizedInfo) &&
                file.size > 0;
            const compressed = isPreOptimizedInApp
                ? file
                : await compressImage(file, { signal: operation.signal });
            if (!mountedRef.current || operation.signal.aborted) return;
            replacePreview(compressed);
            imageRef.current = compressed;
            setImage(compressed);
            setImageInfo(compressed.optimizedInfo || null);
            void sendDeviceTelemetry("IMAGE_OPTIMIZED_SUCCESS", {
                originalSizeKB: Math.round(file.size / 1024),
                optimizedSizeKB: compressed.optimizedInfo?.sizeKB,
                dimensions: compressed.optimizedInfo?.width + "x" + compressed.optimizedInfo?.height,
                profile: compressed.optimizedInfo?.profile,
                captureSource: isPreOptimizedInApp ? "in_app_camera" : "native_input",
            });
        } catch (error) {
            if (!mountedRef.current || operation.signal.aborted) return;
            setHasError(true);
            if (imageRef.current && !previewRef.current) {
                try { replacePreview(imageRef.current); } catch { /* La asignación del preview también puede fallar. */ }
            }
            void sendDeviceTelemetry("IMAGE_PROCESSING_ERROR", {
                errorMessage: error?.message || "Error al procesar",
                reason: error?.reason || null,
                // Error real del navegador: permite distinguir OOM de formato no soportado.
                causeName: error?.cause?.name || null,
                causeMessage: error?.cause?.message || null,
                firstCauseMessage: error?.firstCause?.message || null,
                fileType: fileOrBlob.type || null,
                originalSizeKB: Math.round(fileOrBlob.size / 1024),
                deviceMemory: typeof navigator !== "undefined" ? navigator.deviceMemory ?? null : null,
            });
            toast({
                title: "Error al procesar imagen", description: error.message || "Intenta con otra foto",
                status: "error", duration: 5000, isClosable: true,
            });
        } finally {
            clearCameraPending();
            if (operationRef.current === operation) operationRef.current = null;
            if (mountedRef.current) {
                setIsProcessingImage(false);
                setFileInputKey((key) => key + 1);
            }
        }
    }, [replacePreview, toast]);

    const handleCameraCancel = useCallback(() => {
        clearCameraPending();
        if (mountedRef.current && imageRef.current && !previewRef.current) replacePreview(imageRef.current);
    }, [replacePreview]);
    const handleImageChange = useCallback((event) => {
        const inputEl = event.target;
        const file = inputEl.files?.[0];
        if (!file) {
            inputEl.value = "";
            handleCameraCancel();
            return;
        }
        // No limpiar inputEl.value antes de terminar la lectura: en Android WebView / MagicOS (Honor)
        // vaciar el input síncronamente puede invalidar el URI temporal antes de decodificar.
        // El remount vía setFileInputKey en finally limpia el input al finalizar.
        return processImage(file);
    }, [processImage, handleCameraCancel]);
    const prepareForCamera = useCallback(() => {
        releasePreview();
        setImagePreview(null);
        purgeMemoryBeforeCamera();
    }, [releasePreview]);
    const resetImage = useCallback(() => {
        operationRef.current?.abort();
        clearCameraPending();
        setHasError(false);
        imageRef.current = null;
        setImage(null);
        setImageInfo(null);
        replacePreview(null);
        setFileInputKey((key) => key + 1);
    }, [replacePreview]);
    return {
        image, imagePreview, imageInfo, isProcessingImage, hasError, handleImageChange,
        setDirectImage: processImage, resetImage, fileInputKey, prepareForCamera, handleCameraCancel,
    };
}