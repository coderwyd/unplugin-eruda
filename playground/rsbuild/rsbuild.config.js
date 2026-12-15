import { defineConfig } from '@rsbuild/core'
import eruda from 'unplugin-eruda'

export default defineConfig(({ envMode }) => ({
  plugins: [
    // Injected for `rsbuild dev`, skipped for production builds by default.
    // To enable specific env modes instead:
    //   eruda.rsbuild({ enabled: ["dev", "test", "staging"].includes(envMode) })
    eruda.rsbuild({ enabled: envMode !== 'production' }),
  ],
}))
