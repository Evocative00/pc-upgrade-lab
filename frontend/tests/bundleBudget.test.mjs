import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { build } from 'vite'

test('배포 JS 파일과 초기 로딩 합계는 500 kB 이내이며 3D와 추천은 필요할 때만 불러온다', async () => {
  const { output } = await build({
    root: fileURLToPath(new URL('../', import.meta.url)),
    logLevel: 'error',
    build: { write: false, copyPublicDir: false },
  })
  const chunks = new Map(output.filter(item => item.type === 'chunk').map(item => [item.fileName, item]))
  const initial = new Set()
  function visit(chunk) {
    if (initial.has(chunk)) return
    initial.add(chunk)
    for (const name of chunk.imports) if (chunks.has(name)) visit(chunks.get(name))
  }
  const size = chunk => Buffer.byteLength(chunk.code)
  for (const chunk of chunks.values()) {
    if (chunk.isEntry) visit(chunk)
    assert.ok(size(chunk) <= 500_000, `${chunk.fileName} · ${size(chunk)} B`)
  }
  assert.ok(initial.size > 0)
  const bytes = [...initial].reduce((sum, chunk) => sum + size(chunk), 0)
  assert.ok(bytes <= 500_000, `초기 JS 합계 · ${bytes} B`)
  const deferred = ['/node_modules/three/', '/pc-viewer/renderer.ts', '/planner/UpgradePlanner.tsx']
  for (const fragment of deferred) {
    const containing = [...chunks.values()].filter(chunk =>
      chunk.moduleIds.some(id => id.replaceAll('\\', '/').includes(fragment)))
    assert.ok(containing.length > 0, fragment)
    assert.ok(containing.every(chunk => !initial.has(chunk)), fragment)
  }
})
