import {
  BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Group,
  Mesh, MeshStandardMaterial, Path, PlaneGeometry, Shape, SRGBColorSpace, TorusGeometry, Vector2,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const surfaces = {
  'Powder-coated steel': [0x30343a, .46, .45],
  'Steel grille': [0x686e73, .73, .32],
  'Chrome hardware': [0xadb1b6, .78, .35],
  'Black polymer': [0x202226, .05, .5],
  'Fan rotor': [0x454950, .14, .37],
  'Recesses': [0x090b0e, .04, .77],
  'Socket contacts': [0x94816a, .66, .41],
} as const
type Finish = keyof typeof surfaces
type Point = [number, number, number]
const quarter = Math.PI / 2
const turn = Math.PI * 2
const signs = [-1, 1]
const steel = 'Powder-coated steel', plastic = 'Black polymer', voids = 'Recesses'
const chrome = 'Chrome hardware', grille = 'Steel grille'

// 부품 내부는 mm로 설계하고 재질별로 합친 뒤 뷰어 단위로 변환한다.
function batch() {
  const pieces = new Map<Finish, BufferGeometry[]>()
  function add(surface: Finish, part: BufferGeometry) {
    const list = pieces.get(surface) ?? []
    const flat = part.index ? part.toNonIndexed() : part
    if (flat !== part) part.dispose()
    flat.deleteAttribute('uv')
    list.push(flat)
    pieces.set(surface, list)
  }
  function box(surface: Finish, at: Point, size: Point, radius = 0) {
    const part = radius ? new RoundedBoxGeometry(...size, 1, radius) : new BoxGeometry(...size)
    add(surface, part.translate(...at))
  }
  function screw(x: number, y: number, z: number, rear = false) {
    const head = new CylinderGeometry(2.75, 3.1, 1.3, 18)
    if (rear) head.rotateX(-quarter)
    add(chrome, head.translate(x, y, z))
    for (const [w, h] of [[3.5, .85], [.85, 3.5]]) {
      if (rear) box(voids, [x, y, z - .67], [w, h, .06])
      else box(voids, [x, y + .67, z], [w, .06, h])
    }
  }
  function build(name: string) {
    const root = new Group()
    root.name = name
    for (const [name, shapes] of pieces) {
      const [color, metalness, roughness] = surfaces[name]
      const geometry = mergeGeometries(shapes).scale(.01, .01, .01)
      const mesh = new Mesh(geometry, new MeshStandardMaterial({ name, color, metalness, roughness }))
      mesh.name = name
      root.add(mesh)
      shapes.forEach(shape => shape.dispose())
    }
    return root
  }
  return { add, box, screw, build }
}

type Tools = ReturnType<typeof batch>

function panel(w: number, h: number) {
  const shape = new Shape()
  shape.moveTo(-w, -h).lineTo(w, -h).lineTo(w, h).lineTo(-w, h).closePath()
  return shape
}

function press(shape: Shape, depth: number) {
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 36 })
}

// 팬과 그릴 사이의 간격을 두고, 허브와 피치가 있는 일곱 날개만 한 축으로 묶는다.
function rotor() {
  const { add, build } = batch()
  const outline = new Shape()
  outline.moveTo(12, -4).bezierCurveTo(24, -11, 35, -10, 41, -3)
    .quadraticCurveTo(41.5, 7, 37, 16).bezierCurveTo(33, 8, 23, 5, 12, 5).closePath()
  const blade = new ExtrudeGeometry(outline, { depth: .7, bevelEnabled: false, curveSegments: 10 })
    .rotateX(-quarter)
  const points = blade.getAttribute('position')
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), z = points.getZ(i)
    points.setY(i, points.getY(i) + (z + 3) * (.62 - x * .006))
  }
  blade.computeVertexNormals()
  for (let i = 0; i < 7; i++) add('Fan rotor', blade.clone().rotateY(i * turn / 7))
  blade.dispose()
  add('Fan rotor', new CylinderGeometry(13.5, 14.5, 12, 48))
  add(plastic, new CylinderGeometry(11.9, 11.9, .6, 48).translate(0, 6.24, 0))
  add('Fan rotor', new TorusGeometry(11.5, .36, 6, 48).rotateX(quarter).translate(0, 6.53, 0))
  const fan = build('SFX fan')
  fan.userData.fanAxis = 'y'
  fan.position.set(.075, .205, 0)
  return fan
}

function intake({ add, box, screw }: Tools) {
  const cover = panel(61.5, 47.5)
  cover.holes.push(new Path().absarc(7.5, 0, 43.2, 0, turn, true))
  add(steel, press(cover, 1.2).rotateX(-quarter).translate(0, 27.9, 0))
  add(voids, new CylinderGeometry(44, 44, 1.5, 72).translate(7.5, 12.5, 0))
  for (let i = 0; i < 4; i++) {
    add(plastic, new BoxGeometry(35, 1.5, 3).translate(34, 13.6, 0).rotateY(.68 + i * quarter).translate(7.5, 0, 0))
  }

  // 동심 고리를 지지하는 X형 강선과 네 모서리 고정 고리.
  for (let r = 11; r < 44; r += 4.6) {
    add(grille, new TorusGeometry(r, .64, 8, 72).rotateX(quarter).translate(7.5, 31.11, 0))
  }
  for (const sign of signs) {
    add(grille, new CylinderGeometry(.78, .78, 110.7, 8)
      .rotateX(quarter).rotateY(sign * quarter / 2).translate(7.5, 29.75, 0))
    for (const side of signs) {
      const x = 7.5 + sign * 41.25, z = side * 41.25
      add(grille, new TorusGeometry(3, .8, 6, 24).rotateX(quarter).translate(x, 29.75, z))
      screw(x, 30.68, z)
    }
    box(voids, [-54, 29.16, sign * 37], [8, .16, 1.3])
    screw(-56, 29.66, sign * 42)
  }
}

function exhaust({ add, box, screw }: Tools) {
  const panelShape = panel(61.5, 29.8)
  for (let row = -5; row <= 5; row++) {
    for (let col = 0; col < 21; col++) {
      const x = -56 + 5.45 * col + Math.abs(row % 2) * 2.725, y = 4.72 * row
      if ((x < 2 && Math.abs(y) < 18) || (Math.abs(x) > 50 && Math.abs(y) > 18)) continue
      const points = Array.from({ length: 6 }, (_, i) =>
        new Vector2(x + 2.62 * Math.sin(turn * i / 6), y + 2.62 * Math.cos(turn * i / 6)))
      panelShape.holes.push(new Path(points))
    }
  }
  add(steel, press(panelShape, .92).translate(0, -1.2, -47.5))
  box(voids, [0, -1.2, -45.5], [122, 59, .8])
  for (const side of signs) for (const end of signs) screw(56 * side, 24.5 * end - 1, -48, true)
  const rim = panel(17, 12.5)
  const slot = new Path()
  slot.moveTo(-13, -9).lineTo(13, -9).lineTo(13, 4).lineTo(8, 9).lineTo(-8, 9).lineTo(-13, 4).closePath()
  rim.holes.push(slot)
  add(plastic, press(rim, 2.7).translate(-37, -1, -50))
  box(voids, [-37, -1, -47.8], [28, 19, .5])
  for (const x of [-7, 0, 7]) box(chrome, [-37 + x, x ? -4 : 3, -48.8], [1.65, 4.5, 1.6], .24)
  box(plastic, [-9, -1, -48.2], [17, 24, 1.7], .7)
  add(voids, new RoundedBoxGeometry(13, 20, 1.45, 1, .5).rotateX(-.085).translate(-9, -1, -48.39))
  box(chrome, [-9, 4, -49.59], [.77, 3.7, .15])
  add(chrome, new TorusGeometry(1.7, .34, 5, 18).rotateX(-.085).translate(-9, -5, -48.97))
}

function outlets({ box }: Tools) {
  box(steel, [0, -1.2, 46.7], [123, 60.5, 1.6])
  // 24핀의 두 행과 보조전원 소켓은 케이스에 설치했을 때 아래를 향한다.
  function socket(x: number, y: number, cols: number) {
    const width = 4.1 * cols + 2.1
    box(plastic, [x, y, 48.5], [width, 10.3, 2.3], .52)
    box(plastic, [x, y + 5.8, 49], [7.2, 1.8, 2], .45)
    for (let pin = 0; pin < cols; pin++) {
      for (const side of signs) {
        const u = x + (pin - (cols - 1) / 2) * 4.1, v = y + 2.05 * side
        box(voids, [u, v, 49.68], [3.36, 3.36, .11])
        box('Socket contacts', [u, v, 49.76], [.97, .97, .1])
      }
    }
  }
  socket(-35.5, 8, 12)
  socket(3.5, 8, 4)
  socket(26, 8, 4)
  socket(48.5, 8, 4)
  for (const x of [-48.5, -30.5, 10, 28, 46]) socket(x, -10, 3)
  socket(-11, -10, 4)
  for (const y of [-19.5, 19.5]) {
    box(grille, [0, y, 47.56], [113, .44, .14])
    for (const x of [-56.5, 56.5]) box(grille, [x, y, 47.56], [.38, 2.9, .14])
  }
}

// 예시 파워의 이름·단자 구분만 인쇄한다. 출력이나 인증 등급을 가정하지 않는다.
function decal(root: Group) {
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 150
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#16191c'
  ctx.fillRect(0, 0, 640, 150)
  ctx.fillStyle = '#d4d7da'
  ctx.font = 'bold italic 102px Arial'
  ctx.fillText('SFX', 20, 112)
  ctx.fillRect(253, 27, 3, 96)
  ctx.font = 'bold 37px Arial'
  ctx.fillText('POWER SUPPLY', 281, 69)
  ctx.font = '24px monospace'
  ctx.fillStyle = '#b0b4b8'
  ctx.fillText('MODULAR', 283, 113)
  for (let i = 0; i < 15; i++) ctx.fillRect(451 + i * 10, 89, 4.5, 25)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  const material = new MeshStandardMaterial({ name: 'SFX label', map, roughness: .68 })
  const strip = new Mesh(new PlaneGeometry(.63, .147).rotateZ(-quarter).rotateX(-quarter), material)
  strip.position.set(-.495, .292, 0)
  const side = new Mesh(new PlaneGeometry(.61, .143).rotateY(-quarter), material)
  side.position.x = -.625
  root.add(strip, side)
}

// 무브랜드 SFX. 장착 방향은 조립 장면에서 정하고 여기서는 팬 +Y, 전원 입력 -Z를 유지한다.
export function createSfxSupply(): Group {
  const tools = batch()
  tools.box(steel, [0, -31, 0], [125, 1.5, 95])
  for (const sign of signs) {
    tools.box(steel, [sign * 61.84, -.6, 0], [1.08, 59.4, 95])
    tools.box(plastic, [sign * 62.02, 24.9, 0], [.96, .44, 93])
    for (const z of [-39, -36, -33, 33, 36, 39]) {
      tools.box(voids, [sign * 62.11, 1, z], [.78, 32, 1.25])
    }
  }
  intake(tools)
  exhaust(tools)
  outlets(tools)
  const root = tools.build('SFX')
  root.add(rotor())
  decal(root)
  return root
}
