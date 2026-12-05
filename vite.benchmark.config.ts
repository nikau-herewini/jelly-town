// Separate static laboratory. Nothing here is installed into a Jellyfin webroot.
import { defineConfig } from 'vite';
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { relative } from 'node:path';
import { prints } from './tools/p04/prints.ts';
import { inputDigest } from './tools/p04/fingerprint.ts';
const root=fileURLToPath(new URL('.',import.meta.url)), sha256=inputDigest(root);
export default defineConfig({
  root:root+'apps/benchmark',base:'./', publicDir:false, define:{__P04_SOURCE__:JSON.stringify(sha256)},
  build:{outDir:root+'dist/p04', emptyOutDir:true,assetsInlineLimit:0,license:{fileName:'assets/notices.md'},
    rolldownOptions:{output:{codeSplitting:{groups:[{name:'graphics',test:/node_modules\/three\//}]}}}},
  plugins:[{name:'measure-built-benchmark',apply:'build',
    generateBundle(){for(const print of prints(root))this.emitFile({type:'asset',fileName:`art/${print.id}.png`,source:print.bytes});},
    writeBundle(_,bundle){
      const manifest=[];
      for(const v of Object.values(bundle)){
        if(v.type!=='chunk')continue;
        const ids=Object.keys(v.modules).map(id=>relative(root,id));
        if(ids.some(id=>/^(?:src\/(?:jellyfin|playback|ui)\/|apps\/(?:client|interaction)\/|tools\/|tests\/|node_modules\/(?:@jellyfin|axios|hls\.js|@playwright|react(?:-dom)?)\/)/.test(id)))this.error('Unexpected media or dev dependency in benchmark');
        manifest.push({file:v.fileName,bytes:Buffer.byteLength(v.code),sha256:createHash('sha256').update(v.code).digest('hex'),three:ids.some(id=>/^node_modules\/three\//.test(id)),imports:v.imports,lazy:v.dynamicImports});
      }
      writeFileSync(root+'dist/p04-build.json',JSON.stringify(manifest.sort((a,b)=>a.file<b.file?-1:1),null,2)+'\n');
      writeFileSync(root+'dist/p04-source.json',JSON.stringify({sha256})+'\n');
    }}],
});
