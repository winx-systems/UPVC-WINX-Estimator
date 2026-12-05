# Changelog

All notable changes. Versions follow semantic versioning.

## [0.1.0] — 2026-12-05 — first beta

### Added
- **Estimation engine** (`src/domain`): decimal money; quick-by-area and detailed modes; a safe recipe DSL with
  validation and an infix formula parser; recipe templates (sliding, casement, fixed, tilt-turn, door, banda, folding)
  with empty parameters; 1D bar cutting with kerf/trim/remnants; mesh roll packing; raw vs ready-made glazing;
  supplier discount eligibility; markup or margin; tax; gates BLOCKED/INCOMPLETE/PROVISIONAL/VERIFIED_ESTIMATE.
- **Importer** (`src/importer`): positioned-text PDF table analysis (per-page columns, multi-line names, split cells,
  serial pairing, footer detection), Excel/CSV mapping, Tesseract OCR adapter, brand/supplier/date/currency detection
  with evidence, and row flags for anything uncertain.
- **Data layer**: SQLite (sql.js) with migrations, magic/version checks, an atomic adapter per platform (IndexedDB /
  Electron file), seed data with no prices, backups, restore and project archives.
- **Services**: staged import review, atomic + idempotent approval, undo; catalog CRUD, bulk price, Excel paste, brand
  readiness; projects, estimate snapshots, system comparison, price-only scenario, quotes; XLSX/CSV exports.
- **UI**: Arabic-first RTL React app with WINX branding. Pages: dashboard, projects, project editor (openings with
  visual preview, costs, rule values, results/BOM/cut plans/assumptions, snapshots), catalog, import review with
  source-page preview, brands/systems/suppliers, recipe editor with live test, comparison, settings/backup,
  printable quote, help.
- **HTML beta**: a single `index.html` that runs from `file://` in Chrome/Edge.
- **Windows desktop**: Electron with a hardened app:// protocol and CSP, atomic DB writes, file backups, backup before
  update, bundled offline OCR, NSIS Setup.exe and a portable exe with the WINX icon.
- **CI**: typecheck, unit and real-document tests, beta and desktop smoke tests, Windows build artifacts.
- **Docs**: README, AGENTS, implementation plan, progress, decisions, assumptions, Arabic user guide, Windows install guide.

### Fixed during development
- The engine reported an exception instead of a BLOCKED result for a quick project with an empty area or blank shares.
