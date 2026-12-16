import {
  BoxGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Group, Matrix4, Mesh,
  MeshStandardMaterial, Path, PlaneGeometry, RingGeometry, Shape, SRGBColorSpace,
} from 'three'
import { geometryBatches } from './geometryBatches.ts'
import type { BoardKey as Board } from './catalogDesigns.ts'
import { drawProB760, drawProB760Back } from './proB760Artwork.ts'
import { proB760Cap, proB760Cover, proB760Hardware, proB760Holes } from './proB760.ts'
import { proB760Ports, proB760Shield } from './proB760Ports.ts'

type Point = [number, number]
type Layout = {
  height: number; depth: number; socket: Point; dimms: number[]; pcieY: number; pcieStartMm?: number
  m2: Point; power: Point; eps: Point
}

// 기판의 왼쪽 위에서 잰 mm를 조립 좌표 [Y, Z]로 변환한다. 공식 외곽 규격과
// 배치도를 참고한 표시용 슬롯 위치이며 장착 가능 여부 판정에 사용하지 않는다.
function positions(height: number, depth: number) {
  return (x: number, y: number): Point => [(height / 2 - y) / 100, (x - depth / 2) / 100]
}

function layout(height: number, depth: number, cpu: number, ram: number, ssd: number, atx: number, eps: number): Layout {
  const at = positions(height, depth)
  return {
    height: height / 100, depth: depth / 100, socket: at(cpu, 69.8),
    dimms: Array.from({ length: depth < 200 ? 2 : 4 }, (_, i) => at(ram + 8 * i, 0)[1]),
    pcieY: at(0, 156)[0], m2: at(ssd, 139), power: at(depth - 8, atx), eps: at(eps, 6.5),
  }
}

// MSI 정면 사진의 PCB 네 변을 243.84 mm 정사각형으로 정규화했다.
// https://www.msi.com/Motherboard/PRO-B760M-P-DDR4/Gallery
function proB760Layout(): Layout {
  const side = 243.84
  const at = positions(side, side)
  return {
    height: side / 100, depth: side / 100, socket: at(125.3, 82.2),
    dimms: [182.5, 191.8, 201.1, 210.4].map(x => at(x, 0)[1]),
    pcieY: at(0, 162.3)[0], pcieStartMm: 42, m2: at(96.4, 143.8), power: at(235.6, 78.5), eps: at(49.7, 7.6),
  }
}

export const boardLayout: Record<Board, Layout> = {
  proB760: proB760Layout(),
  tuf: layout(305, 244, 106, 167, 92, 76, 32),
  b650m: layout(243.84, 243.84, 108, 170, 94, 76, 30),
  b860m: layout(243.84, 243.84, 106, 168, 87, 75, 33),
  proRS: layout(244, 244, 109, 171, 91, 78, 30),
  edge: layout(170, 170, 78, 130, 72, 65, 16),
}

const designs = {
  proB760: { model: 'PRO B760M-P DDR4', title: 'PRO', metal: 0x242529, accent: 0x9ca0a3 },
  tuf: { model: 'TUF GAMING B860-PLUS WIFI', title: 'TUF GAMING', metal: 0x45474c, accent: 0xe3bb52 },
  b650m: { model: 'MAG B650M MORTAR WIFI', title: 'MORTAR', metal: 0x383b40, accent: 0xbfc3c8 },
  b860m: { model: 'MAG B860M MORTAR WIFI', title: 'MORTAR', metal: 0x22252a, accent: 0xceea58 },
  proRS: { model: 'B850M Pro RS', title: 'PRO RS', metal: 0xd6d8db, accent: 0x757a85 },
  edge: { model: 'MPG B650I EDGE WIFI', title: 'EDGE', metal: 0xd7dadc, accent: 0x828893 },
}

function metal(name: string, color: number, metalness = .56, roughness = .41) {
  const material = new MeshStandardMaterial({ color, metalness, roughness })
  material.name = 'Motherboard ' + name
  return material
}

function texture(material: MeshStandardMaterial, w: number, h: number) {
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  material.map = new CanvasTexture(canvas)
  material.map.colorSpace = SRGBColorSpace
  material.map.anisotropy = 8
  material.color.set(0xffffff)
  return ctx
}

function workshop(key: Board, generic: boolean) {
  const { height, depth } = boardLayout[key]
  const theme = generic ? { model: 'PCB', title: '', metal: 0x34393f, accent: 0x707a83 } : designs[key]
  const light = !generic && (key === 'edge' || key === 'proRS')
  const palette = {
    pcb: metal('PCB soldermask', 0x1a1c1e, .13, .6),
    black: metal('matte polymer', 0x1b1d22, .1, .5),
    slot: metal('slot recess', 0x08090b, .04, .75),
    gray: metal('ferrite packages', 0x41454a, .17, .55),
    steel: metal('brushed steel', 0xadb4b9, .65, .35),
    dark: metal('anodized rails', light ? 0x838993 : 0x2c2f34),
    sink: metal('machined heatsinks', theme.metal),
    trim: metal('coated accents', theme.accent, .35),
    gold: metal('gold contacts', 0xd6a458, .66),
    ink: metal('silkscreen', 0xffffff, .1),
  }
  if (key === 'proB760') {
    palette.trim.color.setHex(0x717277)
    palette.steel.roughness = .28
    palette.black.color.setHex(0x151619)
    palette.pcb.roughness = .71
  }
  const print = generic ? undefined : texture(palette.ink, 1024, 1024)
  // 인쇄 마스크는 투명 블렌딩 없이 잘라 낸다. DOM 없는 테스트에서는 전사지만 숨긴다.
  Object.assign(palette.ink, { visible: !!print, alphaTest: .48, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -2 })
  const transform = new Matrix4().set(
    0, 0, -.01, 0, 0, .01, 0, height / 2, .01, 0, 0, -depth / 2, 0, 0, 0, 1,
  )
  const { add, merge } = geometryBatches<MeshStandardMaterial>()
  // z는 PCB 중앙에서 측면 유리 쪽으로의 돌출 높이다.
  function box(mat: MeshStandardMaterial, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) {
    add(mat, new BoxGeometry(w, h, d).rotateZ(tilt).translate(x, -y, z))
  }
  function disc(mat: MeshStandardMaterial, x: number, y: number, z: number, r: number, d: number, count = 16) {
    add(mat, new CylinderGeometry(r, r, d, count).rotateX(Math.PI / 2).translate(x, -y, z))
  }
  function bolt(x: number, y: number, z: number) {
    disc(palette.slot, x, y, z, 2.1, .22)
    disc(palette.steel, x, y, z + .33, 1.61, .56)
    for (const a of [.25, 1.82]) box(palette.slot, x, y, z + .66, 2.2, .48, .15, a)
  }
  function slab(mat: MeshStandardMaterial, x: number, y: number, w: number, h: number, bottom: number, top: number, cut = 4) {
    const a = w / 2 - .62, b = h / 2 - .62
    const outline = new Shape()
    outline.moveTo(-a + cut, b).lineTo(a, b).lineTo(a, -b + cut)
      .lineTo(a - cut, -b).lineTo(-a, -b).lineTo(-a, b - cut).closePath()
    const block = new ExtrudeGeometry(outline, {
      depth: top - bottom - 1.2, bevelSegments: 1, bevelSize: .6, bevelThickness: .6,
    })
    add(mat, block.translate(x, -y, bottom + .6))
  }
  let row = 0
  function label(text: string, x: number, y: number, z: number, w: number, h: number, rotation = 0,
    color = light ? '#34373c' : '#f4f5f6') {
    // 측면과 전면 방열판이 같은 텍스처를 사용한다. 한 줄에 한 표기를 기록한다.
    if (print) {
      print.textAlign = 'center'
      print.textBaseline = 'middle'
      print.font = 'bold 104px Arial, sans-serif'
      print.fillStyle = color
      print.save()
      print.translate(512, row * 128 + 64)
      print.scale(955 / print.measureText(text).width, 1)
      print.fillText(text, 0, 0)
      print.restore()
    }
    const plane = new PlaneGeometry(w, h)
    const uv = plane.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / 8)
    add(palette.ink, plane.rotateZ(rotation).translate(x, -y, z + .08))
    row++
  }
  function build(name: string) {
    const group = new Group()
    group.name = name
    for (const [material, geometry] of merge()) {
      geometry.applyMatrix4(transform)
      const mesh = new Mesh(geometry, material)
      mesh.name = material.name
      group.add(mesh)
    }
    return group
  }
  const mm = ([y, z]: Point): Point => [(z + depth / 2) * 100, (height / 2 - y) * 100]
  return { key, generic, theme, palette, mm, width: depth * 100, height: height * 100,
    add, box, disc, bolt, slab, label, build, layout: boardLayout[key] }
}

export type BoardTools = ReturnType<typeof workshop>
type Tools = BoardTools

// 보조 IC와 큰 저항은 옆에서 봐도 단차가 보인다. 1mm 미만의 납땜 패드와
// 참조 번호는 기판에 그려 부품 수가 늘어도 드로 콜이 증가하지 않게 한다.
function surfaceParts(t: Tools) {
  const { key, palette: p, box, label } = t
  const chips: Point[] = key === 'edge' ? [[151, 24], [54, 113]]
    : [[26, 135], [212, 65], [187, 156], [220, 104]]
  if (key === 'tuf') chips.push([147, 275], [210, 270])
  for (const [i, [x, y]] of chips.entries()) {
    box(p.black, x, y, 1.74, 8.6, 8.6, 1.81)
    t.disc(p.gray, x - 3, y - 3, 2.68, .49, .12, 8)
    if (i < 2) label(i === 0 ? 'CTRL' : 'PWM', x, y, 2.67, 5.6, 1.9, 0, '#bfc1c2')
  }
  const banks: Point[] = key === 'edge' ? [[65, 111], [147, 35]]
    : [[104, 117], [203, 46], [165, 152], [216, 23]]
  for (const [x, y] of banks) for (let i = 0; i < 5; i++) {
    box(p.steel, x + i * 1.86, y, 1.24, 1.25, 2.77, .83)
    box(p.gray, x + i * 1.86, y, 1.58, 1.22, 1.79, .55)
  }
  return chips
}

function silkscreen(ctx: CanvasRenderingContext2D, t: Tools, chips: Point[]) {
  const { height, width, key } = t
  const compact = key === 'edge'
  const white = '#e3e4de'
  ctx.font = 'bold 1.9px Consolas, monospace'
  ctx.lineWidth = .22
  // U/R/C는 외형을 위한 참조 기호다. 특정 생산 로트나 부품 식별자를 새기지 않는다.
  for (const [i, [x, y]] of chips.entries()) {
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = ctx.strokeStyle = white
    ctx.strokeRect(-6, -6, 12, 12)
    ctx.fillText('U' + (i + 1), -6, -6.55)
    ctx.fillRect(-5.7, -5.7, .88, .88)
    for (let edge = 0; edge < 4; edge++) {
      ctx.rotate(Math.PI / 2)
      for (let j = 0; j < 10; j++) {
        ctx.fillStyle = '#83878a'
        ctx.fillRect(-4 + j * .82, 4.12, .48, 1.47)
        ctx.fillStyle = '#d0d3d4'
        ctx.fillRect(-4 + j * .82, 5.18, .48, .31)
      }
    }
    ctx.restore()
  }

  function via(x: number, y: number) {
    ctx.beginPath()
    ctx.arc(x, y, .4, 0, Math.PI * 2)
    ctx.strokeStyle = '#9a927c'
    ctx.stroke()
  }
  function array(x: number, y: number, count: number, id: string, vertical = false) {
    ctx.save()
    ctx.translate(x, y)
    if (vertical) ctx.rotate(Math.PI / 2)
    for (let i = 0; i < count; i++) {
      const a = i * 1.69
      const offset = i % 5 ? 0 : .61
      ctx.fillStyle = '#c2c6c8'
      ctx.fillRect(a, offset, 1.01, 2.52)
      ctx.fillStyle = id[0] === 'C' ? '#ab885d' : '#34353a'
      ctx.fillRect(a, offset + .52, 1.01, 1.43)
      via(a + .5, 4.5 + i % 2)
    }
    ctx.fillStyle = white
    ctx.fillText(id, .2, -1.15)
    ctx.restore()
  }
  array(compact ? 34 : 57, 117, compact ? 6 : 14, 'C31')
  array(compact ? 89 : 132, 115, 11, 'R12')
  array(compact ? 110 : 99, 35, 8, 'C27')
  array(13, 128, 9, 'R20', true)
  array(width - 20, compact ? 41 : 75, 13, 'C45', true)
  array(width - 18, compact ? 115 : 20, compact ? 9 : 11, 'R18', true)
  array(59, 164, compact ? 8 : 6, 'R42')
  if (compact) return

  array(45, 165, 7, 'C92')
  array(210, 145, 14, 'C15', true)
  array(218, 52, 11, 'R49', true)
  array(201, 125, 10, 'C57')
  array(116, 150, 11, 'R38')
  array(127, height - 23, 12, 'C72')
  array(173, height - 18, 13, 'R55')
  array(43, height - 19, 13, 'R26')
  array(52, 173, 11, 'C62')
  if (key === 'tuf') {
    array(211, 181, 12, 'C84')
    array(178, 267, 10, 'C29')
    array(100, 274, 14, 'R75')
    array(26, 246, 10, 'C91')
    array(158, 220, 11, 'R17', true)
  }
  for (const z of t.layout.dimms) {
    const x = width / 2 + z * 100
    for (let i = 0; i < 53; i++) via(x + 3.44, 7 + i * 2.32)
  }
  for (let i = 0; i < 45; i++) via(15 + i * 2, 150.2)
  // 장치 구획선과 슬롯 기준 표식은 제거 가능한 부품을 가리지 않는다.
  ctx.strokeStyle = '#a8acaa'
  ctx.lineWidth = .3
  ctx.strokeRect(13, 150, 90, 12)
  ctx.strokeRect(width - 15, 48, 14, 57)
  ctx.beginPath()
  ctx.moveTo(3, 126)
  ctx.lineTo(3, 165)
  ctx.lineTo(15, 177)
  ctx.lineTo(15, height - 37)
  ctx.lineTo(37, height - 15)
  ctx.lineTo(37, height - 2)
  ctx.strokeStyle = '#b09153'
  ctx.lineWidth = .57
  ctx.stroke()
}

function substrate(t: Tools) {
  const { width: w, height: h, palette: p, key, theme } = t
  const outline = new Shape()
  outline.moveTo(0, 0).lineTo(w, 0).lineTo(w, -h).lineTo(0, -h).closePath()
  const cols = key === 'edge' ? [6, w - 6] : [6, 157, w - 6]
  const rows = key === 'edge' ? [7, h - 6] : [7, 162, h - 6]
  const mounts = key === 'proB760' ? proB760Holes(t) : cols.flatMap(x => rows.map(y => [x, y]))
  for (const [x, y] of mounts) {
    const hole = new Path()
    hole.absarc(x, -y, 1.9, 0, Math.PI * 2, true)
    outline.holes.push(hole)
    t.add(p.steel, new RingGeometry(1.9, 3.78, 24).translate(x, -y, .87))
    if (key === 'proB760') {
      t.add(p.steel, new RingGeometry(1.9, 3.78, 24).rotateY(Math.PI).translate(x, -y, -.86))
      if (![7, 164, 209, 229].includes(y)) continue
    }
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4
      if (key === 'proB760') {
        t.add(p.slot, new PlaneGeometry(.74, 1.08).rotateZ(a)
          .translate(x + 3.03 * Math.cos(a), -y + 3.03 * Math.sin(a), .93))
      } else t.disc(p.slot, x + 2.92 * Math.cos(a), y + 2.92 * Math.sin(a), .94, .26, .14, 6)
    }
  }
  const board = new ExtrudeGeometry(outline, { depth: 1.6, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -.8)
  const uv = board.getAttribute('uv')
  const pos = board.getAttribute('position')
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w, 1 + pos.getY(i) / h)
  if (key === 'proB760') {
    // ExtrudeGeometry의 뒷면 삼각형만 분리해 제품명이 거꾸로 투영되지 않도록 한다.
    // 기존 구멍과 두께는 유지하며, 양쪽을 덮는 평면을 추가하지 않는다.
    const front: number[] = [], rear: number[] = []
    const normal = board.getAttribute('normal')
    for (let i = 0; i < pos.count; i += 3) {
      const face = normal.getZ(i) < -.99 ? rear : front
      face.push(i, i + 1, i + 2)
    }
    const back = metal('PCB underside', 0x1a1c1e, .16, .67)
    board.setIndex(rear)
    t.add(back, board.toNonIndexed())
    board.setIndex(front)
    t.add(p.pcb, board.toNonIndexed())
    board.dispose()
    const pads = texture(back, 1024, 1024)
    if (pads) {
      pads.scale(1024 / w, 1024 / h)
      drawProB760Back(pads)
    }
    const ctx = texture(p.pcb, 2048, 2048)
    if (ctx) {
      ctx.scale(2048 / w, 2048 / h)
      drawProB760(ctx, t.generic)
    }
    return
  }
  t.add(p.pcb, board)
  const chips = surfaceParts(t)
  const artwork = texture(p.pcb, 1536, 1536)
  if (!artwork) return
  const ctx = artwork
  ctx.scale(1536 / w, 1536 / h)
  ctx.fillStyle = key === 'proRS' ? '#23272b' : '#16191c'
  ctx.fillRect(0, 0, w, h)
  const [cx, cy] = t.mm(t.layout.socket)
  function bus(x: number, y: number, dx: number, dy: number, lanes: number, angle = 0) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    for (let i = 0; i < lanes; i++) {
      const lane = i * .86
      const elbow = 12 + i * .32
      ctx.beginPath()
      ctx.moveTo(0, lane)
      ctx.lineTo(elbow, lane)
      ctx.lineTo(elbow + Math.abs(dy), lane + dy)
      ctx.lineTo(dx, lane + dy)
      ctx.strokeStyle = i % 5 ? '#364143' : '#434948'
      ctx.lineWidth = .29
      ctx.stroke()
      ctx.fillStyle = '#848782'
      ctx.fillRect(dx, lane + dy - .25, .55, .55)
    }
    ctx.restore()
  }
  bus(cx, cy - 27, w - cx - 29, -13, 24)
  bus(cx, cy + 15, w - cx - 24, 18, 17)
  bus(cx + 7, cy + 19, 62, 13, 21, Math.PI / 2)
  bus(24, 119, w - 57, -11, 12)
  bus(68, 135, w - 85, 11, 9)
  if (key !== 'edge') {
    bus(47, 186, w - 82, -13, 19)
    bus(12, h - 46, w - 47, 19, 13)
    bus(101, 154, h - 168, -19, 14, Math.PI / 2)
    if (key === 'tuf') bus(29, 257, w - 57, -21, 15)
  }
  silkscreen(ctx, t, chips)
  function silk(s: string, x: number, y: number, span: number, size = 2.9) {
    ctx.fillStyle = '#e2e4e2'
    ctx.font = `bold ${size}px Consolas, monospace`
    ctx.fillText(s, x, y, span)
  }
  if (!t.generic) silk(theme.model, key === 'edge' ? 38 : 72, key === 'edge' ? 125 : 169, 82, 4.2)
  silk('PCI_E1', 18, 149, 14)
  silk('M2_1', 121, 126, 13)
  silk('CPU_FAN', 128, 15, 17)
  if (key !== 'edge') {
    silk('HD AUDIO', 13, h - 14, 20)
    silk('SYS_FAN', 73, h - 14, 17)
    silk('USB 2.0', 124, h - 14, 17)
    silk('PANEL', w - 37, h - 14, 13)
    silk('ATX_PWR', w - 24, 44, 16)
    ctx.rotate(-Math.PI / 2)
    t.layout.dimms.forEach((z, i) => silk((t.generic ? 'DIMM_' : 'DDR5_') + ['A1', 'A2', 'B1', 'B2'][i], -131, w / 2 + z * 100 - 3.5, 18, 2))
  }
}

// 후면 포트는 가장자리에서 안쪽으로 배치한다. 안테나가 없는 Pro RS에는 빈 홀만 남긴다.
function rearIO(t: Tools) {
  const { box, palette: p, key } = t
  for (let i = 0; i < 6; i++) box(p.steel, 11.6, 23 + 17 * i, 9, 22, 15.5, 16)
  box(p.dark, .52, 69, 10.1, .38, 109, 18.4)
  function jack(y: number, z: number, material: MeshStandardMaterial) {
    t.add(material, new CylinderGeometry(2.65, 2.65, .25, 12).rotateZ(Math.PI / 2).translate(.24, -y, z))
    t.add(p.slot, new CylinderGeometry(1.7, 1.7, .13, 12).rotateZ(Math.PI / 2).translate(.084, -y, z))
  }
  for (let i = 0; i < 5; i++) {
    const y = 23 + i * 15.4
    for (const z of [5.6, 14.5]) {
      const usbC = i === 4 && z > 10
      const span = usbC ? 9.9 : 13.9
      box(p.steel, .28, y, z, .15, span, usbC ? 4.2 : 6.6)
      box(p.slot, .18, y, z, .12, span - .7, usbC ? 3.2 : 5.7)
      box(i === 2 ? p.trim : p.gray, .1, y, z + (usbC ? 0 : 1.1), .12, span - 2.7, 1.12)
    }
  }
  box(p.slot, .2, 100, 10.2, .32, 14.8, 13.7)
  for (let i = 0; i < 8; i++) box(p.gold, .048, 96.5 + i, 5.7, .09, .58, 2.4)
  for (const z of [5.5, 14.5]) jack(112, z, key === 'proRS' ? p.gray : p.gold)
  for (const z of [4, 10, 16]) jack(119, z, p.steel)
}

function socketAndVrm(t: Tools) {
  const { palette: p, key, theme, layout, mm, box, slab, disc, bolt, label } = t
  const [x, y] = mm(layout.socket)
  const amd = key !== 'b860m' && key !== 'tuf'
  const compact = key === 'edge'
  const frame = amd ? 51 : 59
  box(p.gray, x, y, 2.5, 52, frame + 1, 3.4)
  box(p.gold, x, y, 4.3, 38, frame - 13, .55)
  for (let i = 0; i < 33; i++) box(p.dark, x - 16 + i, y, 4.63, .34, frame - 15, .24)
  for (const side of [-1, 1]) {
    box(p.steel, x + 22 * side, y, 5.3, 5.8, frame, 3.3)
    box(p.steel, x, y + (frame / 2 - 2) * side, 5.3, 40, 4, 3.3)
    box(p.slot, x + 22 * side, y, 6.87, 1.6, 22, .18)
    if (amd) {
      slab(p.black, x + 37 * side, y, 9, 67, .85, 8.7, 2)
      box(p.black, x + 39 * side, y, 9, 5, 14, 3)
    }
    for (const corner of [-1, 1]) {
      const bx = x + (amd ? 37 : 39) * side, by = y + (amd ? 27 : 39) * corner
      if (amd) bolt(bx, by, 8.7)
      else t.add(p.steel, new RingGeometry(2, 3.6, 16).translate(bx, -by, .94))
    }
  }
  box(p.steel, x + 27, y - 2, 6.1, 1.67, frame + 7, 1.67)
  box(p.steel, x + 30, y + frame / 2, 6.1, 7, 1.67, 1.67)

  // I/O 덮개와 전원부를 계단식으로 나누고 돌출된 핀 사이에 실제 골을 남긴다.
  const shield = compact ? 30 : key === 'proRS' ? 48 : 52
  rearIO(t)
  slab(p.dark, shield / 2 + .5, 69, shield - 1, 109, 1, 20, 5)
  slab(p.sink, shield * .46, 60, shield * .91, 91, 19, 27, compact ? 6 : 10)
  for (let i = 0; i < 6; i++) {
    box(p.sink, shield * .58, 108 + i * 2.6, 22, shield * .72, 1.55, 6)
    box(p.dark, shield - 4 - i * 1.95, 56, 21, .9, 69, 11)
  }
  if (key === 'tuf') {
    for (let i = 0; i < 7; i++) box(i === 0 ? p.trim : p.dark, 9 + i * 5.1, 90, 27.13, 2.9, 14, .33, -.52)
  } else if (key === 'proRS') {
    for (let i = 0; i < 9; i++) box(p.trim, 22, 82 + i * 1.9, 27.14, 35, .68, .32, .26)
  } else {
    for (let i = 0; i < 3; i++) box(p.trim, shield / 2, 87 + i * 4.2, 27.14, shield * .74, 1.4, .32, -.4)
  }
  label(theme.title, shield * .47, 52, 27, 52, compact ? 14 : 16, Math.PI / 2,
    key === 'b860m' ? '#d8ed55' : undefined)
  if (!compact) label(key === 'tuf' ? 'DURABILITY' : key === 'proRS' ? 'ASRock' : 'MAG', 8, 46, 27, 19, 5, Math.PI / 2)

  const topWidth = compact ? 65 : 81
  slab(p.sink, x, 6.4, topWidth, 11.1, 1, 17, 3)
  for (let i = 0; i < 4; i++) box(p.dark, x, 3.4 + i * 2, 17.14, topWidth - 6, .76, .32)
  for (let i = 0; i < (compact ? 7 : 9); i++) {
    const px = x + (i - (compact ? 3 : 4)) * 7.7
    box(p.gray, px, 18, 4.2, 6.7, 6.8, 6.8)
    disc(p.dark, px, 28, 4, 2.9, 6.2)
    disc(p.steel, px, 28, 7.2, 2.6, .45)
  }
  for (let i = 0; i < 10; i++) {
    const cy = 30 + 8.8 * i
    if (!compact) box(p.gray, x - 49, cy, 4.2, 6.2, 7, 6.8)
    const lead = x + (compact ? 44.5 : 47)
    disc(p.dark, lead, cy, 4.2, 2.85, 6.8)
    disc(p.steel, lead, cy, 7.61, 2.54, .3)
  }
}

function connectors(t: Tools) {
  const { key, layout, palette: p, mm, box, width, height } = t
  const compact = key === 'edge'
  const pro = key === 'proB760'
  const [, sy] = mm(layout.socket)
  const [, py] = mm([layout.pcieY, 0])
  // DIMM의 키와 양끝 래치, 접점은 빈 슬롯에서도 보인다.
  layout.dimms.forEach((z, i) => {
    const x = width / 2 + z * 100
    const housing = i % 2 && key === 'proRS' ? p.gray : p.black
    box(p.slot, x, sy, 3.47, 5.94, 136.6, 5.25)
    for (const side of [-1, 1]) {
      box(housing, x + side * 2, sy, 6.1, 2, 136.5, 10.5)
      const end = sy + side * (pro ? 69.4 : 67.8)
      box(housing, x, end, 8.2, 6.9, 3.5, 14.6)
      box(p.gray, x, end, 15.6, 6.4, 3, 1.75)
      if (pro) box(housing, x, end + 2.3 * side, 12.7, 6, 3.2, 4.8)
    }
    box(housing, x, sy + 4, 8, 3, 1.3, 4.2)
    for (let j = 0; j < 64; j++) {
      t.add(p.gold, new PlaneGeometry(1.25, .46).translate(x, -(sy - 63 + j * 2), 6.24))
    }
  })
  function pci(y: number, length: number, armored = false) {
    const start = layout.pcieStartMm ?? 14
    const x = start + length / 2
    box(p.slot, x, y, 2.7, length, 8.6, 3.7)
    for (const s of [-1, 1]) {
      box(p.black, x, y + s * 2.9, 6.3, length, 3.3, 10.9)
      if (armored) {
        box(p.steel, x, y + s * 4.6, 7.5, length, .69, 8.4)
        box(p.steel, x, y + s * 3.3, 11.8, length, 3, .65)
      }
    }
    box(p.black, start + 12.45, y, 8, 1.55, 3, 6)
    for (let i = 0; i < length - 2; i += 2) {
      t.add(p.gold, new PlaneGeometry(.6, 2).translate(start + 1 + i, -y, 4.7))
    }
    if (length > 80) {
      box(p.gray, x + length / 2 + 4, y, 7, 8.4, 8, 8)
      box(p.black, x + length / 2 + 7, y, 12.4, 8, 8.3, 3.25)
    }
  }
  pci(py, 88, true)
  if (pro) {
    pci(py + 40.64, 24)
    pci(py + 60.96, 24)
  } else if (!compact) {
    if (key === 'b650m') pci(py + 20.32, 24)
    if (key === 'tuf') pci(py + 40.64, 24)
    pci(py + (key === 'tuf' ? 101.6 : 60.96), key === 'b650m' || key === 'tuf' ? 88 : 39)
    if (key === 'b860m') {
      box(p.gray, 144, py, 6, 15, 8, 10)
      box(p.trim, 144, py, 11.35, 8, 2.3, .68)
    }
  }
  function pins(x: number, y: number, count: number, vertical = false, housing = p.black) {
    const span = count * 4.2 + 1.1
    box(housing, x, y, 6.84, vertical ? 10.4 : span, vertical ? span : 10.4, 12)
    for (let i = 0; i < count; i++) for (const row of [-2.1, 2.1]) {
      const offset = (i - (count - 1) / 2) * 4.2
      const a = x + (vertical ? row : offset), b = y + (vertical ? offset : row)
      box(p.slot, a, b, 12.87, 3.45, 3.45, .28)
      box(p.steel, a, b, 13.02, .78, .78, .2)
    }
  }
  pins(...mm(layout.power), 12, true)
  const [ex, ey] = mm(layout.eps)
  pins(ex, ey, 4)
  if (pro) return
  if (!compact) pins(ex + (key === 'proRS' ? 16 : 20), ey, key === 'proRS' ? 2 : 4)
  if (key === 'b860m') pins(46, height - 7, 4, false, p.gray)
  for (const x of compact ? [151] : [65, 144, width - 24]) {
    box(p.black, x, 6, 2.5, 11, 5, 3.3)
    for (let i = 0; i < 4; i++) box(p.steel, x - 3.81 + 2.54 * i, 6, 6.5, .73, .73, 5)
  }
  const sata = (x: number, y: number) => {
    box(p.black, x, y, 7.5, 14, 15, 13.3)
    for (const z of [4.6, 10.7]) {
      box(p.slot, x + 6.99, y, z, .14, 12.9, 4.7)
      box(p.gray, x + 7.04, y, z, .16, 8.7, 1.15)
    }
  }
  sata(width - 7.2, compact ? 119 : 146)
  sata(width - 7.2, compact ? 135 : 177)
  if (key === 'b650m') sata(width - 7.2, 194)
  const usbY = compact ? 101 : 122
  box(p.black, width - 9, usbY, 5.8, 11, 19, 10)
  box(p.slot, width - 9, usbY, 10.88, 9, 17, .22)
  for (let i = 0; i < 8; i++) for (const x of [width - 11, width - 7]) box(p.gold, x, usbY - 7 + i * 2, 11.3, .67, .67, .72)
  if (!compact) {
    for (const x of [22, 75, 114, 136, width - 28]) {
      box(p.black, x, height - 7, 2.6, 15, 6.2, 3.6)
      for (let i = 0; i < 5; i++) for (const j of [6, 8.54]) box(p.gold, x - 5 + i * 2.54, height - j, 6, .68, .68, 4.9)
    }
  }
}

function chipset(t: Tools) {
  const { key, palette: p, width, height, box, slab, disc, label, bolt } = t
  const large = key === 'tuf'
  const x = width - 58, y = large ? 227 : 196
  const title = { tuf: 'TUF', b650m: 'MAG', b860m: 'MAG', proRS: 'Pro RS', edge: '', proB760: '' }[key]
  slab(p.dark, x, y, 62, 48, .9, 6)
  slab(p.sink, x, y, 59, 44, 5, 10, 9)
  for (let i = 0; i < 6; i++) box(p.trim, x - 21 + i * 3.1, y + 7, 10.14, i === 0 ? 2.2 : .9, 21, .33, -.47)
  label(title, x + 7, y - 5, 10.2, 31, 13, 0, key === 'b860m' ? '#d8ed55' : undefined)
  // 노출된 추가 SSD 슬롯에는 빈 커넥터와 규격별 고정 지점을 둔다.
  function extraM2(cx: number, cy: number, covered: boolean) {
    if (covered) {
      slab(p.sink, cx, cy, 91, 22, 1.1, 7.7, 4)
      for (let i = 0; i < 4; i++) box(p.dark, cx, cy + 1 + i * 2, 7.77, 72, .9, .19)
      for (const dx of [-41, 41]) bolt(cx + dx, cy, 7.71)
    } else {
      box(p.black, cx + 41, cy, 3.8, 7, 21, 6)
      for (const dx of [-40, -20, 0]) {
        disc(p.steel, cx + dx, cy, 1.35, 2.45, 1)
        disc(p.slot, cx + dx, cy, 1.95, 1.45, .25)
      }
    }
  }
  if (large) {
    extraM2(90, 194, false)
    extraM2(88, 228, true)
  } else if (key === 'b650m') extraM2(93, 194, true)
  else {
    extraM2(95, 187, key === 'b860m')
    extraM2(105, 217, false)
  }
  // 오디오 커패시터, 코덱, CMOS 배터리와 주변의 소형 패키지.
  const cellY = large ? 228 : key === 'b650m' ? 196 : 190
  disc(p.black, 28, cellY, 3.25, 11.7, 4.8, 32)
  disc(p.steel, 28, cellY, 6, 10, 1.5, 32)
  disc(p.dark, 28, cellY, 6.77, 8.2, .12, 32)
  label('CR2032', 28, cellY, 6.85, 12, 3, 0, '#dbe0e3')
  for (let i = 0; i < (large ? 9 : 6); i++) {
    const ay = height - 18 - i * 8.9
    disc(p.gold, 6.5, ay, 5, 3.36, 8.4)
    disc(p.dark, 6.5, ay, 9.2, 2.94, .36)
  }
  for (const [px, py] of [[28, height - 17], [84, height - 17], [144, 159], [width - 16, height - 34]]) {
    if (key === 'b860m' && py === 159) continue
    box(p.black, px, py, 1.9, 9, 9, 2)
    for (let i = 0; i < 8; i++) for (const dx of [-5, 5]) box(p.steel, px + dx, py - 3.5 + i, 1.31, 1.5, .48, .73)
  }
}

function primaryDrive(t: Tools) {
  const { key, layout, mm, palette: p, box, slab, disc, bolt, label } = t
  const [x, y] = mm(layout.m2)
  box(p.black, x + 41.5, y, 3.2, 6, 22, 4.8)
  box(p.slot, x + 41.5, y, 6.2, 5, 21, 1.4)
  disc(p.steel, x - 40, y, 3, 2.48, 4.4)
  disc(p.slot, x - 40, y, 5.27, 1.4, .24)
  const root = t.build(t.theme.model)
  if (key === 'proB760') {
    proB760Cover(t, x, y)
    root.add(t.build('BOARD_M2_COVER'))
    proB760Cap(t)
    root.add(t.build('BOARD_SOCKET_CAP'))
    return root
  }
  const compact = key === 'edge'
  const top = compact ? 16 : 10
  slab(p.sink, x, y, 94, 22.4, compact ? 1 : 7, top)
  bolt(x + 42, y, top)
  const title = key === 'proRS' ? 'BLAZING M.2' : key === 'tuf' ? 'TUF GAMING' : 'M.2 SHIELD FROZR'
  label(title, x + (compact ? 11 : 0), y, top, compact ? 43 : 53, 6)
  for (const side of [-1, 1]) box(p.trim, x + 6, y + side * 7.7, top + .12, 62, .9, .28)
  if (compact) {
    // B650I는 상단 M.2 덮개에 소형 팬이 있고 두 번째 슬롯은 기판 뒷면에 있다.
    disc(p.slot, x - 31, y, top + .13, 10, .32, 32)
    for (let i = 0; i < 9; i++) {
      const a = i * Math.PI * 2 / 9
      box(p.gray, x - 31 + 5.78 * Math.cos(a), y - 5.78 * Math.sin(a), top + .58, 7.2, 2.5, .77, a + .52)
    }
    disc(p.black, x - 31, y, top + .66, 3.2, 1.2)
  } else {
    bolt(x - 42, y, top)
    for (let i = 0; i < 3; i++) box(p.dark, x - 36 + i * 3, y, top + .13, 1.3, 10, .3, -.36)
  }
  root.add(t.build('BOARD_M2_COVER'))
  return root
}

export function createProB760Panel(genericCase: boolean) {
  const t = workshop('proB760', true)
  proB760Shield(t)
  // GLB의 범용 I/O 패널은 실제 기판보다 뒤에 있다. 해당 위치에 단자 면도 함께 배치한다.
  if (genericCase) proB760Ports(t)
  const panel = t.build('PRO B760M-P I/O shield')
  panel.userData.part = 'MOTHERBOARD'
  return panel
}

export function createBoardModel(key: Board, generic = false): Group {
  const t = workshop(key, generic)
  substrate(t)
  connectors(t)
  if (key === 'proB760') {
    proB760Hardware(t)
    return primaryDrive(t)
  }
  socketAndVrm(t)
  if (key !== 'edge') chipset(t)
  else {
    const [x, y] = t.mm(t.layout.m2)
    t.box(t.palette.black, x + 41, y, -3.7, 6, 21, 5.8)
    t.disc(t.palette.steel, x - 40, y, -2.9, 2.4, 4.2)
  }
  return primaryDrive(t)
}
