import React, { useEffect, useRef, useState } from "react";
import { Box, Button, Flex, HStack, IconButton, Text, VStack, Image } from "@chakra-ui/react";
import { ArrowRight, ChevronLeft, ChevronRight, MoveHorizontal } from "lucide-react";

function OrbitalLogo({ logoUrl, name }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  if (logoUrl && !failed) {
    return (
      <Flex
        w="86px"
        h="86px"
        borderRadius="2xl"
        bg="white"
        border="1px solid"
        borderColor="gray.100"
        align="center"
        justify="center"
        p="8px"
        flexShrink={0}
        pointerEvents="none"
        boxShadow="xs"
      >
        <Image
          src={logoUrl}
          alt={name}
          draggable={false}
          w="full"
          h="full"
          objectFit="contain"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      </Flex>
    );
  }

  return (
    <Flex
      w="86px"
      h="86px"
      borderRadius="2xl"
      bg="green.50"
      border="1px solid"
      borderColor="green.200"
      color="green.800"
      align="center"
      justify="center"
      fontWeight="900"
      fontSize="xl"
      pointerEvents="none"
    >
      {String(name || "V").slice(0, 2).toUpperCase()}
    </Flex>
  );
}

export default function BrandOrbitalCarousel({ brands = [], onSelectBrand }) {
  const containerRef = useRef(null);
  const itemRefs = useRef([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isDraggingUI, setIsDraggingUI] = useState(false);

  const state = useRef({
    angle: 0,
    targetAngle: null,
    velocity: 0,
    isDragging: false,
    isHovering: false,
    pointerId: null,
    startX: 0,
    lastX: 0,
    dragDistance: 0,
  });

  useEffect(() => {
    if (!brands.length) return undefined;
    let rafId;
    const total = brands.length;
    const step = (Math.PI * 2) / total;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const render = () => {
      const s = state.current;
      const container = containerRef.current;

      if (container) {
        const width = container.offsetWidth || 960;
        const isCompact = width < 560;
        const radiusX = isCompact ? Math.min(width * 0.42, 220) : Math.min(width * 0.43, 490);
        const radiusY = isCompact ? Math.min(width * 0.11, 48) : Math.min(width * 0.095, 76);

        if (!s.isDragging) {
          if (s.targetAngle !== null) {
            const diff = s.targetAngle - s.angle;
            s.angle += diff * 0.12;
            if (Math.abs(diff) < 0.002) {
              s.angle = s.targetAngle;
              s.targetAngle = null;
            }
          } else if (Math.abs(s.velocity) > 0.00025) {
            s.angle += s.velocity;
            s.velocity *= 0.94;
            if (Math.abs(s.velocity) <= 0.00025) s.velocity = 0;
          } else if (!s.isHovering && !prefersReducedMotion) {
            // Giro orbital suave en reposo para darle vida a la vitrina
            s.angle -= 0.0014;
          }
        }

        let frontIdx = 0;
        let maxCos = -Infinity;

        for (let i = 0; i < total; i++) {
          const el = itemRefs.current[i];
          if (!el) continue;

          const itemAngle = s.angle + i * step;
          const sin = Math.sin(itemAngle);
          const cos = Math.cos(itemAngle);

          if (cos > maxCos) {
            maxCos = cos;
            frontIdx = i;
          }

          const depth = (cos + 1) / 2;
          const tx = sin * radiusX;
          const ty = cos * radiusY;
          const baseScale = isCompact ? 0.44 + depth * 0.46 : 0.56 + depth * 0.64;
          const scale = baseScale;
          const tilt = sin * cos * 0.075;

          const cosT = Math.cos(tilt);
          const sinT = Math.sin(tilt);
          const a = scale * cosT;
          const b = scale * sinT;
          const c = -scale * sinT;
          const d = scale * cosT;

          el.style.transform = `matrix(${a.toFixed(4)}, ${b.toFixed(4)}, ${c.toFixed(4)}, ${d.toFixed(4)}, ${tx.toFixed(2)}, ${ty.toFixed(2)})`;
          el.style.opacity = (0.34 + depth * 0.66).toFixed(3);
          el.style.zIndex = String(Math.round(depth * 100));
        }

        setActiveIndex((prev) => (prev !== frontIdx ? frontIdx : prev));
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [brands.length]);

  const rotateToIndex = (index) => {
    if (!brands.length) return;
    const total = brands.length;
    const normalizedIdx = ((index % total) + total) % total;
    const step = (Math.PI * 2) / total;
    const desired = -normalizedIdx * step;
    const current = state.current.angle;
    const diff = Math.atan2(Math.sin(desired - current), Math.cos(desired - current));
    state.current.velocity = 0;
    state.current.targetAngle = current + diff;
  };

  const onPointerDown = (e) => {
    state.current.isDragging = true;
    state.current.targetAngle = null;
    state.current.velocity = 0;
    state.current.startX = e.clientX;
    state.current.lastX = e.clientX;
    state.current.dragDistance = 0;
    state.current.pointerId = e.pointerId;
  };

  const onPointerMove = (e) => {
    if (!state.current.isDragging) return;
    const dx = e.clientX - state.current.lastX;
    state.current.lastX = e.clientX;
    state.current.dragDistance += Math.abs(dx);

    if (state.current.dragDistance > 5 && !isDraggingUI) {
      setIsDraggingUI(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignorar si ya no aplica
      }
    }

    const deltaAngle = dx * 0.0055;
    state.current.angle += deltaAngle;
    state.current.velocity = deltaAngle;
  };

  const onPointerUp = (e) => {
    if (!state.current.isDragging) return;
    state.current.isDragging = false;
    setIsDraggingUI(false);
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignorar
    }
  };

  const handleCardClick = (index, brand) => {
    if (state.current.dragDistance > 8) return;
    if (index === activeIndex) {
      onSelectBrand?.(brand.make);
      return;
    }
    rotateToIndex(index);
  };

  const activeBrand = brands[activeIndex] || brands[0];

  return (
    <Box
      position="relative"
      zIndex={1}
      sx={{ isolation: "isolate" }}
      bg="white"
      border="1px solid"
      borderColor="gray.200"
      borderRadius="2xl"
      px={{ base: 3, md: 4 }}
      pt={{ base: 2, md: 2 }}
      pb={{ base: 3, md: 3.5 }}
      boxShadow="xs"
      userSelect="none"
      onMouseEnter={() => {
        state.current.isHovering = true;
      }}
      onMouseLeave={() => {
        state.current.isHovering = false;
      }}
    >
      {/* Escenario orbital arrastrable */}
      <Box
        ref={containerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        position="relative"
        w="full"
        h={{ base: "285px", md: "345px" }}
        overflow="hidden"
        cursor={isDraggingUI ? "grabbing" : "grab"}
        sx={{ touchAction: "pan-y" }}
        borderRadius="xl"
        bg="radial-gradient(ellipse at 50% 62%, rgba(18, 108, 54, 0.06) 0%, rgba(255, 255, 255, 0) 68%)"
      >

        {/* Controles laterales discretos */}
        <IconButton
          aria-label="Marca anterior"
          icon={<ChevronLeft size={18} />}
          size="sm"
          isRound
          bg="white"
          color="green.800"
          border="1px solid"
          borderColor="gray.200"
          boxShadow="sm"
          _hover={{ bg: "green.50", borderColor: "green.400" }}
          position="absolute"
          left={{ base: 1.5, md: 3 }}
          top="50%"
          transform="translateY(-50%)"
          zIndex={120}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            rotateToIndex(activeIndex - 1);
          }}
        />

        <IconButton
          aria-label="Marca siguiente"
          icon={<ChevronRight size={18} />}
          size="sm"
          isRound
          bg="white"
          color="green.800"
          border="1px solid"
          borderColor="gray.200"
          boxShadow="sm"
          _hover={{ bg: "green.50", borderColor: "green.400" }}
          position="absolute"
          right={{ base: 1.5, md: 3 }}
          top="50%"
          transform="translateY(-50%)"
          zIndex={120}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            rotateToIndex(activeIndex + 1);
          }}
        />

        {/* Tarjetas orbitales (transform directo al DOM a 60/120fps) */}
        {brands.map((brand, i) => {
          const isFront = i === activeIndex;
          return (
            <button
              key={brand.make}
              type="button"
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              onClick={() => handleCardClick(i, brand)}
              style={{
                position: "absolute",
                left: "50%",
                top: "40%",
                width: "224px",
                height: "182px",
                marginLeft: "-112px",
                marginTop: "-91px",
                background: isFront ? "#ffffff" : "#fbfcfb",
                border: isFront ? "2.5px solid #126C36" : "1px solid #e2e8f0",
                borderRadius: "22px",
                boxShadow: isFront
                  ? "0 22px 44px rgba(18, 108, 54, 0.20)"
                  : "0 10px 24px rgba(15, 23, 42, 0.07)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                padding: "16px",
                cursor: "pointer",
                willChange: "transform, opacity",
                outline: "none",
              }}
            >
              <OrbitalLogo logoUrl={brand.logoUrl} name={brand.make} />
              <Text
                as="span"
                fontWeight="900"
                fontSize="18px"
                color="gray.900"
                lineHeight="1.15"
                noOfLines={1}
              >
                {brand.make}
              </Text>
              <Text
                as="span"
                fontSize="12px"
                fontWeight="600"
                color="gray.500"
                noOfLines={1}
              >
                {brand.tag}
              </Text>
            </button>
          );
        })}
      </Box>

      {/* Pie interactivo: pista de arrastre + CTA directo para la marca enfocada */}
      {activeBrand && (
        <Flex
          direction={{ base: "column", sm: "row" }}
          align="center"
          justify="space-between"
          gap={2.5}
          pt={3}
          mt={1}
          borderTop="1px solid"
          borderColor="gray.100"
        >
          <HStack spacing={1.5} color="gray.500">
            <MoveHorizontal size={14} />
            <Text fontSize="11px" fontWeight="600">
              Arrastra la órbita o haz clic en una marca para enfocarla
            </Text>
          </HStack>

          <Button
            size="sm"
            bg="#126C36"
            color="white"
            _hover={{ bg: "#0e572b", transform: "translateY(-1px)" }}
            borderRadius="xl"
            px={4}
            fontWeight="800"
            fontSize="xs"
            rightIcon={<ArrowRight size={14} />}
            boxShadow="sm"
            onClick={() => onSelectBrand?.(activeBrand.make)}
          >
            Ver modelos y stock SAP de {activeBrand.make}
          </Button>
        </Flex>
      )}
    </Box>
  );
}
