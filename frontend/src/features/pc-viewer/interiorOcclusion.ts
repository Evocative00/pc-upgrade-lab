import { Box3, Mesh, MeshStandardMaterial, Vector3, Vector4, type Object3D } from 'three'
import type { PartGroup } from './assembly.ts'
import { caseDimensions } from './caseModels.ts'
import type { CaseKey } from './catalogDesigns.ts'

// 부품이 가리는 주변광의 범위(100 mm 단위). 조립 상태에서 한 번 구한 공간 정보를
// 모든 표면이 공유한다. 실제 접점의 짧은 그림자는 contactShadows에서 따로 처리한다.
const blockers = [
  ['GPU', .96], ['COOLER', .66], ['PSU', .73], ['RAM', .28],
] as const

const declarations = `
  uniform vec3 cavityExtent;
  uniform vec3 cavityCenter;
  uniform vec4 partMin[${blockers.length}];
  uniform vec3 partMax[${blockers.length}];
  uniform float enclosureActive;
  uniform vec3 shroudBounds;

  // 각 면 앞쪽 반구에서 막힌 방향만 근사한다. 표면이 속한 부품의 경계 상자 안은 제외한다.
  float interiorVisibility(vec3 p, vec3 n) {
    vec3 q = p - cavityCenter;
    vec3 gap = cavityExtent - abs(q);
    vec3 inset = smoothstep(vec3(-.01), vec3(.08), gap);
    // 바닥 안쪽과 후면 타공판은 외곽과 매우 가까우므로 안쪽 법선도 고려한다.
    vec3 inward = max(vec3(0.), -sign(q)*n) * step(vec3(-.025), gap);
    vec3 mask = max(inset, inward);
    float inside = mask.x * mask.y * mask.z;
    float depth = smoothstep(-cavityExtent.x, cavityExtent.x, q.x);
    vec3 edge = 1. - smoothstep(vec3(.0), vec3(.62,.55,.56), gap);
    edge *= 1. - abs(n);
    float ambient = (1. - .39*depth) * (1. - .40*edge.y) * (1. - .40*edge.z);
    ambient *= 1. - .42*edge.x*step(0.,q.x);
    for (int i = 0; i < ${blockers.length}; ++i) {
      vec3 toPart = clamp(p, partMin[i].xyz, partMax[i]) - p;
      float d2 = dot(toPart,toPart);
      float cover = max(0.,dot(n,toPart)) * inversesqrt(d2 + .0006);
      float range = partMin[i].w;
      ambient *= 1. - .76 * cover * range / (range + d2*2.6 + .001);
    }
    return mix(1., max(.13,ambient), inside);
  }
`

// Three r187 표준 재질의 간접광 계산 직후에 적용한다. 덮개 안은 그림자를 만들지 않는
// 보조광도 약하게 제한한다. LED 발광은 두 경우 모두 그대로 둔다.
const attenuation = `
  #include <aomap_fragment>
  if (enclosureActive > .5) {
    vec3 surfacePoint = cameraPosition - vViewPosition * mat3(viewMatrix);
    vec3 surfaceNormal = normal * mat3(viewMatrix);
    float visibility = interiorVisibility(surfacePoint, surfaceNormal);
    float covered = (1. - smoothstep(shroudBounds.x - .07, shroudBounds.x, surfacePoint.y))
      * (1. - smoothstep(.83, .92, abs(surfacePoint.x)))
      * smoothstep(shroudBounds.y, shroudBounds.y + .14, surfacePoint.z)
      * (1. - smoothstep(shroudBounds.z - .14, shroudBounds.z, surfacePoint.z));
    visibility *= 1. - .84 * covered;
    reflectedLight.directDiffuse *= 1. - .74 * covered;
    reflectedLight.directSpecular *= 1. - .84 * covered;
    reflectedLight.indirectDiffuse *= visibility;
    reflectedLight.indirectSpecular *= mix(visibility, 1., .26 * (1. - roughnessFactor));
  }
`

export function interiorOcclusion() {
  const attached = new WeakSet<MeshStandardMaterial>()
  const cavityExtent = new Vector3()
  const cavityCenter = new Vector3()
  const partMin = blockers.map(() => new Vector4())
  const partMax = blockers.map(() => new Vector3())
  const active = { value: 0 }
  const shroudBounds = new Vector3()
  const uniforms = {
    cavityExtent: { value: cavityExtent }, cavityCenter: { value: cavityCenter },
    partMin: { value: partMin }, partMax: { value: partMax }, enclosureActive: active,
    shroudBounds: { value: shroudBounds },
  }
  function apply(root: Object3D) {
    root.traverse(node => {
      if (!(node instanceof Mesh)) return
      for (const material of [node.material].flat()) {
        if (!(material instanceof MeshStandardMaterial) || attached.has(material)) continue
        // 유리의 별도 셰이더와 도안의 알파 처리는 보존한다. 타공망에는 음영을 적용한다.
        if (material.transparent && !material.alphaTest) continue
        attached.add(material)
        const compile = material.onBeforeCompile
        const program = material.customProgramCacheKey()
        material.onBeforeCompile = (shader, renderer) => {
          compile.call(material, shader, renderer)
          Object.assign(shader.uniforms, uniforms)
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <aomap_pars_fragment>', '#include <aomap_pars_fragment>\n' + declarations)
            .replace('#include <aomap_fragment>', attenuation)
        }
        material.customProgramCacheKey = () => program + '/pc-interior-v1'
        material.needsUpdate = true
      }
    })
  }
  function configure(groups: PartGroup[], key?: CaseKey) {
    const shell = key && caseDimensions[key]
    // 덮개 상단 Y, 후면 Z, 전면 Z. Pop 전면의 별도 드라이브 베이는 가리지 않는다.
    if (key === 'pop') shroudBounds.set(-1.19, -2.285, .905)
    else if (!key) shroudBounds.set(-1.306, -1.885, 1.935)
    else shroudBounds.setScalar(0)
    const feet = shell ? shell.feet / 100 : .19
    cavityCenter.set(0, feet / 2, 0)
    if (shell) cavityExtent.set(shell.width / 200, shell.height / 200 - feet / 2, shell.depth / 200)
    else cavityExtent.set(1.14, 2.46 - feet / 2, 2.17)
    for (const [index, [type, radius]] of blockers.entries()) {
      const part = groups.find(group => group.type === type)
      if (!part) {
        partMin[index].set(0, 0, 0, 0)
        partMax[index].setScalar(0)
        continue
      }
      const { min, max } = new Box3().setFromObject(part.node)
      partMin[index].set(min.x, min.y, min.z, radius * radius)
      partMax[index].copy(max)
    }
  }
  return { apply, configure, setAssembled(value: boolean) { active.value = Number(value) } }
}
