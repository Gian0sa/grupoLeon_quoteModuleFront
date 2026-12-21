import { Marker, Popup } from "react-leaflet";
import { Box, Text, Badge, HStack } from "@chakra-ui/react";
import { formatDateTime, calculateDurationSeconds, formatDurationCompact } from "../utils/dateUtils";
import { MIN_VALID_VISIT_SECONDS, getVisitOutcomeMeta, getVisitPurposeMeta, isAutoClosedVisit } from "../utils/visitMetadata";
import { createNumberedIcon, createPinIcon } from "../utils/iconsmap";

export default function MapMarkers({ groupedVisits = [], selectedVendor, hoveredStore, onMarkerClick, showRoute, vendorColorMap = {} }) {
    const isVendorMatch = (vendorName) => {
        if (!selectedVendor || selectedVendor === "all") return true;
        if (!vendorName) return false;
        const cleanSel = String(selectedVendor).replace(/^\d+\.\s*/, "").toLowerCase().trim();
        const cleanVen = String(vendorName).replace(/^\d+\.\s*/, "").toLowerCase().trim();
        return cleanVen.includes(cleanSel) || cleanSel.includes(cleanVen) || vendorName.toLowerCase() === selectedVendor.toLowerCase();
    };

    if (!Array.isArray(groupedVisits)) return null;

    return (
        <>
            {groupedVisits.map((group) => {
                if (!group) return null;

                const hasIn = Boolean(group.in && isVendorMatch(group.in.vendorName));
                const lat = group.in?.latitude !== undefined && group.in?.latitude !== null ? Number(group.in.latitude) : null;
                const lng = group.in?.longitude !== undefined && group.in?.longitude !== null ? Number(group.in.longitude) : null;
                const hasValidCoords = lat !== null && lng !== null && !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0;

                if (!hasIn || !hasValidCoords) return null;

                const isHovered = hoveredStore === group.id;
                const showSequence = showRoute && selectedVendor !== "all" && group.sequenceNumber;
                const vendorName = group.in?.vendorName || group.out?.vendorName;
                const vendorColor = (vendorColorMap && (vendorColorMap[vendorName] || vendorColorMap[selectedVendor])) || "#0e572b";

                return (
                    <div key={group.id || `${lat}-${lng}`}>
                        <Marker
                            position={[lat, lng]}
                            icon={showSequence ? createNumberedIcon(group.sequenceNumber, vendorColor) : createPinIcon(vendorColor, isHovered)}
                            eventHandlers={{
                                click: () => onMarkerClick && onMarkerClick(group),
                            }}
                        >
                            <Popup maxWidth={260} className="custom-leaflet-popup">
                                <Box p={2.5}>
                                    <HStack justify="space-between" mb={2} flexWrap="wrap" gap={1}>
                                        {showSequence ? (
                                            <Badge colorScheme="emerald" variant="solid" borderRadius="full" px={2} fontSize="10px">
                                                Parada #{group.sequenceNumber}
                                            </Badge>
                                        ) : (
                                            <Badge colorScheme="green" variant="subtle" borderRadius="md" px={2} fontSize="10px">
                                                ✓ CHECK IN
                                            </Badge>
                                        )}
                                    </HStack>

                                    <Text fontWeight="800" fontSize="13px" color="gray.900" mb={1} lineHeight="1.2">
                                        📍 {group.storeName || "Punto de Visita"}
                                    </Text>

                                    <Text fontSize="11px" fontWeight="700" color="gray.700" mb={0.5}>
                                        👤 {group.in?.vendorName || "Vendedor"}
                                    </Text>

                                    <Text fontSize="10px" color="gray.500" mb={1.5}>
                                        🕐 {formatDateTime(group.in?.createdAt)}
                                    </Text>

                                    {(() => {
                                        const purposeMeta = getVisitPurposeMeta(group.visitPurpose || group.out?.visitPurpose || group.in?.visitPurpose);
                                        const outcomeMeta = getVisitOutcomeMeta(group.visitOutcome || group.out?.visitOutcome);
                                        const durSec = group.out
                                            ? (group.durationSeconds ?? group.out?.durationSeconds ?? calculateDurationSeconds(group.in?.createdAt, group.out?.createdAt))
                                            : null;
                                        const isAutoClosed = Boolean(group.isAutoClosed || isAutoClosedVisit(group.out));
                                        const isShort = Boolean(
                                            group.out &&
                                            !isAutoClosed &&
                                            (group.isShortVisit || group.out?.isShortVisit || (durSec !== null && durSec < MIN_VALID_VISIT_SECONDS))
                                        );
                                        if (!purposeMeta && !outcomeMeta && durSec === null && !isAutoClosed) return null;
                                        return (
                                            <HStack spacing={1} flexWrap="wrap" mb={1.5}>
                                                {isAutoClosed && (
                                                    <Badge colorScheme="red" variant="solid" fontSize="9px" borderRadius="full" px={1.5}>
                                                        ⚠️ No cerró (Auto 7:30 PM)
                                                    </Badge>
                                                )}
                                                {purposeMeta && (
                                                    <Badge colorScheme={purposeMeta.colorScheme} fontSize="9px" borderRadius="full" px={1.5}>
                                                        {purposeMeta.shortLabel}
                                                    </Badge>
                                                )}
                                                {!isAutoClosed && outcomeMeta && (
                                                    <Badge colorScheme={outcomeMeta.colorScheme} variant="outline" fontSize="9px" borderRadius="full" px={1.5}>
                                                        {outcomeMeta.shortLabel}
                                                    </Badge>
                                                )}
                                                {!isAutoClosed && durSec !== null && (
                                                    <Badge colorScheme={isShort ? "orange" : "green"} fontSize="9px" borderRadius="full" px={1.5}>
                                                        {isShort ? `⚠️ ${formatDurationCompact(durSec)}` : `⏱️ ${formatDurationCompact(durSec)}`}
                                                    </Badge>
                                                )}
                                            </HStack>
                                        );
                                    })()}

                                    {group.in?.imageUrl && (
                                        <Box
                                            mt={2}
                                            borderRadius="xl"
                                            overflow="hidden"
                                            border="2px solid"
                                            borderColor="green.400"
                                            boxShadow="0 4px 10px rgba(0,0,0,0.1)"
                                        >
                                            <img
                                                src={group.in.imageUrl}
                                                alt="Evidencia Check-In"
                                                style={{
                                                    width: "100%",
                                                    height: "110px",
                                                    objectFit: "cover",
                                                    display: "block"
                                                }}
                                            />
                                        </Box>
                                    )}
                                </Box>
                            </Popup>
                        </Marker>
                    </div>
                );
            })}
        </>
    );
}