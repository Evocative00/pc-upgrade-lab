import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Box3, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { installCooling } from '../src/features/pc-viewer/cooling.ts'

const bytes = readFileSync(new URL('../public/pc-viewer/assembly-v1.glb', import.meta.url))
const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')
const asset = scene.clone()
installCooling(asset)
asset.updateMatrixWorld()

function rotors(root: Object3D) {
  const result: Mesh[] = []
  root.traverse(node => {
    if (node.userData.fanAxis === 'z' && node instanceof Mesh) result.push(node)
  })
  return result
}

function bounds(name: string) {
  return new Box3().setFromObject(asset.getObjectByName(name)!, true)
}

test('냉각 장치의 GLB 피벗을 보존하고 타워 베이스를 CPU에 맞춘다', () => {
  for (const rig of scene.children) {
    assert.deepEqual(asset.getObjectByName(rig.name)!.position, rig.position)
  }
  const cpu = bounds('RIG_CPU')
  const pipes = bounds('Nickel heatpipes')
  const fins = bounds('Aluminium fins')
  const fan = bounds('RIG_CPU_COOLER_FAN')
  assert.ok(Math.abs(cpu.min.x - pipes.max.x) < .0001)
  assert.ok(bounds('Satin tower cap').max.x <= fins.min.x + .002)
  assert.ok(pipes.min.x - bounds('RIG_GLASS').max.x > .18)
  assert.ok(fan.max.z > fins.max.z && fan.max.z < bounds('RIG_RAM_1').min.z)
  assert.ok(Math.abs(fan.max.x - fan.min.x - 1.2) < .02)
  assert.ok(Math.abs(fan.getCenter(new Vector3()).y - cpu.getCenter(new Vector3()).y) < .001)
})

test('전면 세 곳·후면·쿨러에서 날개만 개별적으로 회전하고, 프레임과 지지대는 고정된다', () => {
  const copy = asset.clone()
  copy.updateMatrixWorld()
  const expected = [
    [0, 1.75], [0, 2.9], [0, 4.05], [.16, 3.7], [-.285, 3.53],
  ]
  const blades = rotors(copy)
  assert.equal(blades.length, expected.length)
  const centers = blades.map(mesh => mesh.getWorldPosition(new Vector3()))
  for (const [x, y] of expected) {
    assert.ok(centers.some(p => Math.hypot(p.x - x, p.y - y) < .0001))
  }
  const stationary = copy.getObjectByName('Fan housing')!
  const before = stationary.matrixWorld.clone()
  for (const mesh of blades) {
    assert.ok(!Array.isArray(mesh.material))
    assert.equal(mesh.material.name, 'Dark swept fan blades')
    assert.equal(mesh.children.length, 0)
    mesh.rotation.z += Math.PI / 3
  }
  copy.updateMatrixWorld()
  assert.deepEqual(stationary.matrixWorld, before)
  assert.deepEqual(blades.map(mesh => mesh.getWorldPosition(new Vector3())), centers)
  assert.ok(rotors(asset).every(mesh => mesh.rotation.z === 0))
})

test('재설치와 복제 시 기하와 재질을 재사용하며 원본 GLB에는 변형이 없다', () => {
  function resources(root: Object3D) {
    const ids: string[] = []
    root.traverse(node => {
      if (!(node instanceof Mesh)) return
      assert.ok(node.material instanceof MeshStandardMaterial && node.material.name)
      ids.push(node.geometry.uuid, node.material.uuid)
    })
    return ids
  }
  const ids = resources(asset)
  installCooling(asset)
  assert.deepEqual(resources(asset), ids)
  assert.deepEqual(resources(asset.clone()), ids)
  assert.equal(rotors(scene).length, 0)
  assert.equal(scene.getObjectByName('Single tower'), undefined)
})
