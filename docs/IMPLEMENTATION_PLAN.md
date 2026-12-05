# Implementation plan

Follows the priority order agreed for this project and the spec's roadmap (§18).
Status: ✅ done · 🟡 partial · ⬜ not started. Details are in [PROGRESS.md](PROGRESS.md).

| # | Slice | Spec | Status |
|---|---|---|---|
| 1 | Architecture, repository foundation, WINX branding (logo, Green-Teal theme, icon) | §2, Phase 0 | ✅ |
| 2 | Arabic-first RTL interface, English toggle, simple/advanced mode, Arabic help | §13 | ✅ |
| 3 | Multi-brand database: brands, suppliers, systems, colours, materials, versioned prices, recipes, projects, estimates, quotes, audit | §3–§4, Phase 1 | ✅ |
| 4 | Catalog management UI: CRUD, archive, grid editing, Excel paste, bulk price with preview, price history, export | §13.1 | ✅ |
| 5 | Real import pipeline: PDF / Excel / CSV / OCR → staged review → atomic, idempotent approval and undo | §12, Phase 2A, App. A | ✅ |
| 6 | Estimation engine: quick and detailed modes, recipes DSL, BOM, cutting, glass/mesh, pricing, gates, comparison, quotes | §9–§11, Phase 2–3 | ✅ |
| 7 | HTML beta: single file, file:// in Chrome/Edge, IndexedDB, backup/restore and project migration | §2 | ✅ |
| 8 | Windows desktop: Electron, Setup.exe, portable, shortcuts, uninstall, backup before update, migrations, offline | Phase 7 | ✅ (unsigned) |
| 9 | CI: typecheck, unit + real-document tests, beta + desktop smoke tests, Windows artifacts | §17 | ✅ |

## Next slices (not yet built)

| Slice | Spec | Notes |
|---|---|---|
| Recipe values for each real system | §9, §19 | Needs the owner's factory deductions/overlaps. Until then estimates stay INCOMPLETE/PROVISIONAL by design. |
| Optional AI-assisted extraction adapter | §12.3 | Provider-agnostic, consent before any upload, same review UI. |
| Inventory, remnant stock, purchasing and actual costs | §11, Phase 6 | The cutting optimiser already accepts remnant stock input. |
| Opening designer for mixed/compound geometry | §5 | `mixed` is currently BLOCKED with a clear diagnostic. |
| Code signing and auto-update | Phase 7 | Needs a certificate and a release channel. |
| Technical catalogue import (deductions from manufacturer PDFs) | §12 "technical vs pricing" | Today these values are entered in the recipe editor. |
