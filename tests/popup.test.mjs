import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('popup exposes every supported setting in a monochrome UI without a framework', async () => {
  const [html, css, packageJson] = await Promise.all([
    readFile(new URL('../src/popup/index.html', import.meta.url), 'utf8'),
    readFile(new URL('../src/popup/index.css', import.meta.url), 'utf8'),
    readFile(new URL('../package.json', import.meta.url), 'utf8').then(JSON.parse),
  ])

  for (const id of [
    'ip-enabled',
    'timezone-enabled',
    'timezone-input',
    'timezone-list',
    'languages-enabled',
    'languages-input',
    'webrtc-protection',
    'fast-inject-enabled',
    'refresh-ip',
    'save-ip',
  ]) {
    assert.match(html, new RegExp(`id=["']${id}["']`))
  }

  assert.doesNotMatch(html, /id=["']webrtc-enabled["']/)
  assert.doesNotMatch(html, /id=["']auto-timezone["']/)
  assert.doesNotMatch(html, /id=["']auto-languages["']/)
  assert.doesNotMatch(html, /class=["'](?:state-badge|summary-pill)["']/)
  assert.doesNotMatch(html, /<p[\s>]/)
  assert.match(html, /role=["']switch["']/)

  // Verify every hex color in the stylesheet is grayscale (R === G === B).
  const hexColors = [...css.matchAll(/#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/g)].map((match) => match[1])
  assert.ok(hexColors.length > 0)
  for (const hex of hexColors) {
    const normalized = hex.length === 3
      ? hex.split('').map((ch) => ch + ch).join('')
      : hex
    const r = normalized.slice(0, 2).toLowerCase()
    const g = normalized.slice(2, 4).toLowerCase()
    const b = normalized.slice(4, 6).toLowerCase()
    assert.ok(r === g && g === b, `Expected pure monochrome color, got #${hex}`)
  }

  assert.equal(packageJson.dependencies, undefined)
  assert.deepEqual(Object.keys(packageJson.devDependencies).sort(), [
    '@crxjs/vite-plugin',
    '@types/chrome',
    '@types/node',
    'typescript',
    'vite',
  ])
})
