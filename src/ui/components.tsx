// Small, accessible building blocks shared by all pages.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { matchKey } from '../domain/text';
import { fmtMoney } from '../domain/money';
import { useApp } from './app';
import { GATE, TECH } from './labels';
import type { EstimateGate, TechStatus } from '../domain/types';
import { desktopBridge } from '../data/storage';

export function Field({ label, hint, children, error }: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {error ? <span className="hint" style={{ color: 'var(--err)' }}>{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

/** Text input that commits on blur/Enter (keeps typing smooth and avoids a DB write per keystroke). */
export function TextInput({ value, onCommit, placeholder, className, type = 'text', ariaLabel, autoFocus }: { value: string; onCommit: (v: string) => void; placeholder?: string; className?: string; type?: string; ariaLabel?: string; autoFocus?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      className={`input ${className ?? ''}`}
      value={v}
      type={type}
      placeholder={placeholder}
      aria-label={ariaLabel}
      autoFocus={autoFocus}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setV(value);
      }}
    />
  );
}

/** Numeric input accepting Arabic or Western digits; empty -> null. */
export function NumInput({ value, onCommit, unit, min, integer, placeholder, ariaLabel, allowEmpty = true }: { value: number | string | null; onCommit: (v: string | null) => void; unit?: string; min?: number; integer?: boolean; placeholder?: string; ariaLabel?: string; allowEmpty?: boolean }) {
  const [v, setV] = useState(value == null ? '' : String(value));
  useEffect(() => setV(value == null ? '' : String(value)), [value]);
  const norm = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٫/g, '.').replace(/[,،\s]/g, '');
  const n = norm(v);
  const invalid = n !== '' && (!/^-?\d*(\.\d+)?$/.test(n) || (integer && !/^-?\d+$/.test(n)) || (min != null && Number(n) < min));
  const input = (
    <input
      className={`input num ${invalid ? 'invalid' : ''}`}
      inputMode="decimal"
      value={v}
      placeholder={placeholder}
      aria-label={ariaLabel}
      aria-invalid={invalid}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        if (invalid) return;
        const out = n === '' ? null : n;
        if (out === null && !allowEmpty) return;
        if (out !== (value == null ? null : String(value))) onCommit(out);
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
  return unit ? (
    <div className="input-unit">
      {input}
      <span className="unit">{unit}</span>
    </div>
  ) : (
    input
  );
}

export interface Option {
  value: string;
  label: string;
  hint?: string;
}

/** Searchable dropdown (type to filter, arrows + Enter to choose). */
export function Combo({ value, options, onChange, placeholder, allowEmpty, ariaLabel, emptyLabel }: { value: string | null; options: Option[]; onChange: (v: string | null) => void; placeholder?: string; allowEmpty?: boolean; ariaLabel?: string; emptyLabel?: string }) {
  const { t } = useApp();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const cur = options.find((o) => o.value === value);
  const list = useMemo(() => {
    const k = matchKey(q);
    const base = k ? options.filter((o) => matchKey(`${o.label} ${o.hint ?? ''}`).includes(k)) : options;
    return allowEmpty ? [{ value: '', label: emptyLabel ?? t('— بدون —', '— none —') }, ...base] : base;
  }, [q, options, allowEmpty, emptyLabel, t]);
  useEffect(() => {
    const on = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', on);
    return () => document.removeEventListener('mousedown', on);
  }, []);
  const choose = (o: Option) => {
    onChange(o.value === '' ? null : o.value);
    setOpen(false);
    setQ('');
  };
  return (
    <div className="combo" ref={ref}>
      <input
        className="input"
        role="combobox"
        aria-expanded={open}
        aria-controls={id}
        aria-label={ariaLabel}
        placeholder={cur ? cur.label : placeholder ?? t('اختر…', 'Choose…')}
        value={open ? q : cur?.label ?? ''}
        onFocus={() => {
          setOpen(true);
          setActive(0);
        }}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, list.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && open && list[active]) {
            e.preventDefault();
            choose(list[active]);
          } else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && (
        <div className="combo-list" id={id} role="listbox">
          {list.length === 0 && <div className="combo-opt muted">{t('لا توجد نتائج', 'No results')}</div>}
          {list.slice(0, 300).map((o, i) => (
            <div key={o.value + i} role="option" aria-selected={o.value === value} className={`combo-opt ${i === active ? 'active' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)} onMouseEnter={() => setActive(i)}>
              <span>{o.label}</span>
              {o.hint && <small>{o.hint}</small>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Select<T extends string>({ value, options, onChange, ariaLabel }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; ariaLabel?: string }) {
  return (
    <select className="select" value={value} aria-label={ariaLabel} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Modal({ title, onClose, children, wide, footer }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row">
          <h2 className="grow">{title}</h2>
          <button className="btn ghost sm" onClick={onClose} aria-label="close">
            ✕
          </button>
        </div>
        {children}
        {footer && <div className="row end" style={{ marginTop: 16 }}>{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; badge?: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((x) => (
        <button key={x.id} role="tab" aria-selected={value === x.id} className={`tab ${value === x.id ? 'active' : ''}`} onClick={() => onChange(x.id)}>
          {x.label} {x.badge}
        </button>
      ))}
    </div>
  );
}

export function Badge({ tone, children, title }: { tone: string; children: ReactNode; title?: string }) {
  return (
    <span className={`badge ${tone}`} title={title}>
      {children}
    </span>
  );
}

export function GateBadge({ gate }: { gate: EstimateGate }) {
  const { lang } = useApp();
  const g = GATE[gate];
  return <Badge tone={g.tone}>{g[lang]}</Badge>;
}

export function TechBadge({ status }: { status: TechStatus }) {
  const { lang } = useApp();
  const s = TECH[status];
  return <Badge tone={s.tone}>{s[lang]}</Badge>;
}

export function Money({ v, currency = 'ج.م' }: { v: string | null | undefined; currency?: string }) {
  if (v == null) return <span className="muted">—</span>;
  return (
    <span className="num">
      {fmtMoney(v)} <small className="muted">{currency}</small>
    </span>
  );
}

export function Help({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { t } = useApp();
  return (
    <span style={{ position: 'relative' }}>
      <button className="btn ghost sm" aria-label={t('مساعدة', 'Help')} onClick={() => setOpen((o) => !o)}>
        ؟
      </button>
      {open && (
        <div className="card small" style={{ position: 'absolute', zIndex: 20, width: 320, insetInlineStart: 0, top: '110%' }} onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </span>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: 36 }}>
      <div style={{ fontSize: 38 }}>{icon}</div>
      <h2>{title}</h2>
      <div className="muted">{children}</div>
    </div>
  );
}

/** Hidden file input + button. */
export function FileButton({ accept, onFile, children, className, multiple }: { accept: string; onFile: (f: File) => void; children: ReactNode; className?: string; multiple?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className={`btn ${className ?? ''}`} onClick={() => ref.current?.click()}>
        {children}
      </button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(e) => {
          for (const f of Array.from(e.target.files ?? [])) onFile(f);
          e.target.value = '';
        }}
      />
    </>
  );
}

/** Save bytes as a download (browser) or through the native dialog (desktop). */
export async function saveBytes(name: string, bytes: Uint8Array | string, mime = 'application/octet-stream'): Promise<boolean> {
  const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  const br = desktopBridge();
  if (br) return (await br.saveFile(name, data)) != null;
  const url = URL.createObjectURL(new Blob([data.slice().buffer], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(value * 100)}>
      <div style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

export function Confirm({ text, onYes, onNo, yes, danger }: { text: string; onYes: () => void; onNo: () => void; yes?: string; danger?: boolean }) {
  const { t } = useApp();
  return (
    <Modal
      title={t('تأكيد', 'Confirm')}
      onClose={onNo}
      footer={
        <>
          <button className="btn" onClick={onNo}>
            {t('إلغاء', 'Cancel')}
          </button>
          <button className={`btn ${danger ? 'danger' : 'primary'}`} onClick={onYes} autoFocus>
            {yes ?? t('نعم', 'Yes')}
          </button>
        </>
      }
    >
      <p>{text}</p>
    </Modal>
  );
}
