import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { build } from 'vite'
import { viewerModelUrl } from '../src/features/pc-viewer/viewerAssets.ts'

// 같은 Vite 설정으로 측정 페이지만 메모리에 빌드한다. dist와 실제 API는 사용하지 않는다.
const input = 'scripts/viewer-benchmark.html'
const { output } = await build({
  build: { write: false, copyPublicDir: false, rolldownOptions: { input } },
})
const files = new Map()
for (const item of output) {
  if (item.type === 'chunk') files.set('/' + item.fileName, ['text/javascript', item.code])
  else if (item.fileName === input) files.set('/', ['text/html', item.source])
}
if (!files.has('/')) throw new Error('측정 페이지를 빌드할 수 없습니다.')
files.set(viewerModelUrl, ['model/gltf-binary', readFileSync('public' + viewerModelUrl)])

createServer((req, res) => {
  const file = files.get(req.url.split('?')[0])
  if (!file) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': file[0], 'Cache-Control': 'no-store' })
  res.end(file[1])
}).listen(41996, '127.0.0.1', () => {
  console.log('3D 뷰어 측정 http://127.0.0.1:41996/  ·  Ctrl+C로 종료')
})
