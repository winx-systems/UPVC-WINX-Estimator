# AGENTS.md — rules for changing WINX Estimator Pro

Read `WINX_Estimator_Pro_Codex_Spec_V1.2.md` first; it is authoritative. These rules are binding.

## Never

- **Never invent supplier prices, pack sizes, stock lengths, deductions, overlaps or any engineering value.**
  Missing data stays `null` and is surfaced as a diagnostic. Suggested values are hints that are only applied
  by an explicit owner action and are always recorded with source `ESTIMATE_ASSUMPTION`.
- Never present an estimate built on draft or assumed rules as a production cut list. `productionAllowed` is
  true only for `VERIFIED_ESTIMATE` + detailed mode + verified recipes.
- Never modify, rename or delete files in `Branding/`, `UPVC Pannels & accessories Price List/`,
  `KRAFT_LINE_Catalog_2026-11-20.csv` or the spec. Brand assets in `src/brand/assets` are derived by
  `scripts/make_brand_assets.py` (resampling only — no redrawing, recolouring or cropping of the mark).
- Never commit databases, backups (`.winxbackup`), project files (`.winxproject`), API keys or secrets.
- Never ship supplier data inside a build. Prices enter only through the user's own imports or edits.
- Never use `eval`/`Function` for formulas. Recipes use the typed JSON AST in `src/domain/dsl.ts`;
  text formulas go through `src/domain/exprParse.ts`.
- Never put model identifiers in commits, code or docs.

## Always

- Money and quantities are `decimal.js` values serialised as decimal strings. No floating-point money.
- Geometry is in millimetres.
- Prices are versioned: a change creates a new `PriceRecord`; old ones are superseded, never edited.
  Saved estimates and quotes are frozen snapshots.
- Schema changes go through a new entry in `MIGRATIONS` (`src/data/db.ts`). Never edit a shipped migration.
  The app backs up the database before migrating and before a new version starts.
- New UI text is Arabic-first with an English equivalent via `t(ar, en)`. Layout must work RTL.
- Matching imported rows to existing materials uses brand + code + colour + name — never code alone.
- Keep `src/domain` free of DOM, storage and UI imports so it stays unit-testable.

## Before you push

```bash
npm run typecheck && npm test
```

```bash
npm run build && node scripts/smoke-beta.mjs
```

The real-document tests in `tests/importer.real.test.ts` and `tests/services.real.test.ts` must stay green;
they encode the accuracy contract for the KRAFT, KOMPEN and accessories price lists (spec appendix A.4).

Update `docs/PROGRESS.md` and `CHANGELOG.md` with what changed, and record any non-obvious choice in
`docs/DECISIONS.md` and any assumption in `docs/ASSUMPTIONS.md`.
