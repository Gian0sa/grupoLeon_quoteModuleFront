import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'path'
import fs from 'fs'

const BUILD_TIMESTAMP = Date.now();

/**
 * Plugin silencioso: registra exactamente la misma marca de tiempo (BUILD_TIMESTAMP)
 * en el bundle JS (__APP_BUILD_TIME__), en public/version.json y en dist/sw.js
 * para que la PWA detecte siempre con 100% de precisión si está corriendo un bundle viejo.
 */
function autoVersionPlugin(buildTime) {
  return {
    name: 'auto-version-updater',
    apply: 'build',
    buildStart() {
      try {
        const versionFilePath = path.resolve(__dirname, 'public/version.json');
        const updated = {
          buildTime
        };
        fs.writeFileSync(versionFilePath, JSON.stringify(updated, null, 2), 'utf-8');
      } catch (err) {
        console.warn('Error al actualizar version.json en build:', err);
      }
    },
    transformIndexHtml(html) {
      return html.replace(/__HTML_BUILD_TIME__/g, String(buildTime));
    },
    closeBundle() {
      try {
        const distSwPath = path.resolve(__dirname, 'dist/sw.js');
        if (fs.existsSync(distSwPath)) {
          const swContent = fs.readFileSync(distSwPath, 'utf-8');
          const stamped = swContent.replace(/__SW_BUILD_VERSION__/g, String(buildTime));
          fs.writeFileSync(distSwPath, stamped, 'utf-8');
        }
      } catch (err) {
        console.warn('Error al estampar versión en dist/sw.js:', err);
      }
    }
  };
}

export default defineConfig(({ command }) => ({
  plugins: [react(), autoVersionPlugin(BUILD_TIMESTAMP)],
  define: {
    __APP_BUILD_TIME__: JSON.stringify(command === 'build' ? String(BUILD_TIMESTAMP) : ''),
  },
  resolve: {
    extensions: ['.js', '.jsx', '.ts', '.tsx'],
    alias: {
      '@': path.resolve(__dirname, './src'),
    }
  },
  server: {
    port: 5173,
    host: true,
    allowedHosts: ['64.23.211.105']
  },
  build: {
    // Dividir el bundle en chunks más pequeños por área de feature
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Vendor: librerías externas en chunk consolidado libre de dependencias circulares
          // Helpers internos de Vite/Rollup: si caen en vendor-pdf o vendor-charts, esos
          // chunks pesados se vuelven dependencia del arranque.
          if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers')) return 'vendor-react';
          if (id.includes('node_modules')) {
            // React va en su propio chunk: si no, Rollup lo mete dentro de vendor-charts
            // (recharts depende de él) y la app descarga y parsea recharts en cada arranque.
            if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-is)[\\/]/.test(id)) return 'vendor-react';
            if (id.includes('@chakra-ui') || id.includes('@emotion') || id.includes('framer-motion')) return 'vendor-chakra';
            if (id.includes('xlsx') || id.includes('exceljs')) return 'vendor-excel';
            if (id.includes('html2canvas') || id.includes('jspdf')) return 'vendor-pdf';
            if (id.includes('leaflet')) return 'vendor-maps';
            if (id.includes('recharts')) return 'vendor-charts';
            if (id.includes('tesseract.js')) return 'vendor-ocr';
            if (id.includes('socket.io-client')) return 'vendor-socket';
          }
        }
      }
    }
  }
}))
