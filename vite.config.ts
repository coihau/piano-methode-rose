/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages phục vụ app tại https://<user>.github.io/piano-methode-rose/
export const REPO_BASE = '/piano-methode-rose/';

export default defineConfig({
  base: REPO_BASE,
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
