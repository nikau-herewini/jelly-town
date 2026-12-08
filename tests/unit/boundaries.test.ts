import { expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

function sources(root: string): string[] {
  return readdirSync(root, {withFileTypes: true}).flatMap(f => {
    const path=join(root,f.name);
    return f.isDirectory()?sources(path):/\.[cm]?tsx?$/.test(f.name)?[path]:[];
  });
}
// Source-policy check, supplemented by emitted module and before-start browser audits.
test('the media path does not depend on a renderer, lab, or persistent general store',()=>{
  for (const file of [...sources('src'), ...sources('apps/client')]) {
    const text=readFileSync(file,'utf8').replace(/^\s*\/\/.*$/gm,'');
    expect(text,file).not.toMatch(/(?:from\s*|import\s*\(\s*)['"][^'"]*(?:\/tools\/|\/tests\/|\/workshop\/)/);
    if (!file.startsWith('src/rendering/')) expect(text,file).not.toMatch(/(?:from\s*|import\s*\(\s*)['"][^'"]*(?:\bthree\b|\/rendering\/)/);
    if (file.startsWith('apps/client/') || (/^src\/(?:ui|media|playback|jellyfin)\//.test(file) && file !== 'src/media/movie-building.ts')) {
      for (const [,id] of text.matchAll(/(?:from\s*|import\s*\(\s*)['"]([^'"]+)['"]/g)) {
        expect(id,file).not.toMatch(/(?:^|\/)(?:interaction(?:-review)?|generation|rendering|benchmark|workshop|tests?|fixtures?|tools|movie-building)(?:\/|\.|$)/);
      }
    }
    if (file.startsWith('src/generation/')) {
      expect(text,file).not.toMatch(/\b(?:window\.|document\.|fetch\s*\(|XMLHttpRequest|WebGLRenderingContext|Date\.now|Math\.random)/);
      for (const [,id] of text.matchAll(/(?:from\s*|import\s*\(\s*)['"]([^'"]+)['"]/g)) {
        expect(id,file).toMatch(/^\.\.?\//);
        expect(resolve(dirname(file),id).startsWith(resolve('src/generation')+sep),file).toBe(true);
      }
    }
    if (!file.startsWith('src/jellyfin/')) expect(text,file).not.toMatch(/(?:from\s*|import\s*\(\s*)['"](?:@jellyfin\/|axios)/);
    if (file.startsWith('src/ui/') || file.startsWith('src/playback/')) expect(text,file).not.toMatch(/from\s*['"][^'"]*\/jellyfin\//);
    expect(text,file).not.toMatch(/\bsessionStorage\b|\bindexedDB\b|\bcaches\.|\.serviceWorker\.register\b|\.storage\.getDirectory\b|document\.cookie/);
    if (file!=='src/jellyfin/storage.ts')expect(text,file).not.toMatch(/\blocalStorage\b/);
  }
});
