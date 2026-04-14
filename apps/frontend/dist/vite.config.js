import { defineConfig } from 'vite'
import { resolve } from 'path'

// Vite config for legacy (non-module) JS project
// Input: index.html from source dir
// Output: dist/ directory
export default defineConfig({
  root: '/Users/zhangxuanning/Desktop/Personal-Website-Restored/apps/frontend',
  base: './',
  publicDir: resolve('/Users/zhangxuanning/Desktop/Personal-Website-Restored/apps/frontend'),
  build: {
    outDir: '/Users/zhangxuanning/Desktop/Personal-Website-Restored/apps/frontend/dist',
    emptyOutDir: true,
    // Tell Vite the entry point is index.html
    rollupOptions: {
      input: resolve('/Users/zhangxuanning/Desktop/Personal-Website-Restored/apps/frontend/index.html'),
      output: {
        assetFileNames: 'assets/[name]-[hash][extname]',
        chunkFileNames: 'assets/[name]-[hash].js',
        entryFileNames: 'assets/[name]-[hash].js',
      }
    }
  },
  // Don't use server mode - just build
  server: {
    port: 5173,
    strictPort: true
  }
})
