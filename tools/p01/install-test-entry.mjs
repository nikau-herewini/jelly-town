// Add test assets only. Do not replace the stock index, install to an arbitrary path, or deploy a release.
import { constants, copyFileSync, readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { requireLab, verifyIdentity, readPrivate } from './lab-guard.mjs';
const dir=requireLab();await verifyIdentity(dir,readPrivate(dir,'accounts.json'));
const web=realpathSync(join(dir,'sysroot/usr/share/jellyfin/web'));
if (!web.startsWith(dir+'/') || !existsSync(join(web,'index.html'))) throw Error('Unexpected stock web root.');
const assetDir=join(web,'p01-assets');const marker=join(dir,'p01-entry-owned');
if(!existsSync(marker)) {
  if(existsSync(assetDir)||existsSync(join(web,'p01.html'))) throw Error('Web asset name collision.');
  mkdirSync(assetDir); writeFileSync(marker,'p01\n',{flag:'wx',mode:0o600});
}
if(realpathSync(assetDir)!==assetDir) throw Error('Unexpected asset directory.');
for(const name of readdirSync('dist/client/p01-assets')) {
  if(!/^[\w.-]+$/.test(name)) throw Error('Unexpected asset name.');
  const dst=join(assetDir,name),src=join('dist/client/p01-assets',name);
  if(!existsSync(dst)) copyFileSync(src,dst,constants.COPYFILE_EXCL);
  else if(name==='notices.md') copyFileSync(src,dst);
  else if(!readFileSync(src).equals(readFileSync(dst))) throw Error('Hash-named asset collision.');
}
copyFileSync('dist/client/p01.html',join(web,'p01.html'));
console.log('Built entry available alongside the original index at /web/p01.html.');
