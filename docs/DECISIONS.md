# Architecture & design decisions

Each entry: decision — why — consequences.

### D1. One TypeScript code base for beta and desktop
React 19 + Vite. `vite build --mode beta` inlines everything (JS, CSS, fonts, images, SQLite WASM) into one
`index.html`; `--mode desktop` emits a normal multi-file build loaded by Electron.
**Why:** the HTML beta must open from `file://` with no install, and the desktop app must behave identically.
**Consequence:** the same database file moves between the two; features never diverge.

### D2. SQLite via sql.js (WASM) in the renderer, not a native module
The whole database lives in memory in the UI process. It is saved as bytes through a `StorageAdapter`:
IndexedDB in browsers, an atomic file write through IPC in Electron.
**Why:** no native compilation for Windows, identical DB format everywhere, `.winxbackup` is just the SQLite file.
**Consequence:** DB size is bounded by memory (comfortable for tens of thousands of rows). Saves are debounced and
flushed on hide/close. Desktop keeps `winx.sqlite.prev` as the last good copy.

### D3. Entities stored as JSON with indexed columns
Each table has a `data` JSON column plus the indexed columns used for filtering. Queries go through a column allowlist.
**Why:** a rich, evolving domain model without a migration for every new field. Integrity rules live in the services.
**Consequence:** migrations are needed only for new indexed columns or tables (`PRAGMA user_version`).

### D4. Decimal strings for money and quantities
`decimal.js` everywhere in the domain. Rounding happens only at defined points: money to 2 dp HALF_UP, quantities to 3 dp.
**Why:** supplier prices like 1062.40 × bar counts must reproduce exactly (spec §3 units rules, test T54).

### D5. Versioned prices; frozen estimates and quotes
A price change creates a new `PriceRecord` with `supersedesId` and an effective date. An estimate snapshot stores
the price records it used, and a quote stores its own document snapshot.
**Why:** historical quotes must not change when prices change (spec §4).

### D6. Honest gates instead of best-guess totals
The engine returns `BLOCKED` / `INCOMPLETE` / `PROVISIONAL` / `VERIFIED_ESTIMATE`. When any line lacks a price or
data, no selling price is computed: only a clearly labelled "known items only" figure is shown.
Comparisons never rank an incomplete alternative as cheapest.

### D7. Recipes as data, with a safe formula language
Manufacturing rules are JSON ASTs (`lit/var/param/op`) validated against an allowlist (node count, depth, known
names, derived-value cycles). The editor accepts infix text (`W - 2 * [frame_deduction]`) through a hand-written
parser. Templates ship with **every parameter empty**. Suggested values exist only as hints.
**Why:** each brand/system differs, the owner must be able to edit rules without code, and nothing may execute code.

### D8. Document import is local and deterministic; no AI adapter yet
PDF text uses pdf.js positioned text. A layout analyser finds header bands, column spans, multi-line names and split
cells, per page. Excel/CSV use ExcelJS. Images and text-less PDF pages use Tesseract OCR (Arabic + English).
Every candidate carries page/row evidence and flags. Approval is atomic and idempotent (sha256 of the file).
**Why:** the spec (§12.3) makes AI optional and requires consent before any data leaves the device. A local parser
already meets the accuracy targets on the three real price lists (tests T49–T55).
**Consequence:** an optional AI provider can be added later behind the same review UI. It is not implemented.

### D9. OCR delivery differs by build
Desktop bundles the Tesseract LSTM engine and `ara`/`eng` language data under `dist/ocr` (fully offline, ~32 MB).
The single-file beta cannot reasonably carry them. There, OCR is an explicit opt-in that downloads the engine once
from the tesseract.js CDN. Images are still recognised locally.

### D10. Electron hardening
`contextIsolation`, `sandbox`, no `nodeIntegration`. A private `app://winx/` protocol serves only files under `dist/`
(path-traversal checked). A strict CSP allows `'wasm-unsafe-eval'` only (needed for SQLite/OCR WASM). Navigation
and new windows are blocked. A narrow preload bridge exposes database, backup and file dialog calls, and IPC
arguments are validated. Single-instance lock.

### D11. Packaging
electron-builder: NSIS assisted installer (per-user, choose folder, desktop + Start-menu shortcuts, uninstall keeps
user data) and a portable exe that stores data in `WINX-Data` next to itself. Runtime `node_modules` are excluded
because Vite bundles everything. The app is not code-signed (no certificate available), so Windows SmartScreen will warn.

### D12. Branding
The original logo files in `Branding/` are used as-is. `scripts/make_brand_assets.py` only resamples them into
app sizes and the multi-size `build/icon.ico`. The Green-Teal palette (`src/brand/index.ts`) was sampled from the
logo: primary teal `#137a80`, wood accent `#a8612a`.

### D13. Seed data contains no prices
Seeding creates brands (KOMPEN and KRAFT LINE active; PREMIER, MANAZEL, WINTEK as placeholders), colour groups, the
AKSA supplier, one system per family per brand, and DRAFT recipes with empty parameters. All prices come from the
user's imports.

### D14. Supplier PDFs stay in the private repository
They are original reference files (the user asked to preserve them) and drive the real-document accuracy tests.
They are never bundled into a build (verified: no supplier price appears in `dist-beta/index.html`).

### D15. Quick setup for sales users
Sales staff need a price from an area and a system, without technical data. Rather than shipping defaults (which
would be invented data), the owner runs one explicit action that previews and then applies approximate values and
default item choices (`src/services/quickSetup.ts`, values in `src/domain/quickDefaults.ts`). It only fills gaps,
tags every approximation as `ESTIMATE_ASSUMPTION`, and keeps the gate at PROVISIONAL, which matches the AGENTS rule
that suggested values are applied only by an explicit owner action. Supporting engine rules: a project setting
`useSuggestedRecipeValues` lets empty recipe values fall back to the suggested hint; an opening with no glass item
chosen resolves the glass role like any other role (link or single tagged item); an item priced per piece but
counted in metres is costed with its piece length (`stockLengthMm`). No schema change: the new fields live in JSON
settings and in the material's `attrs`.

