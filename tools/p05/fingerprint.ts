// Do not rely on mtimes: the lab or checkout can move between containers.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function inputDigest(root: string) {
  const hash = createHash('sha256');
  function files(dir: string): string[] {
    return readdirSync(join(root, dir), { withFileTypes: true }).flatMap(d => {
      const f = dir + '/' + d.name;
      if (d.isDirectory()) return files(f);
      if (!d.isFile()) throw Error('Unexpected source file type');
      return [f];
    });
  }
  const paths = [...files('apps/interaction'), ...files('src'), '.node-version', 'package.json', 'package-lock.json',
    'vite.interaction.config.ts', 'tools/p05/fingerprint.ts'].sort();
  for (const f of paths) hash.update(f).update('\0').update(createHash('sha256').update(readFileSync(join(root, f))).digest());
  return hash.digest('hex');
}
