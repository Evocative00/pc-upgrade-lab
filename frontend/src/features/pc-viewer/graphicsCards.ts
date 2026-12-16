import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { geometryBatches } from './geometryBatches.ts'
import { sleeveMaterial, sleeveTube } from './powerRouting.ts'
import { gpuPorts, gpuProfiles, type GpuKey } from './gpuProfiles.ts'

type Style = GpuKey
type Point = [number, number]

// 정면 사진에서 읽은 근사값. 팬 중심과 날개 끝 사이의 간격은 회전 중에도 유지한다.
const rotors = {
  ventus: { radius: 43.6, blades: 9 },
  pulse: { radius: 44.4, blades: 11 },
  ventus1660: { radius: 43.1, blades: 14 },
  ventus3080: { radius: 43.2, blades: 14 },
  challengerB580: { radius: 50.5, blades: 11 },
  challengerA580: { radius: 50.8, blades: 11 },
  pulse7900: { radius: 44.8, blades: 9 },
  pulse9070: { radius: 50.8, blades: 7 },
  pulse7600: { radius: 43.2, blades: 9 },
} satisfies Record<Style, { radius: number; blades: number }>

function sockets(style: Style) {
  const { length, powerInset, powerCount } = gpuProfiles[style]
  return Array.from({ length: powerCount }, (_, i) => length / 2 - powerInset - i * 22)
}

// 로컬 좌표는 팬을 마주 본 제품 사진 기준 mm. 오른쪽은 길이, 위는 보조전원, 앞은 흡기면이다.
const intoCase = new THREE.Matrix4().set(
  0, -0.01, 0, 0,
  0, 0, -0.01, 0,
  0.01, 0, 0, 0,
  0, 0, 0, 1,
)

const finishes = {
  shroud: [0x22252a, 0.09, 0.61],
  recess: [0x0c0e12, 0.15, 0.69],
  rotor: [0x17191d, 0.08, 0.35],
  plate: [0x434951, 0.54, 0.42],
  silver: [0xb1b9c1, 0.62, 0.35],
  pearl: [0xe4e9ef, 0.42, 0.32],
  fins: [0x727b85, 0.63, 0.48],
  gold: [0xe9ac4c, 0.64, 0.38],
  red: [0xde2538, 0.26, 0.39],
  led: [0x36dec9, 0.12, 0.24],
} as const
type Finish = keyof typeof finishes

// 재질마다 한 번만 그린다. 조립에 사용한 개별 객체와 GPU 업로드용 지오메트리를 공유하지 않는다.
function metalwork(style: Style) {
  const { add, merge } = geometryBatches<Finish>({ discardUv: true })
  const materials = new Map<Finish, THREE.MeshStandardMaterial>()
  function box(finish: Finish, x: number, y: number, z: number, dx: number, dy: number, dz: number, tilt = 0) {
    add(finish, new THREE.BoxGeometry(dx, dy, dz).rotateZ(tilt).translate(x, y, z))
  }
  function cylinder(finish: Finish, x: number, y: number, z: number, radius: number, height: number, segments = 36) {
    add(finish, new THREE.CylinderGeometry(radius, radius, height, segments).rotateX(Math.PI / 2).translate(x, y, z))
  }
  function ring(finish: Finish, x: number, y: number, z: number, radius: number, thickness: number) {
    add(finish, new THREE.TorusGeometry(radius, thickness, 6, 64).translate(x, y, z))
  }
  function press(finish: Finish, contour: Point[], z: number, thickness: number, bevel = 0, holes: THREE.Path[] = []) {
    const shape = new THREE.Shape(contour.map(([x, y]) => new THREE.Vector2(x, y)))
    shape.holes = holes
    add(finish, new THREE.ExtrudeGeometry(shape, {
      depth: thickness - 2 * bevel, bevelEnabled: bevel > 0, bevelSegments: 1,
      bevelSize: bevel, bevelThickness: bevel, curveSegments: 32,
    }).translate(0, 0, z + bevel))
  }
  function screw(x: number, y: number, z: number, face: 1 | -1) {
    cylinder('recess', x, y, z, 2.55, 0.22, 14)
    cylinder('fins', x, y, z + face * 0.2, 1.76, 0.35, 12)
    for (const angle of [0.38, 1.95]) box('recess', x, y, z + face * 0.39, 2.45, 0.5, 0.08, angle)
  }
  function assemble(name: string) {
    const group = new THREE.Group()
    group.name = name
    for (const [finish, geometry] of merge()) {
      geometry.applyMatrix4(intoCase)
      let material = materials.get(finish)
      if (!material) {
        const [color, metalness, roughness] = finishes[finish]
        material = new THREE.MeshStandardMaterial({ color, metalness, roughness })
        material.name = `GPU ${style} ${finish}`
        if (finish === 'led') {
          // Challenger의 확산판 한 장에서 청록색이 연두색으로 넘어간다.
          const positions = geometry.getAttribute('position')
          const colors = []
          const start = new THREE.Color(0x12cde8), end = new THREE.Color(0xa8ec37)
          const color = new THREE.Color()
          const bounds = new THREE.Box3().setFromBufferAttribute(positions as THREE.BufferAttribute)
          for (let i = 0; i < positions.count; i++) {
            const t = (positions.getZ(i) - bounds.min.z) / (bounds.max.z - bounds.min.z)
            color.lerpColors(start, end, t)
            colors.push(color.r, color.g, color.b)
          }
          geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
          material.vertexColors = true
          material.color.setHex(0xffffff)
          material.emissive.setHex(0x094142)
        }
        if (finish === 'rotor' && style === 'pulse') material.roughness = .26
        materials.set(finish, material)
      }
      const mesh = new THREE.Mesh(geometry, material)
      mesh.name = name + '-' + finish
      group.add(mesh)
    }
    return group
  }
  return { add, box, cylinder, ring, press, screw, assemble }
}

type Tools = ReturnType<typeof metalwork>

// 반지름을 따라 비틀림과 굽힘이 달라지는 익형. 단면의 윗면과 아랫면을 이어 얇은 모서리를 만든다.
function blade(radius: number, blades: number, style: Style) {
  const vertices: number[] = [], indices: number[] = []
  const compact = gpuProfiles[style].fans === 3 || blades > 11
  const rings = compact ? 7 : 8, steps = compact ? 9 : 12
  for (let i = 0; i <= rings; i++) {
    const t = i / rings
    for (let j = 0; j < steps; j++) {
      const theta = j / steps * Math.PI * 2
      const chord = Math.cos(theta)
      const r = 13 + (radius - 13) * t
      const sweep = style === 'ventus' ? .43 * t * t - .08 * t : .51 * t - .09 * Math.sin(t * Math.PI)
      const angle = sweep + chord * (.99 - (style === 'ventus' ? .29 : .19) * t) * Math.PI / blades
      const tip = style === 'ventus' ? 1.15 * t ** 5 : .6 * Math.sin(t * Math.PI)
      const height = (3.85 - 1.2 * t) * chord + 1.15 * (1 - chord * chord) + 0.58 * Math.sin(theta) + tip
      vertices.push(r * Math.cos(angle), r * Math.sin(angle), height)
      if (i === rings) continue
      const current = i * steps + j, next = i * steps + (j + 1) % steps
      indices.push(current, next, current + steps, next, next + steps, current + steps)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// 회전축은 허브의 정중앙이다. 양쪽 팬이 기하와 재질을 공유하고 변환만 따로 갖는다.
function fan(tool: Tools, radius: number, style: Style) {
  const count = rotors[style].blades
  const vane = blade(radius, count, style)
  for (let i = 0; i < count; i++) {
    const angle = i * Math.PI * 2 / count
    tool.add('rotor', vane.clone().rotateZ(angle))
  }
  vane.dispose()
  // TORX 5.0의 3분할 아치와 신형 PULSE의 외곽 링. 구형 TORX는 날개 끝이 열려 있다.
  const arcs = style === 'ventus' ? 3 : style === 'pulse' || style === 'pulse9070' ? 1 : 0
  for (let i = 0; i < arcs; i++) {
    const start = i * 2 * Math.PI / arcs + 0.09
    const sweep = Math.PI * 2 / arcs - (arcs > 1 ? 0.2 : 0)
    const wall = new THREE.CylinderGeometry(radius, radius, 6.6, 72 / arcs, 1, true, 0, sweep)
      .rotateX(Math.PI / 2).rotateZ(start + Math.PI / 2)
    tool.add('rotor', wall)
    tool.add('rotor', new THREE.TorusGeometry(radius, 0.66, 6, 72 / arcs, sweep).rotateZ(start).translate(0, 0, 3.2))
  }
  tool.cylinder('rotor', 0, 0, -.6, 15.1, 9.8, 64)
  tool.ring('rotor', 0, 0, 4.3, 13.25, .36)
  const cap = style === 'ventus' || style === 'pulse9070' ? 'silver' : 'rotor'
  tool.cylinder(cap, 0, 0, 4.64, 12.2, .72, 64)
  if (style === 'ventus' || style === 'pulse') tool.ring(style === 'pulse' ? 'red' : 'silver', 0, 0, 4.87, 12.05, .28)
  const group = tool.assemble(style + '-fan')
  group.userData.fanAxis = 'y'
  return group
}

function shroud(tool: Tools, style: Style) {
  const { length, width, height, fans } = gpuProfiles[style]
  const ventus = style === 'ventus'
  const z = height / 2, mid = 4.8, { radius } = rotors[style]
  const u = length / 2 - 1.3, v = width / 2 - 6.2
  const pitch = style === 'ventus1660' ? 94 : fans === 3 ? (length - 106) / 2 : Math.min(119, length - 125)
  const centers = ventus ? [-45.95, 47.95] : style === 'pulse' ? [-56, 56]
    : Array.from({ length: fans }, (_, i) => (i - (fans - 1) / 2) * pitch)
  const holes = centers.map(x => {
    const hole = new THREE.Path()
    hole.absarc(x, mid, radius + 2.3, 0, 2 * Math.PI, true)
    return hole
  })
  const contour: Point[] = [
    [-u + 2, mid + v - 11], [-u + 12, mid + v], [u - 16, mid + v], [u, mid + v - 12],
    [u, mid - v + 10], [u - 11, mid - v], [-u + 13, mid - v], [-u + 2, mid - v + 10],
  ]
  tool.press(ventus ? 'silver' : 'shroud', contour, z - 13.6, 12.2, 0.74, holes)
  for (const x of centers) {
    tool.ring('recess', x, mid, z - 2.1, radius + 1.87, 0.75)
    if (ventus) {
      // 은색 림이 팬을 감싸다가 네 모서리의 절곡선으로 이어진다.
      tool.ring('pearl', x, mid, z - 1.33, radius + 2.78, .66)
      for (const angle of [.44, 1.98, 3.58, 5.12]) {
        const arc = new THREE.TorusGeometry(radius + 4.55, .58, 5, 16, .70)
        tool.add('pearl', arc.rotateZ(angle).translate(x, mid, z - 1.22))
      }
    }
  }

  if (style !== 'ventus' && style !== 'pulse') {
    facePanels(tool, style, centers, radius, u, v, mid, z)
    return { centers, radius, mid }
  }
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      const reflect = (points: Point[]): Point[] => points.map(([x, y]) => [x * a, mid + y * b])
      // 사각 모서리의 사선 패널과 상하 절개선은 모델별 비율로 분리한다.
      if (ventus) {
        tool.press('pearl', reflect([[u - 5, 25], [u - 5, v - 12], [u - 17, v - 2],
          [u - 38, v - 2], [u - 21, v - 6], [u - 11, v - 15]]), z - 1.46, 1.46, .43)
        tool.press('plate', reflect([[u - 4, 31], [u - 4, v - 12], [u - 16, v - 2],
          [u - 23, v - 2], [u - 15, v - 5], [u - 6, v - 13]]), z - 1.46, 1.14, .24)
        tool.press('pearl', reflect([[1, 24], [10, 39], [30, v - 1], [19, v - 1],
          [7, 44], [1, 34]]), z - 1.46, 1.44, .41)
        for (let i = 0; i < 3; i++) tool.box('plate', a * (2.5 + 2.7 * i), mid + b * 49, z - 1.31, .9, 6, .32, .42 * a * b)
      } else {
        tool.press('recess', reflect([[u - 1, 11], [u - 1, v - 13], [u - 17, v - 1],
          [u - 43, v - 1], [u - 30, v - 9], [u - 17, 13]]), z - 1.42, 1.12, 0.35)
        tool.press('red', reflect([[u - 2.6, 14], [u - 2.6, v - 14], [u - 18, v - 2],
          [u - 38, v - 2], [u - 35, v - 4], [u - 19, v - 4], [u - 5, v - 15], [u - 5, 17]]), z - 0.34, 0.34)
        for (let i = 0; i < 3; i++) tool.box('plate', a * (u - 10 - i * 2.6), mid + b * 22, z - 0.12, 1, 11, 0.24, -a * b * 0.48)
      }
    }
    tool.screw(ventus ? 0 : -7 * a, mid + a * 12, z - 1.2, 1)
  }
  if (!ventus) {
    tool.press('plate', [[-6, mid - v], [-2, mid - v], [5, mid + v - 3], [0, mid + v - 3]], z - 1.43, 1.03, 0.32)
    tool.box('red', 3.2, mid + 20, z - 0.28, 1.2, 48, 0.47, -0.068)
  }
  return { centers, radius, mid }
}

// 장착면과 방열판은 공유하되, 외장 판금은 팬의 개수·위치와 각 시리즈의 절곡선을 따른다.
function facePanels(tool: Tools, style: Style, centers: number[], radius: number,
  u: number, v: number, mid: number, z: number) {
  const front = z - 1.43
  if (style === 'ventus1660') {
    for (const x of centers) {
      const cutout = new THREE.Path()
      cutout.absarc(x, mid, radius + 2.25, 0, Math.PI * 2, true)
      const span = 46.6, edge = 20.5
      tool.press('silver', [
        [x - span, mid - edge], [x - edge, mid - span], [x + edge, mid - span], [x + span, mid - edge],
        [x + span, mid + edge], [x + edge, mid + span], [x - edge, mid + span], [x - span, mid + edge],
      ], front, 1.34, .24, [cutout])
      for (const sign of [-1, 1]) {
        for (let i = -4; i <= 4; i++) {
          tool.box('pearl', x + i * 2.9, mid + sign * 45.9, z - .12, .54, 1.5, .23, .15)
        }
      }
    }
  }
  for (const sign of [-1, 1]) {
    const panel = (finish: Finish, pts: Point[], depth = 1.2) => {
      tool.press(finish, pts.map(([x, y]) => [x, mid + sign * y]), front, depth, .15)
    }
    const y = mid + sign * (v - 4)
    if (style === 'ventus1660') {
      panel('recess', [[-22, v - 1], [22, v - 1], [7, 30], [-7, 30]])
      panel('plate', [[-12, v - 4], [12, v - 4], [7, v - 10], [-7, v - 10]], 1.4)
      for (const a of [-1, 1]) panel('silver', [[a * (u - 5), v - 21], [a * (u - 16), v - 4],
        [a * (u - 34), v - 3], [a * (u - 26), v - 8]])
    } else if (style === 'ventus3080') {
      for (const x of [centers[0] / 2, centers[2] / 2]) {
        panel('plate', [[x - 34, v - 1], [x - 21, v - 1], [x, 27], [x + 21, v - 1],
          [x + 34, v - 1], [x + 14, 35], [x, 10], [x - 14, 35]])
        panel('recess', [[x - 15, v - 3], [x + 15, v - 3], [x, v - 21]])
        panel('fins', [[x - 9, v - 6], [x + 9, v - 6], [x, v - 16]], 1.36)
      }
      panel('silver', [[sign * (u - 39), v - 1], [sign * (u - 14), v - 1],
        [sign * (u - 4), v - 11], [sign * (u - 4), 16], [sign * (u - 16), 35]])
    } else if (style === 'challengerB580' || style === 'challengerA580') {
      const b580 = style === 'challengerB580'
      panel('plate', [[-35, v - 2], [20, v - 2], [3, 27], [-19, 43]], .8)
      panel('recess', [[-13, v - 4], [20, v - 4], [5, 34]], 1.12)
      for (const side of [-1, 1]) {
        panel('plate', [[side * (u - 4), 24], [side * (u - 4), v - 13],
          [side * (u - 17), v - 3], [side * (u - 49), v - 3], [side * (u - 25), v - 10]])
      }
      if (b580) {
        for (let i = 0; i < 4; i++) tool.box('pearl', sign * (u - 21 - i * 4), y - sign * 7, z - .45, 2, 6, .64, -.68)
        if (sign > 0) tool.box('led', -u + 31, y, z - .33, 33, 2.55, .52, .02)
      } else {
        for (let i = 0; i < 3; i++) tool.box('recess', sign * (4 + i * 3), mid + sign * 22, z - .86, .98, 29, .46, -.39)
      }
    } else if (style === 'pulse7900') {
      tool.box('red', 0, y, front + .38, u * 2 - 36, 1.16, .78)
      for (const x of [centers[0] / 2, centers[2] / 2]) {
        panel('recess', [[x - 24, v - 7], [x + 24, v - 7], [x + 6, 29], [x - 6, 29]])
        for (let i = -2; i <= 2; i++) tool.box('plate', x + i * 4, y - sign * 12, z - .26, 1, 10, .35, -.55)
      }
    } else {
      const is9070 = style === 'pulse9070'
      panel('plate', [[-sign * 26, v - 2], [sign * 7, v - 2], [sign * 6, 12], [-sign * 8, 34]], .75)
      if (is9070) {
        // 9070의 가는 꺾은선과 경사진 홈을 7600의 세 줄 그래픽과 분리한다.
        for (let i = 0; i < 4; i++) tool.box('recess', sign * (i * 4 - 10), mid + sign * 39, z - .49, 1.6, 11, .7, -.54)
        panel('red', [[.55, 0], [sign * 6 + .55, 23], [sign * 45 + .8, v - 4],
          [sign * 45 - .8, v - 4], [sign * 6 - .55, 23], [-.55, 0]], 1.1)
      } else for (let i = -1; i <= 1; i++) {
        const start = i * 3
        const end = sign * 14 + start
        panel('red', [[start, 0], [end, v - 2], [end + 1, v - 2], [start + 1, 0]], 1.1)
      }
      const line = u - 46
      tool.box('red', sign * (line / 2 + 25), y, front + .3, line, .94, .65)
    }
    // 고정 나사는 팬 사이의 덮개에 놓아 회전 날개와 겹치지 않게 한다.
    for (let i = 1; i < centers.length; i++) {
      tool.screw((centers[i - 1] + centers[i]) / 2, mid + sign * 17, z - .43, 1)
    }
  }
}

function pcb(tool: Tools, style: Style, contactStartMm: number) {
  const { length, width, height } = gpuProfiles[style]
  const u = length / 2, v = width / 2, z = -height / 2 + 5.4
  const inputs = sockets(style)
  const notch = inputs[0], left = inputs[inputs.length - 1]
  const end = style === 'ventus1660' ? u - 4 : notch + 15

  // PCB·PCIe 에지 접점과 2×4 보조전원 하우징.
  tool.box('recess', (end - u + 2) / 2, 3, z, end + u - 2, width - 13.6, 1.55)
  for (const [offset, pads] of [[contactStartMm, 11], [contactStartMm + 13.5, 71]]) {
    const start = -u + offset
    tool.box('shroud', start + pads / 2, -v + 5, z, pads + 1, 10, 1.52)
    for (let i = 0; i < pads; i++) tool.box('gold', start + i + 0.5, -v + 3.75, z, 0.67, 6.3, 1.59)
  }
  for (const socket of inputs) {
    tool.box('recess', socket, v - 8.1, z + 6, 19, 15.35, 11.5)
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
      const x = socket + (i - 1.5) * 4.25
      tool.box('plate', x, v - 0.54, z + 6 + side * 2.2, 3.8, 0.64, 3.8)
      tool.box('recess', x, v - 0.22, z + 6 + side * 2.2, 3.04, 0.4, 3.04)
      tool.box('gold', x, v - 0.12, z + 6 + side * 2.2, 0.93, 0.24, 0.93)
    }
  }

  const ventus = style === 'ventus'
  const back = -height / 2
  const holes: THREE.Path[] = []
  // 백플레이트의 관통 배기구 뒤로 방열판이 실제로 드러난다.
  function vent(points: Point[]) {
    holes.push(new THREE.Path(points.map(([x, y]) => new THREE.Vector2(x, y))))
  }
  if (ventus) {
    vent([[end + 4, -31], [u - 15, -31], [u - 7, -23], [u - 7, 11], [end + 4, -9]])
    vent([[end + 4, -4], [u - 7, 16], [u - 7, 41], [u - 14, 48], [end + 4, 48]])
  } else if (style === 'pulse9070') {
    const cx = (end + u) / 2
    for (let i = -3; i <= 3; i++) {
      const y = i * 10 + 6
      const r = 19 * Math.sqrt(1 - (i / 3.6) ** 2)
      vent([[cx - r, y - 3.4], [cx + r, y - 3.4], [cx + r, y + 3.4], [cx - r, y + 3.4]])
    }
  } else if (style !== 'ventus1660') {
    for (let i = 0; i < 5; i++) {
      const y = -25 + i * 14
      vent([[end + 3, y + 1], [u - 9, y - 9], [u - 9, y + 1], [end + 3, y + 11]])
    }
  }
  const plate: Point[] = [
    [-u + 2, v - 3], [left - 13, v - 3], [left - 13, v - 19], [notch + 13, v - 19],
    [notch + 13, v - 3], [u - 14, v - 3], [u - 2, v - 14], [u - 2, -v + 20],
    [u - 12, -v + 11], [-u + 2, -v + 11],
  ]
  tool.press('shroud', plate, back + 0.6, 1.84, 0.42, holes)
  const mount = -u + 78
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    tool.screw(mount + i * 23, 4 + j * 23, back + 0.52, -1)
    tool.screw(i < 0 ? -u + 10 : end - 12, 2 + j * 34, back + 0.52, -1)
  }
  if (style === 'ventus1660') {
    for (const dy of [0, 6]) {
      const y = dy - 9
      tool.box('silver', -46, y, back + .35, 94, 1.15, .42)
      tool.box('silver', 10, y - 5, back + .35, 22, 1.15, .42, -.48)
      tool.box('silver', 33, y - 10, back + .35, 27, 1.15, .42)
      tool.box('silver', 59, y - 17, back + .35, 30, 1.15, .42, -.48)
    }
  } else if (style === 'pulse9070') {
    for (let i = -2; i <= 2; i++) tool.box('red', -u + 39 + i * 6, 3, back + .35, 1, 69, .52, .67)
  } else if (ventus || style === 'ventus3080' || style.startsWith('challenger')) {
    for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
      const x = side === 1 ? -u + 12 : end - 55
      tool.box('plate', x + i * 4.1, 4 + side * 38, back + 0.43, 1.4, 14, 0.44, 0.54)
    }
    for (let i = 0; i < 4; i++) tool.box('plate', mount + 41 + i * 4, 16, back + .46, 1.3, 15, .43, -.54)
  } else {
    // 도장 패턴은 원본 상표 그래픽과 분리해 기하 선으로만 표현한다.
    tool.press('red', [[-u + 4, 6], [mount - 17, 6], [mount - 8, 17], [mount + 2, -9], [mount + 11, 6],
      [end - 12, 6], [end, 18], [end - 14, 9], [mount + 13, 9], [mount + 2, -3],
      [mount - 9, 23], [mount - 19, 9], [-u + 4, 9]], back + 0.1, 0.56)
    for (let i = 0; i < 4; i++) tool.box('plate', -u + 27 + 6 * i, -26, back + 0.44, 2.6, 21, 0.48, -0.68)
    tool.box('red', end + 8, -38, back + 0.4, 16, 1.85, 0.55)
    if (style !== 'pulse') {
      const frame = style === 'pulse7900' ? 'fins' : 'recess'
      for (const side of [-1, 1]) {
        tool.box(frame, mount, 4, back + .31, 61, 4.2, .51, side * Math.PI / 4)
        tool.box(frame, mount + 13 * side, 4, back + .37, 2.8, 25, .46)
        tool.box(frame, mount, 4 + 13 * side, back + .37, 25, 2.8, .46)
      }
    }
  }
  // 부품 식별 스티커의 미세 인쇄 패턴. 임의 일련번호를 만들지 않는다.
  tool.box('silver', mount - 5, -v + 17, back + 0.42, 43, 7, 0.5)
  for (let i = 0; i < 24; i++) {
    tool.box('recess', mount - 23 + i, -v + 17, back + 0.05, i % 3 ? 0.36 : 0.8, 4.2, 0.1)
  }
}

function radiator(tool: Tools, style: Style) {
  const { length, width, height } = gpuProfiles[style]
  const u = length / 2, v = width / 2, back = -height / 2
  const front = height / 2 - 14
  const lower = back + 9
  const span = front - lower
  const center = (front + lower) / 2
  const ventus = style.startsWith('ventus')
  const trim = style.startsWith('pulse') ? 'red' : 'silver'
  const inputs = sockets(style), notch = inputs[inputs.length - 1]
  // 핀 끝을 차례로 절곡한 방열판과 그 사이를 통과하는 열전달관.
  for (let x = -u + 7; x < u - 5; x += 1.9) {
    if (Math.abs(x + 4) < 2) continue
    const cut = inputs.some(socket => Math.abs(x - socket) < 11) ? 15 : 0
    tool.box('fins', x, 5 - cut / 2, center, 0.58, width - 21 - cut, span)
  }
  for (const y of ventus ? [-24, 29] : [-24, 4, 30]) {
    const pipe = new THREE.CylinderGeometry(2.65, 2.65, length - 14, 10).rotateZ(Math.PI / 2)
    tool.add('silver', pipe.translate(0, y, center))
  }
  for (const side of [-1, 1]) {
    const y = side * (v - 12.7) + 5
    tool.box('plate', 0, y, front - 1.5, length - 19, 2.9, 3)
    tool.box('plate', -u + 40, y, center, 6.4, 2.3, span)
  }

  // 케이스 측면에서 보이는 배기구와 덮개 가장자리.
  tool.box('shroud', 0, v - 1.55, front + 5.7, length - 34, 2.6, 10.2)
  tool.box(trim, 0, v - 0.34, front + 10.8, length - 48, 0.68, 1.3)
  const start = -u + 19
  for (let i = 0; i < 4; i++) tool.box('recess', start + 3.6 * i, v - 0.65, front + 5.3, 1.6, 1.3, 6)
  for (const x of [notch - 27, inputs[0] + 27]) tool.box('plate', x, v - 4.8, center, 5, 4, span + 2)
  // 측면에서 보이는 굴곡부는 보조전원 커넥터와 떨어져 끝난다.
  for (const offset of ventus ? [0] : [-3.2, 3.2]) {
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(start - 2, v - 21, center + offset),
      new THREE.Vector3(start + 7, v - 6.7, center + offset),
      new THREE.Vector3(start + 22, v - 4.7, center + offset),
      new THREE.Vector3(notch - 41, v - 4.7, center + offset),
      new THREE.Vector3(notch - 26, v - 8, center + offset),
      new THREE.Vector3(notch - 20, v - 23, center + offset),
    ])
    tool.add('silver', new THREE.TubeGeometry(path, 24, 2.35, 10))
  }
  for (let i = 0; i < 4; i++) {
    const slash = new THREE.BoxGeometry(2.1, 0.42, 5.2).rotateY(0.53)
    tool.add(trim, slash.translate(u - 37 + i * 4, v - 0.22, front + 5.7))
  }
  tool.box('shroud', u - 1.7, 4, front + 6.5, 3.2, width - 41, 10.1)
  for (let i = 0; i < 5; i++) tool.box('recess', u - 0.25, i * 9 - 15, front + 6.5, 0.5, 5.8, 7.6)
}

function rearBracket(tool: Tools, style: Style) {
  const { length, width, height } = gpuProfiles[style]
  const edge = -length / 2, v = width / 2
  const rear = -height / 2 + 13
  tool.box('fins', edge + 1.4, 0, 0, 1.4, width - 10, 37.8)
  tool.box('silver', edge + 5, v - 4.6, 0, 9.6, 1.32, 37.8)
  for (const side of [-1, 1]) tool.box('fins', edge + 1.4, -v + 5, 9 * side, 1.4, 10, 9)
  const ports = gpuPorts(style)
  ports.forEach((port, i) => {
    const y = (i - (ports.length - 1) / 2) * 22
    const width = port === 'HDMI' ? 15.2 : 17
    tool.box('silver', edge + 7, y, rear, 13.6, width, 6.6)
    tool.box('recess', edge + 0.21, y, rear, 0.24, width - 1.1, 5.42)
    tool.box('plate', edge + 0.1, y, rear + 0.4, 0.1, width - 4, 1.29)
    tool.box('gold', edge + 0.07, y, rear + 1, 0.14, width - 5, 0.4)
    for (const side of port === 'HDMI' ? [-1, 1] : [1]) {
      const chamfer = new THREE.BoxGeometry(0.4, 1.92, 1.92).rotateX(Math.PI / 4)
      tool.add('silver', chamfer.translate(edge + 0.21, y + side * (width / 2 - 0.85), rear + 2.46))
    }
  })
  for (let i = 0; i < 14; i++) {
    const grille = new THREE.BoxGeometry(0.6, 3.6, 13).rotateX(0.3)
    tool.add('recess', grille.translate(edge + 0.66, (i - 6.5) * 6.2, 8.55))
  }
}

// 제품 사진 자체를 배포하지 않고 일반 글꼴로 허브·측면·백플레이트 인쇄를 한 장에 배치한다.
function markings(style: Style, card: THREE.Group, rotor: THREE.Group) {
  const ventus = style.startsWith('ventus')
  const challenger = style.startsWith('challenger')
  const { width, height, length } = gpuProfiles[style]
  const ink = new THREE.MeshStandardMaterial({
    alphaTest: .38, roughness: .54, metalness: .12,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  })
  ink.name = `GPU ${style} pad printing`
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null
  if (canvas) {
    canvas.width = 1024
    canvas.height = 512
  }
  const ctx = canvas?.getContext('2d')
  if (ctx) {
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    const print = (text: string, x: number, y: number, px: number, max: number, color = '#f4f5f6', italic = false) => {
      ctx.fillStyle = color
      ctx.font = `${italic ? 'italic' : 'normal'} bold ${px}px Arial, sans-serif`
      ctx.fillText(text, x, y, max)
    }
    if (style === 'ventus1660' || style === 'ventus3080') {
      const xs = style === 'ventus1660'
      if (xs) {
        ctx.strokeStyle = '#aed257'
        ctx.lineWidth = 5
        ctx.beginPath()
        ctx.arc(128, 128, 121, 0, Math.PI * 2)
        ctx.stroke()
      }
      print('msi', 128, 129, 102, 181, '#e6ebef', true)
      print('msi', 104, 305, 86, 180, '#eef1f4', true)
      print(xs ? 'GEFORCE GTX' : 'GEFORCE RTX', 622, 305, 74, 598)
      print('msi', 238, 433, 116, 243, '#e1e7eb', true)
      if (!xs) print('GEFORCE RTX', 717, 434, 81, 520)
    } else if (challenger) {
      print('ASRock', 128, 128, 65, 219)
      print('CHALLENGER', 384, 128, 65, 227)
      print('ASRock', 182, 306, 75, 305)
      print('Intel ARC', 848, 306, 74, 309)
      print('CHALLENGER', 303, 439, 96, 567, '#c0c8cf', true)
      print('Intel ARC', 859, 435, 75, 308)
      if (style === 'challengerB580') print('CHALLENGER', 764, 130, 89, 492, '#f0f5f7', true)
    } else if (ventus) {
      // 미세 원형 절삭선은 작은 화면에서 자연스럽게 사라지도록 밉맵에 포함한다.
      ctx.strokeStyle = '#a4abb1'
      ctx.lineWidth = 1
      for (let r = 8; r < 126; r += 4) {
        ctx.beginPath()
        ctx.arc(128, 128, r, 0, Math.PI * 2)
        ctx.stroke()
      }
      print('msi', 128, 129, 105, 187, '#25282c', true)
      print('msi', 123, 305, 89, 185, '#f2f4f6', true)
      print('GEFORCE RTX', 676, 305, 66, 628)
      print('msi', 146, 434, 122, 209, '#bbc1c5', true)
      print('GEFORCE RTX', 631, 434, 97, 721)
    } else {
      const sideColor = style === 'pulse' ? '#f6f7f9' : '#ff3844'
      if (style === 'pulse7600' || style === 'pulse7900') {
        ctx.strokeStyle = '#e12039'
        ctx.lineWidth = 6
        ctx.beginPath()
        ctx.arc(128, 128, 123, 0, Math.PI * 2)
        ctx.stroke()
      }
      print('PULSE', 128, 129, 61, 209, style === 'pulse9070' ? '#2e2225' : '#f7f7f7', true)
      print('SAPPHIRE', 211, 305, 74, 389, sideColor)
      print('RADEON', 825, 305, 74, 349, sideColor)
      print('AMD RADEON', 242, 434, 80, 464)
      print('SAPPHIRE', 672, 434, 57, 289)
      print('PULSE', 899, 434, 63, 169, '#f33543', true)
    }
    ink.map = new THREE.CanvasTexture(ctx.canvas)
    ink.map.colorSpace = THREE.SRGBColorSpace
    ink.map.anisotropy = 8
  } else ink.visible = false

  function region(w: number, h: number, top: number, bottom: number, pixels = 1024, offset = 0) {
    const face = new THREE.PlaneGeometry(w, h)
    const uv = face.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (offset + uv.getX(i) * pixels) / 1024, 1 - (uv.getY(i) ? top : bottom) / 512)
    }
    return face
  }
  function hub(offset: number) {
    const disc = region(24, 24, 0, 256, 256, offset).translate(0, 0, 5.21)
    const mesh = new THREE.Mesh(disc.applyMatrix4(intoCase), ink)
    mesh.name = style + '-hub-print'
    return mesh
  }
  rotor.add(hub(0))
  // 측면과 뒷면 모두 조립 시 케이스 왼쪽에서 읽는 방향을 유지한다.
  const side = region(length - 79, 9.1, 258, 352).rotateX(-Math.PI / 2)
    .translate(-2, width / 2 - .08, height / 2 - 8.65)
  const back = region(length - 87, 14.5, 356, 512).rotateX(Math.PI)
    .translate(-22, ventus ? -8.1 : -12.6, -height / 2 + .32)
  const body = [side, back]
  if (style === 'challengerB580') {
    body.push(region(47, 6.8, 62, 195, 512, 512).translate(-length / 2 + 38, -width / 2 + 16, height / 2 - .13))
  }
  const panel = new THREE.Mesh(mergeGeometries(body).applyMatrix4(intoCase), ink)
  panel.name = style + '-body-print'
  card.add(panel)
  body.forEach(plane => plane.dispose())
  return challenger ? hub(256) : undefined
}

/** 제조사 외형 치수를 기준으로 만든 근사 모델. 상세 패널과 나사 위치는 장착 판정에 사용하지 않는다. */
export function createGraphicsCard(style: Style, contactStartMm = 14): THREE.Group {
  const tool = metalwork(style)
  pcb(tool, style, contactStartMm)
  radiator(tool, style)
  const { centers, radius, mid } = shroud(tool, style)
  rearBracket(tool, style)
  const card = tool.assemble(style)
  const rotor = fan(tool, radius, style)
  const alternateHub = markings(style, card, rotor)
  centers.forEach((x, index) => {
    const wheel = index === 0 ? rotor : rotor.clone()
    if (index === 1 && alternateHub) {
      wheel.remove(wheel.getObjectByName(style + '-hub-print')!)
      wheel.add(alternateHub)
    }
    wheel.name = `${style}-fan-${index + 1}`
    wheel.position.set(x, mid, gpuProfiles[style].height / 2 - 5.7).applyMatrix4(intoCase)
    card.add(wheel)
  })
  return card
}

// 메인보드 슬롯의 접점과 후면 브래킷을 기준으로 배치한다. 전원 소켓과 케이블은 같은 기준점을 쓴다.
export function graphicsMount(style: Style) {
  const { width, height, length } = gpuProfiles[style]
  const center = new THREE.Vector3(.725 - width / 200, 1.89 - height / 200 + .054, -1.58 + length / 200)
  const plugs = sockets(style).map(x => new THREE.Vector3(x, width / 2, -height / 2 + 11.4)
    .applyMatrix4(intoCase).add(center))
  return { center, plug: plugs[0], plugs }
}

// 8핀 전원선은 케이스 하단의 케이블 홀로 통과시킨다. 분해하거나 카드만 볼 때는 숨긴다.
export function createPowerLead(style: Style) {
  const parts: THREE.BufferGeometry[] = []
  const { plugs } = graphicsMount(style)
  plugs.forEach((plug, index) => addLead(parts, plug, (plugs.length - 1 - 2 * index) * .098))
  const mesh = new THREE.Mesh(mergeGeometries(parts), sleeveMaterial('GPU 8-pin cable jacket'))
  parts.forEach(part => part.dispose())
  mesh.name = 'CABLE_GPU_8PIN'
  return mesh
}

function addLead(parts: THREE.BufferGeometry[], { x, y, z }: THREE.Vector3, offset: number) {

  // 소켓과 맞닿는 플러그, 걸쇠와 선별 보호관은 직조 무늬가 없는 사출물이다.
  function fitting(part: THREE.BufferGeometry) {
    part.getAttribute('uv').array.fill(0)
    parts.push(part)
  }
  fitting(new THREE.BoxGeometry(.137, .112, .19).translate(x - .0685, y, z))
  fitting(new THREE.BoxGeometry(.026, .119, .198).translate(x - .108, y, z))
  fitting(new THREE.BoxGeometry(.116, .014, .063).rotateZ(-.077).translate(x - .057, y + .069, z))
  fitting(new THREE.BoxGeometry(.024, .025, .063).translate(x - .014, y + .064, z))
  fitting(new THREE.BoxGeometry(.04, .018, .074).translate(x - .107, y + .079, z))

  // 2×4 소켓에서 바로 꺾지 않고 잠시 직진한다. 두 줄의 안팎 반경을 바꾸면서
  // 전면 팬과 하단 덮개 사이의 공간으로 완만하게 돌려 배선 홀 안쪽으로 내린다.
  for (const row of [-.022, .022]) for (let i = 0; i < 4; i++) {
    const pin = (i - 1.5) * .0425
    fitting(new THREE.CylinderGeometry(.0205, .0165, .027, 10)
      .rotateZ(-Math.PI / 2).translate(x - .149, y + row, z + pin))
    // 같은 굽힘을 복사하면 더 넓은 카드에서 출구가 꺾인다. 소켓에서 측판까지 남은 폭으로 호를 잡는다.
    const start = x - .159
    const arc = (angle: number) => new THREE.Vector3(
      start - (.845 + row + start) * Math.sin(angle),
      1.564 + (y + row - 1.564) * Math.cos(angle),
      z + pin + .085 * (1 - Math.cos(angle)),
    )
    const bend = row * Math.SQRT1_2
    parts.push(sleeveTube([
      arc(0), arc(Math.PI / 8), arc(Math.PI / 4), arc(Math.PI / 2),
      new THREE.Vector3(-.761 - bend, 1.38 - bend, z + .20 + pin),
      new THREE.Vector3(-.55, 1.29 - row, z + .365 + pin),
      new THREE.Vector3(-.27, 1.24 - row, .536 + z * .6 + offset * .4 + pin),
      new THREE.Vector3(-.06, 1.25 - row, .72 + z * .4 + offset * .65 + pin),
      new THREE.Vector3(.15, 1.28 - row, .847 + offset + pin),
      new THREE.Vector3(.276 - bend, 1.246 - bend, .88 + offset + pin),
      new THREE.Vector3(.338 - row, 1.13, .88 + offset + pin),
      new THREE.Vector3(.338 - row, .78, .88 + offset + pin),
    ], .0145))
  }
}
