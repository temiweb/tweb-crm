import { useState, useEffect, useMemo, useRef, Fragment } from "react";
import { createPortal } from "react-dom";
import { cleanPhone, parsePackage, waLink } from "./lib/order-utils";
import {
  LayoutDashboard, ClipboardList, Boxes, Truck, MessageSquare,
  Search, Bell, ChevronDown, PanelLeftClose, PanelLeftOpen,
  Phone, MessageCircle, Plus, ArrowUpRight, ArrowDownRight,
  Store, RefreshCw, LogOut, Upload, Download, Users, Pencil, Trash2, X,
  Package, TrendingUp, Wallet, CheckCircle2, Clock, Filter,
  Copy, UserPlus, AlertTriangle, Archive, RotateCcw, Menu
} from "lucide-react";

/*
 * INFINISTORES CRM v5 — Supabase Edition
 * Design system v2: deep-green command rail + delivery funnel.
 * Real-time database, multi-device, mobile-first.
 */

// Env vars override (used by local .env to point at staging); production has
// none set on Vercel, so it falls back to the hardcoded prod values below.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "https://amdcmtfuytnplrzxabip.supabase.co";
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY || "sb_publishable_vQ7vHaXXhmLprI6Ph07cDA_wbXkLhB2";

// ═══════════════════════════════════════════════
// SUPABASE CLIENT (lightweight, no SDK needed)
// ═══════════════════════════════════════════════

// Current user's access token (set after login); data calls use it as the
// bearer so RLS can scope by user. Falls back to the anon key when logged out.
let authToken = null;

async function responseError(r, fallback) {
  const body = await r.json().catch(() => null);
  return body?.message || body?.details || body?.hint || fallback;
}

const maxTs = (rows) => { let m = null; (rows || []).forEach(o => { const u = o.updated_at || o.created_at; if (u && (!m || u > m)) m = u; }); return m; };

const sb = {
  get headers() { return { "apikey": SUPABASE_KEY, "Authorization": `Bearer ${authToken || SUPABASE_KEY}`, "Content-Type": "application/json", "Prefer": "return=representation" }; },
  async fetch(url, options = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const r = await fetch(url, { ...options, signal: ctrl.signal });
      clearTimeout(timer);
      return r;
    } catch (e) {
      clearTimeout(timer);
      if (e.name === "AbortError") throw new Error("Request timed out — check your connection.");
      throw new Error("Connection lost — check your internet and try again.");
    }
  },
  async query(table, params = "") {
    const r = await this.fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, { headers: this.headers });
    if (!r.ok) throw new Error(`Failed to load ${table} (${r.status})`);
    return r.json();
  },
  async queryAll(table, params = "") {
    // Supabase caps single requests at 1000 rows — page through until exhausted
    const pageSize = 1000;
    let all = [];
    let offset = 0;
    while (true) {
      const r = await this.fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, {
        headers: { ...this.headers, "Range-Unit": "items", "Range": `${offset}-${offset + pageSize - 1}` }
      });
      if (!r.ok) throw new Error(`Failed to load ${table} (${r.status})`);
      const rows = await r.json();
      all = all.concat(rows);
      if (rows.length < pageSize) break;
      offset += pageSize;
    }
    return all;
  },
  async count(table, params = "") {
    const query = `${params}${params ? "&" : ""}select=id`;
    const r = await this.fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, { method: "HEAD", headers: { ...this.headers, Prefer: "count=exact" } });
    if (!r.ok) throw new Error(`Failed to count ${table} (${r.status})`);
    const total = r.headers.get("content-range")?.split("/").pop();
    return total && total !== "*" ? +total : null;
  },
  async insert(table, data) {
    const r = await this.fetch(`${SUPABASE_URL}/rest/v1/${table}`, { method: "POST", headers: this.headers, body: JSON.stringify(Array.isArray(data) ? data : [data]) });
    if (!r.ok) { const e = await r.text(); throw new Error(`Failed to save (${r.status}): ${e}`); }
    return r.json();
  },
  async update(table, match, data) {
    const params = Object.entries(match).map(([k, v]) => `${k}=eq.${v}`).join("&");
    const r = await this.fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, { method: "PATCH", headers: this.headers, body: JSON.stringify(data) });
    if (!r.ok) throw new Error(await responseError(r, `Failed to update ${table} (${r.status})`));
    return r.json();
  },
  async updateIn(table, column, ids, data) {
    const values = ids.map(id => `"${id}"`).join(",");
    const r = await this.fetch(`${SUPABASE_URL}/rest/v1/${table}?${column}=in.(${values})`, { method: "PATCH", headers: this.headers, body: JSON.stringify(data) });
    if (!r.ok) throw new Error(await responseError(r, `Failed to update ${table} (${r.status})`));
    return r.json();
  },
  async delete(table, match) {
    const params = Object.entries(match).map(([k, v]) => `${k}=eq.${v}`).join("&");
    const r = await this.fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, { method: "DELETE", headers: this.headers });
    if (!r.ok) throw new Error(await responseError(r, `Failed to delete (${r.status})`));
  },
  async deleteIn(table, col, ids) {
    const r = await this.fetch(`${SUPABASE_URL}/rest/v1/${table}?${col}=in.(${ids.map(i => `"${i}"`).join(",")})`, { method: "DELETE", headers: this.headers });
    if (!r.ok) throw new Error(await responseError(r, `Failed to delete (${r.status})`));
  },
  async upsert(table, data, onConflict) {
    const q = onConflict ? `?on_conflict=${onConflict}` : "";
    const r = await this.fetch(`${SUPABASE_URL}/rest/v1/${table}${q}`, { method: "POST", headers: { ...this.headers, "Prefer": "return=representation,resolution=merge-duplicates" }, body: JSON.stringify(Array.isArray(data) ? data : [data]) });
    if (!r.ok) { const e = await r.text(); throw new Error(`Failed to save (${r.status}): ${e}`); }
    return r.json();
  },
  async rpc(name, args = {}) {
    const r = await this.fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, { method: "POST", headers: this.headers, body: JSON.stringify(args) });
    if (!r.ok) { const e = await r.text(); throw new Error(`Failed to run ${name} (${r.status}): ${e}`); }
    return r.json();
  }
};

// ═══════════════════════════════════════════════
// AUTH (Supabase Auth via REST — no SDK)
// ═══════════════════════════════════════════════
const AUTH_KEY = "inf-session";
const auth = {
  session: null,
  load() {
    try { const s = JSON.parse(localStorage.getItem(AUTH_KEY)); if (s?.access_token) { this.session = s; authToken = s.access_token; } } catch (e) {}
    return this.session;
  },
  save(d) {
    this.session = d ? { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: d.expires_at, user: d.user } : null;
    authToken = d?.access_token || null;
    if (d) localStorage.setItem(AUTH_KEY, JSON.stringify(this.session)); else localStorage.removeItem(AUTH_KEY);
  },
  async signIn(email, password) {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error_description || d.msg || d.error || "Sign in failed");
    this.save(d);
    return d;
  },
  async refresh() {
    if (!this.session?.refresh_token) return false;
    try {
      const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: this.session.refresh_token }) });
      if (!r.ok) { this.save(null); return false; }
      this.save(await r.json());
      return true;
    } catch (e) { return false; }
  },
  async ensureFresh() {
    if (!this.session) return false;
    const expMs = (this.session.expires_at || 0) * 1000;
    if (Date.now() > expMs - 60000) return await this.refresh();
    return true;
  },
  async getUser() {
    if (!authToken) return null;
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` } });
    if (!r.ok) return null;
    const u = await r.json();
    if (this.session) { this.session.user = u; localStorage.setItem(AUTH_KEY, JSON.stringify(this.session)); }
    return u;
  },
  async recover(email) {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/recover`, { method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.msg || d.error_description || "Could not send the reset email"); }
  },
  async setPassword(password) {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { method: "PUT", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.msg || d.error_description || d.error || "Could not set password");
    return d;
  },
  signOut() { this.save(null); },
};

// Parse the auth tokens an invite/recovery email drops in the URL hash
function parseAuthHash() {
  const h = window.location.hash;
  if (!h || h.length < 2) return null;
  const p = new URLSearchParams(h.slice(1));
  const access_token = p.get("access_token");
  if (!access_token) return null;
  return {
    access_token,
    refresh_token: p.get("refresh_token"),
    expires_at: p.get("expires_at") ? +p.get("expires_at") : Math.floor(Date.now() / 1000) + (+(p.get("expires_in") || 3600)),
    type: p.get("type"),
  };
}

// Role → capability map (drives UI gating; RLS enforces the same server-side)
const CAPS = {
  admin:      { orders: "edit", del: true, inventory: "edit", products: "edit", agents: "edit", analytics: true, staff: true, settings: true },
  manager:    { orders: "edit", del: true, inventory: "edit", products: "edit", agents: "edit", analytics: true, staff: false, settings: true },
  accountant: { orders: "view", del: false, inventory: "view", products: "view", agents: "view", analytics: true, staff: false, settings: false },
  caller:     { orders: "edit", del: false, inventory: "view", products: "view", agents: "view", analytics: false, staff: false, settings: false },
  logistics:  { orders: "view", del: false, inventory: "edit", products: "view", agents: "view", analytics: false, staff: false, settings: false },
  viewer:     { orders: "view", del: false, inventory: "view", products: "view", agents: "view", analytics: false, staff: false, settings: false },
};
const capsFor = role => CAPS[role] || CAPS.viewer;

// ═══════════════════════════════════════════════
// STATUS MODEL — grouped reason-code clusters (visual)
// DB values unchanged; .group drives pill colour + dropdown grouping.
// ═══════════════════════════════════════════════

const GROUPS = [
  { id: "progress", label: "In progress", c: "#1d4ed8" },
  { id: "noreach", label: "Couldn't reach", c: "#475569" },
  { id: "failed", label: "Didn't go through", c: "#b91c1c" },
  { id: "done", label: "Completed", c: "#15673f" },
];

const STATUSES = [
  // In progress
  { value: "pending", label: "Pending", group: "progress", color: "#b45309", bg: "#fff4e8", icon: "⏳" },
  { value: "confirmed", label: "Confirmed", group: "progress", color: "#1d4ed8", bg: "#e8f1ff", icon: "✓" },
  { value: "in_transit", label: "In Transit", group: "progress", color: "#0e7490", bg: "#e0f2fe", icon: "🚚" },
  { value: "call_back", label: "Call Back", group: "progress", color: "#4338ca", bg: "#eef0ff", icon: "📞" },
  { value: "follow_up", label: "Follow Up", group: "progress", color: "#0f766e", bg: "#e6f5f3", icon: "🔁" },
  { value: "postponed", label: "Postponed", group: "progress", color: "#6d28d9", bg: "#f3ecfe", icon: "⏸" },
  // Couldn't reach
  { value: "not_reachable", label: "Not Reachable", group: "noreach", color: "#475569", bg: "#eef1f5", icon: "📵" },
  { value: "number_busy", label: "Number Busy", group: "noreach", color: "#475569", bg: "#eef1f5", icon: "📳" },
  { value: "switched_off", label: "Switched Off", group: "noreach", color: "#475569", bg: "#eef1f5", icon: "📴" },
  { value: "not_answering", label: "Not Answering", group: "noreach", color: "#475569", bg: "#eef1f5", icon: "🔕" },
  { value: "not_available", label: "Not Available", group: "noreach", color: "#475569", bg: "#eef1f5", icon: "🚫" },
  // Didn't go through
  { value: "cancelled", label: "Cancelled", group: "failed", color: "#b91c1c", bg: "#fdecec", icon: "✕" },
  { value: "rejected", label: "Rejected", group: "failed", color: "#9f1239", bg: "#fff1f2", icon: "🙅" },
  { value: "failed_delivery", label: "Failed Delivery", group: "failed", color: "#9f1239", bg: "#fff1f2", icon: "❌" },
  { value: "out_of_stock", label: "Out of Stock", group: "failed", color: "#546e7a", bg: "#eceff1", icon: "📦" },
  // Completed
  { value: "delivered", label: "Delivered", group: "done", color: "#15673f", bg: "#e9f4ee", icon: "✅" },
];

const getStatus = v => STATUSES.find(s => s.value === v) || STATUSES[0];

// ── Phase 7: Caller workflow (feature-flagged; dark in prod until VITE_FEATURE_CALLER=true) ──
const FEATURE_CALLER = import.meta.env.VITE_FEATURE_CALLER === "true";
const STALE_HOURS = 48; // an In Transit order older than this shows on the chase-up list

// status → effectiveness stage (report-only grouping; separate from the dropdown GROUPS)
const STAGE_OF = {
  pending: "in_progress", call_back: "in_progress", postponed: "in_progress", follow_up: "in_progress",
  confirmed: "moving", in_transit: "moving",
  delivered: "delivered",
  not_reachable: "lost_on_call", number_busy: "lost_on_call", switched_off: "lost_on_call",
  not_answering: "lost_on_call", not_available: "lost_on_call", cancelled: "lost_on_call", rejected: "lost_on_call",
  failed_delivery: "lost_on_delivery",
  out_of_stock: "unfulfilled",
};
const CALLER_QUEUE_STATUSES = ["pending", "call_back", "postponed", "follow_up"];

// Delivered but no delivery fee recorded yet = the agent hasn't reported the
// fee and remitted the cash. Entering the fee clears it from the list.
const isUnremitted = o => o.status === "delivered" && !(Number(o.delivery_fee) > 0);
const deliveredWhen = o => o.delivered_at || o.updated_at || o.created_at;

// Add-ons stored on an order → a clean array of { name, qty, total } (tolerant
// of older rows where it may be absent or a JSON string).
function orderAddOns(o) {
  let a = o?.add_ons;
  if (!a) return [];
  if (typeof a === "string") { try { a = JSON.parse(a); } catch { return []; } }
  return Array.isArray(a) ? a.filter(x => x && (Number(x.qty) > 0 || Number(x.total) > 0)) : [];
}

// Partial delivery: recompute add_ons / addon_total for what was ACTUALLY
// delivered. `ordered` is the saved list (the ceiling), `current` the list being
// edited; `name` is set to `qty` delivered. Each total is re-priced at its
// ordered per-unit price; 0 delivered drops the entry; none left → nulls (the
// same "no add-ons" shape the intake writes). Names are kept exactly.
function addOnsDelivered(ordered, current, name, qty) {
  const delivered = ordered.map(a => {
    const n = a.name === name ? qty : (current.find(c => c.name === a.name)?.qty ?? 0);
    const q = Math.max(0, Math.min(Math.round(Number(n) || 0), Math.round(Number(a.qty) || 0)));
    const unit = Number(a.total || 0) / Math.max(1, Number(a.qty) || 1);
    return q > 0 ? { name: a.name, qty: q, total: Math.round(unit * q) } : null;
  }).filter(Boolean);
  return delivered.length
    ? { add_ons: delivered, addon_total: delivered.reduce((s, a) => s + a.total, 0) }
    : { add_ons: null, addon_total: null };
}

// Everything the delivery agent physically hands over: the product, its free
// bonus (products.bonus_product × qty, from the product setting) and any paid
// add-ons — same items merged, e.g. "2 × Car perfume (1 free + 1 add-on)".
function orderItems(o, products = []) {
  // Once delivered, show what was actually delivered (same rule as the stock
  // ledger: delivered qty, falling back to the ordered qty when blank).
  const units = Math.max(1, (o.status === "delivered" && Number(o.actual_qty_delivered)) || Number(o.qty) || 1);
  const items = new Map();
  const add = (name, qty, kind) => {
    const key = (name || "").trim();
    if (!key || !(qty > 0)) return;
    const it = items.get(key) || { name: key, qty: 0, main: 0, free: 0, addon: 0 };
    it.qty += qty; it[kind] += qty;
    items.set(key, it);
  };
  add(o.product, units, "main");
  const prod = products.find(p => p.name === o.product);
  if (prod?.bonus_product && Number(prod.bonus_qty_per_unit) > 0) add(prod.bonus_product, Number(prod.bonus_qty_per_unit) * units, "free");
  orderAddOns(o).forEach(a => add(a.name, Math.max(1, Math.round(Number(a.qty) || 1)), "addon"));
  return [...items.values()].map(i => {
    const parts = [i.main && (i.free || i.addon) ? `${i.main} ordered` : null,
      i.free ? `${i.free} free` : null, i.addon ? `${i.addon} add-on` : null].filter(Boolean);
    const note = parts.length > 1 ? ` (${parts.join(" + ")})` : i.free && !i.main && !i.addon ? " (free)" : i.addon && !i.main && !i.free ? " (add-on)" : "";
    return { ...i, text: `${i.qty} × ${i.name}${note}` };
  });
}

// One order → clean WhatsApp-group payload for the clipboard
function orderClipboard(o, cur, products = []) {
  const wa = cleanPhone(o.whatsapp);
  const stateLabel = o.country === "ghana" ? "Region" : "State";
  const items = orderItems(o, products);
  return [
    `NEW ORDER — ${o.product || ""} x${o.qty || 1}`,
    ...(items.length ? [items.length === 1 ? "Product:" : "Products:", ...items.map(i => `• ${i.text}`)] : []),
    `Name: ${o.name || ""}`,
    `Phone: ${cleanPhone(o.phone)}`,
    wa && wa !== cleanPhone(o.phone) ? `WhatsApp: ${wa}` : null,
    `Address: ${o.address || ""}`,
    o.landmark ? `Landmark: ${o.landmark}` : null,
    o.state ? `${stateLabel}: ${o.state}` : null,
    `Amount to collect: ${cur}${(o.price || 0).toLocaleString()}`,
    o.notes ? `Note: ${o.notes}` : null,
  ].filter(Boolean).join("\n");
}

const WB_STATUS = {
  pending: { label: "Pending", color: "#b45309", bg: "#fff4e8" },
  in_transit: { label: "In transit", color: "#1d4ed8", bg: "#e8f1ff" },
  delivered: { label: "Delivered", color: "#15673f", bg: "#e9f4ee" },
};

// ═══════════════════════════════════════════════
// CONSTANTS & HELPERS
// ═══════════════════════════════════════════════

const NIGERIA_LOCALE = "en-NG";
const NIGERIA_TIME_ZONE = "Africa/Lagos";
const nigeriaDateParts = d => Object.fromEntries(
  new Intl.DateTimeFormat("en-CA", {
    timeZone: NIGERIA_TIME_ZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(d).filter(part => part.type !== "literal").map(part => [part.type, part.value])
);
const nigeriaCalendarNow = () => {
  const p = nigeriaDateParts(new Date());
  return new Date(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
};
const nigeriaCalendarMoment = d => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()) - 60 * 60 * 1000);
const nigeriaDayBoundary = (d, end = false) => nigeriaCalendarMoment(new Date(
  d.getFullYear(), d.getMonth(), d.getDate(), end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0
));
const nigeriaDateKey = d => {
  if (!d || isNaN(new Date(d))) return null;
  const p = nigeriaDateParts(new Date(d));
  return `${p.year}-${p.month}-${p.day}`;
};

// ─── Delivery-date helpers ───
// Parse "MM/DD/YYYY", "YYYY-MM-DD", or anything Date can read → Date | null
function parseDateStr(s) {
  if (!s) return null;
  const mdy = String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) return new Date(+mdy[3], +mdy[1] - 1, +mdy[2]);
  const iso = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3]);
  const d = new Date(s);
  return isNaN(d) ? null : d;
}
// Concrete delivery date for an order: explicit date wins; otherwise derive
// from the "Today"/"Tomorrow" preference relative to when it was ordered.
function deliveryDateOf(o) {
  const explicit = parseDateStr(o.delivery_date);
  if (explicit) return explicit;
  const pref = (o.delivery_pref || "").toLowerCase();
  const base = o.created_at ? new Date(o.created_at) : new Date();
  if (pref.includes("today")) return new Date(base.getFullYear(), base.getMonth(), base.getDate());
  if (pref.includes("tomorrow")) { const d = new Date(base.getFullYear(), base.getMonth(), base.getDate()); d.setDate(d.getDate() + 1); return d; }
  return null;
}
function toISODate(d) {
  if (!d) return "";
  const x = d instanceof Date ? d : parseDateStr(d);
  if (!x || isNaN(x)) return "";
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}
function fmtDate(d) {
  if (!d) return "";
  const x = d instanceof Date ? d : parseDateStr(d);
  if (!x || isNaN(x)) return "";
  return x.toLocaleDateString(NIGERIA_LOCALE, { timeZone: NIGERIA_TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric" });
}
function fmtDateTime(d) {
  if (!d) return "";
  const x = d instanceof Date ? d : new Date(d);
  if (isNaN(x)) return "";
  return x.toLocaleString(NIGERIA_LOCALE, { timeZone: NIGERIA_TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
function fmtMonth(d) {
  const x = d instanceof Date ? d : new Date(d);
  if (isNaN(x)) return "";
  return x.toLocaleDateString(NIGERIA_LOCALE, { timeZone: NIGERIA_TIME_ZONE, month: "short", year: "2-digit" });
}

function fillTpl(tpl, o) {
  const c = o.country === "ghana" ? "GH₵" : "₦";
  return (tpl || "").replace(/{name}/g, o.name || "").replace(/{product}/g, o.product || "").replace(/{address}/g, o.address || "").replace(/{price}/g, o.price ? `${c}${o.price.toLocaleString()}` : "").replace(/{qty}/g, o.qty || "1").replace(/{state}/g, o.state || "").replace(/{agent}/g, o.agent_name || "").replace(/{pack}/g, o.pack_name || "").replace(/{phone}/g, cleanPhone(o.phone) || "").replace(/{notes}/g, o.notes || "");
}

function parseCSV(text) {
  const rows = []; let row = []; let field = ""; let inQ = false; let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (inQ) { if (ch === '"') { if (text[i+1] === '"') { field += '"'; i += 2; } else { inQ = false; i++; } } else { field += ch; i++; } }
    else { if (ch === '"') { inQ = true; i++; } else if (ch === ',') { row.push(field); field = ""; i++; } else if (ch === '\r' || ch === '\n') { row.push(field); field = ""; if (row.some(f => f.trim())) rows.push(row); row = []; if (ch === '\r' && text[i+1] === '\n') i++; i++; } else { field += ch; i++; } }
  }
  row.push(field); if (row.some(f => f.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const hdrs = rows[0].map(h => h.trim());
  return rows.slice(1).map(v => { const o = {}; hdrs.forEach((h, j) => { o[h] = (v[j] || "").trim(); }); return o; });
}

function csvToDbRows(rows, forceCountry) {
  if (!rows.length) return [];
  const country = forceCountry || (Object.keys(rows[0]).some(k => k === "Your Region") ? "ghana" : "nigeria");
  return rows.map(r => {
    const pkg = parsePackage(r["Select A Package"] || "", country);
    const wa = r["Other Phone Number (Or Whatsapp Number)"] || r["Phone Number (To Confirm Your Order)"] || "";
    const state = country === "ghana" ? (r["Your Region"] || "") : (r["Your State"] || "");
    return {
      name: (r["Your Name"] || "").trim(), phone: r["Phone Number (To Confirm Your Order)"] || "", whatsapp: wa,
      address: (r["Full Delivery Address"] || "").replace(/[\r\n]+/g, ", "), state,
      product: r["Product Name"] || "Net Repair Tape", pack_name: pkg.packName, qty: pkg.qty, price: pkg.price,
      delivery_pref: r["When would you like to receive your order?"] || "", delivery_date: r["Delivery Date"] || "",
      payment_option: r["Payment Option"] || "", notes: (r["Additional Notes"] || "").replace(/[\r\n]+/g, " "),
      status: "pending", agent_id: null, agent_name: "", country,
      delivery_fee: 0, actual_qty_delivered: pkg.qty, actual_price_collected: pkg.price,
    };
  });
}

// ═══════════════════════════════════════════════
// THEME (aligned to design-system v2 tokens)
// ═══════════════════════════════════════════════
const T = {
  bg: "#f4f7f4",
  surface: "#FFFFFF", surfaceAlt: "#f4f7f4", surfaceHover: "#eef2ef",
  accent: "#1a7a4c", accentDark: "#15673f", accentLight: "#e9f4ee", accentMid: "#d2e8db",
  text: "#0c1b14", textMuted: "#6f7d75", textLight: "#94a3b8",
  border: "#e6ebe7", borderLight: "#eef2ef",
  danger: "#b91c1c", dangerBg: "#fdecec",
  warning: "#b45309", warningBg: "#fff4e8",
  whatsapp: "#1a8a4f",
  r: "12px", rs: "10px", rl: "14px",
  sh: "0 1px 2px rgba(12,27,20,.04),0 1px 3px rgba(12,27,20,.05)",
  shm: "0 4px 12px rgba(12,27,20,.08), 0 1px 3px rgba(12,27,20,.04)",
  shl: "0 10px 34px rgba(12,27,20,.16), 0 4px 12px rgba(12,27,20,.08)",
  f: "'DM Sans',system-ui,-apple-system,Segoe UI,Roboto,sans-serif",
  fd: "'Montserrat','DM Sans',sans-serif",
};

// Demand-relative stock signal shown on an order (state × product).
// signal = { kind: "ok"|"short"|"none"|"noagent", supply, demand, state }
function StockBadge({ signal }) {
  if (!signal) return null;
  const meta = {
    ok:      { bg: T.accentLight, color: T.accentDark, text: `In stock · ${signal.supply}` },
    short:   { bg: T.warningBg,   color: T.warning,    text: `Low · ${signal.supply} left, ${signal.demand} needed` },
    none:    { bg: T.dangerBg,    color: T.danger,     text: "Out of stock" },
    noagent: { bg: T.surfaceAlt,  color: T.textMuted,  text: `No agent in ${signal.state || "state"}` },
  }[signal.kind];
  if (!meta) return null;
  return <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "11px", fontWeight: 700, color: meta.color, background: meta.bg, padding: "2px 8px", borderRadius: "6px", whiteSpace: "nowrap" }}><span style={{ width: "6px", height: "6px", borderRadius: "50%", background: meta.color, flexShrink: 0 }} />{meta.text}</span>;
}

// ── CSV export (dependency-free; opens in Excel / Google Sheets) ──
function csvCell(v) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCSV(columns, rows) {
  const head = columns.map(c => csvCell(c.label)).join(",");
  const body = rows.map(r => columns.map(c => csvCell(c.get(r))).join(",")).join("\n");
  return head + "\n" + body;
}
function downloadCSV(filename, csv) {
  // Leading BOM so Excel reads UTF-8 (naira sign, accented names) correctly.
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

// ── Google Places Autocomplete (Ghana address correction) ──
// Loads the Maps JS lazily, once, only if VITE_GOOGLE_MAPS_KEY is set.
// With no key it degrades to a plain input, so nothing breaks without it.
const GMAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY;
let __gmapsPromise = null;
function loadGoogleMaps() {
  if (!GMAPS_KEY) return Promise.reject(new Error("no-key"));
  if (window.google?.maps?.places) return Promise.resolve(window.google.maps);
  if (__gmapsPromise) return __gmapsPromise;
  __gmapsPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GMAPS_KEY)}&libraries=places&loading=async`;
    s.async = true; s.defer = true;
    s.onload = () => resolve(window.google?.maps);
    s.onerror = () => reject(new Error("gmaps-load-failed"));
    document.head.appendChild(s);
  });
  return __gmapsPromise;
}

// Text input with Ghana-restricted place autocomplete, using the current
// Places "AutocompleteSuggestion" data API (the classic Autocomplete widget
// is blocked for new Google customers). Keeps our own controlled input and
// renders a custom dropdown positioned fixed (so a table row can't clip it).
// Degrades to a plain input when no key is set or Maps fails to load.
function AddressAutocomplete({ value, onChange, placeholder, style, country = "gh", onPlace }) {
  const inputRef = useRef(null);
  const libRef = useRef(null);
  const tokenRef = useRef(null);
  const debRef = useRef(null);
  const [sugs, setSugs] = useState([]);
  const [rect, setRect] = useState(null);

  useEffect(() => {
    if (!GMAPS_KEY) return;
    let cancelled = false;
    loadGoogleMaps().then(async () => {
      const places = await window.google.maps.importLibrary("places");
      if (cancelled) return;
      libRef.current = places;
      tokenRef.current = new places.AutocompleteSessionToken();
    }).catch(() => { /* no key / blocked — stays a plain input */ });
    return () => { cancelled = true; clearTimeout(debRef.current); };
  }, []);

  const runQuery = (text) => {
    if (!libRef.current?.AutocompleteSuggestion || !text || text.trim().length < 3) { setSugs([]); return; }
    clearTimeout(debRef.current);
    debRef.current = setTimeout(async () => {
      try {
        const { suggestions } = await libRef.current.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: text, includedRegionCodes: [country], sessionToken: tokenRef.current,
        });
        setSugs((suggestions || []).slice(0, 6));
        if (inputRef.current) setRect(inputRef.current.getBoundingClientRect());
      } catch (e) { console.warn("[gh-autocomplete]", e?.message || e); setSugs([]); }
    }, 300);
  };

  const pick = async (s) => {
    const text = s?.placePrediction?.text?.text || "";
    if (text) onChange(text);
    setSugs([]);
    // The picked place's coordinates (ends the billing session).
    if (onPlace && s?.placePrediction?.toPlace) {
      try {
        const place = s.placePrediction.toPlace();
        await place.fetchFields({ fields: ["location"] });
        const lat = place.location?.lat?.(), lng = place.location?.lng?.();
        if (Number.isFinite(lat) && Number.isFinite(lng)) onPlace({ lat, lng, label: text });
      } catch (e) { console.warn("[gh-autocomplete] place location", e?.message || e); }
    }
    if (libRef.current) tokenRef.current = new libRef.current.AutocompleteSessionToken(); // fresh billing session
  };

  return <>
    <input ref={inputRef} value={value} placeholder={placeholder} autoComplete="off" style={style}
      onFocus={() => runQuery(value)}
      onChange={e => { onChange(e.target.value); runQuery(e.target.value); }}
      onBlur={() => setTimeout(() => setSugs([]), 150)} />
    {sugs.length > 0 && rect && createPortal(
      <div style={{ position: "fixed", zIndex: 99999, top: rect.bottom + 2, left: rect.left, width: rect.width, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rs, boxShadow: T.shl, maxHeight: "220px", overflowY: "auto" }}>
        {sugs.map((s, i) => <div key={i} onMouseDown={() => pick(s)} style={{ padding: "8px 10px", fontSize: "12px", cursor: "pointer", color: T.text, borderTop: i ? `1px solid ${T.borderLight}` : "none" }}>{s?.placePrediction?.text?.text}</div>)}
      </div>, document.body)}
  </>;
}

// ── Exact customer location (VDL requirement) ──
// A Ghana order needs a pin (lat/lng) or a GhanaPostGPS digital address
// before it's approved.
const inGhanaBox = (lat, lng) => lat >= 4.5 && lat <= 11.3 && lng >= -3.4 && lng <= 1.3;
const round6 = n => Math.round(n * 1e6) / 1e6;
// A pasted WhatsApp location, Google Maps link, "lat, lng" or digital address.
function parseGhLocation(raw) {
  const t = String(raw || "").trim();
  if (!t) return null;
  const da = t.toUpperCase().replace(/\s+/g, "").match(/^([A-Z]{2})-?(\d{3,4})-?(\d{4})$/);
  if (da) return { digital: `${da[1]}-${da[2]}-${da[3]}` };
  if (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(t)) return { error: "Short Google links can't be read here. Open the link, then copy the long address from the browser bar, or the coordinates." };
  let s = t; try { s = decodeURIComponent(t); } catch { /* keep as typed */ }
  const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/)
    || s.match(/[?&](?:q|query|ll|destination|center)=(?:loc:)?(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/)
    || s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
    || s.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);
  if (!m) return { error: "No location found. Paste a WhatsApp location, a Google Maps link, coordinates (5.6037, -0.1870) or a digital address (GA-123-4567)." };
  const lat = Number(m[1]), lng = Number(m[2]);
  if (!inGhanaBox(lat, lng)) return { error: "That point isn't in Ghana. Check the link." };
  return { lat: round6(lat), lng: round6(lng) };
}
const savedGhPin = v => (v?.gh_lat != null && v?.gh_lng != null) ? { lat: Number(v.gh_lat), lng: Number(v.gh_lng), source: v.gh_pin_source || "pasted", acc: v.gh_pin_accuracy_m ?? null } : null;
const PIN_SOURCE = { checkout: "customer's pin", search: "from search, may be area-level", pasted: "pasted" };
// Pin + digital address editor. pin = {lat,lng,source,acc} | null.
function GhLocationField({ pin, digital, onPin, onDigital, compact = false }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const apply = (raw) => {
    const r = parseGhLocation(raw);
    if (!r) { setErr(""); return; }
    if (r.error) { setErr(r.error); return; }
    if (r.digital) onDigital(r.digital); else onPin({ lat: r.lat, lng: r.lng, source: "pasted", acc: null });
    setText(""); setErr("");
  };
  const chip = { display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "10.5px", fontWeight: 700, padding: "2px 8px", borderRadius: "20px" };
  const x = { border: "none", background: "none", cursor: "pointer", color: T.textMuted, fontSize: "11px", padding: 0, lineHeight: 1 };
  const weak = pin && (pin.source === "search" || (pin.acc != null && pin.acc > 150));
  return <div style={{ marginTop: compact ? "4px" : 0 }}>
    <div style={{ display: "flex", flexWrap: "wrap", gap: "5px", alignItems: "center" }}>
      {pin && <span style={{ ...chip, background: weak ? T.warningBg : T.accentLight, color: weak ? T.warning : T.accent }} title={`${pin.lat}, ${pin.lng}`}>
        📍 Pinned · {PIN_SOURCE[pin.source] || pin.source}{pin.acc != null ? ` ±${pin.acc}m` : ""}
        <a href={`https://www.google.com/maps?q=${pin.lat},${pin.lng}`} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>map ↗</a>
        <button type="button" style={x} onClick={() => onPin(null)} aria-label="Remove pin">✕</button>
      </span>}
      {digital && <span style={{ ...chip, background: T.accentLight, color: T.accent }}>🏷 {digital}<button type="button" style={x} onClick={() => onDigital("")} aria-label="Remove digital address">✕</button></span>}
      {!pin && !digital && <span style={{ ...chip, background: T.dangerBg, color: T.danger }}>No exact location yet</span>}
    </div>
    {(!pin || !digital) && <input value={text} placeholder={pin ? "Add digital address (GA-123-4567)" : "Paste WhatsApp location, Maps link or GA-123-4567"}
      onChange={e => { setText(e.target.value); setErr(""); }}
      onPaste={e => { const v = e.clipboardData.getData("text"); e.preventDefault(); setText(v); apply(v); }}
      onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); apply(text); } }}
      onBlur={() => text && apply(text)}
      style={{ width: "100%", marginTop: "4px", padding: compact ? "5px 8px" : "8px 10px", border: `1.5px dashed ${err ? T.danger : T.border}`, borderRadius: T.rs, fontSize: "11.5px", background: T.surface, boxSizing: "border-box" }} />}
    {err && <div style={{ fontSize: "10.5px", color: T.danger, marginTop: "3px" }}>{err}</div>}
  </div>;
}

// ═══════════════════════════════════════════════
// DESIGN-SYSTEM CSS (v2) — scoped under .cx-app
// ═══════════════════════════════════════════════
const CSS = `
.cx-app *{box-sizing:border-box}
.cx-app{
  --brand:#1a7a4c; --brand-600:#15673f; --brand-700:#0f4d31;
  --brand-light:#57c089; --brand-50:#e9f4ee; --brand-100:#d2e8db;
  --rail:#0c3a26; --rail-2:#0a3020; --rail-line:rgba(255,255,255,.08);
  --rail-fg:#bfd6c9; --rail-fg-dim:rgba(255,255,255,.45);
  --accent:#f57c00; --rose:#b5446e;
  --ink:#0c1b14; --ink-2:#3a4a42; --muted:#6f7d75;
  --line:#e6ebe7; --line-2:#eef2ef; --bg:#f4f7f4; --card:#fff;
  --radius:14px; --radius-sm:10px;
  --shadow:0 1px 2px rgba(12,27,20,.04),0 1px 3px rgba(12,27,20,.05);
  --shadow-lg:0 10px 34px rgba(12,27,20,.13);
  font-family:'DM Sans',system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
  color:var(--ink); background:var(--bg);
  -webkit-font-smoothing:antialiased; line-height:1.45;
}
.cx-num{font-family:'Montserrat','DM Sans',sans-serif;font-feature-settings:"tnum" 1;letter-spacing:-.015em}
.cx-app button{font-family:inherit;cursor:pointer}
.cx-app *:focus-visible{outline:2px solid var(--brand);outline-offset:2px;border-radius:6px}
.cx-eyebrow{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--muted)}

.cx-shell{display:grid;grid-template-columns:248px 1fr;min-height:100vh}
.cx-shell.collapsed{grid-template-columns:74px 1fr}

/* ---- command rail (signature) ---- */
.cx-side{background:linear-gradient(180deg,var(--rail),var(--rail-2));
  display:flex;flex-direction:column;position:sticky;top:0;height:100vh;color:var(--rail-fg)}
.cx-brand{display:flex;align-items:center;gap:11px;padding:20px 18px 16px}
.cx-logo{width:32px;height:32px;border-radius:9px;background:var(--brand-light);
  display:grid;place-items:center;color:var(--rail);flex-shrink:0}
.cx-brand b{font-size:18px;font-family:'Montserrat';letter-spacing:-.02em;color:#fff;white-space:nowrap}
.cx-collapse{margin-left:auto;color:var(--rail-fg-dim);padding:5px;border-radius:7px;background:none;border:none}
.cx-collapse:hover{background:var(--rail-line);color:#fff}
.cx-navwrap{flex:1;overflow-y:auto;padding:6px 12px}
.cx-navlabel{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;
  color:var(--rail-fg-dim);padding:16px 10px 6px}
.cx-nav{position:relative;display:flex;align-items:center;gap:12px;width:100%;padding:9px 11px;
  border-radius:var(--radius-sm);color:var(--rail-fg);font-size:14px;font-weight:500;
  text-align:left;transition:background .12s,color .12s;background:none;border:none}
.cx-nav:hover{background:var(--rail-line);color:#fff}
.cx-nav.on{background:rgba(87,192,137,.16);color:#fff;font-weight:600}
.cx-nav.on svg{color:var(--brand-light)}
.cx-nav.on::before{content:"";position:absolute;left:-12px;top:7px;bottom:7px;width:3px;
  border-radius:0 3px 3px 0;background:var(--brand-light)}
.cx-nav svg{flex-shrink:0;color:var(--rail-fg-dim)}
.cx-nav .cnt{margin-left:auto;font-size:11px;font-weight:700;background:var(--rail-line);
  color:var(--rail-fg);padding:1px 8px;border-radius:20px}
.cx-storecard{margin:12px;padding:11px;border:1px solid var(--rail-line);
  border-radius:var(--radius-sm);display:flex;align-items:center;gap:10px}
.cx-storeic{width:30px;height:30px;border-radius:8px;background:rgba(255,255,255,.1);
  color:#fff;display:grid;place-items:center;flex-shrink:0}
.cx-storecard b{color:#fff;font-size:13px}
.collapsed .cx-brand b,.collapsed .cx-navlabel,.collapsed .cx-nav span,
.collapsed .cx-nav .cnt,.collapsed .cx-storecard div{display:none}
.collapsed .cx-nav{justify-content:center} .collapsed .cx-nav.on::before{display:none}

/* ---- topbar ---- */
.cx-main{display:flex;flex-direction:column;min-width:0}
.cx-top{display:flex;align-items:center;gap:12px;padding:13px 26px;
  background:var(--card);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
.cx-searchbar{flex:1;max-width:420px;display:flex;align-items:center;gap:9px;
  background:var(--bg);border:1px solid var(--line);border-radius:var(--radius-sm);
  padding:8px 12px;color:var(--muted);font-size:14px}
.cx-searchbar input{border:none;background:none;outline:none;flex:1;font:inherit;color:var(--ink)}
.cx-seg2{display:flex;background:var(--bg);border:1px solid var(--line);border-radius:9px;padding:3px}
.cx-seg2 button{padding:4px 11px;border-radius:7px;font-size:12.5px;font-weight:600;color:var(--muted);background:none;border:none;display:flex;align-items:center;gap:5px}
.cx-seg2 button.on{background:var(--card);color:var(--ink);box-shadow:var(--shadow)}
.cx-iconbtn{width:38px;height:38px;border-radius:10px;display:grid;place-items:center;
  color:var(--ink-2);border:1px solid var(--line);position:relative;background:var(--card)}
.cx-iconbtn:hover{background:var(--bg)}

.cx-content{padding:22px 26px 64px;max-width:1320px;width:100%}
.cx-h1{font-size:22px;font-family:'Montserrat';letter-spacing:-.02em;margin:0}
.cx-sub{color:var(--muted);font-size:14px;margin-top:3px}
.cx-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:18px;flex-wrap:wrap}

.cx-grid{display:grid;gap:14px}
.cx-card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow)}

/* ---- KPI ---- */
.cx-kpis{grid-template-columns:repeat(auto-fit,minmax(178px,1fr))}
.cx-kpi{padding:15px 16px;border-top:2px solid var(--accent-color,#1a7a4c);position:relative;min-width:0}
.cx-kpi .row{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
.cx-kpi .v{font-size:26px;font-weight:700;margin-top:9px;line-height:1.05;white-space:nowrap}
.cx-kpi .d{font-size:12px;margin-top:6px;display:inline-flex;align-items:center;gap:4px;font-weight:600}
.cx-up{color:var(--brand)} .cx-down{color:#b91c1c} .cx-flat{color:var(--muted)}

/* ---- delivery funnel (signature) ---- */
.cx-funnel{padding:20px 22px}
.cx-funnel .lead{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
.cx-funnel .big{font-size:38px;font-weight:800;font-family:'Montserrat';letter-spacing:-.03em;color:var(--brand-700)}
.cx-steps{display:flex;align-items:stretch;gap:0;margin:18px 0 14px;flex-wrap:wrap}
.cx-step{flex:1;text-align:left;min-width:90px}
.cx-step .n{font-size:22px;font-weight:700}
.cx-step .lbl{font-size:12px;color:var(--muted)}
.cx-leak{display:flex;flex-direction:column;justify-content:center;align-items:center;padding:0 6px;min-width:78px}
.cx-leak .chip{font-size:11px;font-weight:700;color:#9a3412;background:#fff4e8;padding:2px 8px;border-radius:20px;white-space:nowrap}
.cx-leak .arr{color:var(--line);font-size:18px;line-height:1}
.cx-outbar{display:flex;height:12px;border-radius:8px;overflow:hidden;background:var(--bg)}
.cx-outbar .s{height:100%}
.cx-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin-top:12px}
.cx-legend i{width:9px;height:9px;border-radius:3px;display:inline-block;margin-right:5px;vertical-align:middle}

/* ---- pills ---- */
.cx-pill{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:30px;font-size:12px;font-weight:600;white-space:nowrap}
.cx-pill .dot{width:6px;height:6px;border-radius:50%;background:currentColor}
.cx-statussel{appearance:none;-webkit-appearance:none;border:none;border-radius:30px;padding:4px 24px 4px 11px;
  font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='3'><polyline points='6 9 12 15 18 9'/></svg>");
  background-repeat:no-repeat;background-position:right 8px center}

/* ---- table ---- */
.cx-tablewrap{overflow-x:auto}
.cx-table{width:100%;border-collapse:collapse;font-size:14px}
.cx-table thead th{position:sticky;top:0;background:var(--card);z-index:1}
.cx-table th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:700;padding:11px 14px;border-bottom:1px solid var(--line)}
.cx-table td{padding:11px 14px;border-bottom:1px solid var(--line-2);vertical-align:middle}
.cx-table tbody tr{transition:background .1s}
.cx-table tbody tr:hover{background:#f3f8f5}
.cx-table tbody tr.sel{background:var(--brand-50)}
.cx-table .r{text-align:right} .cx-table th.r{text-align:right}
.cx-cust b{font-weight:600} .cx-cust span{display:block;font-size:12px;color:var(--muted)}

.cx-analytics{display:grid;gap:18px}
.cx-analytics .cx-card{margin-bottom:0!important}
.cx-analytics-label{display:flex;align-items:center;gap:10px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);padding:2px 2px 0}
.cx-analytics-label::after{content:"";height:1px;background:var(--line);flex:1}
.cx-card-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding:18px 18px 12px;flex-wrap:wrap}
.cx-card-head .cx-sub{font-size:12px;max-width:720px}
.cx-insight-card{overflow:hidden}
.cx-insight-body{padding:0 18px 18px}
.cx-insight-kpis{grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-bottom:14px}
.cx-insight-kpi{padding:13px 14px;background:var(--bg);border:1px solid var(--line-2);border-radius:var(--radius-sm);min-width:0}
.cx-insight-kpi .label{font-size:10px;color:var(--muted);text-transform:uppercase;font-weight:700;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cx-insight-kpi .value{font-family:'Montserrat';font-size:21px;font-weight:800;margin:4px 0;line-height:1.1}
.cx-insight-kpi .detail{font-size:10.5px;color:var(--muted);line-height:1.35;min-height:28px}
.cx-outcome-chips{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:10px}
.cx-outcome-chip{padding:5px 8px;border-radius:6px;font-size:11px;font-weight:700}
.cx-insight-note{font-size:11px;color:var(--muted);line-height:1.55;padding:10px 12px;background:var(--bg);border-radius:8px;margin-bottom:16px}
.cx-insight-section{border-top:1px solid var(--line);padding-top:15px;margin-top:15px}
.cx-insight-section-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:9px}
.cx-table-dense{font-size:12px}.cx-table-dense th{padding:9px 10px}.cx-table-dense td{padding:10px}
.cx-table-dense td:first-child{font-weight:600}
.cx-state-detail{padding:16px 18px 18px;background:var(--bg);border-bottom:1px solid var(--line)}
.cx-state-detail-grid{display:grid;grid-template-columns:minmax(230px,.8fr) minmax(320px,1.2fr);gap:18px}
.cx-state-detail-title{font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;font-weight:700;margin-bottom:9px}
.cx-state-product{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--line-2);font-size:12px}
.cx-state-product:last-child{border-bottom:none}
.cx-state-product-name{font-weight:700;color:var(--ink)}
.cx-state-product-holders{font-size:11px;color:var(--muted);margin-top:3px}
.cx-state-product-metrics{text-align:right;white-space:nowrap}
.cx-state-product-qty{font-family:'Montserrat';font-size:17px;font-weight:800;color:var(--brand-700)}
.cx-state-product-delivered{font-size:10px;color:var(--muted);margin-top:3px}.cx-state-product-delivered b{color:var(--ink-2)}
.cx-state-agent-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px}
.cx-state-agent{padding:11px 12px;border:1px solid var(--line);border-radius:8px;background:var(--card)}
.cx-state-agent-name{font-size:12px;font-weight:700;margin-bottom:8px}
.cx-state-stock-pills{display:flex;gap:5px;flex-wrap:wrap}
.cx-state-stock-pill{font-size:10px;color:var(--ink-2);background:var(--brand-50);border-radius:5px;padding:4px 6px}.cx-state-stock-pill b{color:var(--brand-700);margin-right:3px}
.cx-state-detail-note{font-size:11px;color:var(--muted);line-height:1.5;margin:14px 0 0;padding-top:12px;border-top:1px solid var(--line-2)}
.cx-sort-header{display:inline-flex;align-items:center;gap:4px;border:0;background:none;padding:0;color:inherit;font:inherit;font-weight:inherit;letter-spacing:inherit;text-transform:inherit;cursor:pointer}.cx-sort-header:hover{color:var(--ink)}.cx-sort-header .arr{font-size:12px;line-height:1;color:var(--muted)}.cx-sort-header.on .arr{color:var(--brand-700)}
@media(max-width:900px){.cx-insight-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.cx-card-head{padding:15px 14px 10px}.cx-insight-body{padding:0 14px 14px}.cx-state-detail{padding:14px}.cx-state-detail-grid{grid-template-columns:1fr;gap:14px}}

/* ---- tabs / filters ---- */
.cx-tabs{display:flex;gap:4px;background:var(--bg);padding:4px;border-radius:11px;width:fit-content;margin-bottom:14px;flex-wrap:wrap}
.cx-tab{padding:7px 14px;border-radius:8px;font-size:13.5px;font-weight:600;color:var(--muted);background:none;border:none}
.cx-tab.on{background:var(--card);color:var(--ink);box-shadow:var(--shadow)}
.cx-sel{display:flex;align-items:center;gap:6px;border:1.5px solid var(--line);background:var(--card);border-radius:10px;padding:8px 11px;font-size:13px;color:var(--ink-2)}
.cx-sel.act{border-color:var(--brand);background:var(--brand-50);color:var(--brand-600)}
.cx-sel select,.cx-sel input{border:none;background:none;outline:none;font:inherit;color:inherit}

.cx-empty{padding:54px 20px;text-align:center;color:var(--muted)}
.cx-empty svg{margin:0 auto 12px;color:var(--line);display:block}
.cx-section-t{font-size:15px;font-weight:700;font-family:'Montserrat';letter-spacing:-.01em}
.cx-list-row{display:flex;align-items:center;justify-content:space-between;padding:11px 0;border-bottom:1px solid var(--line-2);gap:10px}
.cx-list-row:last-child{border-bottom:none}
.cx-app code{background:var(--bg);padding:1px 6px;border-radius:5px;font-size:12px}

/* ---- mobile ---- */
.cx-mobitop{display:flex;align-items:center;gap:10px;padding:11px 14px;background:var(--rail);color:#fff;position:sticky;top:0;z-index:50}
.cx-burger{background:rgba(255,255,255,.1);border:none;color:#fff;border-radius:8px;width:36px;height:36px;
  display:flex;align-items:center;justify-content:center;flex-shrink:0;cursor:pointer}
.cx-drawer{position:fixed;top:0;left:0;bottom:0;width:min(290px,84vw);z-index:200;
  background:linear-gradient(180deg,var(--rail),var(--rail-2));color:var(--rail-fg);
  display:flex;flex-direction:column;transform:translateX(-105%);transition:transform .24s ease;
  padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}
@supports (height:100dvh){.cx-drawer{bottom:auto;height:100dvh}}
.cx-drawer.open{transform:none;box-shadow:12px 0 40px rgba(8,20,14,.35)}
.cx-drawer .cx-nav{padding:12px 11px;font-size:15px}
.cx-drawer-bg{position:fixed;inset:0;background:rgba(8,20,14,.45);z-index:190;animation:cxFade .2s ease}
@keyframes cxFade{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion: reduce){.cx-drawer,.cx-drawer-bg{transition:none;animation:none}}

@media(prefers-reduced-motion:reduce){.cx-app *{transition:none!important}}
`;

// ═══════════════════════════════════════════════
// UI PRIMITIVES
// ═══════════════════════════════════════════════

const Card = ({ children, style, className = "", ...p }) => <div className={`cx-card ${className}`} style={style} {...p}>{children}</div>;

const Btn = ({ children, v, sz, ...p }) => {
  const vs = {
    primary: { background: T.accent, color: "#fff", border: "none" },
    secondary: { background: T.surface, color: T.text, border: `1.5px solid ${T.border}` },
    danger: { background: T.danger, color: "#fff", border: "none" },
    whatsapp: { background: T.whatsapp, color: "#fff", border: "none" },
    ghost: { background: "transparent", color: T.textMuted, border: "none" },
    warning: { background: T.warning, color: "#fff", border: "none" },
  };
  const s = vs[v || "primary"];
  const zs = sz === "sm" ? { padding: "7px 13px", fontSize: "13px" } : sz === "xs" ? { padding: "5px 10px", fontSize: "12px" } : { padding: "9px 16px", fontSize: "14px" };
  return <button {...p} style={{ ...s, ...zs, borderRadius: T.rs, cursor: "pointer", fontWeight: 600, fontFamily: T.f, display: "inline-flex", alignItems: "center", gap: "6px", transition: "opacity .12s, background .12s", whiteSpace: "nowrap", ...p.style }}>{children}</button>;
};

const Modal = ({ open, onClose, title, children, wide }) => {
  if (!open) return null;
  return (
    <div className="cx-app" style={{ position: "fixed", inset: 0, zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" }} onClick={onClose}>
      <div style={{ position: "absolute", inset: 0, background: "rgba(12,27,20,0.5)", backdropFilter: "blur(4px)" }} />
      <div onClick={e => e.stopPropagation()} style={{ position: "relative", background: T.surface, borderRadius: T.rl, width: "calc(100% - 24px)", maxWidth: wide ? "680px" : "460px", maxHeight: "92vh", overflow: "hidden", boxShadow: T.shl, animation: "sUp .22s ease", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "16px 22px", flexShrink: 0, display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1px solid ${T.borderLight}` }}>
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, fontFamily: T.fd, color: T.text }}>{title}</h3>
          <button onClick={onClose} style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: "8px", width: "30px", height: "30px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: T.textMuted, flexShrink: 0 }}><X size={15} /></button>
        </div>
        <div style={{ padding: "18px 22px 24px", overflow: "auto", flex: 1 }}>{children}</div>
      </div>
      <style>{`@keyframes sUp{from{transform:translateY(12px);opacity:0}to{transform:translateY(0);opacity:1}}`}</style>
    </div>
  );
};

const Inp = ({ label, ...p }) => (
  <div style={{ marginBottom: "12px" }}>
    {label && <label style={{ display: "block", fontSize: "11px", fontWeight: 700, color: T.textMuted, marginBottom: "5px", textTransform: "uppercase", letterSpacing: "0.6px", fontFamily: T.f }}>{label}</label>}
    <input {...p} style={{ width: "100%", padding: "10px 13px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "14px", fontFamily: T.f, boxSizing: "border-box", outline: "none", background: T.surface, color: T.text, transition: "border-color .15s, box-shadow .15s", ...p.style }}
      onFocus={e => { e.target.style.borderColor = T.accent; e.target.style.boxShadow = `0 0 0 3px ${T.accentLight}`; }}
      onBlur={e => { e.target.style.borderColor = T.border; e.target.style.boxShadow = "none"; }} />
  </div>
);

const Pill = ({ status }) => { const s = getStatus(status); return <span className="cx-pill" style={{ color: s.color, background: s.bg }}><span className="dot" />{s.label}</span>; };

// Grouped status <select> styled as a pill (keeps inline status-change UX)
const StatusSelect = ({ value, onChange, style }) => {
  const s = getStatus(value);
  return (
    <select className="cx-statussel" value={value} onChange={onChange} style={{ color: s.color, background: s.bg, ...style }}>
      {GROUPS.map(g => (
        <optgroup key={g.id} label={g.label}>
          {STATUSES.filter(x => x.group === g.id).map(x => <option key={x.value} value={x.value} style={{ background: "#fff", color: "#0c1b14" }}>{x.icon} {x.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
};

const KPI = ({ accent, v, l, d, dir, icon: Ic }) => {
  const len = String(v).length;
  const vFont = len >= 14 ? "15px" : len >= 12 ? "16px" : len >= 10 ? "18px" : len >= 8 ? "22px" : len >= 7 ? "24px" : "26px";
  return (
  <div className="cx-card cx-kpi" style={{ "--accent-color": accent }}>
    <div className="row">
      <span className="cx-eyebrow">{l}</span>
      {Ic && <Ic size={16} style={{ color: accent }} />}
    </div>
    <div className="cx-num v" style={{ fontSize: vFont }}>{v}</div>
    {d && <div className={`d ${dir === "up" ? "cx-up" : dir === "down" ? "cx-down" : "cx-flat"}`}>
      {dir === "up" && <ArrowUpRight size={13} />}{dir === "down" && <ArrowDownRight size={13} />}{d}</div>}
  </div>
  );
};

const Toasts = ({ toasts, onDismiss }) => (
  <div className="cx-app" style={{ position: "fixed", bottom: "80px", right: "16px", zIndex: 2000, display: "flex", flexDirection: "column", gap: "8px", maxWidth: "340px", pointerEvents: "none" }}>
    {toasts.map(t => (
      <div key={t.id} style={{ background: t.type === "error" ? T.danger : T.accent, color: "#fff", padding: "12px 16px", borderRadius: T.r, boxShadow: T.shl, fontSize: "13px", fontWeight: 600, display: "flex", alignItems: "flex-start", gap: "10px", pointerEvents: "all" }}>
        <span style={{ flex: 1 }}>{t.type === "error" ? "⚠ " : "✓ "}{t.msg}</span>
        <button onClick={() => onDismiss(t.id)} style={{ background: "rgba(255,255,255,0.2)", border: "none", color: "#fff", borderRadius: "6px", cursor: "pointer", padding: "2px 8px", fontSize: "12px", flexShrink: 0 }}>✕</button>
      </div>
    ))}
  </div>
);

const Pagination = ({ page, total, pageSize, onPage, onPageSize }) => {
  const totalPages = Math.ceil(total / pageSize);
  if (total === 0) return null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "6px", padding: "10px 0", flexWrap: "wrap", justifyContent: "center" }}>
      <select value={pageSize} onChange={e => onPageSize(+e.target.value)} style={{ padding: "6px 8px", borderRadius: T.rs, border: `1.5px solid ${T.border}`, fontSize: "12px", background: T.surface, fontFamily: T.f, cursor: "pointer" }}>
        {[50, 100].map(n => <option key={n} value={n}>{n} per page</option>)}
      </select>
      <Btn v="secondary" sz="sm" onClick={() => onPage(0)} disabled={page === 0} style={{ opacity: page === 0 ? 0.4 : 1 }}>«</Btn>
      <Btn v="secondary" sz="sm" onClick={() => onPage(page - 1)} disabled={page === 0} style={{ opacity: page === 0 ? 0.4 : 1 }}>‹</Btn>
      <span style={{ fontSize: "12px", color: T.textMuted, fontWeight: 600, whiteSpace: "nowrap" }}>
        {page * pageSize + 1}–{Math.min((page + 1) * pageSize, total)} of {total}
      </span>
      <Btn v="secondary" sz="sm" onClick={() => onPage(page + 1)} disabled={page >= totalPages - 1} style={{ opacity: page >= totalPages - 1 ? 0.4 : 1 }}>›</Btn>
      <Btn v="secondary" sz="sm" onClick={() => onPage(totalPages - 1)} disabled={page >= totalPages - 1} style={{ opacity: page >= totalPages - 1 ? 0.4 : 1 }}>»</Btn>
    </div>
  );
};

const FONTS = "https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700&family=Montserrat:wght@600;700;800&display=swap";

// ═══════════════════════════════════════════════
// PIN SCREEN
// ═══════════════════════════════════════════════

function SetPasswordScreen({ onDone }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (pw.length < 6) { setError("Password must be at least 6 characters."); return; }
    if (pw !== pw2) { setError("Passwords don't match."); return; }
    setBusy(true); setError("");
    try { await auth.setPassword(pw); await onDone(); }
    catch (e) { setError(e.message); setBusy(false); }
  };
  const inp = { width: "100%", padding: "12px 13px", border: `1.5px solid ${T.border}`, borderRadius: "10px", fontSize: "14px", outline: "none", fontFamily: T.f, boxSizing: "border-box", marginBottom: "10px", background: "#fff", color: T.text };
  return (
    <div className="cx-app" style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: T.bg }}>
      <link href={FONTS} rel="stylesheet" />
      <style>{CSS}</style>
      <div style={{ background: "#fff", borderRadius: "18px", padding: "36px 32px", width: "360px", boxShadow: T.shl }}>
        <div style={{ textAlign: "center", marginBottom: "22px" }}>
          <div style={{ width: "52px", height: "52px", background: `linear-gradient(135deg,${T.accent},${T.accentDark})`, borderRadius: "14px", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px", color: "#fff" }}><Store size={26} /></div>
          <div style={{ fontFamily: T.fd, fontWeight: 800, fontSize: "22px", color: T.text, marginBottom: "6px" }}>Welcome to Infinistores</div>
          <div style={{ color: T.textMuted, fontSize: "13px" }}>Set a password to finish setting up your account</div>
        </div>
        <input type="password" autoComplete="new-password" placeholder="New password" value={pw} onChange={e => { setPw(e.target.value); setError(""); }} onKeyDown={e => e.key === "Enter" && submit()} style={inp} />
        <input type="password" autoComplete="new-password" placeholder="Confirm password" value={pw2} onChange={e => { setPw2(e.target.value); setError(""); }} onKeyDown={e => e.key === "Enter" && submit()} style={inp} />
        {error && <div style={{ color: T.danger, fontSize: "12px", margin: "2px 0 10px", fontWeight: 700 }}>{error}</div>}
        <button onClick={submit} disabled={busy}
          style={{ width: "100%", padding: "13px", background: busy ? T.textLight : `linear-gradient(135deg,${T.accent},${T.accentDark})`, color: "#fff", border: "none", borderRadius: "12px", fontSize: "14px", fontWeight: 700, cursor: busy ? "default" : "pointer", fontFamily: T.f, marginTop: "4px" }}>{busy ? "Saving…" : "Set password & continue"}</button>
      </div>
    </div>
  );
}

function LoginScreen({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!email || !password) { setError("Enter your email and password."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      await auth.signIn(email.trim(), password);
      await onLogin();
    } catch (e) {
      setError(e.message === "Invalid login credentials" ? "Wrong email or password." : e.message);
      setBusy(false);
    }
  };
  const forgot = async () => {
    if (!email.trim()) { setError("Enter your email above first, then tap “Forgot password?”"); return; }
    setBusy(true); setError(""); setNotice("");
    try { await auth.recover(email.trim()); setNotice("Reset link sent — check your email."); }
    catch (e) { setError(e.message); }
    setBusy(false);
  };
  const inp = { width: "100%", padding: "12px 13px", border: `1.5px solid ${T.border}`, borderRadius: "10px", fontSize: "14px", outline: "none", fontFamily: T.f, boxSizing: "border-box", marginBottom: "10px", background: "#fff", color: T.text };
  return (
    <div className="cx-app" style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: T.bg }}>
      <link href={FONTS} rel="stylesheet" />
      <style>{CSS}</style>
      <div style={{ background: "#fff", borderRadius: "18px", padding: "36px 32px", width: "360px", boxShadow: T.shl }}>
        <div style={{ textAlign: "center", marginBottom: "22px" }}>
          <div style={{ width: "52px", height: "52px", background: `linear-gradient(135deg,${T.accent},${T.accentDark})`, borderRadius: "14px", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px", color: "#fff" }}><Store size={26} /></div>
          <div style={{ fontFamily: T.fd, fontWeight: 800, fontSize: "22px", color: T.text, marginBottom: "6px" }}>Infinistores</div>
          <div style={{ color: T.textMuted, fontSize: "13px" }}>Sign in to continue</div>
        </div>
        <input type="email" autoComplete="username" placeholder="Email" value={email} onChange={e => { setEmail(e.target.value); setError(""); }} onKeyDown={e => e.key === "Enter" && submit()} style={inp} />
        <input type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={e => { setPassword(e.target.value); setError(""); }} onKeyDown={e => e.key === "Enter" && submit()} style={inp} />
        {error && <div style={{ color: T.danger, fontSize: "12px", margin: "2px 0 10px", fontWeight: 700 }}>{error}</div>}
        {notice && <div style={{ color: T.accent, fontSize: "12px", margin: "2px 0 10px", fontWeight: 700 }}>{notice}</div>}
        <button onClick={submit} disabled={busy}
          style={{ width: "100%", padding: "13px", background: busy ? T.textLight : `linear-gradient(135deg,${T.accent},${T.accentDark})`, color: "#fff", border: "none", borderRadius: "12px", fontSize: "14px", fontWeight: 700, cursor: busy ? "default" : "pointer", fontFamily: T.f, marginTop: "4px" }}>{busy ? "Signing in…" : "Sign in"}</button>
        <button onClick={forgot} disabled={busy} style={{ width: "100%", padding: "10px", background: "none", border: "none", color: T.textMuted, fontSize: "12.5px", fontWeight: 600, cursor: "pointer", fontFamily: T.f, marginTop: "6px" }}>Forgot password?</button>
      </div>
    </div>
  );
}

// ── Shared blocks (top-level so they keep identity across renders; defining
//    these inside the main component made React remount them on every state
//    change — e.g. the custom date inputs lost focus while typing) ──

function PeriodFilter({ range, setRange, from, setFrom, to, setTo, product, setProduct, products = [] }) {
  return (
    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center", marginBottom: "12px" }}>
      <span className="cx-eyebrow" style={{ marginRight: "2px" }}>Period</span>
      {[{ v: "today", l: "Today" }, { v: "week", l: "Week" }, { v: "lastweek", l: "Last week" }, { v: "month", l: "Month" }, { v: "lastmonth", l: "Last month" }, { v: "30d", l: "30d" }, { v: "90d", l: "90d" }, { v: "all", l: "All time" }, { v: "custom", l: "Custom" }].map(r => (
        <button key={r.v} onClick={() => setRange(r.v)} style={{ padding: "5px 13px", borderRadius: "20px", fontSize: "12px", fontWeight: 600, fontFamily: T.f, cursor: "pointer", border: "none", background: range === r.v ? T.accent : T.surface, color: range === r.v ? "#fff" : T.textMuted, boxShadow: range === r.v ? "none" : `0 0 0 1.5px ${T.border}` }}>{r.l}</button>
      ))}
      {range === "custom" && <>
        <input type="date" value={from} onChange={e => setFrom(e.target.value)} style={{ padding: "5px 10px", borderRadius: T.rs, fontSize: "12px", border: `1.5px solid ${T.border}`, background: T.surface, fontFamily: T.f }} />
        <span style={{ fontSize: "12px", color: T.textMuted }}>→</span>
        <input type="date" value={to} onChange={e => setTo(e.target.value)} style={{ padding: "5px 10px", borderRadius: T.rs, fontSize: "12px", border: `1.5px solid ${T.border}`, background: T.surface, fontFamily: T.f }} />
      </>}
      {setProduct && <span className={`cx-sel ${product !== "all" ? "act" : ""}`}><select value={product} onChange={e => setProduct(e.target.value)} aria-label="Focus product"><option value="all">All products</option>{products.map(item => <option key={item} value={item}>{item}</option>)}</select></span>}
    </div>
  );
}

function StatsStrip({ cards, ...period }) {
  return (
    <>
      <PeriodFilter {...period} />
      <div className="cx-grid cx-kpis" style={{ marginBottom: "18px" }}>
        {cards.map(c => <KPI key={c.l} accent={c.accent} v={c.v} l={c.l} d={c.d} dir={c.dir} icon={c.icon} />)}
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════
// MAIN APP
// ═══════════════════════════════════════════════

export default function InfinistoresCRM() {
  const [authed, setAuthed] = useState(false);
  const [me, setMe] = useState(null);            // current staff row { role, full_name, ... }
  const [authChecking, setAuthChecking] = useState(true);
  const [needsPassword, setNeedsPassword] = useState(false);
  const caps = capsFor(me?.role);
  const [orders, setOrders] = useState([]);
  const [agents, setAgents] = useState([]);
  const [products, setProducts] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [waybills, setWaybills] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [faulty, setFaulty] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [ghProducts, setGhProducts] = useState([]); // VDL catalogue mirror (read-only)
  const [ghStockOpen, setGhStockOpen] = useState({}); // code -> show in-flight state breakdown
  const [editGhFacts, setEditGhFacts] = useState(null); // Ghana product whose AI fact sheet is open
  const [ghRows, setGhRows] = useState([]);
  const [ghTotal, setGhTotal] = useState(0);
  const [ghLoading, setGhLoading] = useState(false);
  const [ghPage, setGhPage] = useState(0);
  const [ghPageSize, setGhPageSize] = useState(50);
  const [ghSearch, setGhSearch] = useState("");
  const [ghStatus, setGhStatus] = useState("");
  const [ghFrom, setGhFrom] = useState("");
  const [ghTo, setGhTo] = useState("");
  const [ghFilters, setGhFilters] = useState({ search: "", status: "", from: "", to: "" });
  const [ghRegions, setGhRegions] = useState([]);   // VDL's 17 regions (for the Held region fix)
  const [aiSettings, setAiSettings] = useState(null); // ad-comments AI rules (migration 0029)
  const [staff, setStaff] = useState([]);
  const [templates, setTemplates] = useState({});
  const [loaded, setLoaded] = useState(false);
  // Ref mirror of `loaded` for use inside the 30s poll: the interval captures
  // loadAll from the render where it was registered, so reading the `loaded`
  // STATE there sees a stale false — which made transient poll failures
  // escalate to the full-screen Connection Error instead of the ⚠ Offline badge.
  const loadedRef = useRef(false);
  const syncCursorRef = useRef(null); // max orders.updated_at seen - the incremental-sync cursor
  const ordersRef = useRef([]);
  const syncTabIdRef = useRef(`${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [toasts, setToasts] = useState([]);
  const showToast = (msg, type = "error") => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 5000);
  };
  const dismissToast = id => setToasts(prev => prev.filter(t => t.id !== id));

  const [tab, setTab] = useState("orders");
  const [navOpen, setNavOpen] = useState(false);     // mobile side menu
  const [remitF, setRemitF] = useState(false);       // orders list: unremitted only
  const [showRemit, setShowRemit] = useState(false); // unremitted panel: per-agent rows
  const [invTab, setInvTab] = useState("products");
  // Agent stock view: chosen products (empty = all), remembered on this device.
  const [agentStockSel, setAgentStockSel] = useState(() => { try { const v = JSON.parse(localStorage.getItem("inf-agent-stock-products")); return Array.isArray(v) ? v : []; } catch { return []; } });
  const [agentStockQ, setAgentStockQ] = useState("");
  const [agentStockHideEmpty, setAgentStockHideEmpty] = useState(false);
  const [ghanaTab, setGhanaTab] = useState("review");
  const [ghSel, setGhSel] = useState(new Set());   // selected Ghana orders for bulk approve
  const [ghDraft, setGhDraft] = useState({});      // per-order inline edits { [orderId]: {location, region, quantity, ...} }
  const [editGhOrder, setEditGhOrder] = useState(null); // full Ghana order edit modal
  const [anaTab, setAnaTab] = useState("overview");
  const [showDecisionNote, setShowDecisionNote] = useState(false);
  const [showAllStatuses, setShowAllStatuses] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // Ghana is managed in the finance dashboard. CRM remains Nigeria-only while
  // preserving all historical Ghana records in the shared database.
  const country = "nigeria";
  const ghScope = ["review", "held", "synced"].includes(ghanaTab) ? ghanaTab : null;
  const [search, setSearch] = useState("");
  const [statusF, setStatusF] = useState("all");
  const [stateF, setStateF] = useState("all");
  const [agentF, setAgentF] = useState("all");
  const [callerF, setCallerF] = useState("all"); // Phase 7: filter by assigned caller
  const [queueMode, setQueueMode] = useState(true); // Phase 7: caller's focused queue vs all their orders
  const [dupeF, setDupeF] = useState(false);
  const [productF, setProductF] = useState("all");
  const [statsRange, setStatsRange] = useState("all");
  const [statsFrom, setStatsFrom] = useState("");
  const [statsTo, setStatsTo] = useState("");
  const [focusProduct, setFocusProduct] = useState("all");
  const [expandedState, setExpandedState] = useState(null);
  const [stateSort, setStateSort] = useState({ key: "orders", direction: "desc" });
  const [showPackageMix, setShowPackageMix] = useState(false);
  const [decisionMetrics, setDecisionMetrics] = useState(null);
  const [leadTime, setLeadTime] = useState(null); // avg/median days created→delivered
  const [addonSales, setAddonSales] = useState(null); // add-on units/revenue by name
  const [decisionLoading, setDecisionLoading] = useState(false);
  const [decisionError, setDecisionError] = useState("");
  const [decisionRefreshKey, setDecisionRefreshKey] = useState(0);
  const [sel, setSel] = useState(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [ordersPage, setOrdersPage] = useState(0);
  const [ordersPageSize, setOrdersPageSize] = useState(50);

  const [viewOrder, setViewOrder] = useState(null);
  const [orderEvents, setOrderEvents] = useState([]);
  const [editOrder, setEditOrder] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [showAddAgent, setShowAddAgent] = useState(false);
  const [showArchivedAgents, setShowArchivedAgents] = useState(false);
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showAssign, setShowAssign] = useState(null);
  const [assignAll, setAssignAll] = useState(false);
  const [editAgent, setEditAgent] = useState(null);
  const [showStock, setShowStock] = useState(null);
  const [showAddWaybill, setShowAddWaybill] = useState(false);
  const [showAddPurchase, setShowAddPurchase] = useState(false);
  const [editPurchase, setEditPurchase] = useState(null);
  const [showAddFaulty, setShowAddFaulty] = useState(false);
  const [showAddTransfer, setShowAddTransfer] = useState(false);
  const [editTransfer, setEditTransfer] = useState(null);
  const [editWaybill, setEditWaybill] = useState(null);
  const [editFaulty, setEditFaulty] = useState(null);
  const [editProduct, setEditProduct] = useState(null);
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [showAddOrder, setShowAddOrder] = useState(false);
  const cur = "₦";
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => { const c = () => setIsMobile(window.innerWidth < 768); c(); window.addEventListener("resize", c); return () => window.removeEventListener("resize", c); }, []);
  useEffect(() => { ordersRef.current = orders; }, [orders]);

  // ─── LOAD ALL DATA ───
  // Login and manual refresh do a full load. Polls and post-save refreshes fetch
  // only changed orders; polls also use a zero-body HEAD count to detect deletes.
  const loadAll = async (retries = 3, incremental = false, checkForDeletes = false) => {
    try {
      // If the session can't be refreshed, sign out cleanly — otherwise the
      // queries would run with the anon key and RLS would return empty arrays,
      // showing a logged-in-looking dashboard with zero orders.
      if (auth.session && !(await auth.ensureFresh())) {
        doSignOut();
        showToast("Your session expired — please sign in again.");
        return;
      }
      const doFull = !incremental || !loadedRef.current || !syncCursorRef.current;

      if (doFull) {
        const [o, a, p, inv, t] = await Promise.all([
          sb.queryAll("orders", "country=eq.nigeria&order=created_at.desc"),
          sb.query("agents", "order=created_at.asc"),
          sb.query("products", "order=created_at.asc"),
          sb.query("inventory"),
          sb.query("templates"),
        ]);
        setOrders(o || []); ordersRef.current = o || []; setAgents(a || []); setProducts(p || []); setInventory(inv || []);
        const tMap = {};
        (t || []).forEach(r => { tMap[r.status_key] = r.message; });
        setTemplates(tMap);
        syncCursorRef.current = maxTs(o);
        setLoadError(null);
        setLoaded(true);
        loadedRef.current = true;
        setSyncError(false);
        // Phase 4 tables — best-effort (may not exist in older environments)
        try {
          const [wb, pu, fa, tr] = await Promise.all([
            sb.query("waybills", "order=created_at.desc"),
            sb.query("stock_purchases", "order=created_at.desc"),
            sb.query("faulty_stock", "order=created_at.desc"),
            sb.query("stock_transfers", "order=created_at.desc"),
          ]);
          setWaybills(wb || []); setPurchases(pu || []); setFaulty(fa || []); setTransfers(tr || []);
        } catch { /* inventory tables not present yet */ }
        try { setStaff(await sb.query("staff", "order=created_at.asc") || []); } catch { /* staff table not present yet */ }
        try { setGhProducts(await sb.query("gh_products", "order=name.asc") || []); } catch { /* gh_products not present yet */ }
        try { setGhRegions(await sb.query("gh_regions", "order=name.asc") || []); } catch { /* gh_regions not present yet */ }
        try { setAiSettings((await sb.query("ai_agent_settings", "id=eq.1"))?.[0] || null); } catch { /* not present yet, or not admin/manager */ }
      } else {
        // Incremental: only orders changed since the cursor (gte re-includes the
        // boundary row — harmless, merged by id — so no edit is ever missed).
        const cursor = syncCursorRef.current;
        const [delta, inv, remoteOrderCount] = await Promise.all([
          sb.query("orders", `country=eq.nigeria&updated_at=gte.${encodeURIComponent(cursor)}&order=updated_at.desc`),
          sb.query("inventory"),
          checkForDeletes ? sb.count("orders", "country=eq.nigeria") : Promise.resolve(null),
        ]);
        if (remoteOrderCount != null && remoteOrderCount !== ordersRef.current.length) {
          return loadAll(retries, false);
        }
        if (delta && delta.length) {
          setOrders(prev => {
            const byId = new Map(prev.map(x => [x.id, x]));
            delta.forEach(x => byId.set(x.id, x));
            const next = [...byId.values()].sort((x, y) => new Date(y.created_at) - new Date(x.created_at));
            ordersRef.current = next;
            return next;
          });
          const m = maxTs(delta);
          if (m && (!cursor || m > cursor)) syncCursorRef.current = m;
        }
        setInventory(inv || []);
        setSyncError(false);
      }
    } catch (e) {
      if (!loadedRef.current) {
        if (retries > 1) {
          await new Promise(r => setTimeout(r, 1500));
          return loadAll(retries - 1, incremental, checkForDeletes);
        }
        setLoadError(e.message);
        setLoaded(true);
      } else {
        // Already have data — a failed poll is just a sync hiccup (⚠ Offline badge)
        setSyncError(true);
      }
    }
  };

  const refreshInventoryData = async () => {
    const [a, p, inv, wb, pu, fa, tr] = await Promise.all([
      sb.query("agents", "order=created_at.asc"),
      sb.query("products", "order=created_at.asc"),
      sb.query("inventory"),
      sb.query("waybills", "order=created_at.desc"),
      sb.query("stock_purchases", "order=created_at.desc"),
      sb.query("faulty_stock", "order=created_at.desc"),
      sb.query("stock_transfers", "order=created_at.desc"),
    ]);
    setAgents(a || []); setProducts(p || []); setInventory(inv || []);
    setWaybills(wb || []); setPurchases(pu || []); setFaulty(fa || []); setTransfers(tr || []);
  };
  // ─── AUTH: current staff + session restore ───
  const loadMe = async () => {
    let uid = auth.session?.user?.id;
    if (!uid) { const u = await auth.getUser(); uid = u?.id; }
    if (!uid) return null;
    try { const [s] = await sb.query("staff", `auth_user_id=eq.${uid}&select=*`); setMe(s || null); return s || null; }
    catch (e) { return null; }
  };

  const onPasswordSet = async () => {
    const s = await loadMe();
    if (!s || !s.active) { auth.signOut(); setNeedsPassword(false); throw new Error("No active staff profile for this account."); }
    setNeedsPassword(false); setAuthed(true);
    await loadAll();
  };

  const onLogin = async () => {
    const s = await loadMe();
    if (!s) { auth.signOut(); throw new Error("No staff profile for this account — contact your admin."); }
    if (!s.active) { auth.signOut(); setMe(null); throw new Error("Your account is inactive."); }
    setAuthed(true);
    await loadAll();
  };

  const doSignOut = () => { auth.signOut(); setAuthed(false); setMe(null); setLoaded(false); loadedRef.current = false; syncCursorRef.current = null; ordersRef.current = []; };

  useEffect(() => {
    (async () => {
      // Coming back from an invite / password-recovery email?
      const hash = parseAuthHash();
      if (hash && (hash.type === "invite" || hash.type === "recovery")) {
        auth.save(hash);
        window.history.replaceState(null, "", window.location.pathname);
        setNeedsPassword(true);
        setAuthChecking(false);
        return;
      }
      auth.load();
      if (auth.session) {
        const ok = await auth.ensureFresh();
        if (ok) { const s = await loadMe(); if (s && s.active) { setAuthed(true); await loadAll(); } else auth.signOut(); }
        else auth.signOut();
      }
      setAuthChecking(false);
    })();
  }, []);

  useEffect(() => {
    if (!authed) return;
    const leaseKey = `inf-sync-lease:${auth.session?.user?.id || "unknown"}`;
    const claimLease = () => {
      try {
        const now = Date.now();
        const current = JSON.parse(localStorage.getItem(leaseKey) || "null");
        if (current?.tabId && current.tabId !== syncTabIdRef.current && current.expiresAt > now) return false;
        localStorage.setItem(leaseKey, JSON.stringify({ tabId: syncTabIdRef.current, expiresAt: now + 150000 }));
        return JSON.parse(localStorage.getItem(leaseKey) || "{}").tabId === syncTabIdRef.current;
      } catch { return true; }
    };
    const releaseLease = () => {
      try {
        const current = JSON.parse(localStorage.getItem(leaseKey) || "null");
        if (current?.tabId === syncTabIdRef.current) localStorage.removeItem(leaseKey);
      } catch {}
    };
    const sync = () => {
      if (document.hidden || !claimLease()) return;
      loadAll(3, true, true);
    };
    const onVisibility = () => {
      if (document.hidden) releaseLease();
      else sync();
    };
    const onStorage = event => {
      if (event.key === leaseKey && !document.hidden) sync();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("storage", onStorage);
    const interval = setInterval(sync, 90000);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("storage", onStorage);
      releaseLease();
    };
  }, [authed]);

  // Load status history when an order detail is opened (best-effort)
  useEffect(() => {
    if (!viewOrder) { setOrderEvents([]); return; }
    let cancelled = false;
    (async () => {
      try {
        const ev = await sb.query("order_status_events", `order_id=eq.${viewOrder.id}&order=changed_at.desc`);
        if (!cancelled) setOrderEvents(ev || []);
      } catch { if (!cancelled) setOrderEvents([]); }
    })();
    return () => { cancelled = true; };
  }, [viewOrder]);

  useEffect(() => {
    if (!authed || tab !== "ghana" || !ghScope) return;
    let cancelled = false;
    setGhLoading(true);
    setGhRows([]);
    setGhTotal(0);
    sb.rpc("get_ghana_vdl_orders", {
      p_scope: ghScope,
      p_search: ghScope === "synced" ? ghFilters.search || null : null,
      p_vdl_status: ghScope === "synced" ? ghFilters.status || null : null,
      p_from: ghScope === "synced" ? ghFilters.from || null : null,
      p_to: ghScope === "synced" ? ghFilters.to || null : null,
      p_page: ghPage, p_page_size: ghPageSize,
    }).then(rows => {
      if (cancelled) return;
      setGhRows(rows || []);
      setGhTotal(rows?.[0]?.total_count ? Number(rows[0].total_count) : 0);
    }).catch(err => {
      if (!cancelled) { setGhRows([]); setGhTotal(0); showToast(err.message); }
    }).finally(() => { if (!cancelled) setGhLoading(false); });
    return () => { cancelled = true; };
  }, [authed, tab, ghScope, ghFilters, ghPage, ghPageSize]);

  // ─── Derived ───
  const cOrders = useMemo(() => orders.filter(o => o.country === country), [orders, country]);
  const cAgents = useMemo(() => agents.filter(a => a.country === country && a.active !== false), [agents, country]);
  const archivedAgents = useMemo(() => agents.filter(a => a.country === country && a.active === false), [agents, country]);
  const callers = useMemo(() => staff.filter(s => s.role === "caller" && s.active), [staff]);
  const staffByUid = useMemo(() => { const m = {}; staff.forEach(s => { if (s.auth_user_id) m[s.auth_user_id] = s; }); return m; }, [staff]);

  const dupeMap = useMemo(() => {
    const pm = {}; cOrders.forEach(o => { const k = cleanPhone(o.phone); if (k) { if (!pm[k]) pm[k] = []; pm[k].push(o.id); } });
    const d = {}; Object.values(pm).filter(v => v.length > 1).forEach(ids => ids.forEach(id => { d[id] = true; })); return d;
  }, [cOrders]);

  // One date range drives BOTH the overview stats and the orders list below.
  const periodRange = useMemo(() => {
    if (statsRange === "all") return { from: null, to: null };
    const now = nigeriaCalendarNow();
    const monday = d => { const day = d.getDay(), diff = day === 0 ? 6 : day - 1; return new Date(d.getFullYear(), d.getMonth(), d.getDate() - diff); };
    let from = null, to = null;
    if (statsRange === "today") from = nigeriaDayBoundary(now);
    else if (statsRange === "week") from = nigeriaDayBoundary(monday(now));
    else if (statsRange === "lastweek") { const m = monday(now); from = nigeriaDayBoundary(new Date(m.getFullYear(), m.getMonth(), m.getDate() - 7)); to = nigeriaDayBoundary(new Date(m.getFullYear(), m.getMonth(), m.getDate() - 1), true); }
    else if (statsRange === "month") from = nigeriaDayBoundary(new Date(now.getFullYear(), now.getMonth(), 1));
    else if (statsRange === "lastmonth") { from = nigeriaDayBoundary(new Date(now.getFullYear(), now.getMonth() - 1, 1)); to = nigeriaDayBoundary(new Date(now.getFullYear(), now.getMonth(), 0), true); }
    else if (statsRange === "30d") from = new Date(Date.now() - 30 * 864e5);
    else if (statsRange === "90d") from = new Date(Date.now() - 90 * 864e5);
    else if (statsRange === "custom") {
      if (statsFrom) { const [year, month, day] = statsFrom.split("-").map(Number); from = nigeriaDayBoundary(new Date(year, month - 1, day)); }
      if (statsTo) { const [year, month, day] = statsTo.split("-").map(Number); to = nigeriaDayBoundary(new Date(year, month - 1, day), true); }
    }
    return { from, to };
  }, [statsRange, statsFrom, statsTo]);

  const dateKey = nigeriaDateKey;
  const decisionFrom = dateKey(periodRange.from);
  const decisionTo = dateKey(periodRange.to);

  // Mobile side menu: Escape closes it; the page behind doesn't scroll while open.
  useEffect(() => {
    if (!navOpen) return;
    const onKey = e => { if (e.key === "Escape") setNavOpen(false); };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [navOpen]);
  useEffect(() => { if (!isMobile) setNavOpen(false); }, [isMobile]);
  useEffect(() => { try { localStorage.setItem("inf-agent-stock-products", JSON.stringify(agentStockSel)); } catch { /* storage unavailable: just don't remember */ } }, [agentStockSel]);

  // This is deliberately separate from the CRM's 90-second operational poll:
  // it returns one aggregate JSON payload only while Analytics is open.
  useEffect(() => {
    if (!authed || !caps.analytics || tab !== "analytics" || country !== "nigeria") return;
    let cancelled = false;
    setDecisionLoading(true);
    setDecisionError("");
    sb.rpc("get_nigeria_decision_metrics", { p_from: decisionFrom, p_to: decisionTo, p_maturity_days: 7, p_product: focusProduct === "all" ? null : focusProduct })
      .then(data => { if (!cancelled) setDecisionMetrics(data); })
      .catch(error => { if (!cancelled) setDecisionError(error.message || "Could not load decision metrics."); })
      .finally(() => { if (!cancelled) setDecisionLoading(false); });
    // Lead time is a separate, optional call — if the RPC isn't deployed yet the
    // rest of Analytics still works; the tile just stays hidden.
    sb.rpc("get_nigeria_lead_time", { p_from: decisionFrom, p_to: decisionTo, p_product: focusProduct === "all" ? null : focusProduct })
      .then(data => { if (!cancelled) setLeadTime(data); })
      .catch(() => { if (!cancelled) setLeadTime(null); });
    // Add-on sales — optional; hides until the RPC is deployed and there's data.
    sb.rpc("get_nigeria_addon_sales", { p_from: decisionFrom, p_to: decisionTo, p_product: focusProduct === "all" ? null : focusProduct })
      .then(data => { if (!cancelled) setAddonSales(data); })
      .catch(() => { if (!cancelled) setAddonSales(null); });
    return () => { cancelled = true; };
  }, [authed, caps.analytics, tab, country, decisionFrom, decisionTo, focusProduct, decisionRefreshKey]);

  const filtered = useMemo(() => cOrders.filter(o => {
    if (statusF !== "all" && o.status !== statusF) return false;
    if (stateF !== "all" && o.state !== stateF) return false;
    if (agentF === "unassigned" && o.agent_id) return false;
    if (agentF !== "all" && agentF !== "unassigned" && o.agent_id !== agentF) return false;
    if (callerF === "unassigned" && o.assigned_to) return false;
    if (callerF !== "all" && callerF !== "unassigned" && o.assigned_to !== callerF) return false;
    if (dupeF && !dupeMap[o.id]) return false;
    if (productF !== "all" && o.product !== productF) return false;
    if (remitF && !isUnremitted(o)) return false;
    // Unremitted = everything outstanding, whatever the period (old debts still count).
    if (!remitF && periodRange.from && new Date(o.created_at) < periodRange.from) return false;
    if (!remitF && periodRange.to && new Date(o.created_at) > periodRange.to) return false;
    if (search) { const s = search.toLowerCase(); return [o.name, cleanPhone(o.phone), o.address, o.state, o.product, o.notes].some(f => (f || "").toLowerCase().includes(s)); }
    return true;
  }), [cOrders, statusF, stateF, agentF, callerF, dupeF, remitF, periodRange, search, dupeMap, productF]);

  // Caller queue mode: only working statuses, oldest-first (work the backlog)
  const isCaller = me?.role === "caller";
  // View-only roles (viewer/accountant) get read-only order rows — no status
  // dropdown, edit, assign, or selection (RLS blocks those writes anyway;
  // this stops the UI offering controls that would only fail).
  const canEditOrders = caps.orders === "edit";
  const viewOrders = useMemo(() => {
    if (FEATURE_CALLER && isCaller && queueMode) {
      return filtered.filter(o => CALLER_QUEUE_STATUSES.includes(o.status))
        .slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    }
    // Unremitted: longest-outstanding first, so the oldest debts get chased first.
    if (remitF) return filtered.slice().sort((a, b) => new Date(deliveredWhen(a)) - new Date(deliveredWhen(b)));
    return filtered;
  }, [filtered, isCaller, queueMode, remitF]);

  useEffect(() => { setOrdersPage(0); }, [search, statusF, stateF, agentF, callerF, dupeF, productF, periodRange, country, queueMode]);

  const pagedOrders = useMemo(() => viewOrders.slice(ordersPage * ordersPageSize, (ordersPage + 1) * ordersPageSize), [viewOrders, ordersPage, ordersPageSize]);

  const states = useMemo(() => [...new Set(cOrders.map(o => o.state).filter(Boolean))].sort(), [cOrders]);
  const productsList = useMemo(() => [...new Set(cOrders.map(o => o.product).filter(Boolean))].sort(), [cOrders]);

  const statsOrders = useMemo(() => {
    const { from, to } = periodRange;
    return cOrders.filter(o => {
      const d = new Date(o.created_at);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (focusProduct !== "all" && o.product !== focusProduct) return false;
      return true;
    });
  }, [cOrders, periodRange, focusProduct]);

  const stats = useMemo(() => {
    const del = statsOrders.filter(o => o.status === "delivered");
    const rev = del.reduce((s, o) => s + (o.actual_price_collected || o.price || 0), 0);
    const fees = statsOrders.reduce((s, o) => s + (o.delivery_fee || 0), 0);
    const unitsSold = del.reduce((s, o) => s + (o.actual_qty_delivered || o.qty || 0), 0);
    const totalUnitsOrdered = statsOrders.reduce((s, o) => s + (o.qty || 0), 0);
    return { total: statsOrders.length, delivered: del.length, pending: statsOrders.filter(o => o.status === "pending").length, failed: statsOrders.filter(o => o.status === "failed_delivery").length, rev, fees, net: rev - fees, rate: statsOrders.length > 0 ? ((del.length / statsOrders.length) * 100).toFixed(1) : "0", unitsSold, totalUnitsOrdered };
  }, [statsOrders]);

  // Delivery funnel (signature) — computed from real data
  const funnel = useMemo(() => {
    const by = g => statsOrders.filter(o => getStatus(o.status).group === g).length;
    const placed = statsOrders.length;
    const delivered = statsOrders.filter(o => o.status === "delivered").length;
    const neverReached = by("noreach");
    const failedG = by("failed");
    const inProgress = by("progress");
    const reached = placed - neverReached;
    return { placed, reached, delivered, neverReached, failed: failedG, inProgress };
  }, [statsOrders]);

  // Order-derived numbers follow the selected period (statsOrders); live
  // stock stays current (from inventory, not time-scoped).
  const agentSt = useMemo(() => {
    const m = {};
    cAgents.forEach(a => {
      const ao = statsOrders.filter(o => o.agent_id === a.id);
      const del = ao.filter(o => o.status === "delivered");
      const inTransit = ao.filter(o => o.status === "in_transit").length;
      const cancelled = ao.filter(o => o.status === "cancelled" || o.status === "rejected").length;
      const failed = ao.filter(o => o.status === "failed_delivery").length;
      m[a.id] = {
        total: ao.length, delivered: del.length, inTransit, cancelled, failed,
        rate: ao.length > 0 ? ((del.length / ao.length) * 100).toFixed(0) : "-",
        stock: inventory.filter(i => i.agent_id === a.id && (focusProduct === "all" || i.product_name === focusProduct)).reduce((s, i) => s + i.qty, 0),
        fees: ao.reduce((s, o) => s + (o.delivery_fee || 0), 0),
        revenue: del.reduce((s, o) => s + (o.actual_price_collected || o.price || 0), 0),
      };
    });
    return m;
  }, [cAgents, statsOrders, inventory, focusProduct]);

  const agentTotals = useMemo(() => {
    const vals = Object.values(agentSt);
    const assigned = vals.reduce((s, v) => s + v.total, 0);
    const delivered = vals.reduce((s, v) => s + v.delivered, 0);
    return {
      assigned, delivered,
      rate: assigned > 0 ? Math.round(delivered / assigned * 100) : 0,
      units: vals.reduce((s, v) => s + v.stock, 0),
      revenue: vals.reduce((s, v) => s + v.revenue, 0),
    };
  }, [agentSt]);

  // ── Stock vs demand, keyed by state (demand-relative low-stock signals) ──
  // Supply = stock held by agents who cover a state. An agent covering two
  // states counts toward both (they share one pool) — surfaced as a note.
  const stockByState = useMemo(() => {
    const m = {};
    cAgents.forEach(a => (a.states || []).forEach(st => { (m[st] = m[st] || { agents: [], stock: {} }).agents.push(a); }));
    cAgents.forEach(a => {
      const sts = a.states || [];
      if (!sts.length) return;
      inventory.filter(i => i.agent_id === a.id && (focusProduct === "all" || i.product_name === focusProduct)).forEach(i => sts.forEach(st => { if (m[st]) m[st].stock[i.product_name] = (m[st].stock[i.product_name] || 0) + (i.qty || 0); }));
    });
    return m;
  }, [cAgents, inventory, focusProduct]);

  // Demand = units on open orders ("in progress" group) per state × product.
  const demandByState = useMemo(() => {
    const m = {};
    cOrders.forEach(o => {
      if (focusProduct !== "all" && o.product !== focusProduct) return;
      if (getStatus(o.status).group !== "progress" || !o.state || !o.product) return;
      (m[o.state] = m[o.state] || {})[o.product] = (m[o.state][o.product] || 0) + (o.qty || 0);
    });
    return m;
  }, [cOrders, focusProduct]);

  const stockSignal = (o) => {
    const cover = stockByState[o.state];
    if (!cover || !cover.agents.length) return { kind: "noagent", state: o.state };
    const supply = cover.stock[o.product] || 0;
    const demand = (demandByState[o.state] || {})[o.product] || 0;
    return { kind: supply === 0 ? "none" : supply < demand ? "short" : "ok", supply, demand, state: o.state };
  };

  // Every state × product where open demand outruns stock (or no agent covers it).
  const stockShortfalls = useMemo(() => {
    const rows = [];
    Object.entries(demandByState).forEach(([st, prods]) => Object.entries(prods).forEach(([prod, demand]) => {
      const cover = stockByState[st];
      const hasAgent = !!cover?.agents.length;
      const supply = cover?.stock[prod] || 0;
      if (hasAgent && supply >= demand) return;
      rows.push({ state: st, product: prod, supply, demand, shortfall: demand - supply, hasAgent });
    }));
    return rows.sort((a, b) => b.shortfall - a.shortfall);
  }, [demandByState, stockByState]);

  const stateOperations = useMemo(() => {
    const stateNames = new Set([
      ...statsOrders.map(order => order.state).filter(Boolean),
      ...cAgents.flatMap(agent => agent.states || []),
    ]);
    return [...stateNames].map(state => {
      const stateOrders = statsOrders.filter(order => order.state === state);
      const delivered = stateOrders.filter(order => order.status === "delivered");
      const openOrders = stateOrders.filter(order => getStatus(order.status).group === "progress");
      const agentsForState = cAgents.filter(agent => (agent.states || []).includes(state));
      const stockByProduct = {};
      const demandByProduct = {};
      const deliveredByProduct = {};
      const agentStock = agentsForState.map(agent => {
        const items = inventory.filter(item => item.agent_id === agent.id && Number(item.qty || 0) > 0 && (focusProduct === "all" || item.product_name === focusProduct))
          .map(item => ({ product: item.product_name, qty: Number(item.qty || 0) }));
        items.forEach(item => { stockByProduct[item.product] = (stockByProduct[item.product] || 0) + item.qty; });
        return { agent, items };
      }).filter(entry => entry.items.length > 0);
      openOrders.forEach(order => {
        if (!order.product) return;
        demandByProduct[order.product] = (demandByProduct[order.product] || 0) + Number(order.qty || 0);
      });
      delivered.forEach(order => {
        if (!order.product) return;
        const product = deliveredByProduct[order.product] = deliveredByProduct[order.product] || { orders: 0, units: 0 };
        product.orders += 1;
        product.units += Number(order.actual_qty_delivered || order.qty || 0);
      });
      const stockUnits = Object.values(stockByProduct).reduce((total, qty) => total + qty, 0);
      const openUnits = Object.values(demandByProduct).reduce((total, qty) => total + qty, 0);
      const deliveredUnits = delivered.reduce((total, order) => total + Number(order.actual_qty_delivered || order.qty || 0), 0);
      const shortfallUnits = Object.entries(demandByProduct).reduce((total, [product, qty]) => total + Math.max(0, qty - (stockByProduct[product] || 0)), 0);
      return {
        state, orders: stateOrders.length, delivered: delivered.length, deliveredUnits,
        deliveryRate: stateOrders.length ? Math.round(delivered.length / stateOrders.length * 100) : null,
        openOrders: openOrders.length, openUnits, stockUnits, shortfallUnits,
        stockByProduct, demandByProduct, deliveredByProduct, agentStock, agentCount: agentsForState.length,
      };
    }).filter(row => row.orders > 0 || row.stockUnits > 0)
      .sort((left, right) => {
        const leftValue = left[stateSort.key] ?? 0;
        const rightValue = right[stateSort.key] ?? 0;
        const comparison = stateSort.key === "state" ? String(leftValue).localeCompare(String(rightValue)) : leftValue - rightValue;
        return comparison * (stateSort.direction === "asc" ? 1 : -1) || left.state.localeCompare(right.state);
      });
  }, [statsOrders, cAgents, inventory, focusProduct, stateSort]);

  // Phase 7: per-caller effectiveness (over the selected stats period)
  const callerStats = useMemo(() => callers.map(c => {
    const co = statsOrders.filter(o => o.assigned_to === c.auth_user_id);
    const by = stage => co.filter(o => STAGE_OF[o.status] === stage).length;
    const delivered = by("delivered"), lostCall = by("lost_on_call"), lostDel = by("lost_on_delivery"), unfulfilled = by("unfulfilled");
    const open = Math.max(0, co.length - delivered - lostCall - lostDel - unfulfilled);
    const pct = n => co.length ? Math.round(n / co.length * 100) : 0;
    return { id: c.id, name: c.full_name || c.email, assigned: co.length, delivered, lostCall, lostDel, open, rate: pct(delivered), lostCallPct: pct(lostCall), lostDelPct: pct(lostDel) };
  }), [callers, statsOrders]);

  // Phase 7: stale in-transit orders (dispatched > STALE_HOURS ago)
  const staleOrders = useMemo(() => cOrders.filter(o => o.status === "in_transit" && o.dispatched_at && (Date.now() - new Date(o.dispatched_at).getTime()) > STALE_HOURS * 3600 * 1000), [cOrders]);

  // Unremitted (delivered, no delivery fee yet) — all-time, grouped by agent for follow-up.
  const unremitted = useMemo(() => cOrders.filter(isUnremitted), [cOrders]);
  const unremittedByAgent = useMemo(() => {
    const days = o => Math.max(0, Math.floor((Date.now() - new Date(deliveredWhen(o)).getTime()) / 864e5));
    const groups = {};
    unremitted.forEach(o => {
      const key = o.agent_id || "none";
      const g = groups[key] = groups[key] || { key, agent: agents.find(a => a.id === o.agent_id) || null, name: o.agent_name || "", orders: [], amount: 0, oldest: 0 };
      g.orders.push(o);
      g.amount += Number(o.actual_price_collected || o.price || 0);
      g.oldest = Math.max(g.oldest, days(o));
    });
    return Object.values(groups)
      .map(g => ({ ...g, orders: g.orders.slice().sort((a, b) => new Date(deliveredWhen(a)) - new Date(deliveredWhen(b))) }))
      .sort((a, b) => b.oldest - a.oldest || b.amount - a.amount);
  }, [unremitted, agents]);
  const unremittedTotal = unremittedByAgent.reduce((s, g) => s + g.amount, 0);
  const unremittedOldest = unremittedByAgent.reduce((m, g) => Math.max(m, g.oldest), 0);

  // WhatsApp-ready reminder for one agent, listing their unremitted orders oldest-first.
  const remitReminder = g => {
    const shown = g.orders.slice(0, 30);
    return [
      `Hi ${g.agent?.name || g.name || ""}, please send the delivery report and remittance for ${g.orders.length === 1 ? "this delivered order" : `these ${g.orders.length} delivered orders`}:`,
      "",
      ...shown.map((o, i) => `${i + 1}. ${o.name || "Customer"} · ${o.product || ""} x${o.qty || 1} · delivered ${fmtDate(new Date(deliveredWhen(o)))} · ${cur}${Number(o.actual_price_collected || o.price || 0).toLocaleString()}`),
      g.orders.length > shown.length ? `…and ${g.orders.length - shown.length} more` : null,
      "",
      `Total collected: ${cur}${g.amount.toLocaleString()}`,
      "Please include your delivery fee for each. Thank you!",
    ].filter(l => l !== null).join("\n");
  };

  // Monthly trend (last 6 months) — always all-time, independent of the period pills.
  const monthlyTrend = useMemo(() => {
    const m = {};
    cOrders.filter(o => focusProduct === "all" || o.product === focusProduct).forEach(o => {
      const key = (o.created_at || "").slice(0, 7); // YYYY-MM
      if (!key) return;
      const b = m[key] = m[key] || { key, orders: 0, delivered: 0, rev: 0 };
      b.orders++;
      if (o.status === "delivered") { b.delivered++; b.rev += (o.actual_price_collected || o.price || 0); }
    });
    return Object.values(m).sort((a, b) => a.key.localeCompare(b.key)).slice(-6);
  }, [cOrders, focusProduct]);

  // This-month-to-date vs same span of last month (fair like-for-like).
  const momCompare = useMemo(() => {
    const now = nigeriaCalendarNow();
    const thisFrom = nigeriaDayBoundary(new Date(now.getFullYear(), now.getMonth(), 1));
    const prevMonthDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    const lastFrom = nigeriaDayBoundary(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    const lastTo = nigeriaCalendarMoment(new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), prevMonthDays), now.getHours(), now.getMinutes(), now.getSeconds()));
    const calc = (from, to) => {
      const os = cOrders.filter(o => { const d = new Date(o.created_at); return d >= from && d <= to && (focusProduct === "all" || o.product === focusProduct); });
      const del = os.filter(o => o.status === "delivered");
      return { orders: os.length, delivered: del.length, rate: os.length ? Math.round(del.length / os.length * 100) : 0, rev: del.reduce((s, o) => s + (o.actual_price_collected || o.price || 0), 0) };
    };
    return { now: calc(thisFrom, nigeriaCalendarMoment(now)), prev: calc(lastFrom, lastTo) };
  }, [cOrders, focusProduct]);

  // Agents ranked by delivery rate for the selected period (idle = holds stock, delivered nothing).
  const agentLeaderboard = useMemo(() => cAgents.map(a => ({ a, s: agentSt[a.id] || {} }))
    .sort((x, y) => (parseInt(y.s.rate) || -1) - (parseInt(x.s.rate) || -1)), [cAgents, agentSt]);

  // ── Exports (respect the current filters + period, so "export what I see") ──
  const stamp = () => new Date().toISOString().slice(0, 10);
  const exportOrders = () => {
    const cols = [
      { label: "Date", get: o => (o.created_at || "").slice(0, 10) },
      { label: "Name", get: o => o.name },
      { label: "Phone", get: o => cleanPhone(o.phone) },
      { label: "WhatsApp", get: o => cleanPhone(o.whatsapp) },
      { label: country === "ghana" ? "Region" : "State", get: o => o.state },
      { label: "Address", get: o => o.address },
      { label: "Product", get: o => o.product },
      { label: "Package", get: o => o.pack_name },
      { label: "Qty", get: o => o.qty },
      { label: "Price", get: o => o.price },
      { label: "Status", get: o => getStatus(o.status).label },
      { label: "Agent", get: o => o.agent_name },
      { label: "Delivery fee", get: o => o.delivery_fee },
      { label: "Qty delivered", get: o => o.actual_qty_delivered },
      { label: "Collected", get: o => o.actual_price_collected },
      { label: "Delivery date", get: o => o.delivery_date || "" },
      { label: "Payment", get: o => o.payment_option },
      { label: "Caller", get: o => o.assigned_to ? (staffByUid[o.assigned_to]?.full_name || staffByUid[o.assigned_to]?.email || "") : "" },
      { label: "Notes", get: o => o.notes },
    ];
    downloadCSV(`orders-${country}-${stamp()}.csv`, toCSV(cols, viewOrders));
  };
  const exportAgents = () => {
    const cols = [
      { label: "Agent", get: a => a.name },
      { label: "Phone", get: a => cleanPhone(a.phone) },
      { label: country === "ghana" ? "Regions" : "States", get: a => (a.states || []).join("; ") },
      { label: "Assigned", get: a => agentSt[a.id]?.total || 0 },
      { label: "Delivered", get: a => agentSt[a.id]?.delivered || 0 },
      { label: "Delivery rate %", get: a => agentSt[a.id]?.rate ?? "-" },
      { label: "In transit", get: a => agentSt[a.id]?.inTransit || 0 },
      { label: "Cancelled/failed", get: a => (agentSt[a.id]?.cancelled || 0) + (agentSt[a.id]?.failed || 0) },
      { label: "Stock in field", get: a => agentSt[a.id]?.stock || 0 },
      { label: "Revenue delivered", get: a => agentSt[a.id]?.revenue || 0 },
    ];
    downloadCSV(`agents-${country}-${stamp()}.csv`, toCSV(cols, cAgents));
  };

  // ─── DB ACTIONS ───
  // Best-effort status history (won't block or error the status change if the
  // order_status_events table isn't present yet in a given environment).
  const logStatus = async (orderId, from, to) => {
    if (!to || from === to) return;
    try { await sb.insert("order_status_events", { order_id: orderId, from_status: from || null, to_status: to }); } catch (e) { /* best-effort */ }
  };

  // Milestone timestamps stamped on status transitions (Phase 7; flag-gated so it
  // never sends these columns to a prod DB that hasn't run migration 0006 yet).
  const stampFor = (order, status) => {
    if (!FEATURE_CALLER) return {};
    const now = new Date().toISOString();
    const p = {};
    if (status === "confirmed" && !order?.confirmed_at) p.confirmed_at = now;
    if (status === "in_transit" && !order?.dispatched_at) p.dispatched_at = now;
    if (status === "delivered") p.delivered_at = now;
    return p;
  };

  // Snapshot the product's current average cost onto the order the first time it is
  // delivered. Once set it never changes, so historical COGS stays stable as the
  // running average moves later. Safe to always run: migration 0010 added the column,
  // and it only writes when a cost is actually available (never over an existing one).
  const cogsFor = (prevOrder, newStatus, productName) => {
    if (newStatus !== "delivered" || prevOrder?.status === "delivered") return {};
    if (prevOrder?.unit_cost != null) return {};
    const prod = products.find(p => p.name === (productName || prevOrder?.product));
    if (!prod || prod.average_cost == null) return {};
    return { unit_cost: prod.average_cost };
  };

  const doImport = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    setSaving(true);
    const text = await file.text();
    const rows = parseCSV(text);
    const dbRows = csvToDbRows(rows, "nigeria");
    try {
      for (let i = 0; i < dbRows.length; i += 50) {
        await sb.insert("orders", dbRows.slice(i, i + 50));
      }
      await loadAll(3, true);
    } catch (err) { showToast("Import failed: " + err.message); }
    setSaving(false); setShowImport(false); e.target.value = "";
  };

  const doUpdateStatus = async (id, status) => {
    const order = orders.find(o => o.id === id);
    const stamp = stampFor(order, status);
    const cost = cogsFor(order, status);
    setOrders(prev => prev.map(o => o.id === id ? { ...o, status, ...stamp, ...cost } : o));
    try {
      await sb.update("orders", { id }, { status, ...stamp, ...cost });
      logStatus(id, order?.status, status);
      await loadAll(3, true);
    } catch (err) { showToast(err.message); await loadAll(3, true); }
  };

  const doAssign = async (orderId, agentId) => {
    const a = agents.find(x => x.id === agentId);
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, agent_id: agentId, agent_name: a?.name || "" } : o));
    try { await sb.update("orders", { id: orderId }, { agent_id: agentId, agent_name: a?.name || "" }); await loadAll(3, true); } catch (err) { showToast(err.message); await loadAll(3, true); }
    setShowAssign(null);
  };

  const doSaveOrder = async (order) => {
    const { id, created_at, updated_at, ...data } = order;
    const oldOrder = orders.find(o => o.id === id);
    if (data.status) Object.assign(data, stampFor(oldOrder, data.status));
    Object.assign(data, cogsFor(oldOrder, data.status, data.product || oldOrder?.product));
    setOrders(prev => prev.map(o => o.id === id ? { ...o, ...data } : o));
    try {
      await sb.update("orders", { id }, data);
      logStatus(id, oldOrder?.status, data.status);
      await loadAll(3, true);
    } catch (err) { showToast(err.message); await loadAll(3, true); }
    setEditOrder(null);
  };

  const doDeleteOrder = async (id) => {
    if (!window.confirm("Delete this order? This cannot be undone.")) return;
    setOrders(prev => prev.filter(o => o.id !== id));
    try { await sb.delete("orders", { id }); await loadAll(3, true); } catch (err) { showToast(err.message); await loadAll(3, true); }
  };

  const doBulkStatus = async (status) => {
    const ids = [...sel];
    const prevStatus = new Map(orders.filter(o => sel.has(o.id)).map(o => [o.id, o.status]));
    setOrders(prev => prev.map(o => sel.has(o.id) ? { ...o, status, ...stampFor(o, status) } : o));
    setSel(new Set());
    try {
      await sb.rpc("bulk_set_order_status", { p_order_ids: ids, p_status: status });
      ids.forEach(id => logStatus(id, prevStatus.get(id), status));
      await loadAll(3, true);
    } catch (err) { showToast(err.message); await loadAll(3, true); }
  };

  const doBulkDelete = async () => {
    if (!window.confirm(`Delete ${sel.size} order${sel.size !== 1 ? "s" : ""}? This cannot be undone.`)) return;
    const ids = [...sel];
    setOrders(prev => prev.filter(o => !sel.has(o.id)));
    setSel(new Set());
    try { await sb.deleteIn("orders", "id", ids); await loadAll(3, true); } catch (err) { showToast(err.message); await loadAll(3, true); }
  };

  const doBulkAssign = async (agentId) => {
    const a = agents.find(x => x.id === agentId);
    const ids = [...sel];
    setOrders(prev => prev.map(o => sel.has(o.id) ? { ...o, agent_id: agentId, agent_name: a?.name || "" } : o));
    setSel(new Set());
    try { await sb.updateIn("orders", "id", ids, { agent_id: agentId, agent_name: a?.name || "" }); await loadAll(3, true); } catch (err) { showToast(err.message); await loadAll(3, true); }
  };

  // ─── Phase 7: assign orders to a caller (by their auth user id) ───
  const doBulkAssignCaller = async (authUid) => {
    const ids = [...sel];
    const patch = { assigned_to: authUid || null, assigned_at: authUid ? new Date().toISOString() : null };
    setOrders(prev => prev.map(o => sel.has(o.id) ? { ...o, ...patch } : o));
    setSel(new Set());
    try { await Promise.all(ids.map(id => sb.update("orders", { id }, patch))); await loadAll(3, true); } catch (err) { showToast(err.message); await loadAll(3, true); }
  };

  const doAddAgent = async (data) => {
    try { await sb.insert("agents", { ...data, country }); await refreshInventoryData(); } catch (err) { showToast(err.message); }
    setShowAddAgent(false);
  };

  const doArchiveAgent = async (id) => {
    const agent = agents.find(a => a.id === id);
    const stock = inventory.filter(i => i.agent_id === id);
    const unitsInStock = stock.reduce((total, item) => total + (item.qty || 0), 0);
    if (unitsInStock > 0) {
      showToast(`${agent?.name || "This agent"} still has ${unitsInStock} unit${unitsInStock === 1 ? "" : "s"} in stock. Transfer or reconcile the stock before archiving the agent.`);
      return;
    }
    if (!window.confirm(`Archive ${agent?.name || "this agent"}? They will disappear from active agent, stock, and assignment lists. Historical records will remain.`)) return;
    try {
      await sb.update("agents", { id }, { active: false });
      await refreshInventoryData();
      showToast("Agent archived", "success");
    } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doRestoreAgent = async (id) => {
    try {
      await sb.update("agents", { id }, { active: true });
      await refreshInventoryData();
      showToast("Agent restored", "success");
    } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doEditAgent = async (data) => {
    const id = editAgent.id;
    setAgents(prev => prev.map(a => a.id === id ? { ...a, ...data } : a));
    setEditAgent(null);
    try { await sb.update("agents", { id }, data); } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doAddProduct = async (name) => {
    try { await sb.insert("products", { name }); await refreshInventoryData(); } catch (err) { showToast(err.message); }
    setShowAddProduct(false);
  };

  const doEditProduct = async (name) => {
    if (!editProduct?.id) return;
    try {
      await sb.rpc("rename_unused_product", { p_product_id: editProduct.id, p_new_name: name });
      await refreshInventoryData();
      setEditProduct(null);
      showToast("Product renamed", "success");
    } catch (err) { showToast(err.message); }
  };

  const doSetProductBonus = async (product, bonusProduct, perUnit) => {
    const data = { bonus_product: bonusProduct, bonus_qty_per_unit: perUnit };
    setProducts(prev => prev.map(p => p.id === product.id ? { ...p, ...data } : p));
    setEditProduct(null);
    try {
      await sb.update("products", { id: product.id }, data);
      showToast(bonusProduct ? `Each ${product.name} now ships with ${perUnit} × ${bonusProduct}` : "Bonus removed", "success");
    } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doSaveAiSettings = async (data) => {
    setAiSettings(prev => ({ ...(prev || {}), ...data }));
    try { await sb.update("ai_agent_settings", { id: 1 }, { ...data, updated_at: new Date().toISOString() }); showToast("AI agent rules saved. They apply from the next comment.", "success"); }
    catch (err) { showToast(err.message); }
  };

  const doSetGhFactSheet = async (product, text) => {
    const ai_fact_sheet = text.trim() || null;
    setGhProducts(prev => prev.map(p => p.code === product.code ? { ...p, ai_fact_sheet } : p));
    setEditGhFacts(null);
    try { await sb.update("gh_products", { code: product.code }, { ai_fact_sheet }); showToast("Fact sheet saved. The ad-comments AI uses it from the next comment.", "success"); }
    catch (err) { showToast(err.message); }
  };

  const doSetFactSheet = async (product, text) => {
    const ai_fact_sheet = text.trim() || null;
    setProducts(prev => prev.map(p => p.id === product.id ? { ...p, ai_fact_sheet } : p));
    setEditProduct(null);
    try { await sb.update("products", { id: product.id }, { ai_fact_sheet }); showToast("Fact sheet saved. The ad-comments AI uses it from the next comment.", "success"); }
    catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doDeleteProduct = async (product) => {
    if (!window.confirm(`Delete ${product.name}? This only works if it has no stock or transaction history.`)) return;
    try {
      await sb.rpc("delete_unused_product", { p_product_id: product.id });
      await refreshInventoryData();
      showToast("Product deleted", "success");
    } catch (err) { showToast(err.message); }
  };

  const doUpdateStock = async (agentId, productName, qty) => {
    const existing = inventory.find(i => i.agent_id === agentId && i.product_name === productName);
    if (existing) {
      setInventory(prev => prev.map(i => i.id === existing.id ? { ...i, qty } : i));
      try { await sb.update("inventory", { id: existing.id }, { qty }); } catch (err) { showToast(err.message); await refreshInventoryData(); }
    } else {
      try { const res = await sb.insert("inventory", { agent_id: agentId, product_name: productName, qty }); setInventory(prev => [...prev, ...(res || [])]); } catch (err) { showToast(err.message); await refreshInventoryData(); }
    }
  };

  // ─── Phase 4: warehouse / waybills / purchases / faulty ───
  const doSetWarehouseQty = async (prod, qty) => {
    const q = Math.max(0, qty);
    setProducts(prev => prev.map(p => p.id === prod.id ? { ...p, warehouse_qty: q } : p));
    try { await sb.update("products", { id: prod.id }, { warehouse_qty: q }); } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doAddPurchase = async (data) => {
    try {
      await sb.insert("stock_purchases", data);
      await refreshInventoryData();
    } catch (err) { showToast(err.message); }
    setShowAddPurchase(false);
  };

  const doEditPurchase = async (data) => {
    const id = editPurchase?.id;
    if (!id) return;
    try {
      await sb.update("stock_purchases", { id }, data);
      await refreshInventoryData();
      setEditPurchase(null);
      showToast("Purchase updated", "success");
    } catch (err) { showToast(err.message); }
  };

  const doDeletePurchase = async (purchase) => {
    if (!window.confirm(`Delete this ${purchase.quantity}-unit ${purchase.product_name} purchase? Warehouse stock will be reduced by the same quantity.`)) return;
    try {
      await sb.delete("stock_purchases", { id: purchase.id });
      await refreshInventoryData();
      showToast("Purchase deleted and warehouse stock corrected", "success");
    } catch (err) { showToast(err.message); }
  };

  const doAddWaybill = async (data) => {
    try {
      const res = await sb.insert("waybills", data.items.map(item => ({ ...item, agent_id: data.agent_id, status: "pending" })));
      setWaybills(prev => [...(res || []), ...prev]);
    } catch (err) { showToast(err.message); }
    setShowAddWaybill(false);
  };

  const doEditWaybill = async (data) => {
    const id = editWaybill?.id;
    if (!id) return;
    try {
      await sb.update("waybills", { id }, data);
      await refreshInventoryData();
      setEditWaybill(null);
      showToast("Waybill updated and stock reconciled", "success");
    } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doDeleteWaybill = async (waybill) => {
    if (!window.confirm(`Delete this ${waybill.quantity}-unit ${waybill.product_name} waybill? If it was delivered, stock will be returned to the warehouse and removed from the agent.`)) return;
    try {
      await sb.delete("waybills", { id: waybill.id });
      await refreshInventoryData();
      showToast("Waybill deleted and stock reconciled", "success");
    } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doSetWaybillStatus = async (wb, status) => {
    const patch = { status };
    if (status === "delivered" && wb.status !== "delivered") patch.delivered_at = new Date().toISOString();
    setWaybills(prev => prev.map(w => w.id === wb.id ? { ...w, ...patch } : w));
    try {
      await sb.update("waybills", { id: wb.id }, patch);
      await refreshInventoryData();
    } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doAddFaulty = async (data) => {
    try {
      await sb.insert("faulty_stock", { ...data, agent_id: data.agent_id || null });
      await refreshInventoryData();
    } catch (err) { showToast(err.message); }
    setShowAddFaulty(false);
  };

  const doEditFaulty = async (data) => {
    const id = editFaulty?.id;
    if (!id) return;
    try {
      await sb.update("faulty_stock", { id }, data);
      await refreshInventoryData();
      setEditFaulty(null);
      showToast("Faulty stock updated and inventory reconciled", "success");
    } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doDeleteFaulty = async (record) => {
    if (!window.confirm(`Delete this ${record.quantity}-unit faulty stock record? The quantity will be returned to its original stock location.`)) return;
    try {
      await sb.delete("faulty_stock", { id: record.id });
      await refreshInventoryData();
      showToast("Faulty stock deleted and inventory reconciled", "success");
    } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doAddTransfer = async (data) => {
    try {
      await sb.insert("stock_transfers", data);
      await refreshInventoryData();
    } catch (err) { showToast(err.message); await refreshInventoryData(); }
    setShowAddTransfer(false);
  };

  const doEditTransfer = async (data) => {
    const id = editTransfer?.id;
    if (!id) return;
    try {
      await sb.update("stock_transfers", { id }, data);
      await refreshInventoryData();
      setEditTransfer(null);
      showToast("Transfer updated and stock reconciled", "success");
    } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doDeleteTransfer = async (transfer) => {
    if (!window.confirm(`Delete this ${transfer.quantity}-unit ${transfer.product_name} transfer? Stock will be returned to the sending agent and removed from the receiving agent.`)) return;
    try {
      await sb.delete("stock_transfers", { id: transfer.id });
      await refreshInventoryData();
      showToast("Transfer deleted and stock reconciled", "success");
    } catch (err) { showToast(err.message); await refreshInventoryData(); }
  };

  const doInviteStaff = async (data) => {
    try {
      const r = await fetch(`${SUPABASE_URL}/functions/v1/invite-staff`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${authToken}` },
        body: JSON.stringify(data),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Invite failed");
      setStaff(prev => [...prev, d.staff]);
      showToast(`Invite sent to ${data.email}`, "success");
    } catch (e) { showToast(e.message); }
    setShowAddStaff(false);
  };

  const doUpdateStaff = async (id, patch) => {
    setStaff(prev => prev.map(s => s.id === id ? { ...s, ...patch } : s));
    try { await sb.update("staff", { id }, patch); } catch (err) { showToast(err.message); await loadAll(); }
  };

  const doDeleteStaff = async (id) => {
    if (!window.confirm("Remove this staff member? They will lose access.")) return;
    setStaff(prev => prev.filter(s => s.id !== id));
    try { await sb.delete("staff", { id }); } catch (err) { showToast(err.message); await loadAll(); }
  };

  const doSaveTemplate = async (key, msg) => {
    try {
      await sb.upsert("templates", { status_key: key, message: msg }, "status_key");
      setTemplates(prev => ({ ...prev, [key]: msg }));
      showToast("Message saved", "success");
    } catch (err) { showToast(err.message); throw err; }
  };

  const doAddOrder = async (data) => {
    try { await sb.insert("orders", { ...data, country }); await loadAll(3, true); } catch (err) { showToast(err.message); }
    setShowAddOrder(false);
  };

  const getWALink = (o, statusOverride) => waLink(o.whatsapp || o.phone, fillTpl(templates[statusOverride || o.status] || templates.pending || "", o), o.country);

  const copyOrder = async (o) => {
    try { await navigator.clipboard.writeText(orderClipboard(o, cur, products)); showToast("Order details copied", "success"); }
    catch { showToast("Couldn't copy — please try again"); }
  };

  const toggleSel = id => setSel(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = () => { const all = pagedOrders.map(o => o.id); setSel(all.every(id => sel.has(id)) ? new Set() : new Set(all)); };

  // ─── SCREENS ───

  if (authChecking) return (
    <div className="cx-app" style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: T.bg }}>
      <link href={FONTS} rel="stylesheet" />
      <style>{CSS}</style>
      <div style={{ width: "48px", height: "48px", background: `linear-gradient(135deg,${T.accent},${T.accentDark})`, borderRadius: "14px", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", animation: "pulse 1.5s infinite" }}><Store size={24} /></div>
      <style>{`@keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.7;transform:scale(0.96)}}`}</style>
    </div>
  );

  if (needsPassword) return <SetPasswordScreen onDone={onPasswordSet} />;

  if (!authed) return <LoginScreen onLogin={onLogin} />;

  if (!loaded) return (
    <div className="cx-app" style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: T.bg }}>
      <link href={FONTS} rel="stylesheet" />
      <style>{CSS}</style>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: "48px", height: "48px", background: `linear-gradient(135deg,${T.accent},${T.accentDark})`, borderRadius: "14px", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 20px", color: "#fff", animation: "pulse 1.5s infinite" }}><Store size={24} /></div>
        <div style={{ fontFamily: T.fd, fontWeight: 700, fontSize: "18px", color: T.text }}>Loading your data…</div>
        <div style={{ color: T.textMuted, fontSize: "13px", marginTop: "6px" }}>Connecting to Infinistores</div>
        <style>{`@keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.7;transform:scale(0.96)}}`}</style>
      </div>
    </div>
  );

  if (loadError) return (
    <div className="cx-app" style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh", background: T.bg }}>
      <link href={FONTS} rel="stylesheet" />
      <style>{CSS}</style>
      <Card style={{ padding: "30px", maxWidth: "400px", textAlign: "center" }}>
        <div style={{ fontSize: "32px", marginBottom: "12px" }}>⚠️</div>
        <div style={{ fontFamily: T.fd, fontWeight: 700, fontSize: "18px", marginBottom: "8px" }}>Connection Error</div>
        <div style={{ color: T.textMuted, fontSize: "13px", marginBottom: "20px" }}>{loadError}</div>
        <Btn onClick={() => { setLoadError(null); setLoaded(false); loadedRef.current = false; loadAll(); }}>Retry</Btn>
      </Card>
    </div>
  );

  const NAV = [
    { sec: "Operations", items: [
      { id: "orders", label: "Orders", icon: ClipboardList, count: cOrders.length },
      { id: "agents", label: "Agents", icon: Truck, count: cAgents.length },
      { id: "inventory", label: "Inventory", icon: Boxes },
    ] },
    { sec: "Insights", items: [
      ...(caps.analytics ? [{ id: "analytics", label: "Analytics", icon: LayoutDashboard }] : []),
      ...(caps.settings ? [{ id: "templates", label: "Messages", icon: MessageSquare }] : []),
    ] },
    ...(caps.analytics ? [{ sec: "Ghana (VDL)", items: [{ id: "ghana", label: "Fulfilment", icon: Package }] }] : []),
    ...(caps.staff ? [{ sec: "People", items: [{ id: "staff", label: "Staff", icon: Users }] }] : []),
  ].filter(g => g.items.length);
  const navFlat = NAV.flatMap(g => g.items);
  const activeMeta = navFlat.find(n => n.id === tab) || navFlat[0];

  const showStatsStrip = tab === "orders" || tab === "analytics";

  // ── shared content blocks ──
  const kpiCards = [
    { l: "Orders", v: stats.total, accent: "#1a7a4c", icon: ClipboardList },
    { l: "Delivered", v: stats.delivered, d: `${stats.rate}% of period orders`, dir: "flat", accent: "#1d4ed8", icon: CheckCircle2 },
    { l: "Units sold", v: stats.unitsSold, d: `of ${stats.totalUnitsOrdered}`, dir: "flat", accent: "#7c3aed", icon: Package },
    { l: "Pending", v: stats.pending, accent: "#b45309", icon: Clock },
    { l: "Failed", v: stats.failed, accent: "#b91c1c", icon: X },
    // financial cards — only for roles with analytics/finance access
    ...(caps.analytics ? [
      { l: "Revenue", v: `${cur}${stats.rev.toLocaleString()}`, accent: "#1d4ed8", icon: Wallet },
      { l: "Fees", v: `${cur}${stats.fees.toLocaleString()}`, accent: "#ea580c", icon: Truck },
      { l: "Net", v: `${cur}${stats.net.toLocaleString()}`, accent: "#1a7a4c", icon: TrendingUp },
    ] : []),
  ];

  // Rendered via a JSX variable so both screens share one instance definition.
  // (Plain object, NOT useMemo — this line sits after the early returns above,
  // so a hook here would violate the Rules of Hooks.)
  const statsStrip = <StatsStrip cards={kpiCards} range={statsRange} setRange={setStatsRange} from={statsFrom} setFrom={setStatsFrom} to={statsTo} setTo={setStatsTo} product={focusProduct} setProduct={setFocusProduct} products={productsList} />;
  // ── ORDERS ──
  const OrdersScreen = (
    <div>
      <div className="cx-head">
        <div><h1 className="cx-h1">Orders</h1><div className="cx-sub">Confirm, assign and track every order</div></div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {caps.analytics && <Btn v="secondary" onClick={exportOrders}><Download size={15} />Export</Btn>}
          {caps.del && <Btn v="secondary" onClick={() => setShowImport(true)}><Upload size={15} />Import CSV</Btn>}
          {caps.del && <Btn onClick={() => setShowAddOrder(true)}><Plus size={16} />New order</Btn>}
        </div>
      </div>

      {statsStrip}

      {FEATURE_CALLER && staleOrders.length > 0 && <Card style={{ padding: "12px 16px", marginBottom: "12px", background: T.warningBg, border: `1.5px solid #fcd9a8` }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}><AlertTriangle size={16} style={{ color: T.warning }} /><span style={{ fontWeight: 700, color: T.warning, fontSize: "13px" }}>{staleOrders.length} order{staleOrders.length !== 1 ? "s" : ""} stuck in transit over {STALE_HOURS}h — chase these up</span></div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
          {staleOrders.slice(0, 12).map(o => <button key={o.id} onClick={() => setViewOrder(o)} style={{ fontSize: "12px", background: T.surface, border: `1px solid ${T.border}`, borderRadius: "6px", padding: "4px 9px", cursor: "pointer", fontFamily: T.f }}>{o.name} · {Math.floor((Date.now() - new Date(o.dispatched_at).getTime()) / 3600000)}h</button>)}
        </div>
      </Card>}

      {caps.analytics && unremitted.length > 0 && <Card style={{ padding: "12px 16px", marginBottom: "12px", background: T.surfaceAlt, border: `1.5px solid ${T.border}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <Wallet size={16} style={{ color: T.warning, flexShrink: 0 }} />
          <span style={{ fontWeight: 700, fontSize: "13px", color: T.text }}>
            {unremitted.length} delivered order{unremitted.length !== 1 ? "s" : ""} not remitted yet
            <span style={{ fontWeight: 600, color: T.textMuted }}> · <span className="cx-num">{cur}{unremittedTotal.toLocaleString()}</span> with agents · oldest {unremittedOldest}d</span>
          </span>
          <div style={{ marginLeft: "auto", display: "flex", gap: "6px" }}>
            <Btn v={remitF ? "warning" : "secondary"} sz="xs" onClick={() => { setRemitF(f => !f); setStatusF("all"); }}>{remitF ? "Showing unremitted ✕" : "Show orders"}</Btn>
            <Btn v="secondary" sz="xs" onClick={() => setShowRemit(v => !v)}>{showRemit ? "Hide agents" : "By agent"}</Btn>
          </div>
        </div>
        {showRemit && <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "10px" }}>
          {unremittedByAgent.map(g => {
            const ageColor = g.oldest > 7 ? T.danger : g.oldest > 3 ? T.warning : T.textMuted;
            const label = g.agent?.name || g.name || "No agent recorded";
            return <div key={g.key} style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", background: T.surface, border: `1px solid ${T.border}`, borderRadius: "8px", padding: "8px 11px" }}>
              <div style={{ flex: "1 1 160px", minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: "13px" }}>{label}</div>
                <div style={{ fontSize: "11px", color: T.textMuted }}>{g.orders.length} order{g.orders.length !== 1 ? "s" : ""} · <span className="cx-num">{cur}{g.amount.toLocaleString()}</span> · <b style={{ color: ageColor }}>oldest {g.oldest}d</b></div>
              </div>
              <div style={{ display: "flex", gap: "5px" }}>
                <Btn v="secondary" sz="xs" onClick={() => { setRemitF(true); setStatusF("all"); setAgentF(g.agent ? g.agent.id : "unassigned"); }}>Show</Btn>
                {g.agent?.phone && <Btn v="secondary" sz="xs" title={`WhatsApp ${label} the list`} onClick={() => window.open(waLink(g.agent.phone, remitReminder(g), country), "_blank", "noopener")}><MessageCircle size={13} />Remind</Btn>}
                <Btn v="secondary" sz="xs" title="Copy reminder" onClick={async () => { try { await navigator.clipboard.writeText(remitReminder(g)); showToast(`Reminder for ${label} copied`, "success"); } catch { showToast("Couldn't copy — check browser permissions"); } }}><Copy size={13} /></Btn>
              </div>
            </div>;
          })}
          <div style={{ fontSize: "10px", color: T.textMuted }}>ⓘ An order leaves this list once you enter its delivery fee (Edit order). Covers all dates, not just the selected period.</div>
        </div>}
      </Card>}

      {cAgents.length > 0 && stockShortfalls.length > 0 && <Card style={{ padding: "12px 16px", marginBottom: "12px", background: T.dangerBg, border: `1.5px solid #f5c2c2` }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}><AlertTriangle size={16} style={{ color: T.danger }} /><span style={{ fontWeight: 700, color: T.danger, fontSize: "13px" }}>Stock won't cover pending orders in {stockShortfalls.length} spot{stockShortfalls.length !== 1 ? "s" : ""}</span></div>
        <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
          {stockShortfalls.slice(0, 8).map(r => (
            <button key={`${r.state}|${r.product}`} onClick={() => { setStateF(r.state); setStatusF("all"); }} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", background: T.surface, border: `1px solid ${T.border}`, borderRadius: "8px", padding: "7px 11px", cursor: "pointer", fontFamily: T.f, textAlign: "left" }}>
              <span style={{ fontSize: "12px", fontWeight: 700, color: T.text }}>{r.state} · {r.product}</span>
              <span style={{ fontSize: "11px", color: T.textMuted, whiteSpace: "nowrap" }}>{r.hasAgent ? <>{r.supply} in stock · {r.demand} needed <b style={{ color: T.danger }}>(short {r.shortfall})</b></> : <b style={{ color: T.danger }}>no agent covers this state</b>}</span>
            </button>
          ))}
        </div>
        {cAgents.some(a => (a.states || []).length > 1) && <div style={{ fontSize: "10px", color: T.textMuted, marginTop: "8px" }}>ⓘ Some agents cover multiple states; their stock is counted toward each.</div>}
      </Card>}

      <div style={{ display: "flex", gap: "8px", marginBottom: "12px", flexWrap: "wrap" }}>
        <div className="cx-searchbar" style={{ maxWidth: "300px", flex: 1, minWidth: "180px" }}>
          <Search size={15} />
          <input placeholder="Name, phone or address…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {FEATURE_CALLER && isCaller && <div className="cx-seg2">
          <button className={queueMode ? "on" : ""} onClick={() => setQueueMode(true)}>My queue</button>
          <button className={!queueMode ? "on" : ""} onClick={() => setQueueMode(false)}>All mine</button>
        </div>}
        {isMobile ? <Btn v="secondary" sz="sm" onClick={() => setShowFilters(!showFilters)} style={{ background: showFilters ? T.accentLight : T.surface, color: showFilters ? T.accent : T.text }}><Filter size={14} />Filters</Btn> : <>
          <span className={`cx-sel ${statusF !== "all" ? "act" : ""}`}><select value={statusF} onChange={e => setStatusF(e.target.value)}><option value="all">All statuses</option>{STATUSES.map(s => <option key={s.value} value={s.value}>{s.icon} {s.label}</option>)}</select></span>
          <span className={`cx-sel ${stateF !== "all" ? "act" : ""}`}><select value={stateF} onChange={e => setStateF(e.target.value)}><option value="all">All {country === "ghana" ? "regions" : "states"}</option>{states.map(s => <option key={s} value={s}>{s}</option>)}</select></span>
          <span className={`cx-sel ${agentF !== "all" ? "act" : ""}`}><select value={agentF} onChange={e => setAgentF(e.target.value)}><option value="all">All agents</option><option value="unassigned">⚠ Unassigned</option>{cAgents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></span>
          {FEATURE_CALLER && !isCaller && callers.length > 0 && <span className={`cx-sel ${callerF !== "all" ? "act" : ""}`}><select value={callerF} onChange={e => setCallerF(e.target.value)}><option value="all">All callers</option><option value="unassigned">⚠ No caller</option>{callers.map(c => <option key={c.id} value={c.auth_user_id}>{c.full_name || c.email}</option>)}</select></span>}
          <span className={`cx-sel ${productF !== "all" ? "act" : ""}`}><select value={productF} onChange={e => setProductF(e.target.value)}><option value="all">All products</option>{productsList.map(p => <option key={p} value={p}>{p}</option>)}</select></span>
        </>}
        <Btn v={dupeF ? "warning" : "secondary"} sz="sm" onClick={() => setDupeF(!dupeF)}><Users size={14} />{dupeF ? "Dupes ✕" : "Dupes"}</Btn>
        {caps.analytics && <Btn v={remitF ? "warning" : "secondary"} sz="sm" onClick={() => setRemitF(!remitF)} title="Delivered orders with no delivery fee recorded yet"><Wallet size={14} />{remitF ? "Unremitted ✕" : `Unremitted${unremitted.length ? ` (${unremitted.length})` : ""}`}</Btn>}
      </div>

      {isMobile && showFilters && <Card style={{ padding: "14px", marginBottom: "12px" }}><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
        <select value={statusF} onChange={e => setStatusF(e.target.value)} style={{ padding: "9px 10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface }}><option value="all">All statuses</option>{STATUSES.map(s => <option key={s.value} value={s.value}>{s.icon} {s.label}</option>)}</select>
        <select value={stateF} onChange={e => setStateF(e.target.value)} style={{ padding: "9px 10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface }}><option value="all">All {country === "ghana" ? "regions" : "states"}</option>{states.map(s => <option key={s} value={s}>{s}</option>)}</select>
        <select value={agentF} onChange={e => setAgentF(e.target.value)} style={{ padding: "9px 10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface, gridColumn: "1/-1" }}><option value="all">All agents</option><option value="unassigned">⚠ Unassigned</option>{cAgents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        {FEATURE_CALLER && !isCaller && callers.length > 0 && <select value={callerF} onChange={e => setCallerF(e.target.value)} style={{ padding: "9px 10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface, gridColumn: "1/-1" }}><option value="all">All callers</option><option value="unassigned">⚠ No caller</option>{callers.map(c => <option key={c.id} value={c.auth_user_id}>{c.full_name || c.email}</option>)}</select>}
        <select value={productF} onChange={e => setProductF(e.target.value)} style={{ padding: "9px 10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface, gridColumn: "1/-1" }}><option value="all">All products</option>{productsList.map(p => <option key={p} value={p}>{p}</option>)}</select>
      </div></Card>}

      {sel.size > 0 && <div style={{ display: "flex", gap: "6px", marginBottom: "12px", alignItems: "center", background: T.accentLight, padding: "10px 14px", borderRadius: T.rs, border: `1.5px solid ${T.accentMid}`, flexWrap: "wrap" }}>
        <span style={{ fontWeight: 700, color: T.accent, fontSize: "13px" }}>{sel.size} selected</span>
        {isMobile ? <select onChange={e => { if (e.target.value) doBulkStatus(e.target.value); e.target.value = ""; }} style={{ padding: "5px 8px", borderRadius: T.rs, border: `1px solid ${T.border}`, fontSize: "12px", background: T.surface, fontFamily: T.f }}><option value="">Set status…</option>{STATUSES.map(s => <option key={s.value} value={s.value}>{s.icon} {s.label}</option>)}</select>
          : STATUSES.map(s => <Btn key={s.value} v="secondary" sz="xs" onClick={() => doBulkStatus(s.value)} title={s.label}>{s.icon} {s.label}</Btn>)}
        {cAgents.length > 0 && <select onChange={e => { if (e.target.value) doBulkAssign(e.target.value); e.target.value = ""; }} style={{ padding: "5px 8px", borderRadius: T.rs, border: `1px solid ${T.border}`, fontSize: "12px", background: T.surface, fontFamily: T.f }}><option value="">Assign agent…</option>{cAgents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
        {FEATURE_CALLER && caps.del && callers.length > 0 && <select onChange={e => { const v = e.target.value; if (v === "__none__") doBulkAssignCaller(null); else if (v) doBulkAssignCaller(v); e.target.value = ""; }} style={{ padding: "5px 8px", borderRadius: T.rs, border: `1px solid ${T.border}`, fontSize: "12px", background: T.surface, fontFamily: T.f }}><option value="">Assign caller…</option><option value="__none__">— Unassign —</option>{callers.map(c => <option key={c.id} value={c.auth_user_id}>{c.full_name || c.email}</option>)}</select>}
        {caps.del && <Btn v="danger" sz="xs" onClick={doBulkDelete} style={{ marginLeft: "auto" }}><Trash2 size={13} />Delete {sel.size}</Btn>}
        <Btn v="ghost" sz="xs" onClick={() => setSel(new Set())}>✕</Btn>
      </div>}

      {/* MOBILE CARDS */}
      {isMobile ? <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "10px" }}>
        {viewOrders.length === 0 && <Card style={{ padding: "48px 20px", textAlign: "center", color: T.textMuted }}>{cOrders.length === 0 ? "Import a CSV to get started." : "No orders match your filters."}</Card>}
        {pagedOrders.map(o => <Card key={o.id} style={{ padding: "14px", background: sel.has(o.id) ? T.accentLight : T.surface, border: sel.has(o.id) ? `1.5px solid ${T.accentMid}` : `1px solid ${T.border}` }}>
          <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
            {canEditOrders && <input type="checkbox" checked={sel.has(o.id)} onChange={() => toggleSel(o.id)} style={{ marginTop: "3px", width: "16px", height: "16px", accentColor: T.accent, flexShrink: 0 }} />}
            <div style={{ flex: 1, minWidth: 0 }} onClick={() => setViewOrder(o)}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", marginBottom: "4px" }}>
                <div style={{ fontWeight: 700, fontSize: "14px", color: T.text }}>
                  {o.name}{dupeMap[o.id] && <span style={{ background: T.warningBg, color: T.warning, fontSize: "9px", padding: "1px 5px", borderRadius: "4px", marginLeft: "6px", fontWeight: 700 }}>DUPE</span>}
                </div>
                <span className="cx-num" style={{ fontWeight: 700, fontSize: "14px", flexShrink: 0 }}>{cur}{(o.price || 0).toLocaleString()}</span>
              </div>
              <div style={{ fontSize: "12px", color: T.textMuted, marginBottom: "8px" }}>{cleanPhone(o.phone)} · {o.state} · {o.product} ×{o.qty}</div>
              {cAgents.length > 0 && getStatus(o.status).group === "progress" && <div style={{ marginBottom: "8px" }}><StockBadge signal={stockSignal(o)} /></div>}
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                {canEditOrders ? <StatusSelect value={o.status} onChange={e => { e.stopPropagation(); doUpdateStatus(o.id, e.target.value); }} /> : <Pill status={o.status} />}
                {o.agent_name ? <span style={{ fontSize: "11px", color: T.textMuted, background: T.surfaceAlt, padding: "3px 8px", borderRadius: "6px" }}>{o.agent_name}</span> : canEditOrders ? <Btn v="ghost" sz="xs" onClick={e => { e.stopPropagation(); setShowAssign(o.id); }} style={{ color: T.accent }}>+ Assign</Btn> : null}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: "6px", marginTop: "10px", paddingTop: "10px", borderTop: `1px solid ${T.borderLight}`, justifyContent: "flex-end", flexWrap: "wrap" }}>
            {FEATURE_CALLER && <Btn v="secondary" sz="xs" onClick={() => copyOrder(o)}><Copy size={13} />Copy</Btn>}
            <a href={`tel:${cleanPhone(o.phone)}`}><Btn v="secondary" sz="xs"><Phone size={13} />Call</Btn></a>
            <a href={getWALink(o)} target="_blank" rel="noopener noreferrer"><Btn v="whatsapp" sz="xs"><MessageCircle size={13} />WhatsApp</Btn></a>
            {canEditOrders && <Btn v="secondary" sz="xs" onClick={() => setEditOrder({ ...o })}><Pencil size={13} />Edit</Btn>}
            {caps.del && <Btn v="ghost" sz="xs" onClick={() => doDeleteOrder(o.id)} style={{ color: T.danger }}><Trash2 size={13} /></Btn>}
          </div>
        </Card>)}
        <Pagination page={ordersPage} total={viewOrders.length} pageSize={ordersPageSize} onPage={setOrdersPage} onPageSize={n => { setOrdersPageSize(n); setOrdersPage(0); }} />
      </div> : (
        /* DESKTOP TABLE */
        <Card className="cx-tablewrap" style={{ overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table className="cx-table">
              <thead><tr>
                <th style={{ width: "40px" }}>{canEditOrders && <input type="checkbox" checked={pagedOrders.length > 0 && pagedOrders.every(o => sel.has(o.id))} onChange={toggleAll} style={{ width: "15px", height: "15px", accentColor: T.accent }} />}</th>
                <th>Customer</th><th>Product</th><th>{country === "ghana" ? "Region" : "State"}</th><th>Status</th><th>Agent</th><th className="r">Price</th><th className="r">Actions</th>
              </tr></thead>
              <tbody>
                {viewOrders.length === 0 && <tr><td colSpan={8} style={{ padding: "56px", textAlign: "center", color: T.textMuted, fontSize: "14px" }}>{cOrders.length === 0 ? "Import a CSV to get started." : "No orders match your filters."}</td></tr>}
                {pagedOrders.map(o => <tr key={o.id} className={sel.has(o.id) ? "sel" : ""}>
                  <td>{canEditOrders && <input type="checkbox" checked={sel.has(o.id)} onChange={() => toggleSel(o.id)} style={{ width: "15px", height: "15px", accentColor: T.accent }} />}</td>
                  <td className="cx-cust" style={{ cursor: "pointer" }} onClick={() => setViewOrder(o)}>
                    <b>{o.name}{dupeMap[o.id] && <span style={{ background: T.warningBg, color: T.warning, fontSize: "9px", padding: "1px 6px", borderRadius: "4px", marginLeft: "6px", fontWeight: 700 }}>DUPE</span>}</b>
                    <span>{cleanPhone(o.phone)}</span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: "13px", color: T.text }}>{o.product}</div>
                    <div style={{ fontSize: "11px", color: T.textMuted, marginTop: "1px" }}>{o.pack_name} · ×{o.qty}</div>
                  </td>
                  <td style={{ fontSize: "12px", color: T.textMuted }}>{o.state}{cAgents.length > 0 && getStatus(o.status).group === "progress" && <div style={{ marginTop: "4px" }}><StockBadge signal={stockSignal(o)} /></div>}</td>
                  <td>{canEditOrders ? <StatusSelect value={o.status} onChange={e => doUpdateStatus(o.id, e.target.value)} /> : <Pill status={o.status} />}</td>
                  <td>{o.agent_name ? <span style={{ fontSize: "12px", fontWeight: 600, background: T.surfaceAlt, padding: "3px 9px", borderRadius: "6px" }}>{o.agent_name}</span> : canEditOrders ? <Btn v="ghost" sz="xs" onClick={() => setShowAssign(o.id)} style={{ color: T.accent }}>+ Assign</Btn> : <span style={{ color: T.textLight, fontSize: "12px" }}>—</span>}</td>
                  <td className="r">
                    <div className="cx-num" style={{ fontWeight: 700, fontSize: "13px" }}>{cur}{(o.price || 0).toLocaleString()}</div>
                    {o.delivery_fee > 0 && <div style={{ fontSize: "10px", color: T.danger, marginTop: "1px" }}>-{cur}{o.delivery_fee.toLocaleString()} fee</div>}
                  </td>
                  <td className="r"><div style={{ display: "flex", gap: "4px", justifyContent: "flex-end" }}>{FEATURE_CALLER && <Btn v="secondary" sz="xs" title="Copy for WhatsApp" onClick={() => copyOrder(o)}><Copy size={13} /></Btn>}<a href={`tel:${cleanPhone(o.phone)}`}><Btn v="secondary" sz="xs" title="Call customer"><Phone size={13} /></Btn></a><a href={getWALink(o)} target="_blank" rel="noopener noreferrer"><Btn v="whatsapp" sz="xs"><MessageCircle size={13} /></Btn></a>{canEditOrders && <Btn v="secondary" sz="xs" onClick={() => setEditOrder({ ...o })}><Pencil size={13} /></Btn>}{caps.del && <Btn v="ghost" sz="xs" onClick={() => doDeleteOrder(o.id)} style={{ color: T.danger }}><Trash2 size={13} /></Btn>}</div></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <div style={{ padding: "8px 14px", borderTop: `1px solid ${T.borderLight}`, display: "flex", justifyContent: "space-between", alignItems: "center", background: T.surfaceAlt }}>
            <span style={{ fontSize: "11px", color: T.textMuted }}>{viewOrders.length} of {cOrders.length} orders{Object.keys(dupeMap).length > 0 && ` · ${Object.keys(dupeMap).length} duplicates`}</span>
            <Pagination page={ordersPage} total={viewOrders.length} pageSize={ordersPageSize} onPage={setOrdersPage} onPageSize={n => { setOrdersPageSize(n); setOrdersPage(0); }} />
          </div>
        </Card>
      )}
    </div>
  );

  // ── AGENTS ──
  const AgentsScreen = (
    <div>
      <div className="cx-head">
        <div><h1 className="cx-h1">Agents</h1><div className="cx-sub">Delivery agents and their performance</div></div>
        <div style={{ display: "flex", gap: "8px" }}>
          {cAgents.length > 0 && <Btn v="secondary" onClick={exportAgents}><Download size={15} />Export</Btn>}
          {archivedAgents.length > 0 && <Btn v="secondary" onClick={() => setShowArchivedAgents(v => !v)}><Archive size={15} />Archived ({archivedAgents.length})</Btn>}
          {caps.agents === "edit" && <Btn onClick={() => setShowAddAgent(true)}><Plus size={16} />Add agent</Btn>}
        </div>
      </div>
      {cAgents.length > 0 && <PeriodFilter range={statsRange} setRange={setStatsRange} from={statsFrom} setFrom={setStatsFrom} to={statsTo} setTo={setStatsTo} product={focusProduct} setProduct={setFocusProduct} products={productsList} />}
      {cAgents.length > 0 && <div className="cx-grid cx-kpis" style={{ marginBottom: "16px" }}>
        <KPI accent="#1a7a4c" v={agentTotals.assigned} l="Total assigned" icon={ClipboardList} />
        <KPI accent="#1d4ed8" v={agentTotals.delivered} l="Delivered" icon={CheckCircle2} />
        <KPI accent="#f57c00" v={`${agentTotals.rate}%`} l="Avg delivery rate" icon={TrendingUp} />
        <KPI accent="#7c3aed" v={agentTotals.units} l="Units in field" icon={Package} />
        <KPI accent="#1a7a4c" v={`${cur}${agentTotals.revenue.toLocaleString()}`} l="Revenue delivered" icon={Wallet} />
      </div>}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fill,minmax(320px,1fr))", gap: "14px" }}>
        {cAgents.length === 0 && <Card className="cx-empty" style={{ gridColumn: "1/-1" }}><Truck size={40} /><div className="cx-section-t" style={{ color: T.text }}>No agents yet</div><p style={{ marginTop: "4px" }}>Add your first delivery agent to get started.</p></Card>}
        {cAgents.map(a => { const as = agentSt[a.id] || {}; const rn = parseInt(as.rate); const open = Math.max(0, (as.total || 0) - (as.delivered || 0) - (as.inTransit || 0) - (as.cancelled || 0) - (as.failed || 0)); const tot = (as.total || 0) || 1; const seg = [{ v: as.delivered || 0, c: "#1a7a4c" }, { v: as.inTransit || 0, c: "#1d4ed8" }, { v: (as.cancelled || 0) + (as.failed || 0), c: "#b91c1c" }, { v: open, c: "#cbd5e1" }]; return (
          <Card key={a.id} style={{ padding: "18px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
              <div>
                <div style={{ fontWeight: 700, fontFamily: T.fd, fontSize: "15px", color: T.text }}>{a.name}</div>
                <div style={{ fontSize: "11px", color: T.textMuted, marginTop: "2px" }}>{cleanPhone(a.phone)} · {(a.states || []).join(", ")}</div>
              </div>
              <div className="cx-num" style={{ background: rn >= 70 ? T.accentLight : rn >= 40 ? T.warningBg : as.rate === "-" ? T.surfaceAlt : T.dangerBg, color: rn >= 70 ? T.accent : rn >= 40 ? T.warning : as.rate === "-" ? T.textMuted : T.danger, padding: "5px 12px", borderRadius: "20px", fontSize: "14px", fontWeight: 800 }}>{as.rate === "-" ? "—" : as.rate + "%"}</div>
            </div>
            <div style={{ display: "flex", height: "8px", borderRadius: "6px", overflow: "hidden", background: T.surfaceAlt, marginBottom: "12px" }}>
              {seg.map((s, i) => s.v > 0 && <div key={i} style={{ width: `${(s.v / tot) * 100}%`, background: s.c }} />)}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "8px", marginBottom: "10px" }}>
              {[{ l: "Assigned", v: as.total || 0, c: T.text }, { l: "Delivered", v: as.delivered || 0, c: T.accent }, { l: "In transit", v: as.inTransit || 0, c: "#1d4ed8" }, { l: "Cancelled", v: (as.cancelled || 0) + (as.failed || 0), c: T.danger }, { l: "Units", v: as.stock || 0, c: "#7c3aed" }, { l: "Revenue", v: `${cur}${(as.revenue || 0).toLocaleString()}`, c: T.accent }].map(m => (
                <div key={m.l} style={{ textAlign: "center", padding: "8px 4px", background: T.surfaceAlt, borderRadius: T.rs }}>
                  <div className="cx-num" style={{ fontWeight: 800, fontSize: m.l === "Revenue" ? "13px" : "18px", color: m.c }}>{m.v}</div>
                  <div style={{ fontSize: "9px", color: T.textMuted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.5px", marginTop: "2px" }}>{m.l}</div>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: "6px" }}>
              <Btn v="secondary" sz="sm" onClick={() => setShowStock(a.id)} style={{ flex: 1, justifyContent: "center" }}><Boxes size={14} />{caps.inventory === "edit" ? "Manage stock" : "View stock"}</Btn>
              {caps.agents === "edit" && <Btn v="secondary" sz="sm" onClick={() => setEditAgent(a)}><Pencil size={14} />Edit</Btn>}
              {caps.agents === "edit" && <Btn v="ghost" sz="sm" onClick={() => doArchiveAgent(a.id)} title="Archive agent" style={{ color: T.textMuted }}><Archive size={14} /></Btn>}
            </div>
          </Card>
        ); })}
      </div>
      {showArchivedAgents && archivedAgents.length > 0 && <Card style={{ marginTop: "16px", padding: "14px 16px" }}>
        <div style={{ fontWeight: 700, fontFamily: T.fd, fontSize: "14px", marginBottom: "8px" }}>Archived agents</div>
        <div style={{ display: "grid", gap: "6px" }}>{archivedAgents.map(a => <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", padding: "8px 0", borderTop: `1px solid ${T.borderLight}` }}>
          <div><div style={{ fontWeight: 600, fontSize: "13px" }}>{a.name}</div><div style={{ color: T.textMuted, fontSize: "11px" }}>{cleanPhone(a.phone)} · {(a.states || []).join(", ") || "No states"}</div></div>
          {caps.agents === "edit" && <Btn v="secondary" sz="sm" onClick={() => doRestoreAgent(a.id)}><RotateCcw size={13} />Restore</Btn>}
        </div>)}</div>
      </Card>}
    </div>
  );

  // ── INVENTORY ──
  const invSubs = [
    { id: "products", label: "Products" },
    { id: "agent", label: "Agent stock" },
    { id: "waybills", label: "Waybills" },
    { id: "transfers", label: "Transfers" },
    { id: "buy", label: "Buy stock" },
    { id: "faulty", label: "Faulty stock" },
  ];
  const withAgents = name => cAgents.reduce((s, a) => s + (inventory.find(i => i.agent_id === a.id && i.product_name === name)?.qty || 0), 0);
  const agentName = id => agents.find(a => a.id === id)?.name || "—";
  const invHeaderBtn = {
    products: caps.products === "edit" ? <Btn onClick={() => setShowAddProduct(true)}><Plus size={16} />Add product</Btn> : null,
    waybills: <Btn onClick={() => setShowAddWaybill(true)}><Plus size={16} />New waybill</Btn>,
    transfers: <Btn onClick={() => setShowAddTransfer(true)}><Plus size={16} />New transfer</Btn>,
    buy: <Btn onClick={() => setShowAddPurchase(true)}><Plus size={16} />Record purchase</Btn>,
    faulty: <Btn onClick={() => setShowAddFaulty(true)}><Plus size={16} />Log faulty</Btn>,
  }[invTab];

  const InventoryScreen = (
    <div>
      <div className="cx-head">
        <div><h1 className="cx-h1">Inventory &amp; stock</h1><div className="cx-sub">Warehouse and field stock in one place</div></div>
        {caps.inventory === "edit" && invHeaderBtn}
      </div>
      <div className="cx-tabs">{invSubs.map(s => <button key={s.id} className={`cx-tab ${invTab === s.id ? "on" : ""}`} onClick={() => setInvTab(s.id)}>{s.label}</button>)}</div>

      {invTab === "products" && (products.length === 0 ? <Card className="cx-empty"><Boxes size={40} /><div className="cx-section-t" style={{ color: T.text }}>No products yet</div></Card> :
        <Card style={{ overflow: "hidden" }}><div style={{ overflowX: "auto" }}><table className="cx-table">
          <thead><tr><th>Product</th><th className="r">In warehouse</th><th className="r">With agents</th><th className="r">Total</th>{caps.products === "edit" && <th className="r">Actions</th>}</tr></thead>
          <tbody>{products.map(p => { const wa = withAgents(p.name); const wh = p.warehouse_qty || 0; return (
            <tr key={p.id}>
              <td><b style={{ fontWeight: 600 }}>{p.name}</b>{p.bonus_product && Number(p.bonus_qty_per_unit) > 0 && <div style={{ fontSize: "11px", color: T.textMuted }}>+{p.bonus_qty_per_unit} {p.bonus_product} free per unit</div>}</td>
              <td className="r">{caps.products === "edit" ? <input type="number" defaultValue={wh} key={wh} onBlur={e => { const v = Math.max(0, +e.target.value || 0); if (v !== wh) doSetWarehouseQty(p, v); }} style={{ width: "72px", textAlign: "right", padding: "5px 8px", border: `1.5px solid ${T.border}`, borderRadius: "6px", fontFamily: T.fd, fontWeight: 700 }} /> : <span className="cx-num" style={{ fontWeight: 700 }}>{wh}</span>}</td>
              <td className="r cx-num" style={{ color: wa ? T.accent : T.textLight }}>{wa}</td>
              <td className="r cx-num" style={{ fontWeight: 800 }}>{wh + wa}</td>
              {caps.products === "edit" && <td className="r"><div style={{ display: "flex", gap: "4px", justifyContent: "flex-end" }}><Btn v="secondary" sz="xs" onClick={() => setEditProduct(p)}><Pencil size={13} />Edit</Btn><Btn v="ghost" sz="xs" onClick={() => doDeleteProduct(p)} style={{ color: T.danger }} aria-label={`Delete ${p.name}`}><Trash2 size={14} /></Btn></div></td>}
            </tr>
          ); })}</tbody>
        </table></div></Card>
      )}

      {invTab === "agent" && (cAgents.length === 0 ? <Card className="cx-empty"><Truck size={40} /><div className="cx-section-t" style={{ color: T.text }}>No agents yet</div></Card> :
        (() => {
          // Agents × products matrix: pick the products to compare side by side.
          const names = new Set(products.map(p => p.name));
          const chosen = agentStockSel.filter(n => names.has(n));
          const cols = chosen.length ? products.filter(p => chosen.includes(p.name)) : products;
          const toggle = n => setAgentStockSel(sel => { const s = sel.filter(x => names.has(x)); return s.includes(n) ? s.filter(x => x !== n) : [...s, n]; });
          const qtyOf = {};
          inventory.forEach(i => { qtyOf[`${i.agent_id}|${i.product_name}`] = Number(i.qty) || 0; });
          const q = (a, p) => qtyOf[`${a.id}|${p.name}`] || 0;
          const term = agentStockQ.trim().toLowerCase();
          const rows = cAgents
            .filter(a => !term || a.name.toLowerCase().includes(term) || (a.states || []).some(s => s.toLowerCase().includes(term)))
            .filter(a => !agentStockHideEmpty || cols.some(p => q(a, p) !== 0));
          const chip = on => ({ fontSize: "12px", fontWeight: 600, padding: "5px 11px", borderRadius: "20px", cursor: "pointer", fontFamily: T.f,
            border: `1.5px solid ${on ? T.accent : T.border}`, background: on ? T.accentLight : T.surface, color: on ? T.accent : T.text });
          const cell = v => <span className="cx-num" title={v < 0 ? "Recorded stock is below zero: this agent gave out more than the CRM shows they had. Correct it with a waybill." : undefined}
            style={{ fontWeight: 700, color: v <= 5 && v !== 0 ? T.danger : v === 0 ? T.textLight : T.text }}>{v}{v > 0 && v <= 5 && " ⚠"}{v < 0 && <span style={{ fontSize: "10px", marginLeft: "4px" }}>short</span>}</span>;
          // Frozen first column (for side-scrolling on phones). Browsers drop
          // collapsed borders on sticky cells, so draw the row divider as a shadow.
          const sticky = { position: "sticky", left: 0, background: T.surface, zIndex: 1, boxShadow: "inset 0 -1px 0 var(--line-2)" };
          return <>
            <Card style={{ padding: "12px 14px", marginBottom: "10px" }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center", marginBottom: "10px" }}>
                <span style={{ fontSize: "11px", fontWeight: 700, color: T.textMuted, textTransform: "uppercase", marginRight: "2px" }}>Show</span>
                <button style={chip(!chosen.length)} onClick={() => setAgentStockSel([])}>All products</button>
                {products.map(p => <button key={p.id} style={chip(chosen.includes(p.name))} onClick={() => toggle(p.name)} aria-pressed={chosen.includes(p.name)}>{p.name}</button>)}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                <div className="cx-searchbar" style={{ flex: "1 1 200px", maxWidth: "320px" }}><Search size={15} /><input placeholder="Filter agents or states…" value={agentStockQ} onChange={e => setAgentStockQ(e.target.value)} /></div>
                <button style={chip(agentStockHideEmpty)} onClick={() => setAgentStockHideEmpty(v => !v)} aria-pressed={agentStockHideEmpty}>Hide agents with none</button>
              </div>
            </Card>
            <Card style={{ overflow: "hidden" }}><div style={{ overflowX: "auto" }}><table className="cx-table">
              <thead><tr><th style={{ ...sticky, zIndex: 2, minWidth: "140px", boxShadow: "inset 0 -1px 0 var(--line)" }}>Agent</th>{cols.map(p => <th key={p.id} className="r" style={{ whiteSpace: "nowrap" }}>{p.name}</th>)}</tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={cols.length + 1} style={{ color: T.textMuted, textAlign: "center", padding: "20px" }}>No agents match.</td></tr>}
                {rows.map(a => <tr key={a.id}>
                  <td style={sticky}><div style={{ fontWeight: 600 }}>{a.name}</div>{(a.states || []).length > 0 && <div style={{ fontSize: "11px", color: T.textMuted }}>{a.states.join(", ")}</div>}</td>
                  {cols.map(p => <td key={p.id} className="r">{cell(q(a, p))}</td>)}
                </tr>)}
              </tbody>
              <tfoot><tr style={{ background: T.surfaceAlt }}>
                <td style={{ ...sticky, background: T.surfaceAlt, fontWeight: 700 }}>{term || agentStockHideEmpty ? "Shown agents" : "All agents"}</td>
                {cols.map(p => { const t = rows.reduce((s, a) => s + q(a, p), 0); return <td key={p.id} className="r cx-num" style={{ fontWeight: 800, color: t ? T.accent : T.textLight }}>{t}</td>; })}
              </tr></tfoot>
            </table></div></Card>
          </>;
        })()
      )}

      {invTab === "waybills" && (waybills.length === 0 ? <Card className="cx-empty"><Truck size={40} /><div className="cx-section-t" style={{ color: T.text }}>No waybills yet</div><p style={{ marginTop: "4px" }}>Dispatch warehouse stock to an agent; mark it delivered to move it into their stock.</p></Card> :
        <Card style={{ overflow: "hidden" }}><div style={{ overflowX: "auto" }}><table className="cx-table">
          <thead><tr><th>Date</th><th>Product</th><th>Agent</th><th className="r">Qty</th><th>Status</th>{caps.inventory === "edit" && <th className="r">Actions</th>}</tr></thead>
          <tbody>{waybills.map(w => { const st = WB_STATUS[w.status] || WB_STATUS.pending; return (
            <tr key={w.id}>
              <td style={{ fontSize: "12px", color: T.textMuted }}>{fmtDate(w.created_at)}</td>
              <td>{w.product_name}</td>
              <td style={{ fontSize: "12px" }}>{agentName(w.agent_id)}</td>
              <td className="r cx-num" style={{ fontWeight: 700 }}>{w.quantity}</td>
              <td><span className="cx-pill" style={{ color: st.color, background: st.bg }}><span className="dot" />{st.label}</span></td>
              {caps.inventory === "edit" && <td className="r"><div style={{ display: "flex", gap: "4px", justifyContent: "flex-end" }}>{w.status !== "delivered" && <>{w.status === "pending" && <Btn v="secondary" sz="xs" onClick={() => doSetWaybillStatus(w, "in_transit")}>In transit</Btn>}<Btn sz="xs" onClick={() => doSetWaybillStatus(w, "delivered")}>Delivered</Btn></>}<Btn v="secondary" sz="xs" onClick={() => setEditWaybill(w)}><Pencil size={13} />Edit</Btn><Btn v="ghost" sz="xs" onClick={() => doDeleteWaybill(w)} style={{ color: T.danger }} aria-label={`Delete ${w.product_name} waybill`}><Trash2 size={14} /></Btn></div></td>}
            </tr>
          ); })}</tbody>
        </table></div></Card>
      )}

      {invTab === "transfers" && (transfers.length === 0 ? <Card className="cx-empty"><Truck size={40} /><div className="cx-section-t" style={{ color: T.text }}>No transfers yet</div><p style={{ marginTop: "4px" }}>Move stock from one agent to another to rebalance the field.</p></Card> :
        <Card style={{ overflow: "hidden" }}><div style={{ overflowX: "auto" }}><table className="cx-table">
          <thead><tr><th>Date</th><th>Product</th><th>From</th><th>To</th><th className="r">Qty</th>{caps.inventory === "edit" && <th className="r">Actions</th>}</tr></thead>
          <tbody>{transfers.map(t => (
            <tr key={t.id}>
              <td style={{ fontSize: "12px", color: T.textMuted }}>{fmtDate(t.created_at)}</td>
              <td>{t.product_name}</td>
              <td style={{ fontSize: "12px" }}>{agentName(t.from_agent_id)}</td>
              <td style={{ fontSize: "12px" }}>{agentName(t.to_agent_id)}</td>
              <td className="r cx-num" style={{ fontWeight: 700 }}>{t.quantity}</td>
              {caps.inventory === "edit" && <td className="r"><div style={{ display: "flex", gap: "4px", justifyContent: "flex-end" }}><Btn v="secondary" sz="xs" onClick={() => setEditTransfer(t)}><Pencil size={13} />Edit</Btn><Btn v="ghost" sz="xs" onClick={() => doDeleteTransfer(t)} style={{ color: T.danger }} aria-label={`Delete ${t.product_name} transfer`}><Trash2 size={14} /></Btn></div></td>}
            </tr>
          ))}</tbody>
        </table></div></Card>
      )}

      {invTab === "buy" && (purchases.length === 0 ? <Card className="cx-empty"><Package size={40} /><div className="cx-section-t" style={{ color: T.text }}>No purchases logged</div></Card> :
        <Card style={{ overflow: "hidden" }}><div style={{ overflowX: "auto" }}><table className="cx-table">
          <thead><tr><th>Date</th><th>Product</th><th className="r">Qty</th><th className="r">Unit cost</th><th className="r">Total</th><th>Note</th>{caps.inventory === "edit" && <th className="r">Actions</th>}</tr></thead>
          <tbody>{purchases.map(pu => (
            <tr key={pu.id}>
              <td style={{ fontSize: "12px", color: T.textMuted }}>{fmtDate(pu.created_at)}</td>
              <td>{pu.product_name}</td>
              <td className="r cx-num">{pu.quantity}</td>
              <td className="r cx-num">{pu.unit_cost != null ? cur + (+pu.unit_cost).toLocaleString() : "—"}</td>
              <td className="r cx-num" style={{ fontWeight: 700 }}>{pu.unit_cost != null ? cur + (pu.quantity * +pu.unit_cost).toLocaleString() : "—"}</td>
              <td style={{ fontSize: "12px", color: T.textMuted }}>{pu.note}</td>
              {caps.inventory === "edit" && <td className="r"><div style={{ display: "flex", gap: "4px", justifyContent: "flex-end" }}><Btn v="secondary" sz="xs" onClick={() => setEditPurchase(pu)}><Pencil size={13} />Edit</Btn><Btn v="ghost" sz="xs" onClick={() => doDeletePurchase(pu)} style={{ color: T.danger }} aria-label={`Delete ${pu.product_name} purchase`}><Trash2 size={14} /></Btn></div></td>}
            </tr>
          ))}</tbody>
        </table></div></Card>
      )}

      {invTab === "faulty" && (faulty.length === 0 ? <Card className="cx-empty"><Package size={40} /><div className="cx-section-t" style={{ color: T.text }}>No faulty stock logged</div></Card> :
        <Card style={{ overflow: "hidden" }}><div style={{ overflowX: "auto" }}><table className="cx-table">
          <thead><tr><th>Date</th><th>Product</th><th>From</th><th className="r">Qty</th><th>Reason</th>{caps.inventory === "edit" && <th className="r">Actions</th>}</tr></thead>
          <tbody>{faulty.map(f => (
            <tr key={f.id}>
              <td style={{ fontSize: "12px", color: T.textMuted }}>{fmtDate(f.created_at)}</td>
              <td>{f.product_name}</td>
              <td style={{ fontSize: "12px" }}>{f.agent_id ? agentName(f.agent_id) : "Warehouse"}</td>
              <td className="r cx-num" style={{ fontWeight: 700 }}>{f.quantity}</td>
              <td style={{ fontSize: "12px", color: T.textMuted }}>{f.reason}</td>
              {caps.inventory === "edit" && <td className="r"><div style={{ display: "flex", gap: "4px", justifyContent: "flex-end" }}><Btn v="secondary" sz="xs" onClick={() => setEditFaulty(f)}><Pencil size={13} />Edit</Btn><Btn v="ghost" sz="xs" onClick={() => doDeleteFaulty(f)} style={{ color: T.danger }} aria-label={`Delete ${f.product_name} faulty record`}><Trash2 size={14} /></Btn></div></td>}
            </tr>
          ))}</tbody>
        </table></div></Card>
      )}

    </div>
  );

  // ── ANALYTICS (with delivery funnel signature) ──
  const outcomes = [
    { v: funnel.delivered, c: "#1a7a4c", t: "Delivered" },
    { v: funnel.failed, c: "#b91c1c", t: "Failed / cancelled" },
    { v: funnel.inProgress, c: "#f59e0b", t: "In progress" },
    { v: funnel.neverReached, c: "#94a3b8", t: "Never reached" },
  ];
  const outTot = funnel.placed || 1;
  const decisionOverview = decisionMetrics?.overview || {};
  const decisionFinance = decisionMetrics?.finance || {};
  const decisionProducts = decisionMetrics?.products || [];
  const decisionPackages = decisionMetrics?.packages || [];
  const matureEligible = Number(decisionOverview.mature_eligible || 0);
  const matureResolved = Number(decisionOverview.mature_resolved || 0);
  const matureDeliveryRate = matureEligible > 0 ? Math.round(Number(decisionOverview.mature_delivered || 0) / matureEligible * 100) : null;
  const resolvedDeliveryRate = matureResolved > 0 ? Math.round(Number(decisionOverview.mature_delivered || 0) / matureResolved * 100) : null;
  const averageUnitsPerDeliveredOrder = Number(decisionOverview.delivered_orders || 0) > 0
    ? Number(decisionOverview.delivered_units || 0) / Number(decisionOverview.delivered_orders || 0) : null;
  const decisionMoney = value => `${cur}${Math.round(Number(value || 0)).toLocaleString()}`;
  const toggleStateSort = key => setStateSort(current => ({ key, direction: current.key === key && current.direction === "desc" ? "asc" : "desc" }));
  const StateSortHeader = ({ label, sortKey, right = false }) => {
    const active = stateSort.key === sortKey;
    const arrow = active ? stateSort.direction === "asc" ? "↑" : "↓" : "↕";
    return <th className={right ? "r" : ""}><button className={`cx-sort-header${active ? " on" : ""}`} onClick={() => toggleStateSort(sortKey)} title={`Sort by ${label}`} aria-label={`Sort by ${label}`}><span>{label}</span><span className="arr" aria-hidden="true">{arrow}</span></button></th>;
  };
  // Role-aware analytics sub-tabs: accountant sees the money views (Overview +
  // Products); managers/admins also get People and States.
  const anaTabs = [
    { id: "overview", label: "Overview" },
    { id: "products", label: "Products" },
    ...(me?.role === "accountant" ? [] : [{ id: "people", label: "People" }, { id: "states", label: "States" }]),
  ];
  const activeAnaTab = anaTabs.some(t => t.id === anaTab) ? anaTab : "overview";
  const AnalyticsScreen = (
    <div className="cx-analytics">
      <div className="cx-head">
        <div><h1 className="cx-h1">Analytics</h1><div className="cx-sub">{country === "ghana" ? "Ghana" : "Nigeria"} · order-to-doorstep performance</div></div>
      </div>
      {statsStrip}

      <div className="cx-tabs">{anaTabs.map(s => <button key={s.id} className={`cx-tab ${activeAnaTab === s.id ? "on" : ""}`} onClick={() => setAnaTab(s.id)}>{s.label}</button>)}</div>

      {activeAnaTab === "products" && country === "nigeria" && <Card className="cx-insight-card">
        <div className="cx-card-head">
          <div><div className="cx-section-t">Decision overview</div><div className="cx-sub">Nigeria only · {focusProduct === "all" ? "all products" : focusProduct} · selected-period results use the order-received date</div></div>
          <Btn v="secondary" sz="xs" onClick={() => setDecisionRefreshKey(value => value + 1)} disabled={decisionLoading}><RefreshCw size={13} />{decisionLoading ? "Loading" : "Refresh"}</Btn>
        </div>
        {decisionError ? <div style={{ margin: "0 18px 18px", padding: "12px 14px", borderRadius: T.r, background: T.warningBg, color: T.warning, fontSize: "12px", fontWeight: 600 }}>Decision metrics are unavailable: {decisionError}</div> : decisionLoading && !decisionMetrics ? <div style={{ padding: "0 18px 18px", color: T.textMuted, fontSize: "13px" }}>Loading a compact decision summary…</div> : decisionMetrics && <div className="cx-insight-body">
          <div className="cx-grid cx-insight-kpis">
            {[
              { l: "7-day cohort delivery rate", v: matureDeliveryRate == null ? "-" : `${matureDeliveryRate}%`, d: matureEligible ? `${decisionOverview.mature_delivered} of ${matureEligible} eligible orders` : "No eligible mature orders" },
              { l: "Delivered units", v: Number(decisionOverview.delivered_units || 0).toLocaleString(), d: averageUnitsPerDeliveredOrder == null ? "No delivered orders" : `${averageUnitsPerDeliveredOrder.toFixed(1)} units per delivered order` },
              { l: "Delivered sales", v: decisionMoney(decisionOverview.net_revenue), d: `${Number(decisionOverview.delivered_orders || 0).toLocaleString()} orders received this period, after delivery fees` },
              ...(leadTime && Number(leadTime.sample || 0) > 0 ? [{
                l: "Avg. delivery time",
                v: `${leadTime.avg_days} days`,
                d: `Median ${leadTime.median_days}d · 90% within ${leadTime.p90_days}d${Number(leadTime.missing_timestamp || 0) > 0 ? ` · ${leadTime.sample} of ${leadTime.delivered_orders} orders have a delivery date` : ""}`,
              }] : []),
              { l: "Tagged ad spend", v: decisionMoney(decisionFinance.tagged_ad_spend), d: Number(decisionFinance.unallocated_ad_spend || 0) > 0 ? `${decisionMoney(decisionFinance.unallocated_ad_spend)} still unallocated` : "All recorded spend is tagged" },
              { l: "Cash received", v: focusProduct === "all" ? decisionMoney(decisionFinance.cash_received) : "—", d: focusProduct === "all" ? "Cash-flow entries recorded this period" : "Cash is not allocated by product" },
            ].map(card => <div key={card.l} className="cx-insight-kpi">
              <div className="label">{card.l}</div>
              <div className="value">{card.v}</div>
              <div className="detail">{card.d}</div>
            </div>)}
          </div>
          <div className="cx-outcome-chips">
            {[
              { l: "Delivered", v: decisionOverview.mature_delivered, c: T.accent, bg: T.accentLight },
              { l: "Still open", v: decisionOverview.mature_open, c: T.warning, bg: T.warningBg },
              { l: "Failed / cancelled", v: decisionOverview.mature_failed, c: T.danger, bg: T.dangerBg },
              { l: "Out of stock (excluded)", v: decisionOverview.mature_out_of_stock, c: T.textMuted, bg: T.surfaceAlt },
            ].map(outcome => <span key={outcome.l} className="cx-outcome-chip" style={{ color: outcome.c, background: outcome.bg }}>{outcome.l}: {Number(outcome.v || 0).toLocaleString()}</span>)}
          </div>
          {addonSales && Number(addonSales.total_units || 0) > 0 && <div style={{ margin: "0 0 12px", padding: "12px 14px", borderRadius: T.r, background: T.surfaceAlt, border: `1px solid ${T.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "6px" }}>
              <div style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", color: T.textMuted }}>Add-on sales</div>
              <div style={{ fontSize: "11px", color: T.textMuted }}>delivered orders · already included in Delivered sales above</div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "8px" }}>
              {(addonSales.by_name || []).map(a => <span key={a.name} style={{ fontSize: "12px", fontWeight: 600, padding: "4px 10px", borderRadius: "20px", background: T.accentLight, color: T.accent }}>
                {a.name}: <span className="cx-num">{Number(a.units || 0).toLocaleString()}</span> sold · <span className="cx-num">{decisionMoney(a.revenue)}</span>
              </span>)}
            </div>
          </div>}
          <div style={{ margin: "0 0 4px" }}><Btn v="secondary" sz="xs" onClick={() => setShowDecisionNote(v => !v)}>{showDecisionNote ? "Hide how this is calculated" : "How is this calculated?"}</Btn></div>
          {showDecisionNote && <div className="cx-insight-note">
            “7-day cohort” includes every order received at least {decisionMetrics.maturity_days} days ago. The headline rate is delivered ÷ all eligible cohort orders, so still-open orders remain in the denominator; only out-of-stock orders are excluded. {resolvedDeliveryRate != null ? ` Among resolved orders only, the rate is ${resolvedDeliveryRate}% (${decisionOverview.mature_delivered} of ${matureResolved}).` : ""} {Number(decisionOverview.maturing_orders || 0) > 0 ? `${decisionOverview.maturing_orders} newer orders are still maturing.` : ""} Stock cover still uses units actually delivered in the last 28 days.
          </div>}
          <div className="cx-insight-section">
          <div className="cx-insight-section-head"><div className="cx-section-t">Product performance</div><div className="cx-sub">Orders, delivery, revenue and ad spend</div></div>
          <div style={{ overflowX: "auto" }}><table className="cx-table cx-table-dense">
            <thead><tr><th>Product</th><th className="r">Orders</th><th className="r">7-day cohort rate</th><th className="r">Delivered orders / units</th><th className="r">Delivered sales</th><th className="r">Ad spend</th><th className="r">Ad spend / delivery</th></tr></thead>
            <tbody>{decisionProducts.map(product => {
              const rate = product.delivery_rate == null ? "-" : `${product.delivery_rate}%`;
              const revenueShare = product.revenue_share == null ? "" : ` · ${product.revenue_share}%`;
              const adPerDelivery = product.ad_spend_per_delivered_order == null ? "-" : decisionMoney(product.ad_spend_per_delivered_order);
              // Add-on rows (e.g. refills) have no orders of their own — they ride on other orders.
              const addon = !!product.is_addon;
              return <tr key={product.product}><td className="td-product">{product.product}{addon && <span title="Sold as an add-on on other orders" style={{ marginLeft: "6px", fontSize: "10px", fontWeight: 700, padding: "1px 7px", borderRadius: "20px", background: T.accentLight, color: T.accent }}>add-on</span>}</td><td className="r cx-num">{addon ? "—" : Number(product.orders || 0).toLocaleString()}</td><td className="r cx-num">{addon ? "—" : rate}</td><td className="r cx-num">{Number(product.delivered_orders || 0).toLocaleString()} orders / {Number(product.delivered_units || 0).toLocaleString()} units</td><td className="r cx-num">{decisionMoney(product.net_revenue)}<span style={{ color: T.textMuted, fontSize: "10px" }}>{revenueShare}</span></td><td className="r cx-num">{decisionMoney(product.tagged_ad_spend)}</td><td className="r cx-num">{adPerDelivery}</td></tr>;
            })}</tbody>
          </table></div>
          </div>
          <div className="cx-insight-section">
          <div className="cx-insight-section-head"><div className="cx-section-t">Stock cover</div><div className="cx-sub">Warehouse + field stock vs recent delivery pace</div></div>
          <div style={{ overflowX: "auto" }}><table className="cx-table cx-table-dense">
            <thead><tr><th>Product</th><th className="r">Warehouse</th><th className="r">With agents</th><th className="r">Weeks of cover</th></tr></thead>
            <tbody>{decisionProducts.filter(product => !(product.is_addon && !Number(product.total_qty || 0))).map(product => {
              const cover = product.weeks_cover == null ? "-" : `${product.weeks_cover} wk`;
              const color = product.weeks_cover == null ? T.textMuted : product.weeks_cover < 2 ? T.danger : product.weeks_cover < 4 ? T.warning : T.accent;
              return <tr key={product.product}><td className="td-product">{product.product}</td><td className="r cx-num">{Number(product.warehouse_qty || 0).toLocaleString()}</td><td className="r cx-num">{Number(product.agent_qty || 0).toLocaleString()}</td><td className="r cx-num" style={{ fontWeight: 800, color }}>{cover}</td></tr>;
            })}</tbody>
          </table></div>
          </div>
          <div className="cx-insight-section">
          <div className="cx-insight-section-head"><div><div className="cx-section-t">Package mix</div><div className="cx-sub">Saved quantities, not package labels</div></div><Btn v="secondary" sz="xs" onClick={() => setShowPackageMix(value => !value)}>{showPackageMix ? "Hide" : "View details"}</Btn></div>
          {showPackageMix && <div style={{ overflowX: "auto" }}><table className="cx-table cx-table-dense">
            <thead><tr><th>Product</th><th>Tier</th><th className="r">Orders</th><th className="r">7-day cohort rate</th><th className="r">Delivered orders</th><th className="r">Delivered sales</th></tr></thead>
            <tbody>{decisionPackages.map(item => <tr key={`${item.product}-${item.unit_tier}`}><td className="td-product">{item.product}</td><td>{item.unit_tier} unit{Number(item.unit_tier) === 1 ? "" : "s"}</td><td className="r cx-num">{Number(item.orders || 0).toLocaleString()}</td><td className="r cx-num">{item.delivery_rate == null ? "-" : `${item.delivery_rate}%`}</td><td className="r cx-num">{Number(item.delivered_orders || 0).toLocaleString()}</td><td className="r cx-num">{decisionMoney(item.net_revenue)}</td></tr>)}</tbody>
          </table></div>}
          </div>
          {Number(decisionOverview.missing_cogs_orders || 0) > 0 && <div style={{ marginTop: "10px", fontSize: "11px", color: T.warning }}>COGS is not shown yet: {decisionOverview.missing_cogs_orders} delivered order{Number(decisionOverview.missing_cogs_orders) === 1 ? " is" : "s are"} missing a cost snapshot.</div>}
        </div>}
      </Card>}
      {activeAnaTab === "products" && country !== "nigeria" && <Card style={{ padding: "24px", color: T.textMuted, fontSize: "13px" }}>Product decision metrics are available for the Nigeria book only.</Card>}

      {activeAnaTab === "overview" && country === "nigeria" && matureDeliveryRate != null && <Card style={{ padding: "20px", display: "flex", alignItems: "center", gap: "20px", flexWrap: "wrap" }}>
        <div className="cx-num" style={{ fontSize: "44px", fontWeight: 800, fontFamily: T.fd, lineHeight: 1, color: matureDeliveryRate >= 60 ? T.accent : matureDeliveryRate >= 40 ? T.warning : T.danger }}>{matureDeliveryRate}%</div>
        <div style={{ minWidth: "200px", flex: 1 }}>
          <div className="cx-section-t">Delivery rate <span style={{ color: T.textMuted, fontWeight: 600, fontSize: "12px" }}>· 7-day cohort · headline number</span></div>
          <div className="cx-sub">{Number(decisionOverview.mature_delivered || 0).toLocaleString()} of {matureEligible.toLocaleString()} matured orders delivered. Other delivery-rate figures on this page use different windows and will differ.</div>
        </div>
      </Card>}

      {activeAnaTab === "overview" && <Card style={{ padding: "18px" }}>
        <div className="cx-section-t" style={{ marginBottom: "12px" }}>This month vs last month <span className="cx-sub" style={{ marginLeft: "6px" }}>· to the same point in the month</span></div>
        <div className="cx-grid" style={{ gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,1fr)", gap: "10px" }}>
          {[
            { l: "Orders", now: momCompare.now.orders, prev: momCompare.prev.orders },
            { l: "Delivered", now: momCompare.now.delivered, prev: momCompare.prev.delivered },
            { l: "Delivered % (period)", now: momCompare.now.rate, prev: momCompare.prev.rate, pct: true },
            { l: "Revenue", now: momCompare.now.rev, prev: momCompare.prev.rev, money: true },
          ].map(k => {
            const diff = k.now - k.prev, up = diff >= 0;
            const chg = k.pct ? `${Math.abs(diff)} pts` : `${Math.abs(k.prev ? Math.round(diff / k.prev * 100) : (k.now ? 100 : 0))}%`;
            const val = n => `${k.money ? cur : ""}${(n || 0).toLocaleString()}${k.pct ? "%" : ""}`;
            return <div key={k.l} style={{ padding: "12px 14px", background: T.surfaceAlt, borderRadius: T.r }}>
              <div style={{ fontSize: "10px", color: T.textMuted, textTransform: "uppercase", fontWeight: 700 }}>{k.l}</div>
              <div className="cx-num" style={{ fontSize: "20px", fontWeight: 800 }}>{val(k.now)}</div>
              <div style={{ fontSize: "11px", fontWeight: 700, color: diff === 0 ? T.textMuted : up ? T.accent : T.danger }}>{diff === 0 ? "—" : up ? "▲" : "▼"} {chg} <span style={{ color: T.textMuted, fontWeight: 500 }}>vs {val(k.prev)}</span></div>
            </div>;
          })}
        </div>
      </Card>}

      {activeAnaTab === "overview" && <Card style={{ padding: "18px" }}>
        <div className="cx-section-t" style={{ marginBottom: "14px" }}>Trend — last {monthlyTrend.length} month{monthlyTrend.length !== 1 ? "s" : ""}</div>
        {monthlyTrend.length === 0 ? <div style={{ color: T.textMuted, fontSize: "13px" }}>No data yet.</div> : (() => {
          const maxOrders = Math.max(...monthlyTrend.map(m => m.orders), 1);
          return <div style={{ display: "flex", alignItems: "flex-end", gap: isMobile ? "6px" : "14px", height: "170px" }}>
            {monthlyTrend.map(m => <div key={m.key} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", height: "100%", justifyContent: "flex-end" }}>
              <div style={{ fontSize: "10px", color: T.textMuted, fontWeight: 700 }}>{cur}{(m.rev / 1000).toFixed(0)}k</div>
              <div title={`${m.orders} orders · ${m.delivered} delivered · ${m.orders ? Math.round(m.delivered / m.orders * 100) : 0}%`} style={{ width: "100%", maxWidth: "48px", background: T.surfaceAlt, borderRadius: "6px 6px 0 0", height: `${m.orders / maxOrders * 100}%`, minHeight: "4px", display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
                <div style={{ background: T.accent, borderRadius: "6px 6px 0 0", height: `${m.orders ? m.delivered / m.orders * 100 : 0}%`, minHeight: m.delivered > 0 ? "3px" : 0 }} />
              </div>
              <div className="cx-num" style={{ fontSize: "11px", fontWeight: 800 }}>{m.orders}</div>
              <div style={{ fontSize: "9px", color: T.textMuted }}>{fmtMonth(`${m.key}-01T12:00:00+01:00`)}</div>
            </div>)}
          </div>;
        })()}
        <div style={{ display: "flex", gap: "14px", marginTop: "12px", fontSize: "10px", color: T.textMuted, flexWrap: "wrap" }}><span><i style={{ display: "inline-block", width: "9px", height: "9px", background: T.accent, borderRadius: "2px", marginRight: "4px" }} />Delivered</span><span><i style={{ display: "inline-block", width: "9px", height: "9px", background: T.surfaceAlt, borderRadius: "2px", marginRight: "4px" }} />Total orders</span><span>Top figure = revenue collected</span></div>
      </Card>}

      {activeAnaTab === "people" && FEATURE_CALLER && callers.length > 0 && <Card style={{ overflow: "hidden" }}>
        <div style={{ padding: "16px 16px 4px" }}><span className="cx-section-t">Caller effectiveness</span><span className="cx-sub" style={{ marginLeft: "8px" }}>of the orders given to each caller, where did they land</span></div>
        <div style={{ overflowX: "auto" }}><table className="cx-table">
          <thead><tr><th>Caller</th><th className="r">Assigned</th><th className="r">Delivered</th><th>Delivery rate</th><th className="r">Lost on call</th><th className="r">Lost at delivery</th><th className="r">In progress</th></tr></thead>
          <tbody>
            {callerStats.length === 0 && <tr><td colSpan={7} style={{ padding: "30px", textAlign: "center", color: T.textMuted }}>No callers yet.</td></tr>}
            {callerStats.map(c => (
              <tr key={c.id}>
                <td className="cx-cust"><b>{c.name}</b></td>
                <td className="r cx-num">{c.assigned}</td>
                <td className="r cx-num" style={{ fontWeight: 700, color: T.accent }}>{c.delivered}</td>
                <td><div style={{ display: "flex", alignItems: "center", gap: "8px" }}><div style={{ flex: 1, maxWidth: "90px", background: T.surfaceAlt, borderRadius: "5px", height: "8px", overflow: "hidden" }}><div style={{ width: `${c.rate}%`, height: "100%", background: c.rate >= 60 ? T.accent : c.rate >= 40 ? T.warning : T.danger }} /></div><span className="cx-num" style={{ fontSize: "12px", fontWeight: 700 }}>{c.rate}%</span></div></td>
                <td className="r cx-num" style={{ color: c.lostCall ? T.danger : T.textMuted }}>{c.lostCall} <span style={{ fontSize: "11px", color: T.textMuted }}>({c.lostCallPct}%)</span></td>
                <td className="r cx-num" style={{ color: T.textMuted }}>{c.lostDel} <span style={{ fontSize: "11px" }}>({c.lostDelPct}%)</span></td>
                <td className="r cx-num">{c.open}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <div style={{ padding: "8px 16px", fontSize: "11px", color: T.textMuted, borderTop: `1px solid ${T.borderLight}` }}>Lost on call = phone-skill signal (caller-influenced). Lost at delivery = more about the agent/area.</div>
      </Card>}

      {activeAnaTab === "people" && cAgents.length > 0 && <Card style={{ overflow: "hidden" }}>
        <div style={{ padding: "16px 16px 4px" }}><span className="cx-section-t">Agent leaderboard</span><span className="cx-sub" style={{ marginLeft: "8px" }}>for the selected period · idle = holding stock, delivered nothing</span></div>
        <div style={{ overflowX: "auto" }}><table className="cx-table">
          <thead><tr><th>Agent</th><th className="r">Assigned</th><th className="r">Delivered</th><th>Delivery rate</th><th className="r">Stock</th><th className="r">Revenue</th></tr></thead>
          <tbody>
            {agentLeaderboard.map(({ a, s }) => { const rn = parseInt(s.rate); const idle = (s.stock || 0) > 0 && (s.delivered || 0) === 0; return (
              <tr key={a.id}>
                <td className="cx-cust"><b>{a.name}</b>{idle && <span style={{ fontSize: "10px", color: T.warning, fontWeight: 700, marginLeft: "6px", background: T.warningBg, padding: "1px 6px", borderRadius: "5px" }}>IDLE STOCK</span>}</td>
                <td className="r cx-num">{s.total || 0}</td>
                <td className="r cx-num" style={{ fontWeight: 700, color: T.accent }}>{s.delivered || 0}</td>
                <td><div style={{ display: "flex", alignItems: "center", gap: "8px" }}><div style={{ flex: 1, maxWidth: "90px", background: T.surfaceAlt, borderRadius: "5px", height: "8px", overflow: "hidden" }}><div style={{ width: `${isNaN(rn) ? 0 : rn}%`, height: "100%", background: rn >= 60 ? T.accent : rn >= 40 ? T.warning : T.danger }} /></div><span className="cx-num" style={{ fontSize: "12px", fontWeight: 700 }}>{s.rate == null || s.rate === "-" ? "—" : s.rate + "%"}</span></div></td>
                <td className="r cx-num" style={{ color: idle ? T.warning : T.text }}>{s.stock || 0}</td>
                <td className="r cx-num">{cur}{(s.revenue || 0).toLocaleString()}</td>
              </tr>
            ); })}
          </tbody>
        </table></div>
      </Card>}

      {activeAnaTab === "overview" && <Card className="cx-funnel">
        <div className="lead">
          <span className="big cx-num">{funnel.placed > 0 ? Math.round(funnel.delivered / funnel.placed * 100) : 0}%</span>
          <div><div className="cx-section-t">Order-to-doorstep</div>
            <div className="cx-sub">{funnel.delivered} of {funnel.placed} orders delivered · where the rest leaked</div></div>
        </div>
        <div className="cx-steps">
          <div className="cx-step"><div className="n cx-num">{funnel.placed}</div><div className="lbl">Orders placed</div></div>
          <div className="cx-leak"><span className="arr">→</span>{funnel.neverReached > 0 && <span className="chip">−{funnel.neverReached} unreached</span>}</div>
          <div className="cx-step"><div className="n cx-num">{funnel.reached}</div><div className="lbl">Reached</div></div>
          <div className="cx-leak"><span className="arr">→</span>{(funnel.reached - funnel.delivered) > 0 && <span className="chip">−{funnel.reached - funnel.delivered} not delivered</span>}</div>
          <div className="cx-step"><div className="n cx-num" style={{ color: T.accent }}>{funnel.delivered}</div><div className="lbl">Delivered</div></div>
        </div>
        <div className="cx-outbar">
          {outcomes.map(o => o.v > 0 && <div key={o.t} className="s" style={{ width: (o.v / outTot) * 100 + "%", background: o.c }} title={`${o.t}: ${o.v}`} />)}
        </div>
        <div className="cx-legend">
          {outcomes.map(o => <span key={o.t}><i style={{ background: o.c }} />{o.t} · {o.v}</span>)}
        </div>
      </Card>}

      {activeAnaTab === "overview" && <Card style={{ padding: "18px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
          <div className="cx-section-t">Status breakdown</div>
          <Btn v="secondary" sz="xs" onClick={() => setShowAllStatuses(v => !v)}>{showAllStatuses ? "Group" : "All statuses"}</Btn>
        </div>
        {(showAllStatuses
          ? STATUSES.map(s => ({ key: s.value, label: `${s.icon} ${s.label}`, color: s.color, count: statsOrders.filter(o => o.status === s.value).length }))
          : GROUPS.map(g => ({ key: g.id, label: g.label, color: g.c, count: statsOrders.filter(o => getStatus(o.status).group === g.id).length }))
        ).map(row => { const p = statsOrders.length > 0 ? row.count / statsOrders.length * 100 : 0; return (
          <div key={row.key} style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "7px" }}>
            <span style={{ width: isMobile ? "120px" : "150px", fontSize: "11px", color: T.textMuted, fontWeight: 600 }}>{row.label}</span>
            <div style={{ flex: 1, background: T.surfaceAlt, borderRadius: "5px", height: "18px", overflow: "hidden" }}><div style={{ width: `${p}%`, background: row.color, height: "100%", borderRadius: "5px", minWidth: row.count > 0 ? "2px" : 0 }} /></div>
            <span className="cx-num" style={{ width: "35px", textAlign: "right", fontWeight: 800 }}>{row.count}</span>
          </div>
        ); })}
      </Card>}

      {activeAnaTab === "states" && <Card style={{ overflow: "hidden" }}>
          <div className="cx-card-head"><div><div className="cx-section-t">State operations</div><div className="cx-sub">Active states only. Stock is recorded against agents serving each state.</div></div></div>
          {stateOperations.length === 0 ? <div style={{ padding: "24px 16px", color: T.textMuted, fontSize: "13px" }}>No selected-period orders or agent stock yet.</div> : <div style={{ overflowX: "auto" }}><table className="cx-table">
            <thead><tr><StateSortHeader label="State" sortKey="state" /><StateSortHeader label="Orders" sortKey="orders" right /><StateSortHeader label="Delivered" sortKey="delivered" right /><StateSortHeader label="Units delivered" sortKey="deliveredUnits" right /><StateSortHeader label="Delivery rate" sortKey="deliveryRate" right /><StateSortHeader label="Stock with agents" sortKey="stockUnits" right /><StateSortHeader label="Agents" sortKey="agentCount" right /><th className="r"></th></tr></thead>
            <tbody>{stateOperations.flatMap(row => {
              const expanded = expandedState === row.state;
              const productNames = [...new Set([...Object.keys(row.stockByProduct), ...Object.keys(row.deliveredByProduct)])].sort();
              return [
                <tr key={`state-${row.state}`}>
                  <td className="td-product">{row.state}</td>
                  <td className="r cx-num">{row.orders.toLocaleString()}</td>
                  <td className="r cx-num" style={{ fontWeight: 700, color: row.delivered ? T.accent : T.textMuted }}>{row.delivered.toLocaleString()}</td>
                  <td className="r cx-num">{row.deliveredUnits.toLocaleString()}</td>
                  <td className="r cx-num">{row.deliveryRate == null ? "-" : `${row.deliveryRate}%`}</td>
                  <td className="r cx-num">{row.stockUnits.toLocaleString()}</td>
                  <td className="r cx-num">{row.agentCount.toLocaleString()}</td>
                  <td className="r"><Btn v="secondary" sz="xs" onClick={() => setExpandedState(expanded ? null : row.state)}>{expanded ? "Hide" : "Details"}</Btn></td>
                </tr>,
                expanded ? <tr key={`state-detail-${row.state}`}><td colSpan={8} className="cx-state-detail">
                  <div className="cx-state-detail-grid">
                    <div><div className="cx-state-detail-title">Product stock and deliveries</div>
                      {productNames.length === 0 ? <div style={{ color: T.textMuted, fontSize: "12px" }}>No product stock or deliveries in the selected period.</div> : productNames.map(product => {
                        const holders = row.agentStock.filter(({ items }) => items.some(item => item.product === product)).map(({ agent }) => agent.name).join(", ");
                        const delivery = row.deliveredByProduct[product] || { orders: 0, units: 0 };
                        return <div key={product} className="cx-state-product"><div><div className="cx-state-product-name">{product}</div><div className="cx-state-product-holders">{holders ? `Held by ${holders}` : "No recorded agent stock"}</div></div><div className="cx-state-product-metrics"><div className="cx-state-product-qty">{row.stockByProduct[product] || 0} stock</div><div className="cx-state-product-delivered"><b>{delivery.orders} orders / {delivery.units} units</b> delivered</div></div></div>;
                      })}
                    </div>
                    <div><div className="cx-state-detail-title">Agent holdings</div>
                      {row.agentStock.length === 0 ? <div style={{ color: T.textMuted, fontSize: "12px" }}>No agent serving this state has recorded stock.</div> : <div className="cx-state-agent-list">{row.agentStock.map(({ agent, items }) => <div key={agent.id} className="cx-state-agent"><div className="cx-state-agent-name">{agent.name}</div><div className="cx-state-stock-pills">{items.map(item => <span key={item.product} className="cx-state-stock-pill"><b>{item.qty}</b>{item.product}</span>)}</div></div>)}</div>}
                    </div>
                  </div>
                  <div style={{ marginTop: "10px", fontSize: "11px", color: T.textMuted }}>“Stock with agents” is stock held by agents who serve {row.state}; it is not a claim that all units are physically located in that state.</div>
                </td></tr> : null,
              ];
            })}</tbody>
          </table></div>}
        </Card>}
    </div>
  );

  // ── TEMPLATES ──
  const TemplatesScreen = (
    <div>
      <div className="cx-head">
        <div><h1 className="cx-h1">Messages</h1><div className="cx-sub">WhatsApp templates per status, and the rules for the ad-comments AI</div></div>
      </div>
      {aiSettings && <AiAgentSettingsForm key={aiSettings.updated_at || "ai"} settings={aiSettings} onSave={doSaveAiSettings} />}
      <Card style={{ padding: "12px 16px", marginBottom: "12px", fontSize: "12px", color: T.textMuted }}><strong>Placeholders:</strong> {["{name}","{product}","{address}","{price}","{qty}","{state}","{agent}","{pack}","{phone}","{notes}"].map(p => <code key={p} style={{ marginLeft: "3px", color: T.accent, fontWeight: 700 }}>{p}</code>)}<div style={{ marginTop: "6px" }}>Tip: press <strong>Enter</strong> for a new line, and Enter twice for a blank line between paragraphs — WhatsApp keeps your spacing.</div></Card>
      <div style={{ display: "grid", gap: "10px" }}>{STATUSES.map(s => <TemplateEditor key={s.value} status={s} value={templates[s.value] || ""} onSave={doSaveTemplate} />)}</div>
    </div>
  );

  const ROLE_OPTS = [
    { v: "admin", l: "Admin" }, { v: "manager", l: "Manager" }, { v: "logistics", l: "Logistics" }, { v: "accountant", l: "Accountant" }, { v: "caller", l: "Caller" }, { v: "viewer", l: "Viewer" },
  ];
  const StaffScreen = (
    <div>
      <div className="cx-head">
        <div><h1 className="cx-h1">Staff</h1><div className="cx-sub">Invite people and set what they can access</div></div>
        <Btn onClick={() => setShowAddStaff(true)}><Plus size={16} />Add staff</Btn>
      </div>
      <Card style={{ overflow: "hidden" }}><div style={{ overflowX: "auto" }}><table className="cx-table">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th className="r">Actions</th></tr></thead>
        <tbody>
          {staff.length === 0 && <tr><td colSpan={5} style={{ padding: "40px", textAlign: "center", color: T.textMuted }}>No staff yet.</td></tr>}
          {staff.map(s => { const isSelf = s.auth_user_id === me?.auth_user_id; return (
            <tr key={s.id}>
              <td className="cx-cust"><b>{s.full_name || "—"}</b>{isSelf && <span style={{ fontSize: "10px", color: T.accent, fontWeight: 700, marginLeft: "6px" }}>YOU</span>}</td>
              <td style={{ fontSize: "12px", color: T.textMuted }}>{s.email}</td>
              <td>
                <select value={s.role} disabled={isSelf} onChange={e => doUpdateStaff(s.id, { role: e.target.value })} style={{ padding: "5px 8px", borderRadius: T.rs, border: `1.5px solid ${T.border}`, fontSize: "12px", background: isSelf ? T.surfaceAlt : T.surface, fontFamily: T.f, cursor: isSelf ? "default" : "pointer" }}>
                  {ROLE_OPTS.map(r => <option key={r.v} value={r.v}>{r.l}</option>)}
                </select>
              </td>
              <td><span style={{ fontSize: "11px", fontWeight: 700, padding: "3px 9px", borderRadius: "20px", background: s.active ? T.accentLight : T.dangerBg, color: s.active ? T.accent : T.danger }}>{s.active ? "Active" : "Inactive"}</span></td>
              <td className="r"><div style={{ display: "flex", gap: "4px", justifyContent: "flex-end" }}>
                {!isSelf && <Btn v="secondary" sz="xs" onClick={() => doUpdateStaff(s.id, { active: !s.active })}>{s.active ? "Deactivate" : "Activate"}</Btn>}
                {!isSelf && <Btn v="ghost" sz="xs" onClick={() => doDeleteStaff(s.id)} style={{ color: T.danger }}><Trash2 size={13} /></Btn>}
              </div></td>
            </tr>
          ); })}
        </tbody>
      </table></div></Card>
      <div style={{ fontSize: "12px", color: T.textMuted, marginTop: "10px" }}>Invited staff receive an email to set their own password. Roles take effect on their next sign-in.</div>
    </div>
  );

  // ── GHANA / VDL — its own workspace (no NG country switcher any more).
  // Ghana delivery is handled by VDL; this is not the Nigerian agent model.
  const GH_LOW = 10;
  // In-flight states, in delivery-flow order, with compact labels for the
  // per-product sub-line. Issue / Return Initiated are units at risk (danger);
  // Delivery Completed is delivered-but-unremitted cash (warning).
  const GH_FLOW = [
    ["Packaged", "packaged", null],
    ["Out for Delivery", "out for delivery", null],
    ["In Transit", "in transit", null],
    ["In Transit To Regional Hub", "→ hub", null],
    ["Arrived At Regional Hub", "at hub", null],
    ["Delivery Completed", "delivered·unremitted", "warn"],
    ["Issue", "issue", "danger"],
    ["Return Initiated", "return initiated", "danger"],
  ];
  const ghMoney = n => `GH₵${Number(n || 0).toLocaleString()}`;
  const ghLastSynced = ghProducts.reduce((m, p) => (p.synced_at && (!m || p.synced_at > m) ? p.synced_at : m), null);
  const ghOrders = ghRows.map(row => ({
    id: row.order_id, name: row.name, phone: row.phone, address: row.address,
    notes: row.notes, state: row.state, product: row.product, qty: row.qty,
    created_at: row.order_created_at,
    vdl: {
      order_id: row.order_id, gh_location: row.gh_location, gh_region_name: row.gh_region_name,
      gh_quantity: row.gh_quantity, gh_expected_total: row.gh_expected_total,
      gh_discount_amount: row.gh_discount_amount, gh_raw_address: row.gh_raw_address,
      vdl_sync_status: row.vdl_sync_status, vdl_sync_error: row.vdl_sync_error,
      vdl_order_id: row.vdl_order_id, vdl_tracking_id: row.vdl_tracking_id,
      vdl_state_label: row.vdl_state_label, vdl_amount_due_customer: row.vdl_amount_due_customer,
      vdl_vendor_amount_due: row.vdl_vendor_amount_due, vdl_commission_amount: row.vdl_commission_amount,
      vdl_delivery_fee: row.vdl_delivery_fee, vdl_packaging_fee: row.vdl_packaging_fee,
      gh_lat: row.gh_lat, gh_lng: row.gh_lng, gh_pin_source: row.gh_pin_source,
      gh_pin_accuracy_m: row.gh_pin_accuracy_m, gh_digital_address: row.gh_digital_address,
    },
  }));
  const ghReview = ghScope === "review" ? ghOrders : [];
  const ghHeld = ghScope === "held" ? ghOrders : [];
  const ghSynced = ghScope === "synced" ? ghOrders : [];
  const removeGhRows = (ids) => {
    const removed = new Set(Array.isArray(ids) ? ids : [ids]);
    setGhRows(rows => rows.filter(row => !removed.has(row.order_id)));
    setGhTotal(total => Math.max(0, total - removed.size));
    setGhDraft(drafts => {
      const next = { ...drafts };
      removed.forEach(id => delete next[id]);
      return next;
    });
  };

  const updateGhRow = (orderId, patch) => {
    setGhRows(rows => rows.map(row => row.order_id === orderId ? { ...row, ...patch } : row));
  };

  const draftVal = (id, field, fb) => (ghDraft[id] && ghDraft[id][field] !== undefined) ? ghDraft[id][field] : fb;
  const setDraft = (id, field, value) => setGhDraft(d => ({ ...d, [id]: { ...(d[id] || {}), [field]: value } }));
  const toggleGhSel = id => setGhSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  // Exact location (pin and/or digital address): the draft if edited, else what's saved.
  const ghLoc = o => ({ pin: draftVal(o.id, "pin", savedGhPin(o.vdl)), digital: draftVal(o.id, "digital", o.vdl.gh_digital_address || "") });
  const ghLocPatch = ({ pin, digital }) => ({
    gh_lat: pin?.lat ?? null, gh_lng: pin?.lng ?? null, gh_pin_source: pin ? pin.source : null,
    gh_pin_accuracy_m: pin?.acc ?? null, gh_digital_address: digital || null,
  });
  const ghHasLoc = o => { const l = ghLoc(o); return !!(l.pin || l.digital); };
  const NO_LOC_MSG = "Add the exact location first: paste the customer's WhatsApp location, a Google Maps link or their digital address.";
  // A suggestion picked in the address box pins the order, unless a better pin is already there.
  const pinFromSearch = (o, p) => { const cur = ghLoc(o).pin; if (!cur || cur.source === "search") setDraft(o.id, "pin", { lat: round6(p.lat), lng: round6(p.lng), source: "search", acc: null }); };
  const doGhApprove = async (o) => {
    if (!ghHasLoc(o)) { showToast(NO_LOC_MSG); return; }
    const location = draftVal(o.id, "location", o.vdl.gh_location || o.address || "");
    try { await sb.update("vdl_orders", { order_id: o.id }, { gh_location: location, ...ghLocPatch(ghLoc(o)), vdl_sync_status: "approved" }); removeGhRows(o.id); showToast("Order approved for VDL", "success"); }
    catch (err) { showToast(err.message); await loadAll(); }
  };
  const doGhBulkApprove = async () => {
    const sel = ghReview.filter(o => ghSel.has(o.id));
    const ready = sel.filter(ghHasLoc), skipped = sel.length - ready.length;
    if (!ready.length) { showToast(`None of the selected orders has an exact location yet. ${NO_LOC_MSG}`); return; }
    try {
      await Promise.all(ready.map(o => sb.update("vdl_orders", { order_id: o.id }, { ...ghLocPatch(ghLoc(o)), vdl_sync_status: "approved" })));
      removeGhRows(ready.map(o => o.id)); setGhSel(new Set(sel.filter(o => !ghHasLoc(o)).map(o => o.id)));
      showToast(skipped ? `${ready.length} approved · ${skipped} still need an exact location` : `${ready.length} approved for VDL`, skipped ? undefined : "success");
    }
    catch (err) { showToast(err.message); await loadAll(); }
  };
  const doGhReReview = async (o) => {
    const patch = {
      gh_region_name: draftVal(o.id, "region", o.vdl.gh_region_name),
      gh_quantity: Number(draftVal(o.id, "quantity", o.vdl.gh_quantity)) || null,
      gh_expected_total: Number(draftVal(o.id, "total", o.vdl.gh_expected_total)) || null,
      gh_discount_amount: Number(draftVal(o.id, "discount", o.vdl.gh_discount_amount)) || 0,
      gh_location: draftVal(o.id, "location", o.vdl.gh_location || o.address || ""),
      ...ghLocPatch(ghLoc(o)),
      vdl_sync_status: "needs_review", vdl_sync_error: null,
    };
    try { await sb.update("vdl_orders", { order_id: o.id }, patch); removeGhRows(o.id); showToast("Sent back to review", "success"); }
    catch (err) { showToast(err.message); await loadAll(); }
  };
  // Recall an approved (not-yet-pushed) order back to review.
  const doGhRecall = async (o) => {
    try { await sb.update("vdl_orders", { order_id: o.id }, { vdl_sync_status: "needs_review" }); removeGhRows(o.id); showToast("Recalled to review", "success"); }
    catch (err) { showToast(err.message); await loadAll(); }
  };
  // Full edit (location, comment, package, region, contact) — status unchanged.
  const doSaveGhOrder = async () => {
    const o = editGhOrder;
    const orderPatch = { name: o.name, phone: o.phone, notes: o.notes || "" };
    const vdlPatch = {
      gh_location: o.vdl.gh_location || "", gh_region_name: o.vdl.gh_region_name || "",
      gh_quantity: Number(o.vdl.gh_quantity) || null, gh_expected_total: Number(o.vdl.gh_expected_total) || null,
      gh_discount_amount: Number(o.vdl.gh_discount_amount) || 0,
      ...ghLocPatch({ pin: savedGhPin(o.vdl), digital: o.vdl.gh_digital_address }),
    };
    setEditGhOrder(null);
    try {
      await Promise.all([sb.update("orders", { id: o.id }, orderPatch), sb.update("vdl_orders", { order_id: o.id }, vdlPatch)]);
      updateGhRow(o.id, { ...orderPatch, ...vdlPatch });
      showToast("Order updated", "success");
    }
    catch (err) { showToast(err.message); await loadAll(); }
  };
  const openGhEdit = o => setEditGhOrder({ ...o, vdl: { ...o.vdl } });
  const doGhDelete = async (o) => {
    const atVdl = o.vdl.vdl_tracking_id || ["synced", "pushing"].includes(o.vdl.vdl_sync_status);
    if (!window.confirm(atVdl
      ? "This order is already at VDL. Deleting removes it from the CRM only — it does NOT cancel the VDL delivery. Continue?"
      : "Delete this Ghana order?")) return;
    try { await sb.delete("orders", { id: o.id }); removeGhRows(o.id); } catch (err) { showToast(err.message); await loadAll(); }
  };

  const ghSubs = [
    { id: "review", label: "Needs review" },
    { id: "held", label: "Held" },
    { id: "synced", label: "Synced" },
    { id: "catalogue", label: "Catalogue" },
  ];
  const ghEmpty = msg => <Card className="cx-empty"><Truck size={40} /><div className="cx-section-t" style={{ color: T.text }}>{msg}</div></Card>;
  const applyGhFilters = () => { setGhFilters({ search: ghSearch.trim(), status: ghStatus.trim(), from: ghFrom, to: ghTo }); setGhPage(0); };
  const clearGhFilters = () => { setGhSearch(""); setGhStatus(""); setGhFrom(""); setGhTo(""); setGhFilters({ search: "", status: "", from: "", to: "" }); setGhPage(0); };

  const GhanaScreen = (
    <div>
      <div className="cx-head">
        <div><h1 className="cx-h1">Ghana fulfilment</h1><div className="cx-sub">VDL Fulfilment · you approve the address, VDL delivers</div></div>
      </div>
      <div className="cx-tabs">{ghSubs.map(s => <button key={s.id} className={`cx-tab ${ghanaTab === s.id ? "on" : ""}`} onClick={() => { setGhanaTab(s.id); setGhPage(0); setGhRows([]); }}>{s.label}</button>)}</div>

      {ghanaTab === "review" && (ghLoading ? ghEmpty("Loading orders awaiting review…") : ghReview.length === 0 ? ghEmpty("No orders awaiting review") : <>
        {ghSel.size > 0 && <div style={{ display: "flex", gap: "8px", alignItems: "center", background: T.accentLight, padding: "10px 14px", borderRadius: T.rs, border: `1.5px solid ${T.accentMid}`, marginBottom: "12px" }}>
          <span style={{ fontWeight: 700, color: T.accent, fontSize: "13px" }}>{ghSel.size} selected</span>
          <Btn sz="sm" onClick={doGhBulkApprove}>Approve selected (ones with an exact location)</Btn>
          <Btn v="secondary" sz="sm" onClick={() => setGhSel(new Set())}>Clear</Btn>
        </div>}
        <Card style={{ overflow: "hidden" }}><div style={{ overflowX: "auto" }}><table className="cx-table">
          <thead><tr><th style={{ width: "36px" }}></th><th>Customer</th><th>Package</th><th>Region</th><th>Delivery location + exact pin</th><th className="r">Approve</th></tr></thead>
          <tbody>{ghReview.map(o => (
            <tr key={o.id}>
              <td><input type="checkbox" checked={ghSel.has(o.id)} onChange={() => toggleGhSel(o.id)} style={{ width: "15px", height: "15px", accentColor: T.accent }} /></td>
              <td className="cx-cust"><b>{o.name}</b><span>{cleanPhone(o.phone)}</span></td>
              <td><div style={{ fontWeight: 600, fontSize: "13px" }}>{o.product} ×{o.vdl.gh_quantity}</div><div style={{ fontSize: "11px", color: T.textMuted }}>{ghMoney(o.vdl.gh_expected_total)}{o.vdl.gh_discount_amount > 0 ? ` · save ${ghMoney(o.vdl.gh_discount_amount)}` : ""}</div></td>
              <td style={{ fontSize: "12px" }}>{o.state}</td>
              <td style={{ minWidth: "240px" }}>
                <AddressAutocomplete value={draftVal(o.id, "location", o.vdl.gh_location || o.address || "")} onChange={v => setDraft(o.id, "location", v)} onPlace={p => pinFromSearch(o, p)} placeholder="Closest landmark for VDL" style={{ width: "100%", padding: "7px 9px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface, boxSizing: "border-box" }} />
                <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginTop: "3px", alignItems: "center" }}>
                  <span title={o.vdl.gh_raw_address} style={{ fontSize: "10px", color: T.textMuted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "170px" }}>{o.vdl.gh_raw_address}</span>
                  <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.vdl.gh_raw_address || o.address || ""}, Ghana`)}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: "10px", color: T.accent, fontWeight: 700, whiteSpace: "nowrap", textDecoration: "none" }}>Maps ↗</a>
                </div>
                <GhLocationField compact pin={ghLoc(o).pin} digital={ghLoc(o).digital} onPin={p => setDraft(o.id, "pin", p)} onDigital={d => setDraft(o.id, "digital", d)} />
              </td>
              <td className="r"><div style={{ display: "flex", gap: "4px", justifyContent: "flex-end", alignItems: "center" }}><Btn v="secondary" sz="xs" onClick={() => openGhEdit(o)}><Pencil size={13} />Edit</Btn><Btn sz="xs" onClick={() => doGhApprove(o)}>Approve</Btn>{caps.del && <Btn v="ghost" sz="xs" onClick={() => doGhDelete(o)} style={{ color: T.danger }} aria-label="Delete order"><Trash2 size={13} /></Btn>}</div></td>
            </tr>
          ))}</tbody>
        </table></div></Card>
        <Pagination page={ghPage} total={ghTotal} pageSize={ghPageSize} onPage={setGhPage} onPageSize={size => { setGhPageSize(size); setGhPage(0); }} />
      </>)}

      {ghanaTab === "held" && (ghLoading ? ghEmpty("Loading held orders…") : ghHeld.length === 0 ? ghEmpty("Nothing held — all clear") : <>
      <div style={{ display: "grid", gap: "10px" }}>
        {ghHeld.map(o => (
          <Card key={o.id} style={{ padding: "14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "10px", flexWrap: "wrap", gap: "8px" }}>
              <div><div style={{ fontWeight: 700 }}>{o.name} · {cleanPhone(o.phone)}</div><div style={{ fontSize: "12px", color: T.textMuted }}>{o.product} ×{o.vdl.gh_quantity} · {ghMoney(o.vdl.gh_expected_total)}</div></div>
              <span style={{ fontSize: "11px", fontWeight: 700, padding: "3px 9px", borderRadius: "20px", background: T.dangerBg, color: T.danger }}>{o.vdl.vdl_sync_error || o.vdl.vdl_sync_status}</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(4,1fr)", gap: "8px", marginBottom: "10px" }}>
              <label style={{ fontSize: "11px", color: T.textMuted }}>Region
                <select value={draftVal(o.id, "region", o.vdl.gh_region_name || "")} onChange={e => setDraft(o.id, "region", e.target.value)} style={{ width: "100%", padding: "8px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface, marginTop: "3px" }}>
                  <option value="">— pick region —</option>{ghRegions.map(r => <option key={r.vdl_region_id} value={r.name}>{r.name}</option>)}
                </select></label>
              <label style={{ fontSize: "11px", color: T.textMuted }}>Quantity<input type="number" value={draftVal(o.id, "quantity", o.vdl.gh_quantity ?? "")} onChange={e => setDraft(o.id, "quantity", e.target.value)} style={{ width: "100%", padding: "8px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface, marginTop: "3px" }} /></label>
              <label style={{ fontSize: "11px", color: T.textMuted }}>Expected total<input type="number" value={draftVal(o.id, "total", o.vdl.gh_expected_total ?? "")} onChange={e => setDraft(o.id, "total", e.target.value)} style={{ width: "100%", padding: "8px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface, marginTop: "3px" }} /></label>
              <label style={{ fontSize: "11px", color: T.textMuted }}>Discount<input type="number" value={draftVal(o.id, "discount", o.vdl.gh_discount_amount ?? 0)} onChange={e => setDraft(o.id, "discount", e.target.value)} style={{ width: "100%", padding: "8px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface, marginTop: "3px" }} /></label>
              <div style={{ gridColumn: "1/-1", fontSize: "11px", color: T.textMuted }}>Exact location
                <GhLocationField pin={ghLoc(o).pin} digital={ghLoc(o).digital} onPin={p => setDraft(o.id, "pin", p)} onDigital={d => setDraft(o.id, "digital", d)} />
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "6px" }}>{caps.del && <Btn v="ghost" sz="sm" onClick={() => doGhDelete(o)} style={{ color: T.danger, marginRight: "auto" }}><Trash2 size={14} />Delete</Btn>}<Btn v="secondary" sz="sm" onClick={() => openGhEdit(o)}><Pencil size={14} />Full edit</Btn><Btn sz="sm" onClick={() => doGhReReview(o)}>Save &amp; send to review</Btn></div>
          </Card>
        ))}
      </div>
      <Pagination page={ghPage} total={ghTotal} pageSize={ghPageSize} onPage={setGhPage} onPageSize={size => { setGhPageSize(size); setGhPage(0); }} />
      </>)}

      {ghanaTab === "synced" && <>
        <Card style={{ padding: "12px", marginBottom: "12px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "end" }}>
            <label style={{ flex: "1 1 190px", fontSize: "10px", color: T.textMuted, fontWeight: 700, textTransform: "uppercase" }}>Search customer, phone or tracking
              <input value={ghSearch} onChange={e => setGhSearch(e.target.value)} onKeyDown={e => { if (e.key === "Enter") applyGhFilters(); }} placeholder="Search…" style={{ width: "100%", marginTop: "4px", padding: "8px 10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface }} />
            </label>
            <label style={{ flex: "1 1 145px", fontSize: "10px", color: T.textMuted, fontWeight: 700, textTransform: "uppercase" }}>VDL status
              <input list="gh-vdl-statuses" value={ghStatus} onChange={e => setGhStatus(e.target.value)} placeholder="All statuses" style={{ width: "100%", marginTop: "4px", padding: "8px 10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface }} />
              <datalist id="gh-vdl-statuses"><option value="Not pushed" /><option value="Pending" /><option value="Confirmed" /><option value="Packaged" /><option value="Out for Delivery" /><option value="Delivery Completed" /><option value="Cancelled" /><option value="Not Answering" /><option value="Issue" /><option value="Return Initiated" /></datalist>
            </label>
            <label style={{ fontSize: "10px", color: T.textMuted, fontWeight: 700, textTransform: "uppercase" }}>Received from
              <input type="date" value={ghFrom} onChange={e => setGhFrom(e.target.value)} style={{ display: "block", marginTop: "4px", padding: "8px 9px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface }} />
            </label>
            <label style={{ fontSize: "10px", color: T.textMuted, fontWeight: 700, textTransform: "uppercase" }}>To
              <input type="date" value={ghTo} onChange={e => setGhTo(e.target.value)} style={{ display: "block", marginTop: "4px", padding: "8px 9px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "12px", background: T.surface }} />
            </label>
            <Btn sz="sm" onClick={applyGhFilters}><Search size={14} />Search</Btn>
            {(ghFilters.search || ghFilters.status || ghFilters.from || ghFilters.to) && <Btn v="secondary" sz="sm" onClick={clearGhFilters}>Clear</Btn>}
          </div>
        </Card>
        {ghLoading ? ghEmpty("Loading fulfilment records…") : ghSynced.length === 0 ? ghEmpty("No matching fulfilment records") : <>
        <Card style={{ overflow: "hidden" }}><div style={{ overflowX: "auto" }}><table className="cx-table">
          <thead><tr><th>Customer</th><th>Status</th><th>Tracking</th><th className="r">Amount due</th><th className="r">Vendor due</th><th className="r">Fees</th><th className="r">Actions</th></tr></thead>
          <tbody>{ghSynced.map(o => (
            <tr key={o.id}>
              <td className="cx-cust"><b>{o.name}</b><span>{cleanPhone(o.phone)}</span></td>
              <td><span style={{ fontSize: "11px", fontWeight: 700, padding: "3px 9px", borderRadius: "20px", background: T.surfaceAlt, color: T.textMuted }}>{o.vdl.vdl_state_label || o.vdl.vdl_sync_status}</span></td>
              <td style={{ fontFamily: T.f, fontSize: "12px" }}>{o.vdl.vdl_tracking_id || "—"}</td>
              <td className="r cx-num">{o.vdl.vdl_amount_due_customer != null ? ghMoney(o.vdl.vdl_amount_due_customer) : "—"}</td>
              <td className="r cx-num">{o.vdl.vdl_vendor_amount_due != null ? ghMoney(o.vdl.vdl_vendor_amount_due) : "—"}</td>
              <td className="r cx-num" style={{ fontSize: "12px", color: T.textMuted }}>{o.vdl.vdl_delivery_fee != null ? ghMoney(Number(o.vdl.vdl_delivery_fee || 0) + Number(o.vdl.vdl_packaging_fee || 0)) : "—"}</td>
              <td className="r"><div style={{ display: "flex", gap: "4px", justifyContent: "flex-end", alignItems: "center" }}>
                {o.vdl.vdl_sync_status === "approved"
                  ? <><Btn v="secondary" sz="xs" onClick={() => openGhEdit(o)} aria-label="Edit order"><Pencil size={13} /></Btn><Btn v="secondary" sz="xs" onClick={() => doGhRecall(o)}>Recall</Btn></>
                  : <span style={{ fontSize: "11px", color: T.textLight }} title={o.vdl.vdl_sync_status === "synced" ? "Already at VDL — no cancel endpoint" : "Being pushed"}>{o.vdl.vdl_sync_status === "synced" ? "at VDL" : "—"}</span>}
                {caps.del && <Btn v="ghost" sz="xs" onClick={() => doGhDelete(o)} style={{ color: T.danger }} aria-label="Delete order"><Trash2 size={13} /></Btn>}
              </div></td>
            </tr>
          ))}</tbody>
        </table></div></Card>
        <Pagination page={ghPage} total={ghTotal} pageSize={ghPageSize} onPage={setGhPage} onPageSize={size => { setGhPageSize(size); setGhPage(0); }} />
        </>}
      </>}

      {ghanaTab === "catalogue" && <>
        <Card style={{ padding: "12px 16px", marginBottom: "12px", background: T.surfaceAlt, fontSize: "12px", color: T.textMuted }}>
          <b style={{ color: T.text }}>Available</b> = free to sell now · <b style={{ color: T.text }}>In-flight</b> = units out on active orders (Packaged → Delivery Completed) · <b style={{ color: T.text }}>Actual in country</b> = your true physical stock (available + in-flight). The In-flight column breaks each product down by where its units are — <span style={{ color: T.danger, fontWeight: 700 }}>issue / return</span> and <span style={{ color: T.warning, fontWeight: 700 }}>delivered·unremitted</span> are the ones to chase. Catalogue synced from VDL{ghLastSynced ? ` ${fmtDateTime(ghLastSynced)}` : ""}; in-flight reconciled daily.
        </Card>
        {ghProducts.length === 0 ? ghEmpty("No catalogue yet — run vdl-product-sync") :
          <Card style={{ overflow: "hidden" }}><div style={{ overflowX: "auto" }}><table className="cx-table">
            <thead><tr><th>Product</th><th>VDL code</th><th className="r">Available</th><th className="r">In-flight</th><th className="r">Actual in country</th><th className="r">Status</th></tr></thead>
            <tbody>{ghProducts.map(p => {
              const active = p.active !== false;
              const avail = Number(p.quantity_available || 0);
              const reconciled = p.in_flight_units != null;
              const inFlight = Number(p.in_flight_units || 0);
              const actual = avail + inFlight;
              const low = active && actual < GH_LOW; // "low" now reflects true stock, not just sellable
              const byState = p.in_flight_by_state || {};
              const split = GH_FLOW.map(([k, lbl, tone]) => [lbl, Number(byState[k] || 0), tone]).filter(x => x[1] > 0);
              const atRisk = split.some(([, , tone]) => tone); // any issue/return/unremitted units
              const open = !!ghStockOpen[p.code];
              return (
              <Fragment key={p.code}>
              <tr>
                <td style={{ fontWeight: 600 }}>{p.name}
                  {caps.products === "edit" && <div><button onClick={() => setEditGhFacts(p)} title="What the ad-comments AI may say about this product"
                    style={{ marginTop: "4px", fontSize: "11px", fontWeight: 600, padding: "2px 8px", borderRadius: "20px", cursor: "pointer", fontFamily: T.f,
                      border: `1px solid ${p.ai_fact_sheet ? T.accent : T.border}`, background: p.ai_fact_sheet ? T.accentLight : T.surface, color: p.ai_fact_sheet ? T.accent : T.textMuted }}>
                    {p.ai_fact_sheet ? "✓ AI fact sheet" : "+ AI fact sheet"}</button></div>}
                </td>
                <td style={{ fontSize: "12px", color: T.textMuted }}>{p.code}</td>
                <td className="r cx-num" style={{ color: avail === 0 ? T.textMuted : T.text }}>{avail.toLocaleString()}</td>
                <td className="r">
                  <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-end", gap: "6px" }}>
                    <span className="cx-num" style={{ color: T.textMuted }}>{reconciled ? inFlight.toLocaleString() : "—"}</span>
                    {split.length > 0 && <button onClick={() => setGhStockOpen(s => ({ ...s, [p.code]: !s[p.code] }))}
                      title={open ? "Hide breakdown" : atRisk ? "Some units need attention — show breakdown" : "Show where these units are"}
                      style={{ display: "inline-flex", padding: "2px", border: "none", background: "transparent", cursor: "pointer", lineHeight: 0, color: atRisk ? T.danger : T.textMuted }}>
                      {open
                        ? <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                        : <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>}
                    </button>}
                  </span>
                </td>
                <td className="r cx-num" style={{ fontWeight: 800, color: low ? T.danger : T.text }}>{actual.toLocaleString()}{low && <span style={{ fontSize: "10px", fontWeight: 700, color: T.danger, marginLeft: "6px" }}>LOW</span>}</td>
                <td className="r"><span style={{ fontSize: "11px", fontWeight: 700, padding: "3px 9px", borderRadius: "20px", background: active ? T.accentLight : T.surfaceAlt, color: active ? T.accent : T.textMuted }}>{active ? "Active" : "Inactive"}</span></td>
              </tr>
              {open && split.length > 0 && <tr>
                <td colSpan={6} style={{ background: T.surfaceAlt, padding: "8px 16px" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                    <span style={{ fontSize: "10px", fontWeight: 700, textTransform: "uppercase", color: T.textMuted, marginRight: "2px" }}>Where the {inFlight} units are:</span>
                    {split.map(([lbl, n, tone]) => <span key={lbl} style={{ fontSize: "11px", fontWeight: 600, padding: "3px 9px", borderRadius: "20px",
                      background: tone === "danger" ? T.dangerBg || T.warningBg : tone === "warn" ? T.warningBg : T.surface,
                      color: tone === "danger" ? T.danger : tone === "warn" ? T.warning : T.text, border: `1px solid ${T.border}` }}>
                      <span className="cx-num" style={{ fontWeight: 800 }}>{n}</span> {lbl}
                    </span>)}
                  </div>
                </td>
              </tr>}
              </Fragment>
            ); })}</tbody>
          </table></div></Card>}
      </>}
    </div>
  );

  const screen = { orders: OrdersScreen, agents: AgentsScreen, inventory: InventoryScreen, analytics: AnalyticsScreen, templates: TemplatesScreen, staff: caps.staff ? StaffScreen : OrdersScreen, ghana: GhanaScreen }[tab] || OrdersScreen;

  // ═══════════════════════════════════════════════
  // MODALS (shared between layouts)
  // ═══════════════════════════════════════════════
  const modals = (
    <>
      <Modal open={showImport} onClose={() => setShowImport(false)} title="Import orders">
        <p style={{ fontSize: "13px", color: T.textMuted, marginBottom: "12px" }}>Upload a Nigeria WPForms CSV.</p>
        <input type="file" accept=".csv" onChange={doImport} style={{ width: "100%", padding: "16px", border: `2px dashed ${T.border}`, borderRadius: T.r, fontSize: "13px", cursor: "pointer", boxSizing: "border-box", background: T.surfaceAlt }} />
        {saving && <div style={{ textAlign: "center", marginTop: "12px", color: T.accent, fontWeight: 700 }}>Importing…</div>}
      </Modal>

      <Modal open={!!viewOrder} onClose={() => setViewOrder(null)} title="Order details" wide>
        {viewOrder && (() => { const o = orders.find(x => x.id === viewOrder.id) || viewOrder; return <div>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: "10px", marginBottom: "14px" }}>
            {[{ l: "Customer", v: o.name }, { l: "Phone", v: cleanPhone(o.phone) }, { l: "WhatsApp", v: cleanPhone(o.whatsapp || o.phone) }, { l: country === "ghana" ? "Region" : "State", v: o.state }].map(f => <div key={f.l}><div style={{ fontSize: "10px", color: T.textMuted, textTransform: "uppercase", fontWeight: 700 }}>{f.l}</div><div style={{ fontWeight: 600, fontSize: "14px" }}>{f.v}</div></div>)}
            <div style={{ gridColumn: "1/-1" }}><div style={{ fontSize: "10px", color: T.textMuted, textTransform: "uppercase", fontWeight: 700 }}>Address</div><div style={{ fontSize: "13px" }}>{o.address}</div></div>
            <div><div style={{ fontSize: "10px", color: T.textMuted, textTransform: "uppercase", fontWeight: 700 }}>Product</div><div style={{ fontWeight: 700 }}>{o.product} — {o.pack_name} (×{o.qty})</div>
              {orderAddOns(o).map((a, i) => <div key={i} style={{ fontSize: "12px", fontWeight: 600, color: T.accent }}>+ {a.name} ×{a.qty || 1} add-on ({cur}{Number(a.total || 0).toLocaleString()})</div>)}
            </div>
            {(() => { const items = orderItems(o, products); return items.length > 0 && <div style={{ gridColumn: "1/-1", background: T.accentLight, borderRadius: T.rs, padding: "9px 12px" }}>
              <div style={{ fontSize: "10px", color: T.accent, textTransform: "uppercase", fontWeight: 700, marginBottom: "3px" }}>{o.status === "delivered" ? "Delivered" : items.length === 1 ? "Product" : "Products"}</div>
              {items.map(i => <div key={i.name} style={{ fontSize: "13px", fontWeight: 600 }}>• {i.text}</div>)}
            </div>; })()}
            <div><div style={{ fontSize: "10px", color: T.textMuted, textTransform: "uppercase", fontWeight: 700 }}>Price{orderAddOns(o).length ? " (incl. add-ons)" : ""}</div><div className="cx-num" style={{ fontWeight: 800, fontSize: "16px" }}>{cur}{(o.price || 0).toLocaleString()}</div></div>
            {cAgents.length > 0 && <div style={{ gridColumn: "1/-1" }}><div style={{ fontSize: "10px", color: T.textMuted, textTransform: "uppercase", fontWeight: 700, marginBottom: "3px" }}>Stock in {o.state || "state"}</div><StockBadge signal={stockSignal(o)} /></div>}
            {(deliveryDateOf(o) || o.delivery_pref) && <div><div style={{ fontSize: "10px", color: T.textMuted, textTransform: "uppercase", fontWeight: 700 }}>Delivery date</div><div style={{ fontWeight: 600, fontSize: "13px" }}>{fmtDate(deliveryDateOf(o)) || o.delivery_pref}</div></div>}
            {o.payment_option && <div><div style={{ fontSize: "10px", color: T.textMuted, textTransform: "uppercase", fontWeight: 700 }}>Payment</div><div style={{ fontWeight: 600, fontSize: "13px" }}>{o.payment_option}</div></div>}
            {FEATURE_CALLER && !isCaller && <div><div style={{ fontSize: "10px", color: T.textMuted, textTransform: "uppercase", fontWeight: 700 }}>Caller</div><div style={{ fontWeight: 600, fontSize: "13px" }}>{o.assigned_to ? (staffByUid[o.assigned_to]?.full_name || staffByUid[o.assigned_to]?.email || "Assigned") : "— Unassigned —"}</div></div>}
            {o.notes && <div style={{ gridColumn: "1/-1", background: T.warningBg, padding: "10px 12px", borderRadius: T.rs }}><div style={{ fontSize: "10px", color: T.warning, textTransform: "uppercase", fontWeight: 700 }}>Notes</div><div style={{ fontSize: "13px", color: "#92400e" }}>{o.notes}</div></div>}
          </div>
          <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: "12px", marginBottom: "8px", display: "flex", gap: "8px" }}>
            <a href={`tel:${cleanPhone(o.phone)}`} style={{ textDecoration: "none", flex: 1 }}><Btn v="secondary" style={{ width: "100%", justifyContent: "center" }}><Phone size={15} />Call customer</Btn></a>
            {FEATURE_CALLER && <Btn v="secondary" onClick={() => copyOrder(o)} style={{ flex: 1, justifyContent: "center" }}><Copy size={15} />Copy for WhatsApp</Btn>}
          </div>
          <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: "12px" }}><div style={{ fontSize: "11px", fontWeight: 700, color: T.textMuted, marginBottom: "6px", textTransform: "uppercase" }}>Send WhatsApp</div><div style={{ display: "flex", gap: "5px", flexWrap: "wrap" }}>{STATUSES.map(s => <a key={s.value} href={getWALink(o, s.value)} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}><Btn v={o.status === s.value ? "whatsapp" : "secondary"} sz="sm" style={{ fontSize: "11px" }}>{s.icon} {s.label}</Btn></a>)}</div></div>
          {orderEvents.length > 0 && <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: "12px", marginTop: "12px" }}>
            <div style={{ fontSize: "11px", fontWeight: 700, color: T.textMuted, marginBottom: "8px", textTransform: "uppercase" }}>Status history</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
              {orderEvents.map(ev => (
                <div key={ev.id} style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px" }}>
                  <span style={{ color: T.textLight, minWidth: "112px" }}>{fmtDateTime(ev.changed_at)}</span>
                  {ev.from_status && <><Pill status={ev.from_status} /><span style={{ color: T.textLight }}>→</span></>}
                  <Pill status={ev.to_status} />
                </div>
              ))}
            </div>
          </div>}
        </div>; })()}
      </Modal>

      <Modal open={!!editOrder} onClose={() => setEditOrder(null)} title="Edit order" wide>
        {editOrder && <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: "0 10px" }}>
          <Inp label="Name" value={editOrder.name} onChange={e => setEditOrder(p => ({ ...p, name: e.target.value }))} />
          <Inp label="Phone" value={editOrder.phone} onChange={e => setEditOrder(p => ({ ...p, phone: e.target.value }))} />
          <Inp label="WhatsApp" value={editOrder.whatsapp} onChange={e => setEditOrder(p => ({ ...p, whatsapp: e.target.value }))} />
          <Inp label={country === "ghana" ? "Region" : "State"} value={editOrder.state} onChange={e => setEditOrder(p => ({ ...p, state: e.target.value }))} />
          <div style={{ gridColumn: "1/-1" }}><Inp label="Address" value={editOrder.address} onChange={e => setEditOrder(p => ({ ...p, address: e.target.value }))} /></div>
          {FEATURE_CALLER && <div style={{ gridColumn: "1/-1" }}><Inp label="Landmark" value={editOrder.landmark || ""} onChange={e => setEditOrder(p => ({ ...p, landmark: e.target.value }))} /></div>}
          <Inp label="Product" value={editOrder.product} onChange={e => setEditOrder(p => ({ ...p, product: e.target.value }))} />
          <Inp label="Pack" value={editOrder.pack_name} onChange={e => setEditOrder(p => ({ ...p, pack_name: e.target.value }))} />
          <Inp label="Qty" type="number" disabled={isCaller} value={editOrder.qty} onChange={e => setEditOrder(p => ({ ...p, qty: +e.target.value || 1 }))} />
          <Inp label={`Price (${cur})`} type="number" disabled={isCaller} value={editOrder.price} onChange={e => setEditOrder(p => ({ ...p, price: +e.target.value || 0 }))} />
          <Inp label="Qty delivered" type="number" value={editOrder.actual_qty_delivered} onChange={e => setEditOrder(p => ({ ...p, actual_qty_delivered: +e.target.value || 0 }))} />
          <Inp label={`Collected (${cur})`} type="number" value={editOrder.actual_price_collected} onChange={e => setEditOrder(p => ({ ...p, actual_price_collected: +e.target.value || 0 }))} />
          {(() => {
            // Add-ons delivered: ceiling = the saved order's add-ons.
            const ordered = orderAddOns(orders.find(x => x.id === editOrder.id) || editOrder);
            if (!ordered.length) return null;
            const current = orderAddOns(editOrder);
            const partial = editOrder.status === "delivered" && (
              (Number(editOrder.actual_qty_delivered) || Number(editOrder.qty)) < Number(editOrder.qty) ||
              Number(editOrder.actual_price_collected || 0) < Number(editOrder.price || 0));
            return <div style={{ gridColumn: "1/-1", marginBottom: "10px", padding: "10px 12px", borderRadius: T.rs, background: partial ? T.warningBg : T.surfaceAlt, border: `1.5px solid ${partial ? "#fcd9a8" : T.border}` }}>
              <label style={{ display: "block", fontSize: "11px", fontWeight: 700, color: partial ? T.warning : T.textMuted, marginBottom: "4px", textTransform: "uppercase" }}>Add-ons delivered</label>
              {partial && <div style={{ fontSize: "12px", color: T.warning, marginBottom: "8px" }}>Only part of this order was delivered. How many add-ons did the customer actually receive?</div>}
              {ordered.map(a => {
                const got = current.find(c => c.name === a.name)?.qty ?? 0;
                return <div key={a.name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "6px" }}>
                  <span style={{ fontSize: "13px", fontWeight: 600 }}>{a.name} <span style={{ fontWeight: 400, color: T.textMuted, fontSize: "12px" }}>· ordered {a.qty} ({cur}{Number(a.total || 0).toLocaleString()})</span></span>
                  <select aria-label={`${a.name} delivered`} value={got} onChange={e => { const n = +e.target.value; setEditOrder(p => ({ ...p, ...addOnsDelivered(ordered, orderAddOns(p), a.name, n) })); }} style={{ padding: "7px 10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "13px", background: T.surface }}>
                    {Array.from({ length: Math.max(0, Math.round(Number(a.qty) || 0)) + 1 }, (_, i) => <option key={i} value={i}>{i} delivered</option>)}
                  </select>
                </div>;
              })}
            </div>;
          })()}
          <Inp label={`Delivery fee (${cur})`} type="number" disabled={isCaller} value={editOrder.delivery_fee} onChange={e => setEditOrder(p => ({ ...p, delivery_fee: +e.target.value || 0 }))} />
          <div style={{ marginBottom: "10px" }}><label style={{ display: "block", fontSize: "11px", fontWeight: 700, color: T.textMuted, marginBottom: "4px", textTransform: "uppercase" }}>Agent</label>
            <select value={editOrder.agent_id || ""} onChange={e => { const a = agents.find(x => x.id === e.target.value); setEditOrder(p => ({ ...p, agent_id: e.target.value || null, agent_name: a?.name || "" })); }} style={{ width: "100%", padding: "10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "13px", background: T.surfaceAlt }}>
              <option value="">Unassigned</option>
              {cAgents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div style={{ marginBottom: "10px" }}><label style={{ display: "block", fontSize: "11px", fontWeight: 700, color: T.textMuted, marginBottom: "4px", textTransform: "uppercase" }}>Status</label>
            <select value={editOrder.status} onChange={e => setEditOrder(p => ({ ...p, status: e.target.value }))} style={{ width: "100%", padding: "10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "13px", background: T.surfaceAlt }}>{GROUPS.map(g => <optgroup key={g.id} label={g.label}>{STATUSES.filter(s => s.group === g.id).map(s => <option key={s.value} value={s.value}>{s.icon} {s.label}</option>)}</optgroup>)}</select></div>
          <Inp label="Delivery date" type="date" value={toISODate(editOrder.delivery_date) || toISODate(deliveryDateOf(editOrder))} onChange={e => setEditOrder(p => ({ ...p, delivery_date: e.target.value }))} />
          <div style={{ gridColumn: "1/-1" }}><Inp label="Payment option" value={editOrder.payment_option || ""} onChange={e => setEditOrder(p => ({ ...p, payment_option: e.target.value }))} /></div>
          <div style={{ gridColumn: "1/-1" }}><Inp label="Notes" value={editOrder.notes} onChange={e => setEditOrder(p => ({ ...p, notes: e.target.value }))} /></div>
          <div style={{ gridColumn: "1/-1", display: "flex", gap: "8px" }}><Btn onClick={() => doSaveOrder(editOrder)} style={{ flex: 1, justifyContent: "center" }}>Save</Btn><Btn v="secondary" onClick={() => setEditOrder(null)}>Cancel</Btn></div>
        </div>}
      </Modal>

      <Modal open={!!showAssign} onClose={() => { setShowAssign(null); setAssignAll(false); }} title="Assign agent">
        {(() => {
          if (cAgents.length === 0) return <p style={{ color: T.textMuted, textAlign: "center", padding: "20px" }}>No agents yet.</p>;
          const order = orders.find(o => o.id === showAssign);
          const oState = order?.state || "", oProduct = order?.product || "", need = order?.qty || 1;
          const covering = cAgents.filter(a => (a.states || []).includes(oState));
          const showList = assignAll || covering.length === 0 ? cAgents : covering;
          const stockOf = a => inventory.filter(i => i.agent_id === a.id && i.product_name === oProduct).reduce((s, i) => s + i.qty, 0);
          return <div style={{ display: "grid", gap: "6px" }}>
            <div style={{ fontSize: "12px", color: T.textMuted, marginBottom: "2px" }}>
              {covering.length > 0 && !assignAll ? <>Agents covering <b style={{ color: T.text }}>{oState}</b></> : <>All agents{oState && covering.length === 0 ? <> · <span style={{ color: T.danger, fontWeight: 700 }}>none cover {oState}</span></> : null}</>}
            </div>
            {showList.map(a => { const stk = stockOf(a); return (
              <button key={a.id} onClick={() => doAssign(showAssign, a.id)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", background: T.surfaceAlt, border: `1.5px solid ${T.border}`, borderRadius: T.r, cursor: "pointer", fontFamily: T.f, width: "100%", textAlign: "left" }}>
                <div><div style={{ fontWeight: 700 }}>{a.name}</div><div style={{ fontSize: "11px", color: T.textMuted }}>{(a.states || []).join(", ") || "no states set"}</div></div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontWeight: 700, fontSize: "12px", color: stk === 0 ? T.danger : stk < need ? T.warning : T.accent }}>{stk} in stock</div>
                  <div className="cx-num" style={{ fontSize: "11px", color: T.textMuted }}>{agentSt[a.id]?.rate ?? "—"}% delivered</div>
                </div>
              </button>
            ); })}
            {covering.length > 0 && <button onClick={() => setAssignAll(v => !v)} style={{ background: "none", border: "none", color: T.accent, cursor: "pointer", fontFamily: T.f, fontSize: "12px", fontWeight: 700, padding: "6px" }}>{assignAll ? `Show only agents in ${oState}` : "Show all agents (other states)"}</button>}
          </div>;
        })()}
      </Modal>

      <Modal open={showAddAgent} onClose={() => setShowAddAgent(false)} title="Add agent">
        <AgentForm onSubmit={doAddAgent} country={country} knownStates={states} />
      </Modal>

      <Modal open={!!editAgent} onClose={() => setEditAgent(null)} title="Edit agent">
        {editAgent && <AgentForm key={editAgent.id} agent={editAgent} onSubmit={doEditAgent} country={country} knownStates={states} />}
      </Modal>

      <Modal open={showAddProduct} onClose={() => setShowAddProduct(false)} title="Add product">
        <ProductForm onSubmit={doAddProduct} />
      </Modal>

      <Modal open={!!editGhFacts} onClose={() => setEditGhFacts(null)} title={`AI fact sheet · ${editGhFacts?.name || ""} (Ghana)`}>
        {editGhFacts && <FactSheetForm key={`gh-facts-${editGhFacts.code}`} product={editGhFacts} onSubmit={doSetGhFactSheet} />}
      </Modal>

      <Modal open={!!editProduct} onClose={() => setEditProduct(null)} title="Edit product">
        {editProduct && <ProductForm key={editProduct.id} product={editProduct} onSubmit={doEditProduct} />}
        {editProduct && <BonusForm key={`bonus-${editProduct.id}`} product={editProduct} products={products} onSubmit={doSetProductBonus} />}
        {editProduct && <FactSheetForm key={`facts-${editProduct.id}`} product={editProduct} onSubmit={doSetFactSheet} />}
      </Modal>

      <Modal open={showAddOrder} onClose={() => setShowAddOrder(false)} title="Add order" wide>
        <OrderForm country={country} cur={cur} onSubmit={doAddOrder} />
      </Modal>

      <Modal open={!!showStock} onClose={() => setShowStock(null)} title={`Stock — ${agents.find(a => a.id === showStock)?.name || ""}`}>
        {showStock && <StockMgr agentId={showStock} products={products} inventory={inventory} onUpdate={doUpdateStock} canEdit={caps.inventory === "edit"} />}
      </Modal>

      <Modal open={showAddWaybill} onClose={() => setShowAddWaybill(false)} title="New waybill">
        <WaybillForm products={products} agents={cAgents} onSubmit={doAddWaybill} />
      </Modal>

      <Modal open={!!editWaybill} onClose={() => setEditWaybill(null)} title="Edit waybill">
        {editWaybill && <WaybillForm key={editWaybill.id} products={products} agents={cAgents} waybill={editWaybill} onSubmit={doEditWaybill} />}
      </Modal>

      <Modal open={showAddPurchase} onClose={() => setShowAddPurchase(false)} title="Record purchase">
        <PurchaseForm products={products} cur={cur} onSubmit={doAddPurchase} />
      </Modal>

      <Modal open={!!editPurchase} onClose={() => setEditPurchase(null)} title="Edit purchase">
        {editPurchase && <PurchaseForm key={editPurchase.id} products={products} cur={cur} purchase={editPurchase} onSubmit={doEditPurchase} />}
      </Modal>

      <Modal open={showAddFaulty} onClose={() => setShowAddFaulty(false)} title="Log faulty / returned stock">
        <FaultyForm products={products} agents={cAgents} onSubmit={doAddFaulty} />
      </Modal>

      <Modal open={!!editFaulty} onClose={() => setEditFaulty(null)} title="Edit faulty stock">
        {editFaulty && <FaultyForm key={editFaulty.id} products={products} agents={cAgents} faulty={editFaulty} onSubmit={doEditFaulty} />}
      </Modal>

      <Modal open={showAddTransfer} onClose={() => setShowAddTransfer(false)} title="Transfer stock between agents">
        <TransferForm products={products} agents={cAgents} onSubmit={doAddTransfer} />
      </Modal>

      <Modal open={!!editTransfer} onClose={() => setEditTransfer(null)} title="Edit stock transfer">
        {editTransfer && <TransferForm key={editTransfer.id} products={products} agents={cAgents} transfer={editTransfer} onSubmit={doEditTransfer} />}
      </Modal>

      <Modal open={showAddStaff} onClose={() => setShowAddStaff(false)} title="Invite staff member">
        <StaffForm onSubmit={doInviteStaff} />
      </Modal>

      <Modal open={!!editGhOrder} onClose={() => setEditGhOrder(null)} title="Edit Ghana order" wide>
        {editGhOrder && <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: "0 10px" }}>
          <Inp label="Customer name" value={editGhOrder.name} onChange={e => setEditGhOrder(p => ({ ...p, name: e.target.value }))} />
          <Inp label="Phone (+233…)" value={editGhOrder.phone} onChange={e => setEditGhOrder(p => ({ ...p, phone: e.target.value }))} />
          <div style={{ marginBottom: "10px" }}><label style={{ display: "block", fontSize: "11px", fontWeight: 700, color: T.textMuted, marginBottom: "4px", textTransform: "uppercase" }}>Region</label>
            <select value={editGhOrder.vdl.gh_region_name || ""} onChange={e => setEditGhOrder(p => ({ ...p, vdl: { ...p.vdl, gh_region_name: e.target.value } }))} style={{ width: "100%", padding: "10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "13px", background: T.surfaceAlt }}>
              <option value="">— pick region —</option>{ghRegions.map(r => <option key={r.vdl_region_id} value={r.name}>{r.name}</option>)}
            </select></div>
          <div style={{ marginBottom: "10px" }}>
            <label style={{ display: "block", fontSize: "11px", fontWeight: 700, color: T.textMuted, marginBottom: "4px", textTransform: "uppercase" }}>Delivery location (landmark)</label>
            <AddressAutocomplete value={editGhOrder.vdl.gh_location || ""} onChange={v => setEditGhOrder(p => ({ ...p, vdl: { ...p.vdl, gh_location: v } }))}
              onPlace={pl => setEditGhOrder(p => { const cur = savedGhPin(p.vdl); return cur && cur.source !== "search" ? p : { ...p, vdl: { ...p.vdl, gh_lat: round6(pl.lat), gh_lng: round6(pl.lng), gh_pin_source: "search", gh_pin_accuracy_m: null } }; })}
              placeholder="Start typing a Ghana place…" style={{ width: "100%", padding: "10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "13px", background: T.surfaceAlt, boxSizing: "border-box" }} />
          </div>
          <div style={{ gridColumn: "1/-1", marginBottom: "10px" }}>
            <label style={{ display: "block", fontSize: "11px", fontWeight: 700, color: T.textMuted, marginBottom: "4px", textTransform: "uppercase" }}>Exact location (VDL needs a pin or digital address)</label>
            <GhLocationField pin={savedGhPin(editGhOrder.vdl)} digital={editGhOrder.vdl.gh_digital_address || ""}
              onPin={pin => setEditGhOrder(p => ({ ...p, vdl: { ...p.vdl, gh_lat: pin?.lat ?? null, gh_lng: pin?.lng ?? null, gh_pin_source: pin?.source ?? null, gh_pin_accuracy_m: pin?.acc ?? null } }))}
              onDigital={d => setEditGhOrder(p => ({ ...p, vdl: { ...p.vdl, gh_digital_address: d || null } }))} />
          </div>
          <Inp label="Quantity" type="number" value={editGhOrder.vdl.gh_quantity ?? ""} onChange={e => setEditGhOrder(p => ({ ...p, vdl: { ...p.vdl, gh_quantity: e.target.value } }))} />
          <Inp label="Expected total (GH₵)" type="number" value={editGhOrder.vdl.gh_expected_total ?? ""} onChange={e => setEditGhOrder(p => ({ ...p, vdl: { ...p.vdl, gh_expected_total: e.target.value } }))} />
          <Inp label="Discount (GH₵)" type="number" value={editGhOrder.vdl.gh_discount_amount ?? 0} onChange={e => setEditGhOrder(p => ({ ...p, vdl: { ...p.vdl, gh_discount_amount: e.target.value } }))} />
          <div style={{ gridColumn: "1/-1", marginBottom: "10px" }}>
            <label style={{ display: "block", fontSize: "11px", fontWeight: 700, color: T.textMuted, marginBottom: "4px", textTransform: "uppercase" }}>Comment sent to VDL</label>
            <textarea value={editGhOrder.notes || ""} onChange={e => setEditGhOrder(p => ({ ...p, notes: e.target.value }))} rows={4} style={{ width: "100%", padding: "10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "13px", background: T.surfaceAlt, fontFamily: T.f, resize: "vertical", boxSizing: "border-box" }} />
            <div style={{ fontSize: "10px", color: T.textMuted, marginTop: "3px" }}>What VDL's delivery team sees. Put the full typed address here if you only had a landmark above — or clear it if the location field already covers it.</div>
          </div>
          <div style={{ gridColumn: "1/-1", display: "flex", gap: "8px", marginTop: "4px" }}><Btn onClick={doSaveGhOrder} style={{ flex: 1, justifyContent: "center" }}>Save changes</Btn><Btn v="secondary" onClick={() => setEditGhOrder(null)}>Cancel</Btn></div>
        </div>}
      </Modal>
    </>
  );

  // ═══════════════════════════════════════════════
  // MOBILE LAYOUT
  // ═══════════════════════════════════════════════
  if (isMobile) {
    return (
      <div className="cx-app" style={{ minHeight: "100vh" }}>
        <link href={FONTS} rel="stylesheet" />
        <style>{CSS}</style>
        <div className="cx-mobitop">
          <button className="cx-burger" onClick={() => setNavOpen(true)} aria-label="Open menu" aria-expanded={navOpen}><Menu size={20} /></button>
          <b style={{ fontFamily: T.fd, fontSize: "16px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{activeMeta?.label || "Infinistores"}</b>
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "8px" }}>
            {saving && <span style={{ fontSize: "11px", fontWeight: 700, color: "#86efac" }}>Saving…</span>}
            {syncError && <span onClick={() => { setSyncError(false); loadAll(); }} style={{ fontSize: "11px", fontWeight: 700, color: "#fca5a5" }}>⚠ Offline</span>}
          </div>
        </div>
        <div className="cx-content" style={{ padding: "16px 14px 24px" }}>{screen}</div>

        {/* Slide-in side menu (replaces the old bottom icon bar). */}
        {navOpen && <div className="cx-drawer-bg" onClick={() => setNavOpen(false)} />}
        <aside className={`cx-drawer ${navOpen ? "open" : ""}`} aria-hidden={!navOpen}>
          <div className="cx-brand">
            <span className="cx-logo"><Store size={17} /></span>
            <b>Infinistores</b>
            <button className="cx-collapse" onClick={() => setNavOpen(false)} aria-label="Close menu" tabIndex={navOpen ? 0 : -1}><X size={18} /></button>
          </div>
          <nav className="cx-navwrap">
            {NAV.map(group => (
              <div key={group.sec}>
                <div className="cx-navlabel">{group.sec}</div>
                {group.items.map(n => { const Ic = n.icon; return (
                  <button key={n.id} className={`cx-nav ${tab === n.id ? "on" : ""}`} tabIndex={navOpen ? 0 : -1} onClick={() => { setTab(n.id); setNavOpen(false); window.scrollTo(0, 0); }}>
                    <Ic size={18} /><span>{n.label}</span>{n.count !== undefined && <span className="cnt">{n.count}</span>}
                  </button>
                ); })}
              </div>
            ))}
          </nav>
          <div className="cx-storecard" style={{ alignItems: "center" }}>
            <span className="cx-storeic"><Users size={15} /></span>
            <div style={{ minWidth: 0, flex: 1 }}><b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{me?.full_name || me?.email || "Signed in"}</b><div style={{ fontSize: 11, color: "rgba(255,255,255,0.45)", textTransform: "capitalize" }}>{me?.role || ""}</div></div>
            <button onClick={doSignOut} tabIndex={navOpen ? 0 : -1} title="Sign out" aria-label="Sign out" style={{ background: "rgba(255,255,255,0.1)", border: "none", color: "rgba(255,255,255,0.75)", borderRadius: "8px", width: "34px", height: "34px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><LogOut size={15} /></button>
          </div>
        </aside>

        {modals}
        <Toasts toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  // ═══════════════════════════════════════════════
  // DESKTOP LAYOUT
  // ═══════════════════════════════════════════════
  return (
    <div className="cx-app">
      <link href={FONTS} rel="stylesheet" />
      <style>{CSS}</style>
      <div className={`cx-shell ${collapsed ? "collapsed" : ""}`}>
        <aside className="cx-side">
          <div className="cx-brand">
            <span className="cx-logo"><Store size={17} /></span>
            <b>Infinistores</b>
            <button className="cx-collapse" onClick={() => setCollapsed(c => !c)} title="Collapse">{collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</button>
          </div>
          <nav className="cx-navwrap">
            {NAV.map(group => (
              <div key={group.sec}>
                <div className="cx-navlabel">{group.sec}</div>
                {group.items.map(n => { const Ic = n.icon; return (
                  <button key={n.id} className={`cx-nav ${tab === n.id ? "on" : ""}`} onClick={() => setTab(n.id)} title={n.label}>
                    <Ic size={18} /><span>{n.label}</span>{n.count !== undefined && <span className="cnt">{n.count}</span>}
                  </button>
                ); })}
              </div>
            ))}
          </nav>
          <div className="cx-storecard">
            <span className="cx-storeic"><Store size={15} /></span>
            <div><b>Infinistores</b><div style={{ fontSize: 11, color: "rgba(255,255,255,0.45)" }}>NG · GH</div></div>
          </div>
        </aside>

        <div className="cx-main">
          <header className="cx-top">
            <div className="cx-searchbar">
              <Search size={16} />
              <input placeholder="Search orders…" value={search} onChange={e => { setSearch(e.target.value); if (tab !== "orders") setTab("orders"); }} />
            </div>
            <div style={{ flex: 1 }} />
            {saving && <span style={{ color: T.accent, fontSize: "12px", fontWeight: 700, background: T.accentLight, padding: "5px 11px", borderRadius: "8px" }}>Saving…</span>}
            {syncError && <span onClick={() => { setSyncError(false); loadAll(); }} style={{ color: T.danger, fontSize: "12px", fontWeight: 700, background: T.dangerBg, padding: "5px 11px", borderRadius: "8px", cursor: "pointer" }}>⚠ Offline</span>}
            <button className="cx-iconbtn" onClick={() => { setSyncError(false); loadAll(); }} title="Refresh"><RefreshCw size={16} /></button>
            {me && <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "0 4px 0 8px", borderLeft: `1px solid ${T.border}` }}>
              <div style={{ textAlign: "right", lineHeight: 1.15 }}>
                <div style={{ fontSize: "12.5px", fontWeight: 700, color: T.text }}>{me.full_name || me.email}</div>
                <div style={{ fontSize: "10px", color: T.textMuted, textTransform: "capitalize" }}>{me.role}</div>
              </div>
              <button className="cx-iconbtn" onClick={doSignOut} title="Sign out"><LogOut size={16} /></button>
            </div>}
          </header>
          <div className="cx-content">{screen}</div>
        </div>
      </div>

      {modals}
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

// ═══════════════════════════════════════════════
// FORM COMPONENTS
// ═══════════════════════════════════════════════

function AgentForm({ onSubmit, country, agent, knownStates = [] }) {
  const [n, sN] = useState(agent?.name || "");
  const [p, sP] = useState(agent?.phone || "");
  const [s, sS] = useState((agent?.states || []).join(", "));
  const label = country === "ghana" ? "region" : "state";
  const current = s.split(",").map(x => x.trim()).filter(Boolean);
  const addState = st => sS(current.includes(st) ? s : [...current, st].join(", "));
  const missing = knownStates.filter(st => !current.includes(st));
  return <div>
    <Inp label="Name" value={n} onChange={e => sN(e.target.value)} />
    <Inp label="Phone" value={p} onChange={e => sP(e.target.value)} />
    <Inp label={`${country === "ghana" ? "Regions" : "States"} (comma-separated)`} value={s} onChange={e => sS(e.target.value)} />
    {missing.length > 0 && <div style={{ marginTop: "-4px", marginBottom: "10px" }}>
      <div style={{ fontSize: "10px", color: T.textMuted, marginBottom: "5px" }}>Tap a {label} from your orders to add it exactly as spelt:</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
        {missing.map(st => <button key={st} type="button" onClick={() => addState(st)} style={{ fontSize: "11px", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: "6px", padding: "3px 8px", cursor: "pointer", fontFamily: T.f, color: T.text }}>+ {st}</button>)}
      </div>
    </div>}
    <Btn onClick={() => { if (n) onSubmit({ name: n, phone: p, states: current }); }} style={{ width: "100%", justifyContent: "center", marginTop: "4px" }}>{agent ? "Save changes" : "Add agent"}</Btn>
  </div>;
}

function ProductForm({ onSubmit, product }) {
  const [n, sN] = useState(product?.name || "");
  return <div><Inp label="Product name" value={n} onChange={e => sN(e.target.value)} /><Btn onClick={() => { if (n.trim()) onSubmit(n.trim()); }} style={{ width: "100%", justifyContent: "center", marginTop: "4px" }}>{product ? "Save name" : "Add product"}</Btn></div>;
}

// Rules for the ad-comments AI that apply to every product (migration 0029).
// Product facts stay in each product's fact sheet.
function AiAgentSettingsForm({ settings, onSave }) {
  const [f, setF] = useState({ instructions: settings.instructions || "", nigeria_terms: settings.nigeria_terms || "", ghana_terms: settings.ghana_terms || "" });
  const dirty = ["instructions", "nigeria_terms", "ghana_terms"].some(k => f[k] !== (settings[k] || ""));
  const area = (key, label, hint, rows) => <div style={{ marginBottom: "12px" }}>
    <label style={fLbl}>{label}</label>
    <div style={{ fontSize: "12px", color: T.textMuted, marginBottom: "6px" }}>{hint}</div>
    <textarea value={f[key]} rows={rows} onChange={e => setF(p => ({ ...p, [key]: e.target.value }))}
      style={{ width: "100%", padding: "10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "13px", fontFamily: T.f, background: T.surfaceAlt, resize: "vertical", boxSizing: "border-box" }} />
  </div>;
  return <Card style={{ padding: "16px", marginBottom: "16px" }}>
    <div style={{ fontWeight: 700, fontSize: "15px", marginBottom: "4px" }}>AI agent: ad comments</div>
    <div style={{ fontSize: "12px", color: T.textMuted, marginBottom: "14px" }}>Rules for every product, in both countries. Prices, packages and landing pages stay in each product's AI fact sheet (Inventory → Products, or Ghana → Catalogue). Changes apply from the next comment.</div>
    {area("instructions", "General instructions", "How the AI should behave, e.g. \"never post prices publicly\". These override its default style, but never its safety rules (no invented facts, no personal details).", 5)}
    {area("nigeria_terms", "Nigeria terms", "Currency, delivery and payment for Nigerian ads. Same-day delivery (agents with stock) is added automatically.", 3)}
    {area("ghana_terms", "Ghana terms", "Currency, delivery and payment for Ghana ads. An out-of-stock warning is added automatically.", 3)}
    <Btn disabled={!dirty} onClick={() => onSave(f)} style={{ width: "100%", justifyContent: "center" }}>Save AI rules</Btn>
  </Card>;
}

// What the ad-comments AI may say about this product (migration 0026). Prices,
// offers and delivery promises come ONLY from here.
function FactSheetForm({ product, onSubmit }) {
  const [text, setText] = useState(product.ai_fact_sheet || "");
  const dirty = text !== (product.ai_fact_sheet || "");
  return <div style={{ marginTop: "18px", paddingTop: "14px", borderTop: `1px solid ${T.border}` }}>
    <div style={{ fontWeight: 700, fontSize: "13px", marginBottom: "4px" }}>AI fact sheet</div>
    <div style={{ fontSize: "12px", color: T.textMuted, marginBottom: "10px" }}>What the ad-comments AI is allowed to say about this product: packages and prices, what's included, how it works, delivery and how to order. It never quotes anything that isn't here.</div>
    <textarea value={text} onChange={e => setText(e.target.value)} rows={12} placeholder={"PRODUCT: …\nPACKAGES: …\nHOW IT WORKS: …\nDELIVERY: …\nHOW TO ORDER: …"}
      style={{ width: "100%", padding: "10px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "13px", fontFamily: T.f, background: T.surfaceAlt, resize: "vertical", boxSizing: "border-box", marginBottom: "10px" }} />
    <Btn v="secondary" disabled={!dirty} onClick={() => onSubmit(product, text)} style={{ width: "100%", justifyContent: "center" }}>Save fact sheet</Btn>
  </div>;
}

// "Each unit ships with N × <item> free" — deducted from the delivering agent's
// stock when the order is delivered (migration 0024). 0 / none switches it off.
function BonusForm({ product, products, onSubmit }) {
  const [bonus, setBonus] = useState(product.bonus_product || "");
  const [per, setPer] = useState(product.bonus_qty_per_unit || 1);
  const others = products.filter(p => p.name !== product.name);
  const dirty = bonus !== (product.bonus_product || "") || (bonus && Number(per) !== Number(product.bonus_qty_per_unit || 0));
  return <div style={{ marginTop: "18px", paddingTop: "14px", borderTop: `1px solid ${T.border}` }}>
    <div style={{ fontWeight: 700, fontSize: "13px", marginBottom: "4px" }}>Free bonus with each unit</div>
    <div style={{ fontSize: "12px", color: T.textMuted, marginBottom: "10px" }}>When this product is delivered, the bonus is also taken from the delivering agent's stock.</div>
    <label style={fLbl}>Bonus item</label>
    <select value={bonus} onChange={e => setBonus(e.target.value)} style={fSel}>
      <option value="">No bonus</option>
      {others.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
    </select>
    {bonus && <Inp label="Bonus units per product unit" type="number" value={per} onChange={e => setPer(Math.max(1, Math.round(+e.target.value || 1)))} />}
    <Btn v="secondary" disabled={!dirty} onClick={() => onSubmit(product, bonus || null, bonus ? Number(per) || 1 : 0)} style={{ width: "100%", justifyContent: "center" }}>Save bonus</Btn>
  </div>;
}

const fLbl = { display: "block", fontSize: "11px", fontWeight: 700, color: T.textMuted, marginBottom: "5px", textTransform: "uppercase", letterSpacing: "0.6px" };
const fSel = { width: "100%", padding: "10px 13px", border: `1.5px solid ${T.border}`, borderRadius: T.rs, fontSize: "14px", fontFamily: T.f, background: T.surface, marginBottom: "12px", boxSizing: "border-box" };

function WaybillForm({ products, agents, onSubmit, waybill }) {
  const [ag, setAg] = useState(waybill?.agent_id || "");
  const [items, setItems] = useState(waybill ? [{ product_name: waybill.product_name, quantity: waybill.quantity }] : [{ product_name: products[0]?.name || "", quantity: 1 }]);
  const [err, setErr] = useState("");
  const setItem = (index, patch) => setItems(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  const removeItem = index => setItems(current => current.filter((_, itemIndex) => itemIndex !== index));
  const submit = () => {
    if (!ag) return setErr("Pick an agent.");
    if (!items.length || items.some(item => !item.product_name || item.quantity < 1)) return setErr("Pick a product and enter a quantity of at least 1 for every line.");
    if (new Set(items.map(item => item.product_name)).size !== items.length) return setErr("Add each product only once per waybill.");
    if (waybill) onSubmit({ agent_id: ag, ...items[0] });
    else onSubmit({ agent_id: ag, items });
  };
  return <div>
    {products.length === 0 && <div style={{ color: T.danger, fontSize: "12px", marginBottom: "8px" }}>Add a product first.</div>}
    {agents.length === 0 && <div style={{ color: T.danger, fontSize: "12px", marginBottom: "8px" }}>Add an agent first.</div>}
    <label style={fLbl}>Agent</label>
    <select value={ag} onChange={e => setAg(e.target.value)} style={fSel}><option value="">Select agent…</option>{agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
    {items.map((item, index) => <div key={index} style={{ display: "grid", gridTemplateColumns: waybill ? "1fr 100px" : "1fr 100px 32px", gap: "8px", alignItems: "end", marginBottom: "8px" }}>
      <div><label style={fLbl}>Product{items.length > 1 ? ` ${index + 1}` : ""}</label><select value={item.product_name} onChange={e => setItem(index, { product_name: e.target.value })} style={{ ...fSel, marginBottom: 0 }}>{products.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}</select></div>
      <Inp label="Quantity" type="number" value={item.quantity} onChange={e => setItem(index, { quantity: +e.target.value || 0 })} />
      {!waybill && <Btn v="ghost" sz="sm" onClick={() => removeItem(index)} disabled={items.length === 1} style={{ color: T.danger, marginBottom: "12px" }} aria-label="Remove product"><Trash2 size={15} /></Btn>}
    </div>)}
    {!waybill && <Btn v="secondary" sz="sm" onClick={() => setItems(current => [...current, { product_name: products[0]?.name || "", quantity: 1 }])} style={{ marginBottom: "12px" }}><Plus size={14} />Add another product</Btn>}
    {err && <div style={{ color: T.danger, fontSize: "12px", fontWeight: 600, marginBottom: "8px" }}>{err}</div>}
    <Btn onClick={submit} style={{ width: "100%", justifyContent: "center", marginTop: "4px" }}>{waybill ? "Save waybill" : "Create waybill"}</Btn>
  </div>;
}

function PurchaseForm({ products, cur, onSubmit, purchase }) {
  const [pn, setPn] = useState(purchase?.product_name || products[0]?.name || "");
  const [qty, setQty] = useState(purchase?.quantity || 1);
  const [cost, setCost] = useState(purchase?.unit_cost ?? "");
  const [note, setNote] = useState(purchase?.note || "");
  const [err, setErr] = useState("");
  return <div>
    {products.length === 0 && <div style={{ color: T.danger, fontSize: "12px", marginBottom: "8px" }}>Add a product first.</div>}
    <label style={fLbl}>Product</label>
    <select value={pn} onChange={e => setPn(e.target.value)} style={fSel}>{products.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}</select>
    <Inp label="Quantity" type="number" value={qty} onChange={e => setQty(+e.target.value || 0)} />
    <Inp label={`Unit cost (${cur}) — optional`} type="number" value={cost} onChange={e => setCost(e.target.value)} />
    <Inp label="Note — optional" value={note} onChange={e => setNote(e.target.value)} />
    {err && <div style={{ color: T.danger, fontSize: "12px", fontWeight: 600, marginBottom: "8px" }}>{err}</div>}
    <Btn onClick={() => { if (!pn) return setErr("Pick a product."); if (qty < 1) return setErr("Quantity must be at least 1."); onSubmit({ product_name: pn, quantity: qty, unit_cost: cost === "" ? null : +cost, note }); }} style={{ width: "100%", justifyContent: "center", marginTop: "4px" }}>{purchase ? "Save purchase" : "Record purchase"}</Btn>
  </div>;
}

function TemplateEditor({ status, value, onSave }) {
  const [text, setText] = useState(value || "");
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => { setText(value || ""); }, [value]);
  const dirty = text !== (value || "");
  const save = async () => {
    setSaving(true);
    try { await onSave(status.value, text); setJustSaved(true); setTimeout(() => setJustSaved(false), 2000); }
    catch { /* toast shown by onSave */ }
    setSaving(false);
  };
  return (
    <Card style={{ padding: "14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
        <Pill status={status.value} />
        {dirty ? <Btn sz="sm" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Btn>
          : justSaved ? <span style={{ fontSize: "12px", color: T.accent, fontWeight: 700 }}>✓ Saved</span>
            : <span style={{ fontSize: "11px", color: T.textLight }}>Up to date</span>}
      </div>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={5}
        placeholder="Write the WhatsApp message for this status. Use {name}, {product}, {price} etc. Press Enter for line breaks."
        style={{ width: "100%", padding: "10px", border: `1.5px solid ${dirty ? T.accent : T.border}`, borderRadius: T.rs, fontSize: "13px", fontFamily: T.f, resize: "vertical", boxSizing: "border-box", outline: "none", background: T.surfaceAlt, lineHeight: 1.5 }} />
      {dirty && <div style={{ fontSize: "11px", color: T.textMuted, marginTop: "4px" }}>Unsaved changes — click Save.</div>}
    </Card>
  );
}

function StaffForm({ onSubmit }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("caller");
  const [phone, setPhone] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!fullName.trim()) return setErr("Name is required.");
    if (!email.trim()) return setErr("Email is required.");
    setErr(""); setBusy(true);
    await onSubmit({ full_name: fullName.trim(), email: email.trim(), role, phone: phone.trim() });
    setBusy(false);
  };
  return <div>
    <Inp label="Full name" value={fullName} onChange={e => setFullName(e.target.value)} />
    <Inp label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)} />
    <Inp label="Phone" value={phone} onChange={e => setPhone(e.target.value)} />
    <label style={fLbl}>Role</label>
    <select value={role} onChange={e => setRole(e.target.value)} style={fSel}>
      <option value="admin">Admin — full access</option>
      <option value="manager">Manager — everything except staff</option>
      <option value="logistics">Logistics — inventory operations</option>
      <option value="accountant">Accountant — view + analytics</option>
      <option value="caller">Caller — confirm orders</option>
      <option value="viewer">Viewer — read only</option>
    </select>
    {err && <div style={{ color: T.danger, fontSize: "12px", fontWeight: 600, marginBottom: "8px" }}>{err}</div>}
    <Btn onClick={submit} disabled={busy} style={{ width: "100%", justifyContent: "center", marginTop: "4px" }}>{busy ? "Sending invite…" : "Send invite"}</Btn>
    <div style={{ fontSize: "11px", color: T.textMuted, marginTop: "10px", textAlign: "center" }}>They'll get an email to set their own password.</div>
  </div>;
}

function TransferForm({ products, agents, onSubmit, transfer }) {
  const [pn, setPn] = useState(transfer?.product_name || products[0]?.name || "");
  const [from, setFrom] = useState(transfer?.from_agent_id || "");
  const [to, setTo] = useState(transfer?.to_agent_id || "");
  const [qty, setQty] = useState(transfer?.quantity || 1);
  const [err, setErr] = useState("");
  return <div>
    {agents.length < 2 && <div style={{ color: T.danger, fontSize: "12px", marginBottom: "8px" }}>You need at least two agents to transfer between.</div>}
    <label style={fLbl}>Product</label>
    <select value={pn} onChange={e => setPn(e.target.value)} style={fSel}>{products.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}</select>
    <label style={fLbl}>From agent</label>
    <select value={from} onChange={e => setFrom(e.target.value)} style={fSel}><option value="">Select agent…</option>{agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
    <label style={fLbl}>To agent</label>
    <select value={to} onChange={e => setTo(e.target.value)} style={fSel}><option value="">Select agent…</option>{agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
    <Inp label="Quantity" type="number" value={qty} onChange={e => setQty(+e.target.value || 0)} />
    {err && <div style={{ color: T.danger, fontSize: "12px", fontWeight: 600, marginBottom: "8px" }}>{err}</div>}
    <Btn onClick={() => { if (!pn) return setErr("Pick a product."); if (!from) return setErr("Pick the source agent."); if (!to) return setErr("Pick the destination agent."); if (from === to) return setErr("Source and destination must be different."); if (qty < 1) return setErr("Quantity must be at least 1."); onSubmit({ product_name: pn, from_agent_id: from, to_agent_id: to, quantity: qty }); }} style={{ width: "100%", justifyContent: "center", marginTop: "4px" }}>{transfer ? "Save transfer" : "Transfer"}</Btn>
  </div>;
}

function FaultyForm({ products, agents, onSubmit, faulty }) {
  const [pn, setPn] = useState(faulty?.product_name || products[0]?.name || "");
  const [src, setSrc] = useState(faulty?.agent_id || "warehouse");
  const [qty, setQty] = useState(faulty?.quantity || 1);
  const [reason, setReason] = useState(faulty?.reason || "");
  const [err, setErr] = useState("");
  return <div>
    {products.length === 0 && <div style={{ color: T.danger, fontSize: "12px", marginBottom: "8px" }}>Add a product first.</div>}
    <label style={fLbl}>Product</label>
    <select value={pn} onChange={e => setPn(e.target.value)} style={fSel}>{products.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}</select>
    <label style={fLbl}>From</label>
    <select value={src} onChange={e => setSrc(e.target.value)} style={fSel}><option value="warehouse">Warehouse</option>{agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
    <Inp label="Quantity" type="number" value={qty} onChange={e => setQty(+e.target.value || 0)} />
    <Inp label="Reason — optional" value={reason} onChange={e => setReason(e.target.value)} />
    {err && <div style={{ color: T.danger, fontSize: "12px", fontWeight: 600, marginBottom: "8px" }}>{err}</div>}
    <Btn onClick={() => { if (!pn) return setErr("Pick a product."); if (qty < 1) return setErr("Quantity must be at least 1."); onSubmit({ product_name: pn, agent_id: src === "warehouse" ? null : src, quantity: qty, reason }); }} style={{ width: "100%", justifyContent: "center", marginTop: "4px" }}>{faulty ? "Save faulty stock" : "Log faulty"}</Btn>
  </div>;
}

function OrderForm({ onSubmit, country, cur }) {
  const [f, sF] = useState({ name: "", phone: "", whatsapp: "", address: "", state: "", product: "", pack_name: "", qty: 1, price: 0, notes: "", status: "pending", delivery_fee: 0 });
  const [err, setErr] = useState("");
  const set = (k, v) => sF(p => ({ ...p, [k]: v }));
  const handleSubmit = () => {
    if (!f.name.trim()) return setErr("Customer name is required.");
    if (!f.phone.trim()) return setErr("Phone number is required.");
    if (!f.product.trim()) return setErr("Product is required.");
    setErr("");
    onSubmit({ ...f, actual_qty_delivered: f.qty, actual_price_collected: f.price });
  };
  return <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 10px" }}>
    <Inp label="Name *" value={f.name} onChange={e => set("name", e.target.value)} />
    <Inp label="Phone *" value={f.phone} onChange={e => set("phone", e.target.value)} />
    <Inp label="WhatsApp" value={f.whatsapp} onChange={e => set("whatsapp", e.target.value)} />
    <Inp label={country === "ghana" ? "Region" : "State"} value={f.state} onChange={e => set("state", e.target.value)} />
    <div style={{ gridColumn: "1/-1" }}><Inp label="Address" value={f.address} onChange={e => set("address", e.target.value)} /></div>
    <Inp label="Product *" value={f.product} onChange={e => set("product", e.target.value)} />
    <Inp label="Pack" value={f.pack_name} onChange={e => set("pack_name", e.target.value)} />
    <Inp label="Qty" type="number" value={f.qty} onChange={e => set("qty", +e.target.value || 1)} />
    <Inp label={`Price (${cur})`} type="number" value={f.price} onChange={e => set("price", +e.target.value || 0)} />
    <div style={{ gridColumn: "1/-1" }}><Inp label="Notes" value={f.notes} onChange={e => set("notes", e.target.value)} /></div>
    {err && <div style={{ gridColumn: "1/-1", color: T.danger, fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}>{err}</div>}
    <div style={{ gridColumn: "1/-1" }}><Btn onClick={handleSubmit} style={{ width: "100%", justifyContent: "center" }}>Add order</Btn></div>
  </div>;
}

function StockItem({ agentId, product, qty, onUpdate, canEdit }) {
  const [local, setLocal] = useState(qty);
  useEffect(() => { setLocal(qty); }, [qty]);
  const commit = (val) => { const n = Math.max(0, val); setLocal(n); onUpdate(agentId, product, n); };
  if (!canEdit) return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", background: T.surfaceAlt, borderRadius: T.rs }}>
      <div style={{ fontWeight: 700, fontSize: "13px" }}>{product}</div>
      <div className="cx-num" style={{ fontWeight: 800, fontSize: "16px" }}>{qty}</div>
    </div>
  );
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", background: T.surfaceAlt, borderRadius: T.rs, flexWrap: "wrap", gap: "6px" }}>
      <div style={{ fontWeight: 700, fontSize: "13px" }}>{product}</div>
      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
        {[-5, -1].map(d => <button key={d} onClick={() => commit(local + d)} style={{ padding: "4px 8px", borderRadius: "6px", border: `1.5px solid ${T.border}`, background: "#fff", cursor: "pointer", fontWeight: 700, fontSize: "11px", fontFamily: T.f }}>{d}</button>)}
        <input type="number" value={local} onChange={e => setLocal(+e.target.value || 0)} onBlur={() => commit(local)} style={{ width: "50px", textAlign: "center", padding: "5px", border: `1.5px solid ${T.border}`, borderRadius: "6px", fontWeight: 800, fontFamily: T.fd, fontSize: "14px" }} />
        {[1, 5, 10].map(d => <button key={d} onClick={() => commit(local + d)} style={{ padding: "4px 8px", borderRadius: "6px", border: `1.5px solid ${T.border}`, background: d === 10 ? T.accent : "#fff", color: d === 10 ? "#fff" : T.text, cursor: "pointer", fontWeight: 700, fontSize: "11px", fontFamily: T.f }}>+{d}</button>)}
      </div>
    </div>
  );
}

function StockMgr({ agentId, products, inventory, onUpdate, canEdit }) {
  const getQ = pid => inventory.find(i => i.agent_id === agentId && i.product_name === pid)?.qty || 0;
  return products.length === 0 ? <p style={{ color: T.textMuted, textAlign: "center", padding: "20px" }}>No products yet.</p> : (
    <div style={{ display: "grid", gap: "8px" }}>
      {products.map(p => <StockItem key={p.id} agentId={agentId} product={p.name} qty={getQ(p.name)} onUpdate={onUpdate} canEdit={canEdit} />)}
    </div>
  );
}
