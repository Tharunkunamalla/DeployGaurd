import { defineConfig } from 'vite'
import tailwind from '@tailwindcss/vite'
const target = 'http://127.0.0.1:4000'
export default defineConfig({
  plugins: [tailwind()],
  server: { strictPort: true, proxy: { '/api': { target }, '/socket.io': { target, ws: true } } },
  build: { rollupOptions: { output: { manualChunks: { charts: ['recharts'] } } } },
  test: { environment: 'jsdom' },
})
