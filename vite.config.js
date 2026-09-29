import { defineConfig } from 'vite'
import { resolve } from 'node:path'

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        operator: resolve(import.meta.dirname, 'index.html'),
        output: resolve(import.meta.dirname, 'output.html'),
        stage: resolve(import.meta.dirname, 'stage.html'),
        stream: resolve(import.meta.dirname, 'stream.html')
      }
    },
    chunkSizeWarningLimit: 5200
  }
})
