/** Insert an inline `<script>` into an HTML string, right before `</head>`. */
export function injectScript(html: string, script: string): string {
  const tag = `<script>${script}</script>`
  const headClose = /<\/head>/i
  if (headClose.test(html)) {
    // Replacement function form: avoids `$&`-style patterns in the script
    // being interpreted by String.prototype.replace.
    return html.replace(headClose, () => `${tag}</head>`)
  }
  return html + tag
}
