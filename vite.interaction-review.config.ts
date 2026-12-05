import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const local = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const modes = [['normal', 'Normal motion'], ['reduce', 'Reduced motion']] as const;
const views = [
  ['establishing', 'Street', 'Eye-level establishing view of the cinema street.'],
  ['preview', 'Door preview', 'Street and nearby cinema panel for The Copper Ticket.'],
  ['details', 'Film details', 'The Copper Ticket details panel shown in front of the street.'],
] as const;
const name = (mode: string, view: string) => `${mode}-${view}.jpg`;
const captures = modes.map(([mode, label]) => `
  <section id="${mode}" class="review-block" aria-labelledby="${mode}-title">
    <h2 id="${mode}-title">${label}</h2>
    <div class="capture-grid">
      ${views.map(([view, title, alt]) => {
        const src = `./captures/${name(mode, view)}`;
        return `<a href="${src}" data-capture="${label} / ${title}">
          <img src="${src}" width="1280" height="800" alt="${alt}">
          <span><b>${title}</b><small>1280 x 800</small></span>
        </a>`;
      }).join('\n')}
    </div>
  </section>`).join('\n');

export default defineConfig({
  root: local('./apps/interaction-review/'), base: './', publicDir: false,
  build: {
    outDir: local('./dist/p05-review/'), emptyOutDir: true, assetsInlineLimit: 0,
    license: { fileName: 'assets/notices.md' },
  },
  plugins: [{
    name: 'p05-human-review-only',
    transformIndexHtml: { order: 'post', handler: html => html.replace('<!-- review-captures -->', captures) },
    generateBundle(_options, bundle) {
      for (const [mode] of modes) for (const [view] of views) {
        const file = name(mode, view);
        let data: Buffer;
        try { data = readFileSync(local(`./dist/p05-fixture/${file}`)); }
        catch { this.error(`Missing ${file}. Produce the six P05 fixture captures before building the review aid.`); }
        if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8 || data.at(-2) !== 0xff || data.at(-1) !== 0xd9) {
          this.error(`Not a complete JPEG: ${file}`);
        }
        this.emitFile({ type: 'asset', fileName: `captures/${file}`, source: data });
      }
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        const modules = Object.keys(chunk.modules);
        if (modules.some(id => /\/(?:apps\/interaction\/(?:main|booth)\.|src\/jellyfin\/|node_modules\/(?:@jellyfin\/|axios\/)|tools\/p05\/)/.test(id))) {
          this.error('Sign-in or test code in the review aid');
        }
        if (chunk.isEntry && modules.some(id => /\/node_modules\/(?:react|react-dom|three)\/|\/src\/playback\//.test(id))) {
          this.error('Practice code must not load with the contact sheet');
        }
      }
    },
  }],
});
