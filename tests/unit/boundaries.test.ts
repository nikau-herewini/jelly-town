import { expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

function sources(root: string): string[] {
  return readdirSync(root, {withFileTypes: true}).flatMap(f => {
    const path=join(root,f.name);
    return f.isDirectory()?sources(path):/\.[cm]?tsx?$/.test(f.name)?[path]:[];
  });
}
// Source-policy check, supplemented by emitted module and before-start browser audits.
test('the P01 media path does not depend on a renderer, lab, or persistent general store',()=>{
  for (const file of [...sources('src'), ...sources('apps/client')]) {
    const text=readFileSync(file,'utf8').replace(/^\s*\/\/.*$/gm,'');
    expect(text,file).not.toMatch(/(?:from\s*|import\s*\(\s*)['"][^'"]*(?:\/tools\/|\/tests\/|\/workshop\/|\bthree\b)/);
    if (!file.startsWith('src/jellyfin/')) expect(text,file).not.toMatch(/(?:from\s*|import\s*\(\s*)['"](?:@jellyfin\/|axios)/);
    if (file.startsWith('src/ui/') || file.startsWith('src/playback/')) expect(text,file).not.toMatch(/from\s*['"][^'"]*\/jellyfin\//);
    expect(text,file).not.toMatch(/\bsessionStorage\b|\bindexedDB\b|\bcaches\.|\.serviceWorker\.register\b|\.storage\.getDirectory\b|document\.cookie/);
    if (file!=='src/jellyfin/storage.ts')expect(text,file).not.toMatch(/\blocalStorage\b/);
  }
});
