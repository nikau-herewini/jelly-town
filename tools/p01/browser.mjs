import { chromium } from '@playwright/test';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { origin } from './lab-guard.mjs';
export async function launch() {
  const home=mkdtempSync(join(tmpdir(),'jt-p01-browse-'));
  const browser=await chromium.launch({executablePath:process.env.P01_CHROMIUM ?? (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),env:{HOME:home,PATH:'/usr/local/bin:/usr/bin:/bin',LANG:'C.UTF-8',XDG_CONFIG_HOME:home+'/config',XDG_CACHE_HOME:home+'/cache'}});
  return {browser,close:async()=>{try {await browser.close();}finally {rmSync(home,{recursive:true,force:true});}}};
}
export async function context(browser,onExternal=()=>{}) {
  const c=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1,locale:'en-US'});
  await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin) return r.continue(); onExternal();return r.abort();});
  return c;
}
