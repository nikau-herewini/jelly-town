// Inspect the exported notebook without WebGL, a live media service or external requests.
import { writeFile } from 'node:fs/promises';
import { launchCapture, staticWorkshop, storageSnapshot, requireGate } from '../p02/capture-lib.mjs';
const server = await staticWorkshop('dist/p03-run/survey');
const errors = [],
  evidence = { pass: false, views: [] };
let browser;
try {
  browser = await launchCapture(server, errors, evidence);
  const page = browser.page;
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(server.origin + server.entry);
    requireGate(await page.locator('#explorer').isVisible(), 'Verified plan explorer did not open');
    await page.locator('[data-locate="blocks-far"]').click();
    requireGate(
      (await page.locator('#map-fixture').inputValue()) === 'blocks' &&
        (await page.locator('#map-block').inputValue()) === '32',
      'Far plate did not select the last occupied block',
    );
    const box = () => page.locator('#atlas-map').getAttribute('viewBox');
    const local = await box();
    await page.locator('[data-map="all"]').click();
    const all = await box();
    requireGate(Number(all.split(' ')[2]) > Number(local.split(' ')[2]), 'Full extent did not expand');
    await page.locator('#map-fixture').selectOption('restricted');
    requireGate(
      (await page.locator('#map-detail').textContent()).includes('215 plots'),
      'Wrong restricted inventory',
    );
    await page.locator('#map-group').selectOption('Romance');
    const district = await box();
    await page.locator('[data-map="zoom-in"]').click();
    requireGate(district !== (await box()), 'Zoom did not change');
    await page.locator('details:has(.whole) > summary').click();
    const inventory = await page.evaluate(async () => {
      for (const img of document.images) img.loading = 'eager';
      await Promise.all([...document.images].map((img) => img.decode()));
      return {
        photos: document.querySelectorAll('img.photo').length,
        maps: [...document.images].filter((i) => i.src.endsWith('.svg')).length,
        frame: innerWidth,
        scroll: document.documentElement.scrollWidth,
        contexts: window.p02Contexts().total,
        errors: document.querySelectorAll('.fault').length,
      };
    });
    requireGate(
      inventory.photos === 5 &&
        inventory.maps === 7 &&
        inventory.scroll === width &&
        inventory.contexts === 0 &&
        !inventory.errors,
      'Missing image, renderer dependency, page overflow or presentation error',
    );
    evidence.views.push(inventory);
  }
  evidence.storage = await storageSnapshot(page);
  await browser.drain();
  requireGate(
    !errors.length && !evidence.network.blockedRequests && !Object.keys(evidence.storageCalls).length,
    'Unexpected browser, network or storage activity',
  );
  evidence.pass = true;
} finally {
  try {
    await browser?.close();
  } finally {
    await server.close();
  }
  await writeFile('dist/p03-run/survey-check.json', JSON.stringify(evidence, null, 2) + '\n');
}
console.log('PASS: notebook controls, 5 photographs and 7 maps, 390 px and 1440 px.');
