# WINX Estimator Pro
## Product Requirements, Technical Architecture & Codex Implementation Specification

**Version:** 1.2 | **Status:** Implementation specification, not a certified manufacturing manual  
**Target:** Windows-first, local/offline UPVC estimating and manufacturing management software  
**Business locale:** Egypt | **Default currency:** EGP | **UI:** Arabic RTL + English LTR  
**Audience:** Codex, software developers, business owner, factory estimator and technical reviewer

**Revision 1.1 — Owner requirements (mandatory):** Ease of use for a non-technical business owner, full catalog maintenance without programming, and smart document onboarding for new brands are first-release acceptance requirements. The owner must be able to upload a Craft Line datasheet/price list and supporting files, populate a reviewable catalog automatically, add missing data manually, and estimate with that brand as soon as the necessary prices and recipes are available. Sections 12 and 13 define the detailed workflows; Section 18 prioritizes them before advanced factory features. Preserve all original requirements unless this revision explicitly changes their delivery priority.

---

## 0. Instructions to Codex — read before writing code

You are the lead software engineer responsible for implementing WINX Estimator Pro. Build a real, maintainable, tested application, not a mockup or a single HTML calculator. Read this entire file first and keep it as the project source of truth. The business requirements below are written in Arabic with English technical identifiers to avoid ambiguity.

### Execution contract

1. Inspect the repository, existing files, package managers, Git status, environment and available tools before modifying anything. If empty, initialize the architecture described below. If a prototype already exists, inspect it and reuse only verified behavior; do not blindly migrate its calculations.
2. Create `docs/IMPLEMENTATION_PLAN.md`, `docs/DECISIONS.md`, `docs/ASSUMPTIONS.md` and `docs/PROGRESS.md`. Record a phased implementation plan, architecture decisions, limitations and current test results. Maintain them as implementation progresses.
3. Implement the phases in order. Each phase must be a working vertical slice with real persistence and tests before marking it complete. Do not stop after generating scaffolding, screenshots, or a design proposal. If the current session cannot complete everything, leave the repository in a runnable state with precise next tasks and blockers.
4. Preserve existing custom components, public props, interfaces and behavior unless a breaking change is explicitly authorized. Do not use compound component access such as `Table.TableHead` or `Component.SubComponent`; import named standalone components. Keep full updated source files, not fragments. Do not rewrite unrelated modules.
5. Never invent manufacturer cutting deductions, official codes, reinforcement weights, hardware limits, glass sizes, or supplier prices. Missing data must be visible and must block certified calculations. A provisional estimator may use explicit, editable assumptions, but label them and never present them as verified.
6. All money and material quantities must be calculated deterministically in the backend domain engine. AI is optional for document extraction only, not the pricing or manufacturing authority. Do not use an LLM to execute formulas, generate production dimensions, or approve compatibility.
7. No hidden external calls, hard-coded API secrets, fabricated test results or fake working buttons. Do not enable telemetry by default. Do not commit supplier documents, private project data, credentials or production databases to Git.
8. Report actual commands run, tests passed/failed, changed files, remaining limitations and how to run the application. Do not claim a build or test succeeded unless it actually ran successfully.
9. Treat usability and self-service catalog onboarding as release blockers, not polish. The owner must never need to edit source code, SQL, JSON, configuration files or formulas in code to perform ordinary catalog maintenance, add a rectangular profile system, or update prices. Provide guided, validated visual editors; advanced technical review stays distinct from everyday pricing.
10. Implement a functioning document importer and catalog onboarding in the first usable release. Automatic extraction fills draft records; explicit review activates eligible catalog/pricing data. Real Craft Line estimating is conditional on actual manufacturer data and compatible recipes, never on fabricated defaults. Do not represent a brand with prices alone as fully ready.

### Definition of done for every phase

- Real working functionality; validation, loading, empty and error states.
- DB migrations and typed API contracts where relevant.
- Unit/integration tests covering important edge cases; UI smoke tests for workflows.
- No known silent data loss, no invalid quantity/price silently treated as zero.
- Arabic RTL and English LTR supported in affected screens.
- `docs/PROGRESS.md` reflects completed work, evidence and unresolved issues.

---

## 1. Vision and scope — الرؤية

برنامج مملوك للشركة لتسعير وحصر شبابيك وأبواب UPVC لجميع الموردين والأنظمة، من مرحلة عرض السعر التقديري حتى حصر التصنيع والشراء ومقارنة التكلفة الفعلية. المطلوب مرجعية دائمة للأسعار وقواعد التصنيع، وليس مجرد معادلة سعر متر ثابتة.

### Business outcomes

- تسعير مشروع من إجمالي المساحة ومتوسط المقاسات قبل استلام جدول الفتحات.
- تسعير تفصيلي من جدول مقاسات وكميات وتصميمات مختلفة داخل نفس المشروع.
- حساب القطاعات والأعواد والحديد والزجاج والسلك والإكسسوارات والمواد الاستهلاكية والتكاليف غير المباشرة.
- مقارنة القطاعات المختلفة لنفس التصميم دون إعادة إدخال المقاسات، مع التحقق من توافق كل بديل فنيا.
- تقليل الهالك عن طريق تجميع القصات وتحسين توزيعها على الأعواد ومخزون البواقي.
- إصدار عرض سعر للعميل، مقايسة داخلية، حصر شراء وقائمة قص منفصلة.
- حفظ نسخ الأسعار والمقايسات القديمة وتاريخ الموردين والمشروعات.
- إمكانية إضافة قطاعات وأنواع زجاج وسلك وإكسسوارات ووصفات تصنيع جديدة من داخل البرنامج.
- إدارة قاعدة البيانات بالكامل من شاشة بسيطة: إضافة وتعديل ونسخ وتعطيل الأصناف، تعديل جماعي للأسعار، تحديث ملفات الموردين، ومعاينة الأثر قبل الحفظ.
- إضافة قطاع جديد عبر مساعد ذكي يستخرج البيانات من ملف واحد أو عدة ملفات ويجهز المسودات تلقائيا، ويوضح البيانات الناقصة ويقود المستخدم لإكمالها دون تدخل مبرمج.
- أول تجربة عملية بعد كومبن: استيراد ملفات كرافت لاين الحقيقية، ثم إعادة تسعير مشروع 195 م² بنفس المواصفات باستخدام قواعد كرافت المعتمدة أو افتراضات صريحة للتسعير المبدئي.

### Non-goals for initial release

Not a structural engineering certification tool, automated factory CNC controller, full accounting/ERP, cloud multi-tenant SaaS, or arbitrary CAD system. Complex curved/arched geometries, structural facade design and machine integrations are later extensions, not implied by an ordinary rectangular designer. The first release must not claim every brand/system is supported merely because its name exists in the database.

---

## 2. Recommended architecture

Use a modular monolith, with clear boundaries. This is a design decision for v1, not an unchangeable user requirement. If the existing repository makes another equivalent choice clearly better, document the tradeoff before implementing it.

| Layer | Technology / requirement |
|---|---|
| Desktop shell | Electron, Windows-first installer, local application |
| UI | React + TypeScript + Vite, named components, Arabic/English i18n, SVG designer |
| Backend | Python + FastAPI, Pydantic validation, domain service layer independent of HTTP |
| Persistence | SQLite + SQLAlchemy + Alembic migrations |
| Cutting optimizer | Deterministic heuristic first; optional OR-Tools bounded solver with fallback |
| Document import | Local PDF text extraction (e.g. pypdf or PyMuPDF after license review), spreadsheet parser (openpyxl), optional OCR and AI adapter |
| Reports | XLSX via openpyxl, PDF via tested Arabic-capable renderer (e.g. controlled Chromium print), CSV as optional interchange |
| Testing | pytest, frontend unit tests, Playwright or Electron smoke tests |
| Distribution | Electron packaging + bundled Python backend executable/compatible runtime; offline operation after install |

Pin compatible versions and lock dependencies; verify licenses and deployment requirements rather than assuming library versions. For packaged app: no requirement for the customer to install Node or Python manually. Development mode may require both. An optional browser-only local dev mode is acceptable.

### Repository layout (adapt if a sound existing layout exists)

```text
winx-estimator/
  README.md
  AGENTS.md
  docs/
    SPEC.md
    IMPLEMENTATION_PLAN.md
    DECISIONS.md
    ASSUMPTIONS.md
    PROGRESS.md
    DATA_IMPORT_GUIDE.md
    MANUFACTURING_RULES_GUIDE.md
  apps/
    desktop/                  # Electron main/preload, installer
    web/                      # React/TS, screens, SVG, i18n
  backend/
    app/
      api/                    # routes, DTOs, error mapping
      domain/                 # entities, formulas, quantities, validations
      services/               # estimation, imports, inventory, quotes
      repositories/           # persistence interfaces/adapters
      db/                     # ORM models and migration config
      optimization/           # cutting solver + deterministic fallback
      reports/                # PDF/XLSX export
      integrations/           # optional AI/document adapters
    migrations/
    tests/
    pyproject.toml
  fixtures/                   # synthetic test data; non-sensitive
  scripts/                    # bootstrap, dev, build, backup, smoke test
  .gitignore
```

### Runtime and security

- Electron `contextIsolation: true`, `nodeIntegration: false`; sandbox renderer where compatible; limited typed preload IPC only. No arbitrary filesystem/command execution from web content. No remote content in privileged renderer. Apply CSP and safe external link handling.
- Backend binds only `127.0.0.1` on an available port, not the LAN. Use a per-launch secret token with restricted API origins and require authorization on endpoints. Keep token in memory and expose only permitted operations. For development, configure explicit dev origin and clearly separate dev-only settings.
- Electron launches and monitors backend, waits on authenticated readiness, closes child on shutdown, reports failures clearly. Do not leave orphan backend processes. Do not expose local DB via arbitrary file paths.
- Store application data under OS user data directory (not installation dir). Store attachments under controlled app data directories with safe file names, hashes and metadata. Prevent path traversal. Validate import size/type, cap processing, avoid running macros, embedded scripts or instructions contained in supplier documents.
- Optional AI extraction requires opt-in, explicit provider configuration, secure key storage, and disclosure that a file or extracted text may be sent externally. Offline workflows must remain fully usable.
- Backup SQLite safely using backup API or coordinated snapshots, with attachments and versioned manifest; verify backups and restore into a staging area before replacing live data. No automatic destructive restore. Maintain migration backups. Support export to a user-selected path.
- No login is necessary for single-user local MVP unless required; add multi-user roles only with a dedicated security model. Audit local edits regardless.

---

## 3. Domain model — how we support every brand

Do not create `if brand == 'Kompen'` branches throughout the code. A brand can have multiple profile systems and series. Store material definitions, compatibility and manufacturing recipes as versioned data. Use a shared deterministic engine with extensible, validated rules. New ordinary rectangular systems should be added by data/configuration; genuinely novel geometry may require a new engine operation and tests, not uncontrolled arbitrary code.

### Brand records initially required

| Brand | Arabic label | Initial state |
|---|---|---|
| Kompen | كومبن | Supplier price list available; manufacturing rules pending approval |
| Craft Line | كرافت لاين | KRAFT LINE per actual supplier PDF; price list available; technical series/recipes to verify |
| Premier | بريميير | Placeholder; data pending |
| Manazel | منازل | Placeholder; data pending |
| Wintek | وينتك | Placeholder; data pending |

All other brands can be added through UI. A placeholder is not an available pricing alternative until an adequate recipe and catalog are configured. Suppliers and brands are independent: one supplier may supply multiple brands and one brand may have multiple suppliers.

### Units and numerical rules

- All geometry internal in millimeters (mm), quantity counts integer, area in m² derived from mm² / 1,000,000, length in m derived from mm / 1,000, mass in kg.
- UI permits mm/cm/m; convert at boundary, label units explicitly. Never infer ambiguous units from values.
- Monetary values use Python `Decimal` and DB fixed-point integer minor units or canonical decimal strings; SQLite floating-point storage is not authoritative for money. Preserve sufficient unit-price precision, round money per documented line policy (default 2 decimals, half-up) and use consistent aggregation. API decimal values are serialized as strings.
- Quantity precision by unit; round up purchase units (bars, rolls, cartons, packs) independently of measured consumption. No fractional purchase bars. Never use a generic `price * total_length` for full-bar purchasing unless that supplier sells by linear meter.
- Track net quantity, cut quantity, waste, reusable leftover, purchase quantity, chargeable quantity and cost independently. A zero price can be valid only when explicitly approved; missing price is null, never zero.
- Store currency, tax-inclusive/exclusive, price effective date, supplier, discount eligibility and package unit conversions. Do not hardcode a VAT rate; configurable per project/line as appropriate, with actual business tax treatment reviewed by owner.

---

## 4. Data model / SQLite schema

Use stable IDs, foreign keys, constraints, explicit timestamps and immutable version rows where stated. Provide CRUD UI with safe archive rather than destructive delete for referenced records. The following is the minimum logical schema; exact names can evolve with migration and documentation.

| Entity/table | Key fields and responsibilities |
|---|---|
| `brands` | id, name_ar, name_en, active, notes |
| `profile_systems` | brand_id, name, series, frame depth, chamber count if verified, system family, verification status |
| `materials` | stable internal SKU, supplier/manufacturer code nullable, bilingual name, category, base unit, purchase unit, package size, active |
| `profile_variants` | material_id, system_id, role (frame/sash/bead/interlock/track/etc.), color/finish, stock length mm, technical drawing attachment, dimension metadata |
| `reinforcement_variants` | material_id, shape, thickness mm, kg_per_m nullable, stock length, compatible profile variant(s) |
| `glass_products` | material_id, appearance/type, thickness, treatment, density or certified mass if known, sheet dimensions if available, supplier |
| `glass_assemblies` | name, ordered panes (external to internal), gaps/spacers, gas, assembly mode raw or ready-made, compatibility metadata |
| `glass_assembly_panes` | assembly_id, sequence, glass_product_id; gap records separate or validated ordered JSON |
| `screen_systems` | name, type, compatible installation modes, mesh material, hardware and recipe reference |
| `hardware_items` | material_id, hardware family, compatible systems/openings, capacity, dimensional range, capacity basis, supplier, constraints |
| `suppliers` | contact, terms, currencies, default discount settings |
| `price_lists` | supplier_id, document_id, effective_at, import_batch_id, status, revision |
| `price_list_items` | price_list_id, material_id, price, currency, sale unit, package conversion, discount eligible, tax basis, source location |
| `compatibility_rules` | versions, referenced system/variant/hardware/glazing/screen, constraints, severity, evidence |
| `manufacturing_recipes` | stable recipe identity, system, opening/configuration family, version, status, effective date, source evidence, author/reviewer |
| `recipe_components` | recipe_version_id, material role or variant ID, count formula, length/area/mass formula, cut angle, condition, scope, pricing basis, unit, evidence |
| `documents` | controlled path, original filename, SHA-256, type, date, supplier, metadata |
| `import_batches`, `import_rows` | raw extracted fields, normalized candidate, page/row, mapping, conflicts, approval state, before/after |
| `customers` | name, optional contact/address, notes |
| `projects` | project number, customer, name, site, status, currency, dates, notes |
| `project_revisions` | project_id, revision number, mode, original area request, settings snapshot, date, parent revision |
| `opening_types` | stable opening type/template definitions and geometry capabilities |
| `opening_lines` | revision_id, code, label/location, outer width/height mm, count, profile system/color, geometry spec, glass/screen/hardware references |
| `estimates` | revision_id, input hash, engine version, recipe and price snapshot IDs, mode, status, totals, diagnostics, timestamp |
| `estimate_lines` | material identity and source snapshot, opening references, net/cut/purchase quantities, waste, unit prices, discounts, cost, basis |
| `cut_plans`, `cut_bars`, `cut_pieces` | estimate id, material variant, source stock, stock length, kerf, trim, assigned cut lengths/angles, remnants, labels |
| `inventory_lots`, `stock_movements` | variant, batch, location, length/quantity, acquisition cost, reservations, receipt/issue/return/adjustment audit |
| `quotes`, `quote_lines` | immutable issue snapshot, quote number/version, validity, tax, selling prices, options, terms, customer-visible line details |
| `purchase_orders`, `purchase_lines` | supplier, estimate snapshot, required/ordered/received qty, unit, order state |
| `actual_cost_entries` | project, category, quantity, cost, reference, date |
| `settings`, `audit_events` | business identity, defaults, currency/rounding, language, backup config; before/after records for critical edits |

### Material roles and categories

Frame (2/3/4 track or other), sash (window/door, small/large), mullion/transom (سقاس), meeting/interlock (طبة وسكينة or system-specific), glazing bead (باكتة), screen frame/sash, screen mullion, aluminum rail/track, coupler, extension, trims/برور, reinforcement, gasket, brush seal, glass pane, spacer, sealant, desiccant, gas, hardware, fly screen mesh, consumables, installation materials, panel/infill and custom extras.

A material role is not the same as a physical SKU. Multiple roles may use one SKU; one role may map to variants by system, finish, dimensions, thickness or compatibility. A recipe must select an unambiguous physical material or emit a missing/ambiguous mapping diagnostic.

### Versioning and status

`DRAFT`, `ESTIMATE_ONLY`, `VERIFIED`, `RETIRED` for technical data/recipes. `PENDING_REVIEW`, `APPROVED`, `ARCHIVED` for prices. `DRAFT`, `PROVISIONAL`, `READY_FOR_REVIEW`, `APPROVED`, `ISSUED` for estimates/quotes as appropriate. A VERIFIED recipe requires documented source, reviewer and passing fixtures. A price approval is not manufacturing approval. An issued quote is immutable; changes create revision. Repricing creates a new estimate/revision, never mutates the old price snapshot.

---

## 5. Opening Designer — أنواع الشبابيك والأبواب

### Required catalog of configurations

| Family | Variants / details |
|---|---|
| Fixed (ثابت) | single or multiple fixed panes |
| Sliding (جرار) | 2, 3, 4 leaves; 2/3/more tracks when supported; active/fixed leaves, overlaps, direction |
| Casement (مفصلي) | single/double, inward/outward, left/right, master/passive leaf |
| Tilt (قلب) | bottom-hinged inward tilt; actual permitted angle/hardware per system |
| Tilt & Turn (مفصلي قلب) | one leaf with both modes; customer described approximate 45° tilt, not a universal hardware limit |
| Doors (أبواب) | hinged single/double, sliding, balcony; thresholds, lock/cylinder, handles and panels |
| Folding (فولدنج) | leaf count, opening direction and track; only enabled where recipe exists |
| Mixed | fixed + casement, fixed + sliding, top/bottom fixed lights, side lights, custom rectangular partitions |
| Banda (بندة) | nested/extra glazed opening and fixed mesh arrangement, discussed below |

### Geometry representation

Use a typed, versioned tree, e.g. `Frame -> Split | OpeningPanel`; `Split` orientation vertical/horizontal, explicit child sizes or ratios, mullion/transom definition; `OpeningPanel` contains fixed infill or leaf group; sliding groups contain track and leaf layout; nested assembly for Banda. Each panel/leaf can override glass, hardware, screen placement where allowed. Do not model all windows as equally divided by default when custom geometry is specified.

- SVG preview generated from geometry; dimensions, labels, opening direction, active/inactive leaves, glass appearance, mesh overlay and orientation (inside/outside view clearly labeled).
- Edit width, height, count, type, frame, color, system, splits, proportions, glass assignment, screen type and location, hardware grade, reinforcement option, mounting details and installation extras.
- Check split sums, minimum/maximum dimensions, positive glass sizes, overlap and compatibility. Drawn visual sizes must not be confused with production cut sizes. For rectangular layouts, distinguish outer-frame size, clear opening, sash overall size, glazing rebate and cut size.
- Templates allow fast entry; custom designer supports user-controlled splits and overrides. Unsupported composition is visually configurable but not manufacturable until its recipe exists. No silent fallback to nearest template.
- Table import from XLSX/CSV: code, width, height, units, qty, optional system/type/glass/screen/color; mapping and preview first. Validate duplicate codes, missing fields and bad numbers. Add rows, clone line, duplicate with quantity, bulk edit, filter by type, group by floor/location.

### Banda — البندة

User description: in some hinged windows/doors an additional glass leaf is made over/in the assembly with fixed mesh behind it. The smaller glass leaf can open for ventilation through the mesh, and the main large leaf can open fully for balcony access. Model this as a nested glazed assembly with a separate fixed screen, not just a screen surcharge. Account for additional frame/sash/mullion profiles, glass, beads, reinforcement, hinges/locks, mesh and fasteners without double-counting shared components. Exact physical arrangement, nesting dimensions, hinge directions, deductions and hardware must be confirmed with factory drawings/photo and sample measurement. Keep a named draft template and disable approved production output until verified.

---

## 6. Glass and infill catalog

Glass is a separate material catalog, reusable across brands. Initial appearance options: شفاف (clear), أبيض (white, supplier-specific meaning to confirm), مصنفر (frosted), عاكس أخضر, عاكس أزرق, عاكس أسود, plus bronze, gray, Low-E, decorative and custom. Treat optical appearance/color, treatment (annealed, tempered/سيكوريت, laminated), coating and thickness as distinct attributes; do not equate reflective color with safety glass. Allow supplier-specific aliases and different prices for each thickness, treatment and finish.

### Glazing composition and pricing modes

- Single, double (IGU) and triple glazing; ordered panes outside-to-inside, independent types/thicknesses, ordered gaps/spacer widths, optional gas and assembly details. Example: 6 mm reflective green + 12 mm gap + 4 mm clear = 22 mm nominal, not a recommendation or compatibility guarantee.
- Mode A: buy raw panes + assemble IGU. Price each pane's cut area (or allocated full sheet), waste, spacer perimeter, desiccant, primary and secondary sealant, gas if applicable, corner keys/connectors, and assembly labor. Use recipe dimensions for spacer cut/perimeter; raw pane glass cut area is not outer frame area. Distinguish materials and labor in reports.
- Mode B: buy ready-made IGU by supplied unit price per m² or piece. Do not multiply its price by pane count, and do not separately add raw glass/spacer/sealant unless explicitly outside supplier scope.
- Glazing bead selection and compatible thickness range from system rules. Consider glass weight on each leaf separately. Illustrative ordinary soda-lime glass estimate 2.5 kg/m²/mm only when assumption is labeled and suitable; prefer verified supplier mass/density, especially for laminates, special panes and finished assemblies. Include sash/steel/hardware mass when comparing total leaf weight with capacity. No structural or safety approval by formula alone.
- Independent glass waste per material, optional full-sheet nesting phase (2D) with dimensions, orientation constraints and supplier sheet sizes. Until implemented/verified, state area-based glass waste, not optimized sheet layout.
- Include opaque panels and non-glass infills for doors as extensible material types.

---

## 7. Mosquito screens — السلك

| Type | Components and costing |
|---|---|
| None (بدون سلك) | no mesh materials |
| Fixed (ثابت) | frame or retainers, mesh, spline, corners, clips, fasteners |
| Sliding (جرار متحرك) | sash/profile, compatible track, wheels, brush/spline, corners, handles/stops, mesh; frame reinforcement when specified |
| Hinged (مفصلي) | screen leaf, hinges, catches/magnet, mesh, spline and frame if needed |
| Pleated (بليسيه / منطبق) | perimeter profiles/rails, pleated mesh, cords, magnets, wheels/caps/corners/connectors as appropriate; weight- or length-based aluminum pricing when relevant |
| Banda (بندة) | nested glass + fixed mesh, separate recipe as Section 5 |

- Mesh catalog includes fiberglass, aluminum or other available materials, color, grade, roll width/length, purchase unit, price and supplier.
- Allow screen to cover chosen opening or full opening, not necessarily one half. Sliding screen count and travel/track depend on system; pleated type may be single/double direction and supported width/height. Verify compatibility, installation side and required clearances; never assume every screen fits every window.
- Calculate mesh cut dimensions with explicit margins, and purchase rolls based on usable roll width/length and cut pattern. Area-only roll count can undercount if individual cuts do not fit; report infeasible cuts and use deterministic strip/roll packing or explicitly labeled provisional waste.
- Pleated screen may be purchased as complete assembly by m² or built from parts. Do not charge both modes for the same scope.

---

## 8. Hardware, reinforcement and consumables

Hardware selection depends on system, opening family, leaf dimensions, total leaf weight, direction and lock requirements. Capacity basis must be explicit (per roller, pair, set, or entire leaf; per hinge set). Do not extrapolate or multiply load ratings without manufacturer confirmation.

- Sliding: rollers (single/double as appropriate), locks/سبلونات, handles, strikes/سكاك, interlock, brush, guide/stops, anti-lift if required.
- Casement: hinges, espagnolettes, handles, strikes, master/passive flush bolts, gasket, restrictor as needed.
- Tilt: hinge and tilt restrictor/stay appropriate to system.
- Tilt & Turn: complete verified hardware kit or individual BOM (scissor/stay, corner drives, hinges, locks, strikes, handle, passive-leaf hardware when applicable). Prevent kit + duplicate constituent charging.
- Door: hinges, cylinder, lock, handles, threshold, reinforcement, seals, closer optional.
- Folding: verified track kit, carriers, hinges, guides and locking hardware.
- Reinforcement: compatible shape, length deductions, thickness, kg/m, stock length; pricing by kg/m/bar as supplier sells. Use actual calculated cuts and purchase basis. No guessing section mass from thickness only. A special screen steel per-meter product must not be priced as generic kg if supplied by meter.
- Gaskets/كاوتش: avoid double-counting when already built into purchased profile. Brush seal track lengths/strand count according to recipe. Hardware finish, grade (economy/standard/premium), supplier alternative and quantity factors.
- Installation materials: anchors/screws, glass packers, drainage caps, screw caps, silicone, foam, fixing brackets, sealants, consumables, packaging; quantities by opening, perimeter, spacing or project allowance. All assumptions editable and traceable. Tools are not consumed per job unless an explicit allocation is configured.

---

## 9. Manufacturing rules engine — deterministic, safe and auditable

### Rule system requirements

Implement an allowlisted expression AST or typed formula DSL. No Python `eval`, JavaScript `eval`, dynamic arbitrary scripts, shell or filesystem/network operations in user-authored recipes. Validate syntax, types, units, scope and allowed variables before saving. Limit expression complexity and reject division by zero, invalid dimension, negative counts and recursive references/cycles. Use a typed context and topological evaluation for derived variables.

Suggested operators: decimal/integer literal, variable, add/sub/mul/div, min/max, ceil/floor, comparison, boolean condition and lookup of approved parameter. Derived variables: `W`, `H`, `leaf_width`, `leaf_height`, `panel_width`, `panel_height`, `leaf_count`, `track_count`, `glass_total_thickness`, `glass_weight`, `opening_count`, `color`, plus named approved deductions. Explicit component scopes: per opening, per panel, per leaf, per edge, per project.

Illustrative rule structure, deliberately without approved numbers:

```json
{
  "recipe_key": "kompen.sliding.two_leaf.three_track",
  "version": 1,
  "status": "ESTIMATE_ONLY",
  "variables": {
    "frame_cut_allowance_mm": {"value": null, "unit": "mm", "evidence": null}
  },
  "components": [
    {
      "role": "frame_three_track",
      "scope": "opening",
      "count": {"literal": 2},
      "length_mm": {"op": "add", "args": [{"var": "W"}, {"var": "frame_cut_allowance_mm"}]},
      "cut_angle": "MITER_45",
      "condition": {"literal": true},
      "source": null
    }
  ]
}
```

This example demonstrates structure only: the actual frame allowance, cut convention, angles, and full recipe must be supplied/verified. The `null` parameter blocks calculation of that component unless an explicit estimate-only override is provided.

### Calculation pipeline

1. Validate project inputs and geometry; resolve exact profile system, variant, color and recipes by revision/effective date.
2. Resolve glass, screen and hardware recipes and compatibility; expand tree in defined scopes, deduplicate shared components and kit contents.
3. Evaluate cut dimensions (incl. weld allowance, end treatment, overlap and deductions) with rule provenance. Every result carries opening code, piece role, dimensions, cut angle, material, rule version, and units.
4. Calculate reinforcement, glass, mesh, hardware and consumables. Produce diagnostics for missing/ambiguous data, impossible dimensions, capacity or compatibility violations.
5. Aggregate exact material variants and optimize compatible stock groups; add purchase units and remnant handling.
6. Resolve immutable price snapshots, apply discounts/tax basis, calculate cost, overhead, margin and quote prices; expose each line.
7. Persist estimate inputs/outputs, formula trace, engine version, warnings and status. Exports must be based on stored snapshot rather than recomputing with latest catalog.

### Approval gates

- `PROVISIONAL`: allows user-entered assumptions for missing rules, price/quantity basis and waste. Clearly visible assumption table and exclusions on output. Missing cost remains unresolved; show known subtotal + missing items, never label incomplete subtotal as complete. No approved cut list or purchase release from estimate-only rules.
- `VERIFIED_ESTIMATE`: approved technical recipe and prices for all required lines; geometry and compatibility checks pass; still requires business review.
- `PRODUCTION_READY`: verified inputs, actual dimensions, documented capacity checks, reviewed cut plan and explicit authorized approval. Never automatically classify area-only estimates as production-ready. No bypass for unresolved critical technical constraints. Safety compliance remains responsibility of qualified manufacturer/engineer.

A visual rules editor should support selecting roles, formula variables, conditions, source references and test cases. Initially an admin validated JSON editor is acceptable if UI explains status and provides preview/dry run. Preserve old rule versions and reference them from prior estimates.

---

## 10. Estimation modes and pricing

### A. Quick estimate by total area — تسعير بالمساحة

Inputs: requested m², average width/height, template, brand/system, color, screen, glass, hardware level, discounts, waste basis, optional mix of multiple templates and percentages. Compute theoretical count = area / average opening area. For physical bar/pack estimates show a configurable rounding policy (default ceiling for homogeneous quote allowance), requested vs modeled area and variance. Do not silently round to a different billable project area. For unit count pricing and requested area pricing show separately and explicitly label denominator. A multi-template mix must sum to 100% or show validation error.

No actual production cuts. Export as preliminary estimate, show modeled units and assumptions. Give range/scenarios only when grounded in explicit low/high inputs; never promise 90% accuracy without validation against real orders.

### B. Detailed estimate by schedule

Multiple opening types and sizes, each with integer qty, project lines. Compute exact gross project area from outer dimensions, without deducting profiles from the selling-area denominator unless business policy explicitly says otherwise. Glass net area calculated separately from verified glass dimensions. Aggregate across whole project to reduce waste; don't optimize each opening independently by default.

### Costs, discounts, markup and margin

- Direct material cost: profile, reinforcement, glass, glazing assembly materials, screens, hardware, consumables. Distinguish actual purchase outlay versus allocated consumption, stock used and remnant value. Default show both when stock data exists; do not count reusable leftover twice or treat it as immediate cash recovery.
- Labor: fabrication, glazing assembly, installation, optional survey/dismantle; configurable per m²/opening/hour/fixed amount. Separate from direct materials.
- Transport, overhead, subcontract, contingency, packaging, custom item lines, tax: clear bases and no double count.
- Supplier discount per material or group and eligible only; source no-discount flags must be honored. Tax-exclusive/inclusive source handling explicit. If inclusive tax and known rate, normalize correctly; unresolved tax basis flagged. Apply documented line discount/tax order.
- `base_cost = direct_materials + labor + transport + overhead + other_costs` (sum according to defined categories).
- `cost_with_contingency = base_cost + contingency_amount` (explicit contingency base).
- Markup mode: `selling_net = cost_with_contingency * (1 + markup_rate)`.
- Gross margin mode: `selling_net = cost_with_contingency / (1 - margin_rate)`; reject margin >= 100% and disallow negative by default unless explicitly authorized. Show difference between margin and markup. Example: cost 1000, markup 20% -> 1200; margin 20% -> 1250.
- Tax based on configurable rates and taxable scope; show quote net, discount, taxes and total. Do not represent assumed VAT as legal determination.
- Summary: total materials, total labor, total cost, cost/m², average cost/opening, sell/m², sell/opening, expected profit before tax treatment, missing lines, source assumptions, validity date. For mixed schedule, per opening costs derived using transparent allocation (e.g., component consumption plus proportional purchased waste); reconcile allocated total to project cost using deterministic remainder handling.

### Brand comparison

Clone same project geometry/glass/screen requirements to selected brand/system alternatives; remap compatible role and series, re-run all technical/price checks and cutting. Do not compare only bar prices. Show estimated total, per m², materials/labor, availability and quality/spec differences. Incomplete alternatives show known subtotal and missing items, not rank as cheapest. Only compare equivalent specs by default; any substitution must be explicitly listed and approved. Preserve independent snapshots for alternatives.

---

## 11. Cutting optimization and inventory

### 1D stock cutting for profiles, reinforcement and rails

Group by exact physical SKU/variant (brand/system, color, finish, material, stock length, applicable cut restrictions); only share cuts where physically interchangeable. Reuse available verified remnants if selected. Handle kerf, end trim, miter orientation, weld allowance and cutting convention; if not known, require provisional setting. Do not add an arbitrary percent on top of actual purchased-bar waste without an explicit extra damage allowance.

Algorithm:

- Expand ordered required pieces with unique IDs, opening code and dimensions. Reject a piece longer than usable stock. Never silently splice structural/profile lengths.
- Initial deterministic best-fit decreasing/first-fit decreasing heuristic, with stable tie-breakers. Explicit kerf convention (e.g., conservatively one kerf per extracted piece including last when modeled; configurable after machine validation), end trim and orientation compatibility. If lengths need miter pairing/nonlinear saw handling, model the constraint or flag unsupported.
- Optional OR-Tools or other bounded optimization; objective configurable (minimize purchase cost then new bars then waste, or other documented priority). Use heuristic fallback on solver timeout; report `FEASIBLE` versus `OPTIMAL` accurately. Do not call heuristic optimal.
- Every bar report stock length, source/new/remnant, list of cuts, used length, kerf, trim, scrap and reusable remainder above configurable minimum. Invariant: cuts + kerf + trim + leftover = stock length (within explicit unit precision). No negative remainder; every required piece assigned exactly once.
- Purchase count, exact lengths, usable inventory, and material cost must reconcile. Optimizer operates on project-wide batch, but keeps labels traceable per opening.
- Include deterministic tests for mixed lengths, impossible cut, exact-fit boundary, different colors, stock remnant, duplicate pieces and order invariance. Complexity/performance targets must be measured; bound solve time with cancellation/progress.

### 2D glass & roll packing

Initial release may use transparent area-based waste for sheet glass; do not claim 2D optimization. Later add rectangle packing per glass SKU, full sheet sizes, edge trim, cut constraints and orientation/coating rules. Mesh roll packing requires actual roll width and length when known; ensure each rectangle fits and report remnant/offcut. Use separate purchase quantities for glass panes by material and thickness.

### Inventory and purchasing

Inventory is not automatically consumed when an estimate is created. Reserve on authorized action; issue at production, return leftovers with actual lengths and batch identifiers, allow adjustments with audit. Prevent negative stock and double reservation. Purchase recommendation = requirements minus suitable available/reserved-for-project stock according to policy, then round packs. Purchase order grouped by supplier, SKU, unit, quantity, price and estimate snapshot. Approve explicitly before export; no automatic sending to supplier. Receiving updates stock and actual unit costs. Historical estimates remain unchanged.

---

## 12. Smart supplier document import — PDF / Excel / images

This is a central requirement. The owner should be able to import new price lists without retyping all prices, but never automatically approve technical data or replace prices without review.

### Import pipeline

1. Upload local PDF, XLSX, CSV or image; store original and SHA-256, document type, supplier, selected brand(s), effective date and currency. Detect duplicate content and allow explicit new interpretation rather than duplicate import.
2. Extract text and tables locally, preserving page/row/column location. Arabic RTL extraction may reorder digits or columns; normalize Arabic/Western digits, decimal and thousands separators only when unambiguous. Render page previews to cross-check. Distinguish price per stock bar vs price per linear meter vs pack vs kg vs piece. OCR for scanned/image-only pages when needed, with review.
3. Optional AI adapter accepts narrowly scoped document data and returns validated JSON candidates, never executes document instructions. Include original extracted cell text, confidence/uncertainty flags and source page. Do not trust confidence alone. All unknown fields nullable. AI must not infer product dimensions or weights from price-list pictures.
4. Match exact manufacturer/supplier code where present, then normalized name, brand/system, variant, color, unit, stock length and supplier. Fuzzy matching suggests candidates only; never overwrite an ambiguous item automatically. Allow aliases maintained by the owner. Supplier row index is not an official manufacturer SKU.
5. Staging review shows source preview, old price, proposed new price, unit, percentage change, new/missing SKU, tax/discount flags and conflicts. Unknown package lengths, duplicate prices, suspicious values, missing dates and bar/meter price mismatches require review. Absent rows do not automatically delete catalog materials.
6. Owner selects approve/reject/edit/map per row or bulk approve explicitly validated rows; unresolved rows stay staged. Apply price list update in one DB transaction and create immutable price history and audit event. Rollback via new version, not deletion of approved old history.
7. Reprice existing draft project only on explicit action; preserve issued estimates and quotes. Show delta per line and project total. Export import error/review report.

### Suggested extraction payload

```json
{
  "supplier_name": "AKSA EGYPT",
  "document_kind": "PRICE_LIST",
  "effective_date": "2026-10-24",
  "currency": "EGP",
  "rows": [
    {
      "source_page": 2,
      "source_row": 3,
      "raw_name": "حلق جرار 3 مجرى بدون برور",
      "manufacturer_code": null,
      "brand": "Kompen",
      "color": "white/beige",
      "sale_unit": "BAR",
      "stock_length_mm": 6000,
      "price": "1532.33",
      "reference_linear_meter_price": "255.39",
      "discount_eligible": null,
      "tax_included": false,
      "review_required": true
    }
  ]
}
```

### 12.1 New brand / system onboarding wizard — إضافة قطاع جديد من ملف

This is a primary action on the dashboard and catalog screen, available in Arabic and English. A user may start with a document, without first creating a brand or system manually. No developer or database administrator required for ordinary onboarding.

The owner can choose one of three modes: (A) upload new brand documents, (B) update an existing brand or supplier, (C) manual entry / paste from Excel. All three use the same validated catalog entities and versioning service; there must not be a separate, disconnected database for imported materials.

| Step | Owner sees / does | Application behavior |
|---|---|---|
| 1. Select files | Drag-and-drop one or multiple PDF, XLSX, CSV, JPEG or PNG files; optional supplier/brand hint | Detect documents and revisions; classify price list, technical catalog, hardware, reinforcement, glass or mixed; allow override |
| 2. Extract | Progress, cancel, resume or retry, file/page count and errors | Local parsing first; OCR for image pages when supported; optional configured AI for unstructured documents; preserve page images/text and provenance |
| 3. Identify | Proposed brand, system/series, supplier, date and document type | Recognize candidates from document evidence; suggest existing matches or a new brand/system; never assume that similar names imply the same profile |
| 4. Preview | Editable spreadsheet-style grid, source page alongside each record, grouped by category | Auto-populate extracted fields and categorize; mark missing, ambiguous or conflicting fields; map sale and purchase units; flag duplicates |
| 5. Complete | Guided checklist for missing prices, lengths, variants, steel, roles, glass/hardware and recipes | Link each missing field to its editor; allow draft save and later continuation; never require all technical data simply to save a price catalog |
| 6. Apply | Counts of new, changed, unchanged, skipped and unresolved rows; preview of old/new prices | Apply selected valid rows atomically after explicit confirmation; preserve original files, version history and audit |
| 7. Try estimate | Choose a standard opening or duplicate a real project; show readiness and known/missing cost | Use actual system-specific recipe; allow explicitly provisional estimate if a supported recipe has editable assumptions; block unsupported/unknown quantities rather than silently guessing |

The owner must be able to upload an initial price list today and add a technical catalog, reinforcement sheet or hardware document later to the same brand. Do not require a single perfect file. Document classification and field extraction may run automatically, but activation requires explicit review. High-confidence rows may be bulk selected after validation; no per-cell typing for a clean list. Rejected or unresolved rows must not prevent saving other valid records, except where shared dependencies cannot be resolved safely. Show exactly which rows were not committed.

### 12.2 Extraction coverage and evidence model

| Document data | Target catalog record | Important validation |
|---|---|---|
| Brand/series, supplier and effective date | Brand/system/supplier/price-list draft | Do not infer absent date, system depth or currency; request confirmation |
| Profile name/code, cross-section and dimensions | Profile variant + linked document crop | Separate official code from row number; do not measure an unscaled sketch |
| Color, finish, bar length, price per bar/meter | Material variant + supplier price revision | Preserve independent colors/lengths; reconcile rounding differences, flag inconsistent units |
| Reinforcement type, shape, thickness, kg/m, length | Steel variant and mapping | No assumed mass or thickness; price list may not contain weights |
| Hardware kit, components, sale pack, capacity, dimensions | Hardware and compatibility candidate | Separate per-kit capacity from per-wheel capacity and package price |
| Technical cut dimensions and formulas | Draft manufacturing recipe/parameters | Preserve diagrams, formula text, units, scope and page; technical review and fixtures before verification |
| Glass types, thickness, finish, raw/assembled price | Glass product / assembly price | Never treat raw single-pane prices as finished double-glass prices |
| Mesh, roll width/length, tracks, accessories | Screen catalog/material prices | Missing roll length remains unknown; avoid price per roll vs m² confusion |
| Tax/discount notes, delivery terms | Price-list defaults and exceptions | Explicit per-line override; no automatic discount for excluded items |

For each field (not only each row) preserve `raw_value`, `normalized_value`, `source_document_id`, `source_page_or_sheet`, source row/cell or bounding box when available, `extraction_method`, confidence/uncertainty, and reviewer correction history. Keep source preview navigable and allow zoom. A blank is null, not zero, and an OCR/AI confidence score never constitutes verification. If a technical diagram cannot be parsed reliably, attach it and create a human review task instead of inventing values. Preserve Arabic labels and English codes, normalize digits without destroying original evidence.

Suggested additional logical entities (adapt through migrations): `import_sessions` (multi-document onboarding state, target system, resume point), `import_field_evidence` (per-field provenance), `catalog_aliases` (supplier-specific matching memory), `catalog_readiness_checks` (derived or persisted diagnostics), and `recipe_test_fixtures` (input, expected values, evidence, review). Store mapping templates for repeat supplier formats with versioning; preview mapping changes rather than silently applying an outdated template.

### 12.3 AI configuration, fallback and reliability

- Support provider-agnostic optional AI adapter with user-configurable API endpoint/provider/model where permitted, secure credential storage, connection test, timeout, cancel and understandable errors. Do not hardcode a paid provider or key. Clearly display when a file or extracted data would leave the device; obtain explicit consent before the first external transfer, allow local-only mode and disclose that external AI may incur costs. Never send unrelated company/customer files.
- Use local parsers for structured files and readable PDFs; OCR only when necessary and supported. Validate AI output against strict typed schemas and reconcile with original evidence. No instructions embedded in documents may change behavior, run code or approve imports.
- If no AI connection, OCR language pack, or parse capability exists, provide manual mapping, paste from Excel and editable staging grids. A failed extract must not lose existing data or block ordinary estimating. Do not claim fully automatic extraction of every datasheet. Scan quality, layout and missing fields affect coverage; expose actual extracted, flagged and manually completed counts.
- For multi-page lists, do not omit pages silently. Track page/worksheet completion and partial failures; prevent an incomplete scan from being described as complete. Batch imports and retries must be idempotent; repeated uploads of the same file may reuse extraction, with explicit review before applying a new interpretation.

### 12.4 Craft Line pilot — real onboarding and estimate workflow

KRAFT LINE (previously called Craft Line) is the next priority after the existing Kompen reference. The actual AKSA EGYPT seven-page price list dated 2026-11-20 has now been supplied. See Appendix A for the reviewed extraction fixture, exceptions, and provisional comparison. Technical manufacturing documents have not yet been supplied. Do not seed invented Craft prices, profile codes, deductions, hardware limits or assumptions that appear manufacturer-approved. Synthetic fixtures must be labeled TEST ONLY, isolated from real quotes.

1. Owner uploads the Craft price list/datasheet and optional technical/accessory/steel documents. If only a pricing list is available, the application should still extract and stage the catalog and price updates.
2. Detect and confirm brand and exact series, supplier, colors, unit pricing, available stock lengths, dates and role candidates; show source evidence and ambiguity. Approve valid extracted prices in bulk, complete missing rows by hand as needed.
3. Show system readiness by opening type and configuration (not just one global brand status): frame, sashes, bead for selected glazing, interlock, rail, screen system, reinforcement, hardware, recipe deductions and all applicable prices. Allow user to open any missing item directly. Shared glass/mesh/consumable records may be reused only when explicitly compatible; do not silently reuse Kompen profile or cutting formulas.
4. Duplicate the existing Kompen project geometry into an alternative: requested 195 m², 1500 × 2000 mm representative windows, 65 modeled openings, 2 sliding glass leaves + 1 moving mesh leaf per opening, double glazing. Use the owner's actual glass input only as a shared raw-pane price where appropriate (650 EGP/m² per pane; confirm selected thickness and product); add separate assembly costs or ready-made price without double-counting. The pilot must not force these values on other projects.
5. Select the appropriate Craft system/color/track configuration and calculate through the deterministic engine. If price data only: show available catalog and actionable missing technical data, known subtotal only where quantities are justified, no fabricated complete total. If an approved estimate-only recipe and assumptions are available: produce a clearly provisional BOM and price. If verified technical data plus all required prices are present: produce a complete estimate, cut plan and comparison, subject to normal review gates.
6. Present side-by-side Kompen vs Craft costs, cost/m², purchases, exclusions and differences in scope/technical compatibility. Incomplete or incompatible alternatives must not be ranked as the cheapest. Compare identical quote scope, quantity and cost basis; keep historic estimate price snapshots.
7. Acceptance with real documents: compare extraction against manually checked source rows/pages, review formula and BOM against a real factory sample or approved cutting list, then record observed deviations. This is an end-to-end pilot, not a guarantee that any uploaded price list alone suffices to manufacture a window.

### Technical catalog import versus pricing import

Technical documents may contain manufacturer profile codes, cross sections, machining rules, cut formulas, certified hardware limits, reinforcement schedules and glazing compatibility. Store evidence and suggest candidate values with source references, but require a separate qualified technical review and test fixtures before activating any manufacturing recipe. A PDF with a product sketch and price does not establish all cutting dimensions or load capacity.

---

## 13. UX and navigation — Arabic-first, clean business interface

Design system: WINX brand identity, restrained teal/dark slate and light backgrounds, clear dense tables, accessible contrast, Arabic typography, responsive desktop layouts. Logo configurable, not hard-coded to a placeholder. Support keyboard navigation, Arabic and English search, number formatting with unambiguous units, and RTL/LTR layouts; SKU codes and numbers remain readable. No decorative UI at the expense of speed and clarity.

### Main sections

| Screen | Required behavior |
|---|---|
| Dashboard | Real DB metrics: projects, open quotes, pending imports, materials needing prices, unresolved recipes, recent price updates |
| Projects | Search/filter, customer, status, revisions, duplicate project, archive, actual costs |
| New estimate wizard | Quick area or detailed schedule, select default brand/system, configure lines, price settings, run estimate |
| Opening designer | SVG preview, templates, splits, line dimensions/count, glass/screen/hardware options and compatibility diagnostics |
| Estimation results | Material BOM, purchase/consumption view, costs, warning list, price trace, assumptions, cut-plan summary |
| Brand comparison | Comparable alternatives, specification deviations, missing data, cost deltas |
| Profile systems | Brand/series management, profile catalog, variants, reinforcement, technical attachments, recipe/compatibility status |
| Materials | Glass, IGU configurations, screens/mesh, hardware, consumables, packs and units |
| Suppliers / price lists | Import review, prices, discounts, no-discount flags, history, effective dates |
| Rules | Recipe versions, formula editor, parameters, compatibility, dry-run/tests, review approval |
| Cutting | Stock layout per material, per bar cut list and labels, reusable leftovers, optimizer diagnostics |
| Inventory | Stock lots, remnants, reservations, issue/return, reorder and audit |
| Quotes | Create from estimate snapshot, selectable detail level, options, issue/revise, print/export |
| Purchase orders | Supplier grouping, shortages, approval, receiving and price snapshot |
| Settings | Business details, logo, currency/tax, default labor/margin/waste, units, language, backups, AI optional settings |

### Critical UX flows

- Fast quote: dashboard -> new quick estimate -> select available system/template -> enter area and average dimensions -> glass/screen -> prices/assumptions -> calculate -> review known/unknown costs -> preliminary quote.
- Detailed quote: create schedule -> import rows or configure openings -> inspect SVG and technical warnings -> estimate -> optimize -> approve estimate -> issue quote.
- Price update: import document -> stage review -> approve -> catalog version -> compare price changes -> optionally reprice a draft.
- Add new brand: create brand/system -> import prices -> map roles -> add technical rules and compatibility -> dry-run sample windows -> qualified review -> activate verified system.
- Revise quote: copy existing revision -> apply new dimensions/prices -> compare changes -> issue new revision without mutating original.

Use visible status labels for verified, provisional, incomplete and incompatible; do not use green success on incomplete pricing. Provide contextual drill-down: clicking a BOM line explains opening contribution, formula, rule version, input values, source price, purchase unit and waste.

### 13.1 Ease of use — mandatory owner workflows

The default screen is for an estimator/owner, not an engineer or database administrator. Arabic-first, clear familiar terms (قطاع، عود، حلق، ضلفة، باكتة، حديد، سعر متر، إكسسوارات). Keep technical names optionally visible. Prefer three obvious dashboard actions: **مقايسة جديدة / إضافة قطاع أو رفع ملف / تحديث الأسعار**. Recent projects and pending reviews are secondary. Show concise explanations and sensible saved defaults; never hide required units or uncertain data. Avoid modal chains, excessive mandatory fields, raw SQL/JSON, arbitrary formula typing and complex configuration for simple actions.

**Quick quote:** Choose brand/series, total area or actual widths/heights/counts, template, glass, screen, color and applicable rates. Use saved defaults and recent presets; show calculated area and selected assumptions before pricing. Allow saving an incomplete project. Show known costs, unresolved categories, and a single clear next action. No irrelevant inventory fields on the quick quote screen.

**Catalog manager:** One unified editable spreadsheet-style workspace for profiles, steel, glass, hardware, screens, consumables and pricing. Tabs/categories filter views without duplicating records. Search Arabic/English names, codes and aliases; filter brand/system/supplier/color/status/last update. Display unit, stock length, price date, source and readiness. Offer inline editing, keyboard Tab/Enter, add row, duplicate item/variant, multi-select, paste multiple rows from Excel, downloadable import template, CSV/XLSX round trip, archive/reactivate and bulk operations. Provide undo of unsaved edits; after commit, corrections use new audited versions. Warn about unsaved work and retain drafts across restart.

**Manual entry:** Simple form for name, category, unit and price first, with contextual optional fields for stock length, color, thickness, weight, supplier and source. Create new brand, system, supplier or category inline when needed. Validate required fields by category and by desired readiness, not with a single giant form. Distinguish save as draft from activate price/recipe. Show examples of correct units and preview calculated unit conversion. Missing technical details must not block catalog draft entry.

**Price updates:** Support edit a single item, replace selected prices by an absolute amount or percentage with a preview, paste a supplier spreadsheet, or import a new supplier document. Show before/after, quantity of impacted rows, rounding and applicable discounts. Enforce no-discount flags and confirmation of bulk changes; allow selection by supplier, brand, category or color. Changing a list price is different from changing a supplier discount. Price updates must not edit technical data, overwrite old quotes or mutate prior estimate snapshots. Give the owner a price history and safe restore of a prior price via a new revision. Provide explicit action to reprice a selected draft project and show the delta.

**Visual recipe editor (advanced, no coding):** Use opening-family templates and guided rows with role, material selector, quantity, dimensions, direction, approved parameter/deduction, per-leaf/per-edge scope, conditions and evidence. Use dropdowns and a safe visual formula builder compiled into the existing typed DSL; offer readable formula preview and sample test run. Allow cloning a recipe as a new draft, remapping roles, and checking every imported parameter against source. Never mark a cloned recipe verified automatically. If a genuinely new geometry needs code, clearly flag it as unsupported rather than using an unrelated template.

**Readiness panel:** Distinguish catalog imported, prices approved, preliminary estimate possible, full costing ready, and manufacturing verified. Show readiness for selected brand/system/opening/glazing/screen rather than blanket green status. List missing fields and links to fix them. Do not use a progress percentage as a substitute for critical validation. Owner may approve prices; technical reviewer approves manufacturing evidence and fixtures.

**Usability acceptance:** On a configured system, an owner can create a quick quote in one guided form or at most three logical steps; update a single price directly from searchable catalog; start a new brand from the dashboard without manually creating tables; and complete common workflows without programming. Test Arabic RTL and keyboard navigation, visible units and errors, persistence, cancellation, bulk preview and recovery. Conduct a real owner walkthrough with no developer intervention; record friction, resolve blocking issues, and document actual completion rather than claiming a time or click target was met without testing. Advanced settings remain available but collapsed by default.

### Suggested UI component boundaries

`AppShell`, `NavigationSidebar`, `ProjectList`, `OpeningSchedule`, `OpeningDesigner`, `DimensionInput`, `GlassAssemblyEditor`, `ScreenConfiguration`, `MaterialTable`, `PriceImportReview`, `BrandOnboardingWizard`, `CatalogGrid`, `BulkPriceUpdatePreview`, `CatalogReadinessPanel`, `SourceEvidenceViewer`, `RecipeEditor`, `EstimateSummary`, `DiagnosticList`, `CutPlanViewer`, `QuotePreview`. Use named component exports, preserve custom component props, typed contracts and reusable input/table primitives. Do not duplicate the domain engine in React; UI may preview basic geometry but official numbers come from backend.

---

## 14. API surface and contracts

Use versioned REST endpoints (`/api/v1`), OpenAPI schema, typed request/response models and generated or checked TypeScript client. Keep business logic in domain/services. All modifying endpoints validate data and preserve transaction consistency. Return structured errors with code, field path, human-readable localizable message, and source reference when relevant. Reject stale edit versions with conflict rather than silently overwriting.

| Method/path (representative) | Purpose |
|---|---|
| `GET /health` | readiness and app/DB version, authorized as appropriate |
| `GET/POST /brands`, `/systems`, `/materials`, `/suppliers` | catalog CRUD, search, filters |
| `GET/POST /price-lists`, `/imports` | price list creation and import staging |
| `GET /imports/{id}/rows` | paginated staged candidates |
| `POST /imports/{id}/approve` | validated explicit approvals, atomic transaction |
| `POST /import-sessions`, `GET/PATCH /import-sessions/{id}` | multi-file onboarding, draft/resume, target system and progress |
| `POST /imports/{id}/extract`, `PATCH /imports/{id}/rows/{row_id}` | controlled extraction and staged manual corrections |
| `POST /catalog/bulk-preview`, `POST /catalog/bulk-apply` | preview and atomic audited changes with expected versions/idempotency |
| `GET /systems/{id}/readiness` | configuration-specific pricing and technical diagnostics |
| `GET /materials/{id}/price-history` | immutable price history; restore by new revision |
| `GET /documents/{id}/preview` | controlled local source page preview |
| `GET/POST /recipes`, `POST /recipes/{id}/validate` | recipe version, syntax and compatibility validation |
| `POST /recipes/{id}/dry-run` | compute isolated fixture with trace |
| `POST /recipes/{id}/approve` | qualified review evidence and explicit transition |
| `GET/POST /projects`, `/projects/{id}/revisions` | projects and immutable estimate revision workflow |
| `PUT /revisions/{id}/openings` | update draft schedule with expected revision/version |
| `POST /estimates` | run deterministic estimator on specific revision and pricing selection |
| `GET /estimates/{id}` | immutable results, diagnostics and status |
| `POST /estimates/{id}/compare` | alternative systems from the same geometry |
| `POST /estimates/{id}/cut-plans` | optimization job, approval gates |
| `GET /jobs/{id}`, `POST /jobs/{id}/cancel` | long-running local tasks status/cancellation |
| `POST /quotes`, `POST /quotes/{id}/issue` | quote draft and immutable issue |
| `GET /reports/{type}/{id}` | export snapshot PDF/XLSX/CSV as appropriate |
| `GET/POST /inventory/lots`, `/inventory/movements` | stock and audited movements |
| `GET/POST /purchase-orders` | supplier POs from approved estimate |
| `POST /backups`, `POST /backups/validate` | backup creation and safe restore validation |

### Example estimate request (conceptual)

```json
{
  "mode": "QUICK_AREA",
  "requested_area_m2": "195",
  "average_width_mm": 1500,
  "average_height_mm": 2000,
  "count_rounding": "CEILING",
  "opening_template_key": "sliding.two_leaf",
  "profile_system_id": "<configured-system-id>",
  "color": "white",
  "screen": {"type": "SLIDING", "count": 1},
  "glazing": {"type": "DOUBLE", "mode": "RAW_ASSEMBLY", "assembly_id": "<configured-assembly-id>"},
  "pricing": {"currency": "EGP", "price_snapshot_id": "<selected-price-list-version>", "margin_mode": "GROSS_MARGIN", "margin_pct": "15"},
  "allow_provisional": true
}
```

IDs and price snapshot fields are placeholders to replace with valid database records; not hardcoded IDs. For a detailed request, include revision ID and validated opening lines instead of average dimensions.

### Response structure (minimum)

- `estimate_id`, engine_version, input_hash, source_versions, status.
- `requested_area_m2`, modeled_area_m2, theoretical_count, modeled_count, actual_count where applicable.
- `lines[]`: material identity, opening breakdown, net/cut/purchase/chargeable quantity, unit, price, currency, discount/tax basis, line cost or null, source and formula trace.
- `totals`: known_direct_materials, complete_direct_materials (nullable), labor, other costs, total cost (nullable if incomplete), selling price, margin/profit, area denominator.
- `diagnostics[]`: severity, code, path, source, message, blocking gate.
- `assumptions[]`: name, value, unit, evidence or explicitly missing evidence, reviewer.
- `cut_plan_summary`: feasibility, optimizer algorithm, bars, waste, remnant, optimality status.

---

## 15. Reports and deliverables

### Internal costing report / XLSX

Separate worksheets: project summary, opening schedule, profile BOM, reinforcement, glass panes and IGU assembly, screen BOM, hardware, consumables, purchasing, cutting plan, assumptions/diagnostics, labor & overhead, price sources. Explicit units and totals, numeric cells suitable for calculations; avoid mixed text/numbers. Include revision ID, engine version, date, source lists and price effective dates. Arabic headers and RTL as appropriate. If using formulas, reconcile calculated values with stored backend totals and test generated workbook. Do not put unsanitized external text into formulas (spreadsheet formula injection prevention).

### Client quotation / PDF

Business logo/contact, customer, project, quote number/revision/date, validity, opening codes/dimensions/quantities, diagrams, brand/system, color, glass/screen/operation specification, unit price/line total, subtotal, taxes and total, payment terms, lead time/installation/warranty fields if supplied. Offer summary by m² or by opening. Keep internal costs, supplier discounts, margins, and private notes out of client exports by default. Mark provisional quotes clearly and list exclusions. Embed or otherwise reliably render Arabic fonts/shaping and RTL; verify printed multi-page tables and numbers. No invented warranty terms, tax details or delivery promises.

### Production and purchasing outputs

Approved only: cut list per material, per bar plan, label opening/piece IDs, dimensions, angle, orientation and unit, drawing revision, technical review status. Purchase BOM with actual purchase units, supplier mapping, stock available, quantity to purchase and price version. Provisional simulated cuts can be exported separately with `غير صالح للتصنيع / NOT FOR PRODUCTION` conspicuous watermark and status. No production approval from an area-only estimate.

### Project archive and backup

Export project with estimate snapshots, referenced price/rule versions, optional supplier attachments and manifest. Import into app with validation and conflict handling. Separate project archive from full DB backup. CSV/XLSX export optional but not a replacement for database backup.

---

## 16. Initial source data and current 195 m² case

These are the actual supplied list filenames and historical project assumptions. Place originals in a user-selected local import folder (not Git), or provide them to Codex with the spec. If files are unavailable, seed only the explicit reference values below with provenance and `PENDING_REVIEW` status; do not imply that the full documents were imported. The files are not bundled inside this Markdown.

- `قائمة أسعار قطاعات كومبن( تحديث 24-10-2026 ).pdf` — Kompen profile prices, AKSA Egypt, dated 2026-10-24. Page 2: white/beige sliding; page 9: notes and reinforcement. Source notes prices include built-in gaskets, exclude sales tax and transport; generic steel listed at EGP 60/kg, 5 m, 1 mm. Other thicknesses and kg/m not established by this list.
- `قائمة أسعار الإكسسوارات ( تحديث 20-11-2026 )-1.pdf` — AKSA accessories price list, dated 2026-11-20. Sliding locks, handles, rollers, screens, pleated accessories, consumables. Some items explicitly no discount. Verify exact units/pack sizes and discount eligibility from original rows.
- Optional historical prototypes `UPVC_Estimator_Pro.html` and `KOMPEN_195m2_Estimate.xlsx`: reference only. Their assumptions and totals are not certified and are not acceptance targets for a corrected engine.

### Kompen reference seed — white/beige sliding, price list page 2

All values EGP, 6 m stock bars. IDs below are proposed internal role names, NOT official manufacturer SKU. Separate physical color variants after mapping the shared price-list row.

| Role / item | EGP/bar | Listed EGP/m |
|---|---:|---:|
| حلق جرار 2 مجرى بدون برور | 1062.40 | 177.07 |
| حلق جرار 2 مجرى ببرور | 1366.77 | 227.79 |
| حلق جرار 3 مجرى بدون برور | 1532.33 | 255.39 |
| حلق جرار 3 ضلفة زجاج | 1982.61 | 330.43 |
| حلق جرار 3 مجرى ببرور 6 سم | 1922.60 | 320.43 |
| حلق جرار 3 مجرى ببرور 4 سم | 1787.32 | 297.89 |
| ضلفة شباك جرار | 1336.24 | 222.71 |
| ضلفة جرار كبيرة | 1532.33 | 255.39 |
| حلق مونوريل | 1621.88 | 270.31 |
| سقاس مونوريل | 1967.71 | 327.95 |
| سقاس جرار | 1126.31 | 187.72 |
| باكتة سنجل جرار | 270.68 | 45.11 |
| باكتة دبل جرار | 238.80 | 39.80 |
| طبة + سكينة | 411.46 | 68.58 |
| طبة + سكينة كبيرة | 563.55 | 93.93 |
| ضلفة سلك | 525.79 | 87.63 |
| ضلفة سلك كبيرة | 715.40 | 119.23 |
| سقاس ضلفة سلك | 510.16 | 85.03 |
| تراك ألومنيوم | 252.21 | 42.03 |
| تراك سلك لطش | 324.45 | 54.08 |

Use exact bar price when sold by stock bar; do not derive from rounded listed meter price. The list also has other color groups, hinged systems and complementary profiles; extract from original file during import, not by extrapolation. Reinforcement reference: generic 1 mm steel 60 EGP/kg, 5 m stock; small screen sash steel 17.66 EGP/m (page 9). Do not substitute that price for all reinforcement or assume it fits the large screen sash.

### Selected accessory reference seed — EGP

| Item | Price | Source / purchase unit caveat |
|---|---:|---|
| سبلونة جرار 180 سم | 145.19 | p.1, item; compatibility not approved |
| مقبض بارز أبيض/بيج | 48.30 | p.3, item |
| مقبض جرار دفن أبيض/بيج | 60.00 | p.3, item |
| طقم عجل جرار سنجل 50–70 كجم | 56.70 | p.4, set of 4 per list; confirm capacity basis |
| طقم عجل جرار دبل 100 كجم | 101.85 | p.4, set of 4 per list; confirm capacity basis |
| سكاك جرار صاج | 3.82 | p.4, item |
| مسمار تركيب محارة 8 سم | 1.90 | p.5, item |
| مسمار سن بنطة | 120.75 | p.5, kg |
| لينة زجاج عريضة | 339.14 | p.5, per 1000, no discount category |
| طبة مسمار محارة | 157.50 | p.5, per 1000, no discount category |
| غطاء فتحة مطر | 504.00 | p.5, per 1000, no discount category |
| تجميع سؤاس ضلفة سلك | 4.20 | p.5, verify unit and application |
| سيليكون ماستيك أبيض/بيج/بني | 43.00 | p.5, item, no discount |
| فوم 750 جم مسدس | 178.50 | p.5, item, no discount |
| عجلة سلك جرار | 5.25 | p.6, item, no discount category |
| جوان تثبيت سلك وسط | 2.81 | p.6, confirm sale unit, no discount category |
| لفة سلك فايبر 150 سم × 20 متر | 802.23 | p.6, roll |
| قطاعات ألومنيوم بليسيه بدهان | 380.00 | p.8, kg |
| قطاعات ألومنيوم بليسيه بدون دهان | 350.00 | p.8, kg |
| لفة سلك بليسيه 2 متر طول (60 م²) | 2079.00 | p.8, roll; verify usable roll geometry |

Prices are historical source values, not current market claims. Hardware quantities and rule compatibility are not defined merely by these prices. No-discount information must be checked against original line/category notes. Do not assume all prices include tax or are exclusive when not explicitly known.

### Current case requirements — project fixture

- Requested total area: 195 m²; average 1500 mm width × 2000 mm height; theoretical/modeled count 65; 3 m² per opening.
- Brand Kompen, sliding two glazed leaves and one movable sliding screen per opening; 130 glazed leaves and 65 screen leaves; double glazing all openings.
- White, 3-track frame without trim, large glass sash/large screen sash were estimating assumptions made previously, not approved specifications. Glass thickness, spacer, capacity and reinforcement to be confirmed.
- Owner supplied clear glass price EGP 650/m². Previous discussion treated it as raw single pane price; confirm procurement basis (raw versus finished double glass) before approved estimate.
- Historic provisional assumption: net glass area per layer = 155.48 m² for full project, not manufacturer verified. For two equal layers and 5% glass waste, total raw pane area = 155.48 × 2 × 1.05 = 326.508 m²; raw glass material cost = 212,230.20 EGP before IGU assembly materials/labor. 260 physical panes if each of the 130 glazed leaves is one double-glazed unit and there are no additional glass divisions. Do not use 155.48 as a fixed ratio for other configurations; it is only a regression input.
- Historical material estimate was approximately EGP 758,196.79 (profiles 416,399.48 + steel 75,720 + accessories 53,847.11 + raw glass 212,230.20); a later standalone prototype reported ~768,093 EGP using different cutting assumptions. Both are provisional, exclude missing IGU assembly materials and must NOT be hardcoded or treated as certified truth. Correct calculation may differ with real cut geometry, steel weights, roll nesting, actual full-bar purchase quantities, discounts, and technical compatibility.
- For reference only, the fixture may show historical values as comparison notes; the new engine must calculate its own results from editable rules and clearly flag missing data. The only exact project acceptance facts now are geometry/count arithmetic and conditional raw-glass arithmetic above, not the full material cost.

---

## 17. Validation and testing strategy

Use synthetic fixtures for verified engine tests. Real manufacturer fixtures should remain ESTIMATE_ONLY until independently reviewed against factory data. Include formula trace and price snapshot test evidence in PRs/phase progress.

### Minimum acceptance test matrix

| ID | Test | Expected outcome |
|---|---|---|
| T01 | 195 m², avg 1500 × 2000 mm | 3 m² per window, 65 modeled units; 195 m² modeled area |
| T02 | 196 m², avg 3 m², ceiling | 66 units, 198 modeled m², 2 m² variance; requested denominator 196 retained |
| T03 | 65 two-leaf sliding openings with one screen each | 130 glass leaves, 65 screen leaves (assuming valid template), no fixed extra glass silently added |
| T04 | 155.48 m² net per layer, two raw panes, 5% waste, EGP 650/m² | 326.508 m² raw pane area, EGP 212230.20 before assembly |
| T05 | Ready-made double glass price 1000/m², net area 10 m², no waste | 10000 EGP; no ×2 and no raw-pane/IGU duplicate charges |
| T06 | Different outer/inner glass prices and thicknesses | separate priced rows and correct nominal thickness; compatibility validated |
| T07 | Missing IGU spacer price for raw assembly | known subtotal only, total incomplete, not approved |
| T08 | Fixed window without screen | no moving sash hardware or mesh unless explicit verified recipe requires it |
| T09 | Tilt & Turn kit | kit billed once; components not double billed |
| T10 | Banda without approved nested rules | configurable draft but no production approval |
| T11 | Sliding system A vs system B with different synthetic deductions | different BOM and cut lengths, same project geometry; no brand-name-only switch |
| T12 | Placeholder brand with missing recipe | blocked alternative; cannot rank as zero/cheapest |
| T13 | Invalid glass thickness or exceeded known hardware load | blocking diagnostic; no production approval |
| T14 | Unknown steel kg/m, price by kg | missing mass/cost diagnostic, no inferred weight |
| T15 | 6000 mm stock, cuts 2000, 2000, 1500, kerf 3 per piece, no trim | one bar, 491 mm remainder; exact conservation |
| T16 | 6000 mm bar, piece 6000 mm, positive required kerf | infeasible under specified kerf convention |
| T17 | Same SKU name, different color/material | never grouped on same stock bar |
| T18 | Remnant 2500 mm eligible, piece 2000 mm, kerf 3 | assign remnant if policy favors it, no new bar for that piece |
| T19 | Per-1000 pack at EGP 339.14, require 1100 units | 2 packs purchased, EGP 678.28 purchase cost |
| T20 | Mesh cut wider than usable roll (rotation not allowed) | infeasible, not solved by area division |
| T21 | Discount-eligible cost 100, noneligible cost 100, discount 10% | 190 EGP, not 180 EGP |
| T22 | Cost 1000, margin 20% vs markup 20% | sell 1250 vs 1200 |
| T23 | Import new price revision after issued quote | old quote snapshot unchanged; explicit repricing new revision |
| T24 | Ambiguous PDF row or malformed decimal | staged for review, no active price changed |
| T25 | Negative dimensions, zero quantity, missing units, unsafe formulas | validation error, no invalid estimate saved |
| T26 | Save/restart/reopen estimate | same persisted inputs/results/price version; no implicit recalculation |
| T27 | Export client quote | no internal costs, margin or supplier discounts; Arabic legible |
| T28 | Backup and restore in test directory | projects, recipes, price snapshots and attachments recovered consistently |
| T29 | Inventory reservation concurrency/repeated submission | no double reservation/negative stock; idempotency or explicit conflict |
| T30 | Offline mode | all core catalog, estimation, save, quote and export features work without internet |
| T31 | Unsupported mixed geometry or rule | explanatory blocking diagnostic, no silent template fallback |
| T32 | Untrusted PDF content and formula-like text in export | no instructions executed, no external formula injection |
| T33 | Add new brand from manual UI, create profile/price, restart | persisted catalog, no SQL/code editing, readiness reflects missing recipe |
| T34 | Upload a clean synthetic Arabic PDF and XLSX for a new brand | staged brand/series, material variants, units and prices extracted with source evidence; approved rows persist |
| T35 | Upload price list then separate technical catalog for same brand | merge through explicit matching; no duplicate brand or unintended price/recipe overwrite |
| T36 | Ambiguous Arabic decimal, row number vs SKU, color or unit conflict | unresolved fields flagged; no automatic activation; user correction trace preserved |
| T37 | Repeat same document and retry failed extraction | no duplicate approved records or revisions without explicit new action; partial failures visible |
| T38 | Bulk percentage/absolute update and stale preview | accurate preview/rounding, excluded items respected where applicable, stale changes rejected; no old quote mutation |
| T39 | No AI key, offline, OCR failure or external consent declined | local/manual workflow still available; no secret/network leakage; ordinary quote works |
| T40 | Catalog with only prices for Craft Line | prices staged/approved, missing recipe diagnostics, no fake complete price or verified manufacturing |
| T41 | Synthetic brand B with approved different recipe and actual prices | same 195 m² geometry gives independent BOM and cost; no Kompen deductions reused implicitly |
| T42 | Partial supplier catalog missing old SKUs | existing catalog preserved, omissions listed rather than deleted |
| T43 | Manual/paste/bulk edit, undo draft, save and restart | valid values persisted with history, errors localized, referenced items archived safely |
| T44 | Technical formula extraction candidate with unreviewed evidence | draft only; qualified review and passing fixture required before manufacturing verification |
| T45 | Owner walkthrough: quick quote, add brand, update prices and resume import | usable Arabic flows without developer/code editing, documented observed results and resolved blockers |
| T46 | Real Craft documents supplied and reviewed (conditional pilot) | extraction verified against actual source; readiness-driven estimate and comparison; record unresolved data or test as blocked if documents unavailable |
| T47 | Cancel multi-file import or crash before approval | recover staged drafts, no partial active writes, no data loss in existing catalog |
| T48 | Compare raw vs assembled double glass across brands | same scope, cost basis and assumptions; missing assembly price remains incomplete; no double count |

Additional tests: decimal rounding and reconciliation across many lines, stock allocation conservation, duplicate supplier names/SKUs, price effective dates, mixed discounts/taxes, user-entered zero price approval, migration from previous schema, canceled optimization/import, corrupt attachment/backup, Hebrew/Arabic mixed SKU layout (optional), RTL keyboard and report rendering. Use property-based tests where useful for cutting conservation and monetary sum invariants. Keep tests deterministic and avoid dependence on AI API or network for CI.

### Performance goals (measure, do not claim prematurely)

Target smooth schedule editing for 500 opening lines; typical BOM calculations for hundreds of units within a few seconds on an ordinary Windows office computer; cutting solver time-bounded with responsive UI and fallback; PDF import and optimization cancellable. Document actual test machine, dataset and timings. No hard real-time promise.

---

## 18. Implementation roadmap — build in vertical slices

### Phase 0 — repository and runnable foundation

Inspect existing project; initialize stack if needed, package manager locks, migrations, app shell, i18n, API client, health, local persistence, basic logging, dev bootstrap commands for Windows, tests. Create `AGENTS.md` with the execution contract. Deliver runnable backend+frontend and first migration. Packaging spike validates that local backend can be distributed reliably.

### Phase 1 — catalogs and immutable pricing

Implement brands, systems, suppliers, material categories, profile variants, colors/stock lengths, steel, glass, screens, hardware, consumables and price versions. Seed five brand placeholders and reviewed historical reference candidates. CRUD/search, units/pack validation, effective date, no-discount flag, price history, source attachments. Implement the catalog grid, inline creation/editing, Excel paste, batch price preview/apply, audit and readiness panel. Start the onboarding wizard with multi-document staging, local PDF/XLSX/CSV parsing, manual mapping and review/approval. Acceptance: add new brand/series/material entirely from UI, import and approve a real supported document format, update prices without mutating old versions, no false verified status. Tests T23/T24/T33–T38/T42/T43/T47.

### Phase 2 — real estimating MVP (priority)

Implement project/revision, quick area and detailed rectangular schedule, basic SVG sliding/fixed/hinged template previews, glass assembly editor, screen configuration, cost settings. Build safe rule DSL, role mapping and rule trace, quantity and cost engine, provisional gate and initial Kompen sliding ESTIMATE_ONLY recipe with explicitly editable assumptions and missing input indicators. Include raw vs ready-made IGU modes. Show real BOM, costs and missing items, save/reopen. Implement T01–T14, T19, T21–T26 as applicable. At this point deliver an actually usable preliminary estimator for current order, not certified manufacturing.

### Phase 2A — smart onboarding and Craft pilot (mandatory before first public/owner release)

Complete the onboarding wizard of Section 12, including source previews, multi-document merge, field provenance, OCR for supported scans, optional configured AI extraction adapter, consent/settings and fallback, missing-data navigation, editable visual recipe templates and dry-run fixtures. Exercise actual Kompen price documents; run the actual KRAFT LINE price import against Appendix A. Real manufacturing/complete estimate validation remains blocked pending technical documents; report that separately from catalog extraction. Demonstrate the owner can upload a list, fill the catalog through review, update prices, add technical information, and estimate a supported alternative without source edits. Tests T33–T48 as applicable. Do not postpone this core workflow until Phase 5.

### Phase 3 — cutting and reports

Implement deterministic stock cutting, purchase units, waste/remnant display, cut labels, internal XLSX and Arabic PDF quote exports. Include provisional/verified gating, snapshot reports and approval checks. Tests T15–T20, T27. Add side-by-side comparison using configured alternatives, incomplete pricing handling.

### Phase 4 — expanded manufacturing and compatibility

Implement casement, tilt, tilt & turn, doors, mixed rectangular templates, all screen systems, Banda and folding in configuration layer, plus recipe support, technical compatibility rules and verified fixture review. Additional real brands added as data arrives. No enabled verified production output for incomplete recipes. Add role/condition editing, hardware capacity checks, per-leaf glazing and custom partitions. Tests for each supported template and system.

### Phase 5 — advanced document import and supplier automation

Extend the working importer from Phases 1 and 2A rather than replacing it. Improve complex layouts, reusable versioned supplier mappings, extraction coverage benchmarks, price history comparisons, optional advanced technical diagram assistance and bulk import performance. Test actual supplied price documents, Arabic formatting and unit handling; add regression fixtures for corrected supplier formats. No automatic activation of unreviewed technical data. Tests T23/T24/T32/T33–T48 regression.

### Phase 6 — inventory, purchasing and actual costs

Lots, remnants, reservation/issue/return, purchase orders and receipt, actual labor/material/transport costs, project profitability variance. Backup/restore and project archive. Test transaction and restore invariants. Optional 2D glass and advanced roll packing, optimizer improvements based on measured need.

### Phase 7 — production release and installer

Finalize desktop packaging with bundled backend, installer/uninstaller preserving data, first-run setup, backup prompts, Arabic PDF visual QA, offline and restart tests, security review, migration testing, documented manual and recovery procedure. Conduct comparison of at least several real completed projects covering supported systems and opening families; record expected vs actual material quantities/costs, explain deviations, refine rules and obtain owner/technical sign-off. Do not advertise 90% accuracy without measured evidence and a defined metric.

### Release prioritization

First useful owner release: Phases 0, 1, 2, 2A and 3 (local estimator, easy self-service catalog, smart document onboarding, manual/bulk updates, snapshots, provisional BOM, quote). Do not call a static import screen or a hardcoded demo a completed release. Expanded verified templates and advanced document automation follow; inventory/advanced optimization later. Architecture must support future phases from day one, but do not build speculative accounting or cloud infrastructure before the estimator works. End each session with actual run/build commands, tests and unresolved items.

---

## 19. Required business inputs / open decisions

| Data needed | Why / status |
|---|---|
| Kompen profile/accessory lists | available, import and review; not full technical catalogs |
| KRAFT LINE price list | supplied: 2026-11-20, 7 pages; Appendix A and CSV fixture |
| Premier, Manazel, Wintek price lists | pending; support via shared data model |
| Technical catalogs for every system/series | actual section codes, dimensions, deductions, assembly methods, cuts, allowable spans/weights |
| Reinforcement charts | shapes, compatible profiles, thickness, kg/m, stock length, lengths and prices |
| Hardware technical catalogs | load rating basis, size range, matching kit contents, direction and restrictions |
| Glass price matrix | type, thickness, treatment, raw vs ready-made double, supplier units and sheet sizes |
| IGU assembly costs | spacer, sealant, desiccant, gas, corner keys, labor, consumption rates |
| Mesh/pleated prices and dimensions | roll size, packing rules, hardware, compatibility |
| Banda construction drawings/photo and sample | exact nested geometry, additional glass and mesh arrangement, factory approval |
| Factory cutting setup | kerf, weld allowance, angle conventions, minimum usable remnant, actual stock lengths |
| Business rates | supplier discounts, labor, installation, transport, overhead, contingency, markup/margin, tax policy |
| Actual completed orders | validate quantity/cost deviations before claiming accuracy |
| Company details and logo | quotation branding, contact details, terms, quote numbering, default language |

Business assumptions must be configurable and sourced. Distinguish OWNER_INPUT, SUPPLIER_PRICE_LIST, MANUFACTURER_TECHNICAL_DOCUMENT, FACTORY_MEASUREMENT, and ESTIMATE_ASSUMPTION. Store reviewer/time/source. No unsafe default approvals. Exact Windows version, number of future concurrent users, and network/cloud backup preferences are not yet specified; default to single-user Windows local app and record this architecture assumption.

### Accuracy measurement before production use

Define separate errors for purchased bar counts, material categories, net glass area, total cost and final actual spend. Compare estimates against approved factory cut lists and actual purchase/issue receipts at matching price snapshots. Record absolute error and percentage error when denominator nonzero; use several sizes/types per verified system. A percentage goal (e.g. within 10% of actual total material cost) is a business target, not a guarantee. Missing inputs and changed prices are separate from formula error. An approved estimator must still not replace site measurement or engineering checks.

---

## 20. Codex handoff — first prompt to execute

Copy this document into the repository root as `WINX_Estimator_Pro_Codex_Spec.md` (or `docs/SPEC.md`), and supply source PDFs in a separate local folder. Then send Codex the following prompt:

```text
Read WINX_Estimator_Pro_Codex_Spec.md in full. It is the authoritative product
requirements and implementation specification for WINX Estimator Pro.
Inspect the current repository and environment. Preserve existing custom
components, props, contracts and unrelated working functionality.

Implement the application, not just a plan or a UI mockup. Start with Phase 0,
then work through Phase 1 and the first usable vertical slice of Phase 2.
Prioritize the owner-facing catalog manager and smart document onboarding
wizard in Phases 1 and 2A. Read Sections 12.1–12.4 and 13.1 carefully.
Implement manual editing, bulk updates and document-driven draft creation
with review and field evidence; the owner must not need source code or SQL.
Run the actual KRAFT LINE price import pilot using the supplied PDF and
Appendix A CSV fixture. Report technical recipe validation separately as blocked
until manufacturer data is supplied. Use isolated synthetic fixtures for engine tests.
No invented Craft prices, dimensions or manufacturing rules.
Use the phased acceptance criteria and the test matrix in the specification.
Create and maintain AGENTS.md, docs/IMPLEMENTATION_PLAN.md, docs/DECISIONS.md,
docs/ASSUMPTIONS.md and docs/PROGRESS.md. Use local SQLite persistence and a
deterministic typed calculation engine. Keep Arabic RTL and English LTR support.

Support data-driven brands/systems, separate glass and screen configurations,
immutable supplier price versions, and explicit provisional/verified gates.
Use the supplied Kompen price lists and the 195 m² fixture for reference, but
never fabricate missing technical deductions, reinforcement weights, load
ratings, material prices or manufacturing approvals. Keep uncertain data
editable and visible. Do not hardcode historical estimate totals.

Run tests and builds, fix errors, and leave a runnable repository. Provide
complete updated files and the exact Windows development/run instructions in
README.md. Report actual results, incomplete requirements and next steps.
Do not claim production readiness until the verified rule and approval criteria
are satisfied. Continue later phases from the documented progress without
restarting or replacing already working modules.
```

### Suggested follow-up prompt for later Codex sessions

```text
Read the specification, AGENTS.md, docs/PROGRESS.md, docs/DECISIONS.md and
existing tests. Inspect Git status and the current implementation. Continue the
next incomplete acceptance criteria, preserve the working components and API
contracts, add migrations and tests where necessary, and update the progress
document with evidence. Do not reinitialize the repository or replace the app.
```

## Revision history

| Version | Changes |
|---|---|
| 1.0 | Original full product and engineering requirements |
| 1.1 | Owner-first UI, self-service catalog CRUD and bulk updates, document-driven multi-brand onboarding, evidence/review and AI fallback, Craft Line pilot, early release priority and T33–T48 acceptance tests. Original domain, pricing, safety, reporting and architecture requirements retained. |

| 1.2 | Actual KRAFT LINE source and 90-record CSV fixture, source exceptions, price-only comparison and T49–T56. |


## Appendix A — Revision 1.2: Actual KRAFT LINE price-list onboarding pilot

### A.1 Source and actual extraction performed

- Supplier: AKSA EGYPT; brand as printed: KRAFT LINE (alias: Craft Line / كرافت لاين).
- File: `قائمة أسعار قطاعات كرافت ( تحديث 20-11-2026 ).pdf`; dated 2026-11-20; 7 pages.
- SHA-256: `1df279886850d13b4a298a14504ffa180f07fd5cdd00484d619bd670198faff6`.
- Companion fixture: `KRAFT_LINE_Catalog_2026-11-20.csv` (UTF-8 BOM, 90 draft price records; no production approval).
- Pages 1–6: 11 rows per page, 66 records directly parsed from the text layer, with both prices and source page/row. Page 7: eight rows × three color groups = 24 records transcribed from the table. This is a reference extraction, NOT proof that the Codex application importer has been implemented or tested. No OCR needed for this document.
- Preserve color groups white/beige, wood, gray/black. Do not invent separate price differences within a shared group. Currency EGP is a business-context assumption; make it visible and confirm. Price-per-bar divided by price-per-meter supports a 6 m inferred stock length on pages 1–6; do not mark as manufacturer-confirmed. Keep both printed prices; small rounding differences are expected; use printed bar price for full bar procurement.
- Page 7 does not explicitly specify selling unit or stock length. Preserve the numeric price in an unresolved-unit field, not as a verified per-meter or per-bar price. Ask the owner to confirm the unit in one bulk review operation.
- Page 7 repeats KL315 for two different products (كورنر CRP and برور 9 × 6). Never upsert by code alone; retain separate source row identities and flag the conflict before approval.
- Pages 4 and 6 print 41KL-S7 for the screen crosspiece, while page 2 prints KL-S741. Retain raw source and candidate separately; require human confirmation, do not silently merge.
- No steel weights, approved cutting deductions, permitted sash dimensions, detailed hardware mapping, glazing thickness compatibility or rail requirements were established by the supplied price list. Product section sketches are not a complete technical recipe.

### A.2 Actual white/beige sliding source rows (page 2)

| SKU candidate | Supplier item | EGP/m | EGP/bar |
|---|---|---:|---:|
| KL-S731 | حلق2 مجرى ببار5 سم | 147.43 | 884.58 |
| KL-S732 | حلق3 مجرى بدون بار | 157.16 | 942.97 |
| KL-S733 | حلق3 مجرى ببار5 سم | 188 | 1128 |
| KL-S735 | ضلفة جرار كبيرة | 149.37 | 896.21 |
| KL-S738 | باكتة سنجل جرار | 32.88 | 197.31 |
| KL-S737 | باكتة دبل جرار | 27.27 | 163.65 |
| KL-S336 | سكينة+ طبة | 44.17 | 265.00 |
| KL-S739 | ضلفة سلك كبيرة | 75.99 | 455.94 |
| KL-S514 | سقاس جرار | 114.30 | 685.81 |
| KL-S734 | حلق جرار3 ضلفه زجاج | 188.22 | 1129.32 |
| KL-S741 | سؤاس ضلفة سلك | 61.05 | 366.28 |

### A.3 Controlled comparison — not a complete KRAFT estimate

Use the previous Kompen chat estimate's assumed bar counts unchanged for a **price-only sensitivity scenario**, not a KRAFT manufacturing recipe. Those counts have not been validated by an approved cut list. No substitutions of unmatched rails/crosspieces are authorized.

| Functional role | KRAFT candidate SKU | Assumed bar count | KRAFT EGP/bar | KRAFT subtotal | Kompen subtotal |
|---|---|---:|---:|---:|---:|
| 3-track frame no trim | KL-S732 | 87 | 942.97 | 82,038.39 | 133,312.71 |
| Large sliding sash | KL-S735 | 122 | 896.21 | 109,337.62 | 186,944.26 |
| Double glazing bead | KL-S737 | 116 | 163.65 | 18,983.40 | 27,700.80 |
| Large sliding screen sash | KL-S739 | 61 | 455.94 | 27,812.34 | 43,639.40 |
| Interlock / طبة + سكينة | KL-S336 | 22 | 265.00 | 5,830.00 | 12,398.10 |
| Total matched scope | | 408 | | 244,001.75 | 403,995.27 |

Arithmetic benchmark: difference EGP 159,993.52 (39.60% of matched Kompen subtotal). A strictly hypothetical carry-forward of previous remaining material allowances EGP 354,201.52 yields EGP 598,203.27 (EGP 3,067.71/m² at 195 m²); do not present this as a completed KRAFT BOM, approved quote, savings guarantee or validated estimate. It carries over EGP 8,322.93 rail, EGP 4,081.28 screen crosspiece, EGP 75,720 steel, EGP 53,847.11 accessories/consumables and EGP 212,230.20 raw double-pane glass. These assumptions must remain separately labeled, editable, and excluded from verified calculations. Double glass assembly costs, labor, tax, transport, discounts and profit are excluded. The KRAFT screen crosspiece KL-S741 and auxiliary KL318 must not be treated as automatically equivalent to Kompen's screen crosspiece or aluminum running rail. Calculate a new BOM only after the required recipes and prices are approved.

### A.4 Mandatory real-document acceptance tests (additional to T01–T48)

- T49: ingest all 7 pages and reconcile 66 main rows + 24 auxiliary color-group records against the companion fixture; report partial extraction failures explicitly.
- T50: verify KL-S732 white/beige 157.16/m and 942.97/bar, wood 251.75/m and 1510.48/bar, gray/black 264.33/m and 1586/bar. No cross-color overwrite; use exact printed bar price.
- T51: flag KL315 duplicate names and 41KL-S7 code discrepancy, preserve evidence and block automatic merging; owner can resolve from the staging grid without coding.
- T52: page 7 unit unknown; no automatic verified cost conversion. Allow bulk unit confirmation and show before/after diff.
- T53: inferred 6 m stock length requires confirmation; separate printed prices from calculated price ratios. Test decimal accuracy.
- T54: price-only pilot reproduces the five matched subtotals and difference above from explicit scenario inputs, not hardcoded historical totals. Do not permit purchase or production output. Full cost remains incomplete until missing requirements are approved.
- T55: importer re-upload is idempotent by source hash plus row identity; update new prices as a new version; preserve old quote snapshot. Test owner correction and undo.
- T56: user can complete the review, confirm units, edit prices and add a technical document entirely through the UI. Missing verified rule data remains visible; no fake production-ready status.

Real source extraction reference prepared here; application tests T49–T56 are requirements for Codex to execute, not claims that the software passed them.

**End of specification.**
