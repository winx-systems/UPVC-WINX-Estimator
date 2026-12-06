# Assumptions

Assumptions the software makes and how each one is surfaced. Anything here that affects a number appears in the
estimate's **Assumptions** tab, or as a review flag at import. None of them silently becomes "verified".

## Import

| # | Assumption | Where it is visible / how it is resolved |
|---|---|---|
| A1 | Currency is **EGP** when a document does not print one. | Import review banner ("العملة غير مذكورة…"); the currency field is editable per batch. |
| A2 | When a row prints both a bar price and a metre price, the bar length is **inferred** from their ratio (e.g. 6 m). | Flag `stock_length_unconfirmed`. The row cannot be approved until the owner confirms the length (one click per row or in bulk). A length printed in the header (KOMPEN "سعر العود (6 متر)") is recorded as `stated_in_document`. |
| A3 | Approving a row confirms the **suggested role/category/unit** shown in that row. | The suggestion is shown and editable before approval. After approval it is the owner's decision (source `SUPPLIER_PRICE_LIST` + approval audit event). |
| A4 | Rows priced "per 1000" (e.g. لينة زجاج) are packs of 1000 pieces. | Pack size is shown and editable. Rows with an unclear pack size are flagged `pack_size_missing`. |
| A5 | Items marked "بدون خصم" are not eligible for the supplier discount. | Stored per material (`discountEligible`), editable in the catalog. |
| A6 | Per-metre rows named like rolls/sets/rollers (لف/طقم/بكر/عجل …) may actually be sold per item. | Flag `unit_unconfirmed`. Must be confirmed before approval. |
| A7 | A document that does not name its supplier gets **no supplier** (it is not guessed). | Supplier field is empty and selectable in review. Example: the KRAFT price list. |

## Estimation

| # | Assumption | How it is surfaced |
|---|---|---|
| E1 | Quick mode rounds the opening count **up** (ceiling) by default. | The rounding choice is shown on the project, and theoretical vs modelled count/area is reported. |
| E2 | Profile waste = real offcuts from the cutting plan. An optional extra damage % defaults to **0**. | Cost settings; shown in the BOM basis column. |
| E3 | Saw kerf and bar end-trim have **no default**. Without them bar counts are not computed. | Diagnostic + "missing" in assumptions; the gate cannot be VERIFIED. |
| E4 | Glass and mesh waste default to **0 %** until the owner sets them. | Cost settings; listed in assumptions. |
| E5 | Labour, transport, overhead, contingency and tax default to **not set** (not counted). | Field hints "not set — not counted"; listed in assumptions. |
| E6 | Recipe parameter values entered on a project ("project assumption") apply to that project only. | Source `ESTIMATE_ASSUMPTION`; the gate is at most PROVISIONAL; `productionAllowed = false`. |
| E7 | Suggested recipe values (from typical practice) are **not** manufacturer data. | Shown in a separate "suggested (unverified)" column. Applied only by clicking "use as assumption". |
| E8 | Banda and folding templates have indicative geometry only. | `productionAllowed = false` on those recipes; badge in the recipe editor. |
| E9 | The opening drawing is illustrative (configuration preview), not manufacturing geometry. | Stated in code and the user guide. |
| E10 | **Quick setup** (owner action, Settings → تجهيز سريع) fills gaps with approximate values for provisional sales pricing: saw kerf **4 mm**, end trim **15 mm**, galvanised steel **1 kg/m** where an item sold per kg has no weight, **1 m per piece** for items priced per piece that a recipe counts in metres (screen spline), mesh roll width from the printed name and roll length stated in the name, inferred from the one roll that states it at the same price per m² (current AKSA list: 150 cm × 20 m → the other widths come out at exactly 24 m), or **30 m** otherwise; recipe values left empty use the template's suggested value; default items for roles with several candidates (e.g. 10 cm fixing screw, 100 cm lock, sliding screen wheel, 120 cm mesh roll). | Every value is previewed before it is applied and nothing already entered is overwritten. Item data is tagged `attrs.assumed` and recipe values are recorded per estimate, all as `ESTIMATE_ASSUMPTION` in the assumptions tab, so these estimates are PROVISIONAL and never a production cut list. Code: `src/domain/quickDefaults.ts`. |

## 195 m² reference case (spec §16)

Only geometry and the conditional raw-glass arithmetic are treated as exact acceptance facts (tests T01 and the raw
glass test): 195 m² ÷ (1.5 × 2.0) = 65 openings; 155.48 m² × 2 layers × 1.05 = 326.508 m² → EGP 212,230.20 at 650/m².
The historic totals (≈758,196.79 / ≈768,093 EGP) are **not** used as targets, as the spec requires. With the seeded DRAFT
recipes, the real KOMPEN case correctly comes out INCOMPLETE/BLOCKED until the owner enters the factory deductions.

## Platform

| # | Assumption |
|---|---|
| P1 | The HTML beta is supported on current Chrome and Edge. Other browsers may work but are not tested. |
| P2 | Beta data lives in the browser profile (IndexedDB). Clearing site data deletes it, so the UI asks for regular backups. |
| P3 | Desktop data lives in `%APPDATA%\WINX Estimator Pro\data` (installer) or `WINX-Data\` beside the portable exe. |
