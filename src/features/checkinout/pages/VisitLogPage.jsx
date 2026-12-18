import { Box, VStack, Flex, Spinner, useColorModeValue } from "@chakra-ui/react";
import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "../../auth/stores/useAuthStore";
import { useActiveVisitByVendor } from "../../checkinout/hooks/queries/visitLogQueries";

import { VisitLogHeader } from "../components/VisitLogHeader";
import { ActiveVisitAlert } from "../components/ActiveVisitAlert";
import { VendorCard } from "../components/VendorCard";
import { ClientSearchCard } from "../components/ClientSearchCard";
import { ImageUploadCard } from "../components/ImageUploadCard";
import { VisitActionButtons } from "../components/VisitActionButtons";
import SyncQueueStatus from "../components/SyncQueueStatus";

import { useClientSearch, parseSearchToInitialData } from "../hooks/useClientSearch";
import { useImageUpload } from "../hooks/useImageUpload";
import { useVisitSubmit } from "../hooks/useVisitSubmit";
import { useClientImage } from "../hooks/queries/visitLogQueries";
import { useSyncQueueContext } from "../context/SyncQueueProvider";

import { useDisclosure, useToast } from "@chakra-ui/react";
import { NewClientModal } from "../components/NewClientModal";
import EditBusinessPartnerModal from "../../clients/components/EditBusinessPartnerModal";
import { fetchClientSapProfile } from "../../clients/services/clientService";
import { detectSellerContactInClient } from "../../clients/utils/sellerContactDetector";
import { mergeUpdatedSapProfileIntoClient } from "../../clients/utils/clientUpdateDiff";
import { adaptClientFromApi } from "../../clients/adapters/clientAdapter";
import { getLocation, checkGpsPermissionState } from "../utils/deviceUtils";
import { getCheckinDraftOwner, readCheckinDraft, saveCheckinDraft, clearCheckinDraft, consumeCameraRecovery } from "../utils/checkinSession";
import { sendDeviceTelemetry } from "../services/telemetryService";

export default function VisitLogPage() {
    const { username, salesEmployeeCode } = useAuthStore();
    const navigate = useNavigate();
    const toast = useToast();
    const draftOwner = getCheckinDraftOwner(username, salesEmployeeCode);
    // Restaurar antes del primer render evita que el auto-guardado sobrescriba el borrador.
    const [restoredDraft] = useState(() => readCheckinDraft(draftOwner));
    const draftSnapshotRef = useRef(null);
    const draftCompletedRef = useRef(false);
    const { isOpen, onOpen, onClose } = useDisclosure();
    const [isEditClientModalOpen, setIsEditClientModalOpen] = useState(false);
    const lastAlertedSapCodeRef = useRef("");
    const queryClient = useQueryClient();

    const pageBg = useColorModeValue("gray.50", "gray.900");

    const {
        queueItems,
        isSyncing,
        syncPending,
        onSyncAll,
        retryItem,
        removeItem,
        clearAll,
        refreshQueue,
    } = useSyncQueueContext();

    const {
        data: activeVisitData,
        isLoading: isLoadingActiveVisit,
        refetch: refetchActiveVisit,
    } = useActiveVisitByVendor(username, salesEmployeeCode);

    const activeVisit = activeVisitData?.visit || null;
    const hasActiveCheckIn = activeVisitData?.active || false;

    const {
        inputValue,
        setInputValue,
        searchTerm,
        rawSearchTerm,
        isSearchingByCode,
        selectedClient,
        setSelectedClient,
        dataByCode,
        dataByName,
        dataNewClients,
        isSearching,
        searchError,
        initialClientData,
        setInitialClientData,
        handleSearch,
        handleKeyPress,
        handleSelectClient,
        handleSelectTempClient,
        handleCreateNewClient,
        handleClearClient,
        resetSearch,
    } = useClientSearch(restoredDraft);

    const {
        image,
        imagePreview,
        imageInfo,
        isProcessingImage,
        hasError,
        handleImageChange,
        setDirectImage,
        resetImage,
        fileInputKey,
        prepareForCamera,
        handleCameraCancel,
    } = useImageUpload();

    const {
        data: clientImageData,
        isLoading: isLoadingClientImage,
    } = useClientImage(
        selectedClient?.type === "SAP" ? selectedClient?.sapCode : null
    );

    const selectedSapCodeForCheckIn =
        !hasActiveCheckIn &&
        selectedClient?.type === "SAP" &&
        selectedClient?.sapCode &&
        !String(selectedClient.sapCode).startsWith("CL-TEMP")
            ? selectedClient.sapCode
            : null;

    const { data: sapProfileResponse } = useQuery({
        queryKey: ["clientSapProfile", selectedSapCodeForCheckIn],
        queryFn: () => fetchClientSapProfile(selectedSapCodeForCheckIn),
        enabled: Boolean(selectedSapCodeForCheckIn),
        staleTime: 60 * 1000,
        refetchOnWindowFocus: false,
        retry: 1,
    });

    const sellerContactDetection = useMemo(() => {
        if (!selectedSapCodeForCheckIn) return { hasSellerData: false };
        return detectSellerContactInClient(sapProfileResponse?.profile || selectedClient);
    }, [selectedSapCodeForCheckIn, sapProfileResponse?.profile, selectedClient]);

    useEffect(() => {
        if (!selectedSapCodeForCheckIn) {
            lastAlertedSapCodeRef.current = "";
            return;
        }
        if (
            sapProfileResponse?.profile &&
            sellerContactDetection.hasSellerData &&
            lastAlertedSapCodeRef.current !== selectedSapCodeForCheckIn
        ) {
            lastAlertedSapCodeRef.current = selectedSapCodeForCheckIn;
            toast({
                title: "Actualizar datos del cliente",
                description: sellerContactDetection.shortReasonText || "Tiene datos de vendedor en SAP.",
                status: "warning",
                duration: 3200,
                isClosable: true,
                position: "top",
                containerStyle: { maxWidth: "340px" },
            });
        }
    }, [selectedSapCodeForCheckIn, sapProfileResponse?.profile, sellerContactDetection, toast]);

    const [gpsStatus, setGpsStatus] = useState("acquiring");
    const [gpsAccuracy, setGpsAccuracy] = useState(null);
    const isMountedRef = useRef(true);
    const acquiringGpsRef = useRef(false);
    const gpsStatusRef = useRef("acquiring");
    const toastRef = useRef(toast);
    gpsStatusRef.current = gpsStatus;
    toastRef.current = toast;

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const handleGpsUpdate = useCallback((status, accuracy = null) => {
        if (!isMountedRef.current) return;
        setGpsStatus(status);
        setGpsAccuracy(accuracy);
    }, []);

    const acquireGps = useCallback(async ({ checkPermissionFirst = true, manual = false } = {}) => {
        if (!isMountedRef.current || acquiringGpsRef.current) return;
        acquiringGpsRef.current = true;
        setGpsStatus("acquiring");
        try {
            if (checkPermissionFirst) {
                const permState = await checkGpsPermissionState();
                if (!isMountedRef.current) return;
                if (permState === "denied") {
                    setGpsStatus("denied");
                    setGpsAccuracy(null);
                    return;
                }
            }
            const loc = await getLocation();
            if (!isMountedRef.current) return;
            setGpsStatus("ready");
            setGpsAccuracy(loc?.accuracy ?? null);
            if (manual && !toastRef.current.isActive("gps-retry-feedback")) {
                toastRef.current({
                    id: "gps-retry-feedback",
                    title: "Ubicación GPS activada",
                    description: "Coordenadas sincronizadas correctamente.",
                    status: "success",
                    duration: 2500,
                    isClosable: true,
                    position: "top",
                });
            }
        } catch (err) {
            if (!isMountedRef.current) return;
            const isDenied = err?.message === "PERMISSION_DENIED";
            setGpsStatus(isDenied ? "denied" : "unavailable");
            setGpsAccuracy(null);
            if (manual && !toastRef.current.isActive("gps-retry-feedback")) {
                toastRef.current({
                    id: "gps-retry-feedback",
                    title: isDenied ? "Ubicación bloqueada por el navegador" : "No se pudo obtener señal GPS",
                    description: isDenied
                        ? "Toca el ícono del candado (🔒) junto a la dirección web → Permisos → Ubicación → Permitir (y verifica que la Ubicación del dispositivo esté encendida)."
                        : "Verifica que el GPS del dispositivo esté encendido o acércate a una zona con señal e inténtalo de nuevo.",
                    status: isDenied ? "error" : "warning",
                    duration: 6000,
                    isClosable: true,
                    position: "top",
                });
            }
        } finally {
            acquiringGpsRef.current = false;
        }
    }, []);

    const handleRetryGps = useCallback(() => {
        acquireGps({ checkPermissionFirst: false, manual: true });
    }, [acquireGps]);

    // Escuchar cambios de permiso en vivo y retorno desde Ajustes para pasar a verde automáticamente
    useEffect(() => {
        let permStatus = null;
        let cancelled = false;

        const handlePermissionChange = () => {
            if (cancelled || !permStatus) return;
            if (permStatus.state === "granted") {
                acquireGps({ checkPermissionFirst: false, manual: false });
            } else if (permStatus.state === "denied") {
                setGpsStatus("denied");
                setGpsAccuracy(null);
            }
        };

        if (typeof navigator !== "undefined" && navigator.permissions?.query) {
            navigator.permissions
                .query({ name: "geolocation" })
                .then((status) => {
                    if (cancelled) return;
                    permStatus = status;
                    status.addEventListener?.("change", handlePermissionChange);
                })
                .catch(() => {});
        }

        const handleVisible = () => {
            if (document.visibilityState === "visible" && (gpsStatusRef.current === "denied" || gpsStatusRef.current === "unavailable")) {
                acquireGps({ checkPermissionFirst: true, manual: false });
            }
        };
        document.addEventListener("visibilitychange", handleVisible);

        return () => {
            cancelled = true;
            permStatus?.removeEventListener?.("change", handlePermissionChange);
            document.removeEventListener("visibilitychange", handleVisible);
        };
    }, [acquireGps]);

    const { submit, isCreatingVisit, isPending, isSubmitting } = useVisitSubmit({
        username,
        userCode: salesEmployeeCode,
        hasActiveCheckIn,
        activeVisit,
        selectedClient,
        image,
        existingImageData: clientImageData,
        onGpsUpdate: handleGpsUpdate,
        onQueueUpdated: refreshQueue,
    });

    draftSnapshotRef.current = {
        owner: draftOwner, selectedClient, initialClientData, inputValue,
        visitType: hasActiveCheckIn ? "OUT" : "IN",
        // La vista actual no tiene un campo de comentario editable.
        comment: restoredDraft?.comment || "",
    };
    const persistDraft = useCallback(() => {
        if (!draftCompletedRef.current) saveCheckinDraft(draftSnapshotRef.current);
    }, []);

    useEffect(() => {
        draftCompletedRef.current = false;
        persistDraft();
    }, [selectedClient, initialClientData, inputValue, persistDraft]);

    useEffect(() => {
        const saveWhenHidden = () => {
            if (document.visibilityState === "hidden") persistDraft();
        };
        document.addEventListener("visibilitychange", saveWhenHidden);
        window.addEventListener("pagehide", persistDraft);
        return () => {
            document.removeEventListener("visibilitychange", saveWhenHidden);
            window.removeEventListener("pagehide", persistDraft);
        };
    }, [persistDraft]);

    const [cameraRecoveryFailed, setCameraRecoveryFailed] = useState(false);

    useEffect(() => {
        const recovery = consumeCameraRecovery(document.wasDiscarded === true);
        if (!recovery) return;
        setCameraRecoveryFailed(true);
        void sendDeviceTelemetry("APP_KILLED_BY_OS_OOM", { ...recovery, draftRestored: !!restoredDraft });
        toast({
            title: restoredDraft ? "Datos restaurados" : "La pantalla se reinició",
            description: restoredDraft
                ? "Restauramos tus datos tras una liberación de memoria de tu teléfono. Ya puedes tomar la foto."
                : "Tu teléfono pudo liberar memoria. Selecciona el cliente para continuar.",
            status: "info", duration: 6000, isClosable: true,
        });
    }, [restoredDraft, toast]);

    const handleBeforeCamera = useCallback(() => {
        persistDraft();
        prepareForCamera();
    }, [persistDraft, prepareForCamera]);

    useEffect(() => {
        // Pre-calentar el GPS y verificar estado real de permisos al entrar a la pantalla
        acquireGps({ checkPermissionFirst: true });
    }, [acquireGps]);

    useEffect(() => {
        if (hasActiveCheckIn && activeVisit && !selectedClient) {
            const sapCodeVal = activeVisit.sapCode || activeVisit.cardCode || activeVisit.clientCode || "";
            const isTemp = (typeof sapCodeVal === "string" && sapCodeVal.startsWith("CL-TEMP")) || !!activeVisit.newClientId;
            setSelectedClient({
                id: sapCodeVal || (activeVisit.newClientId ? `CL-TEMP-${activeVisit.newClientId}` : "AUTO"),
                sapCode: sapCodeVal || (activeVisit.newClientId ? `CL-TEMP-${activeVisit.newClientId}` : null),
                cardCode: sapCodeVal || (activeVisit.newClientId ? `CL-TEMP-${activeVisit.newClientId}` : null),
                clientCode: sapCodeVal || (activeVisit.newClientId ? `CL-TEMP-${activeVisit.newClientId}` : null),
                newClientId: activeVisit.newClientId || null,
                firstName: activeVisit.storeName,
                address: activeVisit.address || `Lat: ${activeVisit.latitude || ""}, Lon: ${activeVisit.longitude || ""}`,
                type: (isTemp || activeVisit.newClientId) ? "NEW_TEMP" : (sapCodeVal ? "SAP" : "NEW"),
                isTemporary: isTemp || !!activeVisit.newClientId,
            });
        }
    }, [hasActiveCheckIn, activeVisit, selectedClient]);

    const handleSubmit = (type) => {
        submit(type, {
            onSuccess: async (_, type) => {
                draftCompletedRef.current = true;
                clearCheckinDraft();
                resetImage();
                await refetchActiveVisit();
                if (type === "OUT") {
                    resetSearch();
                    setInitialClientData(null);
                }
            },
        });
    };

    const handleNavigateHistory = () => {
        const storeName = selectedClient?.firstName || activeVisit?.storeName || "";
        const clientCode = selectedClient?.sapCode || selectedClient?.cardCode || activeVisit?.sapCode || activeVisit?.cardCode || "";
        navigate(`/clienteBusqueda?storeName=${encodeURIComponent(storeName)}&clientCode=${encodeURIComponent(clientCode)}&returnTo=/visitLog`);
    };

    return (
        <Box minH="100vh" bg={pageBg} pb="120px">
            <VisitLogHeader />

            <Box maxW="1100px" mx="auto" px={{ base: 4, md: 6 }}>
                {hasActiveCheckIn && activeVisit && <ActiveVisitAlert activeVisit={activeVisit} />}

                <SyncQueueStatus
                    queueItems={queueItems.filter(item => item.status !== "SYNCED")}
                    onRetry={retryItem}
                    onDelete={removeItem}
                    onClearAll={clearAll}
                    isSyncing={isSyncing}
                    onSyncAll={onSyncAll || syncPending}
                />

                {isLoadingActiveVisit && (
                    <Flex justify="center" py={4}>
                        <Spinner color="green.600" size="sm" />
                    </Flex>
                )}

                <Flex
                    direction={{ base: "column", lg: "row" }}
                    gap={{ base: 6, lg: 8 }}
                    align="start"
                    pt={{ base: 4, md: 6 }}
                >
                    {/* COLUMNA 1: Estado del Vendedor & Buscador de Cliente */}
                    <VStack spacing={6} align="stretch" flex="1" w="full">
                        <VendorCard username={username} />

                        <ClientSearchCard
                            inputValue={inputValue}
                            onInputChange={setInputValue}
                            onSearch={handleSearch}
                            onKeyPress={handleKeyPress}
                            isSearching={isSearching}
                            searchError={searchError}
                            searchTerm={searchTerm}
                            rawSearchTerm={rawSearchTerm}
                            isSearchingByCode={isSearchingByCode}
                            dataByCode={dataByCode}
                            dataByName={dataByName}
                            dataNewClients={dataNewClients}
                            selectedClient={selectedClient}
                            hasActiveCheckIn={hasActiveCheckIn}
                            sellerContactAlert={sellerContactDetection}
                            onOpenUpdateClient={() => setIsEditClientModalOpen(true)}
                            onSelectClient={handleSelectClient}
                            onSelectTempClient={handleSelectTempClient}
                            onCreateNewClient={(rawSearch) => {
                                const prefilled = parseSearchToInitialData(rawSearch || inputValue);
                                setInitialClientData(prefilled);
                                onOpen();
                            }}
                            onClearClient={handleClearClient}
                        />
                    </VStack>

                    {/* COLUMNA 2: Fotografía de Verificación & Botones de Acción */}
                    <VStack spacing={6} align="stretch" w={{ base: "full", lg: "400px" }}>
                        {!hasActiveCheckIn && (
                            <ImageUploadCard
                                image={image}
                                imagePreview={imagePreview}
                                imageInfo={imageInfo}
                                isProcessingImage={isProcessingImage}
                                hasError={hasError || cameraRecoveryFailed}
                                cameraRecoveryFailed={cameraRecoveryFailed}
                                onImageChange={handleImageChange}
                                onDirectImage={setDirectImage}
                                existingImageData={clientImageData}
                                isLoadingExistingImage={isLoadingClientImage}
                                fileInputKey={fileInputKey}
                                onResetImage={resetImage}
                                onBeforeCamera={handleBeforeCamera}
                                onCameraCancel={handleCameraCancel}
                            />
                        )}

                        <VisitActionButtons
                            hasActiveCheckIn={hasActiveCheckIn}
                            isCreatingVisit={isCreatingVisit}
                            isSubmitting={isSubmitting}
                            isPending={isPending}
                            selectedClient={selectedClient}
                            activeVisit={activeVisit}
                            onCheckIn={() => handleSubmit("IN")}
                            onCheckOut={() => handleSubmit("OUT")}
                            onNavigateHistory={handleNavigateHistory}
                            gpsStatus={gpsStatus}
                            gpsAccuracy={gpsAccuracy}
                            onRetryGps={handleRetryGps}
                        />
                    </VStack>
                </Flex>

                <NewClientModal
                    isOpen={isOpen}
                    onClose={onClose}
                    initialData={initialClientData}
                    onCreate={(data) => {
                        handleCreateNewClient(data);
                        onClose();
                    }}
                    onSelectExisting={(match) => {
                        if (match.type === "SAP") {
                            handleSelectClient(match.client);
                        } else {
                            handleSelectTempClient(match.client);
                        }
                        onClose();
                    }}
                />

                {selectedSapCodeForCheckIn && (
                    <EditBusinessPartnerModal
                        isOpen={isEditClientModalOpen}
                        onClose={() => setIsEditClientModalOpen(false)}
                        client={selectedClient}
                        focusSellerContactUpdate={true}
                        contactOnlyMode={true}
                        onClientSynced={(updatedProfile) => {
                            if (updatedProfile) {
                                queryClient.setQueryData(
                                    ["clientSapProfile", selectedSapCodeForCheckIn],
                                    (prev) => ({ ...(prev || {}), profile: updatedProfile })
                                );
                                const mergedRaw = mergeUpdatedSapProfileIntoClient(
                                    selectedClient?.raw || selectedClient,
                                    updatedProfile
                                );
                                const reAdapted = adaptClientFromApi(mergedRaw?.raw || mergedRaw);
                                if (reAdapted) {
                                    setSelectedClient({
                                        ...reAdapted,
                                        type: "SAP",
                                        isTemporary: false,
                                    });
                                }
                            }
                        }}
                    />
                )}
            </Box>
        </Box>
    );
}