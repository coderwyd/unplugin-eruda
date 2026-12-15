import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vite-plus/test'
import { createRsbuild } from '@rsbuild/core'
import unplugin from '../src/index.ts'
import type { ErudaOptions } from '../src/index.ts'

const INDEX_HTML =
  '<!doctype html><html><head><meta charset="utf-8" /><title>t</title></head>' +
  '<body><div id="root"></div></body></html>'

const dirs: string[] = []

async function build(config: { mode: 'development' | 'production' }, options?: ErudaOptions) {
  const dir = mkdtempSync(join(tmpdir(), 'unplugin-eruda-rsbuild-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'main.js'), "console.log('fixture');\n")
  writeFileSync(join(dir, 'index.html'), INDEX_HTML)
  const rsbuild = await createRsbuild({
    cwd: dir,
    rsbuildConfig: {
      mode: config.mode,
      source: { entry: { index: './main.js' } },
      html: { template: './index.html' },
      output: { distPath: { root: 'dist' } },
      performance: { printFileSize: false },
      plugins: [unplugin.rsbuild(options) as never],
    },
  })
  await rsbuild.build()
  return readFileSync(join(dir, 'dist', 'index.html'), 'utf-8')
}

afterAll(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('rsbuild adapter (eruda.rsbuild)', () => {
  test('injects into html in development mode by default', async () => {
    const html = await build({ mode: 'development' })
    expect(html).toContain('__ERUDA_INITED__')
    expect(html).toContain('window.eruda.init()')
  })

  test('does not inject in production mode by default', async () => {
    const html = await build({ mode: 'production' })
    expect(html).not.toContain('__ERUDA_INITED__')
  })

  test('enabled: true forces injection in production mode', async () => {
    const html = await build({ mode: 'production' }, { enabled: true })
    expect(html).toContain('__ERUDA_INITED__')
  })

  test('enabled as a function receives mode and dev flag', async () => {
    const seen: Array<{ mode: string; dev: boolean }> = []
    const html = await build(
      { mode: 'production' },
      {
        enabled: (ctx) => {
          seen.push({ mode: ctx.mode, dev: ctx.dev })
          return ctx.mode === 'staging'
        },
      },
    )
    expect(html).not.toContain('__ERUDA_INITED__')
    expect(seen[0]).toEqual({ mode: 'production', dev: false })
  })

  test('respects custom cdns', async () => {
    const html = await build(
      { mode: 'development' },
      { cdns: ['https://cdn.internal/eruda.min.js'] },
    )
    expect(html).toContain('https://cdn.internal/eruda.min.js')
    expect(html).not.toContain('jsdelivr')
  })
})
