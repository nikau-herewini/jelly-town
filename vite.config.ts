import { defineConfig, normalizePath } from 'vite';
import { fileURLToPath } from 'node:url';
import { isAbsolute, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const repo = local('./');
function moduleName(id: string) {
  const path = id.replace(/^\0/, '');
  return isAbsolute(path) ? normalizePath(relative(repo, path)) : `virtual:${path}`;
}

function mediaModule(id: string) {
  const path = id.split('?')[0];
  // Do not allow diagnostics, fixtures, or world code even if they live next to media code.
  if (/(?:^|[/._-])(?:tests?|fixtures?|workshop|benchmark|tools|world|generation|rendering|interaction|street|webgl|renderer)(?:[/._-]|$)/i.test(path)) return false;
  return path === 'apps/client/index.html' ||
    /^apps\/client\/(?!main\.tsx$|p01\.html$).+\.[cm]?[jt]sx?$/.test(path) ||
    (/^src\/(?:jellyfin|media|playback|ui)\//.test(path) && path !== 'src/media/movie-building.ts') ||
    /^node_modules\/(?:@jellyfin\/sdk|axios|hls\.js|react|react-dom|scheduler)\//.test(path) ||
    /^virtual:(?:commonjsHelpers\.js|vite\/(?:preload-helper|modulepreload-polyfill)\.js|rolldown(?:\/runtime\.js|:runtime))$/.test(path);
}

export default defineConfig(({ mode }) => {
  const p01 = mode === 'p01';
  const p06 = mode === 'p06' || mode === 'p06-fallback';
  const production = !p01 && !p06;
  const target = p01 ? 'p01' : p06 ? 'p06' : 'client';
  const assetsDir = `${target}-assets`;
  const assetPattern = new RegExp(`^${assetsDir}/[\\w-]+-[\\w-]{8,}\\.(?:css|js)$`);
  const styleDependencies = new Set<string>();
  return {
    root: local('./apps/client/'), base: './', publicDir: false,
    define: p01 ? undefined : {
      __JELLY_TOWN_PRODUCTION__: JSON.stringify(production),
      __JELLY_TOWN_OFFICIAL_HREF__: JSON.stringify(mode === 'p06-fallback'
        ? './stock.html#/dashboard' : './official/index.html#/dashboard'),
    },
    css: production ? { postcss: { plugins: [{
      postcssPlugin: 'media-style-dependencies',
      OnceExit(_root: unknown, { result }: { result: { messages: { type: string; file?: string }[] } }) {
        for (const message of result.messages) {
          if (message.type === 'dependency' && message.file) styleDependencies.add(message.file);
        }
      },
    }] } } : undefined,
    build: {
      outDir: local(`./dist/${target}/`),
      emptyOutDir: true,
      assetsDir,
      assetsInlineLimit: production ? 0 : undefined,
      license: { fileName: assetsDir + '/notices.md' },
      manifest: p01,
      rolldownOptions: {
        input: local(p01 ? './apps/client/p01.html' : './apps/client/index.html'),
        output: { codeSplitting: { groups: [
          { name: 'sdk-transport', test: /node_modules\/(?:@jellyfin\/sdk|axios)\// },
        ] } },
      },
    },
    plugins: [{
      name: 'p06-diagnostic-document',
      apply: 'build',
      transformIndexHtml(html) {
        return p06 ? html
          .replace('data-jelly-town-entry="client"', 'data-jelly-town-entry="p06"')
          .replace('<title>Jelly Town</title>', '<title>Jelly Town - P06 drop-in validation</title>') : html;
      },
    }, {
      name: 'media-build-boundaries',
      apply: 'build',
      generateBundle: {
        order: 'post',
        handler(_opts, bundle) {
          if (production) {
            // Check the full graph, including lazy modules and CSS @import dependencies.
            for (const rawId of new Set([...this.getModuleIds(), ...styleDependencies])) {
              const id = moduleName(rawId);
              if (!mediaModule(id)) this.error(`Non-media module in the client build: ${id}`);
            }
            for (const [file, entry] of Object.entries(bundle)) {
              if (file !== 'index.html' && file !== `${assetsDir}/notices.md` && !assetPattern.test(file)) {
                this.error(`Unexpected client output: ${file}`);
              }
              if (entry.type !== 'chunk') {
                if (file.endsWith('.js')) this.error(`Untracked client script: ${file}`);
                continue;
              }
              for (const id of Object.keys(entry.modules).map(moduleName)) {
                if (!mediaModule(id)) this.error(`Non-media module in the client output: ${id}`);
              }
              for (const edge of [...entry.imports, ...entry.dynamicImports]) {
                if (bundle[edge]?.type !== 'chunk') this.error(`External client chunk import: ${edge}`);
              }
            }
          } else {
            for (const entry of Object.values(bundle)) {
              if (entry.type !== 'chunk') continue;
              if (Object.keys(entry.modules).some(id => /\/(?:apps\/workshop|docs\/validation|tests|tools|src\/(?:rendering|generation)|node_modules\/(?:three|@playwright|vitest))\//.test(id))) {
                this.error('Non-client module in the validation build');
              }
            }
          }
        },
      },
      writeBundle(_opts, bundle) {
        if (p06) return;
        const chunks = Object.keys(bundle).sort().flatMap(file => {
          const entry = bundle[file];
          if (entry.type !== 'chunk') return [];
          return [{
            file, bytes: Buffer.byteLength(entry.code), gzip: gzipSync(entry.code).length,
            sha256: createHash('sha256').update(entry.code).digest('hex'),
            modules: Object.keys(entry.modules).map(moduleName).sort(),
            imports: [...entry.imports].sort(), lazy: [...entry.dynamicImports].sort(),
          }];
        });
        writeFileSync(local(`./dist/${target}-build.json`), JSON.stringify(chunks, null, 2) + '\n');
      },
    }],
  };
});
