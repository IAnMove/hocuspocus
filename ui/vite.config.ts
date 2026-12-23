import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const apiTarget = process.env.HOCUSPOCUS_API_TARGET || 'http://127.0.0.1:7860'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 3000,
    proxy: {
      '/api': apiTarget,
      '/examples': apiTarget,
      '/classic': apiTarget,
    },
  },
  // Strip console.* and debugger statements from the production bundle.
  // Dev mode (npm run dev) is unaffected — esbuild `drop` only runs at
  // build time.
  esbuild: {
    drop: ['console', 'debugger'],
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: { index: 'index.html', world3d: 'world3d-render.html', scene2d: 'scene2d-render.html' },
      output: {
        manualChunks(id) {
          // The texts stay out of this chunk: each language is loaded on its own.
          if (id.includes('/src/i18n/locale')) return undefined
          if (
            id.includes('node_modules/i18next')
            || id.includes('node_modules/react-i18next')
            || id.includes('/src/i18n/')
          ) {
            return 'i18n'
          }
        },
      },
    },
  },
})
