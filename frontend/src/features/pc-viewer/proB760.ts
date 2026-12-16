import { CircleGeometry, CylinderGeometry, RingGeometry } from 'three'
import type { BoardTools } from './boardModels.ts'
import { proB760Ports } from './proB760Ports.ts'

// MSI PRO B760M-P DDR4. 정면·사선 사진을 대조한 표시용 좌표(mm).
// https://www.msi.com/Motherboard/PRO-B760M-P-DDR4/Gallery
export function proB760Holes(t: BoardTools) {
  const [x, y] = t.mm(t.layout.socket)
  const mounting = [[33, 7], [164, 7], [236, 7], [10, 164], [164, 164], [236, 164], [10, 209], [164, 229]]
  for (const dx of [-39, 39]) for (const dy of [-39, 39]) mounting.push([x + dx, y + dy])
  return mounting
}

function socket(t: BoardTools) {
  const { box, bolt, palette: p } = t
  const [x, y] = t.mm(t.layout.socket)
  box(p.gray, x, y, 2.8, 51, 60, 3.9)
  box(p.slot, x, y, 5.65, 43, 51, 2)
  for (const side of [-1, 1]) {
    t.slab(p.steel, x + side * 23.4, y, 3.8, 55, 2.9, 9.1, .9)
    t.slab(p.steel, x, y + side * 31, 51, 10, 2.5, 8.3, 2.6)
    t.slab(p.dark, x, y + side * 31, 25, 5.4, 7.2, 8.8, 1.3)
    t.add(p.steel, new CylinderGeometry(1.43, 1.43, 19, 10).rotateZ(Math.PI / 2)
      .translate(x, -y - side * 31, 8.56))
    box(p.dark, x + 23.5 * side, y, 9.18, .58, 38, .18)
    for (const dx of [-8, 8]) {
      box(p.steel, x + dx, y + side * 34.3, 8.86, 4.6, 3.2, 1.5, dx * side * -.064)
    }
    for (const corner of [-1, 1]) {
      const sx = x + side * 18.6, sy = y + corner * 30
      t.disc(p.dark, sx, sy, 8.49, 3.6, .51, 16)
      t.add(p.steel, new RingGeometry(2.65, 3.37, 20).translate(sx, -sy, 8.82))
      bolt(sx, sy, 8.78)
    }
  }
  // LGA 고정 레버. 눌림판은 CPU 외곽과 맞닿고 레버 끝은 소켓 아래로 휘어진다.
  function bar(x1: number, y1: number, x2: number, y2: number) {
    const length = Math.hypot(x2 - x1, y2 - y1)
    t.add(p.steel, new CylinderGeometry(.97, .97, length + .84, 8)
      .rotateZ(Math.atan2(x2 - x1, y2 - y1)).translate(x + (x1 + x2) / 2, -y - (y1 + y2) / 2, 7.2))
  }
  bar(6, -36, 24, -36)
  bar(24, -36, 27.6, -31)
  bar(27.6, -31, 27.6, 39)
  bar(27.6, 39, 24, 45)
  bar(24, 45, 21, 45)
  bar(21, 45, 16, 40)
  box(p.steel, x + 26, y + 25, 8.4, 6.2, 2.4, 1.5)
  box(p.steel, x, y + 34, 9.2, 3.1, 6.8, 1.8)
  // 접촉면과 모서리 가이드. CPU를 올리면 가려진다.
  box(p.gold, x, y, 6.76, 36, 43, .2)
  for (let i = 0; i < 39; i++) box(p.dark, x - 17.1 + .9 * i, y, 6.9, .33, 43, .12)
  box(p.slot, x, y, 6.92, 10, 20, .14)
}

export function proB760Cap(t: BoardTools) {
  const { box, label, palette: p } = t
  const [x, y] = t.mm(t.layout.socket)
  t.slab(p.black, x, y, 41.5, 49.2, 7.1, 10.1, 1.3)
  box(p.black, x, y + 24.8, 9.2, 13.5, 4, 1.6)
  for (const side of [-1, 1]) {
    box(p.black, x + 19.6 * side, y, 10.29, .53, 46.1, .46)
    box(p.black, x, y + 22.95 * side, 10.29, 39.5, .53, .46)
  }
  label('LGA1700', x, y - 15, 10.12, 20, 3.9, Math.PI, '#64666a')
  label('REMOVE', x, y + 14, 10.12, 19, 3.8, Math.PI, '#626467')
  label('SOCKET COVER', x, y - 10, 10.12, 28, 2.5, Math.PI, '#55575b')
  label('LGA', x, y + 19, 10.12, 7, 2.7, Math.PI, '#575859')
  for (let i = 0; i < 6; i++) box(p.black, x, y - 6 + i * 2.4, 10.26, i % 3 ? 30 : 22, .61, .42)
}

function powerAndAudio(t: BoardTools) {
  const { box, disc, palette: p, label } = t
  // 단일 재질 단위로 병합하되 몸통과 금속 상판은 구분한다.
  function capacitor(x: number, y: number, audio = false) {
    t.add(audio ? p.gold : p.dark, new CylinderGeometry(3.22, 3.22, 7.7, 12, 1, true)
      .rotateX(Math.PI / 2).translate(x, -y, 4.65))
    t.add(p.steel, new CircleGeometry(3.18, 12).translate(x, -y, 8.5))
    if (!audio) {
      box(p.gray, x, y - 1.8, 8.56, 4.25, .83, .11)
      box(p.gray, x, y + .5, 8.56, 2.49, .36, .11)
    }
  }
  function phase(x: number, y: number, top: boolean) {
    const w = top ? 8.2 : 11.5, h = top ? 11.5 : 8.2
    t.slab(p.dark, x, y, w, h, .9, 6.9, .7)
    box(p.trim, x, y, 6.95, w - 1, h - 1, .31)
    for (const step of [-3.6, 3.6]) {
      const a = x + (top ? step : -11.6), b = y + (top ? -11 : step)
      for (const sign of [-1, 1]) for (let pin = -1; pin <= 1; pin++) {
        box(p.steel, a + sign * 2.95, b + pin * 1.68, 1.35, 1.33, .89, .84)
      }
      box(p.black, a, b, 1.93, 5.6, 5.9, 1.8)
    }
  }
  for (const x of [71.6, 86.7, 103]) phase(x, 26, true)
  for (const y of [55.8, 67.5, 79.2, 91.1, 107.3]) phase(76, y, false)
  for (let i = 0; i < 5; i++) capacitor(95.5 + i * 7.1, 37.4)
  for (let i = 0; i < 7; i++) capacitor(87.3, 56.3 + i * 7.4)
  for (const [x, y] of [[64, 6], [115, 6], [49, 52], [49, 68.2], [49, 82.5],
    [169, 76], [169, 86], [219, 35], [219, 67], [219, 75], [232, 110],
    [229, 149], [225, 170], [226, 187], [226, 194], [40, 174], [48, 174],
    [56, 174], [40, 213], [48, 213], [121, 239]]) capacitor(x, y)
  for (const [x, y] of [[5, 199], [12.4, 199], [5, 228.6], [5, 235.6]]) capacitor(x, y, true)
  // 소켓 왼쪽의 코인셀과 단자 클립.
  disc(p.black, 33, 66.9, 3.2, 11.4, 4.6, 32)
  disc(p.steel, 33, 66.9, 5.7, 10, 2.35, 32)
  t.add(p.gray, new RingGeometry(9, 9.4, 32).translate(33, -66.9, 6.91))
  box(p.steel, 33, 77, 6.1, 4, 2.8, 2.6)
  label('CR2032', 33.5, 66.5, 6.92, 10.6, 3.6, Math.PI / 2, '#66676b')
  label('+', 38.2, 66.5, 6.92, 3.1, 4, Math.PI / 2, '#535359')
}

function southBridge(t: BoardTools) {
  const { box, disc, label, palette: p } = t
  // B760 칩셋 방열판과 대각으로 마주 보는 고정 탭.
  box(p.sink, 189.3, 189, 2.83, 34, 36, 4)
  for (let i = 0; i < 13; i++) {
    box(p.sink, 173.6 + i * 2.62, 189, 7.38, 1.07, 35.9, 5.1)
  }
  for (const sign of [-1, 1]) {
    const x = 189.3 + 20.15 * sign, y = 189 - 13.1 * sign
    box(p.sink, x, y, 2.28, 7, 8, 2.9)
    disc(p.black, x, y, 4.5, 2.68, 3, 12)
  }
  // M2_2의 2242, 2260, 2280 고정점은 한 슬롯을 공유한다.
  box(p.gray, 139.2, 185.9, 3.8, 7.4, 21.5, 6)
  box(p.slot, 135.68, 185.9, 4.5, .72, 20.7, 1.6)
  for (let i = 0; i < 23; i++) box(p.gold, 135.3, 177.1 + i * .8, 4.5, .23, .28, .62)
  for (const x of [59.6, 79.5, 97.4]) {
    disc(p.steel, x, 185.9, 1.53, 3.1, 1.4)
    disc(p.dark, x, 185.9, 2.29, 1.41, .18)
  }
  for (const [x, y, size] of [[107.5, 204, 16], [17, 224, 8], [76.8, 224, 7], [134, 17, 8],
    [48, 190, 6], [39, 190, 6], [160, 191, 5], [229, 128, 4], [217, 49, 6], [219, 57, 6]]) {
    box(p.black, x, y, 1.82, size, size, 1.96)
  }
  if (!t.generic) label('NUVOTON', 107.5, 204, 2.84, 12, 3.2, 0, '#a5a6a5')
}

function headers(t: BoardTools) {
  const { box, palette: p } = t
  for (const [x, y, cols, rows] of [[151, 7, 4, 1], [219, 7, 4, 1], [19, 238, 5, 2],
    [37, 238, 4, 1], [49, 238, 4, 1], [64, 238, 5, 2], [93, 238, 13, 2],
    [133, 238, 5, 2], [148, 238, 5, 2], [178, 238, 4, 1], [195, 238, 5, 2]]) {
    box(p.black, x, y, 2.5, cols * 2.54 + 1, rows * 2.54 + .85, 3.3)
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      box(p.steel, x + (i - (cols - 1) / 2) * 2.54, y + (j - (rows - 1) / 2) * 2.54, 6.6, .66, .66, 5)
    }
  }
  // 세로 USB 3 헤더, 진단 표시등, 측면 2단 + 하단 2개 SATA.
  box(p.black, 236, 139, 5.8, 9.8, 22, 10)
  box(p.slot, 236, 139, 10.88, 8, 20, .28)
  for (let i = 0; i < 19; i++) box(p.steel, 234.9 + i % 2 * 2.2, 130 + Math.floor(i / 2) * 2, 11.15, .58, .58, .39)
  for (let i = 0; i < 4; i++) box(p.steel, 238, 15 + 2 * i, 1.43, 1.25, 1.55, 1.21)
  box(p.black, 236.2, 221.5, 7.5, 15, 15.3, 13.3)
  for (const z of [4.5, 10.6]) {
    box(p.slot, 243.65, 221.5, z, .21, 13.2, 4.7)
    box(p.gray, 243.71, 221.5, z, .19, 8.7, 1.15)
  }
  for (const x of [213, 231]) {
    box(p.black, x, 238.4, 6.3, 16.5, 8, 11)
    box(p.slot, x, 238.4, 11.86, 14.2, 6.2, .28)
    box(p.gray, x, 238.4, 12.03, 9.1, 1.35, .22)
  }
}

export function proB760Hardware(t: BoardTools) {
  proB760Ports(t)
  socket(t)
  powerAndAudio(t)
  southBridge(t)
  headers(t)
}

// 상단 M.2만 검은 가공 덮개가 달리며, SSD를 표시할 때는 이 그룹만 분리한다.
export function proB760Cover(t: BoardTools, x: number, y: number) {
  const { box, slab, bolt, palette: p } = t
  slab(p.sink, x, y, 89.4, 22.6, 7, 10, 1.2)
  for (const dx of [-33, -26, -18, 4, 12, 24, 32]) box(p.dark, x + dx, y, 10.39, 1.67, 22.3, .88)
  for (const dx of [-40.7, 40.7]) bolt(x + dx, y, 10.1)
}
