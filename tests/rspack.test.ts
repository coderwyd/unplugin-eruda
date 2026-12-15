import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vite-plus/test'
import { rspack } from '@rspack/core'
import type { Configuration } from '@rspack/core'
import unplugin from '../src/index.ts'
import type { ErudaOptions } from '../src/index.ts'

const INDEX_HTML =
  '<!doctype html><html><head><meta charset="utf-8" /><title>t</title></head>' +
  '<body><div id="root"></div></body></html>'

const dirs: string[] = []

function setup(config: Pick<Configuration, 'mode'>, options?: ErudaOptions) {
  const dir = mkdtempSync(join(tmpdir(), 'unplugin-eruda-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'main.js'), "console.log('fixture');\n")
  writeFileSync(join(dir, 'index.html'), INDEX_HTML)
  const dist = join(dir, 'dist')
  mkdirSync(dist, { recursive: true })
  const compiler = rspack({
    mode: config.mode,
    context: dir,
    entry: './main.js',
    output: { path: dist, filename: 'main.js' },
    plugins: [
      new rspack.HtmlRspackPlugin({ template: './index.html' }),
      unplugin.rspack(options) as never,
    ],
  })
  return { dir, dist, compiler }
}

async function build(config: Pick<Configuration, 'mode'>, options?: ErudaOptions) {
  const { dist, compiler } = setup(config, options)
  await new Promise<void>((resolve, reject) => {
    compiler.run((err, stats) => {
      if (err) return reject(err)
      if (stats?.hasErrors()) {
        return reject(new Error(stats.toString({ errors: true })))
      }
      compiler.close((closeErr) => (closeErr ? reject(closeErr) : resolve()))
    })
  })
  return readFileSync(join(dist, 'index.html'), 'utf-8')
}

afterAll(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('rspack adapter (HtmlRspackPlugin)', () => {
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

  test('injects into every page when multiple HtmlRspackPlugin instances exist', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'unplugin-eruda-'))
    dirs.push(dir)
    writeFileSync(join(dir, 'main.js'), "console.log('fixture');\n")
    writeFileSync(join(dir, 'index.html'), INDEX_HTML)
    const dist = join(dir, 'dist')
    mkdirSync(dist, { recursive: true })
    const compiler = rspack({
      mode: 'development',
      context: dir,
      entry: './main.js',
      output: { path: dist, filename: 'main.js' },
      plugins: [
        new rspack.HtmlRspackPlugin({
          template: './index.html',
          filename: 'a.html',
        }),
        new rspack.HtmlRspackPlugin({
          template: './index.html',
          filename: 'b.html',
        }),
        unplugin.rspack() as never,
      ],
    })
    await new Promise<void>((resolve, reject) => {
      compiler.run((err, stats) => {
        if (err) return reject(err)
        if (stats?.hasErrors()) {
          return reject(new Error(stats.toString({ errors: true })))
        }
        compiler.close((closeErr) => (closeErr ? reject(closeErr) : resolve()))
      })
    })
    for (const page of ['a.html', 'b.html']) {
      const html = readFileSync(join(dist, page), 'utf-8')
      expect(html).toContain('__ERUDA_INITED__')
    }
  })
})
