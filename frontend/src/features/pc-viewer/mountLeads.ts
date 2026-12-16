import { BoxGeometry, Matrix4, Mesh, Quaternion, TorusGeometry, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { CaseKey } from './catalogDesigns.ts'
import { sleeveMaterial, sleeveTube } from './powerRouting.ts'

type Cable = 'EPS' | 'ATX' | 'GPU'
type Point = [number, number, number]
const mm = (vector: Vector3) => vector.clone().multiplyScalar(100)
const zAxis = new Vector3(0, 0, 1)
const yAxis = new Vector3(0, 1, 0)
const xAxis = new Vector3(1, 0, 0)

// 경로의 좌표는 케이스 중앙 기준 mm. 트레이 끝(기판 위 18 mm)과 고정 레일을 넘은 뒤
// 우측 패널 안으로 내린다. SFX는 보드 뒤가 좁아 위쪽을 따라 전원 앞 모서리로 돌린다.
function epsRoute(key: CaseKey | undefined, z: number, top: number, twin: boolean): Point[] {
  if (key === 'nr200') return [
    [40, 99, z], [32, 106, z + 4], [34, 109, z + 16], [46, 109, -122],
    [49, 109, -57], [43, 105, 22], [38, 101, 110],
    [38, 90, 143], [34, 58, 156], [30, 0, 156], [28, -28, 139],
    [twin ? 44 : 28, -36, 113], [twin ? 40 : 28, -36, 82], [28, -31, 72], [28, -24, 72],
  ]
  const x = key === 'ap201' ? 91 : 94
  const rise: Point[] = [
    [40, top - 5, z], [32, top + 3, z], [33, top + 17, z],
    [47, top + 25, z], [75, top + 26, z], [x - 4, top + 24, z],
    [x, top + 18, z], [x, top + 4, z],
  ]
  if (key === 'ap201') return [...rise,
    [x, 93, z], [x, 49, -168], [x, 19, -81], [x, -31, 5], [x, -67, 74],
    [x, -59, 114], [81, -44, 142], [61, -39, 154], [51, -24, 150.4], [51, -8.5, 150.4],
  ]
  if (key === 'pop') return [...rise,
    [x, 100, z], [x, 14, -186], [x, -80, -184], [x, -131, -170],
    [x, -142, -120], [x, -147, -72], [74, -157, -32], [37, -161, -21],
    [-29, -160, -33], [-48, -164, -59], [-49, -154, -77], [-49, -150.4, -84], [-49, -150.4, -90.4],
  ]
  return [...rise, [x, 90, z], [x, 10, z], [x, -85, z]]
}

function atxRoute(key: CaseKey | undefined, y: number, z: number, edge: number, twin: boolean): Point[] {
  if (key === 'nr200') return [
    [35, y, z], [16, y - 2, z], [-7, y - 8, -8], [-19, 17, 7],
    [-21, -7, 19], [-12, -29, 26], [3, -38, 33], [19, -38, 33],
    [27, -32, 33], [28, -26, 33], [28, -20, 33],
  ]
  const out: Point[] = [
    [38, y, z + 1], [28, y - 3, z + 10], [26, y - 8, edge + 16],
  ]
  if (key === 'ap201' || key === 'pop') {
    const pop = key === 'pop'
    const slot = pop ? 79.5 : 57
    const x = pop ? 95 : 91
    const toTray: Point[] = [...out, [40, slot + 5, 49], [61, slot + 1, 52], [82, slot, 52],
      [x - 2, slot - 3, 52], [x, slot - 13, 52], [x, slot - 37, 52]]
    // 두 가닥의 보조전원을 쓸 때는 24핀 옆에 세로로 한 다발 더 들어갈 공간을 둔다.
    const outlet = pop ? (twin ? -52 : -49) : (twin ? 50.2 : 49)
    if (pop) return [...toTray,
      [x, -5, 53], [x, -74, 49], [x, -136, 29], [91, -163, -6],
      [56, -175, -26], [-18, -166, -51], twin ? [-52, -146, -65] : [-42, -149, -65],
      [outlet, -143, -80], [outlet, -143, -90.4],
    ]
    return [...toTray,
      [x, -20, 52], [90, -39, 52], [80, -46, 52], twin ? [72, -72, 56] : [63, -48, 56],
      [49, twin ? -90 : -68, 87], [41, -68, 127], [twin ? 52 : 46, -48, 143],
      [outlet, -22, 143], [outlet, -8.5, 143],
    ]
  }
  return [...out, [45, y - 18, edge + 28], [87, y - 22, edge + 29], [94, y - 44, edge + 29],
    [94, -16, edge + 29], [94, -88, edge + 29]]
}

function gpuRoute(key: CaseKey | undefined, plug: Vector3): Point[] {
  const { x, y, z } = plug
  // 폭이 넓은 카드도 11 mm 플러그보다 바깥에서 굽기 시작한다.
  if (key === 'nr200') return [
    [Math.min(-73, x - 16), y, z], [-80, y + 3, z + 10], [-80, -48, z + 36], [-65, -41, 51],
    [-29, -36, 64], [17, -37, 61], [39, -35, 58], [46, -30, 57.5], [46, -24, 57.5],
  ]
  if (key === 'ap201') return [
    [Math.min(-72, x - 17), y - 1, z], [-81, y - 10, z + 8], [-82, y - 25, z + 32],
    [-68, y - 39, z + 70], [-41, -73, 82],
    [-6, -57, 104], [31, -39, 114], [49, -28, 124], [51, -18, 134.8], [51, -8.5, 135.6],
  ]
  const fall: Point[] = [
    [Math.min(-71, x - 18), y - 1, z], [-81, y - 9, z + 1], [-84, y - 29, z + 2], [-79, y - 56, z + 5],
  ]
  // 하부 커버의 구멍 중 +Z 쪽을 지나 파워 앞에서 부싱과 만난다.
  if (key === 'pop') return [...fall,
    [-56, -61, Math.min(-44, z + 8)], [-15, -79, -70], [23, -88, -72], [42, -103, -74],
    [44, -121, -74], [37, -134, -69], [1, -142, -58],
    [-33, -136, -62], [-49, -135.6, -74], [-49, -135.6, -90.4],
  ]
  return [...fall, [-40, -86, z + 13], [30, -102, -58], [42, -136, -48]]
}

// 8핀 두 개는 +Z 쪽과 -Z 쪽의 순서로 따로 배선한다. 첫 굴곡은 카드 폭에 맞춰
// 플러그 밖에서 시작하고, 덮개와 전원 장치 근처에서는 케이스별 고정 입구를 따른다.
function twinGpuRoute(key: CaseKey | undefined, { x, y, z }: Vector3, front: boolean): Point[] {
  const start = x - 11
  if (key === 'nr200') {
    // SFX의 비어 있는 8핀 소켓은 (+28, +94.5)다. CPU 전원선 아래를 지난다.
    const rise: Point[] = [
      [(start - 82) / 2, y + 1, z], [-83, y + 6, z + 1], [-82, -43, z + 3],
    ]
    return front ? [...rise, [-66, -38, z + 11], [-36, -38, 86], [3, -42, 93],
      [24, -40, 94.5], [28, -31, 94.5], [28, -24, 94.5]]
      : [...rise, [-65, -39, z + 11], [-29, -36, 58], [17, -37, 58],
        [39, -35, 57.5], [46, -30, 57.5], [46, -24, 57.5]]
  }
  const fall: Point[] = [
    [(start - 84) / 2, y - 1, z], [-84, y - 10, z + 1], [-86, y - 29, z + 2],
  ]
  // AP201의 하단 레일을 피해 추가 다발을 부싱의 왼쪽 가장자리로 모은다.
  if (key === 'ap201') return front
    ? [...fall, [-77, -69, z + 23], [-50, -78, 95], [-14, -64, 115],
      [22, -46, 128], [38, -34, 141], [40, -23, 143], [40.55, -8.5, 143]]
    : [...fall, [-76, -80, z + 18], [-45, -89, 68], [-6, -74, 89],
      [31, -52, 108], [49, -32, 125], [51, -18, 134.8], [51, -8.5, 135.6]]
  fall.push([-81, y - 56, z - 4])
  if (key === 'pop') return front
    ? [...fall, [-56, -61, z * .6 - 15], [-15, -79, -49], [23, -88, -61], [46, -103, -72],
      [49, -121, -73], [39, -139, -61], [1, -148, -41],
      [-28, -142, -55], [-41.3, -143, -70], [-41.3, -143, -90.4]]
    : [...fall, [-58, -56, z * .6 - 25], [-16, -69, -72], [20, -85, -80], [36, -102, -83],
      [37, -121, -82], [30, -132, -75], [1, -137, -59],
      [-33, -132, -62], [-49, -134, -74], [-49, -135.6, -90.4]]
  const lane = front ? 14 : -14
  return [...fall, [-40, -86 - lane / 2, z + 13], [30, -102 - lane / 2, -58 + lane], [42, -136, -48 + lane]]
}

// 단면을 각 구간의 접선에 평행 이동한다. 고정 좌표축에 핀 간격을 더하면
// 굽은 곳에서 슬리브가 서로 포개지거나 커넥터 바깥으로 벌어진다.
function sections(points: Vector3[], atx: boolean, chassis?: CaseKey, stacked = false) {
  const width = atx ? yAxis.clone() : zAxis.clone()
  const turn = new Quaternion()
  let previous = new Vector3(-1, 0, 0)
  const frames = points.map((point, i) => {
    const incoming = i ? point.clone().sub(points[i - 1]).normalize() : previous.clone()
    const outgoing = points[i + 1]?.clone().sub(point).normalize() ?? incoming
    const tangent = i ? incoming.add(outgoing).normalize() : previous
    width.applyQuaternion(turn.setFromUnitVectors(previous, tangent))
    previous = tangent
    return { point, tangent, across: width.clone(), vertical: tangent.clone().cross(width) }
  })
  // SFX 소켓은 Z 방향, MAG의 추가 8핀은 24핀과 직각이 되도록 맞춘다.
  if (chassis) {
    const end = frames.at(-1)!
    const modular = chassis === 'nr200'
    const target = modular || (stacked && chassis === 'ap201') ? zAxis : stacked ? yAxis : xAxis
    const axis = !modular && end.across.dot(target) < 0 ? target.clone().negate() : target
    const twist = Math.atan2(axis.dot(end.vertical), axis.dot(end.across))
    frames.forEach((frame, i) => {
      const start = modular ? 2 : frames.length - 6
      const t = Math.min(1, Math.max(0, (i - start) / (frames.length - 2 - start)))
      frame.across.applyAxisAngle(frame.tangent, twist * t)
      frame.vertical.crossVectors(frame.tangent, frame.across)
    })
  }
  return frames
}

type AddPiece = (geometry: BufferGeometry, cable?: boolean) => void

function connector(add: AddPiece, at: Vector3, type: Cable, psu = false) {
  const vertical = type === 'ATX' && !psu
  const count = type === 'ATX' ? 12 : 4
  const width = count * 4.2 + 1
  const depth = !psu ? 11.6 : count === 12 ? 2.4 : 7
  function box(x: number, y: number, z: number, w: number, h: number, d: number) {
    const geometry = new BoxGeometry(w, h, d).translate(x, y, z)
    if (vertical) geometry.rotateX(Math.PI / 2)
    if (psu) geometry.rotateZ(Math.PI / 2)
    add(geometry.translate(at.x, at.y, at.z))
  }
  box(-depth / 2, 0, 0, depth, 10.1, width)
  if (psu && count === 12) return
  box(-depth * .42, 5.7, 0, depth * .95, 1.6, 6.5)
  box(-depth * .75, 6.6, 0, 2, 1, 7)
  for (let n = 0; n < count; n++) for (const y of [-2.05, 2.05]) {
    box(-depth, y, (n - (count - 1) / 2) * 4.2, 2.3, 3.7, 3.7)
  }
}

export function mountLeads(chassis: CaseKey | undefined, atx: Vector3, eps: Vector3,
  top: number, edge: number, gpu?: Vector3 | Vector3[]) {
  const pieces: BufferGeometry[] = []
  const modular = chassis === 'nr200'
  const runs: { type: Cable; offset: number; columns: number; segments: number; sides: number }[] = []
  let vertices = 0
  const add: AddPiece = (geometry, cable) => {
    if (!cable) {
      geometry.scale(.01, .01, .01)
      const uv = geometry.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0, 0)
    }
    vertices += geometry.getAttribute('position').count
    pieces.push(geometry)
  }
  function loom(type: Cable, plug: Vector3, route: Point[], stacked = false) {
    const wide = type === 'ATX'
    const columns = wide ? 12 : 4
    const frames = sections([plug.clone().add(new Vector3(-11, 0, 0)),
      ...route.map(p => new Vector3(...p))], wide, chassis, stacked)
    connector(add, plug, type)
    if (modular) connector(add, new Vector3(route.at(-1)![0], -17.7, route.at(-1)![2]), type, true)
    for (let col = 0; col < columns; col++) for (const row of [-1, 1]) {
      const path = frames.map(({ point, across, vertical }, i) => {
        const left = frames.length - 1 - i
        const fold = Math.min(1, i / 3, modular ? left / 3 : 1)
        const flat = (col - (columns - 1) / 2) * (modular && !left && wide ? 3.34 : 4.2)
        const gathered = wide ? (Math.floor(col / 2) - 2.5) * 2.36 : (col - 1.5) * 2.56
        const layer = wide ? row * 2.36 + (col % 2 - .5) * 2.36 : row * 1.28
        return point.clone().addScaledVector(across, flat + (gathered - flat) * fold)
          .addScaledVector(vertical, row * 2.1 * (1 - fold) + layer * fold).multiplyScalar(.01)
      })
      const wire = sleeveTube(path, .01155)
      if (!col && row === -1) runs.push({ type, columns, offset: vertices,
        segments: wire.parameters.tubularSegments, sides: wire.parameters.radialSegments })
      add(wire, true)
    }
    // 압착 밴드는 케이블 다발과 같은 국소 좌표를 사용한다.
    for (const frame of [frames[3], frames[Math.floor(frames.length * .62)]]) {
      const basis = new Matrix4().makeBasis(frame.across, frame.vertical, frame.tangent).setPosition(frame.point)
      const strap = new TorusGeometry(1, .105, 6, 24).scale(wide ? 8.3 : 5.9, wide ? 6.6 : 3.6, 15)
      add(strap.applyMatrix4(basis))
    }
  }
  const plugs = (Array.isArray(gpu) ? gpu : gpu ? [gpu] : []).map(mm)
  const twin = plugs.length === 2
  loom('EPS', mm(eps), epsRoute(chassis, eps.z * 100, top * 100, twin))
  loom('ATX', mm(atx), atxRoute(chassis, atx.y * 100, atx.z * 100, edge * 100, twin))
  plugs.forEach((plug, i) => {
    const front = i === 0
    loom('GPU', plug, twin ? twinGpuRoute(chassis, plug, front) : gpuRoute(chassis, plug), twin && front && !modular)
  })
  const mesh = new Mesh(mergeGeometries(pieces), sleeveMaterial('Braided cable sleeves'))
  pieces.forEach(part => part.dispose())
  mesh.name = 'Power cable sleeves'
  mesh.userData.runs = runs
  return mesh
}
