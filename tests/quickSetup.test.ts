// Engine behaviour behind the quick setup (TEST ONLY synthetic data).
import { describe, expect, it } from 'vitest';
import { runEstimate } from '../src/domain/engine';
import { rollLengthFromName, rollWidthFromName } from '../src/domain/quickDefaults';
import { line, project, settings, syntheticCatalog } from './fixtures';

const OPT = { asOf: '2026-12-01', now: '2026-12-01T10:00:00Z' };

describe('quick setup engine rules', () => {
  it('empty recipe values use the suggested hint only when the owner enabled it, as an assumption', () => {
    const { cat, systemId, recipe } = syntheticCatalog();
    for (const p of recipe.params) {
      p.value = null;
      p.source = null;
    }
    const single = { type: 'single' as const, mode: 'RAW_ASSEMBLY' as const, paneMaterialIds: [null], gapsMm: [], readyMadeMaterialId: null };
    const off = runEstimate(project({ lines: [line({ systemId, glazing: single })] }), cat, OPT);
    expect(off.gate).toBe('INCOMPLETE');
    const on = runEstimate(project({ lines: [line({ systemId, glazing: single })], settings: settings({ useSuggestedRecipeValues: true }) }), cat, OPT);
    expect(on.totals.missingLines).toBe(0);
    expect(on.gate).toBe('PROVISIONAL');
    const a = on.assumptions.find((x) => x.name === recipe.params.find((p) => p.suggested != null)!.name)!;
    expect(a.source).toBe('ESTIMATE_ASSUMPTION');
  });

  it('a glass layer with no item chosen uses the only glass item of that role', () => {
    const { cat, systemId, glassId } = syntheticCatalog();
    const r = runEstimate(project({ lines: [line({ systemId, glazing: { type: 'single', mode: 'RAW_ASSEMBLY', paneMaterialIds: [null], gapsMm: [], readyMadeMaterialId: null } })] }), cat, OPT);
    const g = r.lines.find((l) => l.kind === 'glass')!;
    expect(g.status).toBe('priced');
    expect(g.materialId).toBe(glassId);
  });

  it('an item priced per piece but counted in metres needs its piece length', () => {
    const { cat, systemId, glassId } = syntheticCatalog();
    const spline = cat.materials.find((m) => m.role === 'screen_spline')!;
    const pr = cat.prices.find((p) => p.materialId === spline.id)!;
    pr.unit = 'piece';
    const prj = project({ lines: [line({ systemId, glazing: { type: 'single', mode: 'RAW_ASSEMBLY', paneMaterialIds: [glassId], gapsMm: [], readyMadeMaterialId: null } })] });
    expect(runEstimate(prj, cat, OPT).lines.find((l) => l.role === 'screen_spline')!.status).toBe('missing_data');
    spline.stockLengthMm = 1000;
    spline.attrs = { assumed: { stockLengthMm: { note: 'TEST ONLY' } } };
    const r = runEstimate(prj, cat, OPT);
    const l = r.lines.find((x) => x.role === 'screen_spline')!;
    expect(l.status).toBe('priced');
    expect(Number(l.purchaseQty)).toBe(Math.ceil(Number(l.netQty)));
    expect(r.assumptions.some((a) => a.name === 'stockLengthMm' && a.source === 'ESTIMATE_ASSUMPTION')).toBe(true);
  });

  it('reads roll sizes printed in item names', () => {
    expect(rollWidthFromName('لفة سلك فايبر 120اكسا')).toBe(1200);
    expect(rollWidthFromName('لفة سلك فايبر 80سم اكسا')).toBe(800);
    expect(rollWidthFromName('لفة سلك فايبر 150 سم *20 متر اكسا')).toBe(1500);
    expect(rollLengthFromName('لفة سلك فايبر 150 سم *20 متر اكسا')).toBe(20000);
    expect(rollLengthFromName('لفة سلك فايبر 140 سم اكسا')).toBeNull();
  });
});
