export interface ErudaContext {
  /**
   * Current mode of the build tool, e.g. `"development"`, `"production"`
   * or a custom mode (`--mode staging`, `rsbuild --env-mode staging`, ...).
   */
  mode: string
  /** `true` for dev server sessions, `false` for production builds. */
  dev: boolean
}

export interface ErudaOptions {
  /**
   * Whether to inject the eruda loader script into the HTML.
   *
   * Pass a boolean to force on/off, or a function receiving the current
   * build context (mode / dev) to decide per environment.
   *
   * @default (ctx) => ctx.dev — injected in dev, never in production builds.
   */
  enabled?: boolean | ((ctx: ErudaContext) => boolean)
  /**
   * eruda version, used to build the default CDN list.
   * Pass a fixed version (e.g. `"3.4.3"`) to pin it.
   * Ignored when `cdns` is provided.
   * @default "latest"
   */
  version?: string
  /**
   * CDN urls of the eruda script, tried one by one until one loads.
   * Custom lists are used exactly as given. With the default list the
   * runtime reorders the first two entries by timezone: China timezones
   * try npmmirror first, everyone else tries jsDelivr first.
   * @default npmmirror -> jsdelivr -> unpkg (based on `version`)
   */
  cdns?: string[]
  /**
   * Per-CDN load timeout in milliseconds. On timeout the next CDN is tried.
   * @default 3000
   */
  timeout?: number
  /**
   * `requestIdleCallback` timeout in milliseconds for the deferred load.
   * @default 2000
   */
  idleTimeout?: number
}

export interface ResolvedErudaOptions {
  version: string
  cdns: string[]
  timeout: number
  idleTimeout: number
}
