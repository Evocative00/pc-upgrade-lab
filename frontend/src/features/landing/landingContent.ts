// 랜딩 문구. 서비스가 실제로 제공하는 검사와 가격 안내 범위를 설명한다.
const assetBase = '/pc-assembly/'

// 시작 화면의 미리받기와 랜딩 본문에 같은 모바일 경계를 적용한다.
export const compactLandingQuery = '(max-width: 640px)'

// 캔버스의 처음과 끝은 고해상도 정지 컷을 사용한다. 요청에 실패하면 기존 이미지로 대체한다.
type AssemblyStill = { image: string; hdImage?: string; endpoint?: 'intro' | 'finished'; alt: string }
export const assemblyStills: AssemblyStill[] = [
  { image: `${assetBase}desktop/pose-0239.webp`, hdImage: `${assetBase}intro-desktop-hd.webp`, endpoint: 'intro', alt: '부품별로 분해된 PC' },
  { image: `${assetBase}desktop/pose-0040.webp`, alt: '옆 패널이 열린 채 부품이 장착된 PC' },
  { image: `${assetBase}poster-desktop.webp`, hdImage: `${assetBase}finished-desktop-hd.webp`, endpoint: 'finished', alt: '조립이 끝난 PC' },
]

// 진행도 0–1/3, 1/3–2/3, 2/3–1을 정지 컷 1~3으로 나눈다.
export function assemblyStepAt(progress: number): number {
  const value = Number.isFinite(progress) ? progress : 0
  return value < 1 / 3 ? 0 : value < 2 / 3 ? 1 : 2
}

// 첫 화면 진행도는 조립 완료를 100으로 두고 120까지 간다. 100 이후는 전원 문구와 캐치프레이즈 구간이다.
export const heroEnd = 120

// Blender 장면에서 주요 부품이 자리를 잡는 순서로 표시한다. 실제 PC 조립 절차와는 구분한다.
export const assemblyChapters = [
  '메인보드', 'CPU · RAM · SSD', '쿨러 · 그래픽카드', '전원 케이블 · 팬', '케이스 패널',
]

export type HeroCopy = {
  percent: number
  chapter: number
  phase: 'intro' | 'progress' | 'power' | 'final'
}

// 사용자가 전환 경계에 멈추더라도 항상 한 문구만 보인다.
export function heroCopyAt(percent: number): HeroCopy {
  const value = Number.isFinite(percent) ? Math.min(heroEnd, Math.max(0, percent)) : 0
  return {
    percent: Math.min(100, Math.floor(value)),
    chapter: Math.min(assemblyChapters.length - 1, Math.floor(value / 20)),
    phase: value < 2 ? 'intro' : value < 103 ? 'progress' : value < 111 ? 'power' : 'final',
  }
}

export type VirtualBuildSlot = {
  slot: string
  part: string
  note: string
  status: 'checked' | 'needs-check' | 'outside-scope'
  action: '유지' | '교체' | '재검토'
}

export const virtualBuildSlots: VirtualBuildSlot[] = [
  { slot: 'CPU', part: '8코어 데스크톱 CPU', note: '메인보드 소켓과 일치', status: 'checked', action: '유지' },
  { slot: 'CPU 쿨러', part: '타워형 공랭 쿨러', note: '장착 높이는 별도 확인', status: 'outside-scope', action: '유지' },
  { slot: '메인보드', part: 'ATX 메인보드', note: 'RAM 규격과 일치', status: 'checked', action: '유지' },
  { slot: 'RAM', part: '32GB (16GB × 2)', note: '슬롯 4개 중 2개 사용', status: 'checked', action: '유지' },
  { slot: '그래픽카드', part: '3팬 · 길이 320mm', note: '케이스에 최대 340mm까지 장착 가능', status: 'checked', action: '교체' },
  { slot: '파워', part: '650W', note: '새 그래픽카드의 권장 용량 750W 미만', status: 'needs-check', action: '재검토' },
  { slot: 'SSD', part: '1TB NVMe', note: '저장장치 규격은 별도 확인', status: 'outside-scope', action: '유지' },
  { slot: '케이스', part: '미들타워 · 강화유리', note: 'ATX 메인보드 장착 규격 일치', status: 'checked', action: '유지' },
]

export const landingDetails = [
  { title: '내 PC 사양을 모르면 어떻게 하나요?', body: 'PC 구성하기에서 Windows 자동 인식을 선택하세요. CPU, 그래픽카드, 메모리, 메인보드와 저장장치를 불러옵니다. 인식되지 않은 부품은 직접 입력할 수 있습니다.' },
  { title: '메인보드는 그대로 쓸 수 있나요?', body: '현재 보드의 소켓과 메모리 규격에 맞는 부품부터 찾습니다. CPU 성능이 부족하고 같은 소켓으로 해결하기 어려우면 보드 교체 비용과 메모리 재사용 여부도 비교할 수 있습니다.' },
  { title: '표시된 비용은 어떻게 계산하나요?', body: 'PC 구성에서는 가격을 확인한 부품의 합계를, 업그레이드 추천에서는 새로 살 부품의 비용만 보여 줍니다. 비교용 가격이므로 실제 구매 금액과 다를 수 있습니다.' },
  { title: '로그인하지 않아도 진단할 수 있나요?', body: '부품 입력과 진단은 바로 시작할 수 있습니다. 구성을 다시 보려면 로그인한 뒤 내 PC에 저장을 눌러 주세요.' },
]

const providerNames: Record<string, string> = { google: 'Google', kakao: '카카오', naver: '네이버' }

export function providerLabel(provider: string): string {
  return `${providerNames[provider.toLowerCase()] ?? provider} 계정`
}

// 아바타에 넣을 이름 첫 글자. 이름이 비어 있으면 물음표.
export function nameInitial(name: string): string {
  return Array.from(name.trim())[0] ?? '?'
}

// 홈과 PC 화면에서 함께 쓰는 테마. 저장하지 못하면 다크로 시작한다.
export type LandingTheme = 'dark' | 'light'
const themeKey = 'pc-upgrade-lab.landing-theme'

export function readLandingTheme(): LandingTheme {
  try {
    return globalThis.localStorage?.getItem(themeKey) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

export function saveLandingTheme(theme: LandingTheme) {
  try {
    globalThis.localStorage?.setItem(themeKey, theme)
  } catch {
    // 저장하지 못해도 현재 화면의 테마는 바뀐다.
  }
}
