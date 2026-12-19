import { readFile } from 'node:fs/promises';
import { kinds, pagePath } from './src/marketing/routes';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'local-license-files',
      configureServer(server) {
        // Im Produktionsbuild schreibt postbuild.mjs dieselben beiden Dateien.
        server.middlewares.use((request, response, next) => {
          const file =
            request.url === '/licenses/LICENSE'
              ? 'LICENSE'
              : request.url === '/licenses/THIRD-PARTY.txt'
                ? 'licenses/THIRD-PARTY.txt'
                : null;
          if (!file) return next();
          readFile(file).then((data) => {
            response.setHeader('Content-Type', 'text/plain; charset=utf-8');
            response.end(data);
          }, next);
        });
      },
    },
  ],
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', 'module', 'browser', 'development|production'] },
  optimizeDeps: { exclude: ['mupdf'], include: ['@huggingface/transformers', 'onnxruntime-web'] },
  server: {
    host: '127.0.0.1',
    port: 5175,
    headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' },
  },
  build: {
    assetsDir: 'app/assets',
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 3000,
    rollupOptions: {
      input: [
        ...(process.env.VERIFY === '1' ? [resolve('app/qa/index.html')] : []),
        resolve('index.html'),
        resolve('app/index.html'),
        ...['de', 'it', 'en'].flatMap((l) => kinds.map((k) => resolve(`.${pagePath(l, k)}index.html`))),
      ],
    },
  },
  worker: { format: 'es' },
});
