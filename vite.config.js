import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  define: { __AXIOM_HOSTED__: JSON.stringify(process.env.AXIOM_HOSTED === '1') },
  server: {
    fs: { deny: ['.env*', '**/.git/**', '**/data/**', '**/*.sqlite*', '**/server/**', '**/*.pem'] },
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
