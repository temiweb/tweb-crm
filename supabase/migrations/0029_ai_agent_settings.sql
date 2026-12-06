-- ============================================================
-- 0029 — Ad comments agent: editable settings. IDEMPOTENT, ADDITIVE.
--
-- One row of owner-editable rules (CRM → Messages → AI agent), so business
-- rules live in the CRM instead of the code:
--   instructions   — general rules for every product and both countries
--                    (they override the AI's default style rules, never its
--                    safety rules)
--   nigeria_terms  — currency / delivery / payment for Nigerian ads
--   ghana_terms    — the same for Ghana
-- The live parts stay automatic: Nigeria same-day states (agents with stock)
-- and Ghana out-of-stock warnings are appended by the function.
-- Product facts (prices, packages, landing page) stay in each fact sheet.
-- ============================================================

create table if not exists public.ai_agent_settings (
  id            integer primary key default 1 check (id = 1),
  instructions  text,
  nigeria_terms text,
  ghana_terms   text,
  updated_at    timestamptz not null default now()
);

alter table public.ai_agent_settings enable row level security;
drop policy if exists ai_settings_select on public.ai_agent_settings;
create policy ai_settings_select on public.ai_agent_settings for select using (public.current_staff_role() in ('admin', 'manager'));
drop policy if exists ai_settings_write on public.ai_agent_settings;
create policy ai_settings_write on public.ai_agent_settings for all
  using (public.current_staff_role() in ('admin', 'manager'))
  with check (public.current_staff_role() in ('admin', 'manager'));

insert into public.ai_agent_settings (id, instructions, nigeria_terms, ghana_terms) values (1,
$i$Never post prices in public comment replies. When someone asks about the price, reply publicly WITHOUT any price: say we've sent the prices to them in a private message, and include the product's order link (from the fact sheet). Put the full package prices in the private message. Use the reply_and_private action for price questions.$i$,
$n$Prices in ₦. Free delivery to all 36 states and the FCT. Pay on delivery (cash or transfer, only after receiving it).$n$,
$g$Prices in GH₵. Free delivery to all regions of Ghana. Pay on delivery. Never promise a delivery date or timeline: our team confirms it when they call.$g$)
on conflict (id) do nothing;
