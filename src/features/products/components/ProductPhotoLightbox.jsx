import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Flex,
  HStack,
  IconButton,
  Image,
  Modal,
  ModalContent,
  ModalOverlay,
  Spinner,
  Text,
  VStack,
} from "@chakra-ui/react";
import {
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Images,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.5;
const SWIPE_THRESHOLD_PX = 45;
const DRAG_CLICK_THRESHOLD_PX = 6;
const BRAND_GREEN = "#126C36";
const SAFE_PHOTO_URL_RE = /^(https?:\/\/|\/(?!\/))/i;

/**
 * Deduplicates and validates photo URLs, allowing only http(s) or same-origin root-relative paths.
 */
function dedupeSafePhotoUrls(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const urls = [];
  for (const raw of rawList) {
    if (typeof raw !== "string") continue;
    const clean = raw.trim();
    if (!clean || !SAFE_PHOTO_URL_RE.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    urls.push(clean);
  }
  return urls;
}

/**
 * Collects and deduplicates all valid photo URLs from a Kodo/SAP product object.
 */
export function collectProductPhotos(product) {
  if (!product) return [];
  return dedupeSafePhotoUrls([
    product.foto_url,
    ...(Array.isArray(product.fotos) ? product.fotos : []),
  ]);
}

/**
 * Compact, interactive product thumbnail button that:
 * - Automatically advances to the next photo URL if the current one fails to load.
 * - Shows a subtle hover zoom indicator on desktop and a compact multi-photo badge when >1 photo is guaranteed.
 * - Keeps exact square dimensions with zero layout shift.
 */
export function ProductThumbnailButton({
  product,
  boxSize = "58px",
  imagePadding = "4px",
  borderColor = "gray.200",
  bg = "white",
  onOpenGallery,
  fallback = null,
  alt = "",
}) {
  const photos = useMemo(
    () => collectProductPhotos(product),
    [product?.foto_url, product?.fotos]
  );
  const photosKey = photos.join("|");
  const [photoIdx, setPhotoIdx] = useState(0);

  useEffect(() => {
    setPhotoIdx(0);
  }, [photosKey]);

  const currentSrc = photoIdx < photos.length ? photos[photoIdx] : null;
  const remainingPhotos = useMemo(
    () => (photoIdx < photos.length ? photos.slice(photoIdx) : []),
    [photos, photoIdx]
  );

  if (!currentSrc) {
    return fallback;
  }

  const label =
    alt || product?.sapMatch?.sigla || product?.codigo || "Producto";
  const showMultiBadge =
    remainingPhotos.length > 1 && product?.photoSource !== "surefilter_cdn";

  const handleClick = (e) => {
    e.stopPropagation();
    if (typeof onOpenGallery === "function") {
      onOpenGallery({
        images: remainingPhotos,
        initialIndex: 0,
        product,
      });
    }
  };

  return (
    <Box
      as="button"
      type="button"
      role="group"
      onClick={handleClick}
      position="relative"
      w={boxSize}
      h={boxSize}
      borderRadius="lg"
      bg={bg}
      border="1px solid"
      borderColor={borderColor}
      display="flex"
      alignItems="center"
      justifyContent="center"
      overflow="hidden"
      p={imagePadding}
      flexShrink={0}
      cursor="zoom-in"
      transition="all 0.15s ease"
      _hover={{
        borderColor: BRAND_GREEN,
        boxShadow: "0 0 0 1px rgba(18, 108, 54, 0.25)",
      }}
      _focusVisible={{
        outline: "2px solid",
        outlineColor: BRAND_GREEN,
        outlineOffset: "2px",
      }}
      aria-label={`Ver imagen ampliada de ${label}${
        showMultiBadge ? ` (${remainingPhotos.length} fotos)` : ""
      }`}
      title="Clic para acercar"
    >
      <Image
        key={currentSrc}
        src={currentSrc}
        alt={label}
        w="full"
        h="full"
        objectFit="contain"
        loading="lazy"
        onError={() => setPhotoIdx((idx) => idx + 1)}
      />

      {/* Micro indicador de zoom al pasar el cursor en escritorio */}
      <Flex
        position="absolute"
        top="3px"
        right="3px"
        bg="blackAlpha.600"
        color="white"
        borderRadius="md"
        p="3px"
        align="center"
        justify="center"
        opacity={0}
        _groupHover={{ opacity: 1 }}
        transition="opacity 0.15s ease"
        pointerEvents="none"
      >
        <ZoomIn size={11} />
      </Flex>

      {/* Badge discreto de múltiples fotos (solo fuentes verificadas, no especulativas) */}
      {showMultiBadge && (
        <HStack
          spacing="2px"
          position="absolute"
          bottom="2px"
          right="2px"
          bg="blackAlpha.700"
          color="white"
          fontSize="9px"
          fontWeight="700"
          lineHeight="1"
          px="4px"
          py="2px"
          borderRadius="sm"
          pointerEvents="none"
        >
          <Images size={9} />
          <Text as="span">{remainingPhotos.length}</Text>
        </HStack>
      )}
    </Box>
  );
}

/**
 * Responsive multi-photo lightbox with zoom, drag-to-pan, mobile swipe,
 * thumbnail squares ("recuadritos") when >1 valid photo exists, and automatic
 * broken-URL pruning.
 */
export default function ProductPhotoLightbox({
  isOpen,
  onClose,
  images = [],
  title = "",
  subtitle = "",
  initialIndex = 0,
}) {
  const dedupedImages = useMemo(() => dedupeSafePhotoUrls(images), [images]);

  const imagesKey = dedupedImages.join("|");

  const [failedUrls, setFailedUrls] = useState(() => new Set());
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isMainLoading, setIsMainLoading] = useState(false);
  const [stageNode, setStageNode] = useState(null);

  const stageRef = useRef(null);
  const setStageElement = useCallback((node) => {
    stageRef.current = node;
    setStageNode(node);
  }, []);
  const imgRef = useRef(null);
  const zoomRef = useRef(MIN_ZOOM);
  const failedUrlsRef = useRef(new Set());
  const currentImageRef = useRef(null);
  const dragRef = useRef({
    active: false,
    pointerId: null,
    pointerType: "mouse",
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    moved: false,
  });

  // Lock background scroll only when opened standalone (preserve parent modal lock if already hidden)
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return undefined;
    if (document.body.style.overflow === "hidden") return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Reset gallery state whenever the lightbox opens or the image list changes
  useEffect(() => {
    if (!isOpen) return;
    failedUrlsRef.current = new Set();
    setFailedUrls(new Set());
    const safeInitial = Math.max(
      0,
      Math.min(Number(initialIndex) || 0, Math.max(0, dedupedImages.length - 1))
    );
    setActiveIndex(safeInitial);
    zoomRef.current = MIN_ZOOM;
    setZoom(MIN_ZOOM);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
  }, [isOpen, imagesKey, initialIndex, dedupedImages.length]);

  const validImages = useMemo(
    () => dedupedImages.filter((url) => !failedUrls.has(url)),
    [dedupedImages, failedUrls]
  );

  // Clamp activeIndex if validImages shrinks due to broken-URL pruning
  useEffect(() => {
    if (validImages.length > 0 && activeIndex >= validImages.length) {
      setActiveIndex(validImages.length - 1);
    }
  }, [validImages.length, activeIndex]);

  const safeIndex =
    validImages.length > 0 ? Math.min(activeIndex, validImages.length - 1) : 0;
  const currentImage = validImages[safeIndex] || null;
  currentImageRef.current = currentImage;
  const hasMultiple = validImages.length > 1;

  useEffect(() => {
    if (!isOpen || !currentImage) {
      setIsMainLoading(false);
      return;
    }
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setIsMainLoading(false);
    } else {
      setIsMainLoading(true);
    }
  }, [isOpen, currentImage]);

  const markUrlFailed = useCallback(
    (url) => {
      if (!url || failedUrlsRef.current.has(url)) return;
      const failedPos = dedupedImages.indexOf(url);
      const activePos = currentImageRef.current
        ? dedupedImages.indexOf(currentImageRef.current)
        : -1;
      failedUrlsRef.current.add(url);
      setFailedUrls(new Set(failedUrlsRef.current));
      if (failedPos !== -1 && activePos !== -1 && failedPos < activePos) {
        setActiveIndex((prev) => Math.max(0, prev - 1));
      }
    },
    [dedupedImages]
  );

  const clampPan = useCallback((nextX, nextY, targetZoom) => {
    if (targetZoom <= MIN_ZOOM) return { x: 0, y: 0 };
    const rect = stageRef.current?.getBoundingClientRect();
    const width = rect?.width || 480;
    const height = rect?.height || 360;
    const imgW = imgRef.current?.offsetWidth || width;
    const imgH = imgRef.current?.offsetHeight || height;
    const maxX = Math.max(0, (imgW * targetZoom - width) / 2);
    const maxY = Math.max(0, (imgH * targetZoom - height) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nextX)),
      y: Math.max(-maxY, Math.min(maxY, nextY)),
    };
  }, []);

  const applyZoom = useCallback(
    (nextZoomRaw) => {
      const clamped = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, Math.round(nextZoomRaw * 10) / 10)
      );
      zoomRef.current = clamped;
      setZoom(clamped);
      setPan((prev) => clampPan(prev.x, prev.y, clamped));
    },
    [clampPan]
  );

  const applyZoomDelta = useCallback(
    (delta) => {
      applyZoom(zoomRef.current + delta);
    },
    [applyZoom]
  );

  const resetView = useCallback(() => {
    zoomRef.current = MIN_ZOOM;
    setZoom(MIN_ZOOM);
    setPan({ x: 0, y: 0 });
  }, []);

  const goToIndex = useCallback(
    (idx) => {
      if (validImages.length === 0) return;
      const normalized =
        ((idx % validImages.length) + validImages.length) % validImages.length;
      setActiveIndex(normalized);
      resetView();
    },
    [validImages.length, resetView]
  );

  const goPrev = useCallback(() => {
    if (!hasMultiple) return;
    goToIndex(safeIndex - 1);
  }, [hasMultiple, goToIndex, safeIndex]);

  const goNext = useCallback(() => {
    if (!hasMultiple) return;
    goToIndex(safeIndex + 1);
  }, [hasMultiple, goToIndex, safeIndex]);

  // Keyboard navigation & zoom controls (+ isolated Escape so parent modal stays open)
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
        return;
      }
      if (e.key === "ArrowLeft" && hasMultiple) {
        e.preventDefault();
        e.stopPropagation();
        goPrev();
      } else if (e.key === "ArrowRight" && hasMultiple) {
        e.preventDefault();
        e.stopPropagation();
        goNext();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        e.stopPropagation();
        applyZoomDelta(ZOOM_STEP);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        e.stopPropagation();
        applyZoomDelta(-ZOOM_STEP);
      } else if (e.key === "0") {
        e.preventDefault();
        e.stopPropagation();
        resetView();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, onClose, hasMultiple, goPrev, goNext, applyZoomDelta, resetView]);

  // Non-passive mouse wheel zoom on desktop stage
  useEffect(() => {
    if (!isOpen || !stageNode) return undefined;
    const handleWheel = (e) => {
      if (!currentImage) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
      applyZoomDelta(delta);
    };
    stageNode.addEventListener("wheel", handleWheel, { passive: false });
    return () => stageNode.removeEventListener("wheel", handleWheel);
  }, [isOpen, stageNode, currentImage, applyZoomDelta]);

  const handlePointerDown = (e) => {
    if (!currentImage) return;
    if (dragRef.current.active) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      pointerType: e.pointerType || "mouse",
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    };

    if (zoom > MIN_ZOOM || e.pointerType === "touch") {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported on target
      }
    }
    if (zoom > MIN_ZOOM) {
      setIsDragging(true);
    }
  };

  const handlePointerMove = (e) => {
    const state = dragRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (Math.hypot(dx, dy) > DRAG_CLICK_THRESHOLD_PX) {
      state.moved = true;
    }

    if (zoom > MIN_ZOOM) {
      setPan(clampPan(state.origX + dx, state.origY + dy, zoom));
    }
  };

  const handlePointerUp = (e) => {
    const state = dragRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    const wasMoved = state.moved;
    const pointerType = state.pointerType;

    state.active = false;
    setIsDragging(false);

    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    // Horizontal swipe navigation at 1x zoom on touch devices (or horizontal drag > threshold)
    if (
      zoom === MIN_ZOOM &&
      hasMultiple &&
      pointerType === "touch" &&
      Math.abs(dx) > SWIPE_THRESHOLD_PX &&
      Math.abs(dx) > Math.abs(dy) * 1.2
    ) {
      if (dx < 0) {
        goNext();
      } else {
        goPrev();
      }
      return;
    }

    // Clean click/tap toggles 1x <-> 2x zoom
    if (!wasMoved) {
      applyZoom(zoom > MIN_ZOOM ? MIN_ZOOM : 2);
    }
  };

  const handlePointerCancel = (e) => {
    const state = dragRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;
    state.active = false;
    setIsDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isCentered
      size={{ base: "full", md: "4xl" }}
      blockScrollOnMount={false}
      returnFocusOnClose={false}
      closeOnEsc={false}
    >
      <ModalOverlay
        bg="blackAlpha.800"
        backdropFilter="blur(4px)"
        zIndex={1600}
      />
      <ModalContent
        containerProps={{ zIndex: 1601 }}
        bg="gray.900"
        color="white"
        borderRadius={{ base: "none", md: "2xl" }}
        mx={{ base: 0, md: 4 }}
        my={{ base: 0, md: 4 }}
        h={{ base: "100dvh", md: "auto" }}
        maxH={{ base: "100dvh", md: "92vh" }}
        overflow="hidden"
        display="flex"
        flexDirection="column"
        border={{ base: "none", md: "1px solid" }}
        borderColor="whiteAlpha.200"
        boxShadow="2xl"
      >
        {/* Header Bar */}
        <Flex
          align="center"
          justify="space-between"
          gap={3}
          px={{ base: 3.5, md: 5 }}
          py={{ base: 3, md: 3.5 }}
          borderBottom="1px solid"
          borderColor="whiteAlpha.200"
          flexShrink={0}
        >
          <VStack align="start" spacing={0.5} minW={0} flex="1">
            <Text
              fontSize={{ base: "sm", md: "md" }}
              fontWeight="800"
              color="white"
              noOfLines={1}
              w="full"
            >
              {title || "Vista del producto"}
            </Text>
            {subtitle && (
              <Text
                fontSize="xs"
                color="whiteAlpha.700"
                noOfLines={1}
                w="full"
              >
                {subtitle}
              </Text>
            )}
          </VStack>

          <HStack spacing={2} flexShrink={0}>
            {hasMultiple && (
              <Box
                bg="whiteAlpha.200"
                color="white"
                px={2.5}
                py={1}
                borderRadius="full"
                fontSize="xs"
                fontWeight="700"
                letterSpacing="wide"
                aria-live="polite"
              >
                {safeIndex + 1} / {validImages.length}
              </Box>
            )}
            <IconButton
              icon={<X size={18} />}
              aria-label="Cerrar visor de imágenes"
              onClick={onClose}
              size="sm"
              minW="38px"
              h="38px"
              borderRadius="full"
              bg="whiteAlpha.200"
              color="white"
              _hover={{ bg: "whiteAlpha.300" }}
              _active={{ bg: "whiteAlpha.400" }}
            />
          </HStack>
        </Flex>

        {/* Body: Main Stage + Zoom Bar + Thumbnail Strip */}
        <Flex
          direction="column"
          justify="center"
          align="center"
          flex="1"
          minH={0}
          px={{ base: 3, md: 5 }}
          py={{ base: 3, md: 4 }}
          gap={{ base: 2.5, md: 3 }}
          overflow="hidden"
        >
          {/* Main White Stage */}
          <Box
            ref={setStageElement}
            position="relative"
            w="full"
            flex={{ base: "1", md: "none" }}
            minH={{ base: "160px", md: "auto" }}
            h={{ base: "auto", md: "58vh" }}
            bg="white"
            borderRadius={{ base: "xl", md: "2xl" }}
            overflow="hidden"
            display="flex"
            alignItems="center"
            justifyContent="center"
            userSelect="none"
            style={{ touchAction: "none" }}
            cursor={
              !currentImage
                ? "default"
                : zoom > MIN_ZOOM
                  ? isDragging
                    ? "grabbing"
                    : "grab"
                  : "zoom-in"
            }
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
          >
            {currentImage ? (
              <>
                {isMainLoading && (
                  <Flex
                    position="absolute"
                    inset={0}
                    align="center"
                    justify="center"
                    bg="whiteAlpha.800"
                    zIndex={1}
                    pointerEvents="none"
                  >
                    <Spinner color={BRAND_GREEN} size="md" thickness="3px" />
                  </Flex>
                )}

                <Image
                  ref={imgRef}
                  key={currentImage}
                  src={currentImage}
                  alt={
                    hasMultiple
                      ? `${title || "Producto"} (${safeIndex + 1} de ${validImages.length})`
                      : title || "Producto"
                  }
                  maxW="92%"
                  maxH="92%"
                  objectFit="contain"
                  draggable={false}
                  pointerEvents="none"
                  onLoad={() => setIsMainLoading(false)}
                  onError={() => {
                    setIsMainLoading(false);
                    markUrlFailed(currentImage);
                  }}
                  style={{
                    transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                    transition: isDragging ? "none" : "transform 0.18s ease-out",
                    willChange: "transform",
                  }}
                />
              </>
            ) : (
              <VStack spacing={2} color="gray.500" px={4} textAlign="center">
                <ImageOff size={36} />
                <Text fontSize="sm" fontWeight="700" color="gray.700">
                  No se pudo cargar la imagen
                </Text>
                <Text fontSize="xs" color="gray.500">
                  La fotografía de este producto no está disponible en este momento.
                </Text>
              </VStack>
            )}

            {/* Prev / Next Navigation Arrows (only when >1 valid photo) */}
            {hasMultiple && (
              <>
                <IconButton
                  icon={<ChevronLeft size={20} />}
                  aria-label="Imagen anterior"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    goPrev();
                  }}
                  position="absolute"
                  left={{ base: 2, md: 3 }}
                  top="50%"
                  transform="translateY(-50%)"
                  zIndex={2}
                  minW="40px"
                  h="40px"
                  borderRadius="full"
                  bg="blackAlpha.600"
                  color="white"
                  boxShadow="md"
                  _hover={{ bg: BRAND_GREEN }}
                  _active={{ bg: "#0e572b" }}
                />
                <IconButton
                  icon={<ChevronRight size={20} />}
                  aria-label="Imagen siguiente"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    goNext();
                  }}
                  position="absolute"
                  right={{ base: 2, md: 3 }}
                  top="50%"
                  transform="translateY(-50%)"
                  zIndex={2}
                  minW="40px"
                  h="40px"
                  borderRadius="full"
                  bg="blackAlpha.600"
                  color="white"
                  boxShadow="md"
                  _hover={{ bg: BRAND_GREEN }}
                  _active={{ bg: "#0e572b" }}
                />
              </>
            )}
          </Box>

          {/* Zoom Controls Toolbar */}
          {currentImage && (
            <Flex
              align="center"
              justify="center"
              gap={3}
              wrap="wrap"
              w="full"
              flexShrink={0}
            >
              <HStack
                spacing={1}
                bg="whiteAlpha.200"
                border="1px solid"
                borderColor="whiteAlpha.200"
                borderRadius="full"
                px={1.5}
                py={1}
              >
                <IconButton
                  icon={<ZoomOut size={16} />}
                  aria-label="Alejar imagen"
                  onClick={() => applyZoom(zoom - ZOOM_STEP)}
                  isDisabled={zoom <= MIN_ZOOM}
                  size="sm"
                  minW="36px"
                  h="34px"
                  borderRadius="full"
                  variant="ghost"
                  color="white"
                  _hover={{ bg: "whiteAlpha.200" }}
                  _disabled={{ opacity: 0.35, cursor: "not-allowed" }}
                />

                <Box
                  as="button"
                  type="button"
                  onClick={resetView}
                  px={2.5}
                  h="34px"
                  minW="58px"
                  borderRadius="full"
                  fontSize="xs"
                  fontWeight="800"
                  color="white"
                  bg={zoom > MIN_ZOOM ? BRAND_GREEN : "transparent"}
                  _hover={{ bg: zoom > MIN_ZOOM ? "#0e572b" : "whiteAlpha.200" }}
                  transition="background 0.15s ease"
                  aria-label="Restablecer zoom al 100%"
                  title="Restablecer zoom al 100%"
                >
                  {Math.round(zoom * 100)}%
                </Box>

                <IconButton
                  icon={<ZoomIn size={16} />}
                  aria-label="Acercar imagen"
                  onClick={() => applyZoom(zoom + ZOOM_STEP)}
                  isDisabled={zoom >= MAX_ZOOM}
                  size="sm"
                  minW="36px"
                  h="34px"
                  borderRadius="full"
                  variant="ghost"
                  color="white"
                  _hover={{ bg: "whiteAlpha.200" }}
                  _disabled={{ opacity: 0.35, cursor: "not-allowed" }}
                />

                {zoom > MIN_ZOOM && (
                  <IconButton
                    icon={<RotateCcw size={15} />}
                    aria-label="Restablecer vista"
                    onClick={resetView}
                    size="sm"
                    minW="36px"
                    h="34px"
                    borderRadius="full"
                    variant="ghost"
                    color="white"
                    _hover={{ bg: "whiteAlpha.200" }}
                    title="Restablecer zoom y posición"
                  />
                )}
              </HStack>

              <Text
                display={{ base: "none", md: "inline" }}
                fontSize="11px"
                color="whiteAlpha.600"
              >
                {zoom > MIN_ZOOM
                  ? "Arrastra para mover · Clic para 100%"
                  : "Clic o rueda del mouse para acercar"}
              </Text>
            </Flex>
          )}

          {/* Thumbnail Squares ("recuadritos") — ONLY when >1 valid photo exists */}
          {hasMultiple && (
            <Box w="full" overflowX="auto" py={1} flexShrink={0}>
              <HStack spacing={2} mx="auto" w="max-content" px={1}>
                {validImages.map((url, idx) => {
                  const isActive = idx === safeIndex;
                  return (
                    <Box
                      key={url}
                      as="button"
                      type="button"
                      onClick={() => goToIndex(idx)}
                      w={{ base: "52px", md: "58px" }}
                      h={{ base: "52px", md: "58px" }}
                      flexShrink={0}
                      bg="white"
                      borderRadius="lg"
                      p={1}
                      overflow="hidden"
                      display="flex"
                      alignItems="center"
                      justifyContent="center"
                      border="2px solid"
                      borderColor={isActive ? BRAND_GREEN : "whiteAlpha.400"}
                      boxShadow={
                        isActive
                          ? "0 0 0 2px rgba(18, 108, 54, 0.55)"
                          : "none"
                      }
                      opacity={isActive ? 1 : 0.78}
                      transition="all 0.15s ease"
                      _hover={{
                        opacity: 1,
                        borderColor: isActive ? BRAND_GREEN : "white",
                      }}
                      _focusVisible={{
                        outline: "2px solid",
                        outlineColor: BRAND_GREEN,
                        outlineOffset: "2px",
                      }}
                      aria-label={`Ver foto ${idx + 1} de ${validImages.length}`}
                      aria-current={isActive ? "true" : undefined}
                    >
                      <Image
                        src={url}
                        alt={`${title || "Producto"} miniatura ${idx + 1}`}
                        w="full"
                        h="full"
                        objectFit="contain"
                        draggable={false}
                        onError={() => markUrlFailed(url)}
                      />
                    </Box>
                  );
                })}
              </HStack>
            </Box>
          )}
        </Flex>
      </ModalContent>
    </Modal>
  );
}
