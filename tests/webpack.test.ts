import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vite-plus/test'
import webpack from 'webpack'
import HtmlWebpackPlugin from 'html-webpack-plugin'
import type { Configuration } from 'webpack'
import unplugin from '../src/index.ts'
import type { ErudaOptions } from '../src/index.ts'

const INDEX_HTML =
  '<!doctype html><html><head><meta charset="utf-8" /><title>t</title></head>' +
  '<body><div id="root"></div></body></html>'

const dirs: string[] = []

async function build(config: Pick<Configuration, 'mode'>, options?: ErudaOptions) {
  const dir = mkdtempSync(join(tmpdir(), 'unplugin-eruda-webpack-'))
  dirs.push(dir)
  writeFileSync(join(dir, 'main.js'), "console.log('fixture');\n")
  writeFileSync(join(dir, 'index.html'), INDEX_HTML)
  const dist = join(dir, 'dist')
  mkdirSync(dist, { recursive: true })
  const compiler = webpack({
    mode: config.mode,
    context: dir,
    entry: './main.js',
    output: { path: dist, filename: 'main.js' },
    plugins: [
      new HtmlWebpackPlugin({ template: './index.html' }),
      unplugin.webpack(options) as never,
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
  return readFileSync(join(dist, 'index.html'), 'utf-8')
}

afterAll(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('webpack adapter (html-webpack-plugin)', () => {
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
