import { describe, expect, test } from 'vite-plus/test'
import unplugin from '../src/index.ts'
import { injectScript } from '../src/inject.ts'

const HTML = '<!doctype html><html><head><title>t</title></head><body></body></html>'

interface VitePluginLike {
  configResolved?:
    | ((config: { command: string; mode: string }) => void)
    | { handler: (config: { command: string; mode: string }) => void }
  transformIndexHtml?: ((html: string) => string) | { handler: (html: string) => string }
}

function callHandler<T extends (arg: never) => unknown>(
  hook: T | { handler: T } | undefined,
  arg: Parameters<T>[0],
): unknown {
  if (!hook) throw new Error('hook missing')
  const handler = typeof hook === 'function' ? hook : hook.handler
  return handler.call({}, arg)
}

function resolveHtml(plugin: VitePluginLike, config: { command: string; mode: string }): string {
  callHandler(plugin.configResolved as never, config as never)
  return callHandler(plugin.transformIndexHtml as never, HTML as never) as string
}

describe('injectScript', () => {
  test('injects before </head>', () => {
    const out = injectScript(HTML, 'console.log(1)')
    expect(out).toContain('<script>console.log(1)</script></head>')
  })

  test('appends when no </head> or </body> exists', () => {
    const out = injectScript('<div></div>', 'console.log(1)')
    expect(out).toBe('<div></div><script>console.log(1)</script>')
  })

  test('falls back to before </body> when no </head> exists', () => {
    const out = injectScript('<html><body><div></div></body></html>', 'console.log(1)')
    expect(out).toBe('<html><body><div></div><script>console.log(1)</script></body></html>')
  })

  test('inserts before the last </head> and preserves tag casing', () => {
    const out = injectScript('<head><script>"</head>"</script></HEAD><body></body>', 'x')
    expect(out).toContain('<script>"</head>"</script><script>x</script></HEAD>')
  })

  test('inserts $-patterns in the script literally', () => {
    const out = injectScript(HTML, 'console.log("$& $` $1")')
    expect(out).toContain('<script>console.log("$& $` $1")</script></head>')
  })

  test('is idempotent for the same script', () => {
    const once = injectScript(HTML, 'console.log(1)')
    expect(injectScript(once, 'console.log(1)')).toBe(once)
  })
})

describe('vite adapter', () => {
  test('injects in dev serve by default', () => {
    const plugin = unplugin.vite() as unknown as VitePluginLike
    const html = resolveHtml(plugin, { command: 'serve', mode: 'development' })
    expect(html).toContain('__ERUDA_INITED__')
    expect(html).toContain('</head>')
  })

  test('does not inject in production build by default', () => {
    const plugin = unplugin.vite() as unknown as VitePluginLike
    const html = resolveHtml(plugin, { command: 'build', mode: 'production' })
    expect(html).toBe(HTML)
  })

  test('enabled: true forces injection in production build', () => {
    const plugin = unplugin.vite({
      enabled: true,
    }) as unknown as VitePluginLike
    const html = resolveHtml(plugin, { command: 'build', mode: 'production' })
    expect(html).toContain('__ERUDA_INITED__')
  })

  test('enabled: false disables injection in dev serve', () => {
    const plugin = unplugin.vite({
      enabled: false,
    }) as unknown as VitePluginLike
    const html = resolveHtml(plugin, { command: 'serve', mode: 'development' })
    expect(html).toBe(HTML)
  })

  test('enabled as a function receives the build context', () => {
    const seen: Array<{ mode: string; dev: boolean }> = []
    const plugin = unplugin.vite({
      enabled: (ctx) => {
        seen.push({ mode: ctx.mode, dev: ctx.dev })
        return ctx.mode === 'staging'
      },
    }) as unknown as VitePluginLike
    expect(resolveHtml(plugin, { command: 'build', mode: 'production' })).toBe(HTML)
    expect(resolveHtml(plugin, { command: 'build', mode: 'staging' })).toContain('__ERUDA_INITED__')
    expect(seen[0]).toEqual({ mode: 'production', dev: false })
  })
})
