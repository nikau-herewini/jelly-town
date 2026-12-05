import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { sha256 } from './fixture-server.mjs';

export const viewport = { width: 1280, height: 800 };
export const timeout = 6_000;
expect.configure({ timeout });

export async function launchFixture() {
  const home = await mkdtemp(join(tmpdir(), 'p05-browser-'));
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, 'config'),
    XDG_CACHE_HOME: join(home, 'cache'), XDG_DATA_HOME: join(home, 'data'), XDG_RUNTIME_DIR: join(home, 'runtime') };
  let browser;
  try {
    await Promise.all(Object.values(env).filter(v => v?.startsWith(`${home}/`)).map(path => mkdir(path, { recursive: true, mode: 0o700 })));
    const executablePath = process.env.CHROMIUM_BIN || '/usr/bin/chromium';
    const build = execFileSync(executablePath, ['--version'], { encoding: 'utf8', env }).trim();
    browser = await chromium.launch({ executablePath, env, headless: true,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--disable-background-networking'] });
    return { browser, build, version: browser.version(), async close() {
      try { await browser.close(); } finally { await rm(home, { recursive: true, force: true }); }
    } };
  } catch (error) {
    await rm(home, { recursive: true, force: true });
    throw error;
  }
}

// Rasterize original local vector designs before app navigation. Chromium's
// createImageBitmap does not decode an SVG Blob directly.
export async function rasterPosters(browser, artwork) {
  const context = await browser.newContext({ deviceScaleFactor: 1, serviceWorkers: 'block' });
  try {
    await context.route('**/*', route => route.abort('blockedbyclient'));
    const page = await context.newPage();
    const encoded = await page.evaluate(async designs => Object.fromEntries(await Promise.all(Object.entries(designs).map(async ([alias, svg]) => {
      const blob = new Blob([svg], { type: 'image/svg+xml' });
      const src = URL.createObjectURL(blob);
      try {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        if (canvas.width !== 320 || canvas.height !== 480) throw new Error('Not a 320 x 480 portrait');
        canvas.getContext('2d').drawImage(image, 0, 0);
        return [alias, canvas.toDataURL('image/png').split(',')[1]];
      } finally { URL.revokeObjectURL(src); }
    }))), artwork);
    return Object.fromEntries(Object.entries(encoded).map(([alias, base64]) => [alias, Buffer.from(base64, 'base64')]));
  } finally { await context.close(); }
}

// These wrappers live only inside the browser harness. Observe native GL/focus/capture;
// optional failure and decode holds are injected at browser APIs, never app callbacks.
function instrument({ noGraphics, denyCapture, gateBitmap }) {
  const data = {
    graphicsAttempts: 0, graphicsContexts: 0, drawCalls: 0, uploads: 0, lost: 0, realLoss: 0,
    lockRequests: 0, injectedDenials: 0, lockTransitions: [], lockErrors: 0, focused: [], blurs: [], surfaceBlurs: [],
    bitmapNative: 0, bitmapHeld: 0, bitmapReleased: 0, errors: 0, unhandled: 0,
    pose: null, gl: null, blocked: false, bitmapGate: false,
  };
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  const contexts = new WeakSet();
  const names = new WeakMap();
  window.addEventListener('error', event => { if (event instanceof ErrorEvent) data.errors++; });
  window.addEventListener('unhandledrejection', () => { data.unhandled++; });
  document.addEventListener('pointerlockchange', event => {
    data.lockTransitions.push({ locked: !!document.pointerLockElement, trusted: event.isTrusted });
  });
  document.addEventListener('pointerlockerror', () => { data.lockErrors++; });
  window.addEventListener('blur', event => { data.blurs.push({ trusted: event.isTrusted, hasFocus: document.hasFocus() }); });
  document.addEventListener('blur', event => {
    if (event.target.matches?.('[data-testid="street"]')) data.surfaceBlurs.push({ trusted: event.isTrusted });
  }, true);
  document.addEventListener('focusin', event => {
    data.focused.push(event.target.closest('[data-testid]')?.getAttribute('data-testid') ?? event.target.tagName);
  });
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...args) {
    const isGL = /^(?:experimental-)?webgl2?$/.test(type);
    if (isGL) data.graphicsAttempts++;
    if (isGL && noGraphics) return null;
    const result = Reflect.apply(getContext, this, [type, ...args]);
    if (isGL && result && !contexts.has(result)) {
      contexts.add(result);
      data.graphicsContexts++;
      data.gl = result;
      this.addEventListener('webglcontextlost', event => {
        data.lost++;
        if (event.isTrusted && result.isContextLost()) data.realLoss++;
      });
    }
    return result;
  };
  function wrap(proto, method, observe) {
    const original = proto[method];
    if (typeof original !== 'function') return;
    proto[method] = function (...args) {
      const result = Reflect.apply(original, this, args);
      if (contexts.has(this)) observe(result, args);
      return result;
    };
  }
  const proto = WebGL2RenderingContext.prototype;
  for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    wrap(proto, method, () => { data.drawCalls++; });
  }
  for (const method of ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D']) {
    wrap(proto, method, () => { data.uploads++; });
  }
  wrap(proto, 'getUniformLocation', (location, [, name]) => { if (location) names.set(location, name); });
  wrap(proto, 'uniformMatrix4fv', (_, [location, transpose, matrix]) => {
    if (transpose || !matrix || names.get(location) !== 'viewMatrix') return;
    const m = matrix;
    // Orthogonal rigid camera inverse: position = -R^T t, horizontal look = -R row 2.
    const [x, y, z] = [0, 4, 8].map(i => -(m[i] * m[12] + m[i + 1] * m[13] + m[i + 2] * m[14]));
    data.pose = { x, y, z, fx: -m[2], fz: -m[10], fy: -m[6] };
  });
  const requestPointerLock = Element.prototype.requestPointerLock;
  Element.prototype.requestPointerLock = function (...args) {
    data.lockRequests++;
    if (denyCapture) {
      data.injectedDenials++;
      // Label as injected: native capture is not requested for this trial.
      queueMicrotask(() => document.dispatchEvent(new Event('pointerlockerror')));
      return Promise.reject(new DOMException('Fixture-injected capture refusal', 'NotAllowedError'));
    }
    return Reflect.apply(requestPointerLock, this, args);
  };
  if (gateBitmap) {
    const create = window.createImageBitmap;
    window.createImageBitmap = async function (...args) {
      const gated = data.bitmapGate;
      const bitmap = await Reflect.apply(create, this, args);
      data.bitmapNative++;
      if (gated) {
        data.bitmapHeld++;
        await hold;
        data.bitmapReleased++;
      }
      return bitmap;
    };
  }
  window.__p05Fixture = { data, release };
}

export async function fresh(browser, origin, options = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: options.reducedMotion ?? 'no-preference',
    serviceWorkers: 'block', acceptDownloads: false });
  const transport = { outside: 0 };
  // Bin by origin without collecting the raw URL. Let the HTTP server answer same-origin bytes.
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    transport.outside++;
    return route.abort('blockedbyclient');
  });
  await context.addInitScript(instrument, options);
  const page = await context.newPage();
  page.setDefaultTimeout(timeout);
  page.setDefaultNavigationTimeout(timeout);
  return { context, page, transport };
}

export async function stats(page) {
  return page.evaluate(() => {
    const { gl, ...safe } = window.__p05Fixture.data;
    const debug = gl && !gl.isContextLost() ? gl.getExtension('WEBGL_debug_renderer_info') : null;
    return { ...safe, locked: !!document.pointerLockElement, glVersion: gl && !gl.isContextLost() ? gl.getParameter(gl.VERSION) : null,
      glBackend: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, viewport: [innerWidth, innerHeight], dpr: devicePixelRatio };
  });
}

export const id = (page, name) => page.getByTestId(name);
export const stage = page => page.evaluate(() => document.activeElement?.getAttribute('data-testid') || document.activeElement?.tagName);

export async function tabTo(page, target) {
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate(node => document.activeElement === node, undefined, { timeout: 500 })) return i;
    await page.keyboard.press('Tab');
  }
  throw new Error('Target not in keyboard order');
}

export async function ax(page, client, selector, { role, name } = {}) {
  const { root } = await client.send('DOM.getDocument');
  const { nodeId } = await client.send('DOM.querySelector', { nodeId: root.nodeId, selector });
  const { node: { backendNodeId } } = await client.send('DOM.describeNode', { nodeId });
  const { nodes } = await client.send('Accessibility.getPartialAXTree', { backendNodeId, fetchRelatives: false });
  const node = nodes.find(item => item.backendDOMNodeId === backendNodeId);
  const actualRole = node?.role?.value;
  const actualName = node?.name?.value ?? '';
  const isNamed = actualName.trim().length > 0;
  const focused = node?.properties?.find(p => p.name === 'focused')?.value?.value === true;
  const live = node?.properties?.find(p => p.name === 'live')?.value?.value ?? null;
  const focusStyle = await page.locator(selector).evaluate(element => {
    const layout = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const focus = element === document.activeElement;
    return { focus, visible: layout.width > 0 && layout.height > 0 && style.visibility === 'visible',
      focusVisible: element.matches(':focus-visible'), outline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0,
      shadow: style.boxShadow !== 'none' };
  });
  // Names here belong to the app UI and its declared synthetic titles, never input values.
  const result = { role: actualRole ?? null, name: actualName, ignored: node?.ignored ?? true, focused, live, ...focusStyle };
  expect(result.ignored, 'node exposed in AX tree').toBe(false);
  if (role) expect(actualRole, 'AX role').toMatch(role);
  if (name) expect(actualName, 'AX name').toMatch(name);
  if (name) expect(isNamed, 'AX node has an accessible name').toBe(true);
  return result;
}

export async function storage(page) {
  return page.evaluate(async () => ({ local: localStorage.length, session: sessionStorage.length,
    indexedDB: (await indexedDB.databases()).length, cache: (await caches.keys()).length, cookies: !!document.cookie }));
}

function jpegSize(bytes) {
  if (bytes.readUInt16BE(0) !== 0xffd8) throw new Error('Not a JPEG');
  let offset = 2;
  while (offset + 8 < bytes.length && bytes[offset] === 0xff) {
    const kind = bytes[offset + 1];
    if ([0xc0, 0xc1, 0xc2].includes(kind)) return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  throw new Error('JPEG has no size');
}

export async function screenshot(page, dir, name) {
  const bytes = await page.screenshot({ type: 'jpeg', quality: 88, scale: 'css', timeout: timeout * 2 });
  const size = jpegSize(bytes);
  if (size[0] !== viewport.width || size[1] !== viewport.height) throw new Error('Wrong JPEG size');
  const file = `${name}.jpg`;
  await writeFile(join(dir, file), bytes, { mode: 0o600 });
  return { file, size, bytes: bytes.length, sha256: sha256(bytes) };
}
