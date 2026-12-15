import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, NoColorSpace,
  PlaneGeometry, RepeatWrapping, Texture, type Object3D,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createFinishes } from '../src/features/pc-viewer/finishes.ts'
import { createBoardModel } from '../src/features/pc-viewer/boardModels.ts'
import { createCaseModel } from '../src/features/pc-viewer/caseModels.ts'
import { createCoolerModel } from '../src/features/pc-viewer/coolerModels.ts'
import { createGraphicsCard } from '../src/features/pc-viewer/graphicsCards.ts'
import { createDrive, createPowerSupply } from '../src/features/pc-viewer/productModels.ts'

test('배포 GLB와 전용 제품의 공통 표면결을 공유하고 라벨, 유리, LED 및 케이블 피복은 보존한다', async () => {
  const bytes = readFileSync(new URL('../public/pc-viewer/assembly-v1.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')
  const { apply } = createFinishes()
  scene.add(createDrive(), createPowerSupply(), createGraphicsCard('pulse'))
  apply(scene)
  const maps = new Map<string, Texture | null>()
  scene.traverse(mesh => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return
    const material = mesh.material
    maps.set(material.name, material.bumpMap)
    if (!material.bumpMap) return
    assert.equal(material.bumpMap, material.roughnessMap)
    assert.ok(material.bumpMap instanceof DataTexture)
    assert.ok(mesh.geometry.getAttribute('uv1').array.every(Number.isFinite))
    assert.ok(material.bumpScale < .1)
  })
  for (const name of ['Light smoked side glass', 'Ice-blue fan diffuser', 'Braided cable rubber', 'NVMe label', 'Power rating']) {
    assert.equal(maps.get(name), null, name)
  }
  const families = ['Machined silver', 'Powder-coated steel', 'Dark technical polymer', 'PCB']
  assert.equal(new Set(families.map(name => maps.get(name))).size, 4)
  for (const name of families) assert.ok(maps.get(name), name)
  assert.equal(maps.get('Brushed metal'), maps.get('Machined silver'))
  assert.equal(maps.get('GPU pulse silver'), maps.get('Machined silver'))
  assert.equal(maps.get('GPU pulse shroud'), maps.get('Dark technical polymer'))
  assert.equal(maps.get('PCB'), maps.get('Dark green-black PCB soldermask'))
})

test('32 mm마다 반복되는 결은 같은 재질의 다른 기하에 투영되고 복제·재적용 시 변하지 않는다', () => {
  const metal = new MeshStandardMaterial({ metalness: .8, roughness: .35 })
  const mesh = new Mesh(new PlaneGeometry(.32, .64), metal)
  const original = mesh.geometry.getAttribute('uv')
  const printed = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ metalness: .8, map: new Texture() }))
  const { apply } = createFinishes()
  apply(mesh)
  const uv = mesh.geometry.getAttribute('uv1')
  assert.ok(Math.abs(uv.getX(1) - uv.getX(0) - 1) < .00001)
  assert.ok(Math.abs(uv.getY(0) - uv.getY(2) - 2) < .00001)
  assert.equal(original, mesh.geometry.getAttribute('uv'))
  const other = new Mesh(new PlaneGeometry(), metal)
  const version = metal.version
  apply(new Group().add(mesh.clone(), other, printed))
  assert.equal(metal.version, version)
  assert.equal(mesh.geometry.getAttribute('uv1'), uv)
  assert.ok(other.geometry.hasAttribute('uv1'))
  assert.equal(printed.material.bumpMap, null)
  assert.ok(!printed.geometry.hasAttribute('uv1'))
})

test('창마다 독립적으로 생성한 금속 결은 같은 데이터와 밉맵 설정을 갖는다', () => {
  function sample() {
    const mesh = new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ metalness: .8 }))
    createFinishes().apply(mesh)
    const map = mesh.material.bumpMap
    assert.ok(map instanceof DataTexture)
    return map
  }
  const a = sample(), b = sample()
  assert.notEqual(a, b)
  assert.deepEqual(a.image.data, b.image.data)
  assert.equal(a.generateMipmaps, true)
  assert.equal(a.minFilter, LinearMipmapLinearFilter)
  assert.equal(a.magFilter, LinearFilter)
  assert.equal(a.anisotropy, 4)
  assert.equal(a.colorSpace, NoColorSpace)
  assert.equal(a.wrapS, RepeatWrapping)
  assert.equal(a.channel, 1)
  // 헤어라인은 가로 방향 변화가 작고, 평균 거칠기에서 크게 벗어나지 않는다.
  const { data, width } = a.image
  assert.ok(data instanceof Uint8Array)
  let along = 0, across = 0, longer = 0, edge = 0, roughness = 0
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const index = 2 * (y * width + x)
    const next = 2 * (y * width + (x + 1) % width)
    const delta = Math.abs(data[index] - data[next])
    along += delta
    if (x === width - 1) edge += delta
    across += Math.abs(data[index] - data[2 * (((y + 1) % width) * width + x)])
    longer += Math.abs(data[index] - data[2 * (y * width + (x + 16) % width)])
    roughness += data[index + 1]
    assert.ok(Math.abs(data[index + 1] - 234) <= 20)
  }
  assert.ok(along > 0 && along < across / 2)
  assert.ok(longer > along * 2, '결을 따라 2 mm 떨어진 곳에서는 가까운 표본보다 차이가 커진다')
  assert.ok(edge * width < along * 1.5, '타일 경계에서 결이 끊기지 않는다')
  assert.ok(Math.abs(roughness / (width * width) - 234) < 1, '거친 밉맵도 원래의 평균 반사 폭을 유지한다')
})

function surface(root: Object3D, name: string): MeshStandardMaterial {
  let found: MeshStandardMaterial | undefined
  root.traverse(child => {
    if (child instanceof Mesh && child.material instanceof MeshStandardMaterial && child.material.name === name) {
      found = child.material
    }
  })
  assert.ok(found, name)
  return found
}

test('가공 은색, 흑색 방열판과 니켈 파이프는 결을 공유하되 반사 폭을 다르게 유지한다', () => {
  const light = createBoardModel('proRS'), dark = createBoardModel('b860m')
  const root = new Group().add(light, dark, createCoolerModel('u12s'), createGraphicsCard('ventus'))
  const silver = surface(light, 'Motherboard machined heatsinks')
  const graphite = surface(dark, 'Motherboard machined heatsinks')
  const nickel = surface(root, 'Nickel heatpipes')
  const fins = surface(root, 'Aluminium fins')
  const hub = surface(root, 'GPU ventus silver')
  const original = [nickel.metalness, nickel.roughness]
  const { apply } = createFinishes()
  apply(root)
  assert.ok(nickel.bumpMap)
  for (const metal of [silver, graphite, fins, hub]) {
    assert.equal(metal.bumpMap, nickel.bumpMap)
    assert.ok(metal.bumpScale > nickel.bumpScale)
  }
  assert.equal(nickel.metalness, original[0])
  assert.ok(Math.abs(nickel.roughness * 234 / 255 - original[1]) < .0001)
  assert.ok(nickel.roughness < silver.roughness && silver.roughness < graphite.roughness)
  assert.ok(silver.metalness > graphite.metalness && silver.metalness >= .7)
  assert.ok(hub.metalness >= .7 && hub.roughness < fins.roughness)
  const snapshot = [hub.version, hub.roughness, hub.metalness, hub.bumpScale]
  apply(root.clone())
  assert.deepEqual([hub.version, hub.roughness, hub.metalness, hub.bumpScale], snapshot)
})

test('무광 팬과 플라스틱은 도장면과 구별하고 별도 금속성 맵과 인쇄는 보존한다', () => {
  const root = new Group().add(createCaseModel('pop'), createBoardModel('edge'))
  const rotor = surface(root, 'Matte black rotor')
  const housing = surface(root, 'Motherboard matte polymer')
  const paint = surface(root, 'Powder coated chassis')
  const ink = surface(root, 'Motherboard silkscreen')
  const custom = new MeshStandardMaterial({ name: 'Brushed metal', metalnessMap: new Texture(), metalness: .55 })
  root.add(new Mesh(new PlaneGeometry(), custom))
  const initial = [paint.metalness, paint.roughness]
  createFinishes().apply(root)
  assert.ok(rotor.bumpMap && paint.bumpMap)
  assert.equal(rotor.bumpMap, housing.bumpMap)
  assert.notEqual(rotor.bumpMap, paint.bumpMap)
  assert.ok(rotor.metalness < .1 && housing.metalness < .1)
  assert.equal(paint.metalness, initial[0])
  assert.ok(Math.abs(paint.roughness * 234 / 255 - initial[1]) < .0001)
  assert.equal(ink.bumpMap, null)
  assert.equal(custom.bumpMap, null)
  assert.equal(custom.metalness, .55)
})
