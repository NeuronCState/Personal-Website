import { defineConfig } from 'vite'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { compression } from 'vite-plugin-compression'

const __dirname = dirname(fileURLToPath(import.meta.url))

// Vite config — portable, no hardcoded paths
// Input: index.html from this dir
// Output: dist/ directory
export default defineConfig({
  root: __dirname,
  base: './',
  publicDir: 'public',
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
    // CSS code splitting
    cssCodeSplit: true,
    // Minify with terser (built-in)
    minify: 'esbuild',
    // Rollup options
    rollupOptions: {
      input: resolve(__dirname, 'index.html'),
      output: {
        assetFileNames: 'assets/[name]-[hash][extname]',
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
        // Manual chunks for better caching
        manualChunks: {
          'vendor': ['vite-plugin-legacy'],
        },
      }
    },
  },
  plugins: [
    // Gzip / Brotli compression
    compression({
      algorithm: 'gzip',
      ext: '.gz',
      threshold: 8192,
    }),
    compression({
      algorithm: 'brotliCompress',
      ext: '.br',
      threshold: 8192,
    }),
  ],
  // Dev server for local testing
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
  // Optimize deps
  optimizeDeps: {
    include: [],
  },
})
