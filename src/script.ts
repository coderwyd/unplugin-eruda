import type { ErudaOptions, ResolvedErudaOptions } from './options.ts'

export const DEFAULT_VERSION = 'latest'
export const DEFAULT_TIMEOUT = 3_000
export const DEFAULT_IDLE_TIMEOUT = 2_000

/**
 * Default CDN list for a given eruda version: npmmirror -> jsdelivr -> unpkg.
 * The injected runtime swaps the first two entries outside China timezones,
 * so overseas users start with jsDelivr instead of npmmirror.
 *
 * Verified URL formats (the eruda package only ships `eruda.js`; jsDelivr's
 * `eruda.min.js` relies on jsDelivr auto-minification):
 * - npmmirror: `registry.npmmirror.com/eruda/<version>/files/eruda.js`
 *   (`latest` resolves to the newest release)
 * - jsDelivr: `cdn.jsdelivr.net/npm/eruda@<version>/eruda.js`
 *   (`@latest` resolves to the newest release)
 * - unpkg: does not support the `latest` dist-tag or semver ranges; the
 *   versionless URL always serves the newest release.
 */
export function getDefaultCdns(version: string): string[] {
  const encoded = encodeURIComponent(version)
  return [
    `https://registry.npmmirror.com/eruda/${encoded}/files/eruda.js`,
    `https://cdn.jsdelivr.net/npm/eruda@${encoded}/eruda.js`,
    version === 'latest'
      ? 'https://unpkg.com/eruda/eruda.js'
      : `https://unpkg.com/eruda@${encoded}/eruda.js`,
  ]
}

function resolvePositiveNumber(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback
}

function normalizeCustomCdns(cdns: ErudaOptions['cdns']): string[] | undefined {
  if (!Array.isArray(cdns)) return undefined
  const valid = cdns.filter((cdn) => typeof cdn === 'string' && cdn.length > 0)
  return valid.length > 0 ? valid : undefined
}

/** Serialize a value for a `<script>` body without letting it close the tag. */
function serializeForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function resolveOptionsWithSource(options: ErudaOptions): {
  resolved: ResolvedErudaOptions
  useDefaultCdns: boolean
} {
  const rawVersion = typeof options.version === 'string' ? options.version.trim() : ''
  const version = rawVersion || DEFAULT_VERSION
  const customCdns = normalizeCustomCdns(options.cdns)
  return {
    resolved: {
      version,
      cdns: customCdns ?? getDefaultCdns(version),
      timeout: resolvePositiveNumber(options.timeout, DEFAULT_TIMEOUT),
      idleTimeout: resolvePositiveNumber(options.idleTimeout, DEFAULT_IDLE_TIMEOUT),
    },
    useDefaultCdns: !customCdns,
  }
}

export function resolveOptions(options: ErudaOptions = {}): ResolvedErudaOptions {
  return resolveOptionsWithSource(options).resolved
}

/**
 * Runtime snippet: swap the first two CDN entries outside China timezones
 * (China: npmmirror first, elsewhere: jsDelivr first). Only used with the
 * default CDN list; custom `cdns` always keep their given order.
 */
function timezoneReorderSnippet(): string {
  return `
  function isChinaTimezone() {
    try {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return /^(Asia\\/(Shanghai|Urumqi|Chongqing|Harbin|Kashgar|Hong_Kong|Macau|Taipei)|PRC)$/i.test(tz || '');
    } catch (e) {
      return false;
    }
  }`
}

function timezoneReorderCallSnippet(): string {
  return `
    if (!isChinaTimezone()) {
      var first = cdns[0];
      cdns[0] = cdns[1];
      cdns[1] = first;
    }`
}

/**
 * Generate the inline runtime script injected into HTML.
 *
 * Runtime behavior:
 * 1. Guards against double init via `window.__ERUDA_INITED__`.
 * 2. With the default CDN list, reorders the first two entries by timezone:
 *    China timezones (Asia/Shanghai etc.) try npmmirror first, everyone
 *    else tries jsDelivr first. Custom `cdns` keep their given order.
 * 3. Tries each CDN in order with a per-CDN `timeout`; falls through on
 *    error/timeout, and also when the script loaded but `window.eruda`
 *    is missing. Warns and resets the guard when every CDN failed.
 * 4. Calls `window.eruda.init()` once loaded.
 * 5. Deferred: runs after DOMContentLoaded through `requestIdleCallback`
 *    (falls back to `setTimeout`) so it never blocks rendering.
 */
export function getErudaScript(options: ErudaOptions = {}): string {
  const {
    resolved: { cdns, timeout, idleTimeout },
    useDefaultCdns,
  } = resolveOptionsWithSource(options)
  return `
(function () {
  if (window.__ERUDA_INITED__) return;
  window.__ERUDA_INITED__ = true;
  var cdns = ${serializeForInlineScript(cdns)};${useDefaultCdns ? timezoneReorderSnippet() : ''}
  function tryLoad(index) {
    if (index >= cdns.length) {
      console.warn('[eruda] all cdns failed.');
      window.__ERUDA_INITED__ = false;
      return;
    }
    var src = cdns[index];
    var script = document.createElement('script');
    var done = false;
    var timer = setTimeout(function () {
      finish(false, 'timeout: ' + src);
    }, ${timeout});
    function finish(ok, reason) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      script.onload = script.onerror = null;
      if (ok && window.eruda && typeof window.eruda.init === 'function') {
        window.eruda.init();
        return;
      }
      script.remove();
      if (ok) reason = 'eruda not found on window, trying next...';
      console.warn('[eruda] ' + reason);
      tryLoad(index + 1);
    }
    script.onload = function () {
      finish(true);
    };
    script.onerror = function () {
      finish(false, 'error: ' + src);
    };
    script.src = src;
    document.head.appendChild(script);
  }
  function start() {${useDefaultCdns ? timezoneReorderCallSnippet() : ''}
    tryLoad(0);
  }
  function defer(fn) {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(fn, { timeout: ${idleTimeout} });
    } else {
      setTimeout(fn, 0);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      defer(start);
    }, { once: true });
  } else {
    defer(start);
  }
})();
`
    .replace(/^\s+/gm, '')
    .trim()
}
