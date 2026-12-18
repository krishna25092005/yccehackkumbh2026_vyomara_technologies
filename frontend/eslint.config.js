import jsxA11y from 'eslint-plugin-jsx-a11y';
import tsParser from '@typescript-eslint/parser';

/**
 * Accessibility checks only. This is deliberately not a general lint setup:
 * `npm run lint:a11y` should report things a keyboard or screen reader user
 * would hit, not style opinions about the rest of the codebase.
 */
export default [
  {
    files: ['src/**/*.{ts,tsx}'],
    // react-hooks is stubbed below, so its disable comments never fire here and
    // would otherwise all be reported as unused.
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2022,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: {
      'jsx-a11y': jsxA11y,
      // The codebase already carries react-hooks disable comments. We do not run
      // that plugin here, so register the rule as a no-op to keep those comments
      // resolvable instead of reporting them as unknown rules.
      'react-hooks': { rules: { 'exhaustive-deps': { create: () => ({}) } } },
    },
    rules: jsxA11y.flatConfigs.recommended.rules,
  },
];
