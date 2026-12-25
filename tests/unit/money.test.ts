import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { formatMoney, formatSen, MAX_AMOUNT_SEN, parseAmount, parseBalance } from '../../src/domain/money'

const ok = (sen: number) => ({ ok: true, sen })
const fail = (error: string) => ({ ok: false, error })

describe('parseAmount', () => {
  it.each([
    ['12.5', 1250],
    ['12.50', 1250],
    ['1.15', 115],
    ['0.01', 1],
    ['100', 10000],
    ['007', 700],
    ['.5', 50],
    ['12.', 1200],
    [' 12.50 ', 1250],
    ['9999999.99', 999_999_999],
  ])('%s → %i 仙', (text, sen) => expect(parseAmount(text)).toEqual(ok(sen)))

  it.each([
    ['0.1+0.2', 30],
    ['12.50+3', 1550],
    ['12.50 + 3 - 0.5', 1500],
    ['10−4', 600],
    ['3-5+10', 800],
  ])('算式 %s → %i 仙', (text, sen) => expect(parseAmount(text)).toEqual(ok(sen)))

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['12.345', 'tooManyDecimals'],
    ['1+0.001', 'tooManyDecimals'],
    ['12.50+', 'incomplete'],
    ['5-', 'incomplete'],
    ['0', 'notPositive'],
    ['5-5', 'notPositive'],
    ['3-5', 'notPositive'],
    ['10000000', 'tooLarge'],
    ['9999999.99+0.01', 'tooLarge'],
    ['99999999999999999999', 'tooLarge'],
    ['abc', 'invalid'],
    ['.', 'invalid'],
    ['1,50', 'invalid'],
    ['1e3', 'invalid'],
    ['2*3', 'invalid'],
    ['1++2', 'invalid'],
    ['-5', 'invalid'],
    ['1 2', 'invalid'],
  ])('拒绝「%s」：%s', (text, error) => expect(parseAmount(text)).toEqual(fail(error)))

  it('任何合法金额，显示后再输入都不变', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: MAX_AMOUNT_SEN }), (sen) => {
      expect(parseAmount(formatSen(sen).replaceAll(',', ''))).toEqual(ok(sen))
    }))
  })

  it('两个金额相加，结果和整数仙相加完全一致', () => {
    const half = fc.integer({ min: 1, max: 400_000_000 })
    const text = (sen: number) => formatSen(sen).replaceAll(',', '')
    fc.assert(fc.property(half, half, (a, b) => {
      expect(parseAmount(`${text(a)}+${text(b)}`)).toEqual(ok(a + b))
    }))
  })
})

describe('parseBalance（初始余额和实际余额）', () => {
  it.each([['0', 0], ['-5.50', -550], ['−5', -500], ['60', 6000], ['-0', 0]])('%s → %i', (text, sen) =>
    expect(parseBalance(text)).toEqual(ok(sen)))
  it.each([['', 'empty'], ['-', 'incomplete'], ['1.234', 'tooManyDecimals'], ['1+2', 'invalid'], ['-10000000', 'tooLarge']])(
    '拒绝「%s」', (text, error) => expect(parseBalance(text)).toEqual(fail(error)))
})

describe('显示金额', () => {
  it.each([[0, '0.00'], [5, '0.05'], [1250, '12.50'], [-1250, '-12.50'], [-5, '-0.05'], [100_000, '1,000.00'], [999_999_999, '9,999,999.99']])(
    '%i → %s', (sen, text) => expect(formatSen(sen)).toBe(text))
  it('带 RM', () => {
    expect(formatMoney(21000, 'MYR')).toBe('RM210.00')
    expect(formatMoney(-500, 'MYR')).toBe('-RM5.00')
  })
  it('不接受非整数仙', () => expect(() => formatSen(1.5)).toThrow())
})
