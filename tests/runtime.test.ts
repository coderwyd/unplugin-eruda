import { runInNewContext } from 'node:vm'
import { describe, expect, test } from 'vite-plus/test'
import type { ErudaOptions } from '../src/options.ts'
import { getErudaScript } from '../src/script.ts'

interface FakeScript {
  src: string
  onload: (() => void) | null
  onerror: (() => void) | null
  removed: boolean
  remove: () => void
}

interface RuntimeOptions {
  timezone?: string
  readyState?: 'loading' | 'complete'
  idleSupport?: boolean
  intlThrows?: boolean
}

function createRuntime(options: RuntimeOptions = {}) {
  const timezone = options.timezone ?? 'UTC'
  const windowObject: Record<string, unknown> = {}
  const scripts: FakeScript[] = []
  const warnings: string[] = []
  const idleCallbacks: Array<{ fn: () => void; timeout?: number }> = []
  const timers = new Map<number, { fn: () => void; delay: number }>()
  let nextTimerId = 1

  let timezoneReads = 0
  const document = {
    readyState: options.readyState ?? 'complete',
    listeners: [] as Array<{ event: string; fn: () => void }>,
    head: {
      appendChild(script: FakeScript) {
        scripts.push(script)
        return script
      },
    },
    createElement() {
      const script: FakeScript = {
        src: '',
        onload: null,
        onerror: null,
        removed: false,
        remove() {
          script.removed = true
        },
      }
      return script
    },
    addEventListener(event: string, fn: () => void) {
      document.listeners.push({ event, fn })
    },
  }

  function DateTimeFormat() {
    timezoneReads++
    if (options.intlThrows) throw new Error('Intl unavailable')
    return { resolvedOptions: () => ({ timeZone: timezone }) }
  }

  const context: Record<string, unknown> = {
    window: windowObject,
    document,
    Intl: { DateTimeFormat },
    console: {
      warn: (...args: unknown[]) => {
        warnings.push(args.join(' '))
      },
    },
    setTimeout(fn: () => void, delay = 0) {
      const id = nextTimerId++
      timers.set(id, { fn, delay })
      return id
    },
    clearTimeout(id: number) {
      timers.delete(id)
    },
  }

  if (options.idleSupport !== false) {
    context.requestIdleCallback = (fn: () => void, details?: { timeout?: number }) => {
      idleCallbacks.push({ fn, timeout: details?.timeout })
      return 0
    }
  }

  const run = (scriptOptions: ErudaOptions = {}) => {
    runInNewContext(getErudaScript(scriptOptions), context)
  }

  const flushIdle = () => {
    for (const callback of idleCallbacks.splice(0)) callback.fn()
  }

  const flushEvent = (event: string) => {
    for (const listener of document.listeners.filter((l) => l.event === event)) listener.fn()
  }

  const flushTimers = (delay?: number) => {
    for (const [id, timer] of Array.from(timers)) {
      if (delay !== undefined && timer.delay !== delay) continue
      timers.delete(id)
      timer.fn()
    }
  }

  return {
    window: windowObject,
    scripts,
    warnings,
    idleCallbacks,
    get timezoneReads() {
      return timezoneReads
    },
    run,
    flushIdle,
    flushEvent,
    flushTimers,
  }
}

describe('injected runtime behavior', () => {
  test('loads cdns in order, skips failures, and calls eruda.init once', () => {
    const runtime = createRuntime({ timezone: 'Asia/Shanghai' })
    runtime.run()
    runtime.flushIdle()

    expect(runtime.scripts).toHaveLength(1)
    expect(runtime.scripts[0]!.src).toContain('npmmirror.com')

    runtime.scripts[0]!.onerror!()
    expect(runtime.scripts[0]!.removed).toBe(true)
    expect(runtime.scripts).toHaveLength(2)
    expect(runtime.scripts[1]!.src).toContain('cdn.jsdelivr.net')

    runtime.scripts[1]!.onload!()
    expect(runtime.warnings.join('\n')).toContain('eruda not found')
    expect(runtime.scripts).toHaveLength(3)
    expect(runtime.scripts[2]!.src).toContain('unpkg.com')

    let initCalls = 0
    runtime.window.eruda = {
      init() {
        initCalls++
      },
    }
    runtime.scripts[2]!.onload!()
    expect(initCalls).toBe(1)
  })

  test('treats a loaded script without a callable eruda.init as failed', () => {
    const runtime = createRuntime()
    runtime.run({ cdns: ['https://a.test/eruda.js', 'https://b.test/eruda.js'] })
    runtime.flushIdle()

    runtime.window.eruda = {}
    runtime.scripts[0]!.onload!()

    expect(runtime.scripts[0]!.removed).toBe(true)
    expect(runtime.scripts).toHaveLength(2)
    expect(runtime.warnings.join('\n')).toContain('eruda not found')
  })

  test('moves to the next cdn on timeout and cleans up the failed script', () => {
    const runtime = createRuntime()
    runtime.run({ timeout: 1234 })
    runtime.flushIdle()

    expect(runtime.scripts).toHaveLength(1)
    runtime.flushTimers(1234)

    expect(runtime.scripts[0]!.removed).toBe(true)
    expect(runtime.scripts).toHaveLength(2)
    expect(runtime.warnings.join('\n')).toContain('timeout:')
  })

  test('warns and resets the init guard when every cdn fails', () => {
    const runtime = createRuntime()
    runtime.run({ cdns: ['https://a.test/eruda.js', 'https://b.test/eruda.js'] })
    runtime.flushIdle()

    runtime.scripts[0]!.onerror!()
    runtime.scripts[1]!.onerror!()

    expect(runtime.warnings.join('\n')).toContain('all cdns failed')
    expect(runtime.window.__ERUDA_INITED__).toBe(false)
  })

  test('guards against double init', () => {
    const runtime = createRuntime()
    runtime.window.__ERUDA_INITED__ = true

    runtime.run()
    runtime.flushIdle()
    expect(runtime.scripts).toHaveLength(0)
  })

  test('defers timezone detection until the deferred start', () => {
    const runtime = createRuntime({ timezone: 'Asia/Shanghai' })
    runtime.run()

    expect(runtime.timezoneReads).toBe(0)
    expect(runtime.scripts).toHaveLength(0)

    runtime.flushIdle()
    expect(runtime.timezoneReads).toBe(1)
    expect(runtime.scripts[0]!.src).toContain('npmmirror.com')
  })

  test('treats timezone detection failure as a non-China timezone', () => {
    const runtime = createRuntime({ timezone: 'Asia/Shanghai', intlThrows: true })
    runtime.run()
    runtime.flushIdle()

    expect(runtime.scripts[0]!.src).toContain('cdn.jsdelivr.net')
  })

  test('reorders the default cdn list by timezone', () => {
    for (const timezone of ['Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Macau', 'Asia/Taipei']) {
      const china = createRuntime({ timezone })
      china.run()
      china.flushIdle()
      expect(china.scripts[0]!.src).toContain('npmmirror.com')
    }

    const overseas = createRuntime({ timezone: 'America/New_York' })
    overseas.run()
    overseas.flushIdle()
    expect(overseas.scripts[0]!.src).toContain('cdn.jsdelivr.net')
    overseas.scripts[0]!.onerror!()
    expect(overseas.scripts[1]!.src).toContain('unpkg.com')
    overseas.scripts[1]!.onerror!()
    expect(overseas.scripts[2]!.src).toContain('npmmirror.com')

    const custom = createRuntime({ timezone: 'America/New_York' })
    custom.run({ cdns: ['https://a.test/eruda.js', 'https://b.test/eruda.js'] })
    custom.flushIdle()
    expect(custom.timezoneReads).toBe(0)
    expect(custom.scripts[0]!.src).toBe('https://a.test/eruda.js')
  })

  test('waits for DOMContentLoaded and defers through requestIdleCallback', () => {
    const runtime = createRuntime({ readyState: 'loading' })
    runtime.run({ idleTimeout: 2500 })

    expect(runtime.idleCallbacks).toHaveLength(0)
    expect(runtime.scripts).toHaveLength(0)

    runtime.flushEvent('DOMContentLoaded')
    expect(runtime.idleCallbacks).toHaveLength(1)
    expect(runtime.idleCallbacks[0]!.timeout).toBe(2500)
    expect(runtime.scripts).toHaveLength(0)

    runtime.flushIdle()
    expect(runtime.scripts).toHaveLength(1)
  })

  test('falls back to setTimeout when requestIdleCallback is unavailable', () => {
    const runtime = createRuntime({ idleSupport: false })
    runtime.run()

    expect(runtime.scripts).toHaveLength(0)
    runtime.flushTimers(0)
    expect(runtime.scripts).toHaveLength(1)
  })
})
