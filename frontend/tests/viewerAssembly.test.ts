import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { Box2, Box3, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector2, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { PartInput } from '../src/features/pc-scan/types.ts'
import { createAssembly, pose } from '../src/features/pc-viewer/assembly.ts'
import { framing, orbitBetween, viewDirection } from '../src/features/pc-viewer/camera.ts'
import { fanMotion } from '../src/features/pc-viewer/fans.ts'
import { contactShadows } from '../src/features/pc-viewer/contactShadows.ts'
import { showFanControl, viewerItems, type ViewPart, type ViewState } from '../src/features/pc-viewer/viewerModel.ts'

// 실제 배포 파일을 브라우저와 같은 로더로 읽는다. WebGL 컨텍스트는 필요하지 않다.
const bytes = readFileSync(new URL('../public/pc-viewer/assembly-v2.glb', import.meta.url))
const asset = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')
const assembled: ViewState = { mode: 'assembled', focus: null, glass: true }
const exploded: ViewState = { ...assembled, mode: 'exploded' }
const part = (type: ViewPart, quantity = 1): PartInput => ({
  type, displayName: type, quantity, source: 'MANUAL', rawName: null, specs: {},
  catalogProductId: null, matchStatus: 'UNMATCHED',
})
const all = viewerItems([part('CASE'), part('MOTHERBOARD'), part('CPU'), part('COOLER'), part('RAM', 2),
  part('GPU'), part('PSU'), part('STORAGE')], {}, 'user')

function near(actual: Vector3, x: number, y: number, z: number) {
  assert.ok(actual.distanceTo(new Vector3(x, y, z)) < .0001, `${actual.toArray()} ≠ ${[x, y, z]}`)
}

test('팬 시연은 실제 축을 따라 회전하고 일시 정지와 탭 복귀 시 누적 시간을 버린다', () => {
  const { root } = createAssembly(asset.scene.clone()).configure(viewerItems([], {}, 'ventus'))
  const blades: Mesh[] = []
  root.traverse(node => {
    if (node instanceof Mesh && node.userData.fanAxis) {
      node.castShadow = true
      blades.push(node)
    }
  })
  assert.equal(blades.length, 5)
  const motion = fanMotion(root)
  const gpu = root.getObjectByName('ventus-fan-1')!
  const hub = gpu.position.clone()
  motion.setRunning(true)
  motion.tick(500)
  motion.tick(525)
  assert.ok(gpu.rotation.y < 0 && gpu.position.equals(hub))
  assert.ok(blades.every(mesh => mesh.rotation.z > 0 && !mesh.castShadow))
  const saved = gpu.rotation.y
  motion.pause()
  motion.tick(120_000)
  assert.equal(gpu.rotation.y, saved)
  motion.setRunning(false)
  assert.ok(blades.every(mesh => mesh.castShadow))
  assert.equal(showFanControl(assembled, true), true)
  assert.equal(showFanControl(exploded, true), false)
  assert.equal(showFanControl({ ...assembled, focus: 'GPU' }, false), false)
  assert.equal(showFanControl({ ...assembled, focus: 'GPU' }, true), true)
  assert.equal(showFanControl({ ...assembled, focus: 'CPU' }, true), false)
})

test('조립된 제품과 일치하는 후면 포트만 켜고 분해 시 섀시의 보호망은 유지한다', () => {
  const assembly = createAssembly(asset.scene.clone())
  for (const design of ['ventus', 'pulse'] as const) {
    const { root, setAccessories } = assembly.configure(viewerItems([], {}, design))
    const visible = (name: string) => root.getObjectByName('REAR_' + name)!.visible
    assert.equal(visible('VENTUS'), design === 'ventus')
    assert.equal(visible('PULSE'), design === 'pulse')
    assert.ok(visible('PSU') && visible('IO') && !visible('GPU'))
    setAccessories(exploded)
    assert.ok(visible('FRAME') && !visible('IO') && !visible('PSU') && !visible(design.toUpperCase()))
  }
  const partial = assembly.configure(viewerItems([part('CPU')], {}, 'user'))
  for (const type of ['PSU', 'GPU', 'VENTUS', 'PULSE']) assert.equal(partial.root.getObjectByName('REAR_' + type)!.visible, false)
})

test('부품을 빼거나 길이가 다른 그래픽카드로 바꾸면 접촉 음영 범위를 다시 정한다', () => {
  const assembly = createAssembly(asset.scene.clone())
  const contacts = contactShadows()
  const board = contacts.root.children[0]
  assert.ok(board instanceof Mesh)
  const { gpu, ram, cooler } = board.material.uniforms
  contacts.configure(assembly.configure(viewerItems([], {}, 'ventus')).groups)
  const end = gpu.value.y
  assert.ok(ram.value && cooler.value && gpu.value.w)
  contacts.configure(assembly.configure(viewerItems([], {}, 'pulse')).groups)
  assert.ok(gpu.value.y > end)
  contacts.configure(assembly.configure(viewerItems([part('CPU')], {}, 'user')).groups)
  assert.ok(!ram.value && !cooler.value && !gpu.value.w)
  contacts.dispose()
})

test('전원 슬리브가 RAM과 전후 팬을 피하며 원본 GLB의 메시를 보존한다', () => {
  const original = asset.scene.getObjectByName('RIG_CABLE_EPS')!
  const before = new Box3().setFromObject(original)
  const { root } = createAssembly(asset.scene.clone()).configure(all)
  const modules = new Box3().setFromObject(root.getObjectByName('RAM')!)
  for (const name of ['ATX', 'EPS']) {
    const rig = root.getObjectByName('RIG_CABLE_' + name)!
    const wires = rig.children.find(mesh => mesh instanceof Mesh && mesh.material.name.includes('cable sleeves'))
    assert.ok(wires instanceof Mesh)
    const point = new Vector3()
    const position = wires.geometry.getAttribute('position')
    rig.updateWorldMatrix(true, true)
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(wires.matrixWorld)
      assert.ok(!modules.containsPoint(point) && Math.abs(point.z) < 1.82 && point.x < 1.06)
    }
  }
  assert.ok(before.equals(new Box3().setFromObject(original)))
})

test('배포 GLB는 조립 상태의 리그와 Y축 기준 피벗을 유지한다', () => {
  const names = [
    'CHASSIS', 'CASE_FRONT_FANS', 'CASE_REAR_FAN', 'GLASS', 'FRONT_PANEL', 'PSU_COVER',
    'CPU', 'CPU_COOLER', 'CPU_COOLER_FAN', 'MOTHERBOARD', 'RAM_1', 'RAM_2', 'STORAGE', 'STORAGE_HEATSINK',
    'GPU_PCB', 'GPU_BACKPLATE', 'GPU_HEATSINK', 'GPU_SHROUD', 'GPU_FANS', 'PSU', 'CABLE_ATX', 'CABLE_EPS', 'CABLE_GPU',
  ]
  assert.deepEqual(asset.scene.children.map(o => o.name).sort(), names.map(name => 'RIG_' + name).sort())
  assert.equal(asset.animations.length, 0)
  assert.equal(asset.cameras.length, 0)
  const pivot = (name: string) => asset.scene.getObjectByName('RIG_' + name)!.position
  near(pivot('CHASSIS'), 0, 0, 0)
  near(pivot('CPU'), .606, 3.53, -.4)
  near(pivot('MOTHERBOARD'), .77, 2.91, -.05)
  near(pivot('GPU_SHROUD'), .11, 1.46, .05)
  near(pivot('PSU'), .02, .69, -.9)
  near(pivot('STORAGE'), .66, 2.48, -.7)
  const bounds = new Box3().setFromObject(asset.scene)
  near(bounds.min, -1.223, 0, -2.17)
  near(bounds.max, 1.14, 4.9255, 2.291)
})

test('런타임에서 제작하는 냉각 장치는 피벗과 공유할 후면 날개·확산판만 내보낸다', () => {
  const pivot = (name: string) => {
    const rig = asset.scene.getObjectByName('RIG_' + name)!
    assert.ok(!(rig instanceof Mesh))
    assert.equal(rig.children.length, 0)
    return rig.position
  }
  near(pivot('CASE_FRONT_FANS'), 0, 2.90, 1.92)
  near(pivot('CPU_COOLER'), -.11, 3.56, -.4)
  near(pivot('CPU_COOLER_FAN'), -.635, 3.56, -.4)
  const rear = asset.scene.getObjectByName('RIG_CASE_REAR_FAN')!
  near(rear.position, .16, 3.70, -1.97)
  const surfaces = rear.children.map(mesh => {
    assert.ok(mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial)
    return mesh.material.name
  })
  assert.deepEqual(surfaces.sort(), ['Dark swept fan blades', 'Ice-blue fan diffuser'])
})

test('웹용 GLB는 원본·압축 크기와 기하 예산을 지키며 재질과 유리판을 보존한다', () => {
  let triangles = 0
  let meshes = 0
  const panes = new Set<string>()
  asset.scene.traverse(node => {
    if (!(node instanceof Mesh)) return
    meshes++
    const { geometry, material } = node
    assert.ok(material instanceof MeshStandardMaterial && material.name)
    if (material.transparent) panes.add(material.name)
    assert.ok(geometry.index && geometry.index.count > 0 && geometry.index.count % 3 === 0)
    triangles += geometry.index.count / 3
    const vertices = geometry.getAttribute('position').count
    assert.equal(geometry.getAttribute('normal').count, vertices)
    assert.ok(geometry.index.array.every((i: number) => i < vertices))
  })
  assert.deepEqual(panes, new Set(['Light smoked front glass', 'Light smoked side glass']))
  assert.ok(bytes.byteLength <= 2.75 * 1024 * 1024)
  assert.ok(gzipSync(bytes).byteLength <= 800 * 1024)
  assert.ok(triangles > 0 && triangles <= 75_000)
  assert.ok(meshes <= 100)
})

test('일반 구성은 부품별 리그를 묶고 기준점 이동 후에도 부품 사이의 위치를 보존한다', () => {
  const { groups, root } = createAssembly(asset.scene.clone()).configure(all)
  assert.deepEqual(Object.fromEntries(groups.map(group => [group.type, group.node.children.length])), {
    CASE: 6, MOTHERBOARD: 1, CPU: 1, COOLER: 2, RAM: 2, GPU: 5, PSU: 1, STORAGE: 2,
  })
  for (const rig of asset.scene.children) {
    const copy = root.getObjectByName(rig.name)!
    assert.notEqual(copy, rig)
    near(copy.getWorldPosition(new Vector3()), rig.position.x, rig.position.y - 2.46, rig.position.z)
  }
})

test('RAM 1·2·4개를 서로 다른 슬롯에 배치하고 구성 전환 시 원본과 기존 배치를 유지한다', () => {
  const assembly = createAssembly(asset.scene.clone())
  for (const slots of [[.93], [.93, 1.39], [.7, .93, 1.16, 1.39]]) {
    const { groups } = assembly.configure(viewerItems([part('RAM', slots.length)], {}, 'user'))
    const ram = groups.find(group => group.type === 'RAM')!
    const positions = ram.node.children.map(module => module.getWorldPosition(new Vector3()).z)
    assert.deepEqual(positions.map(z => Number(z.toFixed(3))).sort((a, b) => a - b), slots)
  }
  near(assembly.resources()[0].getObjectByName('RIG_RAM_1')!.position, .48, 3.5, .93)
})

test('조립·분해·단일 부품 보기에서 케이블과 유리, 방열판이 상태에 맞게 복원된다', () => {
  const { root, groups, setAccessories } = createAssembly(asset.scene.clone()).configure(all)
  function accessories(state: ViewState) {
    setAccessories(state)
    const visible = new Set<string>()
    root.traverseVisible(node => visible.add(node.name))
    return ['RIG_CABLE_ATX', 'RIG_GLASS', 'RIG_STORAGE_HEATSINK'].map(name => visible.has(name))
  }
  assert.deepEqual(accessories({ ...assembled, glass: false }), [true, false, true])
  assert.deepEqual(accessories(exploded), [false, false, false])
  assert.deepEqual(accessories({ ...exploded, focus: 'CASE' }), [false, true, false])
  const single: ViewState = { ...assembled, focus: 'GPU' }
  assert.deepEqual(accessories(single), [false, false, false])
  assert.deepEqual(accessories(assembled), [true, true, true])
  for (const group of groups) {
    assert.equal(pose(group, single).visible, group.type === 'GPU')
    near(pose(group, single).position, 0, 0, 0)
    assert.ok(pose(group, exploded).position.distanceTo(group.position) > 0)
    assert.ok(pose(group, assembled).position.equals(group.position))
  }
  const gpu = groups.find(group => group.type === 'GPU')!
  near(new Vector3(0, -1, 0).applyQuaternion(pose(gpu, single).quaternion), -1, 0, 0)
})

test('파워가 없으면 전원선을 생략하고 전용 GPU에는 범용 12핀 케이블을 표시하지 않는다', () => {
  const assembly = createAssembly(asset.scene.clone())
  const withoutPsu = assembly.configure(all.filter(item => item.type !== 'PSU'))
  assert.ok(withoutPsu.root.getObjectByName('RIG_PSU_COVER'))
  for (const name of ['PSU', 'CABLE_GPU', 'CABLE_EPS', 'CABLE_ATX']) {
    assert.equal(withoutPsu.root.getObjectByName('RIG_' + name), undefined)
  }
  for (const sample of ['ventus', 'pulse'] as const) {
    const { root } = assembly.configure(viewerItems([], {}, sample))
    assert.ok(root.getObjectByName('RIG_PSU_COVER'))
    assert.ok(root.getObjectByName('RIG_CABLE_ATX'))
    assert.ok(root.getObjectByName('CABLE_GPU_8PIN'))
    assert.equal(root.getObjectByName('RIG_CABLE_GPU'), undefined)
    assert.equal(root.getObjectByName('RIG_GPU_PCB'), undefined)
  }
})

test('중간에 다른 버전의 모델이 배포되면 부품을 전환하기 전에 로드 실패로 처리한다', () => {
  const broken = asset.scene.clone()
  broken.getObjectByName('RIG_PSU_COVER')!.removeFromParent()
  assert.throws(() => createAssembly(broken), /PSU_COVER/)
})

test('반대편에서 분해해도 카메라가 중심을 관통하거나 경계각에서 한 바퀴 돌지 않는다', () => {
  const to = new Vector3(0, 0, -14)
  const move = orbitBetween(new Vector3(0, 0, 10), to)
  const point = new Vector3()
  for (let step = 0; step <= 20; step++) {
    move(point, step / 20)
    assert.ok(point.length() >= 9.99 && point.length() <= 14.01)
  }
  near(point, 0, 0, -14)
  const across = orbitBetween(new Vector3(-1, 0, -10), new Vector3(1, 0, -10))
  assert.ok(across(point, .5).z < -10)
})

test('분해 초기 시점에 각 부품이 화면 안에 들어오고 다른 부품을 가리지 않는다', () => {
  const assembly = createAssembly(asset.scene.clone())
  const point = new Vector3()
  const screen = new Vector2()
  const samples = (['pulse', 'ventus', 'pop', 'ap201', 'nr200'] as const).map(source => viewerItems([], {}, source))
  for (const items of [all, ...samples]) {
    const config = assembly.configure(items)
    config.setAccessories(exploded)
    const nodes = config.groups.map(group => {
      const { position, quaternion } = pose(group, exploded)
      group.node.position.copy(position)
      group.node.quaternion.copy(quaternion)
      return group.node
    })
    for (const aspect of [909 / 598, 1105 / 885]) {
      const camera = new PerspectiveCamera(30, aspect, .01, 160)
      const direction = viewDirection(exploded).normalize()
      camera.position.copy(direction).multiplyScalar(framing(camera, direction, nodes))
      camera.lookAt(0, 0, 0)
      camera.updateMatrixWorld()
      const bounds = new Map<string, Box2>()
      for (const node of nodes) {
        const box = new Box2()
        node.traverseVisible(mesh => {
          if (!(mesh instanceof Mesh)) return
          const positions = mesh.geometry.getAttribute('position')
          for (let i = 0; i < positions.count; i++) {
            point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).project(camera)
            box.expandByPoint(screen.set(point.x, point.y))
          }
        })
        assert.ok(!box.isEmpty() && new Box2(new Vector2(-1, -1), new Vector2(1, 1)).containsBox(box), node.name)
        for (const [other, rect] of bounds) assert.ok(!box.intersectsBox(rect), other + ' / ' + node.name)
        bounds.set(node.name, box)
      }
    }
  }
})
