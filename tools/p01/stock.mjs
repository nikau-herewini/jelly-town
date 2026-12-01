import assert from 'node:assert/strict';
import { context } from './browser.mjs';
import { origin, names, titles } from './lab-guard.mjs';
// Independent stock profile. Observe the actual library cards, not an admin listing or SDK oracle.
export async function stock(browser,state,role) {
  const c=await context(browser), p=await c.newPage(); p.setDefaultTimeout(12_000);
  await p.goto(origin+'/web/index.html');
  await p.locator('#txtManualName:visible').fill(names[role]);
  await p.locator('#txtManualPassword:visible').fill(state.passwords[role]);
  await p.locator('#txtManualPassword:visible').press('Enter');
  const groups=role==='a'?['Shared','Restricted']:['Shared']; const ids=new Map();
  for (const group of groups) {
    await p.locator(`a[title="P01 ${group} Library"]:visible`).first().click();
    const cards=p.locator('#moviesPage a.itemAction[title][href*="details?"]:visible');
    const expected=group==='Shared'?titles.slice(0,3):[titles[3]];
    await p.waitForFunction(names=>{const rows=[...document.querySelectorAll('#moviesPage a.itemAction[title][href*="details?"]')].filter(a=>a.offsetWidth);return names.every(n=>rows.some(a=>a.title===n));},expected);
    assert.equal(await cards.count(),expected.length);
    for(const [title,id] of await cards.evaluateAll(nodes=>nodes.map(a=>[a.title,new URLSearchParams(a.hash.split('?')[1]).get('id')]))) {
      assert(titles.includes(title) && /^[a-f0-9]{32}$/i.test(id),'Unexpected stock catalogue');ids.set(title,id);
    }
    await p.goBack();
    await p.locator('a[title="P01 Shared Library"]:visible').first().waitFor();
  }
  assert.deepEqual([...ids.keys()].sort(),titles.slice(0,role==='a'?4:3).sort());
  if(role==='b') assert.equal(await p.locator('a[title="P01 Restricted Library"]:visible').count(),0);
  async function details(title) {
    // A fresh detail fetch in the official UI, not Jelly Town's local row or saved stock data.
    const id=ids.get(title);assert(id);
    await p.goto('about:blank');
    const read=p.waitForResponse(r=>new URL(r.url()).pathname.toLowerCase().endsWith('/items/'+id.toLowerCase()) && r.ok());
    await p.goto(origin+'/web/index.html#!/details?id='+id+'&serverId='+state.serverId);
    const item=await (await read).json();assert.equal(item.Id,id);return item.UserData;
  }
  return { ids, close:()=>c.close(), details, async resume(title) {
    const data=await details(title); const button=p.locator('.btnResume:visible,.btnPlay:visible').first();
    await button.click();const resume=p.getByText(/^Resume from /).last();if(await resume.isVisible())await resume.click();
    await p.waitForFunction(()=>{const v=document.querySelector('video');return v && !v.paused && v.currentTime>2 && v.getVideoPlaybackQuality().totalVideoFrames>2;},null,{timeout:20_000});
    const observed=await p.evaluate(()=>{const v=document.querySelector('video');const t=v.currentTime;v.pause();return t;});
    return {savedSeconds:data.PlaybackPositionTicks/1e7,observedSeconds:observed};
  }};
}
