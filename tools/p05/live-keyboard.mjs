import { check } from './live-guard.mjs';
import { advance, counters, login, matchDirectory, tid, video, wait } from './live-browser.mjs';
import { playbackMark, playControl, verifyPlayback } from './live-media.mjs';
import { titles } from '../p01/lab-guard.mjs';

const selector = id => `[data-testid="${id}"]`;
const focused = loc => loc.evaluate(el => el === document.activeElement);
export async function tabTo(p, locator) {
  await locator.waitFor();
  for (let i = 0; i < 48; i++) {
    if (await focused(locator)) return;
    await p.keyboard.press('Tab');
  }
  check(false, 'actual Tab traversal did not reach the required control');
}
async function axNode(cdp, css) {
  const doc = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: css });
  if (!nodeId) return null;
  const { node } = await cdp.send('DOM.describeNode', { nodeId });
  const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { backendNodeId: node.backendNodeId, fetchRelatives: false });
  return nodes.find(n => n.backendDOMNodeId === node.backendNodeId && !n.ignored);
}
function reducedRole(role) { return ['textbox', 'button', 'heading', 'status', 'alert', 'searchbox', 'region', 'main', 'generic'].includes(role) ? role : 'other'; }

export async function keyboardFlow(h, ids, output, forced) {
  const { p, c } = h;
  const cdp = await c.newCDPSession(p);
  const steps = output.steps = [];
  const active = async (id, alias, roles, namePart, nested = '') => {
    const css = (id ? selector(id) : '') + nested, candidate = p.locator(css).first();
    await wait(() => focused(candidate), 'required control did not receive keyboard focus');
    const s = await candidate.evaluate(el => {
      const css = getComputedStyle(el), rect = el.getBoundingClientRect();
      return { visible: css.visibility === 'visible' && rect.width > 0 && rect.height > 0, focusVisible: el.matches(':focus-visible'), indicator: (css.outlineStyle !== 'none' && parseFloat(css.outlineWidth) > 0 && css.outlineColor !== 'rgba(0, 0, 0, 0)') || css.boxShadow !== 'none' };
    });
    const node = await axNode(cdp, css);
    const role = reducedRole(node?.role?.value), name = node?.name?.value;
    const named = typeof name === 'string' && name.length > 0 && (!namePart || name.toLowerCase().includes(namePart.toLowerCase()));
    steps.push({ step: alias, role, named, ...s });
    check(s.visible && s.focusVisible && s.indicator && !node?.ignored && roles.includes(role) && named, 'focus style or accessible role/name not observed');
  };
  const activate = async (id, alias, name, key = 'Enter') => {
    const loc = tid(p, id);
    await tabTo(p, loc);
    await active(id, alias, ['button'], name);
    await p.keyboard.press(key);
  };
  const live = async (role, required) => {
    const selector = `[role=${role}]:not([hidden])`;
    const loc = p.locator(selector).first();
    if (required) await loc.waitFor();
    if (!await loc.isVisible()) return { role, exposed: false };
    const node = await axNode(cdp, selector);
    const exposed = node?.role?.value === role;
    const politeness = node?.properties?.find(x => x.name === 'live')?.value?.value;
    const occupied = !!(await loc.innerText()).trim();
    const result = { role, exposed, occupied, politeness: ['polite', 'assertive'].includes(politeness) ? politeness : 'unobserved' };
    if (required) check(exposed && occupied && politeness === (role === 'alert' ? 'assertive' : 'polite'), 'required live region not present in the accessibility tree');
    return result;
  };
  try {
    await login(h, async (username, password) => {
      await tabTo(p, tid(p, 'username'));
      await active('username', 'username', ['textbox'], 'user');
      await p.keyboard.type(username);
      await tabTo(p, tid(p, 'password'));
      await active('password', 'password', ['textbox'], 'password');
      await p.keyboard.type(password);
      await activate('login', 'sign-in');
    });
    const order = await matchDirectory(h, ids);
    await active('search', 'directory-search', ['textbox', 'searchbox'], 'find');
    output.directoryStatus = await live('status', true);
    check((await h.audit()).threeScripts === 0 && (await counters(p)).attempts === 0 && !await p.locator('canvas').count(), 'default directory loaded graphics before opt-in');
    if (forced) {
      await activate('explore', 'opt-in');
      await wait(async () => (await counters(p)).failed > 0, 'street creation did not attempt and fail');
      output.recoveryAlert = await live('alert', true);
      await active('search', 'recovery-search', ['textbox', 'searchbox'], 'find');
      await matchDirectory(h, ids);
    }
    const id = ids.get(titles[1]);
    check(order.indexOf(id) > 0, 'Encode was not a non-first directory row');
    const row = tid(p, 'row-' + id);
    await tabTo(p, row);
    await p.keyboard.press('Shift+Tab');
    check(!await focused(row), 'reverse Tab did not leave the row');
    await p.keyboard.press('Tab');
    await active('row-' + id, 'non-first-row', ['button'], titles[1]);
    await p.keyboard.press('Enter');
    await tid(p, 'details').waitFor();
    await active('details', 'movie-heading', ['heading'], titles[1], ' :is(h1,h2,h3)');
    const before = playbackMark(h);
    const control = await playControl(p);
    const controlId = await control.getAttribute('data-testid');
    check(['play', 'resume'].includes(controlId), 'no keyboard play action');
    await activate(controlId, 'play-movie', 'play', 'Space');
    await active(null, 'player-heading', ['heading'], titles[1], '#screen-title');
    output.playing = await advance(p, 2);
    output.playbackStatus = await live('status', true);
    const end = await video(p);
    await p.keyboard.press('Escape');
    output.delivery = await verifyPlayback(h, before, id, 'Transcode', { position: end.time, diagnostics: output.mediaCorrelation = {} });
    await tid(p, 'details').waitFor();
    await active('details', 'heading-after-player-back', ['heading'], titles[1], ' :is(h1,h2,h3)');
    await activate('back', 'back-from-details', 'directory');
    await active('row-' + id, 'restored-row', ['button'], titles[1]);
    const renderer = await counters(p);
    output.input = { trustedKeyDown: renderer.keys, trustedPointerDown: renderer.pointers };
    check(renderer.keys > 0 && renderer.pointers === 0, 'keyboard-only trial used a non-keyboard gesture');
    const audit = await h.audit();
    output.inventory = { requested: audit.inventoriedScripts, three: audit.threeScripts, unknown: audit.unknownScripts };
    output.graphics = { attempted: renderer.attempts, failed: renderer.failed, created: renderer.created, remainingCanvas: await tid(p, 'street').count() };
    check(!audit.unknownScripts && renderer.created === 0 && output.graphics.remainingCanvas === 0, 'unmapped scripts or remaining WebGL canvas');
    check(forced ? renderer.attempts > 0 && renderer.failed === renderer.attempts && audit.successfulThreeScripts > 0 : renderer.attempts === 0 && audit.threeScripts === 0,
      'request inventory or real canvas creation did not match the declared case');
    output.keyboardAutomation = 'PASS';
    output.accessibilityTree = 'PASS for checked semantics';
  } finally { await cdp.detach().catch(() => {}); }
}
