import { describe, expect, it } from 'vitest'
import { checkRecordDate, isValidDate, monthOf, todayInMalaysia } from '../../src/domain/date'

const at = (iso: string) => Date.parse(iso)

describe('todayInMalaysia', () => {
  it('马来西亚午夜前一刻仍是当天，午夜一到换日', () => {
    expect(todayInMalaysia(at('2026-12-31T15:59:59.999Z'))).toBe('2026-12-31')
    expect(todayInMalaysia(at('2026-12-31T16:00:00.000Z'))).toBe('2027-01-01')
  })
  it('闰日', () => expect(todayInMalaysia(at('2028-02-28T16:00:00Z'))).toBe('2028-02-29'))
  it('与手机时区无关', () => {
    const saved = process.env.TZ
    try {
      for (const tz of ['America/Los_Angeles', 'Asia/Kuala_Lumpur', 'Pacific/Kiritimati']) {
        process.env.TZ = tz
        expect(todayInMalaysia(at('2026-12-31T16:00:00Z'))).toBe('2027-01-01')
      }
    } finally {
      if (saved === undefined) delete process.env.TZ
      else process.env.TZ = saved
    }
  })
})

describe('日期检查', () => {
  it.each(['2026-12-25', '2028-02-29'])('%s 有效', (d) => expect(isValidDate(d)).toBe(true))
  it.each(['', '2026-2-3', '2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-12-25T00:00'])(
    '「%s」无效', (d) => expect(isValidDate(d)).toBe(false))
  it('今天和过去可以，未来不行', () => {
    const now = at('2026-12-31T15:59:59Z')
    expect(checkRecordDate('2026-12-31', now)).toBe('ok')
    expect(checkRecordDate('2020-01-01', now)).toBe('ok')
    expect(checkRecordDate('2027-01-01', now)).toBe('future')
    expect(checkRecordDate('2027-02-30', now)).toBe('invalid')
  })
  it('月份', () => expect(monthOf('2026-12-31')).toBe('2026-12'))
})
