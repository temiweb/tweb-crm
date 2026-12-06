-- ============================================================
-- 0027 — Ad comments agent: Ghana. IDEMPOTENT, ADDITIVE.
--
-- Ghana products live in gh_products (the VDL catalogue mirror). The daily
-- vdl-product-sync upsert only writes its own columns, so ai_fact_sheet here
-- is never overwritten by it. Each ad is matched to a product by its landing
-- page link (the ORDER LINK in the fact sheet), which also tells the country.
-- ============================================================

alter table public.gh_products add column if not exists ai_fact_sheet text;

alter table public.social_ad_posts
  add column if not exists market  text,   -- 'nigeria' | 'ghana' | null (unknown)
  add column if not exists ad_link text;   -- the ad's landing page, normalised
alter table public.social_comments add column if not exists market text;

-- Everything matched before this migration was a Nigeria product.
update public.social_ad_posts set market = 'nigeria'
  where market is null and product in (select name from public.products);
update public.social_comments set market = 'nigeria'
  where market is null and product in (select name from public.products);

-- Starter fact sheets for the two live Ghana products (only if empty).
update public.gh_products set ai_fact_sheet = $fact$PRODUCT: 5m Net Repair Tape
ORDER LINK: https://infinistoresgh.site/5m-net-tape/

PACKAGES (free delivery, pay on delivery):
- 1 roll: GH₵180
- 2 rolls: GH₵300 (save GH₵60)
- 3 rolls: GH₵440 (save GH₵100)
- 4 rolls: GH₵560 (save GH₵160)

WHAT IT IS: an adhesive mesh tape, 5cm wide and 5m long, that patches torn window nets (insect/mosquito nets). It blends into the existing mesh. No tools needed.
HOW TO USE: cut a piece, peel off the backing and press it over the tear. The net must be clean and dry. Works on standard metal or fibreglass window mesh.
HOW FAR A ROLL GOES: usually a few windows, depending on how big the tears are.

PAYMENT: pay on delivery, in cash, when it arrives.
DELIVERY: free to all regions of Ghana. Our team calls to confirm every order, and the delivery date is confirmed on that call.
HOW TO ORDER: fill the order form on the page (link above).$fact$
where code = '5Mnrt' and ai_fact_sheet is null;

update public.gh_products set ai_fact_sheet = $fact$PRODUCT: Car Scratch Remover Kit
ORDER LINK: https://infinistoresgh.site/car-scratch-remover/

PACKAGES (free delivery, pay on delivery):
- 1 kit: GH₵240
- 2 kits: GH₵380 (save GH₵100)
- 3 kits: GH₵560 (save GH₵160)
- 4 kits: GH₵700 (save GH₵260)

WHAT'S IN A KIT: scratch removal wax (a tube), a towel cloth and a sponge.
HOW TO USE: wash and dry the area, apply a small amount with the dry towel, wait 10 to 15 minutes, then buff.
WORKS ON: light and moderate scratches, scuffs, swirl marks, paint transfer and sticker/glue residue, on any paint colour. Deep scratches down to bare metal are reduced but may not disappear completely.

PAYMENT: pay on delivery, only when it arrives. No advance payment.
DELIVERY: free to all regions of Ghana. Our team calls to confirm every order, and the delivery date is confirmed on that call.
HOW TO ORDER: fill the order form on the page (link above).$fact$
where code = 'CSRT' and ai_fact_sheet is null;
