import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vite-plus/test'
import { build } from '@farmfe/core'
import unplugin from '../src/index.ts'
import type { ErudaOptions } from '../src/index.ts'

const INDEX_HTML =
  '<!doctype html><html><head><meta charset="utf-8" /><title>t</title></head>' +
  '<body><div id="root"></div><script src="./main.js"></script></body></html>'

const dirs: string[] = []

async function farmBuild(config: { mode?: string }, options?: ErudaOptions) {
  const dir = mkdtempSync(join(tmpdir(), 'unplugin-eruda-farm-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'main.js'), "console.log('fixture');\n")
  writeFileSync(join(dir, 'index.html'), INDEX_HTML)
  await build({
    root: dir,
    mode: config.mode,
    compilation: {
      input: { index: './index.html' },
      output: { path: 'dist' },
      persistentCache: false,
    },
    plugins: [unplugin.farm(options) as never],
  })
  return readFileSync(join(dir, 'dist', 'index.html'), 'utf-8')
}

afterAll(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('farm adapter (eruda.farm)', () => {
  // The JS `build()` API always runs with command "build", so the default
  // (dev server only, like `vite build`) never injects here; `farm start`
  // runs with command "dev" and injects.
  test('does not inject for a build by default', async () => {
    const html = await farmBuild({ mode: 'development' })
    expect(html).not.toContain('__ERUDA_INITED__')
  })

  test('enabled: true forces injection into the emitted html', async () => {
    const html = await farmBuild({}, { enabled: true })
    expect(html).toContain('__ERUDA_INITED__')
    expect(html).toContain('window.eruda.init()')
  })

  test('enabled as a function receives mode and dev flag', async () => {
    const seen: Array<{ mode: string; dev: boolean }> = []
    const html = await farmBuild(
      { mode: 'development' },
      {
        enabled: (ctx) => {
          seen.push({ mode: ctx.mode, dev: ctx.dev })
          return ctx.mode === 'staging'
        },
      },
    )
    expect(html).not.toContain('__ERUDA_INITED__')
    expect(seen[0]).toEqual({ mode: 'development', dev: false })
  })

  test('respects custom cdns', async () => {
    const html = await farmBuild({}, { enabled: true, cdns: ['https://cdn.internal/eruda.min.js'] })
    expect(html).toContain('https://cdn.internal/eruda.min.js')
    expect(html).not.toContain('jsdelivr')
  })
})
