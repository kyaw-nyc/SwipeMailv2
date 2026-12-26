import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), tailwindcss()],
  // A second dev server (npm run dev:mock) keeps its own cache so the two never collide.
  cacheDir: process.env.WEB_PORT ? 'node_modules/.vite-mock' : 'node_modules/.vite',
  // `npm run build:api` bundles the server into one file, dependencies included.
  ssr: { noExternal: true },
  build: { copyPublicDir: !isSsrBuild },
  server: {
    port: Number(process.env.WEB_PORT) || 5173,
    strictPort: true,
    // The API server (npm run api). `npm run mock` points this at the pretend-Gmail one.
    proxy: { '/api': process.env.API_TARGET || 'http://localhost:8787' },
  },
}))
