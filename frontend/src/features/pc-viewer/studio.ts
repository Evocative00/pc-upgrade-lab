import {
  Box3, Color, DirectionalLight, HemisphereLight, Mesh, PlaneGeometry,
  PMREMGenerator, PointLight, Scene, ShaderMaterial,
} from 'three'
import type { Group, Object3D, WebGLRenderer } from 'three'
import { interiorOcclusion } from './interiorOcclusion.ts'
import { contactShadows } from './contactShadows.ts'
import { caseDimensions } from './caseModels.ts'
import type { CaseKey } from './catalogDesigns.ts'
import type { PartGroup } from './assembly.ts'
import type { ViewItem } from './viewerModel.ts'

// 금속 표면에 반사될 면광원만 환경 맵에 굽는다. 별도의 HDR 이미지 다운로드는 없다.
function softboxes(renderer: WebGLRenderer) {
  const studio = new Scene()
  studio.background = new Color(.028, .032, .041)
  const panel = new PlaneGeometry()
  const sources: ShaderMaterial[] = []
  function softbox(x: number, y: number, z: number, w: number, h: number, color: number, radiance: number) {
    // 반사되는 면광원의 밝기를 가장자리에서 낮춰 금속에 흰 사각형이 찍히지 않게 한다.
    const material = new ShaderMaterial({
      toneMapped: false, uniforms: { radiance: { value: new Color(color).multiplyScalar(radiance) } },
      vertexShader: `varying vec2 st;
        void main(){
          st = uv * 2. - 1.;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: `varying vec2 st;
        uniform vec3 radiance;
        void main(){
          vec2 fade = 1. - smoothstep(vec2(.62,.44),vec2(1.),abs(st));
          gl_FragColor = vec4(radiance * (.08 + .92 * fade.x * fade.y) * (1. + .28 * st.y),1.);
        }`,
    })
    sources.push(material)
    const light = new Mesh(panel, material)
    light.position.set(x, y, z)
    light.scale.set(w, h, 1)
    light.lookAt(0, 0, 0)
    studio.add(light)
  }
  softbox(-4, 3.3, 1.7, 5.8, 3, 0xfff3df, 10)
  softbox(-1, 5, -3, 6.5, 1.2, 0xeaf3ff, 15)
  softbox(-4, .7, -4.5, .9, 7, 0xe1efff, 12)
  // 기본 측면에서 방열판과 니켈 파이프를 스치는 좁은 세로 반사띠.
  softbox(-4, -1.1, -1.25, .72, 5.4, 0xfff9ef, 5.2)
  softbox(3, 2, -4, 2.4, 6.2, 0xc2daff, 11)
  softbox(3, .6, 4, 1.2, 7, 0xdceaff, 8)
  softbox(-3, -3, 4, 6, 2, 0xffedd5, 1.8)
  const generator = new PMREMGenerator(renderer)
  try {
    return generator.fromScene(studio, .012, .1, 30, { size: 128 })
  } finally {
    generator.dispose()
    panel.dispose()
    sources.forEach(material => material.dispose())
  }
}

// 본체 하부의 넓은 반그림자와 네 고무발이 실제 바닥에 접하는 영역을 분리한다.
function floorShadow() {
  const shadow = new Mesh(new PlaneGeometry(9, 10), new ShaderMaterial({
    depthWrite: false, transparent: true,
    uniforms: { footX: { value: .82 }, footZ: { value: 1.62 } },
    vertexShader: `varying vec2 p;
      void main(){p = position.xy;gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);}`,
    fragmentShader: `varying vec2 p;
      uniform float footX;
      uniform float footZ;
      float rect(vec2 d,vec2 extent,float feather) {
        vec2 r = max(abs(d)-extent,0.) / feather;
        return exp(-dot(r,r));
      }
      void main(){
        float contact = rect(abs(p)-vec2(footX,footZ), vec2(.13,.19),.075);
        float base = rect(p,vec2(.77,1.77),.40);
        float penumbra = rect(p-vec2(.36,.17),vec2(.8,1.75),1.17);
        float a = 1.-(1.-.93*contact)*(1.-.76*base)*(1.-.62*penumbra);
        gl_FragColor = vec4(.001,.006,.012,a);
      }`,
  }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = -2.462
  return shadow
}

// 정사영 그림자 맵의 해상도는 그대로 두고, 단독 보기에서 빈 공간에 쓰이던 픽셀을
// 작은 방열핀과 체결부에 쓴다. 조작 중에는 광원과 부품이 함께 정지해 있다.
export function shadowExtent(focus?: Object3D) {
  if (!focus) return 3.7
  const { min, max } = new Box3().setFromObject(focus)
  return Math.min(3.7, Math.max(.29, .52 * min.distanceTo(max)))
}

export function createStudio(scene: Scene, renderer: WebGLRenderer) {
  const reflection = softboxes(renderer)
  scene.environment = reflection.texture
  const key = new DirectionalLight(0xfff1dd, 3.6)
  key.position.set(-6, 3.7, 2.6)
  key.castShadow = true
  key.shadow.mapSize.setScalar(Math.min(renderer.capabilities.maxTextureSize, 2048))
  key.shadow.radius = 3.4
  const rim = new DirectionalLight(0xc9dfff, 1.6)
  rim.position.set(2, 2.3, -5)
  const fill = new DirectionalLight(0xe9f3ff, .72)
  fill.position.set(-1.2, .35, 5)
  // 조립 중에만 상단 프레임에서 퍼지는 반사광을 근사한다.
  const bounce = new PointLight(0x9edcff, 0, 4.5, 2)
  bounce.position.set(-.88, 1.86, .69)
  const base = floorShadow()
  const contacts = contactShadows()
  const occlusion = interiorOcclusion()
  let hasCaseLED = true
  scene.add(key, rim, fill, bounce, new HemisphereLight(0xeaf6ff, 0xb4a89a, .23), base, contacts.root)
  function setAssembled(assembled: boolean, focus?: Object3D) {
    const extent = shadowExtent(focus)
    const distance = key.position.length()
    Object.assign(key.shadow.camera, {
      left: -extent, right: extent, top: extent, bottom: -extent,
      near: distance - extent, far: distance + extent,
    })
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.normalBias = .0024 * extent / 3.7
    key.shadow.bias = -.00015
    base.visible = assembled
    contacts.root.visible = assembled
    occlusion.setAssembled(assembled)
    bounce.intensity = assembled ? hasCaseLED ? 1.45 : .68 : 0
    key.intensity = assembled ? 3.6 : 2.68
    rim.intensity = assembled ? .84 : 1.65
    fill.intensity = assembled ? .46 : .85
    scene.environmentIntensity = assembled ? .57 : .70
  }
  return {
    setAssembled,
    configure(root: Group, groups: PartGroup[], items: ViewItem[]) {
      const chassis = items.find(item => item.type === 'CASE')?.design as CaseKey | undefined
      const shell = chassis && caseDimensions[chassis]
      hasCaseLED = !shell
      contacts.configure(groups, chassis)
      occlusion.configure(groups, chassis)
      occlusion.apply(root)
      base.position.y = shell ? -shell.height / 200 - .002 : -2.462
      base.scale.set(shell ? shell.width / 230 : 1, shell ? shell.depth / 435 : 1, 1)
      const feet = base.material.uniforms
      feet.footX.value = shell ? (shell.width / 2 - 25) / (100 * base.scale.x) : .82
      feet.footZ.value = shell ? (shell.depth / 2 - (chassis === 'nr200' ? 39 : 48)) / (100 * base.scale.y) : 1.62
      bounce.color.setHex(shell ? 0xfff4e4 : 0x9edcff)
      bounce.position.set(-.88, shell ? shell.height / 245 : 1.86, .69)
    },
    dispose() {
      scene.environment = null
      key.shadow.dispose()
      reflection.dispose()
      base.geometry.dispose()
      base.material.dispose()
      contacts.dispose()
    },
  }
}
