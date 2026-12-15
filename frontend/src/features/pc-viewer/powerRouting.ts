import {
  CatmullRomCurve3, DataTexture, LinearFilter, LinearMipmapLinearFilter, Matrix3, Matrix4, Mesh,
  MeshStandardMaterial, RepeatWrapping, RGFormat, TubeGeometry, Vector3, type Group, type Object3D,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Point = [number, number, number]
const atxZ = 1.527
const quarter = Math.PI / 2

// 매듭마다 같은 수의 단면을 둬 커넥터 옆의 짧은 곡선이 긴 직선에 묻히지 않게 한다.
class SleevePath extends CatmullRomCurve3 {
  override getPointAt(t: number, target?: Vector3) { return this.getPoint(t, target) }
  override getTangentAt(t: number, target?: Vector3) { return this.getTangent(t, target) }
}

// 첫 번째 좌표는 길이, 두 번째는 둘레다. 2.4 mm마다 반복하되 이음매에는 정수 번 감는다.
export function sleeveTube(points: Vector3[], radius: number): TubeGeometry {
  const path = new SleevePath(points)
  const segments = (points.length - 1) * 4
  const tube = new TubeGeometry(path, segments, radius, 7)
  const uv = tube.getAttribute('uv')
  const length = path.getLengths(segments)
  const turns = Math.max(1, Math.round(2 * Math.PI * radius / .024))
  for (let i = 0; i < uv.count; i++) {
    const ring = Math.round(uv.getX(i) * segments)
    uv.setXY(i, length[ring] / .024, uv.getY(i) * turns)
  }
  return tube
}

// 서로 교차하는 두 방향의 실을 높이(R)와 거칠기(G)에만 반영한다. 멀리서는 밉맵이 결을 평균낸다.
export function sleeveMaterial(name: string): MeshStandardMaterial {
  const size = 32
  const data = new Uint8Array(size * size * 2)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = (x + y) * Math.PI * 2 / size, b = (x - y) * Math.PI * 2 / size
    const top = Math.cos(a) * Math.cos(b)
    const strand = .5 * ((1 + top) * Math.cos(2 * a) + (1 - top) * Math.cos(2 * b))
    const i = 2 * (y * size + x)
    data[i] = Math.round(128 + 103 * strand)
    data[i + 1] = Math.round(217 + 32 * strand)
  }
  const weave = new DataTexture(data, size, size, RGFormat)
  weave.name = 'Sleeve weave'
  weave.wrapS = weave.wrapT = RepeatWrapping
  weave.generateMipmaps = true
  weave.minFilter = LinearMipmapLinearFilter
  weave.magFilter = LinearFilter
  weave.anisotropy = 4
  weave.needsUpdate = true
  return new MeshStandardMaterial({
    name, color: 0x25282d, metalness: .055, roughness: .66,
    roughnessMap: weave, bumpMap: weave, bumpScale: .105,
  })
}

// assembly-v1에서 EPS와 ATX는 각각 2열이다. 선마다 꺾임의 안팎 반경을 달리한다.
// x=.93은 메인보드와 우측 판 사이, y=4.66은 보드 상단의 배선 통로다.
function epsPath(pin: number, row: number): Point[] {
  const x = .93 - row, z = -1.14 + pin
  return [
    [.45, 4.30 + row, z], [.34, 4.30 + row, z], [.24 + row * .71, 4.34 + row * .71, z],
    [.194 + row, 4.46, z], [.25 + row * .71, 4.608 - row * .71, z], [.39, 4.67 - row, z],
    // 트레이 윗단의 모서리(x=.885, y=4.61)를 넘은 뒤에만 뒤쪽으로 내린다.
    [.63, 4.675 - row, z], [.81, 4.68 - row, z], [.907 - row * .71, 4.659 - row * .71, z],
    [.964 - row, 4.57, z], [.962 - row, 4.32, z], [x, 3.35, z],
    [x, 2.54, z], [x, 2.14, z], [x, 1.60, z], [x, 1.34, z],
    [x, 1.13 + pin * .7, -.99 + pin * .7], [.955 - row, 1.01 + pin, -.74],
    [.968 + (pin - row) * .71, .96 + (pin + row) * .71, -.39],
    [.968 + pin, .95 + row, -.03], [.968 + pin, .95 + row, .16],
    [.89 + pin * .71, .95 + row, .30 + pin * .71], [.70, .95 + row, .368 + pin],
    [.36, .95 + row, .368 + pin], [.08, .94 + row, .38 + pin], [-.18, .89 + row, .46 + pin],
    [-.32 - pin * .72, .81 + row, .42 + pin * .72], [-.36 - pin, .77 + row, .33],
    [-.36 - pin, .77 + row, .26],
  ]
}

function atxPath(pin: number, row: number): Point[] {
  const y = 3.18 + pin, x = .93 - row, z = 1.33 - pin
  return [
    [.45, y, atxZ + row], [.306, y, atxZ + row], [.213 + row * .71, y - .005, 1.557 + row * .71],
    [.177 + row, y - .012, 1.636], [.213 + row * .71, y - .02, 1.716 - row * .71],
    [.306, y - .026, 1.746 - row], [.57, y - .018, 1.746 - row], [.77, y, 1.742 - row],
    [.885 - row * .71, y, 1.712 - row * .71], [x, y, 1.615],
    [x, 3.095 + pin * .71, 1.414 - pin * .71], [x, 2.895, z],
    [x, 2.54, z], [x, 2.14, z], [x, 1.60, z], [x, 1.34, z],
    [x, 1.00, z], [.89 - row * .71, .84 + row * .71, z], [.79, .77 + row, z],
    [.64 + pin * .61, .77 + row, 1.24 - pin * .71], [.58 + pin * .72, .77 + row, 1.02],
    [.596 + pin * .81, .77 + row, .50], [.48 + pin, .77 + row, .26],
  ]
}

// 원본 리그의 피벗을 옮기지 않고 각 슬리브의 경로만 교체한다.
function sleeves(mesh: Mesh, origin: Vector3, eps: boolean) {
  const count = eps ? 4 : 12
  const tubes = []
  for (const row of [-.019, .019]) {
    for (let i = 0; i < count; i++) {
      const pin = (i - (count - 1) / 2) * .038
      const path = eps ? epsPath(pin, row) : atxPath(pin, row)
      tubes.push(sleeveTube(path.map(point => new Vector3(...point).sub(origin)), .013))
    }
  }
  mesh.geometry = mergeGeometries(tubes)
  tubes.forEach(tube => tube.dispose())
}

// 원본 GLB의 두 케이블 빗은 플러그와 같은 메시다. 빗의 짧은 축을 수직으로 맞춘다.
function comb(eps: boolean, upper: boolean) {
  const width = eps ? .154 : .46
  const scale: Point = upper
    ? [.081 / (eps ? .124 : .238), 1, width / (eps ? .113 : .321)]
    : [.081 / .035, .035 / (eps ? .116 : .214), width / (eps ? .114 : .328)]
  const center: Point = upper
    ? [.10, eps ? 4.3 : 3.18, eps ? -1.30 : 1.66]
    : eps ? [.42, 1.30, .85] : [.48, 1.20, .80]
  return new Matrix4().makeTranslation(.93, upper ? 2.25 : 1.68, eps ? -1.14 : 1.33)
    .multiply(new Matrix4().makeScale(...scale))
    .multiply(upper ? new Matrix4().makeRotationZ(quarter) : new Matrix4().makeRotationY(quarter))
    .multiply(new Matrix4().makeTranslation(...center).invert())
}

// DIMM과 겹치던 가로형 ATX 헤더와 플러그를 같은 축으로 세워 슬롯 바깥에 맞춘다.
const rotateHeader = new Matrix4().makeTranslation(0, 3.18, atxZ)
  .multiply(new Matrix4().makeRotationX(quarter))
  .multiply(new Matrix4().makeTranslation(0, -3.18, -1.50))

function header(name: string, p: Vector3) {
  if (p.y < 3.10 || p.y > 3.29 || p.z < 1.21) return false
  switch (name) {
    case 'Subdued gold contacts': return p.x < .60
    case 'Braided cable rubber':
    case 'Matte black anodized aluminium':
    case 'Dark technical polymer': return true
    default: return false
  }
}

function route(rig: Object3D, type: 'EPS' | 'ATX' | 'BOARD', jacket: MeshStandardMaterial) {
  const eps = type === 'EPS'
  const upper = comb(eps, true), lower = comb(eps, false)
  const transforms = [rotateHeader, upper, lower].map(matrix => ({ matrix, normal: new Matrix3().getNormalMatrix(matrix) }))
  const p = new Vector3(), n = new Vector3()
  rig.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return
    const name = mesh.material.name
    if (name === 'Fine procedural black cable sleeves') {
      sleeves(mesh, rig.position, eps)
      mesh.material = jacket
      return
    }
    // Group.clone()은 기하를 공유하므로 실제로 편집할 메시만 첫 변경 시 복제한다.
    let geometry = mesh.geometry
    let position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal')
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).add(rig.position)
      // 커넥터와 핀은 케이블 빗과 분리된 범위에 있다.
      let index = -1
      if (type === 'BOARD') {
        if (header(name, p)) index = 0
      } else if (name === 'Dark technical polymer' && p.y > 2 && p.x < .16) index = 1
      else if (name === 'Dark technical polymer' && p.y > 1 && p.y < 1.5) index = 2
      else if (!eps && p.y > 2) index = 0
      if (index < 0) continue
      if (geometry === mesh.geometry) {
        geometry = geometry.clone()
        position = geometry.getAttribute('position')
        normal = geometry.getAttribute('normal')
      }
      const transform = transforms[index]
      p.applyMatrix4(transform.matrix).sub(rig.position)
      n.fromBufferAttribute(normal, i).applyNormalMatrix(transform.normal)
      position.setXYZ(i, p.x, p.y, p.z)
      normal.setXYZ(i, n.x, n.y, n.z)
    }
    if (geometry !== mesh.geometry) {
      geometry.computeBoundingBox()
      geometry.computeBoundingSphere()
      mesh.geometry = geometry
    }
  })
}

export function routePower(asset: Group) {
  const board = asset.getObjectByName('RIG_MOTHERBOARD')
  const atx = asset.getObjectByName('RIG_CABLE_ATX')
  const eps = asset.getObjectByName('RIG_CABLE_EPS')
  if (!board || !atx || !eps || atx.userData.routed) return
  const jacket = sleeveMaterial('Fine procedural black cable sleeves')
  route(board, 'BOARD', jacket)
  route(atx, 'ATX', jacket)
  route(eps, 'EPS', jacket)
  atx.userData.routed = true
}
