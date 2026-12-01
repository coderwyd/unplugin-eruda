import { defineConfig } from '@rsbuild/core'
import eruda from 'unplugin-eruda'

export default defineConfig(({ envMode }) => ({
  tools: {
    rspack: {
      plugins: [
        // Injected for `rsbuild dev`, skipped for production builds by default.
        // To enable specific env modes instead:
        //   eruda.rspack({ enabled: ["dev", "test", "pre"].includes(envMode) })
        eruda.rspack({ enabled: envMode !== 'production' }),
      ],
    },
  },
}))
