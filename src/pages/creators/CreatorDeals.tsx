// Creator management: the "Deals & statements" tab on a creator, and the
// printable monthly creator statement (views, earnings, our commission)
// with its commission invoice. "Download PDF" prints only the paper.
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { creatorsApi, type CreatorOverview } from '../../data/creators'
import { moneyApi } from '../../data/money'
import { DEAL_STATUSES, DEAL_STATUS_LABEL, commissionOf, monthLabel, monthOf, statementTotals, talentApi, type Deal, type DealInput, type DealStatus } from '../../data/talent'
import { useAsync } from '../../hooks/useAsync'
import { formatCount, PLATFORMS, PLATFORM_LABEL } from '../../lib/creators'
import { formatDate, formatINR, istToday } from '../../lib/format'
import { Card, EmptyState, MoreMenu, Pill, SectionTitle } from '../../components/ui/kit'
import { Icon } from '../../components/ui/Icon'
import { Modal } from '../../components/ui/Modal'
import { EnsoSpinner } from '../../components/art/Ink'
import { FormError } from '../auth/AuthLayout'
import { InvoicePaper } from '../money/Invoices'

// ─── Tab on the creator page ─────────────────────────────────
export function DealsTab({ c }: { c: CreatorOverview }) {
  const deals = useAsync(() => talentApi.deals(c.id), [c.id])
  const [editing, setEditing] = useState<Deal | 'new' | null>(null)
  const all = deals.data ?? []
  const months = useMemo(() => [...new Set([monthOf(istToday()), ...all.map(d => d.month)])].sort().reverse(), [all])
  const [month, setMonth] = useState(monthOf(istToday()))
  const shown = all.filter(d => d.month === month)
  const t = statementTotals(shown)
  const life = statementTotals(all)

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-4">
        <Tile label="Deals (all time)" value={String(life.deals)} />
        <Tile label="Creator earned" value={formatINR(life.gross)} />
        <Tile label="Our commission" value={formatINR(life.commission)} />
        <Tile label="Views on deals" value={formatCount(life.views)} />
      </div>
      <Card className="shoji-pad">
        <SectionTitle kanji="契" aside={<button className="btn-primary" onClick={() => setEditing('new')}><Icon name="plus" /> Add deal</button>}>Sponsorship deals</SectionTitle>
        <div className="flex flex-wrap items-end gap-3 mb-4">
          <label className="block"><span className="text-xs text-muted">Month</span>
            <select className="field mt-1 w-48" value={month} onChange={e => setMonth(e.target.value)}>
              {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select></label>
          <Link to={`/creators/${c.id}/statement?month=${month}`} className="btn-ghost"><Icon name="download" /> Monthly statement & invoice</Link>
          <p className="text-sm text-muted ml-auto">{monthLabel(month)}: earned <span className="num text-ink">{formatINR(t.gross)}</span> · our cut <span className="num text-ink">{formatINR(t.commission)}</span>{t.uninvoiced.length > 0 && <> · <span className="text-accent">{t.uninvoiced.length} not invoiced</span></>}</p>
        </div>
        {deals.loading && !deals.data ? <EnsoSpinner /> : !shown.length ? (
          <EmptyState sketch="branch" line={`No deals for ${c.name} in ${monthLabel(month)}.`} action={<button className="btn-ghost" onClick={() => setEditing('new')}>Add the first one</button>} />
        ) : <DealTable deals={shown} onOpen={d => setEditing(d)} />}
      </Card>
      {editing && <DealModal creatorId={c.id} deal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={m => { setMonth(m); deals.reload() }} />}
    </div>
  )
}

function Tile({ label, value }: { label: string; value: string }) {
  return <div className="shoji p-4"><p className="text-xs text-muted">{label}</p><p className="num text-xl text-ink mt-1">{value}</p></div>
}

function DealTable({ deals, onOpen }: { deals: Deal[]; onOpen?: (d: Deal) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[44rem]">
        <thead><tr className="text-left text-xs text-muted border-b border-line/25">
          <th className="py-2 pr-3 font-normal">Date</th><th className="py-2 pr-3 font-normal">Brand · work</th><th className="py-2 pr-3 font-normal">Status</th>
          <th className="py-2 pr-3 font-normal text-right">Views</th><th className="py-2 pr-3 font-normal text-right">Deal</th><th className="py-2 pr-3 font-normal text-right">Our cut</th><th className="py-2 font-normal">Invoice</th>
        </tr></thead>
        <tbody className="divide-y divide-line/15">
          {deals.map(d => (
            <tr key={d.id} className={onOpen ? 'cursor-pointer hover:bg-line/5' : ''} onClick={() => onOpen?.(d)}>
              <td className="py-2.5 pr-3 num whitespace-nowrap">{formatDate(d.deal_date)}</td>
              <td className="py-2.5 pr-3"><span className="text-ink">{d.brand_name}</span><span className="block text-xs text-muted">{d.title}{d.platform ? ` · ${PLATFORM_LABEL[d.platform] ?? d.platform}` : ''}</span></td>
              <td className="py-2.5 pr-3"><Pill tone={d.status === 'settled' ? 'accent' : d.status === 'dropped' ? 'ink' : 'quiet'}>{DEAL_STATUS_LABEL[d.status]}</Pill></td>
              <td className="py-2.5 pr-3 text-right num">{d.views != null ? formatCount(d.views) : '—'}</td>
              <td className="py-2.5 pr-3 text-right num text-ink">{formatINR(d.gross_amount)}</td>
              <td className="py-2.5 pr-3 text-right num text-ink">{formatINR(d.commission_amount)}<span className="block text-xs text-muted">{d.commission_pct}%</span></td>
              <td className="py-2.5">{d.invoice_id ? <Link onClick={e => e.stopPropagation()} className="underline underline-offset-4" to={`/money/invoices/${d.invoice_id}`}>{d.invoice_number ?? 'Draft'}</Link> : <span className="text-muted">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function DealModal({ creatorId, deal, onClose, onSaved }: { creatorId: string; deal: Deal | null; onClose: () => void; onSaved: (month: string) => void }) {
  const [f, setF] = useState<DealInput>(() => deal ? {
    brand_name: deal.brand_name, brand_id: deal.brand_id, title: deal.title, platform: deal.platform, deal_date: deal.deal_date, post_date: deal.post_date,
    post_url: deal.post_url, gross_amount: deal.gross_amount, commission_pct: deal.commission_pct, views: deal.views, status: deal.status, notes: deal.notes,
  } : { brand_name: '', brand_id: null, title: '', platform: 'youtube', deal_date: istToday(), post_date: null, post_url: null, gross_amount: 0, commission_pct: 25, views: null, status: 'agreed', notes: null })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof DealInput>(k: K, v: DealInput[K]) => setF(p => ({ ...p, [k]: v }))
  const num = (s: string) => s.trim() === '' ? null : Number(s.replace(/[^0-9.]/g, ''))
  const locked = !!deal?.invoice_id
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { await talentApi.saveDeal(creatorId, { ...f, brand_name: f.brand_name.trim(), title: f.title.trim() }, deal?.id); onSaved(monthOf(f.deal_date)); onClose() }
    catch (x) { setError(x instanceof Error ? x.message : 'Could not save') } finally { setBusy(false) }
  }
  return (
    <Modal title={deal ? 'Edit deal' : 'Add a sponsorship deal'} onClose={onClose} wide>
      <form className="space-y-4" onSubmit={submit}>
        {locked && <p className="text-sm text-muted">Already billed on invoice {deal?.invoice_number ?? '(draft)'} — changing the amount here won't change that invoice.</p>}
        <div className="grid sm:grid-cols-2 gap-3">
          <L t="Brand / sponsor *"><input required className="field" value={f.brand_name} onChange={e => set('brand_name', e.target.value)} placeholder="PW, One O'Clock, Next Toppers…" /></L>
          <L t="What was made *"><input required className="field" value={f.title} onChange={e => set('title', e.target.value)} placeholder="1 YT short, English batch promo…" /></L>
          <L t="Platform"><select className="field" value={f.platform ?? ''} onChange={e => set('platform', e.target.value || null)}><option value="">—</option>{PLATFORMS.map(p => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}</select></L>
          <L t="Status"><select className="field" value={f.status} onChange={e => set('status', e.target.value as DealStatus)}>{DEAL_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></L>
          <L t="Deal date * (decides the month)"><input type="date" required className="field" value={f.deal_date} onChange={e => set('deal_date', e.target.value)} /></L>
          <L t="Posted on"><input type="date" className="field" value={f.post_date ?? ''} onChange={e => set('post_date', e.target.value || null)} /></L>
          <L t="Deal amount (₹, what the creator earns)"><input inputMode="decimal" className="field num" value={f.gross_amount || ''} onChange={e => set('gross_amount', num(e.target.value) ?? 0)} /></L>
          <L t="Our commission %"><input inputMode="decimal" className="field num" value={f.commission_pct} onChange={e => set('commission_pct', num(e.target.value) ?? 0)} /></L>
          <L t="Views"><input inputMode="numeric" className="field num" value={f.views ?? ''} onChange={e => set('views', num(e.target.value))} /></L>
          <L t="Post link"><input className="field" value={f.post_url ?? ''} onChange={e => set('post_url', e.target.value || null)} placeholder="https://…" /></L>
        </div>
        <L t="Notes"><textarea className="field h-20 py-2" value={f.notes ?? ''} onChange={e => set('notes', e.target.value || null)} /></L>
        <p className="text-sm text-muted">Our cut: <span className="num text-ink">{formatINR(commissionOf(f.gross_amount, f.commission_pct))}</span> · creator keeps <span className="num text-ink">{formatINR(f.gross_amount - commissionOf(f.gross_amount, f.commission_pct))}</span></p>
        {error && <FormError>{error}</FormError>}
        <div className="flex justify-between gap-2">
          {deal ? <button type="button" className="btn-ghost text-alert" onClick={async () => { if (confirm('Archive this deal? It stops counting in statements.')) { await talentApi.archiveDeal(deal.id); onSaved(deal.month); onClose() } }}>Archive</button> : <span />}
          <div className="flex gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save deal'}</button></div>
        </div>
      </form>
    </Modal>
  )
}
function L({ t, children }: { t: string; children: React.ReactNode }) {
  return <label className="block"><span className="text-xs text-muted">{t}</span><div className="mt-1">{children}</div></label>
}

// ─── The monthly statement page ──────────────────────────────
export function CreatorStatement() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const month = params.get('month') ?? monthOf(istToday())
  const creator = useAsync(() => creatorsApi.get(id), [id])
  const platforms = useAsync(() => creatorsApi.platforms(id), [id])
  const deals = useAsync(() => talentApi.deals(id), [id])
  const org = useAsync(() => moneyApi.settings(), [])
  const shown = (deals.data ?? []).filter(d => d.month === month)
  const t = statementTotals(shown)
  const invoiceIds = [...new Set(shown.map(d => d.invoice_id).filter(Boolean))] as string[]
  const invoices = useAsync(() => Promise.all(invoiceIds.map(i => moneyApi.invoice(i))), [invoiceIds.join(',')])
  const billBrand = invoices.data?.[0]?.totals.brand_id
  const brand = useAsync(() => billBrand ? moneyApi.brandBilling(billBrand) : Promise.resolve(null), [billBrand])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const c = creator.data
  useEffect(() => { if (c) document.title = `${c.name} — statement ${monthLabel(month)}`; return () => { document.title = 'Social Mog OS' } }, [c, month])
  if (creator.loading && !c) return <div className="py-16 grid place-items-center"><EnsoSpinner size={44} label="Loading statement" /></div>
  if (!c) return <div className="shoji"><EmptyState line="This creator isn’t here." /></div>

  const shift = (n: number) => { const [y, m] = month.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); params.set('month', d.toISOString().slice(0, 7)); setParams(params, { replace: true }) }
  const invoiced = (invoices.data ?? []).filter(Boolean)
  const owed = invoiced.reduce((n, i) => n + Number(i!.totals.outstanding ?? 0), 0)
  const createInvoice = async () => {
    setBusy(true); setError(null)
    try { const inv = await talentApi.createCommissionInvoice({ creatorId: c.id, creatorName: c.name, email: c.email, month, deals: shown }); nav(`/money/invoices/${inv}`) }
    catch (x) { setError(x instanceof Error ? x.message : 'Could not create the invoice') } finally { setBusy(false) }
  }
  const ink = 'text-[#1E1C1A]', soft = 'text-[#5c5752]'

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="no-print text-sm text-muted flex items-center gap-1.5">
        <Link to="/creators" className="hover:text-ink">Creators</Link><Icon name="chevronRight" className="text-xs" />
        <Link to={`/creators/${c.id}?tab=deals`} className="hover:text-ink">{c.name}</Link><Icon name="chevronRight" className="text-xs" /><span className="text-ink">Statement</span>
      </nav>
      <header className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button className="btn-ghost" onClick={() => shift(-1)} aria-label="Previous month"><Icon name="chevronLeft" /></button>
          <h1 className="font-mincho text-2xl text-ink">{monthLabel(month)}</h1>
          <button className="btn-ghost" onClick={() => shift(1)} aria-label="Next month"><Icon name="chevronRight" /></button>
        </div>
        <div className="flex items-center gap-2">
          {t.uninvoiced.length > 0 && <button className="btn-primary" disabled={busy} onClick={createInvoice}>{busy ? 'Creating…' : `Create commission invoice (${formatINR(t.uninvoiced.reduce((n, d) => n + d.commission_amount, 0))})`}</button>}
          <button className="btn-ghost" onClick={() => window.print()}><Icon name="download" /> PDF</button>
          <MoreMenu items={[{ label: 'Add or edit deals', onSelect: () => nav(`/creators/${c.id}?tab=deals`) }]} />
        </div>
      </header>
      {error && <FormError>{error}</FormError>}

      <div className="report-stack space-y-6">
      <article className={`report-paper print-color bg-[#F7F1E6] ${ink} rounded-shoji shadow-2xl shadow-black/30 p-6 sm:p-10 max-w-[52rem] w-full`} aria-label="Creator statement">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-[#1E1C1A]/20 pb-6">
          <div>
            <p className="font-mincho text-2xl leading-tight">{org.data?.legal_name || org.data?.company_name || 'Social Mog'}</p>
            <p className={`text-xs ${soft} mt-1`}>Creator management · monthly statement</p>
          </div>
          <div className="text-right">
            <p className="font-mincho text-xl tracking-wide">CREATOR STATEMENT</p>
            <p className="text-sm mt-1">{monthLabel(month)}</p>
          </div>
        </header>
        <section className="grid sm:grid-cols-2 gap-6 py-6">
          <div>
            <p className={`text-[11px] uppercase tracking-[0.18em] ${soft}`}>Prepared for</p>
            <p className="font-medium mt-1">{c.name}</p>
            {c.email && <p className={`text-sm ${soft}`}>{c.email}</p>}
          </div>
          <div className="sm:text-right text-sm">
            <p className={`text-[11px] uppercase tracking-[0.18em] ${soft}`}>Channels</p>
            {(platforms.data ?? []).map(p => <p key={p.id}>{PLATFORM_LABEL[p.platform] ?? p.platform} {p.handle} · <span className="tabular-nums">{p.followers != null ? formatCount(p.followers) : '—'}</span> {p.platform === 'youtube' ? 'subscribers' : 'followers'}</p>)}
          </div>
        </section>

        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
          {([['Deals', String(t.deals)], ['Views on deals', formatCount(t.views)], ['You earned', formatINR(t.gross)], [`Social Mog's cut`, formatINR(t.commission)]] as [string, string][]).map(([k, v]) => (
            <div key={k} className="rounded-shoji border border-[#1E1C1A]/15 p-3"><p className={`text-xs ${soft}`}>{k}</p><p className="text-lg font-medium mt-0.5">{v}</p></div>
          ))}
        </section>

        <h2 className="font-mincho text-lg mt-8 mb-2">Deals this month</h2>
        {!shown.length ? <p className={`text-sm ${soft}`}>No deals recorded for this month.</p> : (
          <table className="w-full text-sm tabular-nums">
            <thead><tr className={`text-left text-xs ${soft} border-b border-[#1E1C1A]/30`}>
              <th className="py-2 pr-2 font-normal">Date</th><th className="py-2 pr-2 font-normal">Brand · work</th><th className="py-2 pr-2 font-normal text-right">Views</th>
              <th className="py-2 pr-2 font-normal text-right">Deal</th><th className="py-2 pr-2 font-normal text-right">Our %</th><th className="py-2 font-normal text-right">Our cut</th>
            </tr></thead>
            <tbody>
              {shown.map(d => (
                <tr key={d.id} className={`border-b border-[#1E1C1A]/10 align-top ${d.status === 'dropped' ? 'line-through opacity-50' : ''}`}>
                  <td className="py-2 pr-2 whitespace-nowrap">{formatDate(d.post_date ?? d.deal_date)}</td>
                  <td className="py-2 pr-2">{d.brand_name}<span className={`block text-xs ${soft}`}>{d.title}{d.platform ? ` · ${PLATFORM_LABEL[d.platform] ?? d.platform}` : ''} · {DEAL_STATUS_LABEL[d.status]}</span></td>
                  <td className="py-2 pr-2 text-right">{d.views != null ? formatCount(d.views) : '—'}</td>
                  <td className="py-2 pr-2 text-right">{formatINR(d.gross_amount)}</td>
                  <td className="py-2 pr-2 text-right">{d.commission_pct}%</td>
                  <td className="py-2 text-right">{formatINR(d.commission_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <section className="grid sm:grid-cols-[1fr_18rem] gap-6 mt-6">
          <p className={`text-sm ${soft} self-end`}>Amounts are what each sponsor pays you for the deal. Social Mog's management commission is billed on the attached invoice.</p>
          <dl className="text-sm space-y-1.5 tabular-nums">
            <div className="flex justify-between"><dt className={soft}>Total earned from deals</dt><dd>{formatINR(t.gross)}</dd></div>
            <div className="flex justify-between"><dt className={soft}>Social Mog commission</dt><dd>−{formatINR(t.commission)}</dd></div>
            <div className="flex justify-between border-t border-[#1E1C1A]/30 pt-1.5 font-medium"><dt>You keep</dt><dd>{formatINR(t.creatorNet)}</dd></div>
            {invoiced.length > 0 && <div className="flex justify-between font-medium text-base pt-2"><dt>Due to Social Mog now</dt><dd>{formatINR(owed)}</dd></div>}
            {invoiced.map(i => <div key={i!.totals.invoice_id} className={`flex justify-between text-xs ${soft}`}><dt>Invoice {i!.totals.invoice_number ?? '(draft)'}</dt><dd>{formatINR(i!.totals.total)}</dd></div>)}
          </dl>
        </section>
        <p className={`text-[10px] ${soft} mt-8 text-center`}>Views as recorded on {formatDate(istToday())}. Statement generated by Social Mog OS.</p>
      </article>

      {invoiced.length > 0 && org.data && invoiced.map(i => (
        <div key={i!.totals.invoice_id} className="print-break-before space-y-2">
          <p className="no-print text-sm text-muted">Commission invoice · <Link className="underline" to={`/money/invoices/${i!.totals.invoice_id}`}>open in Money</Link>{i!.totals.document_status === 'draft' && ' — still a draft: open it and “Mark as sent” to give it a number.'}</p>
          <InvoicePaper d={i!} org={org.data!} brand={brand.data} />
        </div>
      ))}
      </div>
      {!invoiced.length && t.deals > 0 && <p className="no-print text-sm text-muted">No commission invoice yet for {monthLabel(month)}. “Create commission invoice” makes a draft with one line per deal, billed to {c.name}.</p>}
    </div>
  )
}
