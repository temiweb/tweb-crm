// ============================================================
// vdl-geo-probe — THROWAWAY. Delete after use. CREATES NOTHING.
//
// Finds out how VDL wants the customer's exact location on /orders/create:
//
//  1. READ: pages GET /orders and reports every field an order has, and the
//     FORMAT of customer_geolocation where it's filled in. Digits are masked
//     (5.6037,-0.1870 → 9.9999,-9.9999), so no real location is shown.
//
//  2. VALIDATION: posts two deliberately broken orders to /orders/create:
//     no name, phone, region or products (so nothing can be created), plus
//     location fields with junk values. VDL's error reply lists the fields it
//     checks; if it checks a location field, it names it and its rules.
//     If VDL ever answers "success" the probe stops at once and says so.
//
// Deploy (Verify JWT ON is fine), then Test it from the dashboard (POST).
// Delete it afterwards.
// ============================================================

const VDL_BASE = (Deno.env.get("VDL_API_BASE_URL") ?? "").trim().replace(/\/+$/, "");
const VDL_TOKEN = (Deno.env.get("VDL_API_TOKEN") ?? "").trim().replace(/^Bearer\s+/i, "");
const json = (s: number, o: unknown) => new Response(JSON.stringify(o, null, 2), { status: s, headers: { "content-type": "application/json" } });
const auth = { Authorization: `Bearer ${VDL_TOKEN}`, Accept: "application/json" };

// Shape only: digits → 9, letters → a (keeps punctuation, keys and types).
function mask(v: unknown): unknown {
  if (v === null || v === undefined) return v;
  if (typeof v === "number") return `number ${String(v).replace(/\d/g, "9")}`;
  if (typeof v === "string") return `"${v.slice(0, 60).replace(/\d/g, "9").replace(/[A-Za-z]/g, "a")}"`;
  if (Array.isArray(v)) return v.slice(0, 3).map(mask);
  if (typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, mask(x)]));
  return typeof v;
}

Deno.serve(async () => {
  if (!VDL_BASE || !VDL_TOKEN) return json(400, { ok: false, error: "VDL secrets not set" });

  // ── 1. What existing orders look like ──
  const fields = new Set<string>();
  const geoFormats: Record<string, number> = {};
  const waybillKeys = new Set<string>();
  let scanned = 0, withGeo = 0;
  for (let page = 1; page <= 10; page++) {
    const r = await fetch(`${VDL_BASE}/orders?per_page=100&page=${page}`, { headers: auth });
    if (!r.ok) return json(200, { ok: false, step: "read orders", status: r.status, body: (await r.text()).slice(0, 300) });
    const body = await r.json();
    const container = (body?.data ?? body) as Record<string, unknown>;
    const rows: Record<string, unknown>[] = Array.isArray(container) ? container : ((container?.data as Record<string, unknown>[]) ?? []);
    for (const o of rows) {
      scanned++;
      Object.keys(o).forEach(k => fields.add(k));
      const g = o.customer_geolocation;
      if (g !== null && g !== undefined && g !== "") {
        withGeo++;
        const f = JSON.stringify(mask(g));
        geoFormats[f] = (geoFormats[f] ?? 0) + 1;
      }
      const wm = o.waybill_meta;
      if (wm && typeof wm === "object") Object.keys(wm as Record<string, unknown>).forEach(k => waybillKeys.add(k));
    }
    const next = (Array.isArray(container) ? body?.next_page_url : container?.next_page_url) ?? null;
    if (!next || rows.length === 0) break;
  }

  // ── 2. What /orders/create checks (requests that cannot succeed) ──
  const junk = "not-a-location";
  const variants: Record<string, Record<string, unknown>> = {
    geolocation_as_text: {
      customer_geolocation: junk, latitude: junk, longitude: junk, customer_latitude: junk, customer_longitude: junk,
      lat: junk, lng: junk, coordinates: junk, digital_address: junk, gps_address: junk, ghana_post_gps: junk,
    },
    geolocation_as_object: { customer_geolocation: { lat: junk, lng: junk } },
  };
  const validation: Record<string, unknown> = {};
  for (const [name, body] of Object.entries(variants)) {
    try {
      const r = await fetch(`${VDL_BASE}/orders/create`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const text = await r.text();
      let parsed: unknown = text.slice(0, 1500);
      try { parsed = JSON.parse(text); } catch { /* keep text */ }
      validation[name] = { status: r.status, reply: parsed };
      if (r.ok) {
        validation.WARNING = "VDL ACCEPTED a request with no customer, phone, region or products. Stopped. Tell VDL and ask them to cancel anything it created.";
        break;
      }
    } catch (e) { validation[name] = { error: e instanceof Error ? e.message : String(e) }; }
    await new Promise(r => setTimeout(r, 800));
  }

  return json(200, {
    ok: true,
    existing_orders: {
      scanned,
      with_customer_geolocation: withGeo,
      geolocation_formats_masked: geoFormats,
      all_order_fields: [...fields].sort(),
      waybill_meta_fields: [...waybillKeys].sort(),
    },
    create_validation: validation,
  });
});
