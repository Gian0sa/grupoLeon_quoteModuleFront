import { Box, VStack, Flex, Spinner, useColorModeValue } from "@chakra-ui/react";
import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "../../auth/stores/useAuthStore";
import { useActiveVisitByVendor } from "../../checkinout/hooks/queries/visitLogQueries";

import { VisitLogHeader } from "../components/VisitLogHeader";
import { ActiveVisitAlert } from "../components/ActiveVisitAlert";
import { AutoCloseAlertBanner } from "../components/AutoCloseAlertBanner";
import { VendorCard } from "../components/VendorCard";
import { ClientSearchCard } from "../components/ClientSearchCard";
import { ImageUploadCard } from "../components/ImageUploadCard";
import { VisitPurposeModal } from "../components/VisitPurposeModal";
import { CheckOutOutcomeModal } from "../components/CheckOutOutcomeModal";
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
import { useClientCommercialStatus } from "../../clients/hooks/queries/clientQueries";
import { detectSellerContactInClient } from "../../clients/utils/sellerContactDetector";
import { mergeUpdatedSapProfileIntoClient } from "../../clients/utils/clientUpdateDiff";
import { adaptClientFromApi } from "../../clients/adapters/clientAdapter";
import { getLocation, checkGpsPermissionState } from "../utils/deviceUtils";
import { getCheckinDraftOwner, readCheckinDraft, saveCheckinDraft, clearCheckinDraft, consumeCameraRecovery } from "../utils/checkinSession";
import { sendDeviceTelemetry } from "../services/telemetryService";
import { buildCommercialStatusFromVisit, buildLocalProspectStatus } from "../utils/visitMetadata";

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
    const {
        isOpen: isPurposeModalOpen,
        onOpen: onOpenPurposeModal,
        onClose: onClosePurposeModal,
    } = useDisclosure();
    const {
        isOpen: isCheckOutModalOpen,
        onOpen: onOpenCheckOutModal,
        onClose: onCloseCheckOutModal,
    } = useDisclosure();
    const [visitPurpose, setVisitPurpose] = useState(
        () => restoredDraft?.visitPurpose || "VENTAS"
    );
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
    const lastAutoClosedVisit = activeVisitData?.lastAutoClosedVisit || null;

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

    const selectedSapCodeForStatus = (() => {
        const code = hasActiveCheckIn
            ? activeVisit?.sapCode || selectedClient?.sapCode || selectedClient?.cardCode || ""
            : selectedClient?.type === "SAP"
                ? selectedClient?.sapCode || ""
                : "";
        const clean = String(code || "").trim();
        return clean && !clean.toUpperCase().startsWith("CL-TEMP") ? clean : null;
    })();

    const isSelectedClientProspect = Boolean(
        selectedClient &&
        (selectedClient.type === "NEW" ||
            selectedClient.type === "NEW_TEMP" ||
            selectedClient.isTemporary ||
            String(selectedClient.sapCode || "").toUpperCase().startsWith("CL-TEMP") ||
            Boolean(selectedClient.newClientId))
    );

    const {
        commercialStatus: sapCommercialStatus,
        isLoading: isLoadingCommercialStatus,
    } = useClientCommercialStatus(selectedSapCodeForStatus, {
        enabled: Boolean(selectedSapCodeForStatus),
    });

    const effectiveCommercialStatus = useMemo(() => {
        if (sapCommercialStatus) return sapCommercialStatus;
        if (isSelectedClientProspect) return buildLocalProspectStatus();
        if (hasActiveCheckIn && activeVisit) return buildCommercialStatusFromVisit(activeVisit);
        return null;
    }, [sapCommercialStatus, isSelectedClientProspect, hasActiveCheckIn, activeVisit]);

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
        // Liberar inmediatamente queries inactivas pesadas (ej. promotions 280 KB / priceList) al entrar a Registro de Visita
        try {
            queryClient.removeQueries({ type: "inactive" });
        } catch (_) {}
        return () => {
            isMountedRef.current = false;
        };
    }, [queryClient]);

    const handleGpsUpdate = useCallback((status, accuracy = null) => {
        if (!isMountedRef.current) return;
        setGpsStatus(status);
        setGpsAccuracy(accuracy);
    }, []);

    const acquireGps = useCallback(async ({ checkPermissionFirst = true, manual = false } = {}) => {
        if (!isMountedRef.current || acquiringGpsRef.current) return null;
        acquiringGpsRef.current = true;
        setGpsStatus("acquiring");
        try {
            if (checkPermissionFirst) {
                const permState = await checkGpsPermissionState();
                if (!isMountedRef.current) return null;
                if (permState === "denied") {
                    setGpsStatus("denied");
                    setGpsAccuracy(null);
                    return "denied";
                }
            }
            const loc = await getLocation({ forceFresh: manual });
            if (!isMountedRef.current) return null;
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
            return "ready";
        } catch (err) {
            if (!isMountedRef.current) return null;
            const isDenied = err?.message === "PERMISSION_DENIED";
            const status = isDenied ? "denied" : "unavailable";
            setGpsStatus(status);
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
            return status;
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
        visitPurpose: selectedClient || visitPurpose !== "VENTAS" ? visitPurpose : "",
        // La vista actual no tiene un campo de comentario editable.
        comment: restoredDraft?.comment || "",
    };
    const persistDraft = useCallback(() => {
        if (!draftCompletedRef.current) saveCheckinDraft(draftSnapshotRef.current);
    }, []);

    useEffect(() => {
        draftCompletedRef.current = false;
        persistDraft();
    }, [selectedClient, initialClientData, inputValue, visitPurpose, persistDraft]);

    // Al seleccionar un cliente (y antes de tomar fotografía), asegurar caché limpia y última
    // versión de la app conservando el borrador del cliente, evitando saltos a flujos viejos.
    const lastCheckedClientKeyRef = useRef("");
    useEffect(() => {
        if (hasActiveCheckIn || !selectedClient || image) {
            if (!selectedClient) lastCheckedClientKeyRef.current = "";
            return;
        }
        const clientKey = String(
            selectedClient.sapCode || selectedClient.cardCode || selectedClient.id || selectedClient.firstName || ""
        );
        if (!clientKey || lastCheckedClientKeyRef.current === clientKey) return;
        lastCheckedClientKeyRef.current = clientKey;

        try {
            queryClient.removeQueries({ type: "inactive" });
        } catch (_) {}

        if (typeof window !== "undefined") {
            window.dispatchEvent(
                new CustomEvent("app:check_updates_now", {
                    detail: {
                        allowReloadWithDraft: true,
                        onBeforeReload: persistDraft,
                    },
                })
            );
        }
    }, [hasActiveCheckIn, selectedClient, image, queryClient, persistDraft]);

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
        // Pre-calentar el GPS y verificar estado real de permisos al entrar a la pantalla.
        // En Xiaomi MIUI/Android al abrir Chrome desde cero, el chip GPS/FusedLocation
        // a veces tarda ~2s en despertar: si falla en frío, reintentar 1 vez silenciosamente.
        let retryTimer = null;
        let cancelled = false;
        acquireGps({ checkPermissionFirst: true }).then((status) => {
            if (!cancelled && status === "unavailable") {
                retryTimer = setTimeout(() => {
                    if (!cancelled && gpsStatusRef.current === "unavailable") {
                        acquireGps({ checkPermissionFirst: true });
                    }
                }, 2500);
            }
        });
        return () => {
            cancelled = true;
            if (retryTimer) clearTimeout(retryTimer);
        };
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

    const buildVisitStatusMeta = () => ({
        clientSegment: effectiveCommercialStatus?.segment || null,
        lastPurchaseDate: effectiveCommercialStatus?.lastPurchaseDate || null,
        daysSinceLastPurchase:
            effectiveCommercialStatus?.daysSinceLastPurchase !== undefined
                ? effectiveCommercialStatus.daysSinceLastPurchase
                : null,
    });

    const handleOpenCheckInPurposeModal = () => {
        if (hasActiveCheckIn && activeVisit) {
            toast({
                title: "Check-In ya registrado",
                description: `Tienes un Check-In activo en "${activeVisit.storeName}" desde ${new Date(
                    activeVisit.createdAt
                ).toLocaleTimeString()}. Debes hacer Check-Out primero.`,
                status: "warning",
                duration: 5000,
                isClosable: true,
            });
            return;
        }

        if (!selectedClient) {
            toast({
                title: "Cliente requerido",
                description: "Debes buscar y seleccionar un cliente",
                status: "warning",
                duration: 3000,
                isClosable: true,
            });
            return;
        }

        const hasValidExistingImage =
            clientImageData?.hasImage && clientImageData?.isValid;
        if (!image && !hasValidExistingImage) {
            toast({
                title: "Imagen requerida",
                description: "Debes subir una imagen para el Check-In",
                status: "warning",
                duration: 3000,
                isClosable: true,
            });
            return;
        }

        if (!visitPurpose) {
            setVisitPurpose("VENTAS");
        }
        onOpenPurposeModal();
    };

    const handleCheckInSubmit = (selectedPurpose) => {
        const chosenPurpose = selectedPurpose || visitPurpose || "VENTAS";
        submit("IN", {
            visitMeta: {
                visitPurpose: chosenPurpose,
                ...buildVisitStatusMeta(),
            },
            onSuccess: async () => {
                draftCompletedRef.current = true;
                clearCheckinDraft();
                resetImage();
                onClosePurposeModal();
                setVisitPurpose("VENTAS");
                await refetchActiveVisit();
            },
        });
    };

    const handleCheckOutConfirm = ({ visitOutcome, outcomeNotes, onReset }) => {
        submit("OUT", {
            visitMeta: {
                visitPurpose: activeVisit?.visitPurpose || visitPurpose || null,
                visitOutcome,
                outcomeNotes,
                requireOutcome: true,
                ...buildVisitStatusMeta(),
            },
            onSuccess: async () => {
                draftCompletedRef.current = true;
                clearCheckinDraft();
                resetImage();
                onReset?.();
                onCloseCheckOutModal();
                setVisitPurpose("VENTAS");
                await refetchActiveVisit();
                resetSearch();
                setInitialClientData(null);
            },
        });
    };

    const handleClearClientWithPurpose = () => {
        setVisitPurpose("VENTAS");
        handleClearClient();
    };

    const handleNavigateHistory = () => {
        const storeName = selectedClient?.firstName || activeVisit?.storeName || "";
        const clientCode = selectedClient?.sapCode || selectedClient?.cardCode || activeVisit?.sapCode || activeVisit?.cardCode || "";
        const params = new URLSearchParams({
            storeName,
            clientCode,
            returnTo: "/visitLog",
        });
        const purposeToPass = activeVisit?.visitPurpose || visitPurpose;
        if (purposeToPass) params.set("visitPurpose", purposeToPass);
        if (isSelectedClientProspect) params.set("isProspect", "1");
        navigate(`/clienteBusqueda?${params.toString()}`);
    };

    return (
        <Box minH="100vh" bg={pageBg} pb="120px">
            <VisitLogHeader />

            <Box maxW="1100px" mx="auto" px={{ base: 4, md: 6 }}>
                {lastAutoClosedVisit && (
                    <AutoCloseAlertBanner lastAutoClosedVisit={lastAutoClosedVisit} />
                )}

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
                            onClearClient={handleClearClientWithPurpose}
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
                            onCheckIn={handleOpenCheckInPurposeModal}
                            onCheckOut={onOpenCheckOutModal}
                            onNavigateHistory={handleNavigateHistory}
                            gpsStatus={gpsStatus}
                            gpsAccuracy={gpsAccuracy}
                            onRetryGps={handleRetryGps}
                        />
                    </VStack>
                </Flex>

                <VisitPurposeModal
                    isOpen={isPurposeModalOpen}
                    onClose={onClosePurposeModal}
                    value={visitPurpose}
                    onChange={setVisitPurpose}
                    selectedClient={selectedClient}
                    commercialStatus={effectiveCommercialStatus}
                    isLoadingCommercialStatus={Boolean(
                        selectedSapCodeForStatus && isLoadingCommercialStatus && !effectiveCommercialStatus
                    )}
                    isNewClient={isSelectedClientProspect}
                    isSubmitting={isSubmitting || isCreatingVisit}
                    onConfirm={handleCheckInSubmit}
                />

                <CheckOutOutcomeModal
                    isOpen={isCheckOutModalOpen}
                    onClose={onCloseCheckOutModal}
                    activeVisit={activeVisit}
                    selectedClient={selectedClient}
                    commercialStatus={effectiveCommercialStatus}
                    isLoadingCommercialStatus={Boolean(
                        selectedSapCodeForStatus && isLoadingCommercialStatus && !effectiveCommercialStatus
                    )}
                    isSubmitting={isSubmitting || isCreatingVisit}
                    onConfirm={handleCheckOutConfirm}
                />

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