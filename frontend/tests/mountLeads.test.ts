import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Box3, Line3, Mesh, MeshStandardMaterial, Triangle, Vector3, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createAssembly } from '../src/features/pc-viewer/assembly.ts'
import { caseDimensions } from '../src/features/pc-viewer/caseModels.ts'
import { mountLeads } from '../src/features/pc-viewer/mountLeads.ts'
import { viewerItems } from '../src/features/pc-viewer/viewerModel.ts'

const bytes = readFileSync(new URL('../public/pc-viewer/assembly-v2.glb', import.meta.url))
const model = createAssembly((await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')).scene)

// 단위는 mm. 보드와 GPU 플러그 끝, 회전시킨 MAG 부싱 내부 또는 SFX 소켓 단면의 중심.
const anchors = {
  pop: {
    EPS: [[53, 180.5, -194], [-49, -150.4, -90.4]],
    ATX: [[53, 111, 10], [-49, -143, -90.4]],
    GPU: [[-59, 25, -84.5], [-49, -135.6, -90.4]],
  },
  ap201: {
    EPS: [[49.5, 130.5, -191], [51, -8.5, 150.4]],
    ATX: [[49.5, 59, 15], [49, -8.5, 143]],
    GPU: [[-53.75, -25, -52.5], [51, -8.5, 135.6]],
  },
  nr200: {
    EPS: [[49.5, 98, -160], [28, -24, 72]],
    ATX: [[49.5, 39.5, -14], [28, -20, 33]],
    GPU: [[-62.5, -57.5, -34.5], [46, -24, 57.5]],
  },
} as const

type Run = { type: 'EPS' | 'ATX' | 'GPU'; columns: number; offset: number; segments: number; sides: number }

function wires(mesh: Mesh, run: Run) {
  const vertices = mesh.geometry.getAttribute('position')
  const { columns, offset, segments, sides } = run
  return Array.from({ length: 2 * columns }, (_, strand) =>
    Array.from({ length: segments + 1 }, (_, ring) => {
      const first = offset + (strand * (segments + 1) + ring) * (sides + 1)
      const samples = Array.from({ length: sides }, (_, i) =>
        new Vector3().fromBufferAttribute(vertices, first + i).applyMatrix4(mesh.matrixWorld).multiplyScalar(100))
      const center = samples.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(sides)
      assert.ok(Math.abs(samples[0].distanceTo(center) - 1.155) < .01)
      return center
    }))
}

// 단면을 10mm 격자로 묶고 각 금속 삼각형 가까이에 있는 전선만 검사한다.
// 아래 검사는 구멍이 있는 판재와 측면 레일을 별도 예외 처리 없이 구별한다.
function assertClear(surface: Object3D, points: Vector3[], supply = false, radius = 1.155) {
  const key = (x: number, y: number, z: number) => x * 1000000 + y * 1000 + z
  const bins = new Map<number, Vector3[]>()
  for (const p of points) {
    const cell = key(Math.floor(p.x / 10), Math.floor(p.y / 10), Math.floor(p.z / 10))
    const list = bins.get(cell) ?? []
    list.push(p)
    bins.set(cell, list)
  }
  const tri = new Triangle(), box = new Box3(), nearest = new Vector3()
  surface.traverseVisible(node => {
    if (!(node instanceof Mesh)) return
    // MAG 부싱의 고무와 접하는 부분은 정상이다. 전원 내부에서는 금속판만 검사한다.
    if (supply && !/steel/i.test(node.material.name)) return
    const position = node.geometry.getAttribute('position')
    const index = node.geometry.index
    const vertex = (p: Vector3, i: number) => p.fromBufferAttribute(position, index ? index.getX(i) : i)
      .applyMatrix4(node.matrixWorld).multiplyScalar(100)
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      vertex(tri.a, i)
      vertex(tri.b, i + 1)
      vertex(tri.c, i + 2)
      box.setFromPoints([tri.a, tri.b, tri.c]).expandByScalar(1.16)
      const lo = box.min.divideScalar(10).floor(), hi = box.max.divideScalar(10).floor()
      for (let x = lo.x; x <= hi.x; x++) for (let y = lo.y; y <= hi.y; y++) for (let z = lo.z; z <= hi.z; z++) {
        const candidates = bins.get(key(x, y, z))
        if (!candidates) continue
        for (const p of candidates) {
          if (tri.closestPointToPoint(p, nearest).distanceTo(p) < radius) {
            assert.fail(node.name + ' · ' + p.toArray().join(', '))
          }
        }
      }
    }
  })
}

// 각 전선의 중심을 다른 다발의 이웃 단면 사이 선분과 대조한다.
function assertSeparate(first: Vector3[][], second: Vector3[][]) {
  const line = new Line3(), nearest = new Vector3()
  for (const path of second) for (let i = 1; i < path.length; i++) {
    line.set(path[i - 1], path[i])
    const bounds = new Box3().setFromPoints([line.start, line.end]).expandByScalar(2.31)
    for (const wire of first) for (const point of wire) {
      if (!bounds.containsPoint(point)) continue
      line.closestPointToPoint(point, true, nearest)
      if (nearest.distanceTo(point) < 2.31) assert.fail('전선 겹침 · ' + point.toArray().join(', '))
    }
  }
}

function assertPsuClearance(psu: Object3D, mesh: Mesh, paths: Vector3[][]) {
  assertClear(psu, paths.flatMap(path => path.slice(0, -1)), true)
  // 끝 단면은 부싱에 접한다. 구형 끝을 가정하지 않고 원둘레 좌표를 직접 대조한다.
  const ends = (mesh.userData.runs as Run[]).flatMap(({ columns, segments, sides, offset }) =>
    Array.from({ length: columns * 2 * sides }, (_, i) => {
      const ring = Math.floor(i / sides) * (segments + 1) + segments
      const vertex = offset + ring * (sides + 1) + i % sides
      return new Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), vertex)
        .applyMatrix4(mesh.matrixWorld).multiplyScalar(100)
    }))
  assertClear(psu, ends, true, .1)
}

function assertCableClearance(root: Object3D, mesh: Mesh, paths: Vector3[][][]) {
  for (const [i, bundle] of paths.entries()) {
    for (const previous of paths.slice(0, i)) {
      assertSeparate(bundle, previous)
      assertSeparate(previous, bundle)
    }
  }
  const strands = paths.flat()
  const points = strands.flat()
  assertClear(root.getObjectByName('CASE')!, points)
  assertClear(root.getObjectByName('GPU')!, points)
  assertPsuClearance(root.getObjectByName('PSU')!, mesh, strands)
}

for (const key of ['pop', 'ap201'] as const) for (const gpu of ['ventus1660', 'pulse7900'] as const) {
  test(key + ' PRO B760M-P DDR4와 ' + gpu + '의 각 전원선이 단자에서 출발해 판재와 카드를 피한다', () => {
    const items = viewerItems([], {}, key)
    const { root, setAccessories } = model.configure(items.map(item => {
      if (item.type === 'MOTHERBOARD') return { ...item, design: 'proB760' as const }
      return item.type === 'GPU' ? { ...item, design: gpu } : item
    }))
    setAccessories({ mode: 'assembled', focus: null, glass: true })
    root.updateMatrixWorld()
    const mesh = root.getObjectByName('Power cable sleeves') as Mesh
    const runs = mesh.userData.runs as Run[]
    // 기판 뒤쪽 상단 기준 플러그 끝(mm). 7900 XT는 두 8핀 단자가 22 mm 간격이다.
    const plugs = gpu === 'ventus1660' ? [[-144, -168.3, 166.5]] : [[-149.75, -168.3, 263.5], [-149.75, -168.3, 241.5]]
    const starts = [[-24, -7.6, 49.7], [-24, -78.5, 235.6], ...plugs]
    const { boardX, boardTop, boardRear } = caseDimensions[key]
    const origin = new Vector3(boardX, boardTop, boardRear)
    assert.deepEqual(runs.map(r => r.type), ['EPS', 'ATX', ...plugs.map(() => 'GPU')])
    const paths = runs.map(run => wires(mesh, run))
    for (const [i, bundle] of paths.entries()) {
      const center = bundle.reduce((p, path) => p.add(path[0]), new Vector3()).divideScalar(bundle.length)
      assert.ok(center.sub(origin).distanceTo(new Vector3(...starts[i])) < .01, runs[i].type + ' ' + center.toArray())
    }
    assertCableClearance(root, mesh, paths)
  })
}

test('GPU 단자 배열은 입력 좌표를 보존하고 빈 배열·단일 소켓은 기존 배선을 유지한다', () => {
  const mount = (gpu?: Vector3 | Vector3[]) => mountLeads('pop',
    new Vector3(.64, 1.11, .1), new Vector3(.64, 1.805, -1.94), 1.87, .18, gpu)
  const plug = new Vector3(-.48, .25, -.845)
  const first = mount(plug)
  assert.deepEqual(mount([plug]).geometry.getAttribute('position').array, first.geometry.getAttribute('position').array)
  assert.deepEqual(mount([]).userData.runs, mount().userData.runs)
  const pair = [new Vector3(-.6175, .25, .375), new Vector3(-.6175, .25, .155)]
  const before = pair.map(p => p.clone())
  const mesh = mount(pair)
  assert.deepEqual(pair, before)
  const gpu = (mesh.userData.runs as Run[]).filter(r => r.type === 'GPU')
  assert.equal(gpu.length, 2)
  for (const [index, run] of gpu.entries()) {
    const center = wires(mesh, run).reduce((p, path) => p.add(path[0]), new Vector3()).divideScalar(8)
    const expected = pair[index].clone().multiplyScalar(100)
    expected.x -= 11
    assert.ok(center.distanceTo(expected) < .01)
  }
})

for (const key of Object.keys(anchors) as (keyof typeof anchors)[]) {
  const items = viewerItems([], {}, key)
  const result = model.configure(items)
  result.setAccessories({ mode: 'assembled', focus: null, glass: true })
  const { root } = result
  root.updateMatrixWorld()
  const mesh = root.getObjectByName('Power cable sleeves') as Mesh
  const runs = mesh.userData.runs as Run[]

  test(key + ' 보조전원 두 다발이 서로 겹치지 않고 금속판과 카드를 피해 전원까지 이어진다', () => {
    const cards = key === 'pop' ? ['ventus3080', 'challengerA580', 'pulse7900', 'pulse9070'] as const : ['pulse7900'] as const
    for (const design of cards) {
      const scene = model.configure(items.map(item => item.type === 'GPU' ? { ...item, design } : item))
      scene.setAccessories({ mode: 'assembled', focus: null, glass: true })
      scene.root.updateMatrixWorld()
      const cables = scene.root.getObjectByName('Power cable sleeves') as Mesh
      const routes = cables.userData.runs as Run[]
      assert.deepEqual(routes.map(r => r.type), ['EPS', 'ATX', 'GPU', 'GPU'])
      assert.ok(cables.geometry.index && cables.geometry.index.count / 3 < 50_000)
      const paths = routes.map(r => wires(cables, r))
      assertCableClearance(scene.root, cables, paths)
      if (key === 'pop') {
        for (const path of paths.flat()) {
          assert.ok(path.at(-1)!.distanceTo(new Vector3(-49, -143, -90.4)) + 1.155 < 11.1)
        }
      }
    }
  })

  test(key + ' 전선 40가닥의 양 끝이 플러그와 전원 인출구에 모이고 서로 겹치지 않는다', () => {
    assert.deepEqual(runs.map(run => [run.type, run.columns]), [['EPS', 4], ['ATX', 12], ['GPU', 4]])
    const ends: Vector3[] = []
    for (const run of runs) {
      const paths = wires(mesh, run)
      for (const [i, location] of anchors[key][run.type].entries()) {
        const section = paths.map(path => path[i ? run.segments : 0])
        const center = section.reduce((p, point) => p.add(point), new Vector3()).divideScalar(section.length)
        assert.ok(center.distanceTo(new Vector3(...location)) < .1, run.type + ' ' + center.toArray())
        for (const p of section) {
          assert.ok(ends.every(other => p.distanceTo(other) > 2.31))
          ends.push(p)
        }
      }
    }
  })

  test(key + ' 슬리브 반경이 트레이·상단 팬·전원 케이지와 전원 금속판을 침범하지 않는다', () => {
    const paths = runs.flatMap(run => wires(mesh, run))
    assertClear(root.getObjectByName('CASE')!, paths.flat())
    assertPsuClearance(root.getObjectByName('PSU')!, mesh, paths)
  })

  test(key + ' 케이블 메시 한 개를 재사용하며 GPU 제외 시 보조전원도 빠진다', () => {
    assert.equal(mesh.parent!.children.length, 1)
    assert.ok(mesh.geometry.index && mesh.geometry.index.count / 3 < 45000)
    assert.ok(mesh.material instanceof MeshStandardMaterial)
    assert.ok(mesh.material.bumpMap && mesh.material.roughnessMap)
    assert.match(mesh.material.name, /cable|sleeve/i)
    const copy = model.configure(items).root.getObjectByName(mesh.name) as Mesh
    assert.equal(copy.geometry, mesh.geometry)
    assert.equal(copy.material, mesh.material)
    const noGpu = model.configure(items.filter(item => item.type !== 'GPU')).root
    const remaining = noGpu.getObjectByName(mesh.name)!.userData.runs as Run[]
    assert.deepEqual(remaining.map(run => run.type), ['EPS', 'ATX'])
  })
}
