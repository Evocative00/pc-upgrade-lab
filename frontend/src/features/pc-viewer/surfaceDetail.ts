import {
  CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type Group,
} from 'three'

type Brush = CanvasRenderingContext2D

// 범용 방열판의 마킹만 새긴다. 제품명·식별 코드·기술 사양은 추정하지 않는다.
function processor(ctx: Brush) {
  ctx.fillStyle = '#292e31'
  ctx.font = 'bold 70px Arial, sans-serif'
  ctx.fillText('DESKTOP', 130, 339)
  ctx.font = 'bold 106px Arial, sans-serif'
  ctx.fillText('PROCESSOR', 124, 453, 764)
  ctx.fillRect(130, 494, 750, 4)
  ctx.font = '46px Consolas, monospace'
  ctx.fillText('CPU', 130, 571)
  ctx.font = '33px Consolas, monospace'
  ctx.fillText('INTEGRATED HEAT SPREADER', 130, 627)
  // 방향 표식과 짧은 정렬 눈금은 금속 평면 안쪽에 배치한다.
  ctx.beginPath()
  ctx.moveTo(56, 894)
  ctx.lineTo(56, 968)
  ctx.lineTo(130, 968)
  ctx.closePath()
  ctx.fill()
  for (let i = 0; i < 7; i++) ctx.fillRect(760 + 19 * i, 538, 6, i % 3 ? 19 : 32)
}

// GLB의 정면에서 오른쪽은 +Z, 위는 +Y. 소켓·슬롯·헤더의 실제 위치를 100배 좌표로 그린다.
function motherboard(ctx: Brush) {
  const sx = ctx.canvas.width / 328
  const sy = ctx.canvas.height / 326
  ctx.setTransform(sx, 0, 0, -sy, 169 * sx, 454 * sy)
  ctx.lineJoin = 'round'
  function silk(text: string, x: number, y: number, width: number, size = 4.2, vertical = false) {
    ctx.save()
    ctx.translate(x, y)
    if (vertical) ctx.rotate(Math.PI / 2)
    ctx.scale(1, -1)
    ctx.fillStyle = '#c0c6ba'
    ctx.font = `bold ${size}px Consolas, monospace`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 0, 0, width)
    ctx.restore()
  }

  // 연결부마다 꺾이는 신호선 다발과 도금 비아를 분리한다.
  function bus(x: number, y: number, length: number, rise: number, count: number, angle = 0) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.lineWidth = .36
    for (let i = 0; i < count; i++) {
      const lane = i * 1.12
      const bend = length * .32 - lane * Math.sign(rise) * .43
      const end = length - (i % 2) * 1.7
      ctx.strokeStyle = '#3a5144'
      ctx.beginPath()
      ctx.moveTo(0, lane)
      ctx.lineTo(bend, lane)
      ctx.lineTo(bend + Math.abs(rise), lane + rise)
      ctx.lineTo(end, lane + rise)
      ctx.stroke()
      ctx.strokeStyle = '#837451'
      ctx.beginPath()
      ctx.arc(end, lane + rise, .45, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()
  }
  bus(-6, 329, 71, -14, 18)
  bus(-6, 349, 71, 15, 18)
  bus(-6, 376, 71, 9, 12)
  bus(-64, 313, 85, -25, 13, -Math.PI / 2)
  bus(-32, 312, 85, -6, 13, -Math.PI / 2)
  bus(-128, 254, 76, -19, 8)
  bus(-132, 186, 62, -22, 7)
  bus(-94, 169, 194, -10, 6)
  bus(64, 270, 105, -20, 12, -Math.PI / 2)
  bus(53, 269, 80, -9, 8)
  bus(85, 244, 64, -10, 7)
  bus(106, 234, 49, -13, 6)
  bus(38, 206, 55, -14, 5)
  bus(-147, 203, 42, -22, 4, Math.PI / 2)

  ctx.lineWidth = .43
  ctx.strokeStyle = '#949d90'
  for (const [x, y, w, h] of [[-80, 218, 27, 25], [-128, 173, 23, 29], [96, 219, 24, 23], [39, 292, 17, 17]]) {
    ctx.strokeRect(x - w / 2, y - h / 2, w, h)
    ctx.fillStyle = '#c0c6ba'
    ctx.fillRect(x - w / 2, y + h / 2 + 1, 2, 2)
  }
  for (let i = 0; i < 4; i++) {
    const x = 70 + 23 * i
    ctx.strokeRect(x - 8, 269, 16, 163)
    silk(['DIMM_A1', 'DIMM_A2', 'DIMM_B1', 'DIMM_B2'][i], x, 439, 19)
  }
  silk('CPU_FAN', 45, 433, 22)
  silk('ATX_PWR', 151, 385, 34, 4.6, true)
  silk('M.2', -132, 247, 18, 5.2)
  silk('PCI_E1', -67, 215, 20)
  silk('PCI_E2', -95, 189, 19)
  silk('PCI_E3', -95, 150, 19)
  silk('AUDIO', -131, 197, 16)
  silk('F_AUDIO', -106, 135, 17)
  silk('F_USB', -37, 138, 15)
  silk('F_PANEL', 33, 135, 17)
  silk('SATA', 130, 241, 14)
  silk('SATA', 130, 216, 14)
}

export function addSurfaceDetail(asset: Group) {
  function print(name: string, size: number, width: number, height: number, x: number, draw: (ctx: Brush) => void) {
    const rig = asset.getObjectByName('RIG_' + name)
    if (!rig) return
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    draw(ctx)
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    map.anisotropy = 8
    const material = new MeshStandardMaterial({
      map, transparent: true, depthWrite: false, roughness: .76, metalness: .05,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    })
    material.name = name + ' surface printing'
    const decal = new Mesh(new PlaneGeometry(width, height), material)
    decal.name = name + '_MARKINGS'
    decal.rotation.y = -Math.PI / 2
    decal.position.x = x - rig.position.x
    decal.renderOrder = -1
    rig.add(decal)
  }
  print('CPU', 1024, .58, .58, .5166, processor)
  print('MOTHERBOARD', 2048, 3.28, 3.26, .7406, motherboard)
}
