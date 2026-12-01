import { defineConfig } from 'vite-plus'
import eruda from 'unplugin-eruda'

export default defineConfig({
  plugins: [
    // Injects eruda in `vp dev`, skipped by default for `vp build`.
    // Force for a specific mode: eruda.vite({ enabled: (ctx) => ctx.mode !== "production" })
    eruda.vite(),
  ],
})
