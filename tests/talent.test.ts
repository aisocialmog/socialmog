import { describe, expect, it } from 'vitest'
import { commissionOf, monthLabel, monthRange, statementTotals, type Deal } from '../src/data/talent'

const deal = (p: Partial<Deal>): Deal => ({
  id: Math.random().toString(), creator_id: 'c', creator_name: 'N', brand_name: 'PW', brand_id: null, title: 'Short', platform: 'youtube',
  deal_date: '2026-11-10', post_date: null, post_url: null, gross_amount: 0, commission_pct: 25, views: null, status: 'agreed', notes: null,
  invoice_id: null, invoice_number: null, commission_amount: 0, creator_net: 0, month: '2026-11', is_archived: false, ...p,
})

describe('creator statements', () => {
  it('works out the commission', () => {
    expect(commissionOf(61000, 25)).toBe(15250)
    expect(commissionOf(7000, 25)).toBe(1750)
  })
  it('knows month boundaries', () => {
    expect(monthRange('2026-11')).toEqual({ start: '2026-11-01', end: '2026-11-30' })
    expect(monthRange('2027-02')).toEqual({ start: '2027-02-01', end: '2027-02-28' })
    expect(monthLabel('2026-11')).toBe('November 2026')
  })
  it('adds up a month and skips dropped deals', () => {
    const t = statementTotals([
      deal({ gross_amount: 40000, commission_amount: 10000, creator_net: 30000, views: 50000, status: 'posted' }),
      deal({ gross_amount: 7000, commission_amount: 1750, creator_net: 5250, views: 12000, invoice_id: 'inv' }),
      deal({ gross_amount: 9000, commission_amount: 2250, creator_net: 6750, views: 999, status: 'dropped' }),
    ])
    expect(t).toMatchObject({ deals: 2, views: 62000, gross: 47000, commission: 11750, creatorNet: 35250 })
    expect(t.uninvoiced).toHaveLength(1)
  })
})
