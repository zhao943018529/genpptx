import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@genpptx/core': fileURLToPath(new URL('./packages/core/src/index.ts', import.meta.url)),
      '@genpptx/pptx-builder': fileURLToPath(
        new URL('./packages/pptx-builder/src/index.ts', import.meta.url)
      ),
      '@genpptx/ppt-jsx/jsx-runtime': fileURLToPath(
        new URL('./packages/ppt-jsx/src/jsx-runtime.ts', import.meta.url)
      ),
      '@genpptx/ppt-jsx/jsx-dev-runtime': fileURLToPath(
        new URL('./packages/ppt-jsx/src/jsx-dev-runtime.ts', import.meta.url)
      ),
      '@genpptx/ppt-jsx': fileURLToPath(
        new URL('./packages/ppt-jsx/src/index.ts', import.meta.url)
      )
    }
  },
  esbuild: {
    jsx: 'automatic',
    jsxImportSource: '@genpptx/ppt-jsx'
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: [
      'packages/**/__tests__/**/*.ts',
      'tests/unit/**/*.test.ts',
      'tests/ooxml/**/*.test.ts'
    ],
    coverage: {
      provider: 'v8',
      include: ['packages/core/src/**/*.ts'],
      exclude: ['**/*.d.ts'],
      thresholds: {
        lines: 80,
        statements: 80,
        branches: 70
      }
    }
  }
});
