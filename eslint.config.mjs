import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/node_modules/**',
      '**/test-results/**',
      'packages/html-parser/src/**/__mocks__/**'
    ]
  },
  {
    linterOptions: {
      reportUnusedDisableDirectives: 'off'
    }
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: {
      globals: globals.node
    }
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.jest
      }
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      'no-empty': 'off',
      'no-undef': 'off'
    }
  },
  {
    files: ['packages/pptx-builder/src/preset-color-val.ts'],
    rules: {
      'no-loss-of-precision': 'off'
    }
  },
  {
    files: [
      'packages/html-parser/src/**/*.{ts,tsx}',
      'packages/pptx-builder/src/**/*.{ts,tsx}',
      'packages/ppt-jsx/src/jsx-runtime.ts'
    ],
    rules: {
      '@typescript-eslint/ban-ts-comment': 'off',
      '@typescript-eslint/no-duplicate-enum-values': 'off',
      '@typescript-eslint/no-namespace': 'off',
      '@typescript-eslint/no-unsafe-function-type': 'off',
      '@typescript-eslint/no-unused-expressions': 'off',
      'no-case-declarations': 'off',
      'no-cond-assign': 'off',
      'no-constant-condition': 'off',
      'no-control-regex': 'off',
      'no-debugger': 'off',
      'no-empty-pattern': 'off',
      'no-extra-boolean-cast': 'off',
      'no-fallthrough': 'off',
      'no-self-assign': 'off',
      'no-useless-assignment': 'off',
      'no-useless-escape': 'off',
      'no-var': 'off',
      'prefer-const': 'off'
    }
  }
);
