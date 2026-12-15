import {
  BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial,
  NoColorSpace, RepeatWrapping, RGFormat, type BufferGeometry, type Object3D,
} from 'three'

const finishes = {
  brushed: { bump: .065, variation: 20 },
  coated: { bump: .09, variation: 15 },
  polymer: { bump: .045, variation: 12 },
  pcb: { bump: .035, variation: 9 },
} as const
type Finish = keyof typeof finishes

function identify(material: MeshStandardMaterial, meshName: string): Finish | undefined {
  if (material.transparent || material.opacity < 1 || material.map || material.bumpMap || material.normalMap ||
    material.roughnessMap || material.metalnessMap || material.emissiveMap || material.emissive.getHex() !== 0) return
  const name = material.name || meshName
  if (/glass|label|printing|rating|silkscreen|diffuser|\bled\b|rubber|cable|sleeve|recess|gold|contacts|traces|tracks|silicon/i.test(name)) return
  if (/pcb|substrate|soldermask/i.test(name)) return 'pcb'
  // 'Matte black rotor'와 'Motherboard matte polymer'의 matte는 광택만 가리킨다.
  if (/polymer|plastic|shroud|rotor|blade|packages|fan housing/i.test(name)) return 'polymer'
  if (/powder|anodized|matte|coated|pearl/i.test(name)) return 'coated'
  if (material.metalness >= .5 || /brushed|machined|silver|alumin|steel|metal/i.test(name)) return 'brushed'
}

// 같은 표면결을 공유하면서도 절삭, 연마, 도장에 따라 반사 폭을 나눈다.
// 제작자가 지정한 더 매끈한 표면과 높은 금속성은 그대로 둔다.
function finishSurface(material: MeshStandardMaterial, name: string, finish: Finish) {
  material.bumpScale = finishes[finish].bump
  if (finish === 'polymer') {
    material.metalness = Math.min(material.metalness, .06)
    if (/rotor|blade/i.test(name)) material.roughness = Math.max(.43, material.roughness)
    return
  }
  if (finish !== 'brushed') return
  if (/nickel|chrome/i.test(name)) {
    material.bumpScale = .022
    material.roughness = Math.min(material.roughness, .27)
  } else if (/aluminium fins|^GPU \S+ fins$/i.test(name)) {
    material.metalness = Math.max(material.metalness, .73)
    material.roughness = Math.min(material.roughness, .34)
  } else if (/machined heatsinks|brushed (steel|metal)|^GPU \S+ silver$/i.test(name)) {
    // 어두운 MORTAR와 밝은 Pro RS 방열판은 같은 이름을 쓴다. 색은 선형 RGB다.
    const { r, g, b } = material.color
    const dark = !material.vertexColors && Math.max(r, g, b) < .2
    material.metalness = Math.max(material.metalness, dark ? .61 : .77)
    material.roughness = Math.min(material.roughness, dark ? .36 : .3)
  }
}

// 1 단위 = 100 mm. 원래 인쇄용 UV는 보존하고 32 mm 간격으로 반복할 결을 부품의 로컬 축에 고정한다.
function project(geometry: BufferGeometry) {
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  if (!position || !normal) return false
  const uv = new Float32Array(2 * position.count)
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(normal.getX(i)), y = Math.abs(normal.getY(i)), z = Math.abs(normal.getZ(i))
    // 측면과 상판은 케이스 깊이 방향, 전·후면은 가로 방향으로 결을 낸다.
    const front = z >= x && z >= y
    uv[i * 2] = (front ? position.getX(i) : position.getZ(i)) / .32
    uv[i * 2 + 1] = (!front && y > x ? position.getX(i) : position.getY(i)) / .32
  }
  geometry.setAttribute('uv1', new BufferAttribute(uv, 2))
  return true
}

const meanRoughness = 234

// 한 줄 전체에 같은 값을 주면 가공면에 평행한 띠가 생긴다. 32 mm 타일 안에서
// 폭 0.125~1 mm의 짧고 긴 결을 겹치고, 가장자리에서는 반대편 표본으로 이어진다.
function brushedGrain(size: number, noise: () => number) {
  const field = new Float32Array(size * size)
  for (const [length, width, weight] of [[16, 1, .52], [64, 2, .32], [128, 8, .23]]) {
    const cols = size / length, rows = size / width
    const strokes = Float32Array.from({ length: cols * rows }, noise)
    for (let y = 0; y < size; y++) {
      const row = Math.floor(y / width)
      const next = (row + 1) % rows
      const t = (y % width) / width
      for (let col = 0; col < cols; col++) {
        const end = (col + 1) % cols
        const a = strokes[row * cols + col] * (1 - t) + strokes[next * cols + col] * t
        const b = strokes[row * cols + end] * (1 - t) + strokes[next * cols + end] * t
        const start = y * size + col * length
        for (let i = 0; i < length; i++) field[start + i] += weight * (a + (b - a) * i / length)
      }
    }
  }
  return field
}

// R은 높이, G는 거칠기다. 같은 텍스처의 밉맵을 공유해 먼 거리에서 결이 반짝이지 않게 한다.
function grain(finish: Finish) {
  const size = 256
  const data = new Uint8Array(size * size * 2)
  let seed = 14293
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 0x80000000 - 1
  }
  const field = finish === 'brushed' ? brushedGrain(size, noise) : null
  for (let i = 0; i < size * size; i++) {
    const value = field ? Math.max(-1, Math.min(1, field[i] + .07 * noise())) : noise()
    data[2 * i] = Math.round(128 + 84 * value)
    data[2 * i + 1] = Math.round(meanRoughness + finishes[finish].variation * value)
  }
  const map = new DataTexture(data, size, size, RGFormat)
  map.name = finish + ' surface grain'
  map.channel = 1
  map.colorSpace = NoColorSpace
  map.wrapS = map.wrapT = RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = LinearMipmapLinearFilter
  map.magFilter = LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

export function createFinishes() {
  const textures = new Map<Finish, DataTexture>()
  const processed = new WeakSet<MeshStandardMaterial>()
  const projected = new WeakSet<BufferGeometry>()

  function apply(root: Object3D) {
    root.traverse(mesh => {
      if (!(mesh instanceof Mesh)) return
      const geometry = mesh.geometry
      for (const material of [mesh.material].flat()) {
        if (!(material instanceof MeshStandardMaterial)) continue
        const done = processed.has(material)
        const finish = done ? undefined : identify(material, mesh.name)
        if (!done && !finish) continue
        // GLB의 서로 다른 메시가 같은 재질을 공유해도 각 기하에는 별도의 투영이 필요하다.
        if (!projected.has(geometry)) {
          if (geometry.hasAttribute('uv1') || !project(geometry)) continue
          projected.add(geometry)
        }
        if (!finish) continue
        const map = textures.get(finish) ?? grain(finish)
        textures.set(finish, map)
        material.roughnessMap = material.bumpMap = map
        finishSurface(material, material.name || mesh.name, finish)
        // Three.js가 roughnessMap.g를 곱하므로 타일의 평균을 보상한다.
        material.roughness = Math.min(1, material.roughness * 255 / meanRoughness)
        material.needsUpdate = true
        processed.add(material)
      }
    })
  }
  return { apply }
}
