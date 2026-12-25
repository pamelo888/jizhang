import { t } from '../i18n/t'

/** 支持的货币，名称跟着界面语言。各算各的，不换算，也不相加。代码会存进账本，发布后不能改。 */
export const CURRENCIES = {
  MYR: { symbol: 'RM', get name() { return t('马币') }, get label() { return `RM ${t('马币')}` } },
  TWD: { symbol: 'NT$', get name() { return t('台币') }, get label() { return `NT$ ${t('台币')}` } },
  CNY: { symbol: '¥', get name() { return t('人民币') }, get label() { return `¥ ${t('人民币')}` } },
  SGD: { symbol: 'S$', get name() { return t('新币') }, get label() { return `S$ ${t('新币')}` } },
}

export type Currency = keyof typeof CURRENCIES

export const CURRENCY_CODES = Object.keys(CURRENCIES) as Currency[]

/** 去掉重复并排好：主要货币在前，其余固定顺序。 */
export function sortCurrencies(currencies: Iterable<Currency>, main: Currency): Currency[] {
  const set = new Set(currencies)
  return [main, ...CURRENCY_CODES.filter((c) => c !== main)].filter((c) => set.has(c))
}
