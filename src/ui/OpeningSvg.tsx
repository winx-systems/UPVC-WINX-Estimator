// Visual opening preview (elevation seen from inside). Purely illustrative: it shows the
// configuration the user chose (family, leaves, screen, dimensions), not manufacturing geometry.
import type React from 'react';
import type { OpeningLine } from '../domain/types';

const FRAME = '#137a80';
const GLASS = '#d9eef3';
const SCREEN = '#9aa5a8';

export function OpeningSvg({ line, size = 220, lang = 'ar' }: { line: Pick<OpeningLine, 'family' | 'widthMm' | 'heightMm' | 'glassLeaves' | 'screenLeaves' | 'code'>; size?: number; lang?: 'ar' | 'en' }) {
  const W = Math.max(1, line.widthMm || 1);
  const H = Math.max(1, line.heightMm || 1);
  const pad = 28;
  const s = (size - pad * 2) / Math.max(W, H);
  const w = W * s;
  const h = H * s;
  const x0 = pad + (size - pad * 2 - w) / 2;
  const y0 = pad / 2 + (size - pad * 2 - h) / 2;
  const f = Math.max(4, Math.min(w, h) * 0.05);
  const leaves = Math.max(1, line.family === 'fixed' ? 1 : line.glassLeaves || 1);
  const lw = (w - 2 * f) / leaves;
  const panels: React.ReactElement[] = [];
  for (let i = 0; i < leaves; i++) {
    const lx = x0 + f + i * lw;
    const ly = y0 + f;
    const lh = h - 2 * f;
    panels.push(<rect key={`g${i}`} x={lx + 2} y={ly + 2} width={lw - 4} height={lh - 4} fill={GLASS} stroke={FRAME} strokeWidth={1.5} />);
    if (line.family === 'sliding') {
      const dir = i % 2 === 0 ? 1 : -1;
      const cx = lx + lw / 2;
      const cy = ly + lh / 2;
      panels.push(<path key={`a${i}`} d={`M ${cx - dir * lw * 0.22} ${cy} L ${cx + dir * lw * 0.22} ${cy} M ${cx + dir * lw * 0.22} ${cy} l ${-dir * 7} -5 M ${cx + dir * lw * 0.22} ${cy} l ${-dir * 7} 5`} stroke={FRAME} strokeWidth={1.6} fill="none" />);
    } else if (line.family === 'casement' || line.family === 'door' || line.family === 'tilt_turn') {
      const hingeLeft = i % 2 === 0;
      const hx = hingeLeft ? lx + 2 : lx + lw - 2;
      const ox = hingeLeft ? lx + lw - 2 : lx + 2;
      panels.push(<path key={`c${i}`} d={`M ${ox} ${ly + 2} L ${hx} ${ly + lh / 2} L ${ox} ${ly + lh - 2}`} stroke={FRAME} strokeDasharray="5 3" strokeWidth={1.2} fill="none" />);
      if (line.family === 'tilt_turn') panels.push(<path key={`t${i}`} d={`M ${lx + 2} ${ly + lh - 2} L ${lx + lw / 2} ${ly + 2} L ${lx + lw - 2} ${ly + lh - 2}`} stroke={FRAME} strokeDasharray="2 3" strokeWidth={1} fill="none" />);
    } else if (line.family === 'fixed') {
      panels.push(
        <text key="F" x={lx + lw / 2} y={ly + lh / 2 + 5} textAnchor="middle" fontSize={14} fill={FRAME} fontWeight={700}>
          {lang === 'ar' ? 'ثابت' : 'FIX'}
        </text>,
      );
    }
  }
  const screens = Math.min(line.screenLeaves || 0, leaves);
  for (let i = 0; i < screens; i++) {
    const lx = x0 + f + (leaves - 1 - i) * lw;
    panels.push(<rect key={`s${i}`} x={lx + 5} y={y0 + f + 5} width={lw - 10} height={h - 2 * f - 10} fill="url(#mesh)" stroke={SCREEN} strokeWidth={1} />);
  }
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${line.code} ${W}×${H}`}>
      <defs>
        <pattern id="mesh" width="5" height="5" patternUnits="userSpaceOnUse">
          <path d="M0 0 L5 5 M5 0 L0 5" stroke={SCREEN} strokeWidth={0.5} />
        </pattern>
      </defs>
      <rect x={x0} y={y0} width={w} height={h} fill="#fff" stroke={FRAME} strokeWidth={f} />
      {panels}
      <text x={x0 + w / 2} y={y0 + h + 18} textAnchor="middle" fontSize={11} fill="#4b6266" direction="ltr">
        {W} mm
      </text>
      <text x={x0 - 8} y={y0 + h / 2} textAnchor="middle" fontSize={11} fill="#4b6266" transform={`rotate(-90 ${x0 - 8} ${y0 + h / 2})`} direction="ltr">
        {H} mm
      </text>
    </svg>
  );
}
