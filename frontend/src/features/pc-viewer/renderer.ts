import {
  ACESFilmicToneMapping, Mesh, PCFShadowMap, PerspectiveCamera, Raycaster, Scene, Texture, Vector2, WebGLRenderer,
} from 'three'
import type { BufferGeometry, Material, Object3D } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createStudio } from './studio.ts'
import { createFinishes } from './finishes.ts'
import { fanMotion } from './fans.ts'
import { createAssembly, pose } from './assembly.ts'
import { framing, orbitBetween, viewDirection } from './camera.ts'
import { showFanControl, type ViewItem, type ViewPart, type ViewState } from './viewerModel.ts'

export type ViewerControls = {
  update: (items: ViewItem[], state: ViewState) => void
  command: (key: string) => void
  dispose: () => void
}

function release(objects: Object3D[]) {
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  const textures = new Set<Texture>()
  for (const node of objects) node.traverse(child => {
    if (!(child instanceof Mesh)) return
    geometries.add(child.geometry)
    for (const material of [child.material].flat()) materials.add(material)
  })
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value)
    material.dispose()
  }
  geometries.forEach(geometry => geometry.dispose())
  textures.forEach(texture => texture.dispose())
}

export async function openViewer(host: HTMLElement, bytes: ArrayBuffer, signal: AbortSignal,
  onPick: (part: ViewPart) => void, onLost: () => void,
  onFrame?: (calls: number, triangles: number) => void): Promise<ViewerControls> {
  const canvas = document.createElement('canvas')
  canvas.tabIndex = 0
  canvas.setAttribute('aria-label', '3D 모델. 방향키로 회전, 더하기와 빼기로 확대와 축소, Home으로 시점 초기화')
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true })
  if (!context) throw new Error('WebGL2')
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new Scene()
  const camera = new PerspectiveCamera(30, 1, .01, 160)
  camera.position.set(-11, 3, 6)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.rotateSpeed = .68
  controls.zoomSpeed = .88

  const finishes = createFinishes()
  let fans: ReturnType<typeof fanMotion> | undefined
  let spinning = false
  let room: ReturnType<typeof createStudio> | undefined
  let models: ReturnType<typeof createAssembly> | undefined
  let current: ReturnType<ReturnType<typeof createAssembly>['configure']> | undefined
  let selected: ViewState | undefined
  let config = ''
  let frame = 0
  let closed = false
  let tween: ((time: number) => boolean) | null = null
  let fitDistance = 1
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

  function render() {
    if (closed || frame) return
    frame = requestAnimationFrame(time => {
      frame = 0
      if (tween && !tween(time)) tween = null
      const running = spinning && !document.hidden && !tween
      if (running) fans?.tick(time)
      else fans?.pause()
      renderer.render(scene, camera)
      onFrame?.(renderer.info.render.calls, renderer.info.render.triangles)
      if (tween || running) render()
    })
  }

  function visibilityChange() {
    fans?.pause()
    if (spinning) render()
  }
  document.addEventListener('visibilitychange', visibilityChange)

  function fit(reset = true) {
    if (!selected || !current) return
    const dir = (reset ? viewDirection(selected) : camera.position.clone()).normalize()
    const objects = current.groups.filter(group => group.node.visible).map(group => group.node)
    // 작은 데스크톱 창에서도 보드 모서리와 CPU 각인이 상단 도구에 닿지 않게 한다.
    const margin = selected.focus === 'CPU' ? 1.16 : selected.focus === 'MOTHERBOARD' ? 1.12 : 1.055
    const distance = framing(camera, dir, objects) * (selected.focus ? margin : selected.mode === 'assembled' ? .96 : 1)
    const ratio = reset ? 1 : camera.position.length() / fitDistance
    fitDistance = distance
    controls.minDistance = distance * .31
    controls.maxDistance = distance * 2.8
    camera.position.copy(dir).multiplyScalar(distance * ratio)
    controls.update()
    render()
  }

  const size = new Vector2()
  function resize() {
    const { clientWidth: width, clientHeight: height } = host
    if (!width || !height || closed) return
    const ratio = Math.min(devicePixelRatio, 1.75, 2100 / width)
    // 최초 observe 통지는 보통 초기 레이아웃과 같다. 같은 크기로 버퍼를 다시 비우지 않는다.
    if (size.x === width && size.y === height && renderer.getPixelRatio() === ratio) return
    size.set(width, height)
    renderer.setDrawingBufferSize(width, height, ratio)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    finishTween()
    fit(false)
  }

  function finishTween() {
    if (!tween) return
    tween(Infinity)
    tween = null
  }

  function update(items: ViewItem[], state: ViewState) {
    if (!models || !room || closed) return
    const key = items.map(item => [item.type, item.design, item.count].join('/')).join('|')
    const change = config !== key
    const previous = selected
    const run = !!state.spin && showFanControl(state, items.some(item => item.type === 'GPU' && !!item.design))
    if (run !== spinning) {
      spinning = run
      fans?.setRunning(run)
      renderer.shadowMap.needsUpdate = true
      render()
    }
    if (!change && previous?.focus === state.focus && previous.mode === state.mode && previous.glass === state.glass) return
    finishTween()
    if (change || !current) {
      current?.root.removeFromParent()
      // 공통 부품은 뒤늦게 생성될 수 있다. 생성에 실패해도 다시 열 수 있도록 로딩 실패와 같은 경로로 정리한다.
      try {
        current = models.configure(items)
      } catch (error) {
        console.error('3D 부품을 준비할 수 없습니다.', error)
        onLost()
        return
      }
      room.configure(current.root, current.groups, items)
      finishes.apply(current.root)
      scene.add(current.root)
      current.root.traverse(child => {
        if (child instanceof Mesh && !child.material.transparent) {
          child.castShadow = true
          child.receiveShadow = true
        }
      })
      fans = fanMotion(current.root)
      fans.setRunning(spinning)
      config = key
    }
    selected = state
    current.setAccessories(state)
    renderer.shadowMap.needsUpdate = true
    if (!change && previous?.focus === state.focus && previous.mode === state.mode) {
      render()
      return
    }
    const move = !change && previous && !previous.focus && !state.focus && previous.mode !== state.mode && !reducedMotion.matches
    const before = camera.position.clone()
    const steps = current.groups.map(group => {
      const node = group.node
      const start = { position: node.position.clone(), quaternion: node.quaternion.clone() }
      const end = pose(group, state)
      node.visible = end.visible
      node.position.copy(end.position)
      node.quaternion.copy(end.quaternion)
      return { node, start, end }
    })
    const focus = state.focus ? current.groups.find(group => group.type === state.focus)?.node : undefined
    room.setAssembled(!state.focus && state.mode === 'assembled', focus)
    renderer.shadowMap.enabled = state.mode !== 'exploded' || !!state.focus
    // 같은 부품의 외형을 비교할 때는 사용자가 잡은 관찰 각도와 상대 배율을 유지한다.
    fit(!(change && state.focus && previous?.focus === state.focus))
    if (!move) return
    const travel = orbitBetween(before, camera.position)
    const destination = current
    destination.setAccessories({ ...state, mode: 'exploded' })
    room.setAssembled(false)
    renderer.shadowMap.enabled = false
    const startTime = performance.now()
    tween = time => {
      const t = Math.min(1, Math.max(0, (time - startTime) / 580))
      const s = t * t * (3 - 2 * t)
      steps.forEach(({ node, start, end }) => {
        node.position.lerpVectors(start.position, end.position, s)
        node.quaternion.slerpQuaternions(start.quaternion, end.quaternion, s)
      })
      travel(camera.position, s)
      camera.lookAt(0, 0, 0)
      if (t === 1) {
        destination.setAccessories(state)
        room?.setAssembled(state.mode === 'assembled')
        renderer.shadowMap.enabled = state.mode === 'assembled'
        renderer.shadowMap.needsUpdate = true
        controls.update()
      }
      return t < 1
    }
  }

  function command(key: string) {
    finishTween()
    switch (key) {
      case 'Home': fit(); break
      case '+': case '=': controls.dollyIn(.8); break
      case '-': controls.dollyOut(.8); break
      case 'ArrowLeft': controls.rotateLeft(.16); break
      case 'ArrowRight': controls.rotateLeft(-.16); break
      case 'ArrowUp': controls.rotateUp(.16); break
      case 'ArrowDown': controls.rotateUp(-.16); break
      default: return false
    }
    controls.update()
    return true
  }

  const ray = new Raycaster()
  const start = new Vector2()
  let pressed = false
  canvas.addEventListener('pointerdown', event => {
    pressed = event.button === 0 && event.isPrimary
    start.set(event.clientX, event.clientY)
  })
  canvas.addEventListener('pointermove', event => {
    if (Math.hypot(start.x - event.clientX, start.y - event.clientY) > 5) pressed = false
  })
  canvas.addEventListener('pointerup', event => {
    if (!pressed || !current || selected?.focus || event.button !== 0) return
    pressed = false
    const rect = canvas.getBoundingClientRect()
    ray.setFromCamera(new Vector2((event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2), camera)
    const meshes: Mesh[] = []
    for (const group of current.groups) group.node.traverseVisible(child => {
      if (child instanceof Mesh && !child.material.transparent) meshes.push(child)
    })
    let node: Object3D | null = ray.intersectObjects(meshes, false)[0]?.object
    while (node && node.parent !== current.root) {
      if (node.userData.part) return onPick(node.userData.part)
      node = node.parent
    }
    const group = current.groups.find(group => group.node === node)
    if (group) onPick(group.type)
  })
  canvas.addEventListener('keydown', event => {
    if (!event.ctrlKey && !event.metaKey && !event.altKey && command(event.key)) event.preventDefault()
  })
  canvas.addEventListener('webglcontextlost', () => {
    if (!closed && !signal.aborted) onLost()
  })
  controls.addEventListener('change', render)
  controls.addEventListener('start', finishTween)
  const observer = new ResizeObserver(resize)
  function dispose() {
    if (closed) return
    closed = true
    document.removeEventListener('visibilitychange', visibilityChange)
    observer.disconnect()
    cancelAnimationFrame(frame)
    controls.dispose()
    if (models) release(models.resources())
    room?.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    canvas.remove()
  }

  try {
    const asset = await new GLTFLoader().parseAsync(bytes, '')
    try {
      signal.throwIfAborted()
      models = createAssembly(asset.scene)
    } catch (error) {
      release([asset.scene])
      throw error
    }
    room = createStudio(scene, renderer)
    host.append(canvas)
    resize()
    observer.observe(host)
    return { update, command, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}
