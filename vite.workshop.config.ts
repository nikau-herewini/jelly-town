// Independent development entry; there is no production import of this app.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { relative } from 'node:path';
import { writeFileSync } from 'node:fs';
const root = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL('./apps/workshop/', import.meta.url)),
  base: './',
  publicDir: false,
  build: {
    outDir: fileURLToPath(new URL('./dist/workshop/', import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    license: { fileName: 'assets/notices.md' },
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'preview-engine', test: /node_modules\/three\// }] } },
    },
  },
  plugins: [
    {
      name: 'p02-workshop-boundary',
      apply: 'build',
      writeBundle(_, bundle) {
        const rows = [];
        for (const f of Object.values(bundle))
          if (f.type === 'chunk') {
            const modules = Object.keys(f.modules);
            if (
              modules.some((id) =>
                /\/(?:apps\/client|src\/(?:jellyfin|playback)|tools|tests|node_modules\/(?:@jellyfin|axios|hls\.js|@playwright))\//.test(
                  id,
                ),
              )
            )
              this.error('Unexpected media/lab dependency in Workshop');
            rows.push({
              file: f.fileName,
              bytes: Buffer.byteLength(f.code),
              modules: modules
                .filter((id) => id.startsWith(root))
                .map((id) => relative(root, id))
                .sort(),
            });
          }
        writeFileSync(root + 'dist/p02-build.json', JSON.stringify(rows, null, 2) + '\n');
      },
    },
  ],
});
