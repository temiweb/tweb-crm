-- ============================================================
-- 0031 — Exact customer location for Ghana orders (VDL requirement,
-- Dec 2026: "every order sent to VDL must include the customer's exact
-- location"). IDEMPOTENT, ADDITIVE.
--
--   gh_lat / gh_lng       the customer's pin (sent to VDL as latitude/longitude)
--   gh_pin_source         where the pin came from:
--                           checkout = the customer tapped "use my location" on the form
--                           search   = picked from Google suggestions in the CRM (can be area-level)
--                           pasted   = WhatsApp location / Google Maps link / coordinates pasted in the CRM
--   gh_pin_accuracy_m     the phone's accuracy for checkout pins, in metres
--   gh_digital_address    GhanaPostGPS digital address, e.g. GA-123-4567
--
-- An order needs a pin OR a digital address before it can be approved
-- (enforced in the CRM and again by vdl-push-worker).
-- get_ghana_vdl_orders is re-created to return the new columns (its return
-- type changes, so it is dropped first; same arguments and permissions).
-- ============================================================

alter table public.vdl_orders add column if not exists gh_lat double precision;
alter table public.vdl_orders add column if not exists gh_lng double precision;
alter table public.vdl_orders add column if not exists gh_pin_source text;
alter table public.vdl_orders add column if not exists gh_pin_accuracy_m integer;
alter table public.vdl_orders add column if not exists gh_digital_address text;

do $$ begin
  alter table public.vdl_orders add constraint vdl_orders_pin_valid check (
    (gh_lat is null and gh_lng is null)
    or (gh_lat is not null and gh_lng is not null
        and gh_lat between -90 and 90 and gh_lng between -180 and 180)
  );
exception when duplicate_object then null; end $$;

drop function if exists public.get_ghana_vdl_orders(text, text, text, date, date, integer, integer);
create function public.get_ghana_vdl_orders(
  p_scope text default 'synced',
  p_search text default null,
  p_vdl_status text default null,
  p_from date default null,
  p_to date default null,
  p_page integer default 0,
  p_page_size integer default 50
)
returns table (
  order_id uuid,
  name text,
  phone text,
  address text,
  notes text,
  state text,
  product text,
  qty integer,
  order_created_at timestamptz,
  gh_location text,
  gh_region_name text,
  gh_quantity integer,
  gh_expected_total numeric,
  gh_discount_amount numeric,
  gh_raw_address text,
  vdl_sync_status text,
  vdl_sync_error text,
  vdl_order_id integer,
  vdl_tracking_id text,
  vdl_state_label text,
  vdl_amount_due_customer numeric,
  vdl_vendor_amount_due numeric,
  vdl_commission_amount numeric,
  vdl_delivery_fee numeric,
  vdl_packaging_fee numeric,
  gh_lat double precision,
  gh_lng double precision,
  gh_pin_source text,
  gh_pin_accuracy_m integer,
  gh_digital_address text,
  total_count bigint
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(public.current_staff_role(), '');
  v_search text := nullif(trim(p_search), '');
  v_status text := nullif(trim(p_vdl_status), '');
  v_page integer := greatest(coalesce(p_page, 0), 0);
  v_page_size integer := greatest(1, least(coalesce(p_page_size, 50), 100));
begin
  if v_role not in ('admin', 'manager', 'accountant') then
    raise exception 'Only management staff can view Ghana fulfilment records';
  end if;

  if p_from is not null and p_to is not null and p_to < p_from then
    raise exception 'End date must not be before start date';
  end if;

  return query
  select
    o.id,
    o.name,
    o.phone,
    o.address,
    o.notes,
    o.state,
    o.product,
    o.qty,
    o.created_at,
    v.gh_location,
    v.gh_region_name,
    v.gh_quantity,
    v.gh_expected_total,
    v.gh_discount_amount,
    v.gh_raw_address,
    v.vdl_sync_status,
    v.vdl_sync_error,
    v.vdl_order_id,
    v.vdl_tracking_id,
    v.vdl_state_label,
    v.vdl_amount_due_customer,
    v.vdl_vendor_amount_due,
    v.vdl_commission_amount,
    v.vdl_delivery_fee,
    v.vdl_packaging_fee,
    v.gh_lat,
    v.gh_lng,
    v.gh_pin_source,
    v.gh_pin_accuracy_m,
    v.gh_digital_address,
    count(*) over ()
  from public.vdl_orders v
  join public.orders o on o.id = v.order_id
  where o.country = 'ghana'
    and (
      (p_scope = 'review' and v.vdl_sync_status = 'needs_review')
      or (p_scope = 'held' and v.vdl_sync_status in ('held', 'failed', 'auth_failed'))
      or (p_scope = 'synced' and v.vdl_sync_status in ('approved', 'pushing', 'synced'))
    )
    and (p_from is null or o.created_at >= p_from)
    and (p_to is null or o.created_at < (p_to + 1)::timestamptz)
    and (
      v_status is null
      or (lower(v_status) = 'not pushed' and v.vdl_state_label is null)
      or lower(coalesce(v.vdl_state_label, '')) = lower(v_status)
    )
    and (
      v_search is null
      or o.name ilike '%' || v_search || '%'
      or o.phone ilike '%' || v_search || '%'
      or v.vdl_tracking_id ilike '%' || v_search || '%'
    )
  order by o.created_at desc
  limit v_page_size offset v_page * v_page_size;
end;
$$;

revoke all on function public.get_ghana_vdl_orders(text, text, text, date, date, integer, integer) from public, anon;
grant execute on function public.get_ghana_vdl_orders(text, text, text, date, date, integer, integer) to authenticated;
