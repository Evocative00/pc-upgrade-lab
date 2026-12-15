import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry,
  Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Path, PlaneGeometry, Shape, SRGBColorSpace,
  TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Cooler = 'u12s' | 'ak400' | 'l9a'
type Point = [number, number, number]
const turn = Math.PI * 2
const quarter = Math.PI / 2
const signs = [-1, 1]
const surfaces = {
  'Aluminium fins': [0x9da4aa, .73, .41],
  'Nickel heatpipes': [0xc8c9cb, .84, .25],
  'Steel hardware': [0x757a80, .69, .34],
  'Copper contact': [0xc98453, .73, .36],
  'Matte black coating': [0x2b2e33, .48, .42],
  'Black anodized fins': [0x373b41, .52, .47],
  'Black polymer': [0x222529, .06, .5],
  'Black rotor': [0x34383c, .13, .38],
  'Beige polymer': [0xe2cba5, .03, .49],
  'Brown rotor': [0x733f2d, .04, .4],
  'Brown rubber': [0x693929, 0, .68],
  'Black rubber': [0x101216, 0, .71],
  'Teal printing': [0x00bfac, 0, .41],
} as const
type Surface = keyof typeof surfaces

// 설계 좌표는 mm. 프레임과 회전부를 나눠 재질별로 한 번씩만 그린다.
function batch() {
  const bins = new Map<Surface, BufferGeometry[]>()
  function add(surface: Surface, shape: BufferGeometry) {
    const flat = shape.index ? shape.toNonIndexed() : shape
    if (flat !== shape) shape.dispose()
    flat.deleteAttribute('uv')
    const pieces = bins.get(surface) ?? []
    pieces.push(flat)
    bins.set(surface, pieces)
  }
  function box(surface: Surface, at: Point, size: Point) {
    add(surface, new BoxGeometry(...size).translate(...at))
  }
  function cylinder(surface: Surface, at: Point, radius: number, depth: number, axis: 'x' | 'y' | 'z' = 'x') {
    const shape = new CylinderGeometry(radius, radius, depth, radius > 10 ? 56 : 20)
    if (axis === 'x') shape.rotateZ(quarter)
    if (axis === 'z') shape.rotateX(quarter)
    add(surface, shape.translate(...at))
  }
  function wire(surface: Surface, radius: number, points: Point[], segments = 26) {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)))
    add(surface, new TubeGeometry(curve, segments, radius, radius < 1 ? 6 : 12))
  }
  function finish(target: Group, frontX = false) {
    for (const [name, pieces] of bins) {
      const geometry = mergeGeometries(pieces).scale(.01, .01, .01)
      if (frontX) geometry.rotateY(-quarter)
      pieces.forEach(part => part.dispose())
      const [color, metalness, roughness] = surfaces[name]
      const mesh = new Mesh(geometry, new MeshStandardMaterial({ name, color, metalness, roughness }))
      mesh.name = name
      target.add(mesh)
    }
    bins.clear()
  }
  return { add, box, cylinder, wire, finish }
}

type Tools = ReturnType<typeof batch>
function contour(points: [number, number][]) {
  return new Shape(points.map(p => new Vector2(...p)))
}

function plate(outline: Shape, depth: number, bevel = 0) {
  return new ExtrudeGeometry(outline, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 28,
  })
}

// 날개 뿌리에서 팁으로 갈수록 전연을 뒤로 휘고 피치각을 줄인다. 앞뒷면과 단면을 모두 닫는다.
function airfoil(radius: number, hub: number, depth: number, blades: number) {
  const span = 13, chord = 7, stride = chord + 1, layer = stride * (span + 1)
  const points = [], indices: number[] = []
  for (const side of signs) {
    for (let i = 0; i <= span; i++) {
      const t = i / span
      for (let j = 0; j <= chord; j++) {
        const u = j / chord - .5
        const r = hub - 1 + (radius - hub + 1) * t - t ** 8 * Math.max(0, Math.abs(u) - .33) * 9
        const a = .38 * t ** 2 - .09 * t + u * turn / blades * (.72 + .22 * Math.sin(Math.PI * t))
        const lift = (.57 - .19 * t) * u + .083 * (1 - u * u * 4)
        points.push(r * Math.cos(a), r * Math.sin(a), depth * lift + side * .43)
      }
    }
  }
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, a, c, d)
  for (let i = 0; i < span; i++) {
    for (let j = 0; j < chord; j++) {
      const a = i * stride + j, b = a + stride, c = a + layer, d = b + layer
      quad(c, d, d + 1, c + 1)
      quad(a, a + 1, b + 1, b)
      if (!j) quad(a, b, d, c)
      if (j === chord - 1) quad(b + 1, a + 1, c + 1, d + 1)
      if (!i) quad(a + 1, a, c, c + 1)
      if (i === span - 1) quad(b, b + 1, d + 1, d)
    }
  }
  const blade = new BufferGeometry()
  blade.setAttribute('position', new Float32BufferAttribute(points, 3))
  blade.setIndex(indices)
  blade.computeVertexNormals()
  return blade
}

function mark(tools: Tools, at: Point, face: 'x' | 'z') {
  const [x, y, z] = at
  for (const sign of signs) {
    const u = sign * 3.8
    if (face === 'z') {
      tools.box('Teal printing', [x + u, y - sign * 2, z], [2, 9, .2])
      tools.box('Teal printing', [x + sign, y + sign * 1.5, z], [6, 2, .2])
    } else {
      tools.box('Teal printing', [x, y - sign * 2, z + u], [.2, 9, 2])
      tools.box('Teal printing', [x, y + sign * 1.5, z + sign], [.2, 2, 6])
    }
  }
}

function rotor(model: Cooler, radius: number, depth: number) {
  const black = model === 'ak400', slim = model === 'l9a'
  const count = model === 'u12s' ? 7 : 9
  const finish = black ? 'Black rotor' : 'Brown rotor'
  const tools = batch()
  const hub = slim ? 15 : 20
  const blade = airfoil(radius - 1, hub, depth, count)
  for (let i = 0; i < count; i++) tools.add(finish, blade.clone().rotateZ(i * turn / count))
  blade.dispose()
  tools.cylinder(finish, [0, 0, .5], hub, depth * .75, 'z')
  const face = depth * .375 + .5
  tools.cylinder(black ? 'Black rubber' : finish, [0, 0, face + .24], hub - 1.4, .5, 'z')
  tools.add(finish, new TorusGeometry(hub - 1.5, .36, 6, 48).translate(0, 0, face + .25))
  if (black) mark(tools, [0, 0, face + .61], 'z')
  const node = new Group()
  node.name = 'Rotor'
  node.userData.fanAxis = slim ? 'x' : 'z'
  tools.finish(node, slim)
  return node
}

function intake(model: Cooler) {
  const slim = model === 'l9a', black = model === 'ak400'
  const half = slim ? 46 : 60, depth = slim ? 14 : 25, radius = half - 3
  const frame = black ? 'Black polymer' : 'Beige polymer'
  const pad = black ? 'Black rubber' : 'Brown rubber'
  const fan = new Group()
  fan.name = slim ? 'NF-A9x14 HS-PWM' : black ? '120 mm FDB' : 'NF-F12 PWM'
  const tools = batch()
  const h = half - .45, k = h - (black ? 8 : 3)
  const body = contour([[-k, -h], [k, -h], [h, -k], [h, k], [k, h], [-k, h], [-h, k], [-h, -k]])
  body.holes.push(new Path().absarc(0, 0, radius, 0, turn, true))
  const bolt = slim ? 41.25 : 52.5
  for (const sx of signs) for (const sy of signs) {
    const x = sx * bolt, y = sy * bolt
    body.holes.push(new Path().absarc(x, y, 2.25, 0, turn, true))
    const edge = half - bolt
    const corner = contour([
      [-edge, -edge + 2.7], [-edge + 2.7, -edge], [edge - 2.7, -edge], [edge, -edge + 2.7], [edge, edge - 2.7],
      [edge - 2.7, edge], [-edge + 2.7, edge], [-edge, edge - 2.7],
    ])
    corner.holes.push(new Path().absarc(0, 0, 2.5, 0, turn, true))
    for (const s of signs) {
      tools.add(pad, plate(corner, 1.2).translate(x, y, depth / 2 * s - (s === 1 ? 1.2 : 0)))
    }
    if (slim) {
      tools.cylinder('Steel hardware', [x, y, depth / 2 - .6], 3.5, 1.16, 'z')
      tools.box('Black rubber', [x, y, depth / 2 - .01], [4, .85, .02])
      tools.box('Black rubber', [x, y, depth / 2 - .01], [.85, 4, .02])
    }
  }
  tools.add(frame, plate(body, depth - 3, .45).translate(0, 0, 1.5 - depth / 2))
  // NF-F12의 후면 유도 날개 11개와 흡기구 계단형 테두리.
  const spokes = model === 'u12s' ? 11 : 4
  for (let i = 0; i < spokes; i++) {
    tools.add(frame, new BoxGeometry(radius - 12, 2.3, slim ? 1.5 : 3)
      .translate(radius / 2 + 6, 4, -depth * .427).rotateZ(i * turn / spokes + .4))
  }
  tools.cylinder(frame, [0, 0, -depth * .41], slim ? 14 : 18, depth * .1, 'z')
  for (const r of [radius, radius + 1.05]) {
    tools.add(frame, new TorusGeometry(r, .43, 6, 80).translate(0, 0, depth / 2 - 1.13))
  }
  tools.finish(fan, slim)
  fan.add(rotor(model, radius, depth))
  return fan
}

// 교차 홈과 스프링을 분리해 비스듬한 시점에서도 마운팅 나사의 형상이 드러난다.
function mounting(tools: Tools, black: boolean) {
  const coating = black ? 'Matte black coating' : 'Steel hardware'
  const metal = black ? coating : 'Nickel heatpipes'
  tools.box(metal, black ? [-5.1, 0, 0] : [-5, 0, 0], [black ? 9.8 : 10, 38, 40])
  tools.box(coating, [-11, 0, 0], black ? [3, 16, 97] : [3, 85, 14])
  for (const sign of signs) {
    const y = black ? 0 : sign * 39, z = black ? sign * 43.5 : 0
    tools.cylinder(coating, [-10, y, z], 2, 18)
    tools.cylinder(metal, [-20, y, z], 4.25, 2)
    tools.box('Black rubber', [-21.06, y, z], [.12, 5, 1])
    tools.box('Black rubber', [-21.06, y, z], [.12, 1, 5])
    const spiral: Point[] = Array.from({ length: 61 }, (_, i) =>
      [-18.5 + i * .098, y + 3.3 * Math.sin(i * turn / 12), z + 3.3 * Math.cos(i * turn / 12)])
    tools.wire('Steel hardware', .46, spiral, 60)
  }
  if (black) {
    for (let i = 0; i < 4; i++) tools.box('Copper contact', [-.12, 0, (i - 1.5) * 6.5], [.24, 38, 5.6])
  }
}

function pipes(tools: Tools, black: boolean) {
  const surface = black ? 'Matte black coating' : 'Nickel heatpipes'
  const lanes = black ? [29, 47, 47, 29] : [25, 45, 32, 45, 25]
  for (let i = 0; i < lanes.length; i++) {
    const offset = i - (lanes.length - 1) / 2
    const baseZ = 6.5 * offset, z = (black ? 8.1 : 7.2) * offset
    for (const side of signs) {
      const y = side * lanes[i]
      tools.wire(surface, 3, [
        [-5, 18 * side, baseZ], [-6.2, 22 * side, baseZ], [-12, y * .86, z],
        [-20, y, z], [-31, y, z], [-42, y, z],
      ])
      tools.cylinder(surface, [-97, y, z], 3, 110.1)
      if (!black) {
        tools.cylinder('Steel hardware', [-152.5, y, z], 3.6, 1.4)
        tools.cylinder(surface, [-154.4, y, z], 3.05, 2.8)
        tools.add(surface, new CylinderGeometry(3, 1.85, 2.2, 20).rotateZ(-quarter).translate(-156.9, y, z))
      }
    }
  }
}

// 대각 모서리와 철사 고정 홈을 포함한 한 장의 단면을 반복한다.
function finStack(tools: Tools, black: boolean) {
  const half = black ? 60 : 62.5
  const outline = contour([
    [-22.5, 5], [-22.5, half - 5], [-18, half], [7, half], [8, half - 2.3],
    [11, half - 2.3], [12, half], [18, half], [22.5, half - 5], [22.5, 5],
    [21, 4], [21, -4], [22.5, -5], [22.5, -half + 5], [18, -half],
    [12, -half], [11, -half + 2.3], [8, -half + 2.3], [7, -half], [-18, -half],
    [-22.5, -half + 5], [-22.5, -5], [-21, -4], [-21, 4],
  ])
  const material = black ? 'Black anodized fins' : 'Aluminium fins'
  const fin = plate(outline, .46).rotateY(quarter)
  const count = black ? 54 : 50
  for (let i = 0; i < count; i++) {
    const x = -152 + i * (black ? 114 : 110) / (count - 1)
    tools.add(material, fin.clone().translate(x, 0, 0))
    if (black) {
      // AK400의 후면은 일정 간격으로 돌출부가 교차하는 매트릭스 배열이다.
      const shift = Math.floor(i / 4) % 2 ? -3 : 3
      for (let y = -45; y <= 45; y += 15) {
        tools.box('Matte black coating', [x + .23, y + shift, -22.85], [.46, 7.6, .85])
      }
    }
  }
  fin.dispose()
}

function cap(tools: Tools) {
  const panel = contour([[-21, -57], [-18, -60], [18, -60], [21, -57],
    [21, 57], [18, 60], [-18, 60], [-21, 57]])
  tools.add('Black polymer', plate(panel, 2.8, .5).rotateY(quarter).translate(-154.38, 0, 0))
  // 사각 상판의 미세한 체크무늬와 모서리의 청록색 표식.
  for (let i = 0; i < 32; i++) {
    for (let j = 0; j < 10; j++) {
      if ((i + j) % 2 || i >= 26 && j > 4) continue
      tools.box('Matte black coating', [-154.91, 3.5 * (i - 15.5), 3.5 * (j - 4.5)], [.08, 3.1, 3.1])
    }
  }
  mark(tools, [-154.9, 47, 10], 'x')
}

// 원격 이미지를 불러오지 않고 금속판에 새겨진 작은 음각을 재현한다.
function engraving(root: Group, slim = false) {
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 192
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.font = 'bold 102px Arial, sans-serif'
  ctx.textAlign = 'center'
  for (const d of [3, 0]) {
    ctx.fillStyle = d ? '#e3e5e6' : '#606265'
    ctx.fillText('noctua', 256 + d, 132 + d)
  }
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  const label = new Mesh(new PlaneGeometry(.32, .12), new MeshStandardMaterial({
    name: 'Noctua engraving', map, transparent: true, depthWrite: false, roughness: .54, metalness: .35,
  }))
  label.name = 'Engraving'
  if (slim) {
    label.position.set(-.15, .57, 0)
    label.rotation.set(-quarter, -quarter, 0, 'YXZ')
  } else {
    label.position.x = -1.5205
    label.rotation.y = -quarter
  }
  root.add(label)
}

function clips(tools: Tools, black: boolean, x: number) {
  for (const s of signs) {
    const edge = s * (black ? 62.88 : 61.67)
    const seat = s * (black ? 58.3 : 60.74)
    const points: Point[] = [
      [x - 52.5, s * 52.5, 45], [x - 52.5, s * 52.5, 47.7],
      [x - 52.5, edge, 47.7], [x - 52.5, edge, 35], [x - 48, edge, 19],
      [x - 38, edge, -8], [x - 29, seat, -9.6], [x + 29, seat, -9.6],
      [x + 38, edge, -8], [x + 48, edge, 19], [x + 52.5, edge, 35],
      [x + 52.5, edge, 47.7], [x + 52.5, s * 52.5, 47.7], [x + 52.5, s * 52.5, 45],
    ]
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)))
    const wire = new TubeGeometry(curve, 88, .62, 8)
    // 보간한 철사의 외곽을 팬 클립까지 포함한 제품 너비에 맞춘다.
    wire.computeBoundingBox()
    const bounds = wire.boundingBox!
    wire.scale(1, (black ? 63.5 : 62.5) / Math.max(bounds.max.y, -bounds.min.y), 48.5 / bounds.max.z)
    tools.add(black ? 'Matte black coating' : 'Steel hardware', wire)
  }
}

function tower(root: Group, model: 'u12s' | 'ak400') {
  const black = model === 'ak400'
  const tools = batch()
  mounting(tools, black)
  pipes(tools, black)
  finStack(tools, black)
  if (black) cap(tools)
  else engraving(root)
  const x = black ? -92 : -95
  clips(tools, black, x)
  tools.finish(root)
  const fan = intake(model)
  fan.position.set(x / 100, 0, .36)
  root.add(fan)
}

// AM5의 긴 방향이 Y축이다. 열은 2개의 6 mm 관으로 퍼지고 측면 유리에서 보드 쪽으로 송풍한다.
function lowProfile(root: Group) {
  const tools = batch()
  tools.box('Nickel heatpipes', [-3.3, 0, 0], [6.6, 41, 40])
  for (const sign of signs) {
    const y = sign * 45
    tools.box('Steel hardware', [-3.1, y, 0], [2.4, 10, 70])
    tools.box('Steel hardware', [-4.7, sign * 32, 0], [2, 27, 21])
    for (const z of [-27, 27]) {
      tools.cylinder('Nickel heatpipes', [-4.4, y, z], 4.4, 4.4)
      tools.cylinder('Black rubber', [-2.13, y, z], 1.85, .18)
    }
    tools.box('Nickel heatpipes', [-15, sign * 56.45, 0], [16, 1, 92])
    for (const z of [-42, 42]) tools.box('Steel hardware', [-15, sign * 53, z], [15, 8, 2])
    tools.wire('Nickel heatpipes', 3, [
      [-12, -56 * sign, sign * 32], [-12, 36 * sign, sign * 32], [-12, 48 * sign, sign * 31],
      [-12, 53 * sign, sign * 24], [-11, 52 * sign, sign * 15], [-8, 43 * sign, sign * 10],
      [-5.6, 18 * sign, sign * 9], [-5.6, -18 * sign, sign * 9], [-9, -56 * sign, sign * 9],
    ], 52)
    tools.cylinder('Steel hardware', [-12, -55.98 * sign, sign * 32], 3.3, 1.2, 'y')
    for (const z of [-39, 39]) tools.box('Steel hardware', [-15, sign * 50, z], [16, 5, 12])
  }
  // 67장의 얇은 핀 사이에 실제 틈을 두어 어느 각도에서든 방열판의 깊이가 남는다.
  const outline = contour([
    [-46, 9], [-44, 7], [-23, 7], [-21, 6], [21, 6], [23, 7], [44, 7],
    [46, 9], [46, 21], [44, 23], [-44, 23], [-46, 21],
  ])
  const fin = plate(outline, .36).rotateX(quarter).rotateY(-quarter)
  for (let i = -33; i <= 33; i++) tools.add('Aluminium fins', fin.clone().translate(0, i * 1.51 + .18, 0))
  fin.dispose()
  tools.finish(root)
  engraving(root, true)
  const fan = intake('l9a')
  fan.position.x = -.30
  root.add(fan)
}

// 공통 피벗은 CPU 접촉면 중앙이다. 폭은 Y, 깊이는 Z, 높이는 -X다.
export function createCoolerModel(key: Cooler): Group {
  const node = new Group()
  node.name = key === 'ak400' ? 'DeepCool AK400 ZERO DARK' : key === 'u12s' ? 'Noctua NH-U12S' : 'Noctua NH-L9a-AM5'
  if (key === 'l9a') lowProfile(node)
  else tower(node, key)
  return node
}
