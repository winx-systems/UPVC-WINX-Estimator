import { defineConfig } from 'vitest/config';
export default defineConfig({
  define: { __WINX_TARGET__: JSON.stringify('test'), __WINX_VERSION__: JSON.stringify('test') },
  test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
});
