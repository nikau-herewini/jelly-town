import { defineConfig } from 'vite';
import { inputDigest } from './tools/p05/fingerprint.ts';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
export default defineConfig({
  root: local('./apps/interaction/'), base: './', publicDir: false,
  build: {
    outDir: local('./dist/p05/'), emptyOutDir: true, assetsDir: 'p05-assets',
    license: { fileName: 'p05-assets/notices.md' },
    rolldownOptions: {
      input: local('./apps/interaction/p05.html'),
      output: { codeSplitting: { groups: [
        { name: 'three-world', test: /node_modules\/three\// },
        { name: 'sdk-transport', test: /node_modules\/(?:@jellyfin\/sdk|axios)\// },
      ] } },
    },
  },
  plugins: [{ name: 'picture-booth-inventory', writeBundle(_options, bundle) {
    const chunks = Object.values(bundle).flatMap(b => {
      if (b.type !== 'chunk') return [];
      const ids = Object.keys(b.modules);
      if (ids.some(id => /\/(?:apps\/workshop|tests|tools|docs\/validation)\//.test(id))) this.error('Fixture in P05 entry');
      return [{ file: b.fileName, sha256: createHash('sha256').update(b.code).digest('hex'), bytes: Buffer.byteLength(b.code),
        imports: b.imports, lazy: b.dynamicImports, three: ids.some(id => id.includes('/node_modules/three/')) }];
    });
    if (!chunks.some(c => c.three)) this.error('Missing optional renderer');
    writeFileSync(local('./dist/p05-build.json'), JSON.stringify(chunks, null, 2) + '\n');
    writeFileSync(local('./dist/p05-source.json'), JSON.stringify({ sha256: inputDigest(local('./')) }) + '\n');
  } }],
});
