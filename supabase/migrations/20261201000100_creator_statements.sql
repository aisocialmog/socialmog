-- Social Mog OS — creator management: talent deals, monthly creator
-- statements and commission invoices.
--
-- Social Mog manages some creators and takes a commission (≈25%) on the
-- sponsorships it brings them. A talent deal is one sponsorship: which
-- brand, what the creator earned, our commission %, views. Each month the
-- creator gets a statement (views, earnings, our cut) and a commission
-- invoice. Invoices still bill a `brands` row, so every creator we bill
-- gets one billing brand linked through brands.creator_id — revenue,
-- receipts, GST and reports keep working unchanged.

alter table public.brands add column if not exists creator_id uuid references public.creators(id);
create unique index if not exists brands_creator_billing_idx on public.brands (creator_id) where creator_id is not null and not is_archived;

create table if not exists public.talent_deals (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid references public.team_members(id),
  is_archived     boolean not null default false,
  archived_at     timestamptz,
  creator_id      uuid not null references public.creators(id),
  brand_id        uuid references public.brands(id),        -- optional link when the sponsor is in Brands
  brand_name      text not null,                            -- sponsor as written (PW, One O'Clock…)
  title           text not null,                            -- what was made: "1 YT short", "PW English batch promo"
  platform        text,                                     -- instagram, youtube…
  deal_date       date not null default current_date,       -- counts in this month's statement
  post_date       date,
  post_url        text,
  gross_amount    numeric(12,2) not null default 0 check (gross_amount >= 0),   -- what the creator earns from the sponsor
  commission_pct  numeric(5,2) not null default 25 check (commission_pct >= 0 and commission_pct <= 100),
  views           bigint check (views is null or views >= 0),
  status          text not null default 'agreed'
                  check (status in ('agreed','posted','brand_paid','settled','dropped')),
  invoice_id      uuid references public.invoices(id),      -- commission invoice that billed this deal
  notes           text
);
create index if not exists talent_deals_creator_idx on public.talent_deals (creator_id, deal_date);
create index if not exists talent_deals_invoice_idx on public.talent_deals (invoice_id);

select public.enable_standard_table('public.talent_deals');
drop policy if exists staff_select on public.talent_deals;
drop policy if exists staff_insert on public.talent_deals;
drop policy if exists staff_update on public.talent_deals;
create policy staff_select on public.talent_deals for select to authenticated using (public.is_staff());
create policy staff_insert on public.talent_deals for insert to authenticated with check (public.is_staff());
create policy staff_update on public.talent_deals for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- The commission is calculated, never typed.
create or replace view public.talent_deal_list with (security_invoker = true) as
select d.*,
       c.name as creator_name,
       round(d.gross_amount * d.commission_pct / 100, 2) as commission_amount,
       round(d.gross_amount - d.gross_amount * d.commission_pct / 100, 2) as creator_net,
       to_char(d.deal_date, 'YYYY-MM') as month,
       i.invoice_number
from public.talent_deals d
join public.creators c on c.id = d.creator_id
left join public.invoices i on i.id = d.invoice_id;

grant select on public.talent_deal_list to authenticated;
