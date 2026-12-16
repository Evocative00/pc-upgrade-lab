import {
  CircleGeometry, Color, CylinderGeometry, Float32BufferAttribute, Matrix4, MeshStandardMaterial,
  ExtrudeGeometry, Path, PlaneGeometry, Shape, ShapeGeometry, type BufferGeometry,
} from 'three'
import type { BoardTools } from './boardModels.ts'

// MSI PRO B760M-P DDR4 후면 사진의 가로축을 기판 위쪽에서 아래쪽으로 2~141 mm에 맞춘다.
// https://storage-asset.msi.com/global/picture/product/product_1672736748f96f2f8ed77c60ee51a2c03ffc796f8b.webp
export function proB760Ports(t: BoardTools) {
  const { box, palette: p } = t
  const plastic = new MeshStandardMaterial({
    name: 'Motherboard I/O inserts', vertexColors: true, metalness: .08, roughness: .48,
  })
  // 단자 정면의 가로·세로·법선을 기판의 -Y, +Z, -X 방향으로 변환한다.
  const front = new Matrix4().set(0, 0, -1, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1)
  type Finish = MeshStandardMaterial | number
  function face(mat: Finish, x: number, y: number, z: number, part: BufferGeometry) {
    part.applyMatrix4(front).translate(x, -y, z)
    if (typeof mat !== 'number') return t.add(mat, part)
    const rgb = new Color(mat)
    const count = part.getAttribute('position').count
    const colors = new Float32BufferAttribute(new Float32Array(3 * count), 3)
    for (let i = 0; i < count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b)
    part.setAttribute('color', colors)
    t.add(plastic, part)
  }
  function rect(mat: Finish, x: number, y: number, z: number, w: number, h: number) {
    face(mat, x, y, z, new PlaneGeometry(w, h))
  }
  function dot(mat: Finish, x: number, y: number, z: number, r: number, sides = 16) {
    face(mat, x, y, z, new CircleGeometry(r, sides))
  }
  function barrel(mat: Finish, x: number, y: number, z: number, r: number, d: number, sides = 16) {
    face(mat, x, y, z, new CylinderGeometry(r, r, d, sides).rotateX(Math.PI / 2))
  }
  function shell(y: number, w: number, h: number, depth: number, start = 1) {
    box(p.steel, (start + depth) / 2, y, .8 + h / 2, depth - start, w, h)
    if (depth - start < 3) return
    for (const sign of [-1, 1]) box(p.dark, depth * .57, y + sign * (w / 2 - 1.8), h + .81, 3, .42, .08)
  }

  // VGA의 검은 절연체, D자 금속 테두리, 나사 기둥과 3열 접점.
  box(p.black, 12.6, 17, 6.3, 20.8, 29.6, 11)
  shell(17, 30, 11, 2.3, 1.65)
  const dSub = new Shape().moveTo(-7.1, 3.8).lineTo(7.1, 3.8).lineTo(8, 2.7).lineTo(7, -2.9)
    .lineTo(5.8, -3.8).lineTo(-5.8, -3.8).lineTo(-7, -2.9).lineTo(-8, 2.7).closePath()
  for (const [i, scale] of [1.04, .98, .87].entries()) {
    face([p.dark, p.steel, p.gray][i], 1.5 - .14 * i, 17, 6.3, new ShapeGeometry(dSub).scale(scale, scale, 1))
  }
  for (const side of [-1, 1]) {
    const y = 17 + 11.35 * side
    barrel(p.steel, .9, y, 6.3, 2.15, 1.66, 6)
    dot(p.slot, .02, y, 6.3, 1.02, 10)
  }
  for (const row of [-1, 0, 1]) for (let i = -2; i <= 2; i++) {
    dot(p.slot, 1.09, 17 + 2.1 * i + (row ? -.37 : .49), 6.3 + row * 1.87, .64, 8)
  }

  // DP는 한 모서리, HDMI는 양쪽 아래 모서리를 깎고 배터리 옆 공간을 남긴다.
  for (const [y, dp] of [[43.6, true], [63.3, false]] as const) {
    shell(y, dp ? 17.5 : 15, 5.65, dp ? 15 : 13)
    const w = dp ? 7.35 : 6.45
    const opening = new Shape().moveTo(-w, 2.15).lineTo(w, 2.15).lineTo(w, dp ? -2.15 : -.67)
    if (!dp) opening.lineTo(w - 1.48, -2.15)
    opening.lineTo(-w + 1.48, -2.15).lineTo(-w, -.67).closePath()
    face(p.slot, .87, y, 3.6, new ShapeGeometry(opening))
    rect(p.gray, .71, y, 3.29, 9.8, .94)
    for (let i = 0; i < 10; i++) rect(p.steel, .56, y + (i - 4.5) * .91, 3.84, .35, .38)
  }

  shell(80.35, 13.7, 25.9, 14.4)
  for (const [z, color] of [[6.2, 0xb09bdd], [20, 0x4cdea0]]) {
    dot(p.slot, .82, 80.35, z, 4.63, 24)
    dot(color, .68, 80.35, z, 3.97, 24)
    rect(p.black, .52, 80.35, z + 1, 1.37, 2.12)
    for (const s of [-1, 1]) {
      dot(p.slot, .49, 80.35 + 1.93 * s, z + 1.9, .38, 8)
      dot(p.slot, .49, 80.35 + 2.56 * s, z, .38, 8)
      dot(p.slot, .49, 80.35 + 1.03 * s, z - 1.84, .38, 8)
    }
  }

  function usbA(y: number, z: number, tongue: Finish) {
    rect(p.slot, .8, y, z, 11.63, 4.7)
    rect(tongue, .59, y, z + .98, 9.84, 1.46)
    for (const dy of [-3.1, -1.1, 1.1, 3.1]) rect(p.gold, .43, y + dy, z + .07, .69, .4)
    for (const s of [-1, 1]) rect(p.gray, .47, y + 3.4 * s, z - 2.06, 1.42, .56)
  }
  shell(97.4, 13.44, 30, 15.1)
  for (let i = 0; i < 4; i++) usbA(97.4, 4.05 + i * 7.65, p.gray)

  // LAN 상단의 걸쇠 홈, 상태등과 USB-A·C의 서로 다른 단면.
  const lan = 118.3
  shell(lan, 16.5, 27.35, 21.2)
  rect(p.slot, .82, lan, 21.53, 11.46, 6.07)
  rect(p.slot, .82, lan, 25.36, 5.9, 1.59)
  rect(p.slot, .82, lan, 26.63, 4.04, .96)
  for (let i = 0; i < 8; i++) rect(p.gold, .7, lan + (i - 3.5) * 1.04, 19.55, .48, 1.76)
  for (const sign of [-1, 1]) {
    rect(p.black, .87, lan + 5.13 * sign, 25.6, 2.82, 1.79)
    rect(sign < 0 ? 0xe7b844 : 0x8baf8c, .67, lan + 5.13 * sign, 25.6, 2.16, 1.07)
  }
  usbA(lan, 11.61, 0x267be0)
  const usbC = new Shape().moveTo(-2.69, -1.55).lineTo(2.69, -1.55)
    .absarc(2.69, 0, 1.55, -Math.PI / 2, Math.PI / 2, false)
    .lineTo(-2.69, 1.55).absarc(-2.69, 0, 1.55, Math.PI / 2, Math.PI * 1.5, false)
  face(p.slot, .81, lan, 3.36, new ShapeGeometry(usbC, 6))
  rect(p.steel, .54, lan, 3.36, 6.1, .63)

  shell(134.9, 11.4, 31.25, 14.5, 2.36)
  for (const [i, color] of [0xec8999, 0xbeee99, 0x87c5e9].entries()) {
    const z = 6.57 + i * 9.94
    barrel(color, 1.25, 134.9, z, 3.3, 2.36)
    dot(p.slot, .01, 134.9, z, 1.74)
  }
}

// 별도 I/O 실드는 조립했을 때만 케이스 개구부에 위치한다. 포트가 보이는 곳은
// 타공하므로 회전하거나 확대해도 안쪽 잭과 금속 테두리를 함께 볼 수 있다.
export function proB760Shield(t: BoardTools) {
  const plate = new Shape().moveTo(0, -.5).lineTo(42, -.5).lineTo(42, -141.5).lineTo(0, -141.5).closePath()
  function opening(y: number, z: number, w: number, h: number) {
    const u = z - h / 2, v = -y - w / 2
    plate.holes.push(new Path().moveTo(u, v).lineTo(u + h, v).lineTo(u + h, v + w).lineTo(u, v + w).closePath())
  }
  opening(17, 6.25, 29.6, 10.8)
  opening(43.6, 3.65, 17.6, 5.85)
  opening(63.3, 3.65, 15.3, 5.85)
  for (const z of [6.2, 20]) plate.holes.push(new Path().absarc(z, -80.35, 5.6, 0, Math.PI * 2, false))
  for (let i = 0; i < 4; i++) opening(97.4, 4.05 + i * 7.65, 13, 6.5)
  opening(118.3, 21.5, 16, 13)
  opening(118.3, 11.6, 13.3, 6.1)
  opening(118.3, 3.4, 10.6, 5.4)
  for (let i = 0; i < 3; i++) plate.holes.push(new Path().absarc(6.57 + i * 9.94, -134.9, 4.1, 0, Math.PI * 2, false))
  const sheet = new ExtrudeGeometry(plate, { depth: .39, bevelEnabled: false, curveSegments: 10 })
  t.add(t.palette.steel, sheet.rotateY(-Math.PI / 2).translate(-.05, 0, 0))
}
