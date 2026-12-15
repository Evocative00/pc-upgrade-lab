import {
  BoxGeometry, CanvasTexture, CylinderGeometry, DataTexture, DoubleSide, ExtrudeGeometry, Group,
  LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, Path, PlaneGeometry,
  RepeatWrapping, RingGeometry, Shape, SRGBColorSpace, TorusGeometry, type BufferGeometry,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// 제작 좌표는 mm, 원점은 발을 포함한 외곽의 중심. 장착 좌표는 뷰어용 근사치다.
export const caseDimensions = {
  pop: { width: 215, height: 454, depth: 473.5, feet: 15, boardX: 77, boardTop: 187, boardRear: -226, slots: 7 },
  ap201: { width: 205, height: 350, depth: 460, feet: 17, boardX: 73.5, boardTop: 137, boardRear: -221, slots: 4 },
  nr200: { width: 185, height: 292, depth: 376, feet: 18, boardX: 73.5, boardTop: 104.5, boardRear: -176, slots: 3 },
} as const
type CaseKey = keyof typeof caseDimensions
type Position = [number, number, number]
const sides = [-1, 1]
const quarter = Math.PI / 2
const tau = Math.PI * 2

function finish(name: string, color: number, metalness = .45, roughness = .45) {
  return new MeshStandardMaterial({ name, color, metalness, roughness })
}

// 마름모 격자의 반 칸씩 엇갈린 타공. 가까이에서 실제로 뚫린 부분은 잘라내고
// 먼 거리의 밉맵에서는 금속의 평균 면적만큼 빛을 가려 깜빡임을 줄인다.
function perforations(hexagonal: boolean) {
  const size = 64, ratio = Math.sqrt(3)
  const data = new Uint8Array(size * size * 4)
  const radius = (u: number, v: number) => hexagonal
    ? Math.max(u, (u + ratio * v) / 2)
    : Math.hypot(u, v)
  for (let i = 0; i < size * size; i++) {
    const x = Math.abs((i % size + .5) / size - .5)
    const y = Math.abs((Math.floor(i / size) + .5) / size - .5)
    const d = Math.min(radius(x, y * ratio), radius(.5 - x, (.5 - y) * ratio))
    const hole = hexagonal ? .387 : .344
    const highlight = d < hole + .032 ? 255 : 164
    data.set([highlight, highlight, highlight, d < hole ? 0 : 255], i * 4)
  }
  const map = new DataTexture(data, size, size)
  map.name = hexagonal ? 'Hexagonal mesh' : 'Circular mesh'
  map.wrapS = map.wrapT = RepeatWrapping
  map.generateMipmaps = true
  map.anisotropy = 8
  map.minFilter = LinearMipmapLinearFilter
  map.magFilter = LinearFilter
  map.needsUpdate = true
  const mat = finish(map.name, 0x383b40, .34, .53)
  Object.assign(mat, { map, transparent: true, depthWrite: false, side: DoubleSide, alphaTest: .08, forceSinglePass: true })
  return mat
}

function rectangle(x: number, y: number, w: number, h: number) {
  const path = new Path()
  path.moveTo(x - w / 2, y - h / 2).lineTo(x - w / 2, y + h / 2)
    .lineTo(x + w / 2, y + h / 2).lineTo(x + w / 2, y - h / 2).closePath()
  return path
}

function plate(w: number, h: number, depth: number, holes: Path[], bevel = .3) {
  const shape = new Shape()
  shape.moveTo(-w / 2, -h / 2).lineTo(w / 2, -h / 2).lineTo(w / 2, h / 2).lineTo(-w / 2, h / 2).closePath()
  shape.holes = holes
  return new ExtrudeGeometry(shape, {
    depth, curveSegments: 28, bevelEnabled: !!bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1,
  }).translate(0, 0, -depth / 2)
}

// 열리는 측판·각 슬롯·회전자 외의 고정 형상은 재질별로 합친다.
function factory() {
  const paint = finish('Powder coated chassis', 0x24272c, .4, .5)
  const trim = finish('Anodized edge', 0x393e45, .55, .39)
  const dark = finish('Polymer recess', 0x101216, .11, .57)
  const bright = finish('Machined fasteners', 0x969ca3, .67, .32)
  const silk = finish('Matte black rotor', 0x2b2e33, .18, .46)
  const round = perforations(false)
  const hex = perforations(true)
  const batches = new Map<Group, Map<MeshStandardMaterial, BufferGeometry[]>>()
  function parts(parent: Group) {
    const buckets = batches.get(parent) ?? new Map<MeshStandardMaterial, BufferGeometry[]>()
    batches.set(parent, buckets)
    function add(mat: MeshStandardMaterial, geometry: BufferGeometry) {
      const group = buckets.get(mat) ?? []
      const triangles = geometry.index ? geometry.toNonIndexed() : geometry
      if (geometry !== triangles) geometry.dispose()
      group.push(triangles)
      buckets.set(mat, group)
    }
    function box(mat: MeshStandardMaterial, center: Position, size: Position, radius = 0) {
      const geometry = radius ? new RoundedBoxGeometry(...size, 1, radius) : new BoxGeometry(...size)
      add(mat, geometry.translate(...center))
    }
    function disc(mat: MeshStandardMaterial, center: Position, r: number, depth: number, axis: 'x' | 'y' | 'z' = 'z') {
      const cylinder = new CylinderGeometry(r, r, depth, 24)
      if (axis === 'z') cylinder.rotateX(quarter)
      if (axis === 'x') cylinder.rotateZ(quarter)
      add(mat, cylinder.translate(...center))
    }
    function screw(x: number, y: number, z: number) {
      disc(trim, [x, y, z], 3.2, 2)
      for (const angle of [.4, quarter + .4]) {
        add(dark, new BoxGeometry(3.5, .85, .28).rotateZ(angle).translate(x, y, z - 1))
      }
    }
    function screen(center: Position, w: number, h: number, pitch: number, axis: 'x' | 'y' | 'z',
      pattern: 'round' | 'hex' | 'folded' = 'round') {
      const folded = pattern === 'folded'
      const sheet = folded ? new PlaneGeometry(w, h, 6, 10) : new PlaneGeometry(w, h)
      // 낮은 삼각 절곡면에서 조명이 꺾이는 Pop Air 전면.
      if (folded) {
        const pos = sheet.getAttribute('position')
        for (let i = 0; i < pos.count; i++) {
          const x = i % 7, y = Math.floor(i / 7)
          if (x > 0 && x < 6 && y > 0 && y < 10) pos.setZ(i, (x + y) % 2 ? -3.5 : 1.6)
        }
      }
      const uv = sheet.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * w / pitch, uv.getY(i) * h / (pitch * Math.sqrt(3)))
      }
      if (axis === 'x') sheet.rotateY(quarter)
      if (axis === 'y') sheet.rotateX(-quarter)
      sheet.translate(...center)
      if (folded) {
        const flat = sheet.toNonIndexed()
        flat.computeVertexNormals()
        sheet.dispose()
        add(hex, flat)
      } else add(pattern === 'hex' ? hex : round, sheet)
    }
    return { add, box, disc, screw, screen }
  }
  function build() {
    for (const [parent, materials] of batches) {
      for (const [mat, pieces] of materials) {
        const merged = mergeGeometries(pieces).scale(.01, .01, .01)
        const mesh = new Mesh(merged, mat)
        mesh.name = mat.name
        parent.add(mesh)
        for (const piece of pieces) piece.dispose()
      }
    }
  }
  return { parts, build, paint, trim, dark, bright, silk }
}
type Factory = ReturnType<typeof factory>

function child(parent: Group, name: string) {
  const node = new Group()
  node.name = name
  parent.add(node)
  return node
}

function fan(root: Group, tool: Factory, name: string, center: Position, diameter = 120, count = 7) {
  const { silk, dark, trim, parts } = tool
  const frame = child(root, name)
  frame.position.set(...center).multiplyScalar(.01)
  const top = name === 'Top fan'
  const depth = diameter === 92 ? 22 : 25
  const hub = diameter * .145, r = diameter * .46
  const { add, disc } = parts(frame)
  // 풍향은 전면에서 후면, 상단은 위쪽이다. 모터 지지대는 토출측에 고정한다.
  function oriented(geometry: BufferGeometry) {
    return top ? geometry.rotateX(quarter) : geometry
  }
  const aperture = new Path().absarc(0, 0, r + .8, 0, tau, true)
  add(dark, oriented(plate(diameter - 1.6, diameter - 1.6, depth - 1.6, [aperture], .78)))
  for (let i = 0; i < 4; i++) {
    add(dark, oriented(new BoxGeometry(r * .8, 3.6, 2.5)
      .translate(.63 * r, 6, -depth / 2 + 2).rotateZ(i * quarter + .7)))
  }
  for (const a of sides) for (const b of sides) {
    const offset = diameter === 92 ? 41 : 52.5
    add(trim, oriented(new CylinderGeometry(3, 3, 2, 12).rotateX(quarter)
      .translate(a * offset, b * offset, depth / 2 - .8)))
  }
  disc(dark, [0, 0, 0], hub, depth - 3, top ? 'y' : 'z')
  add(trim, oriented(new TorusGeometry(hub * .74, .45, 5, 40).translate(0, 0, depth / 2 - 1.5)))
  const rotor = child(frame, 'Swept blades')
  rotor.userData.fanAxis = top ? 'y' : 'z'
  const blades = parts(rotor)
  const outline = new Shape()
  outline.moveTo(.27, -.09).bezierCurveTo(.55, -.31, .86, -.35, .98, -.06)
    .quadraticCurveTo(.98, .11, .91, .34).bezierCurveTo(.81, .17, .48, .11, .27, .095).closePath()
  const blade = new ExtrudeGeometry(outline, { depth: .027, bevelEnabled: false, curveSegments: 9 })
  const pos = blade.getAttribute('position')
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) + pos.getY(i) * .34)
  blade.computeVertexNormals()
  blade.scale(r, r, r).translate(0, 0, 1)
  for (let i = 0; i < count; i++) blades.add(silk, oriented(blade.clone().rotateZ(tau * i / count)))
  blade.dispose()
}

function rear(key: CaseKey, tool: Factory, root: Group) {
  const { width, height, depth, feet, boardX, boardTop, slots } = caseDimensions[key]
  const { parts, paint, dark, trim, bright } = tool
  const { add, box, disc, screw, screen } = parts(root)
  const z = -depth / 2 + (key === 'nr200' ? 10 : 6)
  const itx = key === 'nr200'
  const size = itx ? 92 : 120
  const fanX = boardX - 48 - size / 2
  const fanY = boardTop - 71
  const slotY = boardTop - (itx ? 154 : 156)
  const slotX = boardX - 66
  const gaps = [
    rectangle(boardX - 21, boardTop - 71, 42, 141),
    rectangle(slotX, slotY - (slots - 1) * 10.16, 122, slots * 20.32 - 1),
    new Path().absarc(fanX, fanY, size * .46, 0, tau, true),
  ]
  if (key === 'pop') gaps.push(rectangle(-1, -167, 148, 83))
  const skin = plate(width - 8, height - feet - 7, 1.5, gaps.map(path => {
    // 판재의 중점이 발 높이의 절반만큼 위에 있다.
    const points = path.getPoints(40)
    for (const point of points) point.y -= feet / 2
    return new Path(points)
  }))
  add(paint, skin.translate(0, feet / 2, z))
  fan(root, tool, 'Rear fan', [fanX, fanY, z + (itx ? 12 : 13.5)], size)
  screen([fanX, fanY, z + .3], size * .94, size * .94, 5.8, 'z', 'hex')
  for (const a of sides) for (const b of sides) {
    const offset = itx ? 41 : 52.5
    screw(fanX + a * offset, fanY + b * offset, z - 1.5)
  }
  for (const side of sides) {
    for (const y of [height / 2 - 16, -height / 2 + feet + 16]) {
      disc(dark, [side * (width / 2 - 10), y, (z - depth / 2) / 2], 5, z + depth / 2)
    }
  }
  box(trim, [slotX - 69, slotY - (slots - 1) * 10.16, z - 1.5], [13, slots * 20.32, 2], .8)
  for (let i = 0; i < slots; i++) {
    const y = slotY - i * 20.32
    const vents = Array.from({ length: 15 }, (_, j) => rectangle((j - 7) * 7.4, 0, 4.1, 11))
    const cover = child(root, 'RIG_SLOT_' + (i + 1))
    parts(cover).add(trim, plate(124, 18.7, 1, vents, .28).translate(slotX, y, z - 1.5))
    screw(slotX - 69, y, z - 3)
  }
  if (key === 'pop') {
    for (const x of [-81, 79]) for (const y of [-202, -132]) screw(x, y, z - 1.6)
  } else {
    // 본체 안쪽 전원 장치에 연결하는 후면 연장 인렛.
    const x = -width / 2 + 32, y = height / 2 - 19
    box(trim, [x, y, z - 1.4], [43, 23, 2.4], 1)
    box(dark, [x, y, z - 2.8], [28, 18.5, 2], 1)
    for (const side of sides) screw(x + side * 17.6, y, z - 3)
    for (const dx of [-7, 0, 7]) box(bright, [x + dx, y + (dx ? -3.7 : 3.7), z - 4], [1.8, 4.6, 1])
  }
}

function shell(key: CaseKey, tool: Factory, root: Group) {
  const { width, height, depth, feet } = caseDimensions[key]
  const { parts, paint, dark, trim } = tool
  const { add, box, disc, screen } = parts(root)
  const pop = key === 'pop', itx = key === 'nr200'
  const end = depth / 2, top = height / 2, side = width / 2
  const bottom = feet - top
  const rearZ = -end + (itx ? 10 : 6), frontZ = end - (pop ? 24 : itx ? 6 : 9)
  const length = frontZ - rearZ, center = (frontZ + rearZ) / 2
  const wallHeight = top - bottom - 7
  for (const s of sides) {
    const x = (side - 1) * s
    const panel = s < 0 ? child(root, 'RIG_SIDE_PANEL') : root
    const wall = parts(panel)
    if (pop) {
      wall.box(paint, [x, feet / 2, center], [2, wallHeight, length - 1], .9)
    } else {
      const w = length - (itx ? 34 : 20), h = wallHeight - (itx ? 32 : 20)
      wall.add(paint, plate(length - 1.6, wallHeight, 1.4, [rectangle(0, 0, w, h)])
        .rotateY(quarter).translate(x, feet / 2, center))
      wall.screen([x, feet / 2, center], w, h, itx ? 3.15 : 2.18, 'x')
    }
    for (const y of [bottom + 5, top - 5]) {
      box(paint, [s * (side - 6), y, center], [7, 8, length], 1.2)
      wall.box(trim, [s * (side - 2.2), y, center], [.5, 2, length - 3])
    }
    for (const z of [rearZ + 4, frontZ - 4]) {
      box(paint, [s * (side - 7), feet / 2, z], [8, wallHeight - 10, 8], .8)
    }
    for (const sign of sides) {
      const z = sign * (end - (itx ? 39 : 48)), fx = (side - 25) * s
      if (itx) {
        box(paint, [fx, bottom - 8, z], [29, 16, 46], 4)
        box(dark, [fx, -top + 2, z], [25, 4, 39], 1.5)
      } else {
        disc(paint, [fx, bottom - (feet - 2) / 2, z], 18, feet - 2, 'y')
        disc(trim, [fx, -top + 4, z], 18.1, 1.9, 'y')
        disc(dark, [fx, -top + 1.5, z], 16, 3, 'y')
      }
    }
  }
  const ventLength = pop ? 302 : itx ? 288 : 390
  const ventWidth = pop ? 143 : itx ? 145 : 179
  const ventZ = pop ? -56 : itx ? -14 : -5
  const ventX = pop ? -10 : 0
  add(paint, plate(width - 1, length - 1, 2.3,
    [rectangle(ventX, center - ventZ, ventWidth, ventLength)]).rotateX(-quarter).translate(0, top - 2.2, center))
  screen([ventX, top - .6, ventZ], ventWidth, ventLength, itx ? 1.7 : 2.18, 'y')
  for (const s of sides) {
    box(trim, [ventX + s * (ventWidth / 2 + 1), top - .5, ventZ], [2.4, 1, ventLength + 4])
    box(trim, [ventX, top - .5, ventZ + s * (ventLength / 2 + 1)], [ventWidth, 1, 2.4])
    if (key !== 'ap201') {
      box(paint, [ventX + s * 53, top - 4, ventZ], [7, 1.6, ventLength + 4])
    }
  }
  const floorLength = pop ? 152 : 258, floorZ = pop ? -146 : -9
  add(paint, plate(width - 1, length - 1, 1.5, [rectangle(0, center - floorZ, 127, floorLength)])
    .rotateX(-quarter).translate(0, bottom + .8, center))
  screen([0, bottom + .4, floorZ], 127, floorLength, 3.4, 'y')
  if (itx) fan(root, tool, 'Top fan', [0, top - 18, -82])
}

// 상판의 스위치와 포트는 +Z를 향한 한 줄의 부품으로 만든 뒤 패널에 맞춰 회전한다.
function controls(key: CaseKey, tool: Factory, root: Group) {
  const { width, height, depth } = caseDimensions[key]
  const { parts, dark, trim, bright, paint } = tool
  const { add, disc, box } = parts(root)
  const pop = key === 'pop'
  function part(shape: BufferGeometry) {
    if (pop) return shape.rotateZ(quarter).rotateX(-quarter).translate(width / 2 - 19, height / 2 - .9, 140)
    if (key === 'nr200') return shape.rotateX(-quarter).translate(0, height / 2 - .9, depth / 2 - 19)
    return shape.translate(0, height / 2 - 15, depth / 2 - .9)
  }
  const power = pop ? -52 : 0
  const ring = (r: number, z: number) => part(new CylinderGeometry(r, r, .8, 40)
    .rotateX(quarter).translate(power, 0, z))
  add(dark, ring(9.4, .05))
  add(bright, ring(8.35, .19))
  add(trim, ring(7.85, .41))
  add(bright, part(new TorusGeometry(3.4, .32, 6, 24, tau - 1)
    .scale(1, 1, .25).rotateZ(quarter + .5).translate(power, 0, .83)))
  add(bright, part(new BoxGeometry(.65, 3.9, .11).translate(power, 2.45, .835)))
  for (const x of pop ? [-27, -5] : [28, 51]) {
    add(trim, part(new RoundedBoxGeometry(16.6, 8.4, 1, 1, .49).translate(x, 0, 0)))
    add(dark, part(new BoxGeometry(14, 6.4, .8).translate(x, 0, .25)))
    add(paint, part(new BoxGeometry(12.5, 1.75, .5).translate(x, 1.06, .49)))
  }
  for (const x of pop ? [34, 49] : key === 'ap201' ? [-25, -39] : [-28]) {
    add(bright, part(new CylinderGeometry(3.25, 3.25, .75, 24).rotateX(quarter).translate(x, 0, .09)))
    add(dark, part(new CylinderGeometry(2.5, 2.5, .6, 24).rotateX(quarter).translate(x, 0, .36)))
  }
  if (key === 'ap201') {
    box(trim, [-56, height / 2 - 15, depth / 2 - .52], [11.4, 4.6, .7], .34)
    box(dark, [-56, height / 2 - 15, depth / 2 - .31], [9.5, 3.5, .5], .22)
  } else if (pop) {
    add(trim, part(new RoundedBoxGeometry(11, 4.2, .9, 1, .4).translate(15, 0, .05)))
  } else {
    disc(trim, [-49, height / 2 - .6, depth / 2 - 19], 3.2, .5, 'y')
  }
}

function front(key: CaseKey, tool: Factory, root: Group) {
  const { width, depth, height, feet } = caseDimensions[key]
  const { parts, paint, trim, dark } = tool
  const { add, box, screen } = parts(root)
  const end = depth / 2, h = height - feet
  if (key === 'pop') {
    // Pop Air Black Solid. 각진 벌집형 망 아래에 자석으로 닫히는 5.25인치 베이 덮개가 있다.
    const meshY = 61
    add(paint, plate(width - 2, h - 2, 21, [rectangle(0, meshY - feet / 2, 191, 306)], .9)
      .translate(0, feet / 2, end - 12))
    screen([0, meshY, end - 2.6], 192, 307, 3.2, 'z', 'folded')
    for (const s of sides) {
      box(trim, [s * 97, meshY, end - 1], [2.4, 307, 2], .8)
      box(paint, [s * 53, meshY, end - 19], [11, 309, 2])
    }
    for (const [i, y] of [meshY - 61, meshY + 61].entries()) {
      fan(root, tool, 'Front fan ' + (i + 1), [0, y, end - 32.5])
    }
    box(dark, [0, -152, end - 2], [199, 108, 2], .8)
    box(paint, [0, -152, end - 1.49], [195, 104, 2.7], 1.2)
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas')
      canvas.width = 512
      canvas.height = 128
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#b2b7bc'
        ctx.font = 'bold 108px Arial, sans-serif'
        ctx.textBaseline = 'middle'
        ctx.fillText('Fractal', 5, 70)
        const badge = finish('Fractal printing', 0xffffff, .15, .48)
        badge.map = new CanvasTexture(canvas)
        badge.map.colorSpace = SRGBColorSpace
        badge.map.anisotropy = 4
        badge.alphaTest = .16
        add(badge, new PlaneGeometry(34, 8.5).translate(-73, -109, end))
      }
    }
    for (const y of [-140, -181]) box(dark, [0, y, end - 83], [147, 39, 119], 1.5)
  } else if (key === 'ap201') {
    const meshY = feet / 2 - 10
    add(paint, plate(width - 1.6, h - 1.6, 7, [rectangle(0, -10, width - 19, h - 42)], .7)
      .translate(0, feet / 2, end - 4.8))
    screen([0, meshY, end - .95], width - 19, h - 42, 2.18, 'z')
    box(paint, [0, height / 2 - 15, end - 2.4], [width - 6, 28, 3], 1.2)
    box(trim, [-width / 2 + 13, -height / 2 + 61, end - .7], [17, 23, 1.4], .6)
  } else {
    box(paint, [0, feet / 2, end - 3.06], [width, h, 6], 2.9)
    // 하단의 낮은 육각 테두리와 상판 스위치.
    add(trim, new RingGeometry(16.1, 17.3, 6).rotateZ(quarter).scale(1.17, 1, 1)
      .translate(0, -height / 2 + 67, end))
  }
  controls(key, tool, root)
}

function interior(key: CaseKey, tool: Factory, root: Group) {
  const { width, height, depth, boardX, boardTop, boardRear } = caseDimensions[key]
  const { parts, paint, trim, dark } = tool
  const { add, box, disc, screen } = parts(root)
  const itx = key === 'nr200'
  const trayX = boardX + 8, trayZ = itx ? -88 : -60
  const trayDepth = itx ? 178 : 324, trayHeight = itx ? 205 : key === 'ap201' ? 270 : 325
  const trayY = boardTop + 18 - trayHeight / 2
  const holes = [rectangle(itx ? 0 : 37, itx ? 0 : 60, itx ? 110 : 134, 117)]
  if (!itx) {
    for (const row of [-65, 37, 100]) holes.push(rectangle(-112, row, 28, 53))
    for (const row of [-102, 100]) holes.push(rectangle(-55, row, 45, 16))
  }
  add(paint, plate(trayDepth, trayHeight, 1.4, holes).rotateY(quarter).translate(trayX, trayY, trayZ))
  for (const s of sides) {
    box(trim, [trayX, trayY + (trayHeight / 2 - 4) * s, trayZ], [3, 7, trayDepth], .8)
    for (const offset of itx ? [10, 160] : [10, 164, 234]) {
      const y = boardTop - (s < 0 ? 10 : itx ? 160 : 230)
      disc(trim, [boardX + 5, y, boardRear + offset], 3.2, 6, 'x')
    }
  }
  if (key === 'pop') {
    // 하단 챔버에는 ATX 전원 장치와 전면의 두 드라이브 베이가 들어간다.
    const shroud = plate(183, 319, 1.4, [rectangle(53, 26, 25, 66), rectangle(-7, 113, 72, 15)])
    add(paint, shroud.rotateX(-quarter).translate(-9, -119, -69))
    box(paint, [-99, -165, -69], [2.1, 90, 319], .7)
    box(trim, [-100, -126, -69], [1.6, 5, 317], .6)
    for (let i = 0; i < 12; i++) box(dark, [-100.2, -182, 6 + i * 5], [.6, 27, 2.3])
    for (const s of sides) box(trim, [s * 81, -166, depth / 2 - 90], [2, 90, 127])
  } else if (key === 'ap201') {
    // 전면 메쉬 뒤의 세로형 ATX 케이지. 상단 배기와 하부 케이블 입구는 열어 둔다.
    for (const s of sides) {
      const cage = plate(96, 152, 1.6, [rectangle(0, 0, 65, 113)])
      add(paint, cage.rotateY(quarter).translate(4 + s * 78, 60, 170))
      box(trim, [4 + s * 72, 133, 170], [16, 2, 99])
      box(trim, [4 + s * 66, -12, 170], [25, 1.8, 96])
      box(paint, [4 + s * 78, 60, 219], [15, 159, 4])
    }
    box(trim, [4, 134, 121], [154, 6, 4], 1)
    screen([-75.1, 60, 170], 66, 114, 3.7, 'x')
  } else {
    // SFX 측면 장착판. 측면에서 팬을 가리지 않도록 테두리에만 고정 플랜지를 둔다.
    add(paint, plate(133, 110, 1.5, [rectangle(0, 0, 97, 77)])
      .rotateY(quarter).translate(70, 32, 68.5))
    for (const s of sides) {
      box(paint, [36, 32, 68.5 + s * 65.5], [68, 108, 1.5])
      box(trim, [36, 85, 68.5 + s * 58], [68, 2, 16])
      box(paint, [width / 2 - 11, 32 + 50 * s, 68.5], [21, 6, 130])
    }
    add(paint, plate(69, 130, 1.3, [rectangle(0, 0, 57, 113)])
      .rotateX(-quarter).translate(36, -21, 68.5))
    box(trim, [70, height / 2 - 29, 68.5], [4, 55, 130])
  }
}

export function createCaseModel(key: CaseKey): Group {
  const root = new Group()
  root.name = { pop: 'Pop Air Black Solid', ap201: 'Prime AP201 Mesh Black', nr200: 'MasterBox NR200 Black' }[key]
  const tool = factory()
  shell(key, tool, root)
  front(key, tool, root)
  rear(key, tool, root)
  interior(key, tool, root)
  tool.build()
  return root
}
