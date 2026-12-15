import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createAssembly } from '../src/features/pc-viewer/assembly.ts'
import { loadViewer, viewerModelUrl } from '../src/features/pc-viewer/viewerAssets.ts'
import { viewerItems } from '../src/features/pc-viewer/viewerModel.ts'

test('모델은 뷰어 열기와 같은 작업에서 요청하고, 실패 후 새 요청으로 복구한다', async t => {
  const controller = new AbortController()
  const data = readFileSync(new URL('../public' + viewerModelUrl, import.meta.url))
  const request = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(url, viewerModelUrl)
    assert.equal(options.signal, controller.signal)
    return new Response(data)
  })
  request.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }))
  await assert.rejects(loadViewer(controller.signal), /모델을 불러오지 못했습니다/)
  const loading = loadViewer(controller.signal)
  assert.equal(request.mock.callCount(), 2)
  const { bytes, openViewer } = await loading
  assert.equal(typeof openViewer, 'function')
  assert.ok(data.equals(new Uint8Array(bytes)))
})

test('열기 전 또는 모델 다운로드 중에 닫으면 뒤늦게 렌더러를 열지 않는다', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => new Response('data'))
  const controller = new AbortController()
  const opening = loadViewer(controller.signal)
  controller.abort()
  await assert.rejects(opening, { name: 'AbortError' })
  await assert.rejects(loadViewer(controller.signal), { name: 'AbortError' })
  assert.equal(request.mock.callCount(), 1)
})

test('전용 예시에는 공통 섀시·팬·배선을 만들지 않고, 첫 공통 구성부터 재사용한다', async () => {
  const data = readFileSync(new URL('../public' + viewerModelUrl, import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, '')
  const assembly = createAssembly(scene)
  const show = (key: 'pop' | 'ventus' | 'pulse') => assembly.configure(viewerItems([], {}, key))
  const cable = scene.getObjectByName('RIG_CABLE_ATX')!
  show('pop')
  assert.equal(scene.getObjectByName('Expansion bay'), undefined)
  assert.equal(scene.getObjectByName('Single tower'), undefined)
  assert.equal(cable.userData.routed, undefined)

  const { root } = show('ventus')
  assert.ok(root.getObjectByName('Expansion bay'))
  assert.ok(root.getObjectByName('Single tower'))
  assert.equal(cable.userData.routed, true)
  const nodes: string[] = []
  scene.traverse(node => nodes.push(node.uuid))
  show('pop')
  show('pulse')
  const after: string[] = []
  scene.traverse(node => after.push(node.uuid))
  assert.deepEqual(after, nodes)
})
