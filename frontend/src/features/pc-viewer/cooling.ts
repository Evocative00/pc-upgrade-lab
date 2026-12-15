import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Group,
  Mesh, MeshStandardMaterial, Path, Shape, TubeGeometry, Vector2, Vector3,
} from 'three'
import type { Object3D } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const finishes = {
  'Satin tower cap': [0x25282e, .54, .39],
  'Anodized ribs': [0x41454c, .55, .38],
  'Nickel heatpipes': [0xbec3c7, .78, .26],
  'Aluminium fins': [0x646a71, .69, .47],
  'Fan housing': [0x1e2126, .22, .47],
  'Mounting rubber': [0x111318, .08, .72],
  'Steel hardware': [0x767d85, .64, .36],
} as const
type Finish = keyof typeof finishes
type Point = [number, number, number]
const quarter = Math.PI / 2
const sides = [-1, 1]

// 정지 부품은 재질별로 묶고, 회전하는 날개만 별도의 그리기 단위로 둔다.
function fabrication() {
  const batches = new Map<Finish, BufferGeometry[]>()
  function add(name: Finish, geometry: BufferGeometry) {
    const parts = batches.get(name) ?? []
    const flat = geometry.index ? geometry.toNonIndexed() : geometry
    if (flat !== geometry) geometry.dispose()
    flat.deleteAttribute('uv')
    parts.push(flat)
    batches.set(name, parts)
  }
  function box(name: Finish, center: Point, size: Point) {
    add(name, new BoxGeometry(...size).translate(...center))
  }
  function stud(name: Finish, center: Point, radius: number, depth: number, axis: 'x' | 'z' = 'x') {
    const shape = new CylinderGeometry(radius, radius, depth, 24)
    if (axis === 'x') shape.rotateZ(quarter)
    else shape.rotateX(quarter)
    add(name, shape.translate(...center))
  }
  function wire(name: Finish, radius: number, points: Point[], segments = 28) {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)))
    add(name, new TubeGeometry(curve, segments, radius, 10))
  }
  function finish(target: Object3D) {
    for (const [name, parts] of batches) {
      const [color, metalness, roughness] = finishes[name]
      const material = new MeshStandardMaterial({ name, color, metalness, roughness })
      const mesh = new Mesh(mergeGeometries(parts), material)
      mesh.name = name
      target.add(mesh)
      for (const part of parts) part.dispose()
    }
    batches.clear()
  }
  return { add, box, stud, wire, finish }
}

// CPU 접촉면 x=.517과 메인보드 마운트 z=±.52를 기준으로 한 단일 타워.
// 로컬 원점은 CPU 금속판 중앙에서 x만 0으로 옮긴 점이다. 1단위 ≈ 100mm.
function tower() {
  const node = new Group()
  node.name = 'Single tower'
  const { add, box, stud, wire, finish } = fabrication()
  box('Nickel heatpipes', [.46, 0, 0], [.114, .59, .55])
  box('Steel hardware', [.38, 0, 0], [.046, .16, 1.15])
  for (const z of [-.52, .52]) {
    stud('Steel hardware', [.449, 0, z], .019, .23)
    stud('Nickel heatpipes', [.338, 0, z], .042, .038)
    box('Mounting rubber', [.318, 0, z], [.003, .05, .01])
    box('Mounting rubber', [.318, 0, z], [.003, .01, .05])
    const spring: Point[] = Array.from({ length: 73 }, (_, i) => [
      .409 + i * .002, .034 * Math.cos(i * Math.PI / 6), z + .034 * Math.sin(i * Math.PI / 6),
    ])
    wire('Steel hardware', .007, spring, 72)
  }

  // 도금 U자관 4개가 베이스를 지나 양쪽으로 꺾여 방열핀과 상판을 관통한다.
  for (const z of [-.21, -.07, .07, .21]) {
    const spread = Math.abs(z) > .1 ? .34 : .424
    for (const s of sides) {
      const y = s * spread
      wire('Nickel heatpipes', .03, [
        [.46, .22 * s, z], [.445, y - s * .045, z], [.39, y, z], [.30, y, z], [.21, y, z],
      ])
      stud('Nickel heatpipes', [-.332, y, z], .03, 1.09)
      stud('Steel hardware', [-.891, y, z], .046, .024)
      stud('Nickel heatpipes', [-.904, y, z], .034, .036)
      stud('Steel hardware', [-.924, y, z], .025, .006)
    }
  }
  // 판의 2D 좌표는 (-Z, Y) 순서. 가장자리 홈이 팬 클립의 체결선이다.
  const outline = new Shape([
    [-.315, -.545], [-.262, -.6], [-.09, -.6], [-.072, -.578], [-.045, -.578], [-.03, -.6],
    [.26, -.6], [.315, -.545], [.315, -.135], [.298, -.11], [.298, .11], [.315, .135],
    [.315, .545], [.26, .6], [-.03, .6], [-.045, .578], [-.072, .578], [-.09, .6],
    [-.262, .6], [-.315, .545],
  ].map(([u, v]) => new Vector2(u, v)))
  const fin = new ExtrudeGeometry(outline, { depth: .007, bevelEnabled: false }).rotateY(quarter)
  for (let i = 0; i < 49; i++) add('Aluminium fins', fin.clone().translate(-.836 + i * .0215, 0, 0))
  fin.dispose()
  add('Satin tower cap', new ExtrudeGeometry(outline, {
    depth: .035, bevelSize: .008, bevelThickness: .008, bevelSegments: 2,
  }).rotateY(quarter).translate(-.878, 0, 0))
  for (const s of sides) {
    stud('Steel hardware', [-.889, .526 * s, 0], .026, .012)
    box('Mounting rubber', [-.896, .526 * s, 0], [.003, .028, .007])
    box('Mounting rubber', [-.896, .526 * s, 0], [.003, .007, .028])
    for (let i = 0; i < 3; i++) {
      box('Anodized ribs', [-.888, 0, s * (.245 - .026 * i)], [.007, .49 - .055 * i, .009])
    }
  }
  finish(node)
  return node
}

function surface(rig: Object3D, name: string) {
  const mesh = rig.children.find(child => child instanceof Mesh && child.material.name === name)
  if (!(mesh instanceof Mesh)) throw new Error(`팬 재질 누락 · ${name}`)
  return mesh
}

// GLB 후면 팬의 단일 회전자와 LED를 공유한다. 흡기면은 +Z, 모터 지지대는 -Z.
function axialFan(rear: Object3D) {
  const node = new Group()
  const rotor = surface(rear, 'Dark swept fan blades').clone()
  rotor.name = 'Axial rotor'
  rotor.position.z = -.036
  rotor.scale.set(1.13, 1.13, 1.28)
  rotor.userData.fanAxis = 'z'
  const led = surface(rear, 'Ice-blue fan diffuser').clone()
  led.scale.set(1.11, 1.11, 1)
  led.position.z = .087
  node.add(rotor, led)
  const { add, box, stud, finish } = fabrication()
  const frame = new Shape([
    [-.56, -.49], [-.49, -.56], [.49, -.56], [.56, -.49],
    [.56, .49], [.49, .56], [-.49, .56], [-.56, .49], [-.56, -.49],
  ].map(([x, y]) => new Vector2(x, y)))
  frame.holes.push(new Path().absarc(0, 0, .497, 0, Math.PI * 2, true))
  add('Fan housing', new ExtrudeGeometry(frame, {
    depth: .19, bevelSize: .009, bevelThickness: .009, bevelSegments: 2, curveSegments: 32,
  }).translate(0, 0, -.079))
  stud('Fan housing', [0, 0, .008], .149, .178, 'z')
  stud('Mounting rubber', [0, 0, .1], .128, .01, 'z')
  stud('Steel hardware', [0, 0, .106], .056, .006, 'z')
  for (let i = 0; i < 4; i++) {
    add('Fan housing', new BoxGeometry(.415, .036, .028)
      .translate(.306, .053, -.064).rotateZ(quarter * i + .58))
  }
  for (const x of [-.48, .48]) for (const y of [-.48, .48]) {
    stud('Mounting rubber', [x, y, .122], .064, .016, 'z')
    stud('Steel hardware', [x, y, .131], .029, .013, 'z')
    box('Mounting rubber', [x, y, .138], [.036, .008, .003])
    box('Mounting rubber', [x, y, .138], [.008, .036, .003])
  }
  finish(node)
  return node
}

function rails(front: Object3D, rear: Object3D) {
  const { box, finish } = fabrication()
  for (const s of sides) {
    box('Steel hardware', [.48 * s, 0, -.101], [.085, 1.34, .028])
  }
  finish(rear)
  for (const s of sides) {
    box('Fan housing', [.48 * s, 0, -.101], [.08, 3.42, .028])
    for (const y of [-1.63, -.67, -.48, .48, .67, 1.63]) {
      box('Fan housing', [.572 * s, y, -.101], [.225, .067, .028])
      box('Fan housing', [.67 * s, y, .066], [.029, .067, .35])
      box('Fan housing', [.72 * s, y, .234], [.12, .067, .028])
    }
  }
  finish(front)
}

export function installCooling(asset: Group) {
  const cooler = asset.getObjectByName('RIG_CPU_COOLER')!
  if (cooler.getObjectByName('Single tower')) return
  const cpuFan = asset.getObjectByName('RIG_CPU_COOLER_FAN')!
  const front = asset.getObjectByName('RIG_CASE_FRONT_FANS')!
  const rear = asset.getObjectByName('RIG_CASE_REAR_FAN')!
  const fan = axialFan(rear)
  // GLB 피벗은 그대로 두고 첫 렌더링 전에 자식만 교체한다. 복제본은 기하·재질을 공유한다.
  rear.clear().add(fan)
  front.clear()
  for (const y of [-1.15, 0, 1.15]) {
    const intake = fan.clone()
    intake.position.y = y
    front.add(intake)
  }
  const sink = tower()
  sink.position.set(0, 3.53, -.4).sub(cooler.position)
  cooler.clear().add(sink)
  const push = fan.clone()
  push.remove(surface(push, 'Ice-blue fan diffuser'))
  push.scale.setScalar(1.06)
  push.position.set(-.285, 3.53, .008).sub(cpuFan.position)
  cpuFan.clear().add(push)
  const clips = new Group()
  clips.name = 'Tower fan clips'
  clips.position.set(0, 3.53, 0).sub(cpuFan.position)
  const { wire, finish } = fabrication()
  for (const s of sides) {
    wire('Steel hardware', .009, [
      [-.795, s * .51, .15], [-.795, s * .611, .12], [-.795, s * .62, -.116],
      [-.65, s * .62, -.34], [-.575, s * .588, -.34], [-.51, s * .588, -.34],
      [-.06, s * .588, -.34], [.005, s * .588, -.34],
      [.08, s * .62, -.34], [.225, s * .62, -.116], [.225, s * .611, .12], [.225, s * .51, .15],
    ], 52)
  }
  finish(clips)
  cpuFan.add(clips)
  rails(front, rear)
}
