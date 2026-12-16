import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Mesh, MeshStandardMaterial, Raycaster, Triangle, Vector3, type Object3D } from 'three'
import { boardLayout, createBoardModel, createProB760Panel } from '../src/features/pc-viewer/boardModels.ts'

type Board = keyof typeof boardLayout
const sizes: Record<Board, [number, number, number]> = {
  proB760: [243.84, 243.84, 4],
  tuf: [305, 244, 4], b650m: [243.84, 243.84, 4], b860m: [243.84, 243.84, 4],
  proRS: [244, 244, 4], edge: [170, 170, 2],
}

function probe(node: Object3D, y: number, z: number) {
  const ray = new Raycaster(new Vector3(-1, y, z), new Vector3(1, 0, 0))
  return ray.intersectObject(node)[0]
}

// 모든 재질을 합친 바운딩 박스는 소켓까지 채운다. 실제 삼각형으로 장착 공간을 검사한다.
function checkClearance(mesh: Mesh, volume: Box3) {
  const triangle = new Triangle()
  const positions = mesh.geometry.getAttribute('position')
  const index = mesh.geometry.index
  for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
    triangle.a.fromBufferAttribute(positions, index?.getX(i) ?? i)
    triangle.b.fromBufferAttribute(positions, index?.getX(i + 1) ?? i + 1)
    triangle.c.fromBufferAttribute(positions, index?.getX(i + 2) ?? i + 2)
    assert.ok(!volume.intersectsTriangle(triangle), mesh.name + ' 간섭')
  }
}

for (const key of Object.keys(sizes) as Board[]) {
  const [height, width, count] = sizes[key]
  const layout = boardLayout[key]
  const [cy, cz] = layout.socket
  const board = createBoardModel(key)

  test(`${key}의 기판 중심·제조사 규격·관통 구멍과 후면 M.2 위치`, () => {
    const pcb = board.getObjectByName('Motherboard PCB soldermask')!
    const bounds = new Box3().setFromObject(pcb)
    assert.ok(bounds.getCenter(new Vector3()).length() < 1e-6)
    assert.ok(bounds.getSize(new Vector3()).distanceTo(new Vector3(.016, height / 100, width / 100)) < 1e-6)
    assert.equal(layout.height, height / 100)
    assert.equal(layout.depth, width / 100)
    assert.equal(probe(pcb, height / 200 - .07, -width / 200 + (key === 'proB760' ? .33 : .06)), undefined)
    const enclosure = new Box3().setFromObject(board)
    const back = key === 'edge' ? .066 : key === 'proB760' ? .0086 : .008
    assert.ok(Math.abs(enclosure.max.x - back) < 1e-5)
  })

  test(`${key}의 장착 좌표가 DIMM·PCIe·전원 커넥터 및 탈착식 덮개와 일치한다`, () => {
    const gold = board.getObjectByName('Motherboard gold contacts')!
    assert.equal(layout.dimms.length, count)
    for (const [i, z] of layout.dimms.entries()) {
      if (i) assert.ok(z - layout.dimms[i - 1] >= .07)
      assert.ok(probe(gold, cy - .01, z))
      assert.ok(z - cz >= .46 + .035)
    }
    assert.ok(probe(gold, layout.pcieY, -width / 200 + .55))
    for (const [y, z] of [layout.power, layout.eps]) {
      const hit = probe(board, y, z)
      assert.ok(Math.abs(hit.point.x + .13) < .003)
    }
    const copy = board.clone()
    const cover = copy.getObjectByName('BOARD_M2_COVER')!
    assert.ok(probe(cover, ...layout.m2).point.x < -.09)
    cover.removeFromParent()
    assert.ok(probe(copy, ...layout.m2).point.x > -.047)
    assert.ok(board.getObjectByName('BOARD_M2_COVER'))
    assert.ok(layout.m2[0] - .11 > layout.pcieY + .054)
  })

  test(`${key}의 CPU와 AM5 저상형 쿨러 장착 공간, 메시 및 삼각형 예산`, () => {
    const am5 = key !== 'tuf' && key !== 'b860m' && key !== 'proB760'
    const cpu = new Box3().setFromCenterAndSize(new Vector3(-.0925, cy, cz), new Vector3(.0449, am5 ? .4 : .45, .4))
    const l9a = new Box3().setFromCenterAndSize(new Vector3(-.3, cy, cz), new Vector3(.37, 1.14, .92))
    let meshes = 0
    let triangles = 0
    let vertices = 0
    board.traverse(node => {
      if (!(node instanceof Mesh)) return
      meshes++
      assert.ok(node.material instanceof MeshStandardMaterial && node.material.name)
      const { index, attributes } = node.geometry
      const count = attributes.position.count
      if (index) assert.ok(index.array.every((v: number) => v >= 0 && v < count))
      vertices += count
      triangles += (index?.count ?? count) / 3
      for (const attr of ['normal', 'position', 'uv']) assert.ok(node.geometry.attributes[attr].array.every(Number.isFinite))
      if (node.parent?.name !== 'BOARD_SOCKET_CAP') checkClearance(node, cpu)
      if (am5) checkClearance(node, l9a)
    })
    assert.ok(meshes <= 18)
    assert.ok(triangles < 20000)
    assert.ok(vertices < triangles * 2, `${vertices} vertices / ${triangles} triangles`)
  })
}

test('PRO B760M-P DDR4의 기판 앞뒤와 단자, LGA1700 고정홀은 실물 배치를 따른다', () => {
  const board = createBoardModel('proB760')
  const layout = boardLayout.proB760
  const face = board.getObjectByName('Motherboard PCB soldermask') as Mesh
  const reverse = board.getObjectByName('Motherboard PCB underside') as Mesh
  const lower = new Raycaster(new Vector3(.3, .45, -.6), new Vector3(-1, 0, 0))
  assert.equal(lower.intersectObject(face).length, 0)
  assert.ok(lower.intersectObject(reverse).length)
  assert.notEqual(face.material, reverse.material)
  for (const dy of [-.39, .39]) for (const dz of [-.39, .39]) {
    assert.equal(probe(face, layout.socket[0] + dy, layout.socket[1] + dz), undefined)
  }
  const io = board.getObjectByName('Motherboard I/O inserts') as Mesh
  const ports = new Box3().setFromObject(io)
  assert.ok(ports.min.y > layout.height / 2 - 1.415 && ports.max.y < layout.height / 2 - .005)
  assert.ok(ports.min.x > -.42 && ports.max.x < 0)
  const gold = board.getObjectByName('Motherboard gold contacts')!
  for (const row of [0, 2, 3]) {
    const y = layout.pcieY - row * .2032
    assert.ok(probe(gold, y, .55 - layout.depth / 2))
    assert.equal(!!probe(gold, y, .95 - layout.depth / 2), row === 0)
  }
  assert.equal(probe(gold, layout.pcieY - .2032, .55 - layout.depth / 2), undefined)
  const cap = board.getObjectByName('BOARD_SOCKET_CAP')!
  assert.ok(probe(cap, ...layout.socket))
  cap.removeFromParent()
  assert.ok(probe(board, ...layout.socket).point.x > -.07)
})

test('PRO B760M-P의 후면 실드는 금속판 사이로 각 단자 면을 노출한다', () => {
  const shield = createProB760Panel(false)
  const board = createBoardModel('proB760')
  const hit = (y: number, z: number) => new Raycaster(
    new Vector3(-z / 100, boardLayout.proB760.height / 2 - y / 100, -2), new Vector3(0, 0, 1))
  assert.ok(hit(60, 29).intersectObject(shield).length)
  for (const [y, z] of [[17, 6.3], [43.6, 3.6], [63.3, 3.6], [80.35, 6.2], [80.35, 20],
    [97.4, 4], [97.4, 11.7], [97.4, 19.3], [97.4, 27], [118.3, 21.53], [118.3, 11.61], [118.3, 3.36],
    [134.9, 6.57], [134.9, 16.51], [134.9, 26.45]]) {
    const ray = hit(y, z)
    assert.equal(ray.intersectObject(shield).length, 0)
    assert.ok(ray.intersectObject(board)[0]?.point.z < -1.19)
  }
})
