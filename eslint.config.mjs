// Strict project lint. Rules live here; inline disables are forbidden.
import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import unicorn from 'eslint-plugin-unicorn'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import jsxA11y from 'eslint-plugin-jsx-a11y'

const tsFiles = ['src/**/*.{ts,tsx}', 'preview/**/*.{ts,tsx}', 'test/**/*.ts']

const forbiddenDisables = [
  { selector: 'LineComment[value=/eslint-disable/]', message: 'Inline eslint-disable is forbidden; fix the code or the rule configuration.' },
  { selector: 'BlockComment[value=/eslint-disable/]', message: 'Inline eslint-disable is forbidden; fix the code or the rule configuration.' },
  { selector: 'LineComment[value=/@ts-ignore/]', message: '@ts-ignore is forbidden; fix the types.' },
  { selector: 'BlockComment[value=/@ts-ignore/]', message: '@ts-ignore is forbidden; fix the types.' },
  { selector: 'LineComment[value=/@ts-nocheck/]', message: '@ts-nocheck is forbidden; fix the types.' },
  { selector: 'TSAsExpression > TSAnyKeyword', message: 'Do not cast to any; model the type properly.' },
]

export default tseslint.config(
  { ignores: ['node_modules/**', 'lib/**', 'preview/dist/**', 'coverage/**', 'spikes/**', '.idea/**', 'docs/**'] },
  {
    files: ['**/*.{js,mjs}'],
    ...js.configs.recommended,
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-console': ['error', { allow: ['warn', 'error', 'log'] }], 'no-warning-comments': ['error', { terms: ['TODO', 'FIXME', 'HACK', 'XXX'], location: 'anywhere' }] },
  },
  ...tseslint.configs.strictTypeChecked.map(config => ({ ...config, files: tsFiles })),
  ...tseslint.configs.stylisticTypeChecked.map(config => ({ ...config, files: tsFiles })),
  { ...unicorn.configs.recommended, files: tsFiles },
  { ...react.configs.flat.recommended, files: tsFiles },
  { ...react.configs.flat['jsx-runtime'], files: tsFiles },
  { ...reactHooks.configs.flat['recommended-latest'], files: tsFiles },
  { ...jsxA11y.flatConfigs.recommended, files: tsFiles },
  {
    files: tsFiles,
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    settings: { react: { version: 'detect' } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-ignore': true, 'ts-nocheck': true, 'ts-expect-error': false }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/explicit-function-return-type': ['error', { allowExpressions: true, allowTypedFunctionExpressions: true, allowHigherOrderFunctions: true }],
      '@typescript-eslint/no-unnecessary-condition': 'off',
      '@typescript-eslint/no-non-null-assertion': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-alert': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-param-reassign': ['error', { props: false }],
      'no-plusplus': ['error', { allowForLoopAfterthoughts: true }],
      'no-else-return': ['error', { allowElseIf: false }],
      'no-return-assign': 'error',
      'no-sequences': 'error',
      'no-throw-literal': 'error',
      'no-useless-catch': 'error',
      'no-warning-comments': ['error', { terms: ['TODO', 'FIXME', 'HACK', 'XXX'], location: 'anywhere' }],
      'require-atomic-updates': 'error',
      complexity: ['error', 10],
      'max-depth': ['error', 4],
      'max-lines': ['error', { max: 300, skipBlankLines: false, skipComments: false }],
      'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true, IIFEs: true }],
      'max-nested-callbacks': ['error', 3],
      'max-params': ['error', 4],
      'max-statements': ['error', 25],
      'no-await-in-loop': 'error',
      'no-loop-func': 'error',
      'no-restricted-syntax': ['error',
        { selector: 'ForInStatement', message: 'for...in is forbidden; iterate Object.keys/entries explicitly.' },
        { selector: 'WithStatement', message: 'with is forbidden.' },
        { selector: 'LabeledStatement', message: 'Labels are forbidden; decompose the control flow.' },
        ...forbiddenDisables,
      ],
      'react/prop-types': 'off',
      'react/react-in-jsx-scope': 'off',
      'react/jsx-no-useless-fragment': 'error',
      'react/jsx-key': 'error',
      'react/jsx-no-constructed-context-values': 'error',
      'react/no-array-index-key': 'error',
      'react/no-unstable-nested-components': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'jsx-a11y/no-autofocus': 'off',
      'jsx-a11y/no-noninteractive-element-interactions': 'off',
      'unicorn/filename-case': ['error', { cases: { camelCase: true, pascalCase: true, kebabCase: true } }],
      'unicorn/no-null': 'off',
      'unicorn/prevent-abbreviations': 'off',
      'unicorn/no-array-callback-reference': 'off',
      'unicorn/no-array-for-each': 'off',
      'unicorn/prefer-top-level-await': 'off',
      'unicorn/no-process-exit': 'off',
      'unicorn/consistent-function-scoping': 'off',
      'unicorn/no-useless-undefined': 'off',
      'unicorn/explicit-length-check': 'off',
      'unicorn/prefer-ternary': 'off',
      'unicorn/no-negated-condition': 'off',
      'unicorn/no-nested-ternary': 'off',
      'unicorn/prefer-string-raw': 'off',
      'unicorn/prefer-single-call': 'off',
      'unicorn/switch-case-braces': 'off',
      'unicorn/prefer-global-this': 'off',
      'unicorn/prefer-string-replace-all': 'off',
      'unicorn/numeric-separators-style': 'off',
      'unicorn/prefer-at': 'off',
      'unicorn/catch-error-name': 'off',
    },
  },
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['node:*', 'react', 'react-dom', '@deepseek-ai/*', '**/host/**', '**/client/**', '../host/*', '../client/*'] }],
    },
  },
  {
    files: ['src/host/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['**/client/**', '../client/*', 'react', 'react-dom', '@deepseek-ai/dsh-client-*'] }],
    },
  },
  {
    files: ['src/client/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['node:*', '**/host/**', '../host/*', '@deepseek-ai/*'] }],
    },
  },
  {
    files: ['preview/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['**/host/**', '../src/host/*', 'node:*'] }],
    },
  },
)
