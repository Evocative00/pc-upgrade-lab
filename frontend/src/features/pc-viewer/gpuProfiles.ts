// 제품 길이, 폭, 두께는 제조사 공표값(mm). 보조전원 위치는 제품 사진에서 끝단까지의 거리로 근사한다.
// 이 표는 미리보기와 렌더러가 공유한다. 장착 가능 여부는 카탈로그 제원으로 별도 판정한다.
export const gpuProfiles = {
  ventus: { length: 197, width: 120, height: 41, powerInset: 51, powerCount: 1, fans: 2, hdmi: 1 },
  pulse: { length: 240, width: 111.25, height: 46.08, powerInset: 67, powerCount: 1, fans: 2, hdmi: 2 },
  ventus1660: { length: 204, width: 128, height: 42, powerInset: 33, powerCount: 1, fans: 2, hdmi: 1 },
  ventus3080: { length: 305, width: 120, height: 57, powerInset: 58, powerCount: 2, fans: 3, hdmi: 1 },
  challengerB580: { length: 249, width: 132, height: 41, powerInset: 43, powerCount: 1, fans: 2, hdmi: 1 },
  challengerA580: { length: 271, width: 132, height: 48, powerInset: 51, powerCount: 2, fans: 2, hdmi: 1 },
  pulse7900: { length: 313, width: 133.75, height: 52.67, powerInset: 45, powerCount: 2, fans: 3, hdmi: 2 },
  pulse9070: { length: 280, width: 120.25, height: 51.5, powerInset: 62, powerCount: 2, fans: 2, hdmi: 2 },
  pulse7600: { length: 240, width: 107.1, height: 44.07, powerInset: 32, powerCount: 1, fans: 2, hdmi: 1 },
} as const

export type GpuKey = keyof typeof gpuProfiles

export function isGpuKey(key: string | undefined): key is GpuKey {
  return key !== undefined && Object.hasOwn(gpuProfiles, key)
}

const outputs = {
  VENTUS: ['DP', 'HDMI', 'DP', 'DP'],
  PULSE: ['HDMI', 'HDMI', 'DP'],
  DUAL_HDMI: ['HDMI', 'HDMI', 'DP', 'DP'],
  GPU: [],
} as const

export function gpuPanel(key?: string) {
  if (!isGpuKey(key)) return 'GPU'
  if (key === 'pulse') return 'PULSE'
  return gpuProfiles[key].hdmi === 2 ? 'DUAL_HDMI' : 'VENTUS'
}

export function gpuPorts(key: GpuKey): readonly string[] {
  return outputs[gpuPanel(key)]
}

export const rearOutputs = Object.entries(outputs)
