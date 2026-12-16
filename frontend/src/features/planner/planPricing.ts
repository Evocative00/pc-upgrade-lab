const formatter = new Intl.NumberFormat('ko-KR')

export function won(amount: number) {
  return `₩${formatter.format(amount)}`
}
