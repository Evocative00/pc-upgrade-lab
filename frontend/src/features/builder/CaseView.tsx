import type { KeyboardEvent, ReactNode } from 'react'
import { chipLabel, slotInfo, type PickTarget, type RamModuleView, type SlotId } from './buildSlots.ts'
import { GPU_BOX, type GpuDiagram } from './gpuDiagram.ts'

type Box = { x: number; y: number; w: number; h: number }
// fadeKey가 바뀐 자리만 다시 그려지고 페이드가 걸린다.
export type SlotView = { name: string; fadeKey: string }
type Props = {
  slots: Partial<Record<SlotId, SlotView>>
  ramModules: RamModuleView[]
  gpu?: GpuDiagram
  active: PickTarget | null
  onPick: (slot: SlotId, index?: number) => void
}

// 두 테마에서 동일한 도면을 사용한다. 장착된 부품은 청회색 면과 실선으로 구분한다.
const COLOR = {
  base: '#101316',
  board: '#171c21',
  edge: '#49565f',
  trace: '#394751',
  heatsink: '#212930',
  fin: '#47535c',
  filled: '#233f4e',
  fan: '#152830',
  outline: '#85c8e8',
  text: '#f4f9fc',
  boardText: '#b9e5f9',
}

// sub는 자리 위에 작게 쓰는 규격 이름(예: PCIE X16)이다.
function EmptyBox({ x, y, w, h, text, vertical = false, sub }: Box & { text: string; vertical?: boolean; sub?: string }) {
  const cx = x + w / 2
  const cy = y + h / 2 + (sub ? 8 : 0)
  return <>
    <rect x={x} y={y} width={w} height={h} rx={3} className="case-slot__empty" />
    {sub && <text x={cx} y={cy - 20} className="case-slot__sub">{sub}</text>}
    <text x={cx} y={cy} className="case-slot__hint" transform={vertical ? `rotate(-90 ${cx} ${cy})` : undefined}>
      + {text}
    </text>
  </>
}

function FilledBox({ x, y, w, h, rx = 3 }: Box & { rx?: number }) {
  return <rect x={x} y={y} width={w} height={h} rx={rx} fill={COLOR.filled} stroke={COLOR.outline} />
}

function Fan({ x, y, radius }: { x: number; y: number; radius: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${radius / 27})`} pointerEvents="none">
      <circle r={27} fill={COLOR.fan} stroke={COLOR.outline} strokeWidth={1.5} />
      {Array.from({ length: 9 }, (_, index) => (
        <path key={index} d="M0 -6 Q-5 -11 -4 -23 Q2 -26 9 -22 Q3 -16 4 -6Z"
          transform={`rotate(${index * 40})`} fill="#598598" />
      ))}
      <circle r={6} fill={COLOR.filled} stroke={COLOR.outline} />
    </g>
  )
}

function Lines({ x, y, lines, size = 13, max = 22 }: { x: number; y: number; lines: string[]; size?: number; max?: number }) {
  const shown = lines.filter(Boolean)
  return (
    <text x={x} y={y - ((shown.length - 1) * size) / 2} fill={COLOR.text} textAnchor="middle" dominantBaseline="middle">
      {shown.map((line, index) => (
        <tspan key={index} x={x} dy={index === 0 ? 0 : size + 2} fontSize={index === 0 ? size : size - 2}
          fontWeight={index === 0 ? 700 : 500}>
          {line.length > max ? `${line.slice(0, max - 1)}…` : line}
        </tspan>
      ))}
    </text>
  )
}

// 자리 하나. 키보드(Enter·Space)로도 고를 수 있다.
function Slot({ id, label = slotInfo(id).label, part, active, onPick, empty, filled }: {
  id: SlotId
  label?: string
  part: SlotView | undefined
  active: boolean
  onPick: (slot: SlotId) => void
  empty: ReactNode
  filled: (part: SlotView) => ReactNode
}) {
  function handleKey(event: KeyboardEvent<SVGGElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onPick(id)
    }
  }
  return (
    <g role="button" tabIndex={0} className={`case-slot${active ? ' case-slot--active' : ''}`}
      aria-label={part ? `${label}: ${part.name} (변경)` : `${label} 추가`}
      aria-haspopup="dialog" aria-expanded={active} onClick={() => onPick(id)} onKeyDown={handleKey}>
      <g key={part?.fadeKey ?? 'empty'} className={part ? 'case-slot__fade' : undefined}>
        {part ? filled(part) : empty}
      </g>
    </g>
  )
}

function GraphicsCard({ name, gpu }: { name: string; gpu?: GpuDiagram }) {
  const width = gpu?.width ?? GPU_BOX.w
  return <g transform={`translate(${GPU_BOX.x} ${GPU_BOX.y})`}>
    <FilledBox x={0} y={0} w={width} h={GPU_BOX.h} rx={8} />
    {gpu ? <>
      <path d={`M12 36 H${width - 12}`} stroke={COLOR.fan} strokeWidth={46} strokeDasharray="2 3" />
      {gpu.fanCenters.map(cx => <Fan key={cx} x={cx} y={36} radius={gpu.radius} />)}
    </> : <>
      <path d="M28 36 H116 M188 36 H276" stroke={COLOR.fan} strokeWidth={32} strokeDasharray="3 4" />
      <text x={width / 2} y={36} className="case-slot__sub">GPU</text>
    </>}
    <Lines x={width / 2} y={81} lines={[name]} size={12} max={Math.floor((width - 12) / 12)} />
  </g>
}

// 쉬라우드 칸: 파워(작게) | 저장장치 1 | 저장장치 2. 그림 비율은 원래 그림(360×518)과 같다.
const PSU_BOX = { x: 84, y: 468, w: 96, h: 88 }
const STORAGE_BOXES = { SSD: { x: 192, y: 468, w: 96, h: 88 }, HDD: { x: 300, y: 468, w: 96, h: 88 } } as const

export function CaseView({ slots, ramModules, gpu, active, onPick }: Props) {
  const slot = (id: SlotId) => ({ id, part: slots[id], active: active?.slot === id, onPick })
  const activeRam = active?.slot === 'RAM'
    ? active.diagramIndex ?? ramModules.findIndex(module => module.draftKey === active.draftKey) : -1

  return (
    <svg viewBox="60 64 360 518" className="case-view" role="group" aria-label="PC 구성 그림. 자리를 누르면 해당 부품을 고릅니다.">
      {/* 기판·쉬라우드 사이 모서리 틈을 메우는 바탕. 케이스 외곽 여백은 그리지 않는다. */}
      <rect x={68} y={72} width={344} height={502} rx={12} fill={COLOR.base} pointerEvents="none" />

      {/* 메인보드 기판. 기판을 누르면 메인보드를 고른다. */}
      <Slot {...slot('MOTHERBOARD')}
        empty={<>
          <rect x={68} y={72} width={344} height={378} rx={6} fill={COLOR.board} stroke={COLOR.edge} />
          <text x={240} y={428} className="case-slot__hint">+ 메인보드</text>
        </>}
        filled={(part) => <>
          <rect x={68} y={72} width={344} height={378} rx={6} fill={COLOR.board} stroke={COLOR.outline} strokeWidth={2} />
          <text x={240} y={432} textAnchor="middle" dominantBaseline="middle" fill={COLOR.boardText} fontSize={12} fontWeight={700}>
            {part.name.length > 30 ? `${part.name.slice(0, 29)}…` : part.name}
          </text>
        </>} />

      {/* 회로선·방열판 장식 (누를 수 없음) */}
      <g pointerEvents="none" stroke={COLOR.trace} strokeWidth={1.5} fill="none">
        {[0, 5, 10, 15].map(offset => (
          <path key={offset} transform={`translate(0 ${offset})`} d="M88 135 H140 l16 16 H188 M128 196 H153 l18 18 H188 M204 244 v8 l17 17 h50 l11 11 H392 M292 186 H326" />
        ))}
        <path d="M90 405 H390 M99 428 H168 M312 428 H381 M326 100 H394" />
      </g>
      <g pointerEvents="none" fill={COLOR.base} stroke={COLOR.fin} strokeWidth={2}>
        {[[78, 82], [402, 82], [78, 440], [402, 440], [78, 287], [402, 287]].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={3.5} />
        ))}
      </g>
      <g pointerEvents="none" fill={COLOR.heatsink}>
        <rect x={88} y={84} width={50} height={40} rx={4} />
        {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={92 + i * 9} y={88} width={5} height={32} rx={1} fill={COLOR.fin} />)}
        <rect x={88} y={182} width={40} height={56} rx={4} />
        {/* 저장장치 자리가 쉬라우드로 옮겨 가 비는 곳은 칩셋 방열판으로 채운다. */}
        <rect x={96} y={250} width={92} height={28} rx={4} />
        <path d="M102 264 H182 M94 210 H122" stroke={COLOR.fin} strokeDasharray="3 3" strokeWidth={18} />
        {[326, 362].map(x => <path key={x} d={`M${x + 5} 110 h18 m-18 152 h18`} stroke={COLOR.fin} strokeWidth={6} />)}
      </g>

      {/* 쉬라우드(파워·저장장치 덮개) 구역 */}
      <rect x={68} y={450} width={344} height={124} rx={12} fill={COLOR.base} pointerEvents="none" />
      <line x1={68} y1={452} x2={412} y2={452} stroke={COLOR.edge} strokeWidth={1.5} pointerEvents="none" />

      <Slot {...slot('COOLER')}
        empty={<EmptyBox x={164} y={86} w={148} h={36} text="쿨러" />}
        filled={(part) => <>
          <FilledBox x={164} y={86} w={148} h={36} />
          <Lines x={238} y={104} lines={[part.name]} size={12} max={20} />
        </>} />

      {/* CPU 소켓 테두리는 항상 보이고, 칩 자리만 바뀐다. */}
      <rect x={188} y={134} width={104} height={104} rx={8} fill="none" stroke={COLOR.edge} strokeWidth={1.5} pointerEvents="none" />
      <path d="M198 137 h84 M198 235 h84 M191 144 v84 M289 144 v84" stroke={COLOR.fin}
        strokeWidth={3} strokeDasharray="2 2" pointerEvents="none" />
      <Slot {...slot('CPU')}
        empty={<EmptyBox x={194} y={140} w={92} h={92} text="CPU" sub="SOCKET" />}
        filled={(part) => <>
          <FilledBox x={200} y={146} w={80} h={80} rx={4} />
          <Lines x={240} y={186} lines={chipLabel(part.name)} size={13} max={11} />
        </>} />

      {[326, 362].map((x, index) => {
        const module = ramModules[index]
        const label = `RAM ${index + 1}`
        const part = module && {
          name: [module.name, ...module.label, module.quantity > 1 && `같은 항목 ${module.quantity}개`].filter(Boolean).join(' '),
          fadeKey: `${module.key}:${module.name}`,
        }
        return <Slot key={x} id="RAM" label={label} part={part}
          active={activeRam === index}
          onPick={() => onPick('RAM', index)}
          empty={<EmptyBox x={x} y={116} w={28} h={140} text={label} vertical />}
          filled={() => <>
            <FilledBox x={x} y={116} w={28} h={140} />
            <text x={x + 14} y={186} fill={COLOR.text} textAnchor="middle" dominantBaseline="middle"
              transform={`rotate(-90 ${x + 14} 186)`} fontSize={12}>
              <tspan fontWeight={700}>{module.label[0]}</tspan> {module.label[1]}
            </text>
          </>} />
      })}

      <Slot {...slot('GPU')} label={gpu ? `그래픽카드 · 팬 ${gpu.fanCenters.length}개` : undefined}
        empty={<EmptyBox {...GPU_BOX} text="그래픽카드" sub="PCIE X16" />}
        filled={part => <GraphicsCard name={part.name} gpu={gpu} />} />

      <Slot {...slot('PSU')}
        empty={<EmptyBox {...PSU_BOX} text="파워" />}
        filled={(part) => <>
          <FilledBox {...PSU_BOX} />
          <Fan x={132} y={494} radius={18} />
          <Lines x={132} y={534} lines={[part.name]} size={10} max={14} />
        </>} />

      {(['SSD', 'HDD'] as const).map((id) => {
        const box = STORAGE_BOXES[id]
        return <Slot key={id} {...slot(id)}
          empty={<EmptyBox {...box} text={slotInfo(id).label} />}
          filled={(part) => <>
            <FilledBox {...box} />
            <Lines x={box.x + box.w / 2} y={box.y + box.h / 2} lines={chipLabel(part.name)} size={11} max={13} />
          </>} />
      })}
    </svg>
  )
}
