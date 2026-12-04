import { Box } from "@chakra-ui/react";
import { TopHeaderBanner } from "../../../components/TopHeaderBanner";
import KodoCatalogExplorer from "../components/KodoCatalogExplorer";

export default function CatalogPage() {
  return (
    <Box w="full" minH="100vh" bg="gray.50" pb="120px">
      <TopHeaderBanner
        title="Catálogo y Equivalencias"
        subtitle="Búsqueda por vehículo, kits, código OEM y medidas con stock y precios SAP en vivo"
        showBack={true}
      />

      <Box maxW="1200px" mx="auto" px={{ base: 3, md: 6 }} pt={4}>
        <KodoCatalogExplorer />
      </Box>
    </Box>
  );
}
