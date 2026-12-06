-- ============================================================
-- 0028 — Ad comments agent: fact sheet for the Ghana Heavy-Duty Mesh Tape.
-- IDEMPOTENT: only fills it if empty (never overwrites an edited sheet).
-- Run after 0027.
-- ============================================================

update public.gh_products set ai_fact_sheet = $fact$PRODUCT: Heavy-Duty Mesh Tape
ORDER LINK: https://infinistoresgh.site/mesh-tape-new/

PACKAGES (free delivery, pay on delivery):
- 1 roll: GH₵220
- 2 rolls: GH₵360 (save GH₵80)
- 3 rolls: GH₵540 (save GH₵120)
- 4 rolls: GH₵700 (save GH₵180)

WHAT IT IS: a strong, reusable grip tape for sticking and holding things without drilling, nails or glue: rugs and carpets, tools, gadgets, decor.
WORKS ON: glass, cement, wood, tiles, metal, walls, furniture and car dashboards. The surface must be clean and dry.
HOW TO USE: cut to size, wipe the surface, press it on firmly. To remove it, peel it off; it's designed to come off cleanly.
REUSABLE: wash it, let it air dry, and it can be reused a few times.
HOW MUCH IT HOLDS: depends on the surface and how much tape is used. Don't promise a specific weight.
IF IT DOESN'T WORK AS DESCRIBED: the customer should contact us and we'll make it right.

PAYMENT: pay on delivery, in full when it arrives. No upfront payment.
DELIVERY: free to all regions of Ghana. Our team calls to confirm every order, and the delivery date is confirmed on that call.
HOW TO ORDER: fill the order form on the page (link above).$fact$
where code = 'HDMT' and ai_fact_sheet is null;
