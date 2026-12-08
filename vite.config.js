import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Kleine Schriftdateien nicht ins CSS einbetten, der Browser lädt nur die benötigten
  build: { assetsInlineLimit: 0 },
})
