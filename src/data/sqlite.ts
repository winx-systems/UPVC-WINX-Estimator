// sql.js loader. The inline build embeds the WASM binary, so the same code runs
// in Node tests, the single-file HTML beta and Electron without extra files.
import type { SqlJsStatic } from 'sql.js';

let p: Promise<SqlJsStatic> | null = null;
export function loadSqlJs(): Promise<SqlJsStatic> {
  if (!p) {
    p = (async () => {
      const mod = (await import('sql.js/dist/sql-wasm-inline.js')) as unknown as { default?: (o?: object) => Promise<SqlJsStatic> } & ((o?: object) => Promise<SqlJsStatic>);
      const init = (mod.default ?? mod) as (o?: object) => Promise<SqlJsStatic>;
      return init();
    })();
    p.catch(() => (p = null));
  }
  return p;
}
