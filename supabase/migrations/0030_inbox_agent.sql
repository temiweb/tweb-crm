-- ============================================================
-- 0030 — Inbox (Messenger) replies, draft mode. IDEMPOTENT, ADDITIVE.
--
-- Messenger messages arrive at the same Page webhook as comments
-- (fb-comments-webhook). Each customer is one conversation; after a short
-- pause the AI drafts one reply to their latest message(s) and a card goes to
-- Telegram. Nothing is sent without the owner's tap (telegram-webhook).
--
--   social_conversations — one row per customer (Messenger PSID): name, the ad
--                          they came from (if any) → product + country, and when
--                          they last wrote (Meta allows replies for 24 hours).
--   social_messages      — every message in or out. Inbound rows also hold the
--                          AI draft, its card and what was done. Approved /
--                          edited replies steer future drafts.
-- Only the edge functions (service role) write these tables.
-- ============================================================

create table if not exists public.social_conversations (
  psid              text primary key,
  name              text,
  ad_post_id        text,
  product           text,
  market            text,
  product_guessed   boolean not null default true,
  last_customer_at  timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table if not exists public.social_messages (
  key                  bigint generated always as identity primary key, -- short id for Telegram buttons
  mid                  text unique,                                      -- Messenger message id
  psid                 text not null references public.social_conversations(psid) on delete cascade,
  direction            text not null check (direction in ('in', 'out')),
  source               text not null default 'customer', -- customer | agent (sent after approval) | inbox (you, from Facebook) | auto (Meta Instant reply)
  text                 text,
  sent_at              timestamptz not null default now(),
  -- drafting (inbound rows)
  status               text,          -- new | pending | done | superseded | answered_elsewhere | error
  category             text,
  draft_reply          text,
  ai_reason            text,
  model                text,
  error                text,
  replied_text         text,
  replied_edited       boolean not null default false,
  replied_at           timestamptz,
  skipped_at           timestamptz,
  telegram_message_id  bigint
);
create index if not exists social_messages_thread_idx on public.social_messages (psid, sent_at desc);
create index if not exists social_messages_tg_idx on public.social_messages (telegram_message_id);
create index if not exists social_messages_examples_idx on public.social_messages (replied_at desc) where replied_text is not null;

alter table public.social_conversations enable row level security;
alter table public.social_messages enable row level security;
drop policy if exists sconv_select on public.social_conversations;
create policy sconv_select on public.social_conversations for select using (public.current_staff_role() in ('admin', 'manager'));
drop policy if exists smsg_select on public.social_messages;
create policy smsg_select on public.social_messages for select using (public.current_staff_role() in ('admin', 'manager'));
-- No write policies: only the edge functions (service role) write.
