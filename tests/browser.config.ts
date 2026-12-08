import { defineConfig } from '@playwright/test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const home = mkdtempSync(join(tmpdir(), 'jt-browser-test-'));
process.once('exit', () => rmSync(home, {recursive: true, force: true}));
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const baseURL = 'http://127.0.0.1:18797';
export default defineConfig({
  testDir: './browser', testMatch: '**/*.spec.ts', workers: 1, timeout: 45_000,
  use: { baseURL, viewport: { width: 1280, height: 800 },
    launchOptions: { env: { HOME: home, PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', XDG_CONFIG_HOME: home + '/config', XDG_CACHE_HOME: home + '/cache' }, executablePath: process.env.P01_CHROMIUM ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined) },
    trace: 'off', screenshot: 'off', video: 'off' },
  webServer: { command: 'npm exec -- vite preview --mode p01 --host 127.0.0.1 --port 18797 --strictPort --base=/web/', cwd: root, url: baseURL + '/web/p01.html', reuseExistingServer: false }
});
