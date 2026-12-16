import { Box3, Euler, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import type { Object3D } from 'three'
import type { DesignKey, ViewItem, ViewPart, ViewState } from './viewerModel.ts'
import { boards, cases, coolers, type CaseKey, type BoardKey, type CoolerKey } from './catalogDesigns.ts'
import { createBoardModel, createProB760Panel } from './boardModels.ts'
import { createCaseModel } from './caseModels.ts'
import { createCoolerModel } from './coolerModels.ts'
import { mountAssembly } from './mountAssembly.ts'
import { createSfxSupply } from './sfxSupply.ts'
import { createGraphicsCard, createPowerLead, graphicsMount } from './graphicsCards.ts'
import { isGpuKey } from './gpuProfiles.ts'
import { createMemory, createProcessor } from './siliconModels.ts'
import { rearDevices } from './rearPanel.ts'
import { createDrive, createPowerSupply } from './productModels.ts'
import { installCooling } from './cooling.ts'
import { installEnclosure } from './enclosure.ts'
import { routePower } from './powerRouting.ts'
import { addSurfaceDetail } from './surfaceDetail.ts'

// GLB는 Y가 위, -X가 측면, +Z가 전면이다. 원본 리그의 공통 피벗 공간을 유지한다.
const rigs: Record<ViewPart, string[]> = {
  CASE: ['CHASSIS', 'CASE_FRONT_FANS', 'CASE_REAR_FAN', 'FRONT_PANEL', 'GLASS', 'PSU_COVER'],
  MOTHERBOARD: ['MOTHERBOARD'], CPU: ['CPU'], COOLER: ['CPU_COOLER', 'CPU_COOLER_FAN'],
  RAM: ['RAM_1', 'RAM_2'], STORAGE: ['STORAGE', 'STORAGE_HEATSINK'],
  GPU: ['GPU_PCB', 'GPU_BACKPLATE', 'GPU_HEATSINK', 'GPU_SHROUD', 'GPU_FANS'], PSU: ['PSU'],
}
const center = new Vector3(0, 2.46, 0)
const quarter = Math.PI / 2

// 분해 시 같은 부품에 속하는 기판·방열판·나사를 함께 옮긴다.
const separated: Record<ViewPart, [number, number, number]> = {
  CASE: [1.10, 0, 3.34], MOTHERBOARD: [-.52, 1.10, -1.42], COOLER: [-1.62, .90, -4.37],
  CPU: [-1.62, 2.34, -4.37], GPU: [-1.39, -2.22, -3.58], PSU: [-.25, -1.93, -.44],
  RAM: [-1.62, -.35, -4.37], STORAGE: [-1.62, -1.02, -4.37],
}

function centered(type: ViewPart, parts: Object3D[], offset = center) {
  const node = new Group()
  node.name = type
  node.add(...parts)
  const origin = new Box3().setFromObject(node).getCenter(new Vector3())
  node.children.forEach(child => child.position.sub(origin))
  const position = origin.sub(offset)
  node.position.copy(position)
  return { node, position, type }
}

export type PartGroup = ReturnType<typeof centered>

export function pose(group: PartGroup, state: ViewState) {
  const { type } = group
  const single = state.focus !== null
  const open = !single && state.mode === 'exploded'
  const rotation = new Euler()
  if (single || open) {
    if (type === 'GPU') rotation.z = single ? -quarter : -1.27
    if (type === 'COOLER' && !group.node.children[0]?.userData.lowProfile) rotation.y = single ? -.32 : -.39
    if (type === 'RAM') rotation.set(quarter, 0, -quarter, 'ZYX')
    if (type === 'CASE' && open) rotation.y = -.38
    if (type === 'PSU' && open) rotation.z = .35
  }
  return {
    visible: !single || type === state.focus,
    position: single ? new Vector3() : open ? new Vector3(...separated[type]) : group.position,
    quaternion: new Quaternion().setFromEuler(rotation),
  }
}

function productNode(key: DesignKey, contactStartMm?: number) {
  if (isGpuKey(key)) return createGraphicsCard(key, contactStartMm)
  if (key === 'core12700f') return createProcessor()
  if (key === 'beast16' || key === 'ripjaws32') return createMemory(key)
  if (key === 'mag') return createPowerSupply()
  if (key === 'pro') return createDrive()
  if (key in cases) return createCaseModel(key as CaseKey)
  if (key in boards) return createBoardModel(key as BoardKey)
  const cooler = createCoolerModel(key as CoolerKey)
  cooler.userData.lowProfile = key === 'l9a'
  return cooler
}

export function createAssembly(asset: Group) {
  // 서로 다른 버전의 GLB와 클라이언트가 섞여도 첫 로딩에서 오류를 처리한다.
  const templates = new Map<string, Object3D>()
  for (const name of [...Object.values(rigs).flat(), 'CABLE_GPU', 'CABLE_ATX', 'CABLE_EPS']) {
    const node = asset.getObjectByName('RIG_' + name)
    if (!node) throw new Error(`3D 부품 누락 · ${name}`)
    templates.set(name, node)
  }
  // 하나의 창에서 구성을 전환할 때 기하와 재질을 재사용한다.
  const designs = new Map<string, Group>()
  const commonBoards = new Map<BoardKey, Group>()
  function commonBoard(key: BoardKey) {
    if (!commonBoards.has(key)) commonBoards.set(key, createBoardModel(key, true))
    return commonBoards.get(key)!.clone()
  }
  const leads = new Map<string, Mesh>()
  function proB760Panel(genericCase: boolean) {
    const id = genericCase ? 'proB760Panel' : 'proB760Shield'
    if (!designs.has(id)) designs.set(id, createProB760Panel(genericCase))
    return designs.get(id)!.clone()
  }
  function design(key: DesignKey | 'sfx', contactStartMm?: number) {
    const id = contactStartMm == null ? key : key + '/' + contactStartMm
    if (!designs.has(id)) designs.set(id, key === 'sfx' ? createSfxSupply() : productNode(key, contactStartMm))
    return designs.get(id)!.clone()
  }
  // 전용 케이스 예시는 보통 CPU와 RAM만 GLB에서 가져온다. 공통 모델은
  // 해당 부품을 처음 복제하기 직전에만 채운다. 팬과 쿨러는 같은 회전축 재질을 공유한다.
  const prepared = new Set<string>()
  function rig(name: string) {
    const node = templates.get(name)!
    if (!prepared.has(name)) {
      if (name === 'CHASSIS') installEnclosure(asset)
      if (name === 'CASE_FRONT_FANS' || name === 'CASE_REAR_FAN' ||
          name === 'CPU_COOLER' || name === 'CPU_COOLER_FAN') installCooling(asset)
      if (name === 'MOTHERBOARD' || name === 'CABLE_ATX' || name === 'CABLE_EPS') routePower(asset)
      if (name === 'CPU' || name === 'MOTHERBOARD') addSurfaceDetail(node, name)
      prepared.add(name)
    }
    return node.clone()
  }
  asset.traverse(child => {
    if (!(child instanceof Mesh) || !(child.material instanceof MeshStandardMaterial)) return
    const material = child.material
    if (material.transparent) material.depthWrite = false
    if (material.name.includes('Ice-blue') || material.name.includes('ice-blue')) material.emissiveIntensity = 2.2
  })
  function configure(items: ViewItem[]) {
    const chassis = items.find(item => item.type === 'CASE')?.design
    const board = items.find(item => item.type === 'MOTHERBOARD')?.design
    if (chassis || board) {
      return mountAssembly(items, chassis as CaseKey | undefined, board as BoardKey | undefined, {
        rig, rigs, design, commonBoard, proB760Panel, leads, centered, center,
      })
    }
    // GLB 공통 기판의 소켓 표면은 x=.7055다. 낮아진 CPU 윗면에 쿨러 접촉점도 맞춘다.
    const processorX = items.some(item => item.design === 'core12700f') ? .7055 - .044 : .517
    const groups = items.map(item => {
      let nodes: Object3D[]
      if (item.type === 'RAM') {
        const key = item.design
        nodes = [.93, 1.39, .7, 1.16].slice(0, item.count).map((z, i) => {
          if (key === 'beast16' || key === 'ripjaws32') {
            const module = design(key)
            module.position.set(.735, 3.5, z)
            return module
          }
          const module = rig(i % 2 ? 'RAM_2' : 'RAM_1')
          module.position.z = z
          return module
        })
      } else if (item.design) {
        const key = item.design
        const model = design(key)
        if (key === 'mag') model.position.set(.02, .70, -1.2)
        else if (key === 'pro') model.position.set(.65, 2.48, -.585)
        else if (isGpuKey(key)) model.position.copy(graphicsMount(key).center)
        else if (key === 'core12700f' || key in coolers) model.position.set(processorX, 3.53, -.4)
        nodes = [model]
      } else {
        nodes = rigs[item.type].map(rig)
        if (item.type === 'COOLER') nodes.forEach(node => { node.position.x += processorX - .517 })
      }
      return centered(item.type, nodes)
    })
    const cables = new Group()
    const hasPower = items.some(item => item.type === 'PSU')
    const card = items.find(item => item.type === 'GPU')
    if (hasPower) {
      cables.add(rig('CABLE_ATX'), rig('CABLE_EPS'))
      const model = card?.design
      if (isGpuKey(model)) {
        if (!leads.has(model)) leads.set(model, createPowerLead(model))
        cables.add(leads.get(model)!.clone())
      } else if (card) cables.add(rig('CABLE_GPU'))
    }
    cables.position.copy(center).negate()
    const root = new Group()
    root.add(cables, ...groups.map(group => group.node))
    const showPorts = rearDevices(root, hasPower, card)
    function setAccessories(state: ViewState) {
      const assembled = !state.focus && state.mode === 'assembled'
      cables.visible = assembled
      showPorts(assembled)
      const glass = root.getObjectByName('RIG_GLASS')
      if (glass) glass.visible = state.glass && (assembled || state.focus === 'CASE')
      const shield = root.getObjectByName('RIG_STORAGE_HEATSINK')
      if (shield) shield.visible = assembled
    }
    setAccessories({ mode: 'assembled', focus: null, glass: false })
    return { groups, root, setAccessories }
  }
  return { configure, resources: () => [asset, ...designs.values(), ...commonBoards.values(), ...leads.values()] }
}
