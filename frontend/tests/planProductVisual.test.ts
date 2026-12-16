import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { catalogProductRender, productRenders, renderUrl } from '../src/features/catalog/productRenders.ts'
import { toPricedProduct } from '../src/features/planner/recommendationProducts.ts'
import { photoLicenses, productMedia } from '../src/features/planner/productMedia.ts'
import { productMediaCatalog } from '../src/features/planner/productMediaCatalog.ts'
import { productVisual } from '../src/features/planner/productVisual.ts'

test('등록된 자료를 실제 카탈로그 식별 정보·제조사 출처와 대조하고 사진과 출처 파일을 검증한다', () => {
  const root = new URL('../../', import.meta.url)
  const identities = JSON.parse(readFileSync(new URL('data/catalog-shared/all-catalog-identities-2026-10-10.json', root), 'utf8')).products
  const seed = new URL('backend/src/main/resources/catalog/seed/', root)
  const sources = readdirSync(seed).filter(name => name.startsWith('week2-')).flatMap(name =>
    JSON.parse(readFileSync(new URL(`${name}/manifest.json`, seed), 'utf8')).items)
  const photos = new URL('../public/planner-products/photos/', import.meta.url)
  const renders = new URL('../public/planner-products/renders/', import.meta.url)
  const rendered = new Set<string>()
  const credits = readFileSync(new URL('NOTICE.txt', photos), 'utf8').replaceAll('\r\n', '\n').split('\n\n')
  const ids = new Set<string>()
  const files = new Set<string>()
  const kinds = new Set<string>()
  for (const entry of productMediaCatalog) {
    const { canonicalId, kind, manufacturer, modelName, partNumber, manufacturerUrl, photo } = entry
    assert.ok(!ids.has(canonicalId), modelName)
    ids.add(canonicalId)
    const ref = identities.find(({ identity }) => identity.canonicalId === canonicalId)
    assert.deepEqual([kind, manufacturer, modelName, partNumber],
      [ref.identity.type, ref.identity.manufacturer, ref.identity.modelName, ref.identity.partNumber])
    const source = sources.find(item => item.externalId === ref.sourceIdentity.externalId)
    assert.ok(source.manufacturerSources.some(item => item.url === manufacturerUrl), modelName)
    assert.equal(new URL(manufacturerUrl).protocol, 'https:')
    if (entry.render) {
      const product = { ...ref.identity, id: 'local', currentPrice: { amountKrw: 356000 } }
      const detail = { product, specification: source.specification, attributions: [] }
      assert.equal(photo, undefined)
      assert.equal(catalogProductRender(product, source.specification), entry)
      assert.equal(productMedia(kind, toPricedProduct(detail)!), entry)
      assert.match(entry.render, /^[a-z0-9-]+\.webp$/)
      assert.equal(renderUrl(entry), '/planner-products/renders/' + entry.render)
      assert.ok(!rendered.has(entry.render))
      rendered.add(entry.render)
      const bytes = readFileSync(new URL(entry.render, renders))
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
      assert.ok(bytes.length <= 250_000, entry.render)
    }
    if (!photo) continue
    kinds.add(kind)
    assert.match(photo.file, /^[a-z0-9-]+\.webp$/)
    assert.ok(!files.has(photo.file))
    files.add(photo.file)
    assert.equal(new URL(photo.source).origin, 'https://commons.wikimedia.org')
    const credit = credits.find(block => block.startsWith(photo.file + '\n'))
    for (const value of [photo.author, photo.source, photoLicenses[photo.license], photo.changes]) {
      assert.ok(value && credit?.includes(value), photo.file)
    }
    const bytes = readFileSync(new URL(photo.file, photos))
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
    assert.ok(bytes.length <= 250_000, photo.file)
  }
  assert.deepEqual(kinds, new Set(['CPU', 'GPU']))
  assert.deepEqual(ids, new Set(identities.map(({ identity }) => identity)
    .filter(item => ['CPU', 'GPU'].includes(item.type) && item.role !== 'INSTALLED_PC_REFERENCE' &&
      item.identityKind !== 'MODEL_REFERENCE')
    .map(item => item.canonicalId).concat(productRenders.filter(item => item.kind === 'RAM').map(item => item.canonicalId))))
  assert.deepEqual(new Set(readdirSync(renders)), rendered)
  for (const key of ['i7-12700f', 'gtx-1660-super', 'kingston-beast-16', 'arc-b580', 'rtx-3080', 'rx-7900-xt',
    'rx-9070', 'ripjaws-v-32', 'arc-a580', 'rtx-5060', 'rx-7600']) assert.ok(rendered.has(key + '.webp'), key)
  assert.deepEqual(new Set(readdirSync(photos)), new Set([...files, 'NOTICE.txt']))
})

test('시연 제품과 같은 이름이어도 제원·목록·품번이 충돌하면 전용 이미지를 생략한다', () => {
  const kit = productRenders.find(item => item.render === 'ripjaws-v-32.webp')!
  const spec = { moduleCount: 2, moduleCapacityBytes: 16 * 1024 ** 3, memoryType: 'DDR4' }
  const product = { ...kit, id: 'ram', type: 'RAM' as const, active: true, verificationStatus: 'PARTIAL' as const,
    currentPrice: null, referencePrice: { amountKrw: null, status: 'UNCONFIRMED' as const, updatedAt: '' },
    createdAt: '', updatedAt: '' }
  assert.equal(catalogProductRender(product, spec), kit)
  for (const change of [{ id: 'different' }, { canonicalId: 'other' }, { partNumber: null },
    { role: 'INSTALLED_PC_REFERENCE' as const }, { identityKind: 'MODEL_REFERENCE' as const }]) {
    assert.equal(catalogProductRender(product, spec, { ...product, ...change }), undefined)
  }
  const priced = { name: kit.manufacturer + ' ' + kit.modelName, catalogIdentity: kit, id: 'ram', priceKrw: 356000 }
  for (const specification of [{}, { ...spec, moduleCount: 1, moduleCapacityBytes: spec.moduleCapacityBytes * 2 },
    { ...spec, moduleCapacityBytes: 8 * 1024 ** 3 }, { ...spec, memoryType: 'DDR5' }, { ...spec, dataRateMts: 3600 }]) {
    assert.equal(catalogProductRender(product, specification), undefined)
    assert.equal(productMedia('RAM', { ...priced, specification }), undefined)
  }
  const rx = productRenders.find(item => item.render === 'rx-9070.webp')!
  const gpu = { ...priced, catalogIdentity: rx, name: rx.manufacturer + ' ' + rx.modelName }
  assert.equal(productMedia('GPU', gpu)?.render, 'rx-9070.webp')
  assert.equal(productMedia('GPU', { ...gpu, specification: { chipset: 'Radeon RX 9070 XT' } }), undefined)
  assert.equal(productMedia('GPU', { ...gpu, specification: { vramBytes: 8 * 1024 ** 3 } }), undefined)
  const cpu = productRenders.find(item => item.render === 'i7-12700f.webp')!
  assert.equal(productMedia('CPU', { ...priced, catalogIdentity: cpu, name: 'Intel Core i7-12700KF' }), undefined)
})

test('고유 코드와 제조사·전체 모델명·품번·부품 종류를 모두 대조하며 이름이나 DB id로 추측하지 않는다', () => {
  const row = productMediaCatalog.find(p => p.modelName === 'PULSE Radeon RX 9070 XT 16GB')!
  const { manufacturer, modelName, partNumber, canonicalId } = row
  const catalogIdentity = { manufacturer, modelName, partNumber, canonicalId }
  const item = { name: manufacturer + ' ' + modelName, priceKrw: 1, id: 'local-1', catalogIdentity }
  assert.equal(productMedia('GPU', { ...item, id: 'local-2' })?.photo?.file, 'sapphire-pulse-radeon-rx-9070-xt-16gb.webp')
  for (const change of [{ canonicalId: 'unknown' }, { manufacturer: 'MSI' }, { partNumber: null },
    { partNumber: '11349-03-20G' }, { modelName: 'PULSE Radeon RX 9070 16GB' }]) {
    assert.equal(productMedia('GPU', { ...item, catalogIdentity: { ...catalogIdentity, ...change } }), undefined)
  }
  assert.equal(productMedia('CPU', item), undefined)
  assert.equal(productMedia('GPU', { ...item, id: canonicalId, catalogIdentity: undefined }), undefined)
  assert.equal(productMedia('GPU', { ...item, name: item.name + ' OC' }), undefined)
  assert.equal(productMedia('GPU', { ...item, referenceOnly: true }), undefined)
  const noPart = productMediaCatalog.find(p => p.modelName === 'Core i7-12700K')!
  const cpu = { ...item, name: 'Intel Core i7-12700K', catalogIdentity: noPart }
  assert.ok(productMedia('CPU', cpu)?.photo)
  assert.equal(productMedia('CPU', { ...cpu, catalogIdentity: { ...noPart, partNumber: 'NEW' } }), undefined)
  const files = ['Core i9-14900K', 'Core i9-14900KF'].map(modelName => {
    const entry = productMediaCatalog.find(p => p.modelName === modelName)!
    return productMedia('CPU', { ...cpu, name: 'Intel ' + modelName, catalogIdentity: entry })?.photo?.file
  })
  assert.deepEqual(files, ['intel-core-i9-14900k.webp', 'intel-core-i9-14900kf.webp'])
})

test('그래픽카드 제조사와 시리즈가 일치할 때만 시리즈 참고 외형을 쓴다', () => {
  const pulse = productVisual('GPU', 'Sapphire PULSE Radeon RX 7600 8GB')
  const ventus = productVisual('GPU', 'MSI GeForce RTX 3060 VENTUS 2X 8G OC')
  assert.equal(pulse.label, 'PULSE 시리즈')
  assert.equal(pulse.frames?.length, 16)
  assert.equal(new Set(pulse.frames).size, 16)
  assert.equal(ventus.label, 'VENTUS 시리즈')
  assert.equal(ventus.frames, undefined)
  for (const name of ['Intel Arc B580', 'MSI Radeon RX 7600', 'SAPPHIRE PULSEPLUS', 'Other VENTUS']) {
    const generic = productVisual('GPU', name)
    assert.equal(generic.label, '그래픽카드')
    assert.equal(generic.frames, undefined)
  }
  assert.equal(productVisual('CPU', 'SAPPHIRE PULSE').label, 'CPU')
  assert.equal(productVisual('RAM', 'MSI VENTUS').label, '메모리')
})

test('부품별 앞뒤 참고 외형과 회전 프레임을 모두 로컬 이미지로 제공한다', () => {
  const visuals = [productVisual('GPU', 'SAPPHIRE PULSE Radeon RX 7700 XT 12GB'),
    productVisual('GPU', 'MSI GeForce RTX 5060 8G VENTUS 2X OC'), productVisual('GPU', 'Intel Arc B580'),
    productVisual('CPU', 'Ryzen 5'), productVisual('RAM', 'DDR5')]
  const assets = visuals.flatMap(visual => [visual.front, visual.back, ...(visual.frames ?? [])])
  assert.equal(new Set(assets).size, assets.length)
  for (const path of assets) {
    assert.match(path, /^\/planner-products\/[\w-]+\.webp$/)
    const file = readFileSync(new URL(`../public${path}`, import.meta.url))
    assert.equal(file.toString('ascii', 8, 12), 'WEBP')
  }
})
