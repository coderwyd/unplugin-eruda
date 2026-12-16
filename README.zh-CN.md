# unplugin-eruda

[English](./README.md) | 中文

基于 [unplugin](https://github.com/unjs/unplugin) 的跨构建工具插件：向 HTML 注入 [eruda](https://github.com/liriliri/eruda) 移动端调试器，内置多 CDN 回退加载。支持 Vite、Rsbuild/Rspack、webpack、Farm。

## 特性

- **多 CDN 容灾**：CDN 加载失败、超时（默认 3s）或加载后未定义 `window.eruda` 都计为失败；全部失败时打印警告并重置初始化守卫，下次注入可重试。
- **按地区智能排序**：CDN 逐个尝试；默认列表在运行时根据时区选择首选 CDN——中国时区为 npmmirror，其他地区为 jsDelivr；自定义 `cdns` 始终按给定顺序使用。
- **防重复初始化**：`window.__ERUDA_INITED__` 守卫，多次注入只初始化一次。
- **延迟加载**：`DOMContentLoaded` 后通过 `requestIdleCallback`（降级 `setTimeout`）触发，不阻塞页面渲染。
- **生产安全**：默认仅在开发环境注入，生产构建不注入；可通过 `enabled` 按环境/模式精确控制。
- **跨构建工具**：Vite、Rsbuild、Rspack（内置 HtmlRspackPlugin）、webpack（html-webpack-plugin）、Farm。
- **默认 latest**：CDN 地址默认解析最新版 eruda；可用 `version` 选项锁定具体版本。

## 安装

```bash
pnpm add -D unplugin-eruda
# npm i -D unplugin-eruda / yarn add -D unplugin-eruda
```

本包为纯 ESM（`"type": "module"`），请在 ESM 配置文件中导入（`vite.config.ts`、带 `"type": "module"` 的 `rsbuild.config.js` 等）。

## 用法

### Vite

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import eruda from 'unplugin-eruda'

export default defineConfig({
  plugins: [eruda.vite()],
})
```

`vite dev` 注入，`vite build` 默认不注入。

### Rsbuild / Rspack

Rsbuild 直接在顶层 `plugins` 注册 Rsbuild 适配器（Rspack 内置 HtmlRspackPlugin，插件自动对接其 hooks）：

```js
// rsbuild.config.js
import { defineConfig } from '@rsbuild/core'
import eruda from 'unplugin-eruda'

export default defineConfig(({ envMode }) => ({
  plugins: [
    // dev / test / staging 环境注入，prod 不注入
    eruda.rsbuild({ enabled: envMode !== 'prod' }),
  ],
}))
```

也可以通过 `tools.rspack.plugins` 使用 `eruda.rspack(...)`。纯 Rspack 项目同理，把 `eruda.rspack()` 放进 `plugins` 数组即可（需配合 `@rspack/core` 的 `HtmlRspackPlugin`）。

### Webpack

把 `eruda.webpack()` 放进 `plugins` 数组。注入经由 [html-webpack-plugin](https://github.com/jantimon/html-webpack-plugin) 完成（插件自动对接其 `getCompilationHooks`），请确保已配置该插件：

```js
// webpack.config.js
import HtmlWebpackPlugin from 'html-webpack-plugin'
import eruda from 'unplugin-eruda'

export default {
  plugins: [new HtmlWebpackPlugin(), eruda.webpack()],
}
```

`mode: 'development'` 时注入，`mode: 'production'` 默认不注入。

### Farm

在 `plugins` 数组中注册 `eruda.farm()`：

```ts
// farm.config.ts
import { defineConfig } from '@farmfe/core'
import eruda from 'unplugin-eruda'

export default defineConfig({
  plugins: [eruda.farm()],
})
```

`farm start`（dev server）注入，`farm build` 默认不注入。

### 不支持的构建工具

Rollup / rolldown / esbuild / bun 没有标准的 HTML 产物管线，本插件不为它们注入（这些适配器为空操作）。如需支持请提 issue 说明场景。

## 选项

| 选项          | 类型                          | 默认值                       | 说明                                                                                                                                                       |
| ------------- | ----------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enabled`     | `boolean \| (ctx) => boolean` | `(ctx) => ctx.dev`           | 是否注入。`ctx` 含 `mode`（当前模式）和 `dev`（是否 dev server；webpack/Rspack/Rsbuild 下等价于 `mode !== "production"`）。默认 dev 注入、生产构建不注入。 |
| `version`     | `string`                      | `"latest"`                   | eruda 版本，用于生成默认 CDN 列表。传入具体版本（如 `"3.4.3"`）可锁定。提供 `cdns` 时忽略。                                                                |
| `cdns`        | `string[]`                    | npmmirror → jsDelivr → unpkg | eruda 脚本的 CDN 地址列表。自定义列表按给定顺序使用。                                                                                                      |
| `timeout`     | `number`                      | `3000`                       | 单个 CDN 加载超时（毫秒），超时切换下一个。                                                                                                                |
| `idleTimeout` | `number`                      | `2000`                       | `requestIdleCallback` 的 `timeout` 参数（毫秒）。                                                                                                          |

`ctx.mode` 是构建工具自身的模式，不等同于各框架特有的环境标识。例如 Rsbuild 上报的是底层 Rspack 编译模式而非 `envMode`，需要按 `envMode` 区分时请在配置函数闭包中判断（见上方 Rsbuild 示例）。Vite 和 Farm 的 `dev` 表示真实的 dev server；webpack、Rspack 和 Rsbuild 无法在这里区分 watch 构建与一次性构建，因此 `dev` 由 `mode !== "production"` 推导。

默认 CDN 列表（eruda 包只发布 `eruda.js`；以下三种格式均已实测可用）。运行时通过 `Intl.DateTimeFormat` 检测时区，非中国时区（`Asia/Shanghai` 等之外）会把 npmmirror 移到末尾：海外用户按 jsDelivr → unpkg → npmmirror 尝试，中国时区按 npmmirror → jsDelivr → unpkg 尝试：

- `https://registry.npmmirror.com/eruda/latest/files/eruda.js`
- `https://cdn.jsdelivr.net/npm/eruda@latest/eruda.js`
- `https://unpkg.com/eruda/eruda.js`（unpkg 不支持 `latest` dist-tag，不带版本号的地址始终返回最新版）

固定版本时也可以通过自定义 `cdns` 使用 cdnjs（cdnjs 不支持 `latest` 别名）：`https://cdnjs.cloudflare.com/ajax/libs/eruda/3.4.3/eruda.min.js`。

示例：自定义 CDN 与启用环境——

```ts
eruda.vite({
  enabled: (ctx) => ['dev', 'test', 'staging'].includes(ctx.mode),
  version: '3.4.3', // 锁定版本，替代默认的 "latest"
  cdns: ['https://cdn.internal/eruda.js', 'https://unpkg.com/eruda/eruda.js'],
  timeout: 5000,
})
```

## 运行时行为

注入的内联脚本在浏览器中：

1. 检查 `window.__ERUDA_INITED__` 守卫，避免重复初始化；
2. 等待 `DOMContentLoaded`，再经 `requestIdleCallback(fn, { timeout: idleTimeout })`（不支持时降级 `setTimeout`）延迟执行；
3. 按顺序逐个尝试各 CDN，每个 CDN 单独计时 `timeout`（默认列表在非中国时区会把 npmmirror 移到末尾）：`<script>` 加载出错或超时则移除并尝试下一个；
4. `<script>` 加载出错、超时或加载后未定义 `window.eruda` 都计为失败；全部 CDN 失败时 `console.warn` 并重置守卫；
5. 加载成功后调用 `window.eruda.init()`。

## 安全与 CSP 说明

- 注入的加载脚本是内联 `<script>`，eruda 本体在运行时从远程 CDN 拉取。默认的 `version: "latest"` 会解析到最新版本，适合开发调试但不可复现；如需稳定、可审计的依赖，请锁定 `version`（如 `"3.4.3"`）或通过自定义 `cdns` 自托管。
- 加载脚本目前不会输出 `integrity`/`crossorigin` 属性，也不支持 CSP nonce。启用严格 `Content-Security-Policy` 的页面需要在 `script-src` 中放行该内联脚本（例如 `'unsafe-inline'` 或脚本 hash）以及所选 CDN 域名，否则浏览器会拦截注入。

## Playground

仓库内 `playground/` 提供手动验证示例（不随 npm 包发布，`files` 仅包含 `dist`）：

```bash
pnpm install
pnpm --filter playground-vite dev      # Vite 示例（vp dev）
pnpm --filter playground-rsbuild dev   # Rsbuild 示例
pnpm --filter playground-rsbuild build # 生产构建：默认不注入
```

## 开发

本包使用 [Vite+](https://viteplus.dev)（`vp` CLI）构建：

```bash
pnpm install
pnpm exec vp check   # lint + 类型检查
pnpm exec vp test    # vitest 单元测试（含 @rspack/core / @rsbuild/core / webpack / @farmfe/core 集成测试）
pnpm exec vp pack    # tsdown 库构建，产出 ESM + 类型声明
```

## License

MIT
