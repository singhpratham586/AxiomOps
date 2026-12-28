import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      deny: [
        '.env*',
        '**/.git/**',
        '**/data/**',
        '**/*.sqlite*',
        '**/live/**/schema.sql',
        '**/*.pem',
        'live/*',
        'api/*',
      ],
    },
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/')) return 'three'
        },
      },
    },
  },
})
