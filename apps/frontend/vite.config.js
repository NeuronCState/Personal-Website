import { defineConfig } from 'vite'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import compression from 'vite-plugin-compression'
import wasm from 'vite-plugin-wasm'
import topLevelAwait from 'vite-plugin-top-level-await'

const __dirname = dirname(fileURLToPath(import.meta.url))

// Vite config — portable, no hardcoded paths
// Input: index.html from this dir
// Output: dist/ directory
export default defineConfig({
  root: __dirname,
  base: './',
  publicDir: 'public',
  plugins: [
    wasm(),
    topLevelAwait(),
    // Gzip / Brotli compression
    compression({ algorithm: 'gzip', ext: '.gz', threshold: 8192 }),
    compression({ algorithm: 'brotliCompress', ext: '.br', threshold: 8192 }),
  ],
  optimizeDeps: {
    exclude: ['neuron-gpu'],
  },
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
    cssCodeSplit: true,
    minify: 'esbuild',
    rollupOptions: {
      input: resolve(__dirname, 'index.html'),
      output: {
        assetFileNames: 'assets/[name]-[hash][extname]',
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        manualChunks: {
          'vendor': ['vite-plugin-legacy'],
        },
      }
    }
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
