# Progress

_Last updated: 2026-12-06_

## Verified state

| Check | Result |
|---|---|
| `npm run typecheck` | clean |
| `npm test` | 78 tests in 8 suites pass |
| `scripts/smoke-beta.mjs` (headless Chromium, `file://`) | passes: all pages render RTL; the real KRAFT PDF parses **in the browser** (90 review rows); quick estimate; backup downloads as SQLite; data survives reload |
| `scripts/smoke-desktop.mjs` (Electron under xvfb) | passes: UI served from `app://winx`; `winx.sqlite` + backup files written to the data folder; **offline OCR** reads a sample price-table image (3 rows) |
| `electron-builder --win dir` (from Linux) | builds `WINX Estimator Pro.exe` (runtime node_modules excluded; OCR engine LSTM-only). The NSIS step needs Wine on Linux, so the installer is built by the Windows CI job. |

## Real-document accuracy (spec appendix A.4)

| Test | What it proves |
|---|---|
| T49 | KRAFT PDF → 90 candidates (66 main + 24 auxiliary), every row matching the `KRAFT_LINE_Catalog_2026-11-20.csv` fixture (codes, names, colours, bar and metre prices). Supplier stays empty because the PDF does not name one. |
| T50–T53 | KRAFT identity, page coverage, bar-length inference flagged, no fabricated values. |
| KOMPEN | Page-2 seed values exact; stated 6 m bar length read from the header; steel 60 EGP/kg with 5 m stock; screen-sash steel 17.66/m; door rows. |
| Accessories | Seed values exact; split cell "339.14 / 250.31" resolved as a per-1000 pack without discount; machine prices; image-only page flagged instead of guessed. |
| T54 | Price-only scenario reproduced exactly from imported data: 403,995.27 vs 244,001.75 → difference 159,993.52 (39.60 %). |
| T55 | Re-upload is idempotent; a later CSV price creates version 960 after 942.97; saved snapshots unchanged; undo restores the previous price. |
| T01 / glass | 195 m² @ 1500×2000 → 65 openings; raw glass 326.508 m² → EGP 212,230.20. |

## Done

See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md): slices 1–9 are complete.

## Quick setup (fast provisional pricing)

Verified with the three real price lists (`tests/quickSetup.real.test.ts`): after the quick setup plus a glass price
per m², a quick 100 m² estimate is complete and PROVISIONAL for KOMPEN and KRAFT LINE, sliding and casement, with
single glass or ready-made double glass. The list below is what replaces the approximations for exact results.

## What an owner must supply before estimates are complete

Reproduced with the three real price lists imported and approved (quick 100 m², KOMPEN sliding):

1. **Recipe values** (28 for sliding): deductions, overlaps, piece counts, hardware per leaf. Without them the result is
   INCOMPLETE. "Use suggested values as assumptions" gives a PROVISIONAL estimate.
2. **Item links** for components with several matching items: screws, glazing packers, screen spline,
   screen wheel, sliding lock length, strike, mesh roll width.
3. **Items that are in no price list:** glass price per m² (or a ready-made IGU price), IGU components (spacer, corner keys,
   desiccant, butyl, secondary sealant) unless ready-made glazing is chosen, and the screen-sash corner assembly link.
4. **Item data:** kg per metre for steel sold per kg, mesh roll width × length, and the unit of the screen spline
   (the list prices it per piece; the recipe counts metres).
5. **Cost settings:** saw kerf and end trim (for bar counts), labour, transport.

## Known limitations

- Seeded recipes are **DRAFT with empty values**. Real estimates are INCOMPLETE until the owner enters factory
  deductions per system (or PROVISIONAL with explicit project assumptions). This is intentional (no invented data).
- The installer is **not code-signed**, so SmartScreen warns on first run.
- No auto-update: install the newer Setup.exe over the old one. Backups are taken automatically.
- In the HTML beta, OCR is opt-in and downloads the engine once. Data is per browser profile.
- `mixed`/compound openings are not modelled yet (BLOCKED with a diagnostic).
- No AI extraction adapter (local parsing only). See DECISIONS D8.
