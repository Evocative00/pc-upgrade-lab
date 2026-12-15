import { Box3, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three'
import type { CaseKey } from './catalogDesigns.ts'
import type { PartGroup } from './assembly.ts'

// 조립된 상태에서 가까운 부품이 주변광을 가리는 영역. 분해·단독 보기에는 사용하지 않는다.
// 보는 각도에 따라 흔들리지 않도록 가림 영역을 기판, 파워 덮개, 본체 안쪽 면에 고정한다.
export function contactShadows() {
  const root = new Group()
  const gpu = { value: new Vector4() }
  const cooler = { value: 0 }
  const ram = { value: 0 }
  const coolingArea = { value: new Vector4() }
  const ramArea = { value: new Vector4() }
  const pop = { value: 0 }
  const uniforms = { gpu, cooler, ram, coolingArea, ramArea, pop }
  const materials: ShaderMaterial[] = []
  function receiver(width: number, height: number, alpha: string) {
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms,
      vertexShader: `varying vec3 p;
        void main(){
          vec4 world = modelMatrix * vec4(position,1.);
          p = world.xyz + vec3(0.,2.46,0.);
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `varying vec3 p;
        uniform vec4 gpu;
        uniform float cooler;
        uniform float ram;
        uniform vec4 coolingArea;
        uniform vec4 ramArea;
        uniform float pop;
        float softBox(vec2 uv, vec2 center, vec2 halfSize, float spread) {
          vec2 edge = max(abs(uv-center)-halfSize,vec2(0.))/spread;
          return exp(-dot(edge,edge));
        }
        void main(){
          float shade = 0.;
          ${alpha}
          gl_FragColor = vec4(.001,.004,.008,clamp(shade,0.,.78));
        }`,
    })
    materials.push(material)
    const plane = new Mesh(new PlaneGeometry(width, height), material)
    plane.renderOrder = 1
    root.add(plane)
    return plane
  }
  // 그래픽카드의 앞뒤 끝점, 높이, 가림 강도를 전달한다.
  const board = receiver(3.26, 3.24, `
    shade = cooler*.62*softBox(p.zy,coolingArea.xy,coolingArea.zw,.28)
      + ram*.53*softBox(p.zy,ramArea.xy,ramArea.zw,.17)
      + gpu.w*.64*softBox(p.zy,vec2((gpu.x+gpu.y)*.5,gpu.z),vec2((gpu.y-gpu.x)*.5,.17),.21);
  `)
  board.rotation.y = -Math.PI / 2
  board.position.set(.726, 2.91 - 2.46, -.05)
  const shroud = receiver(1.86, 3.79, `
    if(pop>.5){
      if(abs(p.x-.44)<.128 && abs(p.z+.95)<.335) discard;
      if(abs(p.x+.16)<.365 && abs(p.z+1.82)<.08) discard;
    }else if(p.x>.20 && p.x<.70 && p.z>.57 && p.z<1.18) discard;
    shade = gpu.w*.62*softBox(p.xz,vec2(.12,(gpu.x+gpu.y)*.5),vec2(.38,(gpu.y-gpu.x)*.47),.36)
      + .54*smoothstep(.27,.78,p.x) + .5*smoothstep(1.35,1.94,abs(p.z));
  `)
  shroud.rotation.x = -Math.PI / 2
  shroud.position.set(-.092, 1.141 - 2.46, .025)
  const rear = receiver(2.12, 1.87, `
    shade = gpu.w*.58*softBox(p.xy,vec2(.12,gpu.z),vec2(.55,.22),.22)
      + .46*smoothstep(.35,.93,p.x);
  `)
  rear.position.set(0, 2.12 - 2.46, -1.596)
  function configure(groups: PartGroup[], chassis?: CaseKey) {
    // 전용 보드의 원점은 PCB 중심이다. GLB의 비대칭 피벗은 별도로 유지한다.
    const pcb = groups.find(group => group.type === 'MOTHERBOARD')?.node.children[0]
    if (pcb?.getObjectByName('BOARD_M2_COVER')) {
      pcb.updateWorldMatrix(true, false)
      const { min, max } = new Box3().setFromObject(pcb)
      pcb.getWorldPosition(board.position)
      board.position.x -= .011
      board.scale.set((max.z - min.z) / 3.26, (max.y - min.y) / 3.24, 1)
    } else {
      board.position.set(.726, 2.91 - 2.46, -.05)
      board.scale.setScalar(1)
    }
    pop.value = Number(chassis === 'pop')
    shroud.visible = !chassis || chassis === 'pop'
    rear.visible = !chassis
    if (chassis === 'pop') {
      shroud.position.set(-.09, -1.176, -.69)
      shroud.scale.set(1.83 / 1.86, 3.19 / 3.79, 1)
    } else {
      shroud.position.set(-.092, 1.141 - 2.46, .025)
      shroud.scale.setScalar(1)
    }
    const card = groups.find(group => group.type === 'GPU')
    if (card) {
      const { min, max } = new Box3().setFromObject(card.node)
      gpu.value.set(min.z, max.z, 2.46 + (min.y + max.y) / 2, 1)
    } else gpu.value.set(0, 0, 0, 0)
    for (const [type, area, visible] of [['COOLER', coolingArea, cooler], ['RAM', ramArea, ram]] as const) {
      const group = groups.find(group => group.type === type)
      visible.value = Number(!!group)
      if (!group) continue
      const { min, max } = new Box3().setFromObject(group.node)
      area.value.set((min.z + max.z) / 2, 2.46 + (min.y + max.y) / 2, (max.z - min.z) * .40, (max.y - min.y) * .43)
    }
  }
  return { root, configure, dispose() {
    root.children.forEach(plane => { if (plane instanceof Mesh) plane.geometry.dispose() })
    materials.forEach(material => material.dispose())
  } }
}
