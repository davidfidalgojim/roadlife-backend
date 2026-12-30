import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  {
    files: ['src/**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
  },
  {
    files: ['test/**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: {globals: {fetch: 'readonly', process: 'readonly', URL: 'readonly', Buffer: 'readonly', FormData: 'readonly', Blob: 'readonly', Response: 'readonly'}},
  },
]);
