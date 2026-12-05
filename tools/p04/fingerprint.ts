import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// All possible local sources/assets of the diagnostic. Pin the runner separately by commit.
export function inputDigest(root: string) {
  const h=createHash('sha256');
  function tree(dir: string): string[] {
    return readdirSync(join(root,dir),{withFileTypes:true}).flatMap(e=>{
      const path=dir+'/'+e.name; if(e.isDirectory())return tree(path);
      if(!e.isFile())throw Error('Unexpected build input type'); return [path];
    });
  }
  const paths=[...tree('apps/benchmark'), ...tree('src'), ...tree('apps/workshop/fixtures/art'), 'apps/workshop/fixtures/art-manifest.ts',
    'apps/interaction-review/leader.mp4','tools/p04/prints.ts','tools/p04/fingerprint.ts','vite.benchmark.config.ts','package-lock.json','package.json','.node-version'];
  for(const path of paths.sort())h.update(path).update('\0').update(createHash('sha256').update(readFileSync(join(root,path))).digest());
  return h.digest('hex');
}
