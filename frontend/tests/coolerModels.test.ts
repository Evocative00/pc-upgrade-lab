import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Mesh, Raycaster, Vector3, type Object3D } from 'three'
import { createCoolerModel } from '../src/features/pc-viewer/coolerModels.ts'

type Point = [number, number, number]
function at(point: Vector3, mm: Point) {
  const expected = new Vector3(...mm).multiplyScalar(.01)
  assert.ok(point.distanceTo(expected) < 1e-5, `${point.toArray()} ≠ ${expected.toArray()}`)
}

function inspect(key: Parameters<typeof createCoolerModel>[0], min: Point, max: Point, axis: 'x' | 'z', center: Point) {
  const model = createCoolerModel(key)
  const bounds = new Box3().setFromObject(model, true)
  at(bounds.min, min)
  at(bounds.max, max)
  const fans: Object3D[] = []
  let calls = 0, triangles = 0
  model.traverse(node => {
    if (node.userData.fanAxis) fans.push(node)
    if (!(node instanceof Mesh)) return
    assert.ok(node.geometry.getAttribute('position').array.every(Number.isFinite))
    assert.ok(node.geometry.getAttribute('normal').array.every(Number.isFinite))
    calls++
    triangles += (node.geometry.index?.count ?? node.geometry.getAttribute('position').count) / 3
  })
  assert.equal(fans.length, 1)
  const [rotor] = fans
  assert.equal(rotor.userData.fanAxis, axis)
  at(rotor.getWorldPosition(new Vector3()), center)
  // 회전축에 수직인 원 위에서 날개와 빈 공간이 교차하는 횟수를 센다.
  const origin = rotor.getWorldPosition(new Vector3())
  const samples = Array.from({ length: 144 }, (_, i) => {
    const angle = i * Math.PI / 72
    const u = Math.cos(angle) * .34, v = Math.sin(angle) * .34
    const point = axis === 'x' ? new Vector3(-1, u, v) : new Vector3(u, v, 1)
    const direction = axis === 'x' ? new Vector3(1, 0, 0) : new Vector3(0, 0, -1)
    return new Raycaster(point.add(origin), direction).intersectObject(rotor).length > 0
  })
  const blades = samples.filter((hit, i) => hit && !samples.at(i - 1)).length
  assert.equal(blades, key === 'u12s' ? 7 : 9)
  rotor.rotation[axis] = Math.PI / 3
  const spinning = new Box3().setFromObject(model, true)
  at(spinning.min, min)
  at(spinning.max, max)
  assert.ok(calls <= 14 && triangles < 40000, `${calls} meshes, ${triangles} triangles`)
  const ray = new Raycaster(new Vector3(.5, .015, .02), new Vector3(-1, 0, 0))
  const contact = ray.intersectObject(model)[0]
  at(contact.point, [0, 1.5, 2])
  return model
}

function finCount(root: Object3D, axis: 'x' | 'y', name: string) {
  const stack = root.getObjectByName(name)
  assert.ok(stack instanceof Mesh)
  const positions = stack.geometry.getAttribute('position')
  // 한 장은 두 평면으로 구성되고, 판 사이 공기층은 1 mm 이상이다.
  const planes = new Set<number>()
  for (let i = 0; i < positions.count; i++) {
    const value = axis === 'x' ? positions.getX(i) : positions.getY(i)
    planes.add(Math.round(value * 10000))
  }
  const sorted = [...planes].sort((a, b) => a - b)
  for (let i = 2; i < sorted.length; i += 2) assert.ok(sorted[i] - sorted[i - 1] >= 100)
  return sorted.length / 2
}

test('NH-U12S는 158×125×71 mm 외곽과 50장 방열핀, 전면 NF-F12의 축을 보존한다', () => {
  const model = inspect('u12s', [-158, -62.5, -22.5], [0, 62.5, 48.5], 'z', [-95, 0, 36])
  assert.equal(finCount(model, 'x', 'Aluminium fins'), 50)
  const fan = model.getObjectByName('NF-F12 PWM')
  assert.ok(fan)
  at(new Box3().setFromObject(fan, true).getSize(new Vector3()), [120, 120, 25])
})

test('AK400 ZERO DARK는 155×127×97 mm 장착 외곽에 검은 방열판과 단일 120 mm 팬을 배치한다', () => {
  const model = inspect('ak400', [-155, -63.5, -48.5], [0, 63.5, 48.5], 'z', [-92, 0, 36])
  const fins = model.getObjectByName('Black anodized fins')
  assert.ok(fins)
  at(new Box3().setFromObject(fins, true).getSize(new Vector3()), [114.46, 120, 45])
  const fan = model.getObjectByName('120 mm FDB')
  assert.ok(fan)
  at(new Box3().setFromObject(fan, true).getSize(new Vector3()), [120, 120, 25])
})

test('NH-L9a-AM5는 37×114×92 mm 외곽과 67장 방열핀 위에 높이 14 mm 팬을 배치한다', () => {
  const model = inspect('l9a', [-37, -57, -46], [0, 57, 46], 'x', [-30, 0, 0])
  assert.equal(finCount(model, 'y', 'Aluminium fins'), 67)
  const fan = model.getObjectByName('NF-A9x14 HS-PWM')
  assert.ok(fan)
  const bounds = new Box3().setFromObject(fan, true)
  at(bounds.getSize(new Vector3()), [14, 92, 92])
  at(bounds.max, [-23, 46, 46])
})
