import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Two build targets share the exact same source:
//  - mode "desktop": multi-file build loaded by Electron (dist/)
//  - mode "beta":    single self-contained HTML file that opens directly in Chrome/Edge (dist-beta/)
export default defineConfig(({ mode }) => {
  const beta = mode === 'beta';
  return {
    base: './',
    plugins: [react(), ...(beta ? [viteSingleFile({ removeViteModuleLoader: true })] : [])],
    define: {
      __WINX_TARGET__: JSON.stringify(beta ? 'beta' : mode === 'desktop' ? 'desktop' : 'dev'),
      __WINX_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0'),
    },
    build: {
      outDir: beta ? 'dist-beta' : 'dist',
      emptyOutDir: true,
      assetsInlineLimit: beta ? 100_000_000 : 4096,
      chunkSizeWarningLimit: 20_000,
      target: 'es2022',
    },
    worker: { format: 'es' },
    server: { port: 5173, strictPort: true },
  };
});
