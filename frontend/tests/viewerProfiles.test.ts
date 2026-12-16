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
import { components, type ComponentKey } from '../src/features/pc-viewer/componentDesigns.ts'
import { gpuProfiles, isGpuKey } from '../src/features/pc-viewer/gpuProfiles.ts'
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

function linkedProB760() {
  const { row, entries } = linked(boards.proB760.canonicalId)
  const entry = entries[row.catalogProductId!]!
  assert.ok(entry.status === 'done')
  const seed = read('backend/src/main/resources/catalog/seed/week2-expand300/manifest.json').items
    .find((item: { externalId: string }) => item.externalId === '395770a4-6600-4987-ae26-8fad86f5b553')
  assert.equal(seed.manufacturerSources[0].url, boards.proB760.source)
  assert.equal(seed.product.modelName, entry.detail.product.modelName)
  entry.detail.specification = seed.specification
  return { row, entries, detail: entry.detail }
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

test('PRO B760M-P DDR4는 상품과 제원을 대조하고 구분되지 않는 모델이나 DDR5 변형을 거부한다', () => {
  const { row, entries, detail } = linkedProB760()
  const select = (input = row, lookup: Record<string, DetailEntry> = entries) =>
    get(viewerItems([input], lookup, 'user'), 'MOTHERBOARD')
  const selected = select({ ...row, recognitionLevel: null, catalogModelId: null })
  assert.equal(selected.design, 'proB760')
  assert.equal(selected.badge, '모델 참고')
  assert.equal(selected.name, 'MSI PRO B760M-P DDR4')
  assert.equal(select({ ...row, catalogModelId: 'other' }).design, undefined)
  assert.equal(select(row, {}).design, undefined)
  assert.equal(select(row, { [row.catalogProductId!]: { status: 'error', message: '오류' } }).design, undefined)
  const original = detail.product
  for (const change of [{ modelName: 'PRO B760M-P' }, { identityKind: 'PHYSICAL_VARIANT' as const },
    { identityKind: 'MODEL_REFERENCE' as const }, { role: 'INSTALLED_PC_REFERENCE' as const }, { modelId: 'other' }]) {
    detail.product = { ...original, ...change }
    assert.equal(select().design, undefined)
  }
  detail.product = original
  for (const recognitionLevel of ['MODEL', 'PHYSICAL_VARIANT', 'SPEC_GROUP'] as const) {
    assert.equal(select({ ...row, recognitionLevel }).design, undefined)
  }
  const spec = detail.specification
  for (const [field, value] of Object.entries({ socketCode: 'LGA1851', chipset: 'B660', memoryType: 'DDR5',
    memoryFormFactor: 'SO_DIMM', memorySlotCount: 2, formFactor: 'ATX', maxMemoryBytes: 64 * 1024 ** 3, supportsEcc: true })) {
    assert.equal(select({ ...row, specs: { [field]: value } }).design, undefined, field)
    detail.specification = { ...spec, [field]: value }
    assert.equal(select().design, undefined, field)
    detail.specification = spec
  }
})

test('미연결 PRO B760M-P DDR4는 단독 미리보기로만 표시하고 연결된 보드는 NR200에서 분리한다', () => {
  const input = { ...part('MOTHERBOARD'), displayName: boards.proB760.name }
  const item = get(viewerItems([input], {}, 'user'), 'MOTHERBOARD')
  const preview = previewItem(item, 'proB760')
  assert.equal(preview.design, 'proB760')
  assert.equal(preview.badge, '미리보기')
  assert.equal(item.design, undefined)
  const board = linkedProB760()
  for (const key of ['nr200', 'ap201'] as const) {
    const chassis = linked(cases[key].canonicalId)
    const items = viewerItems([board.row, chassis.row], { ...board.entries, ...chassis.entries }, 'user')
    if (key === 'nr200') assert.match(assemblyLimit(items) ?? '', /보드.*분해/)
    else assert.equal(assemblyLimit(items), undefined)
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

function component(key: ComponentKey) {
  const { row, entries } = linked(components[key].canonicalId)
  const entry = entries[row.catalogProductId!]!
  assert.ok(entry.status === 'done')
  if (row.type === 'RAM') {
    const capacity = (key === 'beast16' ? 8 : 16) * 1024 ** 3
    row.specs.capacityBytes = capacity
    row.quantity = 2
    entry.detail.specification = { moduleCount: 2, moduleCapacityBytes: capacity, memoryType: 'DDR4', dataRateMts: 3200 }
  }
  return { row, entries, detail: entry.detail }
}

test('시연 제품은 실제 카탈로그에서 연결하고 동명·다른 품번·참고용 모델은 공통 외형을 유지한다', () => {
  for (const key of Object.keys(components) as ComponentKey[]) {
    const { row, entries, detail } = component(key)
    const current = () => get(viewerItems([row], entries, 'user'), row.type as ViewPart)
    assert.equal(current().design, key)
    assert.equal(current().badge, key === 'ventus' || key === 'pulse' ? '전용 외형' : '모델 참고')
    assert.equal(current().product?.source, components[key].source)
    const original = detail.product
    for (const change of [{ manufacturer: 'other' }, { id: 'stale' }, { modelName: original.modelName + ' XT' },
      { canonicalId: null }, { partNumber: 'other' }, { identityKind: 'MODEL_REFERENCE' as const },
      { role: 'INSTALLED_PC_REFERENCE' as const }]) {
      detail.product = { ...original, ...change }
      assert.equal(current().design, undefined, key)
    }
    detail.product = original
    if (row.type === 'GPU') {
      row.specs.vramBytes = 2 * 1024 ** 3
      assert.equal(current().design, undefined)
    }
    if (row.type === 'CPU') {
      detail.specification.socketCode = 'AM5'
      assert.equal(current().design, undefined)
    }
  }
})

test('메모리의 설치 장수와 키트 판매 단위를 분리하고, 혼합 입력에는 한 제품의 방열판을 씌우지 않는다', () => {
  const { row, entries, detail } = component('beast16')
  const scene = (parts: PartInput[]) => get(viewerItems(parts, entries, 'user'), 'RAM')
  const one = { ...row, quantity: 1 }
  assert.equal(scene([one]).count, 1)
  assert.equal(scene([one, one]).design, 'beast16')
  assert.equal(scene([one, { ...one, catalogProductId: 'other' }]).design, undefined)
  assert.equal(scene([one, { ...one, specs: { capacityBytes: 16 * 1024 ** 3 } }]).design, undefined)
  assert.equal(scene([{ ...one, quantity: 0 }]).design, undefined)
  const saved = scene([one])
  const preview = previewItem(saved, 'ripjaws32')
  assert.equal(preview.count, 2)
  assert.equal(preview.badge, '미리보기')
  assert.equal(saved.count, 1)
  assert.equal(saved.design, 'beast16')
  detail.specification.moduleCount = 1
  assert.equal(scene([row]).design, undefined)
})

test('시연 PC의 PRO B760M-P DDR4에 CPU·A2/B2·M.2·PCIe를 맞추고 비교 후 장착 위치와 배선을 복원한다', () => {
  const pc = [linked(cases.pop.canonicalId), linkedProB760(), component('core12700f'),
    component('beast16'), component('ventus1660'), linked('3439a6e8-ac3e-36ee-b8a6-541c2fc9e234'),
    linked('b398c8d7-2959-398b-90ac-136b4d00ee1c')]
  const parts = pc.map(item => item.row)
  const entries = Object.assign({}, ...pc.map(item => item.entries))
  const saved = structuredClone(parts)
  const items = viewerItems(parts, entries, 'user')
  assert.deepEqual(Object.fromEntries(items.map(item => [item.type, item.design])), {
    CASE: 'pop', MOTHERBOARD: 'proB760', CPU: 'core12700f', RAM: 'beast16', GPU: 'ventus1660', STORAGE: 'pro', PSU: 'mag',
  })
  assert.equal(assemblyLimit(items), undefined)
  const original = assembly.configure(items)
  original.root.updateMatrixWorld(true)
  const bounds = (name: string) => new Box3().setFromObject(original.root.getObjectByName(name)!)
  const chassis = bounds('CASE')
  for (const name of ['MOTHERBOARD', 'CPU', 'RAM', 'STORAGE', 'PSU', 'Mounted power cables']) {
    assert.ok(chassis.containsBox(bounds(name)), name)
  }
  const layout = boardLayout.proB760
  const { boardX, boardTop, boardRear } = caseDimensions.pop
  const midZ = boardRear / 100 + layout.depth / 2
  const cpu = bounds('CPU')
  near(cpu.min.x, boardX / 100 - .115)
  near(cpu.getSize(new Vector3()).y, .45)
  near(cpu.getCenter(new Vector3()).y, (boardTop - 82.2) / 100)
  near(cpu.getCenter(new Vector3()).z, midZ + layout.socket[1])
  near(bounds('GPU').max.y, (boardTop - 162.3) / 100 + .054)
  const ssd = bounds('STORAGE').getCenter(new Vector3())
  near(ssd.y, boardTop / 100 - layout.height / 2 + layout.m2[0])
  near(ssd.z, midZ + layout.m2[1])
  const cover = original.root.getObjectByName('BOARD_M2_COVER')!
  const cap = original.root.getObjectByName('BOARD_SOCKET_CAP')!
  const io = original.root.getObjectByName('PRO B760M-P I/O shield')!
  assert.equal(io.visible, true)
  assert.equal(cap.visible, false)
  assert.equal(cover.visible, false)
  original.setAccessories({ mode: 'assembled', focus: 'MOTHERBOARD', glass: false })
  assert.equal(cover.visible, true)
  assert.equal(cap.visible, true)
  assert.equal(io.visible, false)
  original.setAccessories({ mode: 'assembled', focus: null, glass: false })
  assert.equal(cover.visible, false)
  assert.equal(cap.visible, false)
  const bare = assembly.configure(items.filter(item => item.type !== 'CPU' && item.type !== 'STORAGE'))
  assert.ok(bare.root.getObjectByName('BOARD_SOCKET_CAP')?.visible)
  assert.ok(bare.root.getObjectByName('BOARD_M2_COVER')?.visible)
  const generic = assembly.configure(items.map(item => item.type === 'CASE' ? { ...item, design: undefined } : item))
  assert.equal(generic.root.getObjectByName('REAR_IO')?.visible, false)
  assert.ok(generic.root.getObjectByName('PRO B760M-P I/O shield')?.visible)
  const dimms = original.root.getObjectByName('RAM')!.children
  assert.equal(dimms.length, 2)
  const memory = dimms.map(dimm => new Box3().setFromObject(dimm))
  assert.ok(!memory[0].intersectsBox(memory[1]))
  near(memory[0].getSize(new Vector3()).x, .34)
  near(memory[0].getCenter(new Vector3()).z, midZ + layout.dimms[1])
  near(memory[1].getCenter(new Vector3()).z, midZ + layout.dimms[3])
  for (const key of Object.keys(gpuProfiles)) {
    assert.ok(isGpuKey(key))
    const compare = items.map(item => item.type === 'GPU' ? previewItem(item, key) : item)
    const { root, setAccessories } = assembly.configure(compare)
    const gpu = new Box3().setFromObject(root.getObjectByName('GPU')!)
    assert.ok(chassis.containsBox(gpu), key)
    // PCIe 금색 접점만 뽑아서 전원 단자와 후면 영상 출력의 금색 부분을 제외한다.
    root.updateMatrixWorld(true)
    const contacts = root.getObjectByName(key + '-gold') as Mesh
    const pads = new Box3()
    const position = contacts.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const v = new Vector3().fromBufferAttribute(position, i).applyMatrix4(contacts.matrixWorld)
      if (v.x > (boardX - 12) / 100) pads.expandByPoint(v)
    }
    assert.ok(!pads.isEmpty() && pads.min.z > (boardRear + 42) / 100 && pads.max.z < (boardRear + 130) / 100)
    near(pads.getCenter(new Vector3()).y, (boardTop - 162.3) / 100)
    near(gpu.getSize(new Vector3()).z, gpuProfiles[key].length / 100)
    const cables = root.getObjectByName('Mounted power cables')!
    assert.equal(cables.children[0].userData.runs.filter((run: {type: string}) => run.type === 'GPU').length,
      gpuProfiles[key].powerCount)
    setAccessories({ mode: 'exploded', focus: null, glass: false })
    assert.equal(cables.visible, false)
    setAccessories({ mode: 'assembled', focus: null, glass: false })
    assert.equal(cables.visible, true)
  }
  const restored = assembly.configure(viewerItems(parts, entries, 'user'))
  assert.deepEqual(parts, saved)
  assert.ok(restored.root.getObjectByName('ventus1660'))
  assert.equal(restored.root.getObjectByName('BOARD_M2_COVER')?.visible, false)
  assert.ok(new Box3().setFromObject(restored.root.getObjectByName('GPU')!).equals(bounds('GPU')))
  assert.equal(restored.root.getObjectByName('pulse9070'), undefined)
})

test('공통 GLB에서도 실물 크기의 CPU·RAM을 배치하고 카드 교체 시 뒷판 단자와 전원선이 따라간다', () => {
  const pc = [component('core12700f'), component('ripjaws32'), component('pulse9070'),
    linked('b398c8d7-2959-398b-90ac-136b4d00ee1c')]
  const parts = pc.map(item => item.row)
  const entries = Object.assign({}, ...pc.map(item => item.entries))
  const { root, setAccessories } = assembly.configure(viewerItems(parts, entries, 'user'))
  assert.ok(root.getObjectByName('REAR_DUAL_HDMI')!.visible)
  assert.equal(root.getObjectByName('REAR_GPU')!.visible, false)
  assert.ok(root.getObjectByName('CABLE_GPU_8PIN'))
  near(new Box3().setFromObject(root.getObjectByName('CPU')!).max.x, .7055)
  const ram = root.getObjectByName('RAM')!
  assert.equal(ram.children.length, 2)
  near(new Box3().setFromObject(ram).getSize(new Vector3()).x, .42)
  setAccessories({ mode: 'assembled', focus: 'GPU', glass: false })
  assert.equal(root.getObjectByName('REAR_DUAL_HDMI')!.visible, false)
})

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
