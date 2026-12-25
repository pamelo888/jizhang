/** 支持的货币。各算各的，不换算，也不相加。代码会存进账本，发布后不能改。 */
export const CURRENCIES = {
  MYR: { symbol: 'RM', name: '马币', label: 'RM 马币' },
  TWD: { symbol: 'NT$', name: '台币', label: 'NT$ 台币' },
  CNY: { symbol: '¥', name: '人民币', label: '¥ 人民币' },
  SGD: { symbol: 'S$', name: '新币', label: 'S$ 新币' },
} as const

export type Currency = keyof typeof CURRENCIES

export const CURRENCY_CODES = Object.keys(CURRENCIES) as Currency[]

/** 去掉重复并排好：主要货币在前，其余固定顺序。 */
export function sortCurrencies(currencies: Iterable<Currency>, main: Currency): Currency[] {
  const set = new Set(currencies)
  return [main, ...CURRENCY_CODES.filter((c) => c !== main)].filter((c) => set.has(c))
}
