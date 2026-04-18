import { defineConfig } from 'vite'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

// Vite config — portable, no hardcoded paths
// Input: index.html from this dir
// Output: dist/ directory
export default defineConfig({
  root: __dirname,
  base: './',
  publicDir: resolve(__dirname),
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    // Tell Vite the entry point is index.html
    rollupOptions: {
      input: resolve(__dirname, 'index.html'),
      output: {
        assetFileNames: 'assets/[name]-[hash][extname]',
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
      }
    }
  },
  // Dev server for local testing
  server: {
    port: 5173,
    strictPort: true
  }
})
