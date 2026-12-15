import { Mesh, type Object3D } from 'three'

// 실제 RPM이 아닌 날개와 허브를 관찰할 수 있는 저속 시연. 정지와 탭 복귀 시 경과 시간을 버린다.
export function fanMotion(root: Object3D) {
  const blades: { node: Object3D; axis: 'x' | 'y' | 'z'; speed: number }[] = []
  const casters: Mesh[] = []
  root.traverse(node => {
    const axis = node.userData.fanAxis
    if (axis !== 'x' && axis !== 'y' && axis !== 'z') return
    blades.push({ node, axis, speed: axis === 'z' ? 4.6 : -5.8 })
    node.traverse(child => {
      if (child instanceof Mesh && child.castShadow) casters.push(child)
    })
  })
  let previous: number | null = null
  function tick(time: number) {
    const dt = previous === null ? 0 : Math.min(.05, Math.max(0, (time - previous) / 1000))
    previous = time
    for (const { node, axis, speed } of blades) node.rotation[axis] = (node.rotation[axis] + speed * dt) % (2 * Math.PI)
  }
  // 회전하는 날개에 멈춘 그림자가 남지 않도록, 시연 중에는 프레임의 그림자만 사용한다.
  function setRunning(running: boolean) {
    for (const mesh of casters) mesh.castShadow = !running
    previous = null
  }
  return { tick, setRunning, pause() { previous = null } }
}
