import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Mesh, MeshStandardMaterial, Triangle, Vector3, type Object3D } from 'three'
import { caseDimensions, createCaseModel } from '../src/features/pc-viewer/caseModels.ts'
import { fanMotion } from '../src/features/pc-viewer/fans.ts'

// 각 모델의 외형과 장착 기준이 함께 바뀌어도 회귀를 잡기 위해 제조사 외형값은 독립적으로 둔다.
const models = {
  pop: {
    outer: [215, 454, 473.5], psu: [[-1, -167, -159], [150, 86, 140]], pcb: [305, 244],
    slots: 7, fans: ['z', 'z', 'z'], mesh: false,
  },
  ap201: {
    outer: [205, 350, 460], psu: [[4, 60, 167], [150, 140, 86]], pcb: [244, 244],
    slots: 4, fans: ['z'], mesh: true,
  },
  nr200: {
    outer: [185, 292, 376], psu: [[36, 32, 68.5], [63.5, 100, 125]], pcb: [170, 170],
    slots: 3, fans: ['y', 'z'], mesh: true,
  },
} as const

function rotors(group: Object3D) {
  const nodes: Object3D[] = []
  group.traverse(child => { if (child.userData.fanAxis) nodes.push(child) })
  return nodes
}

// 외판의 단순 경계 상자는 내부 공간 전체를 덮는다. 금속판과 실제로 교차하는 삼각형만 검사한다.
function assertClear(group: Object3D, region: Box3) {
  const tri = new Triangle()
  region.expandByScalar(-.0001)
  group.traverse(node => {
    if (!(node instanceof Mesh)) return
    const vertices = node.geometry.getAttribute('position')
    const indices = node.geometry.index
    const point = (v: Vector3, i: number) => v.fromBufferAttribute(vertices, indices ? indices.getX(i) : i)
      .applyMatrix4(node.matrixWorld)
    for (let i = 0; i < (indices?.count ?? vertices.count); i += 3) {
      point(tri.a, i)
      point(tri.b, i + 1)
      point(tri.c, i + 2)
      if (region.intersectsTriangle(tri)) assert.fail(node.parent?.name + ' / ' + node.name)
    }
  })
}

for (const key of Object.keys(models) as (keyof typeof models)[]) {
  const shell = createCaseModel(key)
  const info = models[key]
  shell.updateMatrixWorld()
  test(key + ' 외곽은 제조사 치수이며 열리는 측판과 후면 슬롯을 독립적으로 제공한다', () => {
    const bounds = new Box3().setFromObject(shell, true)
    const size = bounds.getSize(new Vector3()).multiplyScalar(100)
    assert.ok(size.distanceTo(new Vector3(...info.outer)) < .01)
    assert.ok(bounds.getCenter(new Vector3()).length() < .0001)
    const panel = shell.getObjectByName('RIG_SIDE_PANEL')!
    assert.ok(panel.visible && new Box3().setFromObject(panel).max.x < 0)
    assert.equal(panel.children.some(node => node instanceof Mesh && node.material.alphaTest > 0), info.mesh)
    const slots = shell.children.filter(node => node.name.startsWith('RIG_SLOT_'))
    assert.deepEqual(slots.map(node => node.name), Array.from({ length: info.slots }, (_, i) => 'RIG_SLOT_' + (i + 1)))
    const copy = shell.clone()
    copy.getObjectByName('RIG_SIDE_PANEL')!.visible = false
    copy.getObjectByName('RIG_SLOT_1')!.visible = false
    assert.ok(panel.visible && slots.every(slot => slot.visible))
  })

  test(key + ' 복제된 기본 장착 팬만 지정 축으로 회전한다', () => {
    const copy = shell.clone()
    const blades = rotors(copy)
    assert.deepEqual(blades.map(blade => blade.userData.fanAxis).sort(), info.fans)
    const motion = fanMotion(copy)
    motion.tick(100)
    motion.tick(145)
    for (const rotor of blades) {
      assert.ok(Math.abs(rotor.rotation[rotor.userData.fanAxis as 'y' | 'z']) > .1)
      assert.ok(rotor.parent!.rotation.z === 0 && rotor.parent!.rotation.y === 0)
      const center = rotor.getWorldPosition(new Vector3())
      if (rotor.userData.fanAxis === 'y') assert.ok(center.y > 1.05)
      else if (rotor.parent!.name === 'Rear fan') assert.ok(center.z < 0)
      else assert.ok(key === 'pop' && center.z > 0)
    }
    assert.ok(rotors(shell).every(rotor => rotor.rotation.y === 0 && rotor.rotation.z === 0))
  })

  test(key + ' 외판·브래킷·팬이 기준 전원 장치와 기판 장착 공간을 침범하지 않는다', () => {
    const [center, size] = info.psu
    const [h, d] = info.pcb
    const { boardX, boardRear, boardTop } = caseDimensions[key]
    const region = (c: Vector3, s: Vector3) => new Box3().setFromCenterAndSize(c.multiplyScalar(.01), s.multiplyScalar(.01))
    assertClear(shell, region(new Vector3(...center), new Vector3(...size)))
    assertClear(shell, region(new Vector3(boardX, boardTop - h / 2, boardRear + d / 2), new Vector3(1.6, h, d)))
  })

  test(key + ' 모든 재질과 기하가 유효하고 케이스 단독 30개 메시·3만 삼각형 이내다', () => {
    let count = 0, triangles = 0
    shell.traverse(node => {
      if (!(node instanceof Mesh)) return
      count++
      assert.ok(node.material instanceof MeshStandardMaterial && node.material.name)
      const positions = node.geometry.getAttribute('position')
      assert.equal(positions.count, node.geometry.getAttribute('normal').count)
      assert.ok(positions.array.every(Number.isFinite))
      triangles += (node.geometry.index?.count ?? positions.count) / 3
    })
    assert.ok(count > 0 && count <= 30)
    assert.ok(triangles > 0 && triangles <= 30000)
  })
}
