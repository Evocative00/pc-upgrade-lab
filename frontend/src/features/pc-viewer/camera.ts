import { Box3, Spherical, Vector3, type PerspectiveCamera, type Object3D } from 'three'
import type { ViewState } from './viewerModel.ts'

// 각 그룹을 따로 투영해 좁은 창과 긴 그래픽카드에서도 처음에 가장자리가 잘리지 않도록 한다.
export function framing(camera: PerspectiveCamera, direction: Vector3, nodes: Object3D[]) {
  const right = new Vector3().crossVectors(camera.up, direction).normalize()
  const up = new Vector3().crossVectors(direction, right)
  const halfHeight = Math.tan(camera.fov * Math.PI / 360)
  const box = new Box3()
  const corner = new Vector3()
  let distance = 0
  for (const node of nodes) {
    const { min, max } = box.setFromObject(node)
    if (box.isEmpty()) continue
    for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
      corner.set(x, y, z)
      const half = Math.max(Math.abs(corner.dot(up)), Math.abs(corner.dot(right)) / camera.aspect)
      distance = Math.max(distance, corner.dot(direction) + half / (halfHeight * .88))
    }
  }
  return distance
}

export function viewDirection(state: ViewState) {
  if (state.focus === 'PSU') return new Vector3(-1, .74, -.84)
  if (state.focus === 'CPU' || state.focus === 'STORAGE') return new Vector3(-1, .22, .22)
  if (state.focus === 'GPU') return new Vector3(-1, .46, .32)
  if (state.focus === 'RAM') return new Vector3(-1, .65, .32)
  if (state.focus === 'MOTHERBOARD') return new Vector3(-1, .12, .24)
  if (!state.focus && state.mode === 'exploded') return new Vector3(-1, .12, .38)
  return new Vector3(-1, .34, .71)
}

// 뒷면에서 분해해도 카메라가 본체를 관통하지 않도록 반경과 각도를 따로 보간한다.
export function orbitBetween(from: Vector3, to: Vector3) {
  const start = new Spherical().setFromVector3(from)
  const end = new Spherical().setFromVector3(to)
  const delta = end.theta - start.theta
  const turn = Math.atan2(Math.sin(delta), Math.cos(delta))
  return (target: Vector3, t: number) => target.setFromSphericalCoords(
    start.radius + t * (end.radius - start.radius),
    start.phi + t * (end.phi - start.phi),
    start.theta + t * turn,
  )
}
