import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Relative, so the demo also works from a folder such as /product-review-system/.
  base: './',
  plugins: [react()],
  server: { proxy: { '/api': `http://localhost:${process.env.PORT ?? 5000}` } },
})
