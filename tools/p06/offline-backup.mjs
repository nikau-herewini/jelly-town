// Development only: strict content inventory of stopped, synthetic server state.
// Return counts and an opaque digest, not database bytes, names or private settings.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

export function stateInventory(root) {
  const stat = lstatSync(root);
  if (
    realpathSync(root) !== root ||
    !stat.isDirectory() ||
    stat.uid !== process.getuid() ||
    stat.mode & 0o077
  ) {
    throw Error('Unsafe offline inventory root');
  }
  const rows = [];
  let files = 0;
  function walk(relative) {
    const path = join(root, relative),
      s = lstatSync(path);
    if (s.uid !== process.getuid()) throw Error('Unexpected owner in server state');
    if (s.isDirectory()) {
      rows.push([relative, 'd']);
      for (const entry of readdirSync(path)) walk(relative + '/' + entry);
    } else if (s.isFile() && s.nlink === 1) {
      rows.push([relative, createHash('sha256').update(readFileSync(path)).digest('hex')]);
      files++;
    } else throw Error('Refuse linked or special file in offline state');
  }
  walk('config');
  walk('data');
  rows.sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  const hash = createHash('sha256');
  for (const row of rows) hash.update(JSON.stringify(row) + '\n');
  return { sha256: hash.digest('hex'), files };
}
