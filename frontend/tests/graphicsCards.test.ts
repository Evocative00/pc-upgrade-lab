import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three'
import { createGraphicsCard, createPowerLead, graphicsMount } from '../src/features/pc-viewer/graphicsCards.ts'
import { gpuPorts, gpuProfiles, type GpuKey } from '../src/features/pc-viewer/gpuProfiles.ts'

// 조립 좌표에서의 폭, 두께, 길이(mm), 팬 수, 8핀 수, HDMI 수, DP 수
const products = [
  ['ventus', [120, 41, 197], 2, 1, 1, 3],
  ['pulse', [111.25, 46.08, 240], 2, 1, 2, 1],
  ['ventus1660', [128, 42, 204], 2, 1, 1, 3],
  ['ventus3080', [120, 57, 305], 3, 2, 1, 3],
  ['challengerB580', [132, 41, 249], 2, 1, 1, 3],
  ['challengerA580', [132, 48, 271], 2, 2, 1, 3],
  ['pulse7900', [133.75, 52.67, 313], 3, 2, 2, 2],
  ['pulse9070', [120.25, 51.5, 280], 2, 2, 2, 2],
  ['pulse7600', [107.1, 44.07, 240], 2, 1, 1, 3],
] as const satisfies readonly [GpuKey, [number, number, number], number, number, number, number][]

for (const [style, mm, fanCount, powerCount, hdmi, dp] of products) {
  test(`${style} 8핀 플러그는 소켓에 밀착하고 슬리브는 팬을 피해 파워 커버의 홀로 내려간다`, () => {
    const { plug, plugs, center } = graphicsMount(style)
    const card = createGraphicsCard(style)
    card.position.copy(center)
    card.updateMatrixWorld(true)
    const rotors = card.children.filter(c => c.userData.fanAxis).map(f => new Box3().setFromObject(f))
    const lead = createPowerLead(style)
    assert.equal(plugs.length, powerCount)
    assert.equal(plugs[0], plug)
    for (const [i, socket] of plugs.entries()) {
      const hit = new Raycaster(socket.clone().add(new Vector3(.1, 0, 0)), new Vector3(-1, 0, 0))
        .intersectObject(lead)[0]
      assert.ok(hit.point.distanceTo(socket) < 1e-6)
      assert.ok(Math.abs(socket.z - plug.z + i * .22) < 1e-6)
      assert.ok(Math.abs(socket.x - center.x + mm[0] / 200) < 1e-6)
    }
    assert.ok(lead.material.bumpMap && lead.material.bumpMap === lead.material.roughnessMap)
    assert.equal(lead.material.bumpMap.generateMipmaps, true)
    const { position, uv } = lead.geometry.attributes
    assert.ok(uv.array.every(Number.isFinite))
    assert.ok(position.array.every(Number.isFinite))
    const p = new Vector3()
    let below = false
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i)
      assert.ok(!rotors.some(box => box.containsPoint(p)))
      // 공통 모델에서 덮개 아래까지 연장된 선은 케이블 홀 내부에 머문다.
      if (p.y <= 1.138) {
        assert.ok(p.x > .21 && p.x < .69 && p.z > .585 && p.z < 1.18)
        below = true
      }
    }
    assert.ok(below)
  })

  test(`${style}의 중심·외곽 치수와 팬·PCIe 접점 방향은 조립 좌표계를 따른다`, () => {
    const card = createGraphicsCard(style)
    assert.equal(gpuPorts(style).filter(port => port === 'HDMI').length, hdmi)
    assert.equal(gpuPorts(style).filter(port => port === 'DP').length, dp)
    const bounds = new Box3().setFromObject(card)
    const dimensions = bounds.getSize(new Vector3()).multiplyScalar(100)
    assert.ok(dimensions.distanceTo(new Vector3(...mm)) < 0.001)
    assert.ok(bounds.getCenter(new Vector3()).length() < 1e-5)
    const rotor = new Box3()
    for (const node of card.children) if (node.userData.fanAxis) rotor.expandByObject(node)
    assert.ok(rotor.max.y < 0)
    assert.ok(rotor.min.z < -0.8 && rotor.max.z > 0.8)
    const contacts = new Box3().setFromObject(card.getObjectByName(`${style}-gold`)!)
    assert.ok(contacts.max.x > bounds.max.x - 0.02)
    assert.ok(contacts.min.z < bounds.min.z + 0.01)
  })

  test(`${style}의 방열판과 팬 등 반복 부품은 재질별로 합쳐 렌더링한다`, () => {
    const card = createGraphicsCard(style)
    let calls = 0
    let triangles = 0
    card.traverse(batch => {
      if (!(batch instanceof Mesh)) return
      calls++
      assert.ok(batch.material instanceof MeshStandardMaterial)
      assert.ok(batch.material.name.startsWith('GPU ' + style))
      const { position, normal } = batch.geometry.attributes
      assert.equal(position.count, normal.count)
      assert.ok(position.array.every(Number.isFinite))
      assert.ok(normal.array.every(Number.isFinite))
      triangles += (batch.geometry.index?.count ?? position.count) / 3
    })
    assert.ok(calls <= 16)
    assert.ok(triangles < 25000)
  })

  test(`${style}는 모델별 팬 수와 회전축, 덮개 및 표시등을 따르고 날개 형상을 공유한다`, () => {
    const card = createGraphicsCard(style)
    const fans = card.children.filter(node => node.userData.fanAxis === 'y')
    assert.equal(fans.length, fanCount)
    assert.equal(!!card.getObjectByName(style + '-led'), style === 'challengerB580')
    const body = card.getObjectByName(style + '-body-print') as Mesh
    const vane = fans[0].getObjectByName(style + '-fan-rotor') as Mesh
    const centers = new Set<number>()
    for (const fan of fans) {
      centers.add(fan.position.z)
      assert.equal((fan.getObjectByName(style + '-fan-rotor') as Mesh).geometry, vane.geometry)
      const hub = fan.getObjectByName(style + '-hub-print') as Mesh
      assert.equal(hub.material, body.material)
      fan.rotation.y = Math.PI / 3
      fan.updateWorldMatrix(true, true)
      const center = new Box3().setFromObject(hub).getCenter(new Vector3())
      assert.ok(center.distanceTo(fan.position.clone().add(new Vector3(0, -.0521, 0))) < 1e-6)
    }
    assert.equal(centers.size, fanCount)
    const bounds = new Box3().setFromObject(card, true)
    assert.ok(bounds.getSize(new Vector3()).multiplyScalar(100).distanceTo(new Vector3(...mm)) < .001)
  })
}

test('전용 그래픽카드 제품의 치수와 회전·전원 테스트가 빠지지 않는다', () => {
  assert.deepEqual(new Set(products.map(([key]) => key)), new Set(Object.keys(gpuProfiles)))
})

for (const [style, mm] of [['ventus', [120, 41, 197]], ['pulse', [111.25, 46.08, 240]]] as const) {
  test(`${style}의 두 팬은 기하와 재질을 공유하되 허브 표기는 각 회전축을 따른다`, () => {
    const card = createGraphicsCard(style)
    const fans = card.children.filter(node => node.userData.fanAxis === 'y')
    assert.equal(fans.length, 2)
    const centers = style === 'ventus' ? [-.4595, .4795] : [-.56, .56]
    const body = card.getObjectByName(style + '-body-print')
    assert.ok(body instanceof Mesh)
    for (const [index, rotor] of fans.entries()) {
      const pivot = new Vector3(-.048, .057 - mm[1] / 200, centers[index])
      assert.ok(rotor.position.distanceTo(pivot) < 1e-6)
      const hub = rotor.getObjectByName(style + '-hub-print')
      assert.ok(hub instanceof Mesh)
      assert.equal(hub.material, body.material)
      for (const piece of rotor.children) {
        const other = fans[1 - index].getObjectByName(piece.name)
        assert.ok(piece instanceof Mesh && other instanceof Mesh)
        assert.notEqual(piece, other)
        assert.equal(piece.geometry, other.geometry)
        assert.equal(piece.material, other.material)
      }
      rotor.rotation.y = .76
      rotor.updateWorldMatrix(true, true)
      const discCenter = new Box3().setFromObject(hub).getCenter(new Vector3())
      assert.ok(discCenter.distanceTo(pivot.add(new Vector3(0, -.0521, 0))) < 1e-6)
      if (index === 0) assert.equal(fans[1].rotation.y, 0)
    }
    const bounds = new Box3().setFromObject(card, true)
    assert.ok(bounds.getSize(new Vector3()).multiplyScalar(100).distanceTo(new Vector3(...mm)) < .001)
    const { center, plug } = graphicsMount(style)
    assert.ok(Math.abs(plug.x - center.x - bounds.min.x) < 1e-6)
  })

  test(`${style} 후면 배기구는 방열판까지 뚫려 있으며 테두리는 닫혀 있다`, () => {
    const card = createGraphicsCard(style)
    const plate = card.getObjectByName(style + '-shroud')!
    const z = style === 'ventus' ? .8 : .89
    const through = (x: number) => new Raycaster(new Vector3(x, 1, z), new Vector3(0, -1, 0))
      .intersectObject(plate)[0]?.point.y
    assert.ok(through(.35) > .18)
    assert.ok((through(style === 'ventus' ? .12 : -.04) ?? 0) < .18)
  })
}
