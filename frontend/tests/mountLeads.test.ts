import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Box3, Mesh, MeshStandardMaterial, Triangle, Vector3, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createAssembly } from '../src/features/pc-viewer/assembly.ts'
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

for (const key of Object.keys(anchors) as (keyof typeof anchors)[]) {
  const items = viewerItems([], {}, key)
  const result = model.configure(items)
  result.setAccessories({ mode: 'assembled', focus: null, glass: true })
  const { root } = result
  root.updateMatrixWorld()
  const mesh = root.getObjectByName('Power cable sleeves') as Mesh
  const runs = mesh.userData.runs as Run[]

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
    const psu = root.getObjectByName('PSU')!
    assertClear(psu, paths.flatMap(path => path.slice(0, -1)), true)
    // 끝 단면은 부싱에 수직으로 접한다. 구형 끝을 가정하지 않고 원둘레 좌표를 직접 대조한다.
    const ends = runs.flatMap(({ columns, segments, sides, offset }) =>
      Array.from({ length: columns * 2 * sides }, (_, i) => {
        const ring = Math.floor(i / sides) * (segments + 1) + segments
        const vertex = offset + ring * (sides + 1) + i % sides
        return new Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), vertex)
          .applyMatrix4(mesh.matrixWorld).multiplyScalar(100)
      }))
    assertClear(psu, ends, true, .1)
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
