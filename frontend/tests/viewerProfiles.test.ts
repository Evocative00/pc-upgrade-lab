import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Box3, Mesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { DetailEntry } from '../src/features/builder/useCatalogDetails.ts'
import type { CatalogModel, CatalogProduct } from '../src/features/catalog/catalogTypes.ts'
import type { PartInput } from '../src/features/pc-scan/types.ts'
import { createAssembly } from '../src/features/pc-viewer/assembly.ts'
import { boardLayout } from '../src/features/pc-viewer/boardModels.ts'
import { caseDimensions } from '../src/features/pc-viewer/caseModels.ts'
import { boards, cases, coolers, type BoardKey, type CaseKey } from '../src/features/pc-viewer/catalogDesigns.ts'
import { fanMotion } from '../src/features/pc-viewer/fans.ts'
import { contactShadows } from '../src/features/pc-viewer/contactShadows.ts'
import { assemblyLimit, previewItem, viewerItems, viewerProductId, type ViewItem, type ViewPart } from '../src/features/pc-viewer/viewerModel.ts'

const read = (file: string) => JSON.parse(readFileSync(new URL('../../' + file, import.meta.url), 'utf8'))
const catalog = read('workers/catalog-prices/generated/catalog-power-case-approved.json').products
  .map(({ identity }: { identity: Partial<CatalogProduct> }) => identity) as Partial<CatalogProduct>[]
const desktop = read('backend/src/main/resources/catalog/desktop-expansion-v1.json').products as
  (Pick<CatalogProduct, 'type' | 'canonicalId' | 'manufacturer' | 'modelName' | 'partNumber'> & {
    sourceUrl: string; specification: { widthMm: number; heightMm: number; depthMm: number }
  })[]
for (const row of desktop.filter(row => row.type === 'COOLER')) {
  catalog.push({ ...row, identityKind: 'PHYSICAL_VARIANT', role: 'BOTH' })
}
const models = read('data/catalog-review/pilot-import-preview-2026-10-10.json').models
  .map(({ registration }: { registration: Partial<CatalogModel> }) => registration) as Partial<CatalogModel>[]
const bytes = readFileSync(new URL('../public/pc-viewer/assembly-v2.glb', import.meta.url))
const asset = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')
const assembly = createAssembly(asset.scene)
const get = (items: ViewItem[], type: ViewPart) => items.find(item => item.type === type)!
const part = (type: ViewPart): PartInput => ({
  type, displayName: type, quantity: 1, source: 'MANUAL', rawName: null, specs: {},
  catalogProductId: null, matchStatus: 'UNMATCHED',
})

function linked(canonicalId: string, override: Partial<CatalogProduct> = {}) {
  const identity = catalog.find(row => row.canonicalId === canonicalId)
  assert.ok(identity?.modelName && identity.type)
  const id = 'local-' + identity.type
  const product = { ...identity, id, ...override } as CatalogProduct
  const row: PartInput = {
    ...part(identity.type as ViewPart), displayName: identity.modelName, catalogProductId: id, matchStatus: 'MATCHED',
  }
  const entry: DetailEntry = { status: 'done', detail: { product, specification: {}, sources: [], attributions: [] } }
  return { row, entries: { [id]: entry } }
}

test('카탈로그와 품번·분류·제조사가 일치하는 케이스·보드·쿨러만 자동으로 표시한다', () => {
  for (const [key, item] of Object.entries({ ...cases, ...boards, ...coolers })) {
    const { row, entries } = linked(item.canonicalId)
    assert.equal(viewerProductId(row), row.catalogProductId)
    const selected = get(viewerItems([row], entries, 'user'), item.type)
    assert.equal(selected.design, key)
    assert.equal(selected.badge, item.type === 'MOTHERBOARD' && key !== 'tuf' ? '모델 참고' : '전용 외형')
    for (const mismatch of [{ manufacturer: 'other' }, { modelName: item.name + ' II' }, { id: 'stale' },
      { identityKind: 'RETAIL_KIT' as const }, { partNumber: 'other' }, { canonicalId: null }, { type: 'CPU' as const }]) {
      const bad = linked(item.canonicalId, mismatch)
      assert.equal(get(viewerItems([row], bad.entries, 'user'), item.type).design, undefined)
    }
    assert.equal(get(viewerItems([{ ...row, matchStatus: 'UNMATCHED' }], entries, 'user'), item.type).design, undefined)
  }
  const reference = linked('688c711d-70d2-39f5-9642-d1c2a87d4bb7')
  const tuf = get(viewerItems([reference.row], reference.entries, 'user'), 'MOTHERBOARD')
  assert.equal(tuf.design, 'tuf')
  assert.equal(tuf.badge, '모델 참고')
})

test('독립 보드 모델은 해당 모델 ID를 검증하고 판매 제품과 구별한다', () => {
  for (const [key, board] of Object.entries(boards)) {
    if (!board.modelId) continue
    const record = models.find(entry => entry.canonicalId === board.modelId)
    assert.ok(record)
    const model = { ...record, id: 'model-local' } as CatalogModel
    const row: PartInput = { ...part('MOTHERBOARD'), catalogModelId: model.id, recognitionLevel: 'MODEL' }
    const match = (input?: CatalogModel) => get(viewerItems([row], {}, 'user', input), 'MOTHERBOARD')
    assert.equal(match(model).design, key)
    assert.equal(match(model).badge, '모델 참고')
    assert.equal(match().design, undefined)
    assert.equal(match({ ...model, id: 'previous' }).design, undefined)
    assert.equal(match({ ...model, kind: 'GPU_CHIP_MODEL' }).design, undefined)
    assert.equal(match({ ...model, canonicalId: board.canonicalId }).design, undefined)
  }
})

test('미연결 쿨러는 같은 이름이라도 자동 확정하지 않고 단독 비교에서만 바뀐다', () => {
  const row = { ...part('COOLER'), displayName: coolers.ak400.name }
  const item = get(viewerItems([row], {}, 'user'), 'COOLER')
  assert.equal(item.design, undefined)
  assert.equal(previewItem(item, 'tuf'), item)
  const comparison = previewItem(item, 'u12s')
  assert.equal(comparison.badge, '미리보기')
  assert.equal(comparison.product?.name, coolers.u12s.name)
  assert.equal(item.name, row.displayName)
  assert.equal(item.design, undefined)
})

test('저장 PC의 쿨러는 제품 상세 조회가 성공해야 전용 외형을 적용하고 예시·미리보기와 구분한다', () => {
  const { row, entries } = linked(coolers.ak400.canonicalId)
  const id = viewerProductId(row)!
  for (const input of [{ ...row, matchStatus: 'UNMATCHED' as const }, { ...row, catalogProductId: null },
    { ...row, recognitionLevel: 'MODEL' as const }, { ...row, recognitionLevel: 'SPEC_GROUP' as const }]) {
    assert.equal(viewerProductId(input), null)
    assert.equal(get(viewerItems([input], entries, 'user'), 'COOLER').design, undefined)
  }
  const waiting: Record<string, DetailEntry>[] = [{}, { [id]: { status: 'loading' } }, { [id]: { status: 'error', message: '오류' } }]
  for (const pending of waiting) assert.equal(get(viewerItems([row], pending, 'user'), 'COOLER').design, undefined)
  const actual = get(viewerItems([row], entries, 'user'), 'COOLER')
  assert.equal(get(viewerItems([row], entries, 'pop'), 'COOLER').badge, '참고 외형')
  assert.equal(previewItem(actual, 'u12s').badge, '미리보기')
  assert.equal(actual.badge, '전용 외형')
  assert.equal(actual.design, 'ak400')
})

test('연결한 쿨러의 제조사 링크와 치수, CPU 접촉면을 확인하고 NR200 패널 밖의 타워를 분리한다', () => {
  const shell = linked(cases.nr200.canonicalId)
  for (const [key, cooler] of Object.entries(coolers)) {
    const source = desktop.find(product => product.canonicalId === cooler.canonicalId)!
    const { widthMm, heightMm, depthMm } = source.specification
    assert.equal(cooler.source, source.sourceUrl)
    assert.equal(cooler.size, `${widthMm} × ${heightMm} × ${depthMm} mm`)
    const { row, entries } = linked(cooler.canonicalId)
    const items = viewerItems([shell.row, part('CPU'), row], { ...entries, ...shell.entries }, 'user')
    const { root } = assembly.configure(items)
    const bounds = (name: string) => new Box3().setFromObject(root.getObjectByName(name)!)
    const model = bounds('COOLER')
    near(bounds('CPU').min.x, model.max.x)
    near(model.max.x - model.min.x, heightMm / 100)
    if (key === 'l9a') {
      assert.ok(bounds('CASE').containsBox(model))
      assert.equal(assemblyLimit(items), undefined)
    } else {
      assert.match(assemblyLimit(items) ?? '', /쿨러.*패널/)
      assert.equal(assemblyLimit(viewerItems([row], entries, 'user')), undefined)
    }
  }
})

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < .0001, actual + ' ≠ ' + expected)
}

for (const [key, board] of Object.entries({ pop: 'tuf', ap201: 'proRS', nr200: 'edge' })) {
  test(key + ' 조립 시 소켓·DIMM·M.2·PCIe 및 패널과 전원부가 케이스 기준에 맞는다', () => {
    const source = key as CaseKey
    const items = viewerItems([], {}, source)
    assert.equal(assemblyLimit(items), undefined)
    assert.equal(get(items, 'MOTHERBOARD').design, board)
    const { root, setAccessories } = assembly.configure(items)
    const bounds = (name: string) => new Box3().setFromObject(root.getObjectByName(name)!)
    const chassis = bounds('CASE').expandByScalar(.0001)
    for (const name of ['MOTHERBOARD', 'GPU', 'COOLER', 'CPU', 'RAM', 'PSU', 'STORAGE', 'Mounted power cables']) {
      assert.ok(chassis.containsBox(bounds(name)), name)
    }
    const layout = boardLayout[board as BoardKey]
    const shell = caseDimensions[source]
    const cpu = bounds('CPU')
    near(cpu.min.x, bounds('COOLER').max.x)
    near(cpu.getCenter(new Vector3()).y, shell.boardTop / 100 - layout.height / 2 + layout.socket[0])
    near(cpu.getCenter(new Vector3()).z, shell.boardRear / 100 + layout.depth / 2 + layout.socket[1])
    near(bounds('GPU').max.y, shell.boardTop / 100 - layout.height / 2 + layout.pcieY + .054)
    near(bounds('STORAGE').getCenter(new Vector3()).y, shell.boardTop / 100 - layout.height / 2 + layout.m2[0])
    assert.equal(bounds('COOLER').intersectsBox(bounds('RAM')), false)
    assert.equal(bounds('COOLER').intersectsBox(bounds('GPU')), false)
    assert.equal(bounds('GPU').intersectsBox(bounds('PSU')), false)
    const dimms = root.getObjectByName('RAM')!.children
    assert.equal(dimms.length, 2)
    dimms.forEach((module, i) => {
      const z = layout.dimms[key === 'nr200' ? i : i * 2 + 1]
      near(new Box3().setFromObject(module).getCenter(new Vector3()).z, shell.boardRear / 100 + layout.depth / 2 + z)
    })
    const visible = (name: string) => root.getObjectByName(name)!.visible
    assert.ok(!visible('RIG_SIDE_PANEL') && !visible('RIG_SLOT_1') && !visible('BOARD_M2_COVER'))
    setAccessories({ mode: 'assembled', focus: null, glass: true })
    assert.ok(visible('RIG_SIDE_PANEL') && visible('Mounted power cables'))
    setAccessories({ mode: 'exploded', focus: null, glass: true })
    assert.ok(!visible('RIG_SIDE_PANEL') && !visible('Mounted power cables') && visible('BOARD_M2_COVER') && visible('RIG_SLOT_1'))
    if (key === 'nr200') {
      const fan = root.getObjectByName('COOLER')!.getObjectByName('Rotor')!
      const motion = fanMotion(root)
      motion.tick(0)
      motion.tick(30)
      assert.ok(fan.rotation.x !== 0)
      assert.equal(get(items, 'PSU').design, undefined)
      assert.equal(get(items, 'PSU').name, 'SFX 파워')
      const psu = bounds('PSU').getSize(new Vector3())
      near(psu.x, .635)
      near(psu.y, 1)
      near(psu.z, 1.25)
    }
    let meshes = 0
    root.traverse(child => { if (child instanceof Mesh) meshes++ })
    assert.ok(meshes < 160, String(meshes))
    const resources = assembly.resources()
    assembly.configure(items)
    assert.deepEqual(assembly.resources().map(node => node.uuid), resources.map(node => node.uuid))
  })
}

test('일부 부품만 연결해도 조립되며 ITX 슬롯 수만큼만 표시하고 원래 수량을 보존한다', () => {
  const box = linked(cases.nr200.canonicalId)
  const board = linked(boards.edge.canonicalId)
  const entries = { ...box.entries, ...board.entries }
  const ram = { ...part('RAM'), quantity: 4 }
  for (const parts of [[box.row], [board.row], [box.row, board.row]]) {
    const items = viewerItems([...parts, ram, part('CPU'), part('GPU'), part('PSU'), part('COOLER')], entries, 'user')
    const result = assembly.configure(items)
    assert.equal(result.root.getObjectByName('RAM')?.children.length, 2)
    assert.match(get(items, 'RAM').note ?? '', /4개 중 2개/)
    assert.equal(ram.quantity, 4)
  }
})

test('전용 외형을 축소해 억지로 넣지 않고 지원하지 않는 장착 조합을 분리한다', () => {
  const mini = viewerItems([], {}, 'nr200')
  const atx = viewerItems([], {}, 'pop')
  const replace = (type: ViewPart) => mini.map(item => item.type === type ? get(atx, type) : item)
  assert.match(assemblyLimit(replace('MOTHERBOARD')) ?? '', /보드/)
  assert.match(assemblyLimit(replace('PSU')) ?? '', /파워/)
})

test('다른 케이스로 전환하면 기판 그림자가 이동하고 없는 파워 덮개에는 그림자를 남기지 않는다', () => {
  const shadows = contactShadows()
  const [board, shroud, rear] = shadows.root.children
  for (const key of ['pop', 'nr200', 'ap201'] as const) {
    const { groups } = assembly.configure(viewerItems([], {}, key))
    shadows.configure(groups, key)
    near(board.position.x, caseDimensions[key].boardX / 100 - .011)
    assert.equal(shroud.visible, key === 'pop')
    assert.equal(rear.visible, false)
  }
  shadows.configure(assembly.configure(viewerItems([], {}, 'ventus')).groups)
  near(board.position.x, .726)
  assert.ok(shroud.visible && rear.visible)
  shadows.dispose()
})
