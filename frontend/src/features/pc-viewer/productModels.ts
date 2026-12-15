import {
  BoxGeometry, CanvasTexture, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial,
  Path, PlaneGeometry, RingGeometry, Shape, SRGBColorSpace, TorusGeometry, type BufferGeometry,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const halfPi = Math.PI / 2
const turn = Math.PI * 2

function finish(name: string, color: number, metalness = 0.25, roughness = 0.52) {
  const material = new MeshStandardMaterial({ color, metalness, roughness })
  material.name = name
  return material
}

// 형상은 mm로 작성한다. 완성된 부품의 원점과 축은 뷰어의 공통 모델과 동일하다.
// 작은 핀·나사·날개도 재질별 한 번만 그린다. 서로 다른 부품 인스턴스는 GPU 자원을 공유하지 않는다.
function model() {
  const pieces = new Map<MeshStandardMaterial, BufferGeometry[]>()
  function add(material: MeshStandardMaterial, geometry: BufferGeometry) {
    const list = pieces.get(material) ?? []
    list.push(geometry.index ? geometry.toNonIndexed() : geometry)
    pieces.set(material, list)
  }
  function box(mat: MeshStandardMaterial, w: number, h: number, d: number, x: number, y: number, z: number, radius = 0) {
    const geometry = radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new BoxGeometry(w, h, d)
    add(mat, geometry.translate(x, y, z))
  }
  function build(name: string, rotation = 0) {
    const group = new Group()
    group.name = name
    for (const [material, shapes] of pieces) {
      const geometry = mergeGeometries(shapes).rotateY(rotation).scale(0.01, 0.01, 0.01)
      const mesh = new Mesh(geometry, material)
      mesh.name = material.name
      group.add(mesh)
    }
    return group
  }
  return { add, box, build }
}

function label(name: string, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const material = finish(name, 0x24262a, 0.1, 0.52)
  if (typeof document === 'undefined') return material
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return material
  draw(ctx)
  material.map = new CanvasTexture(canvas)
  material.map.colorSpace = SRGBColorSpace
  material.map.anisotropy = 4
  material.color.set(0xffffff)
  return material
}

// 형상은 일반형 990 PRO 기준이다. 별도 방열판이 있는 모델은 포함하지 않는다.
// https://www.samsung.com/sec/memory-storage/990-pro-nvme-ssd-d2c2/MZ-V9P1T0BW/
export function createDrive(): Group {
  const { add, box, build } = model()
  const pcb = finish('PCB', 0x172325)
  const gold = finish('Edge contacts', 0xf3bc52, 0.68, 0.31)
  const silver = finish('Solder', 0xb6c1c4, 0.6, 0.35)
  const ceramic = finish('Capacitors', 0xaa8e68)
  const chip = finish('Packages', 0x24272d, 0.12)
  const trace = finish('Traces', 0x344044)
  // M키의 홈과 반대쪽 고정 나사 홈은 기판을 실제로 절개한다.
  const outline = new Shape()
  outline.moveTo(-40, -1.8).lineTo(-40, -10.4).lineTo(-39.4, -11).lineTo(36, -11)
  outline.lineTo(36, -10).lineTo(40, -10).lineTo(40, -7).lineTo(36.3, -7)
  outline.lineTo(36.3, -5.7).lineTo(40, -5.7).lineTo(40, 10).lineTo(36, 10)
  outline.lineTo(36, 11).lineTo(-39.4, 11).lineTo(-40, 10.4).lineTo(-40, 1.8)
  outline.absarc(-40, 0, 1.8, halfPi, -halfPi, true)
  add(pcb, new ExtrudeGeometry(outline, { depth: 0.8, bevelEnabled: false }).translate(0, 0, -1.1))

  for (const side of [1, -1]) {
    const z = -0.7 + side * 0.425
    add(gold, new RingGeometry(1.8, 3.35, 24, 1, -halfPi, Math.PI)
      .rotateX(side < 0 ? Math.PI : 0).translate(-40, 0, z))
    for (let pin = 0; pin < 35; pin++) {
      const y = (pin < 5 ? -9.5 : -5.15) + (pin < 5 ? pin : pin - 5) * 0.5 + (side < 0 ? 0.23 : 0)
      box(gold, pin % 6 ? 3.6 : 3.85, 0.34, 0.05, 38, y, z)
    }
    for (let via = 0; via < 18; via++) {
      add(gold, new RingGeometry(0.125, 0.225, 8).rotateX(side < 0 ? Math.PI : 0)
        .translate(-39 + (via % 3) * 0.82, (via < 9 ? -1 : 1) * (5 + Math.floor(via % 9 / 3) * 0.78), z))
    }
  }
  box(chip, 17, 16, 1.28, 21.3, 0, 0.34, 0.38)
  box(silver, 15, 14, 0.1, 21.3, 0, 1, 0.04)
  box(chip, 10, 13.6, 1.28, 5.6, 0, 0.34, 0.2)
  for (const x of [-25.4, -8.1]) box(chip, 16.1, 18, 1.35, x, 0, 0.375, 0.25)
  for (const side of [1, -1]) {
    for (let i = 0; i < 12; i++) {
      const y = side * (9.5 + 0.15 * (i % 4))
      const x = -31 + 5.1 * i
      box(trace, 4.6, 0.14, 0.06, x, y, -0.27)
      box(silver, 1.9, 0.76, 0.4, x, y, -0.08)
      box(i % 3 ? ceramic : chip, 1.25, 0.83, 0.55, x, y, 0.025)
      box(trace, 3.8, 0.13, 0.035, 33.8, side * (i * 0.5 + 0.6), -1.125)
    }
  }
  for (let i = 0; i < 10; i++) {
    const y = i * 1.82 - 8.2
    box(silver, 2.2, 0.8, 0.38, 33.4, y, -0.11)
    box(i % 2 ? chip : ceramic, 1.4, 0.89, 0.62, 33.4, y, 0.1)
  }
  const sticker = label('NVMe label', 288, ctx => {
    ctx.fillStyle = '#101215'
    ctx.fillRect(0, 0, 1024, 288)
    ctx.fillStyle = '#e3e5e6'
    ctx.font = 'bold 38px Arial'
    ctx.fillText('V-NAND SSD', 29, 57)
    ctx.font = '900 134px Arial'
    ctx.fillText('990', 21, 179, 229)
    ctx.fillStyle = '#f04333'
    ctx.fillText('PRO', 266, 179, 298)
    ctx.fillStyle = '#d8dcdf'
    ctx.font = 'bold 31px Arial'
    ctx.fillText('PCIe 4.0  NVMe  M.2', 30, 243)
    ctx.fillStyle = '#33363c'
    ctx.fillRect(588, 19, 2, 250)
    ctx.fillStyle = '#d2d6d8'
    ctx.font = 'bold 62px Arial'
    ctx.fillText('1TB', 848, 73)
    ctx.font = '27px monospace'
    ctx.fillText('MODEL  MZ-V9P1T0', 630, 135)
    ctx.fillText('M.2 2280   PCIe x4', 630, 174)
    for (let x = 630; x < 980; x += 8) ctx.fillRect(x, 204, 2 + (x % 5), 48)
  })
  add(sticker, new PlaneGeometry(64, 18).translate(-1.5, 0, 1.15))
  box(chip, 62, 16, 0.05, -1, 0, -1.125)
  // 기본 기판을 세워 부품 면은 -X, 금색 단자는 +Z로 맞춘다.
  return build('990 PRO 1TB', -halfPi)
}

// 타공판과 세 개의 단자는 후면(-Z), 고정식 전선 출구는 반대쪽에 배치한다.
function rearPanel({ add, box }: ReturnType<typeof model>, steel: MeshStandardMaterial,
  plastic: MeshStandardMaterial, cavity: MeshStandardMaterial, nickel: MeshStandardMaterial) {
  const rear = new Shape()
  rear.moveTo(-73, -41).lineTo(73, -41).lineTo(73, 41).lineTo(-73, 41).closePath()
  for (let row = -7; row <= 7; row++) {
    for (let col = 0; col < 23; col++) {
      const x = -67 + col * 5.95 + Math.abs(row % 2) * 2.975
      const y = row * 5.15
      if ((x < -7 && Math.abs(y) < 18) || (Math.abs(x) > 60 && Math.abs(y) > 28)) continue
      const hex = new Path()
      for (let i = 0; i < 6; i++) {
        const angle = i * turn / 6
        const px = x + 2.88 * Math.sin(angle)
        const py = y + 2.88 * Math.cos(angle)
        if (i === 0) hex.moveTo(px, py)
        else hex.lineTo(px, py)
      }
      hex.closePath()
      rear.holes.push(hex)
    }
  }
  add(steel, new ExtrudeGeometry(rear, { depth: 0.9, bevelEnabled: false }).translate(0, 0, -67))
  box(cavity, 146, 82, 0.5, 0, 0, -65.6)
  for (const x of [-66, 66]) {
    for (const y of [-35, 35]) {
      add(nickel, new RingGeometry(2.3, 3.5, 16).rotateY(Math.PI).translate(x, y, -67.12))
      add(cavity, new CircleGeometry(2.3, 16).rotateY(Math.PI).translate(x, y, -67.1))
    }
  }

  // 전원 스위치와 IEC 입력부. 팬이 위에 있을 때 후면에서 오른쪽에 보인다.
  box(plastic, 19, 27, 1.9, -22, 0, -67.6, 0.9)
  add(cavity, new RoundedBoxGeometry(14.8, 22.7, 1.5, 1, 0.6).rotateX(-0.09).translate(-22, 0, -68.23))
  box(nickel, 0.85, 4, 0.17, -22, 6, -69.51)
  add(nickel, new RingGeometry(2, 2.8, 16).rotateX(Math.PI - 0.09).translate(-22, -5.7, -68.59))

  const socket = new Shape()
  socket.moveTo(-69, -13).lineTo(-34, -13).lineTo(-34, 13).lineTo(-69, 13).closePath()
  const cavityShape = new Path()
  cavityShape.moveTo(-65, -9).lineTo(-65, 4).lineTo(-60, 9).lineTo(-43, 9)
    .lineTo(-38, 4).lineTo(-38, -9).closePath()
  socket.holes.push(cavityShape)
  add(plastic, new ExtrudeGeometry(socket, { depth: 2, bevelThickness: 0.4, bevelSize: 0.45, bevelSegments: 1 })
    .translate(0, 0, -69.6))
  box(cavity, 29, 20, 0.3, -51.5, 0, -67.23)
  for (const dx of [-7, 0, 7]) box(nickel, 1.75, 4.4, 1.8, -51.5 + dx, dx === 0 ? 3.8 : -3.6, -68.29, 0.3)
}

function coolingFan({ add, box }: ReturnType<typeof model>, steel: MeshStandardMaterial,
  plastic: MeshStandardMaterial, cavity: MeshStandardMaterial, nickel: MeshStandardMaterial) {
  const cover = new Shape()
  cover.moveTo(-74, -68).lineTo(74, -68).lineTo(74, 67).lineTo(-74, 67).closePath()
  const opening = new Path()
  opening.moveTo(58, 25).lineTo(58, -25).lineTo(25, -58).lineTo(-25, -58)
    .lineTo(-58, -25).lineTo(-58, 25).lineTo(-25, 58).lineTo(25, 58).closePath()
  cover.holes.push(opening)
  add(steel, new ExtrudeGeometry(cover, { depth: 1, bevelEnabled: false }).rotateX(-halfPi).translate(0, 41.2, 0))

  // 120 mm 팬의 회전면을 그릴 아래로 들이고, 곡선 날개에는 반지름에 따른 피치를 준다.
  add(cavity, new CylinderGeometry(60, 60, 2, 64).translate(0, 20, 0))
  add(plastic, new CylinderGeometry(19.5, 20.5, 16, 48).translate(0, 29, 0))
  const blade = new Shape()
  blade.moveTo(18, -5).bezierCurveTo(27, -12, 45, -11, 55, -2)
    .quadraticCurveTo(55, 12, 49, 24).bezierCurveTo(43, 13, 32, 8, 18, 6).closePath()
  for (let i = 0; i < 7; i++) {
    const rotor = new ExtrudeGeometry(blade, { depth: 1.05, bevelEnabled: false, curveSegments: 7 })
    const positions = rotor.getAttribute('position')
    for (let j = 0; j < positions.count; j++) {
      positions.setZ(j, positions.getZ(j) + positions.getY(j) * (0.25 + positions.getX(j) * 0.002))
    }
    rotor.computeVertexNormals()
    add(plastic, rotor.rotateX(-halfPi).rotateY(i * turn / 7).translate(0, 26.7, 0))
  }
  for (let i = -7; i <= 7; i++) {
    const z = i * 7.7
    const length = 2 * Math.min(58, 83 - Math.abs(z))
    box(steel, length + 2, 1.2, 2.1, 0, 42.18, z, 0.28)
  }
  add(steel, new CylinderGeometry(20, 20, 1.9, 40).translate(0, 41.9, 0))
  add(nickel, new RingGeometry(18.5, 19, 40).rotateX(-halfPi).translate(0, 42.95, 0))
  for (const x of [-52.5, 52.5]) {
    for (const z of [-52.5, 52.5]) {
      add(cavity, new CylinderGeometry(3.8, 3.8, 0.6, 16).translate(x, 42.65, z))
      for (const yaw of [0.35, 0.35 + halfPi]) {
        add(steel, new BoxGeometry(4.3, 0.22, 0.9).rotateY(yaw).translate(x, 42.89, z))
      }
    }
  }
}

// 제조사 갤러리와 일반 MAG A650BN의 규격을 기준으로 외관만 모델링한다.
// https://www.msi.com/Power-Supply/MAG-A650BN/Gallery
export function createPowerSupply(): Group {
  const parts = model()
  const { add, box, build } = parts
  const steel = finish('Powder-coated steel', 0x33373e, 0.48, 0.44)
  const plastic = finish('Rotor and switches', 0x262932, 0.1, 0.36)
  const cavity = finish('Recesses', 0x090c10, 0.08, 0.72)
  const nickel = finish('Brushed metal', 0xb7bdc2, 0.6, 0.37)
  box(steel, 148, 2, 135, 0, -42, 0.5, 0.85)
  box(cavity, 146, 59, 127, 0, -11, 0)
  box(steel, 148, 84, 1.4, 0, 0, 67.3, 0.45)
  for (const side of [-1, 1]) {
    box(steel, 1.2, 84.2, 136, 73.6 * side, 0, 0, 0.55)
    const rib = new CylinderGeometry(0.9, 0.9, 22.4, 8)
    for (let i = 0; i < 29; i++) {
      for (const y of [-29, 29]) add(steel, rib.clone().translate(74.1 * side, y, i * 4.25 - 59.5))
    }
  }
  const stripe = label('Power rating', 268, ctx => {
    ctx.fillStyle = '#111317'
    ctx.fillRect(0, 0, 1024, 268)
    ctx.lineWidth = 12
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const x = 512 + side * (350 + i * 29)
        ctx.strokeStyle = i < 2 ? '#b6bec5' : '#606771'
        ctx.beginPath()
        ctx.moveTo(x, -12)
        ctx.lineTo(x - side * 65, 134)
        ctx.lineTo(x, 280)
        ctx.stroke()
      }
    }
    ctx.textAlign = 'center'
    ctx.fillStyle = '#e2e5e7'
    ctx.font = 'bold 104px Arial'
    ctx.fillText('MAG A650BN', 512, 143, 556)
    ctx.font = 'bold 40px Arial'
    ctx.fillStyle = '#c5ccd3'
    ctx.fillText('650 W    /    ATX', 512, 211)
  })
  for (const side of [-1, 1]) {
    add(stripe, new PlaneGeometry(130, 34).rotateY(side * halfPi).translate(side * 74.5, 0, 0))
  }
  // 비모듈러 전원선이 나오는 고정 부싱. 배선은 케이스 내부의 공통 장면에 맡긴다.
  add(plastic, new TorusGeometry(11.8, 1.6, 8, 32).translate(48, -24, 68.4))
  add(cavity, new CircleGeometry(11.1, 36).translate(48, -24, 68.6))
  for (let i = 0; i < 7; i++) {
    const radius = i === 6 ? 0 : 6.8
    add(plastic, new CircleGeometry(3.1, 12).translate(48 + radius * Math.cos(i * turn / 6), -24 + radius * Math.sin(i * turn / 6), 69))
  }

  rearPanel(parts, steel, plastic, cavity, nickel)
  coolingFan(parts, steel, plastic, cavity, nickel)
  return build('MAG A650BN')
}
