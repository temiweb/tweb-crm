// ============================================================
// telegram-webhook — the owner's approvals for ad comments and inbox replies.
// Receives button taps (and typed replies) from the Telegram group and
// carries them out on Facebook: public reply, private message, hide, delete
// (comments) and Messenger replies (inbox, within Meta's 24-hour window).
// Only the approver's Telegram account is obeyed.
//
// Deploy with "Verify JWT" OFF (Telegram calls it). Auth = the secret token
// Telegram sends in X-Telegram-Bot-Api-Secret-Token (set by ?setup=).
//
//   GET  ?setup=<TELEGRAM_WEBHOOK_SECRET>  one-time: point the bot at this function
//   POST                                   Telegram updates
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (auto), META_SYSTEM_TOKEN,
// TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_CHAT_ID (alerts).
// Optional overrides: META_PAGE_ID, META_GRAPH_VERSION,
// TELEGRAM_COMMENTS_CHAT_ID, TELEGRAM_INBOX_CHAT_ID, TELEGRAM_APPROVER_ID.
// ============================================================

const env = (k: string, d = "") => (Deno.env.get(k) ?? d).trim() || d;
const SUPABASE_URL = env("SUPABASE_URL");
const SERVICE_ROLE = env("SUPABASE_SERVICE_ROLE_KEY");
const SYSTEM_TOKEN = env("META_SYSTEM_TOKEN").replace(/^Bearer\s+/i, "");
const PAGE_ID = env("META_PAGE_ID", "972627239274788");
const GRAPH = `https://graph.facebook.com/${env("META_GRAPH_VERSION", "v23.0")}`;
const TG_TOKEN = env("TELEGRAM_BOT_TOKEN");
const TG_SECRET = env("TELEGRAM_WEBHOOK_SECRET");
const TG_COMMENTS_CHAT = env("TELEGRAM_COMMENTS_CHAT_ID", "-5351414879");
const TG_INBOX_CHAT = env("TELEGRAM_INBOX_CHAT_ID", TG_COMMENTS_CHAT); // same group unless split
// Needs Meta's pages_messaging approval (App Review); off until then. Keep in step with fb-comments-webhook.
const PRIVATE_ON = env("PRIVATE_MESSAGES", "off").toLowerCase() === "on";
const APPROVER = env("TELEGRAM_APPROVER_ID", "749675289");
const enc = encodeURIComponent;

const json = (s: number, o: unknown) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });

// Inline alert (kept in sync with _shared/alert.ts) — never throws.
async function alert(level: "info" | "warn" | "error", message: string): Promise<void> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN"), chatId = Deno.env.get("TELEGRAM_CHAT_ID");
  if (!token || !chatId) { console.error(`[alert:${level}] ${message}`); return; }
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 5000);
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text: `${{ info: "ℹ️", warn: "🟠", error: "🔴" }[level]} ${message}` }), signal: ctrl.signal }).finally(() => clearTimeout(t));
  } catch (e) { console.error(`[alert] ${e instanceof Error ? e.message : String(e)}`); }
}

// ── Database ──
const svc = { apikey: SERVICE_ROLE, Authorization: `Bearer ${SERVICE_ROLE}`, "Content-Type": "application/json" };
// deno-lint-ignore no-explicit-any
async function db(path: string, init: RequestInit = {}): Promise<any> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...svc, ...(init.headers ?? {}) } });
  if (!r.ok) throw new Error(`db ${path.split("?")[0]} ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
const patchComment = (key: number, data: Record<string, unknown>) =>
  db(`social_comments?key=eq.${key}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(data) });
// Claim a one-time action (e.g. replied_at) so a double tap can't post twice.
async function claim(key: number, field: string): Promise<boolean> {
  const rows = await db(`social_comments?key=eq.${key}&${field}=is.null`, {
    method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ [field]: new Date().toISOString() }),
  });
  return Array.isArray(rows) && rows.length > 0;
}

// ── Meta Graph API ──
let pageTokenCache: string | null = null;
async function pageToken(): Promise<string> {
  if (pageTokenCache) return pageTokenCache;
  const r = await fetch(`${GRAPH}/${PAGE_ID}?fields=access_token`, { headers: { Authorization: `Bearer ${SYSTEM_TOKEN}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Meta page token: ${j?.error?.message ?? r.status}`);
  return (pageTokenCache = j.access_token as string);
}
// deno-lint-ignore no-explicit-any
async function graph(path: string, init: RequestInit = {}): Promise<any> {
  const r = await fetch(`${GRAPH}/${path}`, { ...init, headers: { Authorization: `Bearer ${await pageToken()}`, ...(init.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Facebook said: ${j?.error?.message ?? r.status}`);
  return j;
}

// Until Meta approves pages_messaging (App Review), the bot can't message
// customers: say what to do instead of showing Meta's error.
function explain(e: unknown, where: "inbox" | "typed" | "comment"): string {
  const m = e instanceof Error ? e.message : String(e);
  if (!/pages_messaging|admins, developers or testers/i.test(m)) return m;
  return where === "inbox" ? "Facebook hasn't approved the bot to send messages yet. Tap 📋 Copy reply, then 💬 Open inbox and paste it there. The card closes by itself."
    : where === "typed" ? "Facebook hasn't approved the bot to send messages yet. Copy your message and paste it in your Facebook inbox (💬 Open inbox). The card closes by itself."
    : "Facebook hasn't approved the bot to send private messages yet. Send it from your Facebook inbox for now.";
}

// ── Telegram ──
// deno-lint-ignore no-explicit-any
async function tg(method: string, body: Record<string, unknown>): Promise<any> {
  const r = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok && !/message is not modified/i.test(j?.description ?? "")) throw new Error(`Telegram ${method}: ${j?.description ?? r.status}`);
  return j.result;
}

// ── Card (KEEP IN SYNC with fb-comments-webhook/index.ts) ──
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const ACTION_LABEL: Record<string, string> = {
  reply: "Reply", reply_and_private: "Reply + private message", private_and_hide: "Private message + hide",
  hide: "Hide", delete: "Delete", ignore: "No reply needed",
};
function ago(iso: string | null): string {
  if (!iso) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}
// deno-lint-ignore no-explicit-any
function renderCard(c: any, confirmDelete = false): { text: string; reply_markup?: unknown } {
  const closed = c.status === "done" || c.status === "ignored" || !!c.deleted_at || !!c.skipped_at;
  const L: string[] = [];
  const flag = c.market === "ghana" ? "🇬🇭 " : c.market === "nigeria" ? "🇳🇬 " : "";
  L.push(`${closed ? "☑️" : "🆕"} 💬 <b>Ad comment</b> · ${flag}${esc(c.product || "Unknown product")}${c.product_guessed ? " <i>(guessed)</i>" : ""}`);
  L.push(`👤 ${esc(c.from_name || "Someone")} · ${ago(c.commented_at || c.received_at)}`);
  if (c.parent_message) L.push(`↪️ <i>replying to:</i> "${esc(String(c.parent_message).slice(0, 300))}"`);
  L.push(`💬 "${esc(String(c.message || "").slice(0, 1200))}"`);
  L.push("");
  if (c.error) L.push(`⚠️ ${esc(c.error).slice(0, 300)}`);
  if (c.category) L.push(`🤖 <i>${esc(c.category.replace(/_/g, " "))}</i> → <b>${esc(ACTION_LABEL[c.proposed_action] || c.proposed_action || "")}</b>`);
  if (c.draft_reply) L.push(`<b>Reply:</b> ${esc(c.draft_reply)}`);
  if (c.draft_private) L.push(`<b>Private:</b> ${esc(c.draft_private)}`);
  if (c.ai_reason) L.push(`<i>Why: ${esc(c.ai_reason)}</i>`);
  const done: string[] = [];
  if (c.replied_at) done.push(`✅ Replied${c.replied_edited ? " (your wording)" : ""}: "${esc(String(c.replied_text || "").slice(0, 300))}"`);
  if (c.private_at) done.push(`💬 Private message sent${c.private_text && c.private_text !== c.draft_private ? ` (your wording): "${esc(String(c.private_text).slice(0, 300))}"` : ""}`);
  if (c.hidden_at) done.push("🙈 Hidden");
  if (c.deleted_at) done.push("🗑 Deleted");
  if (c.skipped_at) done.push("⏭ Skipped");
  if (done.length) L.push("", ...done);
  if (!closed) L.push("", `<i>↩️ Reply to this message to post your own wording${PRIVATE_ON ? ' (start with "pm" to send it privately)' : ""}.</i>`);
  const text = L.join("\n").slice(0, 4000);
  if (closed) return { text, reply_markup: { inline_keyboard: [] } };
  const k = c.key;
  if (confirmDelete) return { text, reply_markup: { inline_keyboard: [[{ text: "🗑 Yes, delete permanently", callback_data: `dy:${k}` }, { text: "↩️ Cancel", callback_data: `dc:${k}` }]] } };
  const rows: { text: string; callback_data?: string; url?: string }[][] = [];
  const anyDone = c.replied_at || c.private_at || c.hidden_at;
  if (c.proposed_action && c.proposed_action !== "ignore" && !anyDone) rows.push([{ text: `✅ Approve: ${ACTION_LABEL[c.proposed_action] || c.proposed_action}`, callback_data: `ok:${k}` }]);
  // "…only" buttons just when the suggestion does two things, so you can do one part.
  const r2 = [];
  if (["reply_and_private", "private_and_hide"].includes(c.proposed_action)) {
    if (c.draft_reply && !c.replied_at) r2.push({ text: "📢 Reply only", callback_data: `rp:${k}` });
    if (c.draft_private && !c.private_at) r2.push({ text: "💬 Private only", callback_data: `pm:${k}` });
  }
  if (r2.length) rows.push(r2);
  const r3 = [];
  if (!c.hidden_at) r3.push({ text: "🙈 Hide", callback_data: `hd:${k}` });
  r3.push({ text: "🗑 Delete", callback_data: `dl:${k}` });
  rows.push(r3);
  rows.push([anyDone ? { text: "✔ Done", callback_data: `dn:${k}` } : { text: "⏭ Skip", callback_data: `sk:${k}` },
    ...(c.post_id ? [{ text: "🔗 Open post", url: `https://www.facebook.com/${c.post_id}` }] : [])]);
  return { text, reply_markup: { inline_keyboard: rows } };
}

// ── Inbox card (KEEP IN SYNC with fb-comments-webhook/index.ts) ──
const WINDOW_MS = 24 * 3600 * 1000; // Meta: replies allowed for 24h after the customer's last message
const FB_INBOX = "https://business.facebook.com/latest/inbox/all";
// deno-lint-ignore no-explicit-any
function renderInboxCard(c: any, convo: any, thread: any[]): { text: string; reply_markup?: unknown } {
  const closed = ["done", "superseded", "answered_elsewhere", "ignored"].includes(c.status) || !!c.skipped_at;
  const flag = convo?.market === "ghana" ? "🇬🇭 " : convo?.market === "nigeria" ? "🇳🇬 " : "";
  const left = convo?.last_customer_at ? WINDOW_MS - (Date.now() - new Date(convo.last_customer_at).getTime()) : 0;
  const open = left > 0;
  const L: string[] = [];
  L.push(`${closed ? "☑️" : "🆕"} 📩 <b>Inbox</b> · ${flag}${esc(convo?.product || "Product not known yet")}${convo?.product && convo?.product_guessed ? " <i>(guessed)</i>" : ""}`);
  L.push(`👤 ${esc(convo?.name || "Customer")} · ${ago(c.sent_at)}${closed ? "" : open ? ` · ⏰ ${Math.max(1, Math.floor(left / 3600000))}h left to reply` : " · ⏰ over 24h: reply from your Facebook inbox"}`);
  L.push("", "<i>Chat so far:</i>");
  for (const m of thread.slice(-8)) L.push(`${m.direction === "in" ? "👤" : "🏪"} ${esc(String(m.text || "").slice(0, 300))}`);
  L.push("");
  if (c.error) L.push(`⚠️ ${esc(c.error).slice(0, 300)}`);
  if (c.category) L.push(`🤖 <i>${esc(String(c.category).replace(/_/g, " "))}</i> → <b>${c.draft_reply ? "Reply" : "No reply needed"}</b>`);
  if (c.draft_reply) L.push(`<b>Reply:</b> ${esc(c.draft_reply)}`);
  if (c.ai_reason) L.push(`<i>Why: ${esc(c.ai_reason)}</i>`);
  const done: string[] = [];
  if (c.status === "answered_elsewhere") done.push(`✅ Answered from your Facebook inbox${c.replied_text ? `${c.replied_edited ? " (your wording)" : " (the draft)"}: "${esc(String(c.replied_text).slice(0, 300))}"` : ""}`);
  else if (c.replied_at) done.push(`✅ Sent${c.replied_edited ? " (your wording)" : ""}: "${esc(String(c.replied_text || "").slice(0, 300))}"`);
  if (c.skipped_at) done.push("⏭ Skipped");
  if (c.status === "superseded") done.push("↪️ They wrote again: see the newer card");
  if (done.length) L.push("", ...done);
  if (!closed) L.push("", "<i>↩️ Reply to this message to send your own wording.</i>");
  const text = L.join("\n").slice(0, 4000);
  if (closed) return { text, reply_markup: { inline_keyboard: [] } };
  const k = c.key;
  const rows: { text: string; callback_data?: string; url?: string; copy_text?: { text: string } }[][] = [];
  const r1: { text: string; callback_data?: string; copy_text?: { text: string } }[] = [];
  if (c.draft_reply && !c.replied_at && open) r1.push({ text: "✅ Send reply", callback_data: `xs:${k}` });
  // Copy, then paste in the Facebook inbox (Telegram allows up to 256 characters).
  if (c.draft_reply && !c.replied_at && String(c.draft_reply).length <= 256) r1.push({ text: "📋 Copy reply", copy_text: { text: String(c.draft_reply) } });
  if (r1.length) rows.push(r1);
  rows.push([c.replied_at ? { text: "✔ Done", callback_data: `xd:${k}` } : { text: "⏭ Skip", callback_data: `xk:${k}` }, { text: "💬 Open inbox", url: FB_INBOX }]);
  return { text, reply_markup: { inline_keyboard: rows } };
}
// The last 12 messages with a customer, oldest first.
// deno-lint-ignore no-explicit-any
async function loadThread(psid: string): Promise<any[]> {
  const rows = await db(`social_messages?psid=eq.${enc(psid)}&select=direction,source,text,sent_at&order=sent_at.desc&limit=12`);
  return (rows ?? []).reverse();
}
// ── end inbox card ──

// ── Facebook actions ──
// deno-lint-ignore no-explicit-any
type Row = any;
async function doReply(c: Row, text: string, edited: boolean): Promise<void> {
  if (!text?.trim()) throw new Error("There's no reply text to post.");
  if (!(await claim(c.key, "replied_at"))) return; // already replied
  try {
    await graph(`${c.comment_id}/comments`, { method: "POST", body: new URLSearchParams({ message: text.trim() }) });
    await patchComment(c.key, { replied_text: text.trim(), replied_edited: edited });
  } catch (e) { await patchComment(c.key, { replied_at: null }); throw e; }
}
async function doPrivate(c: Row, text: string): Promise<void> {
  if (!text?.trim()) throw new Error("There's no private message to send.");
  if (!(await claim(c.key, "private_at"))) return; // already sent
  try {
    await graph(`${PAGE_ID}/messages`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipient: { comment_id: c.comment_id }, message: { text: text.trim() } }),
    });
    await patchComment(c.key, { private_text: text.trim() });
  } catch (e) { await patchComment(c.key, { private_at: null }); throw e; }
}
async function doHide(c: Row): Promise<void> {
  if (c.hidden_at) return;
  await graph(`${c.comment_id}`, { method: "POST", body: new URLSearchParams({ is_hidden: "true" }) });
  await patchComment(c.key, { hidden_at: new Date().toISOString() });
}
async function doDelete(c: Row): Promise<void> {
  if (c.deleted_at) return;
  await graph(`${c.comment_id}`, { method: "DELETE" });
  await patchComment(c.key, { deleted_at: new Date().toISOString(), status: "done" });
}

async function loadByKey(key: number): Promise<Row | null> {
  const rows = await db(`social_comments?key=eq.${key}&select=*`);
  return rows?.[0] ?? null;
}
async function refreshCard(c: Row, confirmDelete = false): Promise<void> {
  if (!c?.telegram_message_id) return;
  const card = renderCard(c, confirmDelete);
  await tg("editMessageText", { chat_id: TG_COMMENTS_CHAT, message_id: c.telegram_message_id, parse_mode: "HTML", disable_web_page_preview: true, text: card.text, reply_markup: card.reply_markup });
}

// ── Inbox (Messenger) actions ──
const patchMsg = (key: number, data: Record<string, unknown>) =>
  db(`social_messages?key=eq.${key}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(data) });
async function loadMsg(key: number): Promise<Row | null> {
  const rows = await db(`social_messages?key=eq.${key}&select=*`);
  return rows?.[0] ?? null;
}
async function loadConvo(psid: string): Promise<Row | null> {
  const rows = await db(`social_conversations?psid=eq.${enc(psid)}&select=*`);
  return rows?.[0] ?? null;
}
const INBOX_CLOSED = ["done", "superseded", "answered_elsewhere", "ignored"];
async function sendInbox(m: Row, text: string, edited: boolean): Promise<void> {
  const body = String(text ?? "").trim();
  if (!body) throw new Error("There's no reply text to send.");
  const convo = await loadConvo(m.psid);
  const lastAt = convo?.last_customer_at ? new Date(convo.last_customer_at).getTime() : 0;
  if (Date.now() - lastAt >= WINDOW_MS) throw new Error("It's over 24 hours since their last message, so Facebook won't let the bot reply. Reply from your Facebook inbox.");
  // Claim first so a double tap can't send twice.
  const claimed = await db(`social_messages?key=eq.${m.key}&replied_at=is.null`, {
    method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ replied_at: new Date().toISOString() }),
  });
  if (!Array.isArray(claimed) || !claimed.length) return; // already sent
  try {
    const r = await graph(`${PAGE_ID}/messages`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipient: { id: m.psid }, messaging_type: "RESPONSE", message: { text: body } }),
    });
    await db(`social_messages?on_conflict=mid`, { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify([{ mid: r?.message_id ?? null, psid: m.psid, direction: "out", source: "agent", text: body, sent_at: new Date().toISOString() }]) });
  } catch (e) { await patchMsg(m.key, { replied_at: null }); throw e; }
  await patchMsg(m.key, { replied_text: body, replied_edited: edited, status: "done", error: null });
}
async function refreshInboxCard(m: Row): Promise<void> {
  if (!m?.telegram_message_id) return;
  const [convo, thread] = await Promise.all([loadConvo(m.psid), loadThread(m.psid)]);
  const card = renderInboxCard(m, convo, thread);
  await tg("editMessageText", { chat_id: TG_INBOX_CHAT, message_id: m.telegram_message_id, parse_mode: "HTML", disable_web_page_preview: true, text: card.text, reply_markup: card.reply_markup });
}
async function onInboxCallback(code: string, key: number, answer: (t: string, a?: boolean) => Promise<unknown>): Promise<void> {
  const m = Number.isFinite(key) ? await loadMsg(key) : null;
  if (!m) { await answer("This message isn't in the log any more.", true); return; }
  try {
    switch (code) {
      case "xs":
        if (INBOX_CLOSED.includes(m.status) && !m.replied_at) { await refreshInboxCard(m); await answer("This card is closed.", true); return; }
        if (!m.draft_reply) throw new Error("There's no draft to send. Reply to the card with your own wording.");
        await sendInbox(m, m.draft_reply, false);
        break;
      case "xk": await patchMsg(key, { skipped_at: new Date().toISOString(), status: "done" }); break;
      case "xd": await patchMsg(key, { status: "done" }); break;
      default: await answer("Unknown button."); return;
    }
    await refreshInboxCard(await loadMsg(key));
    await answer("Done ✓");
  } catch (e) {
    const msg = explain(e, "inbox");
    await patchMsg(key, { error: msg.slice(0, 500) }).catch(() => {});
    await refreshInboxCard(await loadMsg(key)).catch(() => {});
    await answer(msg.slice(0, 190), true);
  }
}

// deno-lint-ignore no-explicit-any
async function onCallback(q: any): Promise<void> {
  const answer = (text: string, show_alert = false) => tg("answerCallbackQuery", { callback_query_id: q.id, text, show_alert }).catch(() => {});
  if (String(q.from?.id) !== APPROVER) { await answer("Only the owner can approve these.", true); return; }
  const [code, keyStr] = String(q.data ?? "").split(":");
  const key = Number(keyStr);
  if (code.startsWith("x")) { await onInboxCallback(code, key, answer); return; }
  let c = Number.isFinite(key) ? await loadByKey(key) : null;
  if (!c) { await answer("This comment isn't in the log any more.", true); return; }
  try {
    switch (code) {
      case "ok": // approve the suggested action
        if (c.proposed_action === "delete") { await refreshCard(c, true); await answer("Confirm the delete"); return; }
        if (c.proposed_action === "reply" || c.proposed_action === "reply_and_private") await doReply(c, c.draft_reply, false);
        if (c.proposed_action === "reply_and_private" || c.proposed_action === "private_and_hide") await doPrivate(c, c.draft_private);
        if (c.proposed_action === "private_and_hide" || c.proposed_action === "hide") await doHide(await loadByKey(key));
        await patchComment(key, { status: "done", error: null });
        break;
      case "rp": await doReply(c, c.draft_reply, false); break;
      case "pm": await doPrivate(c, c.draft_private); break;
      case "hd": await doHide(c); break;
      case "dl": await refreshCard(c, true); await answer("Confirm the delete"); return;
      case "dy": await doDelete(c); break;
      case "dc": break; // cancel delete: just redraw
      case "sk": await patchComment(key, { skipped_at: new Date().toISOString(), status: "done" }); break;
      case "dn": await patchComment(key, { status: "done" }); break;
      default: await answer("Unknown button."); return;
    }
    c = await loadByKey(key);
    await refreshCard(c);
    await answer("Done ✓");
  } catch (e) {
    const msg = explain(e, "comment");
    await patchComment(key, { error: msg.slice(0, 500) }).catch(() => {});
    await refreshCard({ ...(await loadByKey(key)) }).catch(() => {});
    await answer(msg.slice(0, 190), true);
  }
}

// A typed reply to a card = the owner's own wording.
// Comment cards: "pm ..." = send privately. Inbox cards: it's sent to the customer.
// deno-lint-ignore no-explicit-any
async function onMessage(m: any): Promise<void> {
  const chat = String(m.chat?.id);
  if (String(m.from?.id) !== APPROVER) return;
  const replyTo = m.reply_to_message?.message_id;
  const text = String(m.text ?? "").trim();
  if (!replyTo || !text) return;
  const warn = (msg: string) => tg("sendMessage", { chat_id: chat, reply_to_message_id: m.message_id, text: `⚠️ Not sent: ${msg}` }).catch(() => {});
  if (chat === TG_INBOX_CHAT) {
    const [im] = await db(`social_messages?telegram_message_id=eq.${replyTo}&select=*`) ?? [];
    if (im) {
      try {
        if (im.replied_at) throw new Error("A reply was already sent from this card. Reply from your Facebook inbox to send more.");
        await sendInbox(im, text.replace(/^pm\b[:\s-]*/i, ""), true);
        await refreshInboxCard(await loadMsg(im.key));
      } catch (e) { await warn(explain(e, "typed")); }
      return;
    }
  }
  if (chat !== TG_COMMENTS_CHAT) return;
  const rows = await db(`social_comments?telegram_message_id=eq.${replyTo}&select=*`);
  const c = rows?.[0];
  if (!c) return;
  const isPrivate = /^pm\b/i.test(text);
  const body = isPrivate ? text.replace(/^pm\b[:\s-]*/i, "").trim() : text;
  try {
    if (isPrivate) await doPrivate(c, body); else await doReply(c, body, true);
    await refreshCard(await loadByKey(c.key));
  } catch (e) {
    const msg = explain(e, "comment");
    await tg("sendMessage", { chat_id: TG_COMMENTS_CHAT, reply_to_message_id: m.message_id, text: `⚠️ Not sent: ${msg}` }).catch(() => {});
  }
}

export async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.has("setup")) {
    if (!TG_SECRET || url.searchParams.get("setup") !== TG_SECRET) return json(403, { ok: false, error: "forbidden" });
    try {
      const r = await tg("setWebhook", {
        url: `${SUPABASE_URL}/functions/v1/telegram-webhook`, secret_token: TG_SECRET,
        allowed_updates: ["callback_query", "message"], drop_pending_updates: true,
      });
      return json(200, { ok: true, webhook_set: r });
    } catch (e) { return json(502, { ok: false, error: e instanceof Error ? e.message : String(e) }); }
  }
  if (req.method !== "POST") return json(405, { ok: false });
  if (!TG_SECRET || req.headers.get("x-telegram-bot-api-secret-token") !== TG_SECRET) return json(401, { ok: false });

  // deno-lint-ignore no-explicit-any
  let update: any;
  try { update = await req.json(); } catch { return json(200, { ok: true }); }
  try {
    if (update.callback_query) await onCallback(update.callback_query);
    else if (update.message) await onMessage(update.message);
  } catch (e) {
    await alert("error", `telegram-webhook: ${e instanceof Error ? e.message : String(e)}`);
  }
  // Always 200 so Telegram doesn't redeliver the same tap.
  return json(200, { ok: true });
}

if (!Deno.env.get("NO_SERVE")) Deno.serve(handler);
