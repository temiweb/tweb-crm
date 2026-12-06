-- ============================================================
-- 0026 — Ad comments agent (draft mode). IDEMPOTENT, ADDITIVE.
--
-- Facebook ad comments arrive via a Meta webhook (fb-comments-webhook),
-- Claude drafts a response from the product's fact sheet, and the owner
-- approves each one in Telegram (telegram-webhook). Nothing is posted
-- without a tap.
--
--   products.ai_fact_sheet  — what the AI may say about a product (edited in
--                             Inventory → Products → Edit). Prices come ONLY
--                             from here.
--   social_ad_posts         — each ad's post → which product it advertises,
--                             plus a per-ad on/off switch.
--   social_comments         — every comment, the AI draft, and what was done.
--                             Approved / edited replies double as examples
--                             that steer future drafts toward the owner's style.
-- Only the edge functions (service role) write these tables.
-- ============================================================

alter table public.products add column if not exists ai_fact_sheet text;

create table if not exists public.social_ad_posts (
  post_id          text primary key,
  product          text,                         -- products.name; null = unknown
  product_guessed  boolean not null default true,
  ad_text          text,
  enabled          boolean not null default true, -- per-ad switch for the agent
  created_at       timestamptz not null default now()
);

create table if not exists public.social_comments (
  key                  bigint generated always as identity primary key, -- short id for Telegram buttons
  comment_id           text not null unique,
  platform             text not null default 'facebook',
  post_id              text,
  parent_id            text,
  from_id              text,
  from_name            text,
  message              text,
  parent_message       text,
  commented_at         timestamptz,
  received_at          timestamptz not null default now(),
  product              text,
  product_guessed      boolean not null default false,
  category             text,
  proposed_action      text,
  draft_reply          text,
  draft_private        text,
  ai_reason            text,
  model                text,
  status               text not null default 'new',  -- new | pending | done | ignored | error
  replied_text         text,
  replied_edited       boolean not null default false,
  replied_at           timestamptz,
  private_text         text,
  private_at           timestamptz,
  hidden_at            timestamptz,
  deleted_at           timestamptz,
  skipped_at           timestamptz,
  telegram_message_id  bigint,
  error                text
);
create index if not exists social_comments_examples_idx on public.social_comments (product, replied_at desc);
create index if not exists social_comments_tg_idx on public.social_comments (telegram_message_id);

alter table public.social_ad_posts enable row level security;
alter table public.social_comments enable row level security;
drop policy if exists sap_select on public.social_ad_posts;
create policy sap_select on public.social_ad_posts for select using (public.current_staff_role() in ('admin', 'manager'));
drop policy if exists sc_select on public.social_comments;
create policy sc_select on public.social_comments for select using (public.current_staff_role() in ('admin', 'manager'));
-- No write policies: only the edge functions (service role) write.

-- Starter fact sheet for the product currently advertised (only if empty).
update public.products set ai_fact_sheet = $fact$PRODUCT: Solar Rotating Car Freshener
ORDER LINK: https://infinistores1.site/solar-rotating-car-freshener/

PACKAGES (free delivery, pay on delivery):
- 1 freshener: ₦25,000
- 2 fresheners: ₦40,000 (save ₦10,000)
- 3 fresheners: ₦56,000 (save ₦19,000)
- 4 fresheners: ₦72,000 (save ₦28,000)

WHAT'S INCLUDED: each freshener comes with 1 free 8ml car perfume and a refill pad.
EXTRA PERFUME: ₦4,500 each (up to 3), added on the order form. Perfumes are 8ml; one scent is currently available.

HOW IT WORKS: a hidden solar panel in the base spins the ball in daylight. It rests at night or in deep shade, which is normal. No batteries, no charging, no cables. About 6.5 cm wide and 8 cm tall, with a non-slip base; it sits on the dashboard without blocking the view.
SCENT: add a few drops of perfume to the pad. A refill lasts weeks, depending on how many drops you use. It can be refilled with any car perfume.

PAYMENT: pay on delivery, by cash or transfer, only after you receive it.
DELIVERY: free to all states. Our team calls to confirm every order and the delivery date. Same-day delivery only where we have an agent with stock and the order is placed before 12pm.
HOW TO ORDER: fill the order form on the page (link above). Our team will call to confirm.$fact$
where name = 'Solar Rotating Car Freshener' and ai_fact_sheet is null;
