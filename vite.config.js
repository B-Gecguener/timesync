import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Relative Pfade: läuft so auch in einem Unterordner, z. B. auf GitHub Pages
  // (https://<name>.github.io/<repo>/), ohne den Repo-Namen hier eintragen zu müssen
  base: './',
  // Kleine Schriftdateien nicht ins CSS einbetten, der Browser lädt nur die benötigten
  build: { assetsInlineLimit: 0 },
})
