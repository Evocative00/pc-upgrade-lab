import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Mesh, MeshStandardMaterial, PlaneGeometry, Raycaster, Vector3, type Group } from 'three'
import { createFinishes } from '../src/features/pc-viewer/finishes.ts'
import { geometryBatches } from '../src/features/pc-viewer/geometryBatches.ts'
import { createDrive, createPowerSupply } from '../src/features/pc-viewer/productModels.ts'

type XYZ = [number, number, number]

test('인덱스 유무가 섞인 부품은 모서리의 법선·인쇄 좌표·표면결을 보존하며 원래 정점만 공유한다', () => {
  const indexed = new PlaneGeometry()
  const folded = new PlaneGeometry().rotateY(Math.PI / 2).toNonIndexed()
  folded.getAttribute('uv').setX(0, .25)
  const { add, merge } = geometryBatches<string>()
  const reference = [folded.clone(), indexed.toNonIndexed()]
  add('edge', folded)
  add('edge', indexed)
  const [[, geometry]] = merge()
  assert.equal(geometry.getAttribute('position').count, 10)
  assert.equal(geometry.index?.count, 12)
  const metal = new MeshStandardMaterial({ metalness: .7 })
  const finishes = createFinishes()
  for (const part of [...reference, geometry]) finishes.apply(new Mesh(part, metal))
  const expanded = geometry.toNonIndexed()
  for (const name of ['position', 'normal', 'uv', 'uv1']) {
    const expected = reference.flatMap(part => Array.from(part.getAttribute(name).array))
    assert.deepEqual(Array.from(expanded.getAttribute(name).array), expected)
  }
  assert.deepEqual(merge(), [])
})

function checkProduct(create: () => Group, dimensions: XYZ) {
  const part = create()
  const bounds = new Box3().setFromObject(part)
  assert.ok(bounds.getCenter(new Vector3()).length() < 1e-6, '회전 중심이 제품 중심이어야 한다')
  assert.ok(bounds.getSize(new Vector3()).distanceTo(new Vector3(...dimensions)) < 1e-6)
  assert.ok(part.children.length <= 12, '나사·핀·그릴의 각 요소가 별도 그리기 요청을 만들지 않는다')
  const copy = create()
  for (const piece of part.children) {
    assert.ok(piece instanceof Mesh)
    assert.ok(copy.children.every(item => item instanceof Mesh &&
      item.geometry !== piece.geometry && item.material !== piece.material))
    for (const key of ['position', 'normal', 'uv']) {
      assert.ok(piece.geometry.getAttribute(key).array.every(Number.isFinite))
    }
  }
  return (origin: XYZ, direction: XYZ) => {
    const ray = new Raycaster(new Vector3(...origin), new Vector3(...direction))
    return ray.intersectObject(part)[0]
  }
}

test('990 PRO 1TB는 80×22×2.3 mm이고, +Z 단자 키와 반대편 나사 홈이 기판을 관통한다', () => {
  const cast = checkProduct(createDrive, [0.023, 0.22, 0.8])
  const front = (y: number, z: number) => cast([-1, y, z], [1, 0, 0])
  assert.equal(front(0, 0).object.name, 'NVMe label')
  assert.equal(front(-0.063, 0.38), undefined)
  assert.equal(front(-0.095, 0.38).object.name, 'Edge contacts')
  assert.equal(front(0, -0.39), undefined)
  assert.equal(front(0, -0.375).object.name, 'Edge contacts')
})

test('MAG A650BN은 150×86×140 mm이고, 상단 그릴·후면 단자·측면 출력 표기를 구분한다', () => {
  const cast = checkProduct(createPowerSupply, [1.5, 0.86, 1.4])
  assert.equal(cast([-1, 0, 0], [1, 0, 0]).object.name, 'Power rating')
  assert.equal(cast([-0.515, 0.038, -1], [0, 0, 1]).object.name, 'Brushed metal')
  const guard = cast([0.32, 1, 0.077], [0, -1, 0])
  const gap = cast([0.32, 1, 0.1155], [0, -1, 0])
  assert.ok(guard.point.y > 0.42)
  assert.ok(gap.point.y < 0.4)
  assert.equal(cast([0, 0, -1], [0, 0, 1]).object.name, 'Recesses')
})
