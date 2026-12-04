// P03 survey only. The P01/P06 media entries and P02 gallery have separate build graphs.
import { defineConfig } from 'vite';
import { copyFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { relative } from 'node:path';
const root = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  root: root + 'apps/workshop',
  base: './',
  publicDir: false,
  build: {
    outDir: root + 'dist/street-workshop',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    license: { fileName: 'assets/notices.md' },
    rolldownOptions: {
      input: root + 'apps/workshop/street.html',
      output: { codeSplitting: { groups: [{ name: 'street-engine', test: /node_modules\/three\// }] } },
    },
  },
  plugins: [
    {
      name: 'street-workshop-boundaries',
      apply: 'build',
      writeBundle(_, bundle) {
        const chunks = [];
        for (const v of Object.values(bundle)) {
          if (v.type !== 'chunk') continue;
          const ids = Object.keys(v.modules);
          if (
            ids.some((id) =>
              /\/(?:apps\/client|tools|tests|src\/(?:jellyfin|playback|ui)|node_modules\/(?:@jellyfin|hls\.js|axios|@playwright|react-dom))\//.test(
                id,
              ),
            )
          )
            this.error('Media client or test dependency in street Workshop');
          chunks.push({
            file: v.fileName,
            modules: ids
              .filter((id) => id.startsWith(root))
              .map((id) => relative(root, id))
              .sort(),
          });
        }
        writeFileSync(root + 'dist/p03-build.json', JSON.stringify(chunks, null, 2) + '\n');
      },
      closeBundle() {
        copyFileSync(root + 'dist/street-workshop/street.html', root + 'dist/street-workshop/index.html');
      },
    },
  ],
});
