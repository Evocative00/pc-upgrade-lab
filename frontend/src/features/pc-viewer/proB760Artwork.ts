type Brush = CanvasRenderingContext2D

// PRO B760M-P DDR4 정면 사진의 기판 좌상단이 (0, 0) mm다. 부품의 높이는
// 보드 모델에서 만들고 아래에는 솔더마스크·인쇄·표면 실장 패드만 그린다.
// https://www.msi.com/Motherboard/PRO-B760M-P-DDR4/Gallery
const dimms = [182.5, 191.8, 201.1, 210.4]

function solderMask(ctx: Brush, back: boolean) {
  ctx.fillStyle = back ? '#1b1c1e' : '#191c21'
  ctx.fillRect(0, 0, 243.84, 243.84)
  ctx.lineJoin = 'round'
  // 짙은 사선 무늬는 좌상단 전원부에서 끊기고 확장 슬롯 아래에서 다시 시작한다.
  function stripes(x: number, y: number, dx: number, dy: number, count: number) {
    for (let i = 0; i < count; i++) {
      const shift = 7.7 * i
      ctx.beginPath()
      ctx.moveTo(x, y + shift)
      ctx.lineTo(x + dx, y + dy + shift)
      ctx.strokeStyle = '#303034'
      ctx.lineWidth = i === 1 ? 3.9 : 2.35
      ctx.stroke()
      ctx.strokeStyle = '#0c0c0f'
      ctx.lineWidth -= .38
      ctx.stroke()
    }
  }
  if (!back) {
    stripes(3, -6, 96, 65, 4)
    stripes(0, 93, 74, 54, 3)
    stripes(2, 202, 101, -131, 4)
    stripes(83, 157, 138, 93, 5)
    stripes(40, 180, 85, 65, 3)
    stripes(104, 246, 97, -125, 5)
    stripes(195, 221, 54, -70, 3)
  }

  // 신호선은 솔더마스크 아래에서 낮은 대비로만 드러난다.
  function traces(x: number, y: number, length: number, rise: number, count: number, vertical = false) {
    ctx.save()
    ctx.translate(x, y)
    if (vertical) ctx.rotate(Math.PI / 2)
    for (let i = 0; i < count; i++) {
      const lane = i * .63
      const kink = length * .34 + lane * Math.sign(rise) * .43
      ctx.beginPath()
      ctx.moveTo(0, lane)
      ctx.lineTo(kink, lane)
      ctx.lineTo(kink + Math.abs(rise), lane + rise)
      ctx.lineTo(length, lane + rise)
      ctx.lineWidth = i % 4 ? .19 : .26
      ctx.strokeStyle = i % 3 ? '#303136' : '#121316'
      ctx.stroke()
    }
    ctx.restore()
  }
  traces(114, 55, 81, -11, 23)
  traces(115, 69, 92, 5, 29)
  traces(115, 88, 82, 16, 24)
  traces(122, 97, 59, 17, 21, true)
  traces(112, 104, 58, -14, 17, true)
  traces(31, 107, 69, -20, 8)
  traces(35, 133, 64, -12, 6)
  traces(33, 177, 71, 10, 12)
  traces(100, 165, 104, 11, 14)
  traces(73, 210, 111, -19, 13)
  traces(100, 206, 115, 17, 8)
  traces(80, 197, 38, 10, 12, true)
  traces(226, 139, 92, 22, 16, true)
  if (back) {
    traces(12, 94, 109, 24, 17)
    traces(11, 117, 151, 29, 18)
    traces(57, 71, 96, -24, 11, true)
    traces(215, 27, 98, -10, 18, true)
    traces(164, 118, 121, 36, 14, true)
    traces(26, 223, 156, -17, 10)
    traces(122, 194, 89, -22, 12)
    return
  }
  // 독립된 오디오 영역과 소켓 주위의 가는 구리색 경계.
  ctx.strokeStyle = '#ad7235'
  ctx.lineWidth = .85
  ctx.beginPath()
  ctx.moveTo(7, 150)
  ctx.lineTo(7, 155)
  ctx.lineTo(9, 157)
  ctx.lineTo(9, 203)
  ctx.lineTo(31, 225)
  ctx.lineTo(31, 244)
  ctx.stroke()
  ctx.lineWidth = .26
  ctx.beginPath()
  ctx.moveTo(128, 45)
  ctx.lineTo(136, 37)
  ctx.lineTo(145, 37)
  ctx.lineTo(154, 28)
  ctx.lineTo(162, 28)
  ctx.lineTo(176, 14)
  ctx.moveTo(136, 118)
  ctx.lineTo(151, 133)
  ctx.lineTo(155, 133)
  ctx.lineTo(160, 138)
  ctx.lineTo(178, 138)
  ctx.stroke()
}

function surfaceMounts(ctx: Brush) {
  function via(x: number, y: number) {
    ctx.beginPath()
    ctx.arc(x, y, .34, 0, Math.PI * 2)
    ctx.fillStyle = '#0f1012'
    ctx.fill()
    ctx.strokeStyle = '#978d75'
    ctx.lineWidth = .17
    ctx.stroke()
  }
  // 칩 외곽의 은색 다리와 1번 핀 식별점. 3D 칩의 발자국과 같은 중심을 쓴다.
  for (const [x, y, size, pins] of [
    [107.5, 204, 16, 32], [17, 224, 8, 12], [76.8, 224, 7, 12], [134, 17, 8, 12],
    [48, 190, 6, 8], [39, 190, 6, 8], [160, 191, 5, 6], [229, 128, 4, 5], [217, 49, 6, 8], [219, 57, 6, 8],
  ]) {
    const r = size / 2
    ctx.save()
    ctx.translate(x, y)
    ctx.strokeStyle = '#bcbdba'
    ctx.lineWidth = .19
    ctx.strokeRect(-r - 1, -r - 1, size + 2, size + 2)
    ctx.fillStyle = '#e2e1df'
    ctx.fillRect(-r - 1, -r - 1, 1.8, 1.8)
    for (let side = 0; side < 4; side++) {
      ctx.rotate(Math.PI / 2)
      for (let i = 0; i < pins; i++) {
        const u = (i + .5 - pins / 2) * (size - .6) / pins
        ctx.fillStyle = '#898c8a'
        ctx.fillRect(u - .17, r - .22, .34, 1.44)
        ctx.fillStyle = '#dadcd9'
        ctx.fillRect(u - .15, r + .36, .3, .45)
      }
    }
    ctx.restore()
  }
  // 노출된 전원부의 작은 게이트 드라이버와 칩셋 주위의 보조 소자.
  for (const [x, y, angle] of [[19, 15], [57, 52], [57, 64], [57, 76], [57, 89],
    [57, 100], [157, 17], [223, 25], [224, 85], [18, 177, .785], [166, 180, .785],
    [230, 201], [199, 220], [89, 175], [37, 136], [30, 108]]) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle ?? 0)
    ctx.fillStyle = '#101013'
    ctx.fillRect(-2.2, -2.2, 5.1, 5.1)
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2)
      ctx.fillStyle = '#afb0ae'
      for (let j = -3; j <= 3; j++) ctx.fillRect(j * .57 - .13, 1.95, .26, .88)
    }
    ctx.fillStyle = '#303134'
    ctx.fillRect(-2.12, -2.12, 4.24, 4.24)
    ctx.fillStyle = '#7b7b7c'
    ctx.fillRect(-1.85, -1.85, .51, .51)
    ctx.restore()
  }
  // 전원부, 오디오 코덱, M.2 소켓과 하단 헤더 주변의 작은 수동 소자.
  // 행 단위로 간격을 달리해 실제 기판처럼 비어 있는 패드와 실장 패드를 섞는다.
  for (const [x, y, count, rows, vertical] of [
    [10, 7, 8, 3], [16, 18, 5, 2], [27, 23, 6, 2], [14, 38, 11, 2], [17, 51, 7, 2],
    [16, 59, 8, 2, 1], [36, 87, 7, 2], [30, 94, 8, 2, 1], [46, 115, 11, 4],
    [51, 34, 7, 2], [74, 36, 9, 1], [121, 7, 11, 3, 1], [139, 7, 9, 2, 1],
    [119, 25, 18, 2], [148, 14, 6, 2], [94, 67, 11, 1, 1], [49, 104, 7, 2],
    [29, 114, 10, 3, 1], [24, 127, 9, 2], [23, 139, 11, 2, 1], [73, 127, 11, 2],
    [118, 126, 13, 2], [142, 138, 7, 2], [162, 140, 7, 3], [218, 15, 10, 3],
    [229, 26, 9, 2, 1], [219, 72, 9, 3, 1], [220, 94, 13, 3, 1], [229, 114, 7, 2],
    [226, 128, 9, 2, 1], [21, 175, 5, 2], [31, 193, 12, 2, 1], [35, 184, 6, 2],
    [52, 191, 8, 1], [71, 191, 7, 3], [72, 169, 6, 2], [85, 172, 9, 2],
    [103, 182, 8, 2], [117, 171, 9, 2], [132, 176, 13, 2, 1], [147, 174, 7, 2],
    [154, 185, 7, 4], [85, 197, 6, 4], [119, 196, 9, 2, 1], [151, 204, 6, 3],
    [8, 214, 7, 1], [24, 215, 11, 1, 1], [14, 230, 10, 1], [35, 211, 5, 2],
    [38, 230, 8, 1], [58, 230, 7, 1], [83, 218, 6, 3], [95, 215, 7, 3],
    [107, 214, 7, 2], [130, 225, 7, 2], [146, 216, 10, 1], [156, 221, 8, 2],
    [181, 215, 7, 2], [204, 226, 8, 2], [215, 186, 8, 2, 1], [223, 206, 8, 2],
    [24, 12, 4, 3], [31, 40, 8, 1], [34, 159, 7, 2, 1], [17, 184, 5, 2, 1],
    [61, 34, 7, 1], [102, 4, 8, 1], [129, 3, 8, 2], [147, 23, 11, 1],
    [160, 62, 6, 1, 1], [93, 85, 12, 1, 1], [75, 115, 5, 2], [177, 71, 12, 1, 1],
    [218, 107, 8, 2], [221, 119, 5, 3], [225, 157, 8, 2], [227, 39, 4, 2],
    [65, 173, 4, 2], [99, 170, 9, 2], [113, 183, 4, 3], [124, 198, 5, 2],
    [145, 165, 4, 3], [172, 157, 6, 1], [187, 166, 8, 1], [209, 202, 6, 2],
    [33, 220, 5, 1], [83, 228, 8, 2], [101, 228, 6, 1], [148, 231, 6, 1],
    [163, 214, 7, 1], [192, 229, 5, 1], [178, 230, 9, 1],
  ]) {
    ctx.save()
    ctx.translate(x, y)
    if (vertical) ctx.rotate(Math.PI / 2)
    const scale = .54 + (x + y) % 5 * .1
    ctx.scale(scale, scale)
    for (let j = 0; j < rows; j++) for (let i = 0; i < count; i++) {
      const u = i * 1.24 + j % 2 * .48
      const v = j * 2.3
      const index = i + x + j * 7
      if (index % 9 === 1) {
        via(u + .43, v + .38)
        continue
      }
      ctx.fillStyle = '#101012'
      ctx.fillRect(u, v, 1.02, 2.05)
      ctx.fillStyle = index % 3 ? '#a0a29e' : '#747774'
      ctx.fillRect(u, v, .78, .54)
      ctx.fillRect(u, v + 1.24, .78, .54)
      if (index % 5) {
        ctx.fillStyle = index % 3 ? '#424346' : '#7e715f'
        ctx.fillRect(u + .06, v + .43, .66, .95)
        ctx.fillStyle = '#b9bab5'
        ctx.fillRect(u, v + .29, .74, .22)
      }
    }
    ctx.restore()
  }
  for (const x of dimms) {
    for (let i = 0; i < 63; i++) via(x - 3.5, 17.1 + i * 2.08)
  }
  for (const [y, count] of [[162.3, 41], [202.8, 10], [223.3, 10]]) {
    for (let i = 0; i < count; i++) via(45.1 + i * 2.03, y + 5.35)
  }
  for (const [x, y] of [[33, 7], [164, 7], [236, 7], [10, 164], [164, 164], [236, 164], [10, 209], [164, 229]]) {
    for (let i = 0; i < 8; i++) via(x + 4.3 * Math.cos(i * Math.PI / 4), y + 4.3 * Math.sin(i * Math.PI / 4))
  }
}

export function drawProB760(ctx: Brush, generic: boolean) {
  ctx.save()
  solderMask(ctx, false)
  surfaceMounts(ctx)
  // 접촉 음영을 기판에만 구워 작은 부품이 바닥에서 떠 보이지 않게 한다.
  ctx.fillStyle = '#05070838'
  for (const [x, y, w, h] of [[98, 45, 56, 74], [20, 56, 25, 23], [51, 132, 91, 23],
    [41, 157.5, 100, 10], [42, 198, 25, 10], [42, 218, 25, 10], [172, 171, 35, 36],
    [229, 52, 12, 53], [229, 127, 13, 24], [98, 195, 19, 19], [228, 213, 16, 17],
    [0, 2, 23, 30], [0, 34, 15, 18], [0, 56, 13, 15], [0, 74, 15, 31],
    [0, 110, 21, 17], [0, 129, 14, 12], [69, 51, 13, 60], [84, 52, 7, 54],
    ...dimms.map(slot => [slot - 3.5, 10, 7, 144])]) {
    for (const d of [.45, 1.3, 2.2]) ctx.fillRect(x - d, y - d * .6, w + d * 2, h + d * 2)
  }
  const white = '#e6e7e4'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  function text(value: string, x: number, y: number, width: number, size = 1.8, vertical = false, color = white) {
    ctx.save()
    ctx.translate(x, y)
    if (vertical) ctx.rotate(-Math.PI / 2)
    ctx.fillStyle = color
    ctx.font = `bold ${size}px Arial, sans-serif`
    ctx.fillText(value, 0, 0, width)
    ctx.restore()
  }
  if (!generic) {
    text('PRO B760M-P DDR4', 173.5, 116, 37.5, 4.05, true)
    text('CORE BOOST', 169, 39.5, 39, 4.9, true, '#090a0d')
    text('MEMORY BOOST', 173.5, 39.5, 41, 4.9, true, '#090a0d')
    text('MS-7E02', 91.5, 156, 14, 1.7)
    text('HDMI', 106, 122.2, 19, 5.2)
    text('EZ Debug LED', 240, 35, 25, 2.5, true)
    ctx.fillStyle = '#0a0a0d'
    ctx.font = 'italic 900 7px Arial, sans-serif'
    ctx.fillText('msi', 213, 219.5, 16)
  }
  // 흰색 선은 슬롯 가장자리와 커넥터의 핀 방향을 표시한다.
  ctx.strokeStyle = '#c2c5c6'
  ctx.lineWidth = .21
  for (const [x, y, w, h] of [[40.5, 2, 18.5, 11], [229.8, 51.6, 11.5, 54],
    [41.6, 157.4, 90, 9.8], [41.6, 198.2, 26, 9.2], [41.6, 218.7, 26, 9.2],
    [134.5, 174.4, 9, 23], [229.5, 126, 11, 25], [227.5, 211, 16, 20]]) {
    ctx.strokeRect(x, y, w, h)
  }
  for (const [i, slot] of dimms.entries()) {
    ctx.strokeRect(slot - 3.24, 9, 6.48, 144)
    text(['DIMMA1', 'DIMMA2', 'DIMMB1', 'DIMMB2'][i], slot, 6.5, 8.4, 1.55)
  }
  text('CPU_PWR1', 60.5, 1.6, 13)
  text('CPU_FAN1', 151.1, 1.6, 13)
  text('SYS_FAN1', 219.3, 1.6, 13)
  text('BAT1', 36, 54, 6)
  text('M2_1', 50, 131.2, 7)
  text('M2_2', 145.3, 175.3, 7)
  text('PCI_E1', 46.3, 156.5, 10)
  text('PCI_E2', 46.3, 197.2, 10)
  text('PCI_E3', 46.3, 217.7, 10)
  text('ATX_PWR1', 242.4, 85, 13, 1.8, true)
  text('JUSB3', 242.4, 144.7, 8, 1.8, true)
  text('SATA7_8', 241, 205.4, 10, 1.8, true)
  for (const [x, name] of [[19, 'JAUD1'], [37, 'JRGB1'], [49, 'SYS_FAN2'], [64, 'JCOM1'], [87, 'JLPT1'],
    [133, 'JUSB1'], [148, 'JUSB2'], [178, 'JCI1  JFP2'], [195, 'JFP1'], [213, 'SATA5'], [231, 'SATA6']] as const) {
    text(name, x, 242.3, 12, 1.62)
  }
  ctx.restore()
}

// 제조사 자료에서 PCB 뒷면은 확인할 수 없어 앞면의 관통 접합부 위치로 근사한다.
// 앞면과 동일한 좌표계를 사용하며 후면의 좌우 반전은 메시를 돌려 볼 때 일어난다.
export function drawProB760Back(ctx: Brush) {
  ctx.save()
  solderMask(ctx, true)
  function disc(x: number, y: number, r: number, color: string) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }
  function joint(x: number, y: number, r = .48) {
    disc(x, y, r + .2, '#0a0b0c')
    disc(x, y, r, '#808283')
    ctx.fillStyle = '#e0e0db'
    ctx.fillRect(x - .64 * r, y - .72 * r, r, r * .72)
  }
  // 소켓 고정판의 검은 절연 시트와 그 사이로 드러나는 작은 접촉점.
  ctx.fillStyle = '#0f1012'
  ctx.fillRect(99.3, 46.2, 52, 72)
  ctx.strokeStyle = '#333439'
  ctx.lineWidth = .65
  ctx.strokeRect(101.5, 48.4, 47.6, 67.6)
  for (const x of [106.7, 143.9]) for (const y of [52.2, 112.2]) {
    disc(x, y, 3.35, '#777a80')
    disc(x, y, 2.53, '#262729')
    disc(x, y, 1.54, '#090a0a')
  }
  for (const [x, y, cols, rows] of [[116, 70, 13, 16], [175, 177, 18, 16], [91, 194, 4, 11],
    [46, 88, 9, 5], [159, 51, 8, 9], [151, 137, 10, 6], [74, 42, 8, 4]]) {
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      if ((i * 2 + j) % 11 === 4) continue
      ctx.fillStyle = (i + j) % 5 ? '#565957' : '#353637'
      ctx.fillRect(x + i * 1.57, y + j * 1.57, .65, .65)
    }
  }
  // DIMM은 접점 두 열의 납땜 다리가 엇갈리고, PCIe 슬롯은 키 부분에서 끊긴다.
  for (const x of dimms) {
    for (const y of [12.8, 151.6]) disc(x, y, 1.42, '#08090a')
    for (const side of [-1, 1]) for (let i = 0; i < 144; i++) {
      joint(x + side * (i % 2 ? 2.25 : .78), 17.6 + i * .88 + (i >= 77 ? 2.9 : 0), .41)
    }
  }
  for (const [y, contacts] of [[162.3, 82], [202.94, 18], [223.26, 18]]) {
    for (const side of [-1, 1]) for (let i = 0; i < contacts; i++) {
      joint(43.8 + i + (i >= 11 ? 2 : 0), y + side * (i % 2 ? 2.35 : .9))
    }
  }
  // EPS, ATX, USB·SATA, 팬과 하단 핀 헤더, 후면 I/O 스택.
  for (const [x, y, cols, rows, pitch = 2.54, count = rows * cols] of [
    [49.7, 7.6, 4, 2, 4.2], [235.6, 78.5, 2, 12, 4.2], [236, 139, 2, 10, 2, 19],
    [233, 221.5, 2, 7, 1.6], [213, 238.4, 7, 1, 1.6], [231, 238.4, 7, 1, 1.6],
    [151, 7, 4, 1], [219, 7, 4, 1], [19, 238, 5, 2], [37, 238, 4, 1], [49, 238, 4, 1],
    [64, 238, 5, 2], [93, 238, 13, 2], [133, 238, 5, 2], [148, 238, 5, 2], [178, 238, 4, 1],
    [195, 238, 5, 2], [6, 17, 3, 5], [9, 43.6, 2, 10, 1.2], [9, 63.3, 2, 10, 1.2, 19],
    [9, 80.35, 3, 4], [11, 97.4, 4, 4], [13, 118.3, 4, 8, 1.9], [10, 134.9, 4, 3],
  ]) {
    for (let k = 0; k < count; k++) {
      const i = k % cols, j = Math.floor(k / cols)
      joint(x + (i - (cols - 1) / 2) * pitch, y + (j - (rows - 1) / 2) * pitch, Math.min(1.1, pitch * .32))
    }
  }
  // 전원부·오디오 커패시터의 두 다리와 방열판 고정점.
  for (const side of [-1.3, 1.3]) {
    for (let i = 0; i < 7; i++) joint(87.3 + side, 56.3 + i * 7.4, .76)
    for (let i = 0; i < 5; i++) joint(95.5 + i * 7.1, 37.4 + side, .76)
    for (const [x, y] of [[64, 6], [115, 6], [49, 52], [49, 68.2], [49, 82.5], [169, 76], [169, 86],
      [5, 199], [12.4, 199], [5, 228.6], [5, 235.6], [40, 174], [48, 174], [56, 174], [40, 213], [48, 213]]) {
      joint(x, y + side, .65)
    }
  }
  for (const [x, y] of [[55.7, 143.8], [137.1, 143.8], [59.6, 185.9], [79.5, 185.9],
    [97.4, 185.9], [169.15, 202.1], [209.45, 175.9]]) {
    disc(x, y, 2.22, '#848485')
    disc(x, y, 1.39, '#191a1c')
  }
  ctx.restore()
}
