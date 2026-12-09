import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: '/heccom/',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Heccom Storefront',
        short_name: 'Heccom',
        description: 'Plataforma E-Commerce Multi-Tenant PWA',
        start_url: '/heccom/',
        scope: '/heccom/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#111827',
        icons: [
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,svg,png,webp}'],
        // El Service Worker no debe precachear el bundle del Business Manager Lite:
        // el Storefront público nunca descarga código de /admin.
        globIgnores: ['**/Admin*.js'],
      },
    }),
  ],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@client': path.resolve(__dirname, 'src/client'),
      '@server': path.resolve(__dirname, 'src/server'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  // Aislamiento del Business Manager Lite: se logra con React.lazy() en AppRouter (code splitting
  // natural). NO usar manualChunks para /admin: Rollup arrastra dependencias compartidas (react,
  // react-router) al chunk "admin" y el entry del Storefront terminaría importándolo.
});
