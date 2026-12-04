import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ mode }) => {
  const p06 = mode === 'p06' || mode === 'p06-fallback';
  const assetsDir = p06 ? 'p06-assets' : 'p01-assets';
  return {
    root: local('./apps/client/'), base: './', publicDir: false,
    define: p06 ? {
      __P06_OFFICIAL_HREF__: JSON.stringify(mode === 'p06-fallback'
        ? './stock.html#/dashboard' : './official/index.html#/dashboard'),
    } : undefined,
    build: {
      outDir: local(p06 ? './dist/p06/' : './dist/client/'),
      emptyOutDir: true,
      assetsDir,
      license: { fileName: assetsDir + '/notices.md' },
      manifest: !p06,
      rolldownOptions: {
        input: local(p06 ? './apps/client/index.html' : './apps/client/p01.html'),
        output: { codeSplitting: { groups: [
          { name: 'sdk-transport', test: /node_modules\/(?:@jellyfin\/sdk|axios)\// },
        ] } },
      },
    },
    plugins: [{
      name: 'validation-build-inventory',
      apply: 'build',
      writeBundle(_opts, bundle) {
        const chunks = [];
        for (const entry of Object.values(bundle)) {
          if (entry.type !== 'chunk') continue;
          const ids = Object.keys(entry.modules);
          if (ids.some(id => /\/(?:apps\/workshop|docs\/validation|tests|tools|src\/(?:rendering|generation)|node_modules\/(?:three|@playwright|vitest))\//.test(id))) {
            this.error('Non-client module in the validation build');
          }
          chunks.push({
            file: entry.fileName, bytes: Buffer.byteLength(entry.code), gzip: gzipSync(entry.code).length,
            sha256: createHash('sha256').update(entry.code).digest('hex'), imports: entry.imports, lazy: entry.dynamicImports,
          });
        }
        if (!p06) writeFileSync(local('./dist/p01-build.json'), JSON.stringify(chunks, null, 2) + '\n');
      },
    }],
  };
});
