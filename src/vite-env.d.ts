/// <reference types="vite/client" />
declare const __WINX_TARGET__: 'beta' | 'desktop' | 'dev' | 'test';
declare const __WINX_VERSION__: string;
declare module 'pdfjs-dist/build/pdf.worker.min.mjs';
declare module 'pdfjs-dist/legacy/build/pdf.mjs';

declare module 'sql.js/dist/sql-wasm-inline.js' {
  import type initSqlJs from 'sql.js';
  const init: typeof initSqlJs;
  export default init;
}

declare module '*.png' {
  const url: string;
  export default url;
}
