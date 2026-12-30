/**
 * Sistema de Temas de Cabecera y validación de identidad exclusiva.
 * Módulo puro (sin dependencias de React ni de red) bajo Clean Architecture.
 */

export const DEFAULT_HEADER_THEME_KEY = "green";

/**
 * Normaliza cadenas de identidad (username / email):
 * minúsculas, sin acentos y sin prefijos numéricos tipo "001. ".
 */
function normalizeIdentityValue(value) {
  if (!value || typeof value !== "string") return "";
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^\d+\.\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Valida estrictamente si el usuario corresponde a Misael Cumapa.
 * Replica exactamente la lógica del backend (username y email evaluados por separado,
 * sin concatenar ambos campos ni otorgar acceso por rol ADMIN).
 */
export function isMisaelCumapaUser(user) {
  if (!user) return false;
  const userObj =
    typeof user === "string"
      ? { username: user }
      : typeof user === "object"
        ? user
        : null;
  if (!userObj) return false;

  const normalizedUsername = normalizeIdentityValue(userObj.username);
  if (
    normalizedUsername &&
    normalizedUsername.includes("misael") &&
    normalizedUsername.includes("cumapa")
  ) {
    return true;
  }

  const normalizedEmail = normalizeIdentityValue(userObj.email);
  if (normalizedEmail) {
    const localPart = normalizedEmail.split("@")[0] || "";
    const hasFullNameInEmail =
      localPart.includes("misael") && localPart.includes("cumapa");
    const hasInitialLastNameInEmail =
      localPart === "mcumapa" || /^m[._-]?cumapa(\d+)?$/.test(localPart);

    if (hasFullNameInEmail || hasInitialLastNameInEmail) {
      return true;
    }
  }

  return false;
}

/**
 * Definición oficial de paletas de cabecera.
 * Garantiza contraste WCAG AA (>= 4.5:1) en todos los temas manteniendo los colores
 * solicitados (#F7CAC9, #FF6EC7, Combinado y Verde Original).
 */
export const HEADER_THEMES = {
  // 1. VERDE ORIGINAL (DEFAULT INTOCABLE - REGLA 1: 100% PRESERVADO)
  green: {
    key: "green",
    label: "Verde Original",
    subtitle: "Identidad institucional",
    hex: "#126C36",
    secondaryHex: "#278847",
    baseBg: "#126C36",
    mainBg: "linear-gradient(135deg, #0e572b 0%, #126C36 50%, #0b4a24 100%)",
    circleBg: "#278847",
    circleSecondaryBg: "#278847",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "none",
    imageOpacity: 0.40,
    watermarkColor: "#278847",
    watermarkAccentColor: "#2D9650",
    overlayGradient:
      "linear-gradient(180deg, rgba(18, 108, 54, 0.15) 0%, rgba(11, 74, 36, 0.55) 100%)",
    textColor: "#ffffff",
    subtextColor: "whiteAlpha.900",
    accentColorScheme: "green",
    accentColor: "#126C36",
    accentHoverColor: "#0e572b",
    accentLightBg: "green.50",
    accentTextColor: "green.700",
    accentBorderColor: "emerald.200",
    chartWaveColor: "#10b981",
    pillTextColor: "white",
    glassBg: "rgba(255,255,255,0.16)",
    glassBorder: "rgba(255,255,255,0.25)",
    glassHoverBg: "whiteAlpha.300",
    avatarBg: "green.100",
    avatarIconColor: "green.700",
    activeMenuBg: "linear-gradient(135deg, #0e572b 0%, #126C36 50%, #0b4a24 100%)",
    activeMenuHoverBg: "#0e572b",
    badgeBg: "whiteAlpha.300",
    badgeBorderColor: "#126C36",
    dotColor: "green.300",
    dotShadow: "0 0 8px rgba(134, 239, 172, 0.8)",
    boxShadow: "0 14px 35px -8px rgba(18, 108, 54, 0.40)",
    drawerBoxShadow: "0 6px 20px rgba(18, 108, 54, 0.3)",
    menuActiveShadow: "0 4px 14px rgba(18, 108, 54, 0.25)",
    useDarkText: false,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.20)",
      pillBorder: "rgba(255, 255, 255, 0.28)",
      pillHoverBg: "rgba(255, 255, 255, 0.26)",
      pillHoverBorder: "rgba(255, 255, 255, 0.55)",
      pillShadow: "0 4px 18px rgba(0, 0, 0, 0.16)",
      pillHoverShadow: "0 8px 24px rgba(0, 0, 0, 0.24)",
      quotes: {
        iconColor: "#34d399",
        bgGlow: "rgba(52, 211, 153, 0.25)",
        borderColor: "rgba(52, 211, 153, 0.40)",
      },
      prices: {
        iconColor: "#4ade80",
        bgGlow: "rgba(74, 222, 128, 0.22)",
        borderColor: "rgba(74, 222, 128, 0.40)",
      },
      orders: {
        iconColor: "#60a5fa",
        bgGlow: "rgba(96, 165, 250, 0.22)",
        borderColor: "rgba(96, 165, 250, 0.40)",
      },
      receivable: {
        iconColor: "#f87171",
        bgGlow: "rgba(248, 113, 113, 0.22)",
        borderColor: "rgba(248, 113, 113, 0.40)",
      },
    },
  },

  // 2. ROSA PASTEL (#F7CAC9) - Suave, elegante y de alto contraste
  rose_pastel: {
    key: "rose_pastel",
    label: "Rosa Pastel",
    subtitle: "#F7CAC9 • Suave y legible",
    hex: "#F7CAC9",
    secondaryHex: "#F2A2A0",
    baseBg: "#F7CAC9",
    mainBg: "linear-gradient(135deg, #FDF0F0 0%, #F7CAC9 45%, #EEB4B3 100%)",
    circleBg: "#F2A2A0",
    circleSecondaryBg: "#F5B5B4",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "hue-rotate(220deg) saturate(0.9) brightness(1.35) contrast(0.95)",
    imageOpacity: 0.42,
    watermarkColor: "#E58A88",
    watermarkAccentColor: "#FF6EC7",
    overlayGradient:
      "linear-gradient(180deg, rgba(253, 240, 240, 0.20) 0%, rgba(238, 180, 179, 0.45) 100%)",
    textColor: "#3A0620",
    subtextColor: "#581235",
    accentColorScheme: "pink",
    accentColor: "#D94680",
    accentHoverColor: "#BE185D",
    accentLightBg: "#FDF2F8",
    accentTextColor: "#BE185D",
    accentBorderColor: "#FBCFE8",
    chartWaveColor: "#EC4899",
    pillTextColor: "#3A0620",
    glassBg: "rgba(255, 255, 255, 0.58)",
    glassBorder: "rgba(58, 6, 32, 0.18)",
    glassHoverBg: "rgba(255, 255, 255, 0.78)",
    avatarBg: "pink.100",
    avatarIconColor: "#9D174D",
    activeMenuBg: "linear-gradient(135deg, #FBE2E1 0%, #F7CAC9 50%, #EEB0AE 100%)",
    activeMenuHoverBg: "#F2A2A0",
    badgeBg: "rgba(255, 255, 255, 0.68)",
    badgeBorderColor: "#F7CAC9",
    dotColor: "#9D174D",
    dotShadow: "0 0 8px rgba(157, 23, 77, 0.55)",
    boxShadow: "0 14px 35px -8px rgba(214, 130, 128, 0.38)",
    drawerBoxShadow: "0 6px 20px rgba(214, 130, 128, 0.35)",
    menuActiveShadow: "0 4px 14px rgba(214, 130, 128, 0.30)",
    useDarkText: true,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.65)",
      pillBorder: "rgba(58, 6, 32, 0.18)",
      pillHoverBg: "rgba(255, 255, 255, 0.88)",
      pillHoverBorder: "rgba(58, 6, 32, 0.35)",
      pillShadow: "0 4px 14px rgba(74, 14, 44, 0.10)",
      pillHoverShadow: "0 8px 20px rgba(74, 14, 44, 0.16)",
      quotes: {
        iconColor: "#9D174D",
        bgGlow: "rgba(157, 23, 77, 0.14)",
        borderColor: "rgba(157, 23, 77, 0.28)",
      },
      prices: {
        iconColor: "#C026D3",
        bgGlow: "rgba(192, 38, 211, 0.14)",
        borderColor: "rgba(192, 38, 211, 0.28)",
      },
      orders: {
        iconColor: "#7C3AED",
        bgGlow: "rgba(124, 58, 237, 0.14)",
        borderColor: "rgba(124, 58, 237, 0.28)",
      },
      receivable: {
        iconColor: "#BE123C",
        bgGlow: "rgba(190, 18, 60, 0.14)",
        borderColor: "rgba(190, 18, 60, 0.28)",
      },
    },
  },

  // 3. ROSA FUCSIA (#FF6EC7) - Vibrante, enérgico y moderno
  rose_neon: {
    key: "rose_neon",
    label: "Rosa Fucsia",
    subtitle: "#FF6EC7 • Vibrante",
    hex: "#FF6EC7",
    secondaryHex: "#FF98D7",
    baseBg: "#FF6EC7",
    mainBg: "linear-gradient(135deg, #A20A5B 0%, #D91B82 45%, #FF6EC7 100%)",
    circleBg: "#FF98D7",
    circleSecondaryBg: "#FFA8DF",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "hue-rotate(185deg) saturate(1.8) brightness(1.15)",
    imageOpacity: 0.42,
    watermarkColor: "#F7CAC9",
    watermarkAccentColor: "#FFFFFF",
    overlayGradient:
      "linear-gradient(180deg, rgba(162, 10, 91, 0.25) 0%, rgba(90, 4, 50, 0.65) 100%)",
    textColor: "#FFF0F6",
    subtextColor: "#FCE7F3",
    accentColorScheme: "pink",
    accentColor: "#D91B82",
    accentHoverColor: "#A20A5B",
    accentLightBg: "pink.50",
    accentTextColor: "#BE185D",
    accentBorderColor: "pink.200",
    chartWaveColor: "#FF6EC7",
    pillTextColor: "#FFF0F6",
    glassBg: "rgba(255, 255, 255, 0.18)",
    glassBorder: "rgba(255, 255, 255, 0.28)",
    glassHoverBg: "rgba(255, 255, 255, 0.28)",
    avatarBg: "pink.100",
    avatarIconColor: "#BE185D",
    activeMenuBg: "linear-gradient(135deg, #A20A5B 0%, #D91B82 50%, #FF6EC7 100%)",
    activeMenuHoverBg: "#A20A5B",
    badgeBg: "rgba(255, 255, 255, 0.20)",
    badgeBorderColor: "#FF6EC7",
    dotColor: "#FFB3E3",
    dotShadow: "0 0 10px rgba(255, 179, 227, 0.9)",
    boxShadow: "0 14px 35px -8px rgba(217, 27, 130, 0.45)",
    drawerBoxShadow: "0 6px 20px rgba(217, 27, 130, 0.35)",
    menuActiveShadow: "0 4px 14px rgba(217, 27, 130, 0.32)",
    useDarkText: false,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.20)",
      pillBorder: "rgba(255, 255, 255, 0.30)",
      pillHoverBg: "rgba(255, 255, 255, 0.28)",
      pillHoverBorder: "rgba(255, 255, 255, 0.60)",
      pillShadow: "0 4px 18px rgba(162, 10, 91, 0.35)",
      pillHoverShadow: "0 8px 24px rgba(162, 10, 91, 0.45)",
      quotes: {
        iconColor: "#FBCFE8",
        bgGlow: "rgba(251, 207, 232, 0.25)",
        borderColor: "rgba(251, 207, 232, 0.45)",
      },
      prices: {
        iconColor: "#F472B6",
        bgGlow: "rgba(244, 114, 182, 0.25)",
        borderColor: "rgba(244, 114, 182, 0.45)",
      },
      orders: {
        iconColor: "#C084FC",
        bgGlow: "rgba(192, 132, 252, 0.25)",
        borderColor: "rgba(192, 132, 252, 0.45)",
      },
      receivable: {
        iconColor: "#FDA4AF",
        bgGlow: "rgba(253, 164, 175, 0.25)",
        borderColor: "rgba(253, 164, 175, 0.45)",
      },
    },
  },

  // 4. COMBINADO (#FF6EC7 + #F7CAC9) - Fusión equilibrada y armónica
  rose_combined: {
    key: "rose_combined",
    label: "Combinado",
    subtitle: "#FF6EC7 + #F7CAC9",
    hex: "#FF6EC7",
    secondaryHex: "#F7CAC9",
    baseBg: "#FF6EC7",
    mainBg: "linear-gradient(135deg, #8B124F 0%, #C82476 40%, #E8659C 75%, #F7CAC9 100%)",
    circleBg: "#F7CAC9",
    circleSecondaryBg: "#FF9CE0",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "hue-rotate(200deg) saturate(1.5) brightness(1.2)",
    imageOpacity: 0.40,
    watermarkColor: "#F7CAC9",
    watermarkAccentColor: "#FFFFFF",
    overlayGradient:
      "linear-gradient(180deg, rgba(139, 18, 79, 0.22) 0%, rgba(90, 4, 50, 0.60) 100%)",
    textColor: "#FFF0F6",
    subtextColor: "#FCE7F3",
    accentColorScheme: "pink",
    accentColor: "#C82476",
    accentHoverColor: "#8B124F",
    accentLightBg: "pink.50",
    accentTextColor: "#BE185D",
    accentBorderColor: "pink.200",
    chartWaveColor: "#FF6EC7",
    pillTextColor: "#FFF0F6",
    glassBg: "rgba(255, 255, 255, 0.18)",
    glassBorder: "rgba(255, 255, 255, 0.28)",
    glassHoverBg: "rgba(255, 255, 255, 0.28)",
    avatarBg: "pink.100",
    avatarIconColor: "#9D174D",
    activeMenuBg: "linear-gradient(135deg, #8B124F 0%, #C82476 50%, #F7CAC9 100%)",
    activeMenuHoverBg: "#8B124F",
    badgeBg: "rgba(255, 255, 255, 0.20)",
    badgeBorderColor: "#FF6EC7",
    dotColor: "#FBCFE8",
    dotShadow: "0 0 10px rgba(251, 207, 232, 0.85)",
    boxShadow: "0 14px 35px -8px rgba(200, 36, 118, 0.42)",
    drawerBoxShadow: "0 6px 20px rgba(200, 36, 118, 0.35)",
    menuActiveShadow: "0 4px 14px rgba(200, 36, 118, 0.30)",
    useDarkText: false,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.20)",
      pillBorder: "rgba(255, 255, 255, 0.30)",
      pillHoverBg: "rgba(255, 255, 255, 0.28)",
      pillHoverBorder: "rgba(255, 255, 255, 0.60)",
      pillShadow: "0 4px 18px rgba(139, 18, 79, 0.32)",
      pillHoverShadow: "0 8px 24px rgba(139, 18, 79, 0.42)",
      quotes: {
        iconColor: "#FCE7F3",
        bgGlow: "rgba(252, 231, 243, 0.25)",
        borderColor: "rgba(252, 231, 243, 0.45)",
      },
      prices: {
        iconColor: "#F472B6",
        bgGlow: "rgba(244, 114, 182, 0.25)",
        borderColor: "rgba(244, 114, 182, 0.45)",
      },
      orders: {
        iconColor: "#E879F9",
        bgGlow: "rgba(232, 121, 249, 0.25)",
        borderColor: "rgba(232, 121, 249, 0.45)",
      },
      receivable: {
        iconColor: "#FDA4AF",
        bgGlow: "rgba(253, 164, 175, 0.25)",
        borderColor: "rgba(253, 164, 175, 0.45)",
      },
    },
  },

  // 5. AZUL OCÉANO (#1E40AF) - Profundo, corporativo y tecnológico
  blue_ocean: {
    key: "blue_ocean",
    label: "Azul Océano",
    subtitle: "#1E40AF • Profundo",
    hex: "#1E40AF",
    secondaryHex: "#3B82F6",
    baseBg: "#1E40AF",
    mainBg: "linear-gradient(135deg, #0F172A 0%, #1E3A8A 35%, #1D4ED8 75%, #2563EB 100%)",
    circleBg: "#3B82F6",
    circleSecondaryBg: "#60A5FA",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "hue-rotate(85deg) saturate(1.4) brightness(1.05)",
    imageOpacity: 0.40,
    watermarkColor: "#3B82F6",
    watermarkAccentColor: "#60A5FA",
    overlayGradient:
      "linear-gradient(180deg, rgba(30, 58, 138, 0.18) 0%, rgba(15, 23, 42, 0.60) 100%)",
    textColor: "#F0F7FF",
    subtextColor: "#BFDBFE",
    accentColorScheme: "blue",
    accentColor: "#1D4ED8",
    accentHoverColor: "#1E3A8A",
    accentLightBg: "blue.50",
    accentTextColor: "blue.700",
    accentBorderColor: "blue.200",
    chartWaveColor: "#3B82F6",
    pillTextColor: "#F0F7FF",
    glassBg: "rgba(255, 255, 255, 0.16)",
    glassBorder: "rgba(255, 255, 255, 0.25)",
    glassHoverBg: "whiteAlpha.300",
    avatarBg: "blue.100",
    avatarIconColor: "blue.800",
    activeMenuBg: "linear-gradient(135deg, #1E3A8A 0%, #1D4ED8 50%, #2563EB 100%)",
    activeMenuHoverBg: "#1E3A8A",
    badgeBg: "whiteAlpha.300",
    badgeBorderColor: "#1E40AF",
    dotColor: "#93C5FD",
    dotShadow: "0 0 10px rgba(147, 197, 253, 0.9)",
    boxShadow: "0 14px 35px -8px rgba(30, 64, 175, 0.45)",
    drawerBoxShadow: "0 6px 20px rgba(30, 64, 175, 0.32)",
    menuActiveShadow: "0 4px 14px rgba(30, 64, 175, 0.28)",
    useDarkText: false,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.20)",
      pillBorder: "rgba(255, 255, 255, 0.28)",
      pillHoverBg: "rgba(255, 255, 255, 0.26)",
      pillHoverBorder: "rgba(255, 255, 255, 0.55)",
      pillShadow: "0 4px 18px rgba(0, 0, 0, 0.16)",
      pillHoverShadow: "0 8px 24px rgba(0, 0, 0, 0.24)",
      quotes: {
        iconColor: "#67E8F9",
        bgGlow: "rgba(103, 232, 249, 0.22)",
        borderColor: "rgba(103, 232, 249, 0.42)",
      },
      prices: {
        iconColor: "#93C5FD",
        bgGlow: "rgba(147, 197, 253, 0.22)",
        borderColor: "rgba(147, 197, 253, 0.42)",
      },
      orders: {
        iconColor: "#818CF8",
        bgGlow: "rgba(129, 140, 248, 0.22)",
        borderColor: "rgba(129, 140, 248, 0.42)",
      },
      receivable: {
        iconColor: "#F472B6",
        bgGlow: "rgba(244, 114, 182, 0.22)",
        borderColor: "rgba(244, 114, 182, 0.42)",
      },
    },
  },

  // 6. PÚRPURA REAL (#7C3AED) - Majestuoso, creativo y sofisticado
  purple_violet: {
    key: "purple_violet",
    label: "Púrpura Real",
    subtitle: "#7C3AED • Elegante",
    hex: "#7C3AED",
    secondaryHex: "#A78BFA",
    baseBg: "#7C3AED",
    mainBg: "linear-gradient(135deg, #2E1065 0%, #581C87 35%, #7C3AED 75%, #8B5CF6 100%)",
    circleBg: "#A78BFA",
    circleSecondaryBg: "#C4B5FD",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "hue-rotate(130deg) saturate(1.5) brightness(1.1)",
    imageOpacity: 0.40,
    watermarkColor: "#A78BFA",
    watermarkAccentColor: "#C4B5FD",
    overlayGradient:
      "linear-gradient(180deg, rgba(88, 28, 135, 0.18) 0%, rgba(46, 16, 101, 0.60) 100%)",
    textColor: "#FAF5FF",
    subtextColor: "#E9D5FF",
    accentColorScheme: "purple",
    accentColor: "#7C3AED",
    accentHoverColor: "#581C87",
    accentLightBg: "purple.50",
    accentTextColor: "purple.700",
    accentBorderColor: "purple.200",
    chartWaveColor: "#8B5CF6",
    pillTextColor: "#FAF5FF",
    glassBg: "rgba(255, 255, 255, 0.16)",
    glassBorder: "rgba(255, 255, 255, 0.25)",
    glassHoverBg: "whiteAlpha.300",
    avatarBg: "purple.100",
    avatarIconColor: "purple.800",
    activeMenuBg: "linear-gradient(135deg, #4C1D95 0%, #6D28D9 50%, #7C3AED 100%)",
    activeMenuHoverBg: "#4C1D95",
    badgeBg: "whiteAlpha.300",
    badgeBorderColor: "#7C3AED",
    dotColor: "#C4B5FD",
    dotShadow: "0 0 10px rgba(196, 181, 253, 0.9)",
    boxShadow: "0 14px 35px -8px rgba(124, 58, 237, 0.45)",
    drawerBoxShadow: "0 6px 20px rgba(124, 58, 237, 0.32)",
    menuActiveShadow: "0 4px 14px rgba(124, 58, 237, 0.28)",
    useDarkText: false,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.20)",
      pillBorder: "rgba(255, 255, 255, 0.28)",
      pillHoverBg: "rgba(255, 255, 255, 0.26)",
      pillHoverBorder: "rgba(255, 255, 255, 0.55)",
      pillShadow: "0 4px 18px rgba(0, 0, 0, 0.16)",
      pillHoverShadow: "0 8px 24px rgba(0, 0, 0, 0.24)",
      quotes: {
        iconColor: "#C4B5FD",
        bgGlow: "rgba(196, 181, 253, 0.24)",
        borderColor: "rgba(196, 181, 253, 0.42)",
      },
      prices: {
        iconColor: "#E879F9",
        bgGlow: "rgba(232, 121, 249, 0.22)",
        borderColor: "rgba(232, 121, 249, 0.42)",
      },
      orders: {
        iconColor: "#818CF8",
        bgGlow: "rgba(129, 140, 248, 0.22)",
        borderColor: "rgba(129, 140, 248, 0.42)",
      },
      receivable: {
        iconColor: "#FB7185",
        bgGlow: "rgba(251, 113, 133, 0.22)",
        borderColor: "rgba(251, 113, 133, 0.42)",
      },
    },
  },

  // 7. CIAN NEÓN (#06B6D4) - Eléctrico, futurista y dinámico
  cyan_sky: {
    key: "cyan_sky",
    label: "Cian Neón",
    subtitle: "#06B6D4 • Eléctrico",
    hex: "#06B6D4",
    secondaryHex: "#67E8F9",
    baseBg: "#06B6D4",
    mainBg: "linear-gradient(135deg, #083344 0%, #0E7490 35%, #06B6D4 75%, #22D3EE 100%)",
    circleBg: "#67E8F9",
    circleSecondaryBg: "#A5F3FC",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "hue-rotate(45deg) saturate(1.6) brightness(1.15)",
    imageOpacity: 0.40,
    watermarkColor: "#67E8F9",
    watermarkAccentColor: "#A5F3FC",
    overlayGradient:
      "linear-gradient(180deg, rgba(14, 116, 144, 0.18) 0%, rgba(8, 51, 68, 0.58) 100%)",
    textColor: "#ECFEFF",
    subtextColor: "#A5F3FC",
    accentColorScheme: "cyan",
    accentColor: "#0891B2",
    accentHoverColor: "#0E7490",
    accentLightBg: "cyan.50",
    accentTextColor: "cyan.800",
    accentBorderColor: "cyan.200",
    chartWaveColor: "#06B6D4",
    pillTextColor: "#ECFEFF",
    glassBg: "rgba(255, 255, 255, 0.16)",
    glassBorder: "rgba(255, 255, 255, 0.25)",
    glassHoverBg: "whiteAlpha.300",
    avatarBg: "cyan.100",
    avatarIconColor: "cyan.800",
    activeMenuBg: "linear-gradient(135deg, #0E7490 0%, #0891B2 50%, #06B6D4 100%)",
    activeMenuHoverBg: "#0E7490",
    badgeBg: "whiteAlpha.300",
    badgeBorderColor: "#06B6D4",
    dotColor: "#67E8F9",
    dotShadow: "0 0 10px rgba(103, 232, 249, 0.95)",
    boxShadow: "0 14px 35px -8px rgba(6, 182, 212, 0.45)",
    drawerBoxShadow: "0 6px 20px rgba(6, 182, 212, 0.32)",
    menuActiveShadow: "0 4px 14px rgba(6, 182, 212, 0.28)",
    useDarkText: false,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.20)",
      pillBorder: "rgba(255, 255, 255, 0.28)",
      pillHoverBg: "rgba(255, 255, 255, 0.26)",
      pillHoverBorder: "rgba(255, 255, 255, 0.55)",
      pillShadow: "0 4px 18px rgba(0, 0, 0, 0.16)",
      pillHoverShadow: "0 8px 24px rgba(0, 0, 0, 0.24)",
      quotes: {
        iconColor: "#67E8F9",
        bgGlow: "rgba(103, 232, 249, 0.25)",
        borderColor: "rgba(103, 232, 249, 0.45)",
      },
      prices: {
        iconColor: "#34D399",
        bgGlow: "rgba(52, 211, 153, 0.22)",
        borderColor: "rgba(52, 211, 153, 0.42)",
      },
      orders: {
        iconColor: "#60A5FA",
        bgGlow: "rgba(96, 165, 250, 0.22)",
        borderColor: "rgba(96, 165, 250, 0.42)",
      },
      receivable: {
        iconColor: "#F472B6",
        bgGlow: "rgba(244, 114, 182, 0.22)",
        borderColor: "rgba(244, 114, 182, 0.42)",
      },
    },
  },

  // 8. ATARDECER (#EA580C) - Cálido, enérgico y estimulante
  orange_sunset: {
    key: "orange_sunset",
    label: "Atardecer",
    subtitle: "#EA580C • Enérgico",
    hex: "#EA580C",
    secondaryHex: "#FB923C",
    baseBg: "#EA580C",
    mainBg: "linear-gradient(135deg, #7C2D12 0%, #C2410C 35%, #EA580C 75%, #F97316 100%)",
    circleBg: "#FB923C",
    circleSecondaryBg: "#FDBA74",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "hue-rotate(240deg) saturate(1.7) brightness(1.1)",
    imageOpacity: 0.40,
    watermarkColor: "#FB923C",
    watermarkAccentColor: "#FDBA74",
    overlayGradient:
      "linear-gradient(180deg, rgba(194, 65, 12, 0.18) 0%, rgba(124, 45, 12, 0.60) 100%)",
    textColor: "#FFF7ED",
    subtextColor: "#FED7AA",
    accentColorScheme: "orange",
    accentColor: "#EA580C",
    accentHoverColor: "#C2410C",
    accentLightBg: "orange.50",
    accentTextColor: "orange.800",
    accentBorderColor: "orange.200",
    chartWaveColor: "#F97316",
    pillTextColor: "#FFF7ED",
    glassBg: "rgba(255, 255, 255, 0.16)",
    glassBorder: "rgba(255, 255, 255, 0.25)",
    glassHoverBg: "whiteAlpha.300",
    avatarBg: "orange.100",
    avatarIconColor: "orange.800",
    activeMenuBg: "linear-gradient(135deg, #9A3412 0%, #C2410C 50%, #EA580C 100%)",
    activeMenuHoverBg: "#9A3412",
    badgeBg: "whiteAlpha.300",
    badgeBorderColor: "#EA580C",
    dotColor: "#FED7AA",
    dotShadow: "0 0 10px rgba(254, 215, 170, 0.9)",
    boxShadow: "0 14px 35px -8px rgba(234, 88, 12, 0.45)",
    drawerBoxShadow: "0 6px 20px rgba(234, 88, 12, 0.32)",
    menuActiveShadow: "0 4px 14px rgba(234, 88, 12, 0.28)",
    useDarkText: false,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.20)",
      pillBorder: "rgba(255, 255, 255, 0.28)",
      pillHoverBg: "rgba(255, 255, 255, 0.26)",
      pillHoverBorder: "rgba(255, 255, 255, 0.55)",
      pillShadow: "0 4px 18px rgba(0, 0, 0, 0.16)",
      pillHoverShadow: "0 8px 24px rgba(0, 0, 0, 0.24)",
      quotes: {
        iconColor: "#FDE047",
        bgGlow: "rgba(253, 224, 71, 0.24)",
        borderColor: "rgba(253, 224, 71, 0.44)",
      },
      prices: {
        iconColor: "#FDBA74",
        bgGlow: "rgba(253, 186, 116, 0.24)",
        borderColor: "rgba(253, 186, 116, 0.44)",
      },
      orders: {
        iconColor: "#38BDF8",
        bgGlow: "rgba(56, 189, 248, 0.22)",
        borderColor: "rgba(56, 189, 248, 0.42)",
      },
      receivable: {
        iconColor: "#FB7185",
        bgGlow: "rgba(251, 113, 133, 0.24)",
        borderColor: "rgba(251, 113, 133, 0.44)",
      },
    },
  },

  // 9. VERDE NAVIDEÑO - Mismo verde institucional con diseño navideño festivo
  christmas_green: {
    key: "christmas_green",
    label: "Verde Navideño",
    subtitle: "Edición Navidad • Festivo",
    decorationVariant: "christmas",
    hex: "#126C36",
    secondaryHex: "#278847",
    baseBg: "#126C36",
    mainBg: "linear-gradient(135deg, #0e572b 0%, #126C36 50%, #0b4a24 100%)",
    circleBg: "#278847",
    circleSecondaryBg: "#278847",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "none",
    imageOpacity: 0.40,
    watermarkColor: "#278847",
    watermarkAccentColor: "#FDE047",
    overlayGradient:
      "linear-gradient(180deg, rgba(18, 108, 54, 0.14) 0%, rgba(11, 74, 36, 0.58) 100%)",
    textColor: "#ffffff",
    subtextColor: "whiteAlpha.900",
    accentColorScheme: "green",
    accentColor: "#126C36",
    accentHoverColor: "#0e572b",
    accentLightBg: "green.50",
    accentTextColor: "green.700",
    accentBorderColor: "emerald.200",
    chartWaveColor: "#10b981",
    pillTextColor: "white",
    glassBg: "rgba(255,255,255,0.16)",
    glassBorder: "rgba(253, 224, 71, 0.34)",
    glassHoverBg: "whiteAlpha.300",
    avatarBg: "green.100",
    avatarIconColor: "green.700",
    activeMenuBg: "linear-gradient(135deg, #0e572b 0%, #126C36 50%, #0b4a24 100%)",
    activeMenuHoverBg: "#0e572b",
    badgeBg: "whiteAlpha.300",
    badgeBorderColor: "#126C36",
    dotColor: "#FDE047",
    dotShadow: "0 0 10px rgba(253, 224, 71, 0.9)",
    boxShadow: "0 14px 35px -8px rgba(18, 108, 54, 0.44)",
    drawerBoxShadow: "0 6px 20px rgba(18, 108, 54, 0.32)",
    menuActiveShadow: "0 4px 14px rgba(18, 108, 54, 0.25)",
    useDarkText: false,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.20)",
      pillBorder: "rgba(253, 224, 71, 0.32)",
      pillHoverBg: "rgba(255, 255, 255, 0.27)",
      pillHoverBorder: "rgba(253, 224, 71, 0.65)",
      pillShadow: "0 4px 18px rgba(0, 0, 0, 0.16)",
      pillHoverShadow: "0 8px 24px rgba(0, 0, 0, 0.24)",
      quotes: {
        iconColor: "#FDE047",
        bgGlow: "rgba(253, 224, 71, 0.24)",
        borderColor: "rgba(253, 224, 71, 0.44)",
      },
      prices: {
        iconColor: "#4ade80",
        bgGlow: "rgba(74, 222, 128, 0.24)",
        borderColor: "rgba(74, 222, 128, 0.42)",
      },
      orders: {
        iconColor: "#7dd3fc",
        bgGlow: "rgba(125, 211, 252, 0.22)",
        borderColor: "rgba(125, 211, 252, 0.42)",
      },
      receivable: {
        iconColor: "#fb7185",
        bgGlow: "rgba(251, 113, 133, 0.24)",
        borderColor: "rgba(251, 113, 133, 0.44)",
      },
    },
  },

  // 10. MENTA ESMERALDA (#059669) - Fresco, natural y próspero
  emerald_mint: {
    key: "emerald_mint",
    label: "Menta Esmeralda",
    subtitle: "#059669 • Fresco",
    hex: "#059669",
    secondaryHex: "#34D399",
    baseBg: "#059669",
    mainBg: "linear-gradient(135deg, #022C22 0%, #064E3B 35%, #059669 75%, #10B981 100%)",
    circleBg: "#34D399",
    circleSecondaryBg: "#6EE7B7",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "hue-rotate(25deg) saturate(1.3) brightness(1.1)",
    imageOpacity: 0.40,
    watermarkColor: "#34D399",
    watermarkAccentColor: "#6EE7B7",
    overlayGradient:
      "linear-gradient(180deg, rgba(5, 150, 105, 0.18) 0%, rgba(2, 44, 34, 0.60) 100%)",
    textColor: "#F0FDF4",
    subtextColor: "#A7F3D0",
    accentColorScheme: "teal",
    accentColor: "#059669",
    accentHoverColor: "#047857",
    accentLightBg: "teal.50",
    accentTextColor: "teal.700",
    accentBorderColor: "teal.200",
    chartWaveColor: "#10B981",
    pillTextColor: "#F0FDF4",
    glassBg: "rgba(255, 255, 255, 0.16)",
    glassBorder: "rgba(255, 255, 255, 0.25)",
    glassHoverBg: "whiteAlpha.300",
    avatarBg: "emerald.100",
    avatarIconColor: "emerald.800",
    activeMenuBg: "linear-gradient(135deg, #064E3B 0%, #047857 50%, #059669 100%)",
    activeMenuHoverBg: "#064E3B",
    badgeBg: "whiteAlpha.300",
    badgeBorderColor: "#059669",
    dotColor: "#6EE7B7",
    dotShadow: "0 0 10px rgba(110, 231, 183, 0.95)",
    boxShadow: "0 14px 35px -8px rgba(5, 150, 105, 0.45)",
    drawerBoxShadow: "0 6px 20px rgba(5, 150, 105, 0.32)",
    menuActiveShadow: "0 4px 14px rgba(5, 150, 105, 0.28)",
    useDarkText: false,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.20)",
      pillBorder: "rgba(255, 255, 255, 0.28)",
      pillHoverBg: "rgba(255, 255, 255, 0.26)",
      pillHoverBorder: "rgba(255, 255, 255, 0.55)",
      pillShadow: "0 4px 18px rgba(0, 0, 0, 0.16)",
      pillHoverShadow: "0 8px 24px rgba(0, 0, 0, 0.24)",
      quotes: {
        iconColor: "#6EE7B7",
        bgGlow: "rgba(110, 231, 183, 0.24)",
        borderColor: "rgba(110, 231, 183, 0.45)",
      },
      prices: {
        iconColor: "#A7F3D0",
        bgGlow: "rgba(167, 243, 208, 0.22)",
        borderColor: "rgba(167, 243, 208, 0.42)",
      },
      orders: {
        iconColor: "#38BDF8",
        bgGlow: "rgba(56, 189, 248, 0.22)",
        borderColor: "rgba(56, 189, 248, 0.42)",
      },
      receivable: {
        iconColor: "#F472B6",
        bgGlow: "rgba(244, 114, 182, 0.22)",
        borderColor: "rgba(244, 114, 182, 0.42)",
      },
    },
  },

  // 11. ROJO CARMESÍ (#DC2626) - Potente, decidido y apasionado
  red_crimson: {
    key: "red_crimson",
    label: "Rojo Carmesí",
    subtitle: "#DC2626 • Potente",
    hex: "#DC2626",
    secondaryHex: "#F87171",
    baseBg: "#DC2626",
    mainBg: "linear-gradient(135deg, #450A0A 0%, #7F1D1D 35%, #B91C1C 70%, #DC2626 100%)",
    circleBg: "#F87171",
    circleSecondaryBg: "#FCA5A5",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "hue-rotate(225deg) saturate(1.9) brightness(1.05)",
    imageOpacity: 0.40,
    watermarkColor: "#F87171",
    watermarkAccentColor: "#FCA5A5",
    overlayGradient:
      "linear-gradient(180deg, rgba(185, 28, 28, 0.18) 0%, rgba(69, 10, 10, 0.62) 100%)",
    textColor: "#FFF1F2",
    subtextColor: "#FECDD3",
    accentColorScheme: "red",
    accentColor: "#DC2626",
    accentHoverColor: "#B91C1C",
    accentLightBg: "red.50",
    accentTextColor: "red.700",
    accentBorderColor: "red.200",
    chartWaveColor: "#EF4444",
    pillTextColor: "#FFF1F2",
    glassBg: "rgba(255, 255, 255, 0.16)",
    glassBorder: "rgba(255, 255, 255, 0.25)",
    glassHoverBg: "whiteAlpha.300",
    avatarBg: "red.100",
    avatarIconColor: "red.800",
    activeMenuBg: "linear-gradient(135deg, #7F1D1D 0%, #B91C1C 50%, #DC2626 100%)",
    activeMenuHoverBg: "#7F1D1D",
    badgeBg: "whiteAlpha.300",
    badgeBorderColor: "#DC2626",
    dotColor: "#FCA5A5",
    dotShadow: "0 0 10px rgba(252, 165, 165, 0.95)",
    boxShadow: "0 14px 35px -8px rgba(220, 38, 38, 0.45)",
    drawerBoxShadow: "0 6px 20px rgba(220, 38, 38, 0.32)",
    menuActiveShadow: "0 4px 14px rgba(220, 38, 38, 0.28)",
    useDarkText: false,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.20)",
      pillBorder: "rgba(255, 255, 255, 0.28)",
      pillHoverBg: "rgba(255, 255, 255, 0.26)",
      pillHoverBorder: "rgba(255, 255, 255, 0.55)",
      pillShadow: "0 4px 18px rgba(0, 0, 0, 0.16)",
      pillHoverShadow: "0 8px 24px rgba(0, 0, 0, 0.24)",
      quotes: {
        iconColor: "#FCA5A5",
        bgGlow: "rgba(252, 165, 165, 0.24)",
        borderColor: "rgba(252, 165, 165, 0.45)",
      },
      prices: {
        iconColor: "#FDE047",
        bgGlow: "rgba(253, 224, 71, 0.22)",
        borderColor: "rgba(253, 224, 71, 0.42)",
      },
      orders: {
        iconColor: "#60A5FA",
        bgGlow: "rgba(96, 165, 250, 0.22)",
        borderColor: "rgba(96, 165, 250, 0.42)",
      },
      receivable: {
        iconColor: "#FDA4AF",
        bgGlow: "rgba(253, 164, 175, 0.24)",
        borderColor: "rgba(253, 164, 175, 0.45)",
      },
    },
  },

  // 12. NOCHE GRAFITO (#1F2937) - Minimalista, nocturno y distinguido
  dark_slate: {
    key: "dark_slate",
    label: "Noche Grafito",
    subtitle: "#1F2937 • Elegante",
    hex: "#1F2937",
    secondaryHex: "#4B5563",
    baseBg: "#1F2937",
    mainBg: "linear-gradient(135deg, #030712 0%, #111827 40%, #1F2937 80%, #374151 100%)",
    circleBg: "#4B5563",
    circleSecondaryBg: "#6B7280",
    usesBrandImage: true,
    brandImage: "/assets/header-brand-bg.webp",
    imageFilter: "grayscale(100%) brightness(0.7) contrast(1.2)",
    imageOpacity: 0.35,
    watermarkColor: "#4B5563",
    watermarkAccentColor: "#6B7280",
    overlayGradient:
      "linear-gradient(180deg, rgba(31, 41, 55, 0.25) 0%, rgba(3, 7, 18, 0.70) 100%)",
    textColor: "#F9FAFB",
    subtextColor: "#E5E7EB",
    accentColorScheme: "gray",
    accentColor: "#374151",
    accentHoverColor: "#1F2937",
    accentLightBg: "gray.100",
    accentTextColor: "gray.800",
    accentBorderColor: "gray.300",
    chartWaveColor: "#64748B",
    pillTextColor: "#F9FAFB",
    glassBg: "rgba(255, 255, 255, 0.12)",
    glassBorder: "rgba(255, 255, 255, 0.20)",
    glassHoverBg: "whiteAlpha.200",
    avatarBg: "gray.800",
    avatarIconColor: "gray.200",
    activeMenuBg: "linear-gradient(135deg, #111827 0%, #1F2937 50%, #374151 100%)",
    activeMenuHoverBg: "#374151",
    badgeBg: "whiteAlpha.200",
    badgeBorderColor: "#374151",
    dotColor: "#9CA3AF",
    dotShadow: "0 0 10px rgba(156, 163, 175, 0.75)",
    boxShadow: "0 14px 35px -8px rgba(0, 0, 0, 0.60)",
    drawerBoxShadow: "0 6px 20px rgba(0, 0, 0, 0.45)",
    menuActiveShadow: "0 4px 14px rgba(0, 0, 0, 0.35)",
    useDarkText: false,
    quickActions: {
      pillBg: "rgba(255, 255, 255, 0.14)",
      pillBorder: "rgba(255, 255, 255, 0.22)",
      pillHoverBg: "rgba(255, 255, 255, 0.22)",
      pillHoverBorder: "rgba(255, 255, 255, 0.50)",
      pillShadow: "0 4px 18px rgba(0, 0, 0, 0.35)",
      pillHoverShadow: "0 8px 24px rgba(0, 0, 0, 0.45)",
      quotes: {
        iconColor: "#34D399",
        bgGlow: "rgba(52, 211, 153, 0.20)",
        borderColor: "rgba(52, 211, 153, 0.40)",
      },
      prices: {
        iconColor: "#60A5FA",
        bgGlow: "rgba(96, 165, 250, 0.20)",
        borderColor: "rgba(96, 165, 250, 0.40)",
      },
      orders: {
        iconColor: "#A78BFA",
        bgGlow: "rgba(167, 139, 250, 0.20)",
        borderColor: "rgba(167, 139, 250, 0.40)",
      },
      receivable: {
        iconColor: "#F87171",
        bgGlow: "rgba(248, 113, 113, 0.20)",
        borderColor: "rgba(248, 113, 113, 0.40)",
      },
    },
  },
};

/**
 * Devuelve la configuración del tema solicitado o el verde original por defecto.
 */
export function getHeaderThemeConfig(themeKey) {
  if (themeKey && Object.prototype.hasOwnProperty.call(HEADER_THEMES, themeKey)) {
    return HEADER_THEMES[themeKey];
  }
  return HEADER_THEMES[DEFAULT_HEADER_THEME_KEY];
}

/**
 * Devuelve los tokens coordinados de quickActions para una acción específica.
 */
export function getQuickActionTokens(theme, actionKey) {
  const activeTheme = theme || HEADER_THEMES[DEFAULT_HEADER_THEME_KEY];
  if (activeTheme?.quickActions && activeTheme.quickActions[actionKey]) {
    return activeTheme.quickActions[actionKey];
  }
  return null;
}
