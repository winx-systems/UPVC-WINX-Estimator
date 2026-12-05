# WINX Estimator Pro — وينكس للمقايسات

Arabic-first estimating, catalog and manufacturing-rules software for UPVC windows and doors,
built for WINX. One TypeScript code base produces:

| Build | What it is | Output |
|---|---|---|
| **HTML beta** | One self-contained `index.html`. Opens directly in Chrome or Edge — no install, works offline. | `dist-beta/index.html` |
| **Windows desktop** | Electron app: `Setup.exe` installer (shortcuts, uninstall) and a portable `.exe`. Fully offline, including OCR. | `release/*.exe` |

The authoritative requirements are in [`WINX_Estimator_Pro_Codex_Spec_V1.2.md`](WINX_Estimator_Pro_Codex_Spec_V1.2.md).

## What it does

- **Multi-brand catalog** — KOMPEN, KRAFT LINE, PREMIER, MANAZEL, WINTEK seeded as brands; any number of new
  brands, systems and suppliers can be added from the UI without code changes.
- **Smart import** of supplier price lists from **PDF, Excel, CSV and images (OCR)**, with a review screen:
  every row shows its source page, flags (unknown unit, unconfirmed bar length, ambiguous number, …) and
  nothing is activated until the owner approves. Re-uploading the same file is detected; approvals can be undone.
- **Catalog management** — spreadsheet-style editing, paste from Excel, bulk price changes with preview,
  archive, full price history (every change is a new dated version; old estimates and quotes never change).
- **Manufacturing rules (recipes)** — visual editor for each system's parameters and component formulas
  (safe formula language, no `eval`), with a live test on a sample opening.
- **Estimation engine** — quick (by total area) and detailed (opening schedule) modes; BOM, bar purchase
  counts and cutting plans, glass and mesh, hardware, labour, overhead, markup or margin, tax.
  Every result carries a gate: **BLOCKED / INCOMPLETE / PROVISIONAL / VERIFIED_ESTIMATE**. Unverified data is
  labelled as such and is never presented as an approved production cut list.
- **Brand comparison**, Excel exports, a printable **customer quote** (no internal costs shown),
  backups and restore, project export/import.

**The software never invents a supplier price or an engineering value.** Missing data is shown as missing.

## Quick start (development)

Requires Node.js 22.

```bash
npm ci
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run typecheck
```

### Building

```bash
npm run build:beta
```

produces `dist-beta/index.html` (send this single file to users of the beta).

```bash
npm run dist:win
```

produces `release/WINX-Estimator-Pro-Setup-<version>.exe` and `release/WINX-Estimator-Pro-Portable-<version>.exe`
(run on Windows; on Linux the NSIS step needs Wine). The **Windows build** GitHub Actions workflow builds both
on every push and attaches them as artifacts.

### Smoke tests

```bash
npm run build && node scripts/smoke-beta.mjs
```

```bash
node scripts/smoke-desktop.mjs path/to/sample-image.png
```

Both use Playwright (installed separately, not a project dependency). On Linux the desktop test needs `xvfb-run`.

## Repository layout

```
src/domain/     pure calculation engine: money, DSL + parser, recipes, cutting, quick mode, pricing
src/importer/   document extraction (pdf.js, ExcelJS, CSV, Tesseract OCR) and row interpretation
src/data/       SQLite (sql.js) database, migrations, storage adapters, seed data, backup/archive
src/services/   application use-cases: imports, catalog, estimates, exports
src/ui/         React UI (Arabic RTL), pages under src/ui/pages
src/brand/      WINX logo assets (generated from Branding/ by resampling only) and colour tokens
electron/       desktop main process and preload bridge
scripts/        build and smoke-test scripts, brand-asset generator
tests/          vitest suites, including real-document tests against the supplier PDFs
Branding/       original WINX logo files — never modified
UPVC Pannels & accessories Price List/   original supplier PDFs — reference only, never modified
```

## Documentation

- [AGENTS.md](AGENTS.md) — rules for anyone (human or AI) changing this code
- [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) · [docs/PROGRESS.md](docs/PROGRESS.md) · [CHANGELOG.md](CHANGELOG.md)
- [docs/DECISIONS.md](docs/DECISIONS.md) · [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md)
- [docs/USER_GUIDE_AR.md](docs/USER_GUIDE_AR.md) — دليل المستخدم بالعربي
- [docs/WINDOWS_INSTALLATION.md](docs/WINDOWS_INSTALLATION.md)

## Privacy

All data stays on the user's device. The app makes no network requests, with one exception the owner must switch
on: in the HTML beta, optional OCR downloads the OCR engine once. Images are still read on the device and never uploaded.
The repository is private. Supplier documents and branding are kept as reference files. Databases, backups and project
files are git-ignored.
