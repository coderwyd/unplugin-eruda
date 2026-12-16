import { describe, expect, test } from 'vite-plus/test'
import { getDefaultCdns, getErudaScript, resolveOptions } from '../src/script.ts'

describe('getDefaultCdns', () => {
  test('returns npmmirror -> jsdelivr -> unpkg resolving the latest release', () => {
    expect(getDefaultCdns('latest')).toEqual([
      'https://registry.npmmirror.com/eruda/latest/files/eruda.js',
      'https://cdn.jsdelivr.net/npm/eruda@latest/eruda.js',
      'https://unpkg.com/eruda/eruda.js',
    ])
  })

  test('pins the given version (unpkg has no latest dist-tag, others match)', () => {
    expect(getDefaultCdns('3.4.3')).toEqual([
      'https://registry.npmmirror.com/eruda/3.4.3/files/eruda.js',
      'https://cdn.jsdelivr.net/npm/eruda@3.4.3/eruda.js',
      'https://unpkg.com/eruda@3.4.3/eruda.js',
    ])
  })
})

describe('resolveOptions', () => {
  test('applies defaults', () => {
    expect(resolveOptions()).toEqual({
      version: 'latest',
      cdns: getDefaultCdns('latest'),
      timeout: 3000,
      idleTimeout: 2000,
    })
  })

  test('custom version feeds the default cdn list', () => {
    const resolved = resolveOptions({ version: '2.11.0' })
    expect(resolved.cdns[0]).toContain('eruda/2.11.0/')
    expect(resolved.cdns[1]).toContain('eruda@2.11.0/')
    expect(resolved.cdns[2]).toContain('eruda@2.11.0/')
  })

  test('custom cdns replace the default list', () => {
    const cdns = ['https://example.com/eruda.js']
    expect(resolveOptions({ cdns }).cdns).toEqual(cdns)
  })

  test('falls back to defaults for blank version, empty cdns and invalid timings', () => {
    expect(resolveOptions({ version: '   ' }).version).toBe('latest')
    expect(resolveOptions({ cdns: [] }).cdns).toEqual(getDefaultCdns('latest'))
    expect(resolveOptions({ cdns: [''] }).cdns).toEqual(getDefaultCdns('latest'))
    expect(resolveOptions({ timeout: Number.NaN, idleTimeout: -1 })).toMatchObject({
      timeout: 3000,
      idleTimeout: 2000,
    })
    expect(resolveOptions({ timeout: 0, idleTimeout: Number.POSITIVE_INFINITY })).toMatchObject({
      timeout: 3000,
      idleTimeout: 2000,
    })
  })

  test('percent-encodes versions in default cdn urls', () => {
    const [npmmirror, jsdelivr, unpkg] = getDefaultCdns('3.4.3/x?y')
    expect(npmmirror).toContain('/eruda/3.4.3%2Fx%3Fy/files/eruda.js')
    expect(jsdelivr).toContain('/eruda@3.4.3%2Fx%3Fy/eruda.js')
    expect(unpkg).toContain('/eruda@3.4.3%2Fx%3Fy/eruda.js')
  })
})

describe('getErudaScript', () => {
  test('contains the double-init guard and eruda.init()', () => {
    const script = getErudaScript()
    expect(script).toContain('window.__ERUDA_INITED__')
    expect(script).toContain('window.eruda.init()')
    expect(script).toContain('requestIdleCallback')
    expect(script).toContain('DOMContentLoaded')
  })

  test('embeds the default cdn list in order', () => {
    const script = getErudaScript()
    const npmmirror = script.indexOf('https://registry.npmmirror.com/eruda/latest/files/eruda.js')
    const jsdelivr = script.indexOf('https://cdn.jsdelivr.net/npm/eruda@latest/eruda.js')
    const unpkg = script.indexOf('https://unpkg.com/eruda/eruda.js')
    expect(npmmirror).toBeGreaterThan(-1)
    expect(jsdelivr).toBeGreaterThan(npmmirror)
    expect(unpkg).toBeGreaterThan(jsdelivr)
  })

  test('tries cdns one by one with a per-cdn timeout', () => {
    const script = getErudaScript({ timeout: 5000 })
    expect(script).toContain('tryLoad(0)')
    expect(script).toContain('tryLoad(index + 1)')
    expect(script).toContain('}, 5000);')
  })

  test('reorders the default cdn list by timezone at runtime', () => {
    const script = getErudaScript()
    expect(script).toContain('isChinaTimezone')
    expect(script).toContain('Intl.DateTimeFormat().resolvedOptions().timeZone')
    expect(script).toContain(
      'Asia\\/(Shanghai|Urumqi|Chongqing|Harbin|Kashgar|Hong_Kong|Macau|Taipei)|PRC',
    )
    // moves npmmirror to the end outside China timezones
    expect(script).toContain('cdns.push(cdns.shift())')
  })

  test('custom cdns are used as-is, without timezone reordering', () => {
    const script = getErudaScript({ cdns: ['https://cdn.internal/eruda.js'] })
    expect(script).not.toContain('isChinaTimezone')
    expect(script).not.toContain('cdns.push(cdns.shift())')
  })

  test('keeps timezone reordering when custom cdns are blank and defaults are used', () => {
    const script = getErudaScript({ cdns: [''] })
    expect(script).toContain('isChinaTimezone')
    expect(script).toContain('registry.npmmirror.com')
  })

  test('embeds custom idleTimeout', () => {
    const script = getErudaScript({ idleTimeout: 4000 })
    expect(script).toContain('requestIdleCallback(fn, { timeout: 4000 })')
  })

  test('embeds custom cdn list', () => {
    const script = getErudaScript({ cdns: ['https://cdn.internal/eruda.js'] })
    expect(script).toContain('var cdns = ["https://cdn.internal/eruda.js"];')
    expect(script).not.toContain('jsdelivr')
  })

  test('escapes closing script tags and line separators in cdn urls', () => {
    const script = getErudaScript({
      cdns: ['https://cdn.internal/</script><script>alert(1)</script>\u2028\u2029'],
    })
    expect(script).not.toContain('</script>')
    expect(script).toContain('\\u003c/script>')
    expect(script).toContain('\\u2028\\u2029')
  })

  test('does not interpolate invalid timeout values verbatim', () => {
    const script = getErudaScript({ timeout: Number.NaN, idleTimeout: -100 })
    expect(script).toContain('}, 3000);')
    expect(script).toContain('requestIdleCallback(fn, { timeout: 2000 })')
  })
})
