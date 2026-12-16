import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, ExtrudeGeometry,
  Group, Mesh, MeshStandardMaterial, Path, PlaneGeometry, Shape, SRGBColorSpace,
} from 'three'
import { geometryBatches } from './geometryBatches.ts'

type Point = [number, number]
type Brush = CanvasRenderingContext2D
type MemoryKey = 'beast16' | 'ripjaws32'
const quarter = Math.PI / 2

function surface(name: string, color: number, metalness = .28, roughness = .48) {
  const material = new MeshStandardMaterial({ color, metalness, roughness })
  material.name = name
  return material
}

// 잉크가 묻은 부분만 그리므로 인쇄 사이로 금속 표면의 결이 그대로 보인다.
function ink(name: string, width: number, height: number, draw: (ctx: Brush) => void) {
  const material = surface(name, 0xffffff, .16, .49)
  if (typeof document === 'undefined') return material
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return material
  draw(ctx)
  material.map = new CanvasTexture(canvas)
  material.map.colorSpace = SRGBColorSpace
  material.map.anisotropy = 8
  material.alphaTest = .28
  material.polygonOffset = true
  material.polygonOffsetFactor = -1
  material.polygonOffsetUnits = -1
  return material
}

function polygon(points: Point[]) {
  const path = new Shape()
  path.moveTo(...points[0])
  for (let i = 1; i < points.length; i++) path.lineTo(...points[i])
  path.closePath()
  return path
}

// 부품 정면을 XY 평면의 mm 단위로 작성한 다음 실장 방향으로 한 번만 변환한다.
function model() {
  const { add, merge } = geometryBatches<MeshStandardMaterial>()
  function box(material: MeshStandardMaterial, x: number, y: number, z: number, w: number, h: number, d: number) {
    add(material, new BoxGeometry(w, h, d).translate(x, y, z))
  }
  function plate(material: MeshStandardMaterial, profile: Shape | Point[], z: number, depth: number, edge = 0) {
    const shape = Array.isArray(profile) ? polygon(profile) : profile
    add(material, new ExtrudeGeometry(shape, {
      depth: depth - edge * 2, bevelEnabled: edge > 0, bevelSegments: 1,
      bevelThickness: edge, bevelSize: edge, curveSegments: 5,
    }).translate(0, 0, z - depth / 2 + edge))
  }
  function build(name: string, processor = false) {
    const group = new Group()
    group.name = name
    for (const [material, geometry] of merge()) {
      if (processor) geometry.rotateY(-quarter)
      else geometry.rotateZ(quarter)
      geometry.scale(.01, .01, .01)
      const mesh = new Mesh(geometry, material)
      mesh.name = material.name
      group.add(mesh)
    }
    return group
  }
  return { add, box, plate, build }
}

// 평평한 도금 접점마다 별도 메시와 임시 도형을 만들지 않는다. 한 면을 삼각형 부채로 채운다.
function contacts(count: number, corners: number, point: (pin: number, corner: number) => Point) {
  const xyz = new Float32Array(count * corners * 3)
  const indices = new Uint16Array(count * (corners - 2) * 3)
  let index = 0
  for (let pin = 0; pin < count; pin++) {
    const start = pin * corners
    for (let i = 0; i < corners; i++) {
      const [x, y] = point(pin, i)
      xyz[(start + i) * 3] = x
      xyz[(start + i) * 3 + 1] = y
      if (i < 2) continue
      indices[index++] = start
      indices[index++] = start + i - 1
      indices[index++] = start + i
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(xyz, 3))
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(count * corners * 2), 2))
  geo.setIndex(new BufferAttribute(indices, 1))
  geo.computeVertexNormals()
  return geo
}

// 접점 영역은 40×48에서 중앙의 수동소자 자리 10×22를 비운 근사 형상이다.
// 조립·분해용 외형에만 쓰며 실제 핀 배열이나 전기적 배치를 뜻하지 않는다.
function landGrid() {
  const ring = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)])
  const pads: Point[] = []
  for (let y = -23.5; y <= 23.5; y++) {
    for (let x = -19.5; x <= 19.5; x++) {
      if (Math.abs(x) < 5 && Math.abs(y) < 11) continue
      pads.push([x * .88, y * .873])
    }
  }
  return contacts(pads.length, 8, (pin, i) => [pads[pin][0] + .335 * ring[i][0], pads[pin][1] + .32 * ring[i][1]])
    .rotateY(Math.PI).translate(0, 0, -4.4)
}

// Intel Core i7-12700F, LGA1700. 원점은 쿨러가 닿는 니켈 상판의 중심이다.
// https://www.intel.com/content/www/us/en/products/sku/134592/intel-core-i712700f-processor-25m-cache-up-to-4-90-ghz/ordering.html
export function createProcessor(): Group {
  const { add, box, plate, build } = model()
  const substrate = surface('CPU PCB substrate', 0x0e534e)
  const nickel = surface('CPU brushed nickel', 0xd5d1c9, .82, .34)
  const gold = surface('CPU gold contacts', 0xeac275, .74, .34)
  const seal = surface('CPU recess', 0x142426)
  const solder = surface('CPU solder', 0xd5d5cf, .68, .33)
  const ceramic = surface('CPU ceramic', 0x76634c)
  const outline = new Shape()
  outline.moveTo(-18.75, -22.2).lineTo(-18.45, -22.5)
  outline.lineTo(1.25, -22.5).absarc(2.25, -22.5, 1, Math.PI, 0, true)
  outline.lineTo(18.45, -22.5).lineTo(18.75, -22.2).lineTo(18.75, 22.2).lineTo(18.45, 22.5)
  outline.lineTo(4.5, 22.5).absarc(3.5, 22.5, 1, 0, -Math.PI, true)
  outline.lineTo(-18.45, 22.5).lineTo(-18.75, 22.2).closePath()
  plate(substrate, outline, -3.68, 1.36)
  add(gold, landGrid())

  // 고정 클립이 누르는 양옆 턱과 위로 갈수록 좁아지는 모따기.
  box(seal, 0, 0, -2.84, 31.8, 39.9, .36)
  const wings: Point[] = [[-15.9, 18.3], [-15.9, 9.8], [-16.5, 8.3], [-18.28, 7.2],
    [-18.28, -7.2], [-16.5, -8.3], [-15.9, -9.8], [-15.9, -18.3],
    [-14.1, -20], [14.1, -20], [15.9, -18.3], [15.9, -9.8], [16.5, -8.3], [18.28, -7.2],
    [18.28, 7.2], [16.5, 8.3], [15.9, 9.8], [15.9, 18.3], [14.1, 20], [-14.1, 20]]
  plate(nickel, wings, -2.04, 1.42, .21)
  const lid = new Shape()
  lid.moveTo(-13.4, -19.9).lineTo(13.4, -19.9).quadraticCurveTo(15.55, -19.9, 15.55, -17.75)
  lid.lineTo(15.55, 17.75).quadraticCurveTo(15.55, 19.9, 13.4, 19.9)
  lid.lineTo(-13.4, 19.9).quadraticCurveTo(-15.55, 19.9, -15.55, 17.75)
  lid.lineTo(-15.55, -17.75).quadraticCurveTo(-15.55, -19.9, -13.4, -19.9)
  plate(nickel, lid, -.78, 1.56, .4)
  const stamp = ink('Core i7-12700F printing', 768, 256, ctx => {
    ctx.fillStyle = '#313333'
    ctx.font = 'bold 59px Arial, sans-serif'
    ctx.fillText('INTEL® CORE™ i7', 7, 65)
    ctx.fillText('i7-12700F', 7, 134)
    ctx.font = '50px Consolas, monospace'
    ctx.fillText('SRL4R', 7, 201)
  })
  add(stamp, new PlaneGeometry(24, 8).translate(-1, 11.5, 0))
  plate(gold, [[-17.84, -21.63], [-16.2, -21.63], [-17.84, -20]], -2.975, .06)
  for (const side of [-1, 1]) {
    for (let n = 0; n < 15; n++) {
      add(gold, new CircleGeometry(.14, 8).translate((7.6 + n * .47) * side, 21.76, -2.96))
      add(gold, new CircleGeometry(.12, 8).translate((7.6 + n * .47) * side, -21.76, -2.96))
    }
    for (const y of [-14.3, -12.8, -11.3, 11.3, 12.8, 14.3]) {
      box(solder, side * 17.58, y, -2.74, .58, 1.14, .55)
      box(seal, side * 17.58, y, -2.67, .61, .65, .51)
    }
  }
  for (let column = 0; column < 4; column++) {
    const x = (column - 1.5) * 2
    for (let n = 0; n < 15; n++) {
      const y = (n - 7) * 1.22
      box(solder, x, y, -4.37, 1.52, .69, .04)
      box(ceramic, x, y, -4.38, .97, .72, .04)
    }
  }
  return build('Intel Core i7-12700F', true)
}

// DDR4 기판은 중앙 부근의 키, 래치 홈, 양 끝으로 갈수록 높아지는 접촉 변을 가진다.
function dimmBoard({ plate, add, box }: ReturnType<typeof model>) {
  const board = surface('DIMM black PCB', 0x161b21)
  const gold = surface('DIMM gold contacts', 0xf5c569, .67, .31)
  const solder = surface('DIMM solder', 0xb1aa97, .62, .41)
  const profile = polygon([
    [-66.675, .94], [-40, 0], [-4.96, 0], [-4.96, 3.25], [-4.55, 3.88], [-3.45, 3.88],
    [-3.04, 3.25], [-3.04, 0], [40, 0], [66.675, .94],
    [66.675, 7.1], [64.78, 7.1], [64.78, 10], [66.675, 10],
    [66.675, 14.8], [64.78, 14.8], [64.78, 18], [66.675, 18],
    [66.675, 31.25], [-66.675, 31.25],
    [-66.675, 18], [-64.78, 18], [-64.78, 14.8], [-66.675, 14.8],
    [-66.675, 10], [-64.78, 10], [-64.78, 7.1], [-66.675, 7.1],
  ])
  for (const side of [-1, 1]) {
    const hole = new Path()
    hole.absarc(side * 65.1, 3.8, .78, 0, 2 * Math.PI)
    profile.holes.push(hole)
    for (let i = 0; i < 42; i++) {
      const x = (i - 20.5) * 3
      box(solder, x, 5.4, side * .69, 1.56, .62, .26)
      box(board, x, 5.4, side * .79, .96, .63, .24)
    }
  }
  plate(board, profile, 0, 1.22)
  const fingers = contacts(144, 4, (pin, i) => {
    const x = (pin < 68 ? -62.95 + pin * .85 : -2.1 + (pin - 68) * .85) + (i === 1 || i === 2 ? .31 : -.31)
    return [x, i > 1 ? 4.22 : .22 + Math.max(0, Math.abs(x) - 40) * .035]
  })
  add(gold, fingers.clone().translate(0, 0, .63))
  // 뒷면의 키 위치는 그대로 두고 삼각형과 법선만 뒤집는다.
  fingers.index!.array.reverse()
  fingers.computeVertexNormals()
  add(gold, fingers.translate(0, 0, -.63))
}

// 133.35 × 34 × 7.2 mm. 상단 계단, 사선 프레스와 낮은 바깥 날개가 있는 비발광 모델.
// https://www.kingston.com/datasheets/KF432C16BBK2_16.pdf#page=2
function beast({ plate, add }: ReturnType<typeof model>, body: MeshStandardMaterial, trim: MeshStandardMaterial) {
  const contour: Point[] = [[-63.85, 6.6], [63.85, 6.6], [63.85, 28], [62, 28], [62, 31.4],
    [56, 31.4], [53.5, 33.8], [23, 33.8], [21, 31.8], [3, 31.8], [1, 33.8], [-8.5, 33.8],
    [-10.5, 31.8], [-16, 31.8], [-18.3, 33.8], [-60, 33.8], [-62, 31.5], [-63.85, 31.5]]
  plate(body, contour, 0, 5.35, .2)
  for (const side of [-1, 1]) {
    const z = side * 3.05
    plate(trim, [[-63.4, 7.1], [-51.2, 27.9], [-18.3, 27.9], [-16.6, 30], [21.3, 30],
      [23.2, 31.8], [51.4, 31.8], [54, 29.4], [29, 29.4], [26, 26], [6, 26], [-5.8, 10.6],
      [-54.5, 10.6], [-57.3, 7.1]], z, 1.04, .24)
    plate(trim, [[16.8, 7.2], [20.7, 13], [36, 13], [39, 10.6], [59, 10.6], [59, 19.1],
      [63.35, 24.3], [63.35, 7.2]], z, 1.04, .24)
    for (const x of [0, 5.5, 11]) {
      const length = 10 - x * .29
      plate(trim, [[x, 24.6], [x + 2.6, 24.6], [x + 2.6 - length, 24.6 - length * 1.39],
        [x - length, 24.6 - length * 1.39]].map(([a, b]) => [a + 10.5, b]), z, .98, .23)
    }
    for (const x of [-49, -42, -35, -28]) {
      plate(trim, [[x, 33.72], [x + 4.8, 33.72], [x + 7.1, 29.15], [x + 2.3, 29.15]], z, .85, .15)
    }
  }
  const logo = ink('FURY Beast printing', 512, 176, ctx => {
    ctx.fillStyle = '#e0e1e5'
    ctx.font = 'bold 22px Arial, sans-serif'
    ctx.fillText('K I N G S T O N', 70, 28)
    // 대각선으로 잘린 끝과 아래로 길게 내려오는 F·Y는 일반 이탤릭체와 구분된다.
    ctx.transform(.93, 0, -.4, 1, 65, 43)
    ctx.fill(new Path2D('M0 0 H110 L99 21 H36 L50 36 H99 V57 H30 V92 L0 127 V34 L22 34 Z'))
    ctx.fill(new Path2D('M114 0 H144 V64 H200 V0 H230 V66 L210 88 H114 Z'))
    ctx.fill(new Path2D('M240 0 H350 V45 L335 61 H314 L365 105 L305 86 L267 40 H321 V21 H268 V88 H240 Z'))
    ctx.fill(new Path2D('M360 0 H389 V33 H442 V0 H470 V52 H429 V96 L399 126 V52 H360 Z'))
  })
  const badge = ink('Beast DDR4 printing', 384, 144, ctx => {
    ctx.fillStyle = '#dedfe3'
    ctx.font = 'bold italic 32px Arial, sans-serif'
    ctx.fillText('DDR4', 271, 34)
    ctx.font = '1000 italic 83px Arial Black, Arial, sans-serif'
    ctx.fillText('BEAST', 30, 122, 324)
  })
  add(logo, new PlaneGeometry(41, 14).translate(-28.2, 19.7, 3.6))
  add(badge, new PlaneGeometry(29, 10.9).translate(41.4, 20.49, 2.7))
}

// Ripjaws V 공개 높이 42 mm. 폭은 DDR4 기판 기준, 두께와 측면 절곡은 사진에 맞춘 근사치다.
// https://www.gskill.com/product/165/184/1536110922/F4-3200C16D-32GVK
function ripjaws({ plate, add, box }: ReturnType<typeof model>, body: MeshStandardMaterial, trim: MeshStandardMaterial) {
  const badge = surface('Ripjaws badge recess', 0x101015, .3, .31)
  plate(body, [[-63.7, 6.65], [63.7, 6.65], [63.7, 26], [66.1, 26], [66.1, 32],
    [41, 39.3], [41, 40.5], [28, 41.55], [26, 40], [-26, 40], [-28, 41.55], [-41, 40.5],
    [-41, 39.3], [-66.1, 32], [-66.1, 26], [-63.7, 26]], 0, 5.4, .2)
  for (const side of [-1, 1]) {
    box(trim, 30 * side, 41.46, 0, 4.5, 1.08, 5.5)
    plate(trim, [[-41, 39.9], [-34.1, 40.8], [-21.7, 23.5], [21.7, 23.5], [34.1, 40.8],
      [41, 39.9], [19.6, 7.1], [-19.6, 7.1]], side * 2.965, 1.01, .28)
    plate(badge, [[-32, 37.5], [32, 37.5], [22.25, 24], [-22.25, 24]], side * 2.89, .54, .19)
    for (const wing of [-1, 1]) {
      plate(trim, [[42 * wing, 38.6], [65.8 * wing, 31.8], [65.8 * wing, 26.6],
        [34 * wing, 26.6]], side * 3, 1, .27)
      for (let n = 0; n < 4; n++) {
        const y = 14 + n * 3.15
        const x = 26 + n * 2
        plate(trim, [[x * wing, y], [62.6 * wing, y], [62.6 * wing, y + 1.5],
          [(x + 1.1) * wing, y + 1.5]], side * 2.94, .88, .22)
      }
    }
  }
  const logo = ink('Ripjaws V printing', 896, 180, ctx => {
    ctx.fillStyle = '#fa3839'
    ctx.font = 'bold italic 42px Arial, sans-serif'
    ctx.fillText('G.SKILL', 43, 97, 190)
    ctx.fillStyle = '#e3e5ea'
    ctx.font = 'bold italic 89px Georgia, serif'
    ctx.fillText('RIPJAWS', 234, 122, 443)
    ctx.font = 'bold 33px Arial, sans-serif'
    ctx.fillText('DDR4', 720, 46)
    ctx.font = 'bold italic 138px Georgia, serif'
    ctx.fillText('V', 701, 158)
  })
  add(logo, new PlaneGeometry(54.5, 10.96).translate(0, 30.9, 3.18))
}

// 한 번에 한 장만 만든다. 원점은 보드에 꽂히는 변의 중앙이다.
export function createMemory(key: MemoryKey): Group {
  const parts = model()
  const body = surface('DIMM matte anodized aluminium', 0x232529, .49, .48)
  const trim = surface('DIMM anodized folds', 0x37393d, .62, .4)
  dimmBoard(parts)
  const fury = key === 'beast16'
  if (fury) beast(parts, body, trim)
  else ripjaws(parts, body, trim)
  const marker = ink('DIMM product label', 512, 128, ctx => {
    ctx.fillStyle = '#dbdfdb'
    ctx.fillRect(0, 0, 512, 128)
    ctx.fillStyle = '#14171b'
    ctx.font = 'bold 30px Consolas, monospace'
    ctx.fillText(fury ? 'KF432C16BBK2/16' : 'F4-3200C16D-32GVK', 18, 42)
    ctx.font = '24px Arial, sans-serif'
    ctx.fillText(fury ? 'DDR4-3200   8GB   1.35V' : 'DDR4-3200   16GB   1.35V', 18, 79)
    ctx.fillText(fury ? 'Kingston FURY Beast' : 'G.SKILL Ripjaws V', 18, 110)
  })
  parts.box(body, 0, 17, -3, 41, 10.25, fury ? 1.16 : .96)
  parts.add(marker, new PlaneGeometry(41, 10.25).rotateY(Math.PI).translate(0, 17, fury ? -3.6 : -3.5))
  return parts.build(fury ? 'Kingston FURY Beast DDR4 8GB' : 'G.SKILL Ripjaws V DDR4 16GB')
}
