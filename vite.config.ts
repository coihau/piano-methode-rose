/// <reference types="vitest/config" />
import { createReadStream, existsSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages phục vụ app tại https://<user>.github.io/piano-methode-rose/
export const REPO_BASE = '/piano-methode-rose/';

/** Chỉ lúc dev: phục vụ ảnh cắt từ sách (source/crops/, không vào git, không vào bản build) cho trang #/proof. */
function bookCrops(): Plugin {
  const dir = join(import.meta.dirname, 'source', 'crops');
  return {
    name: 'book-crops',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__crops', (req, res, next) => {
        const rel = normalize(decodeURIComponent((req.url ?? '').split('?')[0])).replace(/^[\\/]+/, '');
        const file = join(dir, rel);
        if (!file.startsWith(dir) || !existsSync(file)) return next();
        res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : 'image/jpeg');
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  base: REPO_BASE,
  plugins: [react(), bookCrops()],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
