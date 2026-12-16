# unplugin-eruda

[![Open on npmx.dev](https://npmx.dev/api/registry/badge/version/unplugin-eruda)](https://npmx.dev/package/unplugin-eruda)
[![Open on npmx.dev](https://npmx.dev/api/registry/badge/license/unplugin-eruda)](https://npmx.dev/package/unplugin-eruda)
[![Open on npmx.dev](https://npmx.dev/api/registry/badge/size/unplugin-eruda)](https://npmx.dev/package/unplugin-eruda)
[![Open on npmx.dev](https://npmx.dev/api/registry/badge/downloads-month/unplugin-eruda)](https://npmx.dev/package/unplugin-eruda)
[![Open on npmx.dev](https://npmx.dev/api/registry/badge/updated/unplugin-eruda)](https://npmx.dev/package/unplugin-eruda)
[![Open on npmx.dev](https://npmx.dev/api/registry/badge/engines/unplugin-eruda)](https://npmx.dev/package/unplugin-eruda)

English | [中文](./README.zh-CN.md)

Inject the [eruda](https://github.com/liriliri/eruda) mobile debugger into your HTML with multi-CDN fallback loading — one plugin for Vite, Rsbuild/Rspack, webpack and Farm, powered by [unplugin](https://github.com/unjs/unplugin).

## Features

- **Multi-CDN resilience**: a CDN that errors, times out (default 3s), or loads without defining `window.eruda` counts as failed. When every CDN fails it warns and resets the init guard so a later injection can retry.
- **Timezone-aware CDN order**: CDNs are tried one by one; with the default list the runtime picks the best first CDN by timezone — npmmirror in China, jsDelivr elsewhere. Custom `cdns` are always used in the given order.
- **Double-init guard**: `window.__ERUDA_INITED__` ensures eruda is only initialized once.
- **Deferred loading**: runs after `DOMContentLoaded` via `requestIdleCallback` (falls back to `setTimeout`), never blocking page rendering.
- **Production-safe**: injected in dev by default, never in production builds; `enabled` gives you per-environment control.
- **Cross bundler**: Vite, Rsbuild, Rspack (built-in HtmlRspackPlugin), webpack (html-webpack-plugin) and Farm.
- **Latest by default**: CDN urls resolve the newest eruda release; pin a version with the `version` option.

## Install

```bash
pnpm add -D unplugin-eruda
# npm i -D unplugin-eruda / yarn add -D unplugin-eruda
```

ESM-only package (`"type": "module"`): import it from ESM configs (`vite.config.ts`, `rsbuild.config.js` with `"type": "module"`, etc.).

## Usage

### Vite

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import eruda from 'unplugin-eruda'

export default defineConfig({
  plugins: [eruda.vite()],
})
```

Injected by `vite dev`, skipped by default for `vite build`.

### Rsbuild / Rspack

In Rsbuild, register the Rsbuild adapter as a top-level plugin (Rspack's built-in HtmlRspackPlugin is picked up automatically):

```js
// rsbuild.config.js
import { defineConfig } from '@rsbuild/core'
import eruda from 'unplugin-eruda'

export default defineConfig(({ envMode }) => ({
  plugins: [
    // inject for dev / test / staging, skip for prod
    eruda.rsbuild({ enabled: envMode !== 'prod' }),
  ],
}))
```

Alternatively, add the Rspack adapter via `tools.rspack.plugins` with `eruda.rspack(...)`. For a plain Rspack project, put `eruda.rspack()` in the `plugins` array (works together with `@rspack/core`'s `HtmlRspackPlugin`).

### Webpack

Put `eruda.webpack()` in the `plugins` array. The injection goes through [html-webpack-plugin](https://github.com/jantimon/html-webpack-plugin) (picked up automatically via its `getCompilationHooks`), so make sure it is configured:

```js
// webpack.config.js
import HtmlWebpackPlugin from 'html-webpack-plugin'
import eruda from 'unplugin-eruda'

export default {
  plugins: [new HtmlWebpackPlugin(), eruda.webpack()],
}
```

Injected for `mode: 'development'`, skipped for `mode: 'production'` by default.

### Farm

Register `eruda.farm()` in the `plugins` array:

```ts
// farm.config.ts
import { defineConfig } from '@farmfe/core'
import eruda from 'unplugin-eruda'

export default defineConfig({
  plugins: [eruda.farm()],
})
```

Injected by `farm start` (dev server), skipped by `farm build` by default.

### Unsupported bundlers

Rollup / rolldown / esbuild / bun have no standard HTML output pipeline, so this plugin does not inject for them (those adapters are no-ops). Open an issue if you need them.

## Options

| Option        | Type                          | Default                      | Description                                                                                                                                                                                        |
| ------------- | ----------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enabled`     | `boolean \| (ctx) => boolean` | `(ctx) => ctx.dev`           | Whether to inject. `ctx` contains `mode` (current mode) and `dev` (dev server session; for webpack/Rspack/Rsbuild this is `mode !== "production"`). Default: dev only, never in production builds. |
| `version`     | `string`                      | `"latest"`                   | eruda version used to build the default CDN list. Pin it (e.g. `"3.4.3"`) for reproducible loads. Ignored when `cdns` is set.                                                                      |
| `cdns`        | `string[]`                    | npmmirror → jsDelivr → unpkg | eruda script urls. Custom lists are used exactly as given.                                                                                                                                         |
| `timeout`     | `number`                      | `3000`                       | Per-CDN load timeout in milliseconds; on timeout the next CDN is tried.                                                                                                                            |
| `idleTimeout` | `number`                      | `2000`                       | `timeout` argument of `requestIdleCallback` in milliseconds.                                                                                                                                       |

`ctx.mode` is the build tool's mode, not every framework-specific environment flag. In particular, Rsbuild reports the underlying Rspack compiler mode rather than `envMode`, so branch on `envMode` in the config function (as in the Rsbuild example above) when needed. Vite and Farm report the actual dev server as `dev`; webpack, Rspack and Rsbuild cannot distinguish a watch build from a one-off build here, so `dev` is derived from `mode !== "production"`.

Default CDN list (eruda only ships `eruda.js`; all three formats verified live). At runtime npmmirror is moved to the end outside China timezones (`Asia/Shanghai` etc., detected via `Intl.DateTimeFormat`), so overseas users try jsDelivr → unpkg → npmmirror while China timezones try npmmirror → jsDelivr → unpkg:

- `https://registry.npmmirror.com/eruda/latest/files/eruda.js`
- `https://cdn.jsdelivr.net/npm/eruda@latest/eruda.js`
- `https://unpkg.com/eruda/eruda.js` (unpkg has no `latest` dist-tag; the versionless url always serves the newest release)

For pinned versions, cdnjs is also usable via custom `cdns` (cdnjs has no `latest` alias): `https://cdnjs.cloudflare.com/ajax/libs/eruda/3.4.3/eruda.min.js`.

Example — custom CDNs and environments:

```ts
eruda.vite({
  enabled: (ctx) => ['dev', 'test', 'staging'].includes(ctx.mode),
  version: '3.4.3', // pin instead of "latest"
  cdns: ['https://cdn.internal/eruda.js', 'https://unpkg.com/eruda/eruda.js'],
  timeout: 5000,
})
```

## Runtime behavior

The injected inline script:

1. checks the `window.__ERUDA_INITED__` guard to avoid double init;
2. waits for `DOMContentLoaded`, then defers through `requestIdleCallback(fn, { timeout: idleTimeout })` (or `setTimeout` when unsupported);
3. tries each CDN in order with a per-CDN `timeout` (with the default list, npmmirror is moved to the end outside China timezones): a `<script>` that errors or exceeds `timeout` is removed and the next CDN is tried;
4. a `<script>` that errors, times out, or loads without defining `window.eruda` counts as failed; when every CDN fails it warns via `console.warn` and resets the guard;
5. calls `window.eruda.init()` once loaded.

## Security and CSP notes

- The injected loader is an inline `<script>`, and eruda itself is fetched from a remote CDN at runtime. The default `version: "latest"` resolves to the newest release, which is convenient for development but not reproducible; pin `version` (e.g. `"3.4.3"`) or self-host with custom `cdns` when you need stable, auditable dependencies.
- The loader does not emit `integrity`/`crossorigin` attributes or CSP nonces. Pages with a strict `Content-Security-Policy` must allow the inline loader (for example via `'unsafe-inline'` or a script hash) and the chosen CDN origins in `script-src`, otherwise the browser blocks the injection.

## Playground

The `playground/` directory contains manually verifiable examples (not published to npm; the package `files` whitelist only includes `dist`):

```bash
pnpm install
pnpm --filter playground-vite dev      # Vite example (vp dev)
pnpm --filter playground-rsbuild dev   # Rsbuild example
pnpm --filter playground-rsbuild build # production build: not injected by default
```

## Development

This package is built with [Vite+](https://viteplus.dev) (`vp` CLI):

```bash
pnpm install
pnpm exec vp check   # lint + type check
pnpm exec vp test    # vitest unit tests (incl. @rspack/core / @rsbuild/core / webpack / @farmfe/core integration tests)
pnpm exec vp pack    # tsdown library build: ESM + type declarations
```

## License

MIT
