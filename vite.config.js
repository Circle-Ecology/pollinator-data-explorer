import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  // The sheet's published CSV address, from .env locally or Netlify's
  // environment variables, for the page's "download the data" link. Only this
  // one variable is exposed; it is public in the built site.
  const env = loadEnv(mode, process.cwd(), 'SHEET_CSV_EXPORT_URL')

  return {
    plugins: [react()],
    envPrefix: ['VITE_', 'PUBLIC_'],
    define: {
      'import.meta.env.SHEET_CSV_EXPORT_URL': JSON.stringify(env.SHEET_CSV_EXPORT_URL ?? ''),
    },
  }
})
