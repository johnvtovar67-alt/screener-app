import js from '@eslint/js';
import globals from 'globals';
import bindings from './tools/eslint-production-bindings.mjs';
export default [{
  files: ['lib/**/*.{js,jsx}', 'pages/**/*.{js,jsx}', 'components/**/*.{js,jsx}', 'src/**/*.{js,jsx}', 'data/**/*.{js,jsx}'],
  ...js.configs.recommended,
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } }, globals: {...globals.node, ...globals.browser, ...globals.es2024} },
  plugins: { bindings },
  rules: { 'no-undef': 'error', 'no-unused-vars': 'off', 'bindings/valid-imports': 'error', 'bindings/jsx-bindings': 'error' }
}];
