-- ============================================================
-- 0025 — Average cost: ignore purchases saved without a cost
-- IDEMPOTENT (create or replace of the 0010 trigger function).
--
-- Stock purchases are usually recorded in the CRM with QUANTITY only (costs
-- live in the finance dashboard). 0010 treated a blank cost as ₦0, so every
-- quantity-only purchase dragged products.average_cost toward zero. Now:
--   • no cost supplied  → average_cost is left unchanged (and the purchase is
--                          no longer stamped with a ₦0 landed_cost_per_unit)
--   • no average yet    → the first costed batch sets it directly, instead of
--                          blending against uncosted stock counted as ₦0
--   • on-hand stock     → negative agent counts (shortages, 0024) floor at 0
-- An explicitly entered cost of 0 is still honoured (genuinely free stock).
-- Existing averages are NOT changed by this file; it only stops future drift.
-- ============================================================

create or replace function public.recalc_average_cost() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  on_hand    integer;
  cur_avg    numeric(12,2);
  batch_cpu  numeric(12,2);
begin
  -- cost per unit for this batch: prefer landed cost, fall back to unit_cost.
  -- NULL means "no cost recorded" — not ₦0.
  batch_cpu := coalesce(
    new.landed_cost_per_unit,
    new.total_landed_cost / nullif(new.quantity, 0),
    new.unit_cost
  );

  -- Quantity-only purchase: nothing to average, leave the average alone.
  if batch_cpu is null then
    return new;
  end if;

  -- store the derived per-unit cost for transparency if it wasn't supplied
  if new.landed_cost_per_unit is null then
    new.landed_cost_per_unit := batch_cpu;
  end if;

  select greatest(
           coalesce(p.warehouse_qty, 0)
           + coalesce((select sum(i.qty) from public.inventory i
                        where i.product_name = new.product_name), 0),
           0),
         p.average_cost
    into on_hand, cur_avg
    from public.products p
   where p.name = new.product_name;

  -- product not found by name → nothing to average against, leave as-is
  if not found then
    return new;
  end if;

  -- No cost known yet: this batch's cost becomes the average.
  if cur_avg is null then
    update public.products set average_cost = round(batch_cpu, 2)
     where name = new.product_name;
    return new;
  end if;

  if (on_hand + new.quantity) > 0 then
    update public.products
       set average_cost = round(
             (on_hand * cur_avg + new.quantity * batch_cpu)
             / (on_hand + new.quantity), 2)
     where name = new.product_name;
  end if;

  return new;
end $$;
