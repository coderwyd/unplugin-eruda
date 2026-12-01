import { createUnplugin } from 'unplugin'
import { injectScript } from './inject.ts'
import type { ErudaContext, ErudaOptions } from './options.ts'
import { getErudaScript } from './script.ts'

export type { ErudaContext, ErudaOptions } from './options.ts'
export { getDefaultCdns, getErudaScript, resolveOptions } from './script.ts'
export { injectScript } from './inject.ts'

const PLUGIN_NAME = 'unplugin-eruda'

/** Minimal structural view of an rspack compiler used by this plugin. */
interface BundlerCompiler {
  options: {
    mode?: string
    plugins?: unknown[]
  }
  hooks: {
    compilation: {
      tap: (name: string, fn: (compilation: BundlerCompilation) => void) => void
    }
  }
}

interface BundlerCompilation {
  warnings?: unknown[]
}

interface HtmlPluginHooks {
  beforeEmit?: {
    tapPromise: (name: string, fn: (data: { html: string }) => Promise<unknown>) => void
  }
  alterAssetTagGroups?: {
    tapPromise: (name: string, fn: (data: { headTags: unknown[] }) => Promise<unknown>) => void
  }
}

interface HtmlPluginConstructor {
  getCompilationHooks?: (compilation: BundlerCompilation) => HtmlPluginHooks
}

function isEnabled(enabled: ErudaOptions['enabled'], ctx: ErudaContext): boolean {
  if (typeof enabled === 'function') return enabled(ctx)
  if (typeof enabled === 'boolean') return enabled
  // Default: dev server only, never inject into production builds.
  return ctx.dev
}

function bundlerContext(mode: string | undefined): ErudaContext {
  return {
    mode: mode ?? 'production',
    dev: mode !== 'production',
  }
}

function warn(compilation: BundlerCompilation, message: string): void {
  if (compilation.warnings) {
    compilation.warnings.push(new Error(message))
  } else {
    console.warn(message)
  }
}

/**
 * Inject the script through the hooks of rspack's built-in HtmlRspackPlugin.
 * Taps every matching plugin constructor (deduplicated) so multi-page setups
 * with several HtmlRspackPlugin instances each get the injection.
 */
function tapHtmlPlugin(compiler: BundlerCompiler, script: string): void {
  compiler.hooks.compilation.tap(PLUGIN_NAME, (compilation) => {
    const ctors = new Set<HtmlPluginConstructor>()
    for (const p of compiler.options.plugins ?? []) {
      const ctor = (p as { constructor?: HtmlPluginConstructor } | null)?.constructor
      if (typeof ctor?.getCompilationHooks === 'function') ctors.add(ctor)
    }
    if (ctors.size === 0) {
      warn(compilation, `[${PLUGIN_NAME}] HtmlRspackPlugin not found, eruda was not injected.`)
      return
    }
    for (const ctor of ctors) {
      const hooks = ctor.getCompilationHooks!(compilation)
      if (hooks.beforeEmit) {
        hooks.beforeEmit.tapPromise(PLUGIN_NAME, async (data) => {
          data.html = injectScript(data.html, script)
          return data
        })
      } else if (hooks.alterAssetTagGroups) {
        hooks.alterAssetTagGroups.tapPromise(PLUGIN_NAME, async (data) => {
          data.headTags.push({
            tagName: 'script',
            voidTag: false,
            meta: { plugin: PLUGIN_NAME },
            attributes: {},
            innerHTML: script,
          })
          return data
        })
      } else {
        warn(compilation, `[${PLUGIN_NAME}] unsupported html plugin hooks, eruda was not injected.`)
      }
    }
  })
}

export const unpluginFactory = (options: ErudaOptions = {}) => {
  const script = getErudaScript(options)
  // Vite build context, captured by `configResolved`. Defaults to dev so the
  // handler stays correct if a consumer calls it without config resolution.
  let viteCtx: ErudaContext = { mode: 'development', dev: true }

  const applyBundler = (compiler: BundlerCompiler): void => {
    if (!isEnabled(options.enabled, bundlerContext(compiler.options.mode))) return
    tapHtmlPlugin(compiler, script)
  }

  return {
    name: PLUGIN_NAME,
    configResolved(config: { command: string; mode: string }) {
      viteCtx = { mode: config.mode, dev: config.command === 'serve' }
    },
    transformIndexHtml: {
      order: 'pre' as const,
      handler(html: string) {
        if (!isEnabled(options.enabled, viteCtx)) return html
        return injectScript(html, script)
      },
    },
    rspack: applyBundler,
  }
}

export const unplugin = /* #__PURE__ */ createUnplugin(unpluginFactory)

export default unplugin
