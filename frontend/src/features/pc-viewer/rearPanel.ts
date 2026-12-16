import {
  BoxGeometry, Color, CylinderGeometry, DataTexture, DoubleSide, Float32BufferAttribute, Group,
  LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping,
  type BufferGeometry,
} from 'three'
import { gpuPanel, rearOutputs } from './gpuProfiles.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// 한 타일에 벌집 두 칸을 넣어 동일한 타공판을 팬과 전원 공급 장치에 다른 간격으로 적용한다.
function honeycomb() {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  const pitch = Math.sqrt(3)
  function radius(x: number, y: number) {
    return Math.max(x, .5 * x + .5 * pitch * y)
  }
  for (let i = 0; i < size * size; i++) {
    const x = Math.abs((i % size + .5) / size - .5)
    const y = Math.abs((Math.floor(i / size) + .5) / size - .5)
    const d = Math.min(radius(x, y * pitch), radius(.5 - x, (.5 - y) * pitch))
    const edge = d < .43 ? 135 : 255
    data.set([edge, edge, edge, d < .394 ? 0 : 255], i * 4)
  }
  const map = new DataTexture(data, size, size)
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  const mesh = new MeshStandardMaterial({
    name: 'Rear honeycomb grille', color: 0x35393e, metalness: .46, roughness: .42,
    map, transparent: true, side: DoubleSide, depthWrite: false,
  })
  mesh.forceSinglePass = true
  return mesh
}

const silver = 0x878e95, steel = 0x50565e, black = 0x22252a, recess = 0x080a0d

// GLB의 후면 바깥쪽(-Z) 기준. 깊이는 후면 철판에서 바깥으로 돌출된 거리다.
export function createRearPanel(): Group {
  const root = new Group()
  root.name = 'Rear panel'
  const grille = honeycomb()
  const metal = new MeshStandardMaterial({
    name: 'Rear brushed steel', vertexColors: true, metalness: .58, roughness: .4,
  })
  const polymer = new MeshStandardMaterial({
    name: 'Rear sockets', vertexColors: true, metalness: .12, roughness: .56,
  })
  const batches = new Map<MeshStandardMaterial, BufferGeometry[]>()
  function add(color: number, shape: BufferGeometry) {
    const surface = color === silver || color === steel ? metal : polymer
    const rgb = new Color(color)
    const attr = new Float32BufferAttribute(new Float32Array(shape.getAttribute('position').count * 3), 3)
    for (let i = 0; i < attr.count; i++) attr.setXYZ(i, rgb.r, rgb.g, rgb.b)
    shape.setAttribute('color', attr)
    const shapes = batches.get(surface) ?? []
    shapes.push(shape)
    batches.set(surface, shapes)
  }
  function box(color: number, x: number, y: number, w: number, h: number, depth: number, angle = 0) {
    add(color, new BoxGeometry(w, h, .012).rotateZ(angle).translate(x, y, -2.134 - depth))
  }
  function disc(color: number, x: number, y: number, r: number, depth: number) {
    add(color, new CylinderGeometry(r, r, .012, 24).rotateX(Math.PI / 2).translate(x, y, -2.134 - depth))
  }
  function screw(x: number, y: number, depth: number) {
    disc(silver, x, y, .031, depth)
    for (const angle of [.3, Math.PI / 2 + .3]) box(recess, x, y, .036, .008, depth + .002, angle)
  }
  function finish(name: string) {
    const group = new Group()
    group.name = name
    root.add(group)
    for (const [material, shapes] of batches) {
      const part = new Mesh(mergeGeometries(shapes), material)
      part.name = material.name
      group.add(part)
      for (const shape of shapes) shape.dispose()
    }
    batches.clear()
    return group
  }
  function screen(group: Group, x: number, y: number, w: number, h: number, depth: number, pitch: number) {
    const plane = new PlaneGeometry(w, h)
    const uv = plane.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * w / pitch, uv.getY(i) * h / (pitch * Math.sqrt(3)))
    }
    const mesh = new Mesh(plane.rotateY(Math.PI), grille)
    mesh.position.set(x, y, -2.14 - depth)
    mesh.name = grille.name
    group.add(mesh)
  }

  // 팬 개구부, 고정 나사와 슬롯 가이드.
  for (const x of [-.53, .76]) box(steel, x, 3.705, .035, 1.27, .009)
  for (const y of [3.08, 4.33]) box(steel, .115, y, 1.32, .035, .009)
  for (const x of [-.32, .64]) for (const y of [3.22, 4.18]) {
    disc(black, x, y, .051, .016)
    screw(x, y, .024)
  }
  box(steel, -.748, 2.05, .118, 1.63, .01)
  for (let i = 0; i < 7; i++) screw(-.748, 1.375 + .225 * i, .019)
  screen(finish('REAR_FRAME'), .115, 3.705, 1.29, 1.25, .006, .045)

  // 범용 I/O 실드. 제품별 사양과 포트 세대 표기는 생략한다.
  const io = .907
  box(silver, io, 3.625, .343, 1.524, .012)
  box(steel, io, 3.625, .317, 1.486, .021)
  for (const y of [4.21, 3.92, 3.68]) {
    box(silver, io, y, .234, .196, .029)
    for (const row of [y - .044, y + .044]) {
      box(recess, io, row, .198, .071, .036)
      box(y > 4 ? black : 0x376789, io, row + .01, .171, .024, .04)
    }
  }
  box(silver, io, 3.419, .197, .178, .029)
  box(recess, io, 3.425, .171, .12, .036)
  box(recess, io, 3.36, .084, .035, .036)
  for (let i = 0; i < 8; i++) box(0xb69b5b, io + (i - 3.5) * .018, 3.468, .007, .029, .04)
  for (const [i, color] of [0x618598, 0x608973, 0xa97678].entries()) {
    const y = 3.23 - i * .127
    disc(silver, io, y, .058, .031)
    disc(color, io, y, .048, .039)
    disc(recess, io, y, .03, .045)
  }
  finish('REAR_IO').userData.part = 'MOTHERBOARD'

  box(steel, .02, .682, 1.677, .861, .012)
  box(black, .02, .682, 1.64, .827, .018)
  box(recess, -.194, .682, 1.084, .697, .022)
  for (const x of [-.757, .797]) for (const y of [.311, 1.053]) screw(x, y, .03)
  box(steel, .58, .562, .389, .318, .026)
  box(recess, .58, .562, .335, .268, .034)
  for (const s of [-1, 1]) {
    box(steel, .58 + .169 * s, .692, .122, .084, .036, s * Math.PI / 4)
    box(silver, .58 + .086 * s, .525, .021, .059, .043)
  }
  box(silver, .58, .607, .021, .059, .043)
  box(recess, .58, .891, .247, .164, .028)
  box(0x34363b, .58, .891, .205, .122, .038)
  box(0xc9ccce, .636, .891, .01, .049, .041)
  disc(0xc9ccce, .524, .891, .023, .041)
  disc(black, .524, .891, .015, .043)
  const psu = finish('REAR_PSU')
  psu.userData.part = 'PSU'
  screen(psu, -.194, .682, 1.084, .697, .026, .065)

  // 그래픽카드 후면 브래킷의 배열을 -Z 외부에서도 동일하게 유지한다.
  for (const [layout, ports] of rearOutputs) {
    const y = 1.814
    box(steel, -.02, 1.825, 1.31, .179, .013)
    if (!ports.length) box(black, -.02, 1.825, 1.18, .101, .02)
    ports.forEach((port, index) => {
      const x = (ports.length === 4 ? .125 : .169) - (index - (ports.length - 1) / 2) * .22
      const w = port === 'DP' ? .17 : .152
      box(silver, x, y, w + .018, .091, .023)
      box(recess, x, y, w, .067, .029)
      box(steel, x, y, w - .028, .015, .032)
      for (const side of port === 'DP' ? [-1] : [-1, 1]) {
        box(silver, x + side * (w / 2 - .004), y - .029, .03, .022, .033, side * Math.PI / 4)
      }
    })
    finish('REAR_' + layout).userData.part = 'GPU'
  }
  return root
}

// 공통 GLB 뒷판에는 장착 카드의 브래킷에 맞는 단자 한 세트만 노출한다.
export function rearDevices(root: Group, hasPsu: boolean, card?: { design?: string }, customIO = false) {
  const panel = root.getObjectByName('Rear panel')
  const devices = ['IO', 'PSU', ...rearOutputs.map(([name]) => name)].map(name => ({
    node: panel?.getObjectByName('REAR_' + name),
    present: (name === 'IO' && !customIO) || (name === 'PSU' && hasPsu) || (!!card && name === gpuPanel(card.design)),
  }))
  return (assembled: boolean) => {
    for (const { node, present } of devices) if (node) node.visible = assembled && present
  }
}
