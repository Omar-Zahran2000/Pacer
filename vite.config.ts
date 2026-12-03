import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// BASE_PATH: the sub-path the app is served from. For GitHub Pages project
// sites this is "/<repo-name>/". Override with: BASE_PATH=/ npm run build
const base = process.env.BASE_PATH ?? '/pacer/';

export default defineConfig(({ mode }) => {
  // "singlefile" mode builds one self-contained HTML file used for quick previews.
  if (mode === 'singlefile') {
    return {
      base: './',
      plugins: [react(), viteSingleFile()],
      define: { __PWA__: false },
      build: { outDir: 'dist-preview' },
    };
  }
  return {
    base,
    define: { __PWA__: true },
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Pacer',
          short_name: 'Pacer',
          description: 'Your life. Your goals. Your pace.',
          theme_color: '#101820',
          background_color: '#101820',
          display: 'standalone',
          orientation: 'portrait',
          start_url: '.',
          scope: '.',
          icons: [
            { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'pwa-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
          navigateFallback: 'index.html',
        },
      }),
    ],
  };
});
