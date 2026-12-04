// Private additive validation files only. Never replace the stock index or serve the build with a proxy.
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { api, requireLab, requireListener, readPrivate, verifyIdentity } from '../p01/lab-guard.mjs';
process.umask(0o077);
try {
  const dir = requireLab(); requireListener(dir);
  const root = join(dir, 'sysroot/usr/share/jellyfin/web');
  if (realpathSync(root) !== root) throw Error();
  const stockIndexSha256 = createHash('sha256').update(readFileSync(join(root, 'index.html'))).digest('hex');
  const operation = process.argv[2];
  if (operation === 'attest') {
    const info = await api('/System/Info/Public');
    if (!info?.Id || info.Version !== '12.4.0' || info.StartupWizardCompleted !== false ||
        ['accounts.json', 'p05-fresh.json', 'measurement.json'].some(f => existsSync(join(dir, f)))) throw Error();
    writeFileSync(join(dir, 'p05-fresh.json'), JSON.stringify({ serverId: info.Id, wizardIncomplete: true, stockIndexSha256 }), { flag: 'wx' });
    console.log('Fresh wizard and stock index attested in the private lab.');
  } else if (operation === 'install') {
    const state = readPrivate(dir, 'accounts.json'); await verifyIdentity(dir, state);
    const proof = readPrivate(dir, 'p05-fresh.json');
    if (!proof.wizardIncomplete || proof.stockIndexSha256 !== stockIndexSha256 || proof.serverId !== state.serverId) throw Error();
    const marker = join(dir, 'p05-entry-owned'), assetDir = join(root, 'p05-assets'), entry = join(root, 'p05.html');
    if (!existsSync(marker)) {
      if (existsSync(assetDir) || existsSync(entry)) throw Error();
      mkdirSync(assetDir); writeFileSync(marker, JSON.stringify({ stockIndexSha256 }), { flag: 'wx' });
    }
    if (readPrivate(dir, 'p05-entry-owned').stockIndexSha256 !== stockIndexSha256 || realpathSync(assetDir) !== assetDir) throw Error();
    for (const name of readdirSync('dist/p05/p05-assets')) {
      if (!/^[\w-]+\.(?:js|css|md)$/.test(name)) throw Error();
      const from = join('dist/p05/p05-assets', name), dest = join(assetDir, name);
      if (!existsSync(dest)) copyFileSync(from, dest, constants.COPYFILE_EXCL);
      else if (realpathSync(dest) !== dest || !lstatSync(dest).isFile() || !readFileSync(dest).equals(readFileSync(from))) throw Error();
    }
    if (existsSync(entry) && (realpathSync(entry) !== entry || !lstatSync(entry).isFile())) throw Error();
    copyFileSync('dist/p05/p05.html', entry);
    console.log('P05 static entry installed beside the unchanged stock client.');
  } else throw Error();
} catch { console.error('Refused: P05 private lab, build or operation did not meet its guard.'); process.exitCode = 1; }
