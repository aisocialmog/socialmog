// Creator management: talent deals (sponsorships we bring a managed creator),
// the monthly creator statement and the commission invoice that bills it.
// Supabase when configured, otherwise a small in-memory preview.
import { supabase } from '../lib/supabase'
import { moneyApi, type InvoiceItem } from './money'

export type DealStatus = 'agreed' | 'posted' | 'brand_paid' | 'settled' | 'dropped'
export const DEAL_STATUSES: [DealStatus, string][] = [
  ['agreed', 'Agreed'], ['posted', 'Posted'], ['brand_paid', 'Brand paid creator'], ['settled', 'Our cut received'], ['dropped', 'Dropped'],
]
export const DEAL_STATUS_LABEL = Object.fromEntries(DEAL_STATUSES) as Record<DealStatus, string>

export interface DealInput {
  brand_name: string; brand_id: string | null; title: string; platform: string | null
  deal_date: string; post_date: string | null; post_url: string | null
  gross_amount: number; commission_pct: number; views: number | null; status: DealStatus; notes: string | null
}
export interface Deal extends DealInput {
  id: string; creator_id: string; creator_name: string; invoice_id: string | null; invoice_number: string | null
  commission_amount: number; creator_net: number; month: string; is_archived: boolean
}

export const commissionOf = (gross: number, pct: number) => Math.round(gross * pct) / 100
export const monthOf = (iso: string) => iso.slice(0, 7)
export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` }
}
export function monthLabel(month: string) {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}
/** Totals for a set of deals (dropped deals never count). */
export function statementTotals(deals: Deal[]) {
  const live = deals.filter(d => d.status !== 'dropped')
  const sum = (f: (d: Deal) => number) => Math.round(live.reduce((n, d) => n + f(d), 0) * 100) / 100
  return {
    deals: live.length,
    posted: live.filter(d => d.post_date || d.status !== 'agreed').length,
    views: live.reduce((n, d) => n + (d.views ?? 0), 0),
    gross: sum(d => d.gross_amount),
    commission: sum(d => d.commission_amount),
    creatorNet: sum(d => d.creator_net),
    uninvoiced: live.filter(d => !d.invoice_id && d.commission_amount > 0),
  }
}

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}
const nums = (d: Deal): Deal => ({ ...d, gross_amount: Number(d.gross_amount), commission_pct: Number(d.commission_pct), commission_amount: Number(d.commission_amount), creator_net: Number(d.creator_net), views: d.views == null ? null : Number(d.views) })

// ── preview store (no Supabase) ──
const mem: Deal[] = []
const withCalc = (d: Omit<Deal, 'commission_amount' | 'creator_net' | 'month'>): Deal => {
  const c = commissionOf(d.gross_amount, d.commission_pct)
  return { ...d, commission_amount: c, creator_net: Math.round((d.gross_amount - c) * 100) / 100, month: monthOf(d.deal_date) }
}

export const talentApi = {
  async deals(creatorId: string): Promise<Deal[]> {
    if (!supabase) return mem.filter(d => d.creator_id === creatorId && !d.is_archived).sort((a, b) => b.deal_date.localeCompare(a.deal_date))
    return (must(await supabase.from('talent_deal_list').select('*').eq('creator_id', creatorId).eq('is_archived', false).order('deal_date', { ascending: false })) as Deal[]).map(nums)
  },
  async saveDeal(creatorId: string, input: DealInput, id?: string): Promise<string> {
    if (!supabase) {
      if (id) { const i = mem.findIndex(d => d.id === id); mem[i] = withCalc({ ...mem[i], ...input }); return id }
      const nid = crypto.randomUUID()
      mem.push(withCalc({ ...input, id: nid, creator_id: creatorId, creator_name: '', invoice_id: null, invoice_number: null, is_archived: false }))
      return nid
    }
    if (id) { must(await supabase.from('talent_deals').update(input).eq('id', id)); return id }
    return (must(await supabase.from('talent_deals').insert({ ...input, creator_id: creatorId }).select('id').single()) as { id: string }).id
  },
  async archiveDeal(id: string) {
    if (!supabase) { const d = mem.find(x => x.id === id); if (d) d.is_archived = true; return }
    must(await supabase.from('talent_deals').update({ is_archived: true }).eq('id', id))
  },

  /** The brands row we bill this creator through — created on first use. */
  async billingBrand(creatorId: string, creatorName: string, email: string | null): Promise<string> {
    if (!supabase) return 'preview-brand'
    const found = must(await supabase.from('brands').select('id').eq('creator_id', creatorId).eq('is_archived', false).maybeSingle()) as { id: string } | null
    if (found) return found.id
    const row = {
      name: creatorName, billing_name: creatorName, creator_id: creatorId, status: 'active',
      engagement_type: 'campaign_management', industry: 'Creator (managed talent)', source: 'Creator management',
      notes: `Billing account for managed creator ${creatorName}${email ? ` (${email})` : ''}. Commission invoices are created from the creator's monthly statement.`,
    }
    return (must(await supabase.from('brands').insert(row).select('id').single()) as { id: string }).id
  },

  /** Makes a draft commission invoice for the month's un-invoiced deals and links them to it. */
  async createCommissionInvoice(opts: { creatorId: string; creatorName: string; email: string | null; month: string; deals: Deal[] }): Promise<string> {
    const deals = opts.deals.filter(d => d.status !== 'dropped' && !d.invoice_id && d.commission_amount > 0)
    if (!deals.length) throw new Error('Every deal this month is already invoiced (or has no commission).')
    const brandId = await this.billingBrand(opts.creatorId, opts.creatorName, opts.email)
    const { start, end } = monthRange(opts.month)
    const items: InvoiceItem[] = deals.map((d, i) => ({
      position: i + 1, hsn_sac: '998361', quantity: 1, rate: d.commission_amount,
      description: `${d.commission_pct}% management commission — ${d.brand_name}: ${d.title} (deal ₹${d.gross_amount.toLocaleString('en-IN')})`,
    }))
    const settings = await moneyApi.settings()
    const due = new Date(); due.setDate(due.getDate() + (settings.default_payment_terms_days || 7))
    const invoiceId = await moneyApi.saveInvoice({
      brand_id: brandId, campaign_id: null, issue_date: null, due_date: due.toISOString().slice(0, 10),
      gst_enabled: false, gst_rate: settings.default_gst_rate ?? 18, tds_rate: 0, place_of_supply_code: null,
      service_period_start: start, service_period_end: end,
      notes: `Social Mog management commission for ${monthLabel(opts.month)}. See the monthly creator statement for views and earnings.`,
    }, items)
    if (supabase) for (const d of deals) must(await supabase.from('talent_deals').update({ invoice_id: invoiceId }).eq('id', d.id))
    else for (const d of deals) { const m = mem.find(x => x.id === d.id); if (m) m.invoice_id = invoiceId }
    return invoiceId
  },
}
