import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  Box3, Group, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderLib, Vector3, type WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createAssembly, pose } from '../src/features/pc-viewer/assembly.ts'
import { caseDimensions } from '../src/features/pc-viewer/caseModels.ts'
import { interiorOcclusion } from '../src/features/pc-viewer/interiorOcclusion.ts'
import { shadowExtent } from '../src/features/pc-viewer/studio.ts'
import { viewerItems } from '../src/features/pc-viewer/viewerModel.ts'

const bytes = readFileSync(new URL('../public/pc-viewer/assembly-v2.glb', import.meta.url))
const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')
const assembly = createAssembly(scene)

function inspect(material: MeshStandardMaterial) {
  // 설치된 Three.js의 실제 템플릿을 사용해 버전 변경으로 삽입 위치가 사라지는 경우도 잡는다.
  const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<MeshStandardMaterial['onBeforeCompile']>[0]
  material.onBeforeCompile(shader, {} as WebGLRenderer)
  return shader
}

test('조립체의 간접광은 공유 재질에 한 번만 추가하고 기존 훅과 유리의 반사를 보존한다', () => {
  const occlusion = interiorOcclusion()
  const metal = new MeshStandardMaterial()
  const glass = new MeshStandardMaterial({ transparent: true })
  const original = glass.onBeforeCompile
  metal.onBeforeCompile = shader => { shader.uniforms.original = { value: 17 } }
  const key = metal.customProgramCacheKey()
  const root = new Group().add(new Mesh(new PlaneGeometry(), [metal, glass]))
  occlusion.apply(root)
  const version = metal.version
  occlusion.apply(root.clone())
  assert.equal(metal.version, version)
  assert.equal(glass.onBeforeCompile, original)
  assert.notEqual(metal.customProgramCacheKey(), key)
  const shader = inspect(metal)
  assert.equal(shader.uniforms.original.value, 17)
  assert.equal(shader.fragmentShader.match(/float interiorVisibility\(/g)?.length, 1)
  assert.match(shader.fragmentShader, /#include <aomap_fragment>[\s\S]+reflectedLight\.indirectDiffuse \*= visibility;/)
  assert.ok(shader.fragmentShader.includes('#include <tonemapping_fragment>'))
})

test('조립 음영은 실제 케이스와 GPU의 장착 좌표를 따르고 부품 제거·단독 보기 시 해제된다', () => {
  const occlusion = interiorOcclusion()
  const material = new MeshStandardMaterial()
  occlusion.apply(new Mesh(new PlaneGeometry(), material))
  const { uniforms } = inspect(material)
  for (const key of ['pop', 'ap201', 'nr200'] as const) {
    const { groups, root } = assembly.configure(viewerItems([], {}, key))
    occlusion.apply(root)
    occlusion.configure(groups, key)
    occlusion.setAssembled(true)
    const shell = caseDimensions[key]
    assert.equal(uniforms.enclosureActive.value, 1)
    assert.equal(uniforms.cavityExtent.value.x, shell.width / 200)
    assert.equal(uniforms.cavityCenter.value.y, shell.feet / 200)
    assert.equal(uniforms.shroudBounds.value.x < 0, key === 'pop')
    if (key === 'pop') assert.ok(uniforms.shroudBounds.value.z < 1)
    const gpu = new Box3().setFromObject(root.getObjectByName('GPU')!)
    assert.equal(uniforms.partMin.value[0].z, gpu.min.z)
    assert.ok(uniforms.partMax.value[0].equals(gpu.max))
    assert.ok(uniforms.partMin.value[0].w > 0)
    occlusion.configure(groups.filter(group => group.type !== 'GPU'), key)
    assert.equal(uniforms.partMin.value[0].w, 0)
    assert.equal(uniforms.partMax.value[0].length(), 0)
    occlusion.setAssembled(false)
    assert.equal(uniforms.enclosureActive.value, 0)
  }
})

test('단독 그림자 범위가 모든 부품을 포함하고 CPU와 SSD 확대 시에는 해상도를 집중한다', () => {
  const corner = new Vector3()
  for (const key of ['ventus', 'pulse', 'pop', 'ap201', 'nr200'] as const) {
    const { groups } = assembly.configure(viewerItems([], {}, key))
    for (const group of groups) {
      const to = pose(group, { mode: 'assembled', focus: group.type, glass: true })
      group.node.position.copy(to.position)
      group.node.quaternion.copy(to.quaternion)
      const extent = shadowExtent(group.node)
      const { min, max } = new Box3().setFromObject(group.node)
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        assert.ok(corner.set(x, y, z).length() <= extent, key + '/' + group.type)
      }
      if (group.type === 'CPU' || group.type === 'STORAGE') assert.ok(extent < shadowExtent() / 4)
    }
  }
})
