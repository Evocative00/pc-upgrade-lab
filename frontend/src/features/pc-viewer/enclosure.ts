import {
  BoxGeometry, CylinderGeometry, DataTexture, FrontSide, Group, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, type BufferGeometry,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createRearPanel } from './rearPanel.ts'

// 작은 통풍구는 반복 무늬와 밉맵으로 표현해, 축소할 때 구멍들이 반짝이지 않도록 한다.
function punchedSteel() {
  const size = 64
  const pixels = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const u = (i % size) / size, v = Math.floor(i / size) / size
    const r = Math.min(Math.hypot(u - .5, v - .5), Math.hypot(Math.min(u, 1 - u), Math.min(v, 1 - v)))
    const value = r < .248 ? 4 : r < .28 ? 149 : 230
    pixels.set([value, value, value, 255], i * 4)
  }
  const texture = new DataTexture(pixels, size, size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  const material = new MeshStandardMaterial({ color: 0x3b4046, map: texture, bumpMap: texture,
    bumpScale: .12, metalness: .32, roughness: .55 })
  material.name = 'Powder-coated steel screen'
  return material
}

// 강화유리는 비스듬히 바라볼 때 반사량이 커진다. 내부를 가리는 별도 굴절 패스는 생략한다.
function smokeGlass(glass: MeshStandardMaterial) {
  glass.side = FrontSide
  glass.color.setHex(0x22333e)
  glass.roughness = .12
  glass.metalness = .12
  glass.depthWrite = false
  glass.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float edge = 1.0 - clamp(abs(dot(normalize(vViewPosition),normal)),0.0,1.0);
      diffuseColor.a += (1.0 - diffuseColor.a) * pow(edge, 3.5);
      #include <opaque_fragment>
    `)
  }
}

export function installEnclosure(asset: Group) {
  const chassis = asset.getObjectByName('RIG_CHASSIS')!
  if (chassis.getObjectByName('Expansion bay')) return
  const bay = new Group()
  bay.name = 'Expansion bay'
  chassis.add(bay, createRearPanel())
  // 공통 금속을 쓰는 다른 부품에 영향을 주지 않도록 섀시의 테두리만 분리한다.
  const trim = new MeshStandardMaterial({ color: 0x565b61, roughness: .42, metalness: .66 })
  trim.name = 'Brushed graphite trim'
  const panelMetal = new MeshStandardMaterial({ color: 0x15171a, roughness: .48, metalness: .35 })
  panelMetal.name = 'Matte black panel'
  for (const name of ['CHASSIS', 'FRONT_PANEL', 'GLASS']) {
    asset.getObjectByName('RIG_' + name)!.traverse(part => {
      if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return
      if (part.material.transparent && part.material.name.includes('glass')) smokeGlass(part.material)
      else if (part.material.name === 'Fine brushed satin silver') part.material = trim
      else if (part.material.name === 'Matte black anodized aluminium') part.material = panelMetal
    })
  }
  const frame = new MeshStandardMaterial({ color: 0x22252a, roughness: .49, metalness: .42 })
  frame.name = 'Matte black chassis'
  const screen = punchedSteel()
  const batches = new Map<MeshStandardMaterial, BufferGeometry[]>()
  function add(material: MeshStandardMaterial, geometry: BufferGeometry) {
    const batch = batches.get(material) ?? []
    batch.push(geometry)
    batches.set(material, batch)
  }
  function panel(x: number, y: number, z: number, w: number, h: number, pitch: number, rx = 0, ry = 0) {
    const plane = new PlaneGeometry(w, h)
    const uv = plane.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / pitch, uv.getY(i) * h / pitch)
    add(screen, plane.rotateX(rx).rotateY(ry).translate(x, y, z))
  }
  // PCIe 브래킷과 후면 판 사이의 오목한 슬롯 가이드, 돌출된 고정 나사와 7개의 통풍 슬롯.
  add(frame, new BoxGeometry(1.65, 1.72, .415).translate(-.065, 2.075, -1.841))
  for (let slot = 0; slot < 7; slot++) {
    const y = 1.375 + slot * .225
    add(trim, new BoxGeometry(1.34, .185, .022).translate(-.017, y, -1.616))
    panel(-.02, y, -1.604, 1.28, .142, .076)
    panel(-.02, y, -2.145, 1.28, .161, .076, 0, Math.PI)
    add(trim, new CylinderGeometry(.042, .037, .036, 12).rotateX(Math.PI / 2).translate(-.77, y, -1.615))
  }
  for (const x of [-.885, .708]) add(frame, new BoxGeometry(.035, 1.68, .094).translate(x, 2.065, -1.602))
  // 보드 뒤쪽의 케이블 트레이, 상부 먼지 필터 및 하부 파워 커버.
  // 전면 쪽에 24핀 슬리브가 꺾여 지나가는 공간을 남긴다.
  add(frame, new BoxGeometry(.063, 3.46, 3.30).translate(.854, 2.88, -.08))
  add(frame, new BoxGeometry(1.63, .017, 2.94).translate(0, 4.918, -.24))
  panel(0, 4.928, -.24, 1.55, 2.86, .052, -Math.PI / 2)
  panel(-.996, .702, .025, 3.56, .555, .048, 0, -Math.PI / 2)
  for (const [material, shapes] of batches) {
    const mesh = new Mesh(mergeGeometries(shapes), material)
    mesh.name = material.name
    bay.add(mesh)
    shapes.forEach(shape => shape.dispose())
  }
}
