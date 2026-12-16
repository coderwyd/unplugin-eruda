function insertBeforeLast(html: string, pattern: RegExp, tag: string): string | null {
  let index = -1
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    index = match.index
  }
  if (index === -1) return null
  // Plain string concatenation keeps `$&`-style patterns in the script literal.
  return html.slice(0, index) + tag + html.slice(index)
}

/**
 * Insert an inline `<script>` into an HTML string, right before the last
 * `</head>`, falling back to before `</body>`, then to appending at the end.
 */
export function injectScript(html: string, script: string): string {
  const tag = `<script>${script}</script>`
  if (html.includes(tag)) return html
  return (
    insertBeforeLast(html, /<\/head>/gi, tag) ??
    insertBeforeLast(html, /<\/body>/gi, tag) ??
    html + tag
  )
}
