import { Box3, Group, Vector3, type Mesh, type Object3D } from 'three'
import type { PartGroup } from './assembly.ts'
import { boardLayout } from './boardModels.ts'
import { caseDimensions } from './caseModels.ts'
import type { BoardKey, CaseKey } from './catalogDesigns.ts'
import { graphicsMount } from './graphicsCards.ts'
import { gpuProfiles, isGpuKey } from './gpuProfiles.ts'
import { rearDevices } from './rearPanel.ts'
import { mountLeads } from './mountLeads.ts'
import type { DesignKey, ViewItem, ViewPart, ViewState } from './viewerModel.ts'

type Assets = {
  rig: (name: string) => Object3D
  rigs: Record<ViewPart, string[]>
  design: (key: DesignKey | 'sfx', contactStartMm?: number) => Group
  commonBoard: (key: BoardKey) => Group
  proB760Panel: (genericCase: boolean) => Group
  centered: (type: ViewPart, parts: Object3D[], offset: Vector3) => PartGroup
  center: Vector3
  leads: Map<string, Mesh>
}

const origin = new Vector3()
const quarter = Math.PI / 2

// 공통 GLB는 애니메이션용 과장된 비율이다. 공통 외형에 한해서만 실제 장착 공간에 맞춘다.
function sized(model: Object3D, width: number, height: number, depth: number) {
  const node = new Group()
  node.add(model)
  const bounds = new Box3().setFromObject(node)
  model.position.sub(bounds.getCenter(new Vector3()))
  node.scale.set(width, height, depth).divide(bounds.getSize(new Vector3()))
  return node
}

// 보드 미연결 시에도 슬롯 위치와 표시 개수는 예시 폼팩터에 맞춘다. 제품 인쇄는 제외한다.
const referenceLayouts = { pop: 'tuf', ap201: 'b650m', nr200: 'edge' } as const

export function mountAssembly(items: ViewItem[], chassis: CaseKey | undefined, board: BoardKey | undefined, assets: Assets) {
  const { rig, rigs, design, centered, leads } = assets
  // 원점은 케이스 중심, 장착 기준은 기판 뒤쪽 상단. 전용 모델의 치수는 바꾸지 않는다.
  const shell = chassis ? caseDimensions[chassis] : { boardX: 77, boardTop: 199, boardRear: -169 }
  const layoutKey = board ?? referenceLayouts[chassis ?? 'pop']
  const layout = boardLayout[layoutKey]
  const x = shell.boardX / 100
  const top = shell.boardTop / 100
  const rear = shell.boardRear / 100
  const center = new Vector3(x, top - layout.height / 2, rear + layout.depth / 2)
  const at = (offset: number, [y, z]: readonly number[]) => new Vector3(x - offset, center.y + y, center.z + z)
  const socket = at(.115, layout.socket)
  const pcie = center.y + layout.pcieY
  const mini = chassis === 'nr200'
  const card = items.find(item => item.type === 'GPU')
  const psu = items.find(item => item.type === 'PSU')
  const storage = items.some(item => item.type === 'STORAGE')
  const common = (type: ViewPart) => new Group().add(...rigs[type].map(rig))
  let plug: Vector3 | Vector3[] | undefined

  function place(item: ViewItem): Object3D[] {
    const key = item.design
    let node: Object3D
    switch (item.type) {
      case 'CASE':
        node = chassis ? design(chassis) : common('CASE')
        if (!chassis) node.position.sub(assets.center)
        break
      case 'MOTHERBOARD':
        node = board ? design(board) : assets.commonBoard(layoutKey)
        node.position.copy(center)
        break
      case 'CPU':
        node = key ? design(key) : sized(rig('CPU'), .045, board === 'tuf' || board === 'b860m' || board === 'proB760' ? .45 : .40, .40)
        node.position.copy(socket)
        if (!key) node.position.x += .0225
        break
      case 'COOLER':
        node = key ? design(key) : common('COOLER')
        node.position.copy(socket)
        if (!key) {
          node.scale.set(1, .93, layoutKey === 'edge' ? .78 : .93)
          node.position.sub(new Vector3(.517, 3.53, -.4).multiply(node.scale))
        }
        break
      case 'RAM': {
        const order = layout.dimms.length === 2 ? [0, 1] : [1, 3, 0, 2]
        return order.slice(0, item.count).map(index => {
          const module = key ? design(key) : sized(rig('RAM_1'), .34, 1.334, .07)
          module.position.copy(at(key ? .07 : .24, [layout.socket[0], layout.dimms[index]]))
          return module
        })
      }
      case 'STORAGE':
        node = key ? design(key) : sized(rig('STORAGE'), .04, .22, .80)
        node.position.copy(at(.067, layout.m2))
        break
      case 'GPU': {
        if (isGpuKey(key)) {
          // 슬롯 위치가 확인된 기판은 카드의 금색 접점 홈을 슬롯 키에 맞춘다.
          // 브래킷은 PCB 뒤 4.5 mm, 접점 시작은 슬롯 내측 0.2 mm다.
          const bracketMm = 4.5
          const pinStart = layout.pcieStartMm == null ? undefined : layout.pcieStartMm + bracketMm + .2
          node = design(key, pinStart)
          const mount = graphicsMount(key)
          const offset = new Vector3(x - .05 - .725, pcie - 1.89, rear - bracketMm / 100 + 1.58)
          node.position.copy(mount.center).add(offset)
          plug = mount.plugs.map(point => point.add(offset))
        } else {
          const length = mini ? 2.86 : 3.12
          node = sized(common('GPU'), 1.23, .55, length)
          node.position.set(x - .665, pcie - .20, rear - .045 + length / 2)
          plug = new Vector3(x - 1.26, pcie - .04, rear + length - .65)
        }
        break
      }
      case 'PSU':
        node = key ? design(key) : mini ? design('sfx') : sized(rig('PSU'), 1.5, .86, 1.4)
        if (mini) {
          node.position.set(.36, .32, .685)
          node.rotation.set(quarter, -quarter, 0, 'YXZ')
        } else if (chassis === 'ap201') {
          node.position.set(.04, .60, 1.67)
          node.rotation.x = quarter
        } else if (chassis === 'pop') {
          node.position.set(-.01, -1.67, -1.59)
          node.rotation.z = Math.PI
        } else node.position.set(.02, -1.76, -1.2)
        break
    }
    return [node]
  }

  const groups = items.map(item => centered(item.type, place(item), origin))
  const root = new Group()
  root.add(...groups.map(group => group.node))
  const cables = new Group()
  cables.name = 'Mounted power cables'
  if (psu) {
    const route = [chassis, board, card ? card.design ?? 'generic' : 'none'].join('/')
    if (!leads.has(route)) leads.set(route, mountLeads(chassis, at(.13, layout.power), at(.13, layout.eps), top, rear + layout.depth, plug))
    cables.add(leads.get(route)!.clone())
  }
  root.add(cables)
  const panel = root.getObjectByName(chassis ? 'RIG_SIDE_PANEL' : 'RIG_GLASS')
  const cover = root.getObjectByName('BOARD_M2_COVER')
  const socketCap = root.getObjectByName('BOARD_SOCKET_CAP')
  const cpu = items.some(item => item.type === 'CPU')
  const slots = ['RIG_SLOT_1', 'RIG_SLOT_2', 'RIG_SLOT_3'].map(name => root.getObjectByName(name))
  const enclosure = groups.find(group => group.type === 'CASE')
  const shield = board === 'proB760' && enclosure ? assets.proB760Panel(!chassis) : undefined
  if (shield && enclosure) {
    shield.position.copy(center)
    if (!chassis) {
      // 공통 GLB의 Rear panel 장치 중심(.907, 3.625)을 공유한다.
      shield.position.set(.907 + .21, 3.625 + .71, -2.175).sub(assets.center)
      shield.position.add(new Vector3(0, -layout.height / 2, layout.depth / 2))
    }
    // 케이스와 함께 이동하되 단자 클릭은 userData.part에 따라 메인보드로 연결한다.
    shield.position.sub(enclosure.position)
    enclosure.node.add(shield)
  }
  const showPorts = rearDevices(root, !!psu, card, !!shield)
  const occupied = isGpuKey(card?.design) && gpuProfiles[card.design].height <= 48 ? 2 : 3
  function setAccessories(state: ViewState) {
    const assembled = !state.focus && state.mode === 'assembled'
    cables.visible = assembled
    if (panel) panel.visible = state.glass && (assembled || state.focus === 'CASE')
    if (cover) cover.visible = !(assembled && storage)
    if (socketCap) socketCap.visible = !(assembled && cpu)
    if (shield) shield.visible = assembled
    slots.forEach((slot, index) => {
      if (slot) slot.visible = !(assembled && card && index < occupied)
    })
    showPorts(assembled)
  }
  setAccessories({ mode: 'assembled', focus: null, glass: false })
  return { groups, root, setAccessories }
}
