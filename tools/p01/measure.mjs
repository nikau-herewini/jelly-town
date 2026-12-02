// No mock fallback, arbitrary target, exported login state, raw trace or request payload output.
import { writeFileSync, readFileSync, watch } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { requireLab, verifyIdentity, readPrivate, controlLogin, api, names, titles, origin } from './lab-guard.mjs';
import { launch, context } from './browser.mjs';
import { stock } from './stock.mjs';
import { networkProbe, storageProbe } from './audit.mjs';
import { resumeAndTracks } from './tracks.mjs';
import { switchTest } from './switch.mjs';
import { deniedPlayback } from './denial.mjs';

const dir=requireLab(), state=readPrivate(dir,'accounts.json');await verifyIdentity(dir,state);
const {browser,close}=await launch();const admin=await controlLogin(state,'admin');
const ev={revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),browser:browser.version(),utc:new Date().toISOString(),
  fixtureFiles:readPrivate(dir,'fixtures.json'),cases:{},observations:{},audits:[],externalAttempts:0};
const hash=x=>createHash('sha256').update(x).digest('hex');
ev.entrySha256=hash(readFileSync(join(dir,'sysroot/usr/share/jellyfin/web/p01.html')));
if(ev.entrySha256!==hash(readFileSync('dist/client/p01.html')))throw Error('Installed entry differs from local build');
const cases=ev.cases;let phase='setup';
const check=(ok,message)=>{if(!ok){const e=Error(message);e.safe=true;throw e;}};
async function test(key,body){phase=key;try{const result=await body();cases[key]={status:'PASS',...result};}catch(e){cases[key]={status:'FAIL',reason:e.safe?e.message:e.name==='TimeoutError'?'Timed out waiting for the required browser state':`Runner or integration error (${e.name})`};}console.log(key,cases[key].status,cases[key].reason??'');return cases[key].status==='PASS';}
const wait=async(test,description,timeout=6000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await test())return;await sleep(80);}check(false,description);};
const truth={},oracles={},auditLogs=[],access={};
const tid=(pg,id)=>pg.getByTestId(id);
async function app(){const c=await context(browser,()=>ev.externalAttempts++);await c.exposeBinding('p01Access',(_source,k)=>{access[k]=(access[k]??0)+1;});await c.addInitScript(storageProbe);const pg=await c.newPage();pg.setDefaultTimeout(8000);const log=networkProbe(pg,origin);auditLogs.push(log);await pg.goto(origin+'/web/p01.html');return {c,pg,log};}
async function login(h,role,remember=false){await tid(h.pg,'login-username').fill(names[role]);await tid(h.pg,'login-password').fill(state.passwords[role]);await tid(h.pg,'login-remember').setChecked(remember);await tid(h.pg,'login-submit').click();await wait(async()=>(await tid(h.pg,'account-name').allTextContents()).some(n=>n.includes(names[role])),'Login did not reach the expected account');}
async function storage(h,label,expected=0){const s=await h.pg.evaluate(()=>window.p01Audit());s.cookies=(await h.c.cookies()).length;ev.audits.push({label,...s});if(expected===1)check(s.authFields.join(',')==='deviceId,serverId,token','Remembered record contains nonessential fields');check(s.local===expected && s.session===0 && s.cookies===0 && s.idb===0 && s.cache===0 && s.sw===0 && s.opfs===0,'Unexpected or inaccessible persistent store');return s;}
async function row(h,id){await tid(h.pg,'movie-row-'+id).waitFor();}
async function openItem(h,title){
  const target=truth.b.get(title), pg=h.pg;await tid(pg,'search').fill('');
  const current=pg.locator('[data-testid^="movie-row-"]');
  async function turn(direction){const previous=await current.getAttribute('data-testid');await tid(pg,'pager-'+direction).click();await pg.waitForFunction(old=>{const row=document.querySelector('[data-testid^="movie-row-"]');return row && row.getAttribute('data-testid')!==old;},previous);}
  await current.waitFor();while(await tid(pg,'pager-prev').isEnabled())await turn('prev');
  for(let i=0;i<truth.b.size;i++){if(await tid(pg,'movie-select-'+target).isVisible()){await tid(pg,'movie-select-'+target).click();return target;}if(await tid(pg,'pager-next').isEnabled())await turn('next');}
  check(false,'Expected stock movie missing from UI');
}
async function gallery(h,role){const expected=truth[role];const views=[];const ids=new Set();const start=h.log.pages.length;let count=0;
  for(let i=0;i<expected.size;i++){
    const el=h.pg.locator('[data-testid^="movie-row-"]');await el.waitFor();const title=await el.locator('h2').innerText(), id=(await el.getAttribute('data-testid')).slice('movie-row-'.length);
    check(expected.get(title)===id && !ids.has(id),'Unexpected, duplicate or mismatched UI row');ids.add(id);
    if(title==='P01 No Poster')await tid(h.pg,'poster-placeholder').waitFor();else {await el.locator('img').evaluate(img=>img.decode());count++;}
    check((await el.innerText()).includes('2026') && (await el.innerText()).includes('Experiment'),'Metadata mismatch');views.push(title);
    if(i+1<expected.size){await tid(h.pg,'pager-next').click();await h.pg.waitForFunction(last=>!document.querySelector(`[data-testid="movie-row-${last}"]`),id);}
  }
  await h.log.drain();const pages=h.log.pages.slice(Math.max(0,start-1));const rows=pages.flatMap(p=>p.items);check([...expected.values()].every(id=>rows.some(r=>r.id===id)) && rows.every(r=>ids.has(r.id)) && h.log.art.every(id=>ids.has(id)),'Network and UI membership differ');check(pages.every(p=>p.limit===1) && new Set(pages.map(p=>p.start)).size>=2,'Small-page traversal not observed');
  await tid(h.pg,'search').fill('P01 Restricted');if(role==='b')await tid(h.pg,'search-empty').waitFor();else await row(h,expected.get('P01 Restricted'));await tid(h.pg,'search').fill('');
  const unique=new Map(rows.map(r=>[r.id,r]));return {aliases:views,pages:pages.length,decodedPosters:count,missingPosters:expected.size-count,primaryTags:[...unique.values()].filter(r=>r.tag).length,matchedHashes:[...unique.values()].filter(r=>r.tag && validBlurHash(r.hash)).length,forbiddenRowsOrImageRequests:0};}
function validBlurHash(h){const chars='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';if(typeof h!=='string'||[...h].some(c=>!chars.includes(c)))return false;const n=chars.indexOf(h[0]);return n<81 && h.length===4+2*(1+n%9)*(1+Math.floor(n/9));}
async function signout(h){const ix=h.log.requests.length;await tid(h.pg,'logout').click();await tid(h.pg,'login-submit').waitFor();await wait(()=>h.log.requests.slice(ix).some(r=>r.route==='/Sessions/Logout'),'Missing logout attempt');}
async function observeFrame(pg){await pg.evaluate(()=>{const v=document.querySelector('video');window.p01Click=0;window.p01Frame=null;document.addEventListener('click',()=>{window.p01Click=performance.now();},{capture:true,once:true});v.requestVideoFrameCallback((t,m)=>{window.p01Frame={ms:t-window.p01Click,mediaTime:m.mediaTime};});});}
async function playback(h,title,method){const pg=h.pg,log=h.log,id=await openItem(h,title);const iReport=log.reports.length,iSegment=log.segments.length;const stats=ev.observations[method]={};
  await observeFrame(pg);const t=performance.now();
  let logAt,segmentAt;const watchers=method==='Transcode'?[
    watch(join(dir,'log'),(_event,name)=>{if(name?.startsWith('FFmpeg.Transcode-'))logAt??=performance.now();}),
    watch(join(dir,'cache/transcodes'),(_event,name)=>{if(name?.endsWith('.ts'))segmentAt??=performance.now();}),
  ]:[];
  try {await tid(pg,'play').click();await pg.waitForFunction(()=>window.p01Frame!==null && document.querySelector('video').currentTime>0.1,null,{timeout:20_000});}
  finally {for(const w of watchers)w.close();}
  stats.encoderLogToSegmentMs=Number.isFinite(segmentAt-logAt)?Math.round(segmentAt-logAt):null;
  stats.firstFrame=await pg.evaluate(()=>window.p01Frame);stats.firstFrame.ms=Math.round(stats.firstFrame.ms);
  const vid=pg.locator('video');const sample=()=>vid.evaluate(v=>({time:v.currentTime,frames:v.getVideoPlaybackQuality().totalVideoFrames,rate:v.playbackRate,paused:v.paused}));const first=await sample();
  const serverSession=(await api('/Sessions',{token:admin})).find(s=>s.UserName===names.b && s.NowPlayingItem?.Id===id && s.Client!=='Jellyfin Web');
  stats.serverMethod=serverSession?.PlayState?.PlayMethod??null;
  const tr=serverSession?.TranscodingInfo;stats.encoder=tr?{videoCodec:tr.VideoCodec,isVideoDirect:tr.IsVideoDirect,audioCodec:tr.AudioCodec}:null;
  await pg.waitForFunction(from=>document.querySelector('video').currentTime>=from+30,first.time,{timeout:49_000});const last=await sample();stats.advanceSeconds=+(last.time-first.time).toFixed(3);stats.decodedFrames=last.frames-first.frames;
  check(first.rate===1 && !last.paused && stats.advanceSeconds>=30 && stats.decodedFrames>30,'Insufficient real frame/time advancement');
  await vid.evaluate(v=>{v.pause();v.currentTime=85;});await pg.waitForFunction(()=>{const v=document.querySelector('video');return v.paused&&!v.seeking&&Math.abs(v.currentTime-85)<1;});await vid.evaluate(v=>v.play());await pg.waitForFunction(()=>document.querySelector('video').currentTime>=87);await tid(pg,'stop').click();await wait(()=>log.reports.slice(iReport).some(r=>r.kind==='stop'),'No accepted stop report');await log.drain();
  const reports=log.reports.slice(iReport),end=reports.at(-1),source=log.sources.find(s=>s.play===end.session);stats.reports=reports.map(r=>({kind:r.kind,seconds:+(r.ticks/1e7).toFixed(3),paused:r.paused,status:r.status}));
  check(reports[0].kind==='start' && reports[0].method===method && end.kind==='stop' && reports.filter(r=>r.kind==='start').length===1 && reports.some(r=>r.kind==='progress' && r.paused) && end.ticks>=85e7 && reports.every(r=>r.item===id && r.session===source?.play && source?.ids.includes(r.source) && r.status>=200 && r.status<300),'Incorrect report sequence, position or identity');
  stats.segments=new Set(log.segments.slice(iSegment).filter(s=>s.kind==='segment'&&s.auth&&s.status>=200&&s.status<300).map(s=>s.segment)).size;stats.firstSegmentResponseMs=Math.round((log.segments.slice(iSegment).find(s=>s.kind==='segment')?.ms??t)-t)||null;stats.playbackInfoMs=Math.round((source?.ms??t)-t);
  check(stats.serverMethod===method,'Actual server method did not match selected path');if(method==='Transcode')check(tr && !tr.IsVideoDirect && stats.segments>=2,'No corroborated video encoder or authorised segments');
  await wait(async()=>!(await api('/Sessions',{token:admin})).some(s=>s.Id===serverSession.Id && s.NowPlayingItem?.Id===id),'Server still shows diagnostic playback after stop');stats.sessionCleared=true;
  if(method==='Transcode'){await wait(()=>log.cleanup.some(r=>r.play===end.session && r.status===204),'Missing accepted encoder cleanup');stats.encodingRelease=204;}
  stats.stopSeconds=end.ticks/1e7;const stockResult=await oracles.b.resume(title);stats.stock=stockResult;stats.deltaSeconds=+Math.abs(stockResult.observedSeconds-stats.stopSeconds).toFixed(3);check(stats.deltaSeconds<=5 && Math.abs(stockResult.savedSeconds-stats.stopSeconds)<=5,'Stock resumed position exceeds five-second tolerance');
  return {observations:method};}
let h;
try {
  for(const role of ['a','b']){if(!await test('stock-'+role,async()=>{oracles[role]=await stock(browser,state,role);truth[role]=oracles[role].ids;return {aliases:[...truth[role].keys()]};}))throw Error('Missing stock oracle');}
  await test('held-account-switch',()=>switchTest({app,login,signout,truth,state,wait,check}));
  // Reset only the disposable account's standard played state between repeated measurements.
  const token=await controlLogin(state,'b');try{for(const id of truth.b.values())await api('/UserPlayedItems/'+id,{method:'DELETE',token});}finally{await api('/Sessions/Logout',{method:'POST',token});}
  for(const role of ['a','b']){h=await app();await login(h,role);await test('catalogue-'+role,()=>gallery(h,role));if(role==='a'){await signout(h);await h.c.close();}}
  await test('memory-reload',async()=>{await storage(h,'default');await h.pg.reload();await tid(h.pg,'login-submit').waitFor();await storage(h,'default-reload');});
  await test('remember-restore',async()=>{await login(h,'b',true);await openItem(h,titles[0]);await tid(h.pg,'search').fill('Direct');await storage(h,'remember',1);const ix=h.log.requests.length;await h.pg.reload();await tid(h.pg,'account-name').waitFor();check(await tid(h.pg,'search').inputValue()==='' && !await tid(h.pg,'details').isVisible(),'UI state restored');const routes=h.log.requests.slice(ix).map(r=>r.route);check(routes.indexOf('/System/Info/Public')>=0 && routes.indexOf('/Users/Me')>routes.indexOf('/System/Info/Public'),'Missing verified restore probes');});
  await test('revoked-restore',async()=>{const id=h.log.sessions.at(-1);check(typeof id==='string','No observed device binding');const q='?id='+encodeURIComponent(id);const device=await api('/Devices/Info'+q,{token:admin});check(device.LastUserName===names.b && device.Id===id,'Unexpected device');await api('/Devices'+q,{method:'DELETE',token:admin});await h.pg.reload();await tid(h.pg,'login-submit').waitFor();await storage(h,'revoked');});
  await h.c.close();h=await app();await login(h,'b',true);
  await test('offline-logout',async()=>{await h.c.setOffline(true);await signout(h);await h.pg.getByText(/remote sign-out was not confirmed/i).waitFor();await storage(h,'offline-logout');await h.c.setOffline(false);});await h.c.close();
  h=await app();await login(h,'empty');await test('empty-library',async()=>{await tid(h.pg,'empty').waitFor();check(await h.pg.locator('[data-testid^="movie-row-"]').count()===0,'Unexpected movie');});await h.c.close();
  h=await app();await login(h,'b');
  await test('watched',async()=>{check((await oracles.b.details(titles[2])).Played===false,'Stock did not start unwatched');await openItem(h,titles[2]);await tid(h.pg,'watch-toggle').click();await h.pg.getByRole('button',{name:'Mark as unwatched'}).waitFor();check((await oracles.b.details(titles[2])).Played===true,'Stock did not confirm watched');await tid(h.pg,'watch-toggle').click();await h.pg.getByRole('button',{name:'Mark as watched'}).waitFor();check((await oracles.b.details(titles[2])).Played===false,'Stock did not confirm unwatched');});
  for(const [title,method] of [[titles[0],'DirectPlay'],[titles[1],'Transcode']]){
    await test('media-'+method,()=>playback(h,title,method));await h.pg.reload();await login(h,'b');
    if(ev.observations[method]?.stopSeconds)await resumeAndTracks({h,title,method,openItem,dir,check,wait,knownStop:ev.observations[method].stopSeconds,test,stats:ev.observations[method]});
  }
  await test('post-media-storage',()=>storage(h,'after-media'));
  await test('online-logout',async()=>{
    const completed=h.pg.waitForResponse(r=>new URL(r.url()).pathname==='/Sessions/Logout');await signout(h);
    const response=await completed;check(response.status()===204,'Server did not accept logout');const binding=await response.request().headerValue('authorization');check(!!binding,'No authentication on successful logout');const verification=await fetch(origin+'/Users/Me',{headers:{Authorization:binding},redirect:'error'});
    check(verification.status===401,'Old test session remains valid');await storage(h,'online-logout');return {logout:response.status(),oldSession:verification.status};
  });
  await test('denied-playback',()=>deniedPlayback({admin,app,login,check,openItem}));
} catch(e){ev.interruptedAt=phase;console.log('Measurement incomplete at',phase,e.name);process.exitCode=1;}
finally {
  if(h)await h.c.close().catch(()=>{});await close();await api('/Sessions/Logout',{method:'POST',token:admin}).catch(()=>{});
  const issues=auditLogs.flatMap(l=>l.problem);ev.diagnostics=Object.fromEntries([...new Set(issues)].map(x=>[x,issues.filter(i=>i===x).length]));
  ev.nonReadRoutes=[...new Set(auditLogs.flatMap(l=>l.requests.filter(r=>!['GET','HEAD','OPTIONS'].includes(r.method)).map(r=>r.method+' '+r.route)))].sort();
  ev.storageCalls=access;
  await test('privacy-audit',async()=>{const allowed=new Set(['POST /Users/AuthenticateByName','POST /Sessions/Logout','POST /Items/{id}/PlaybackInfo','POST /Sessions/Playing','POST /Sessions/Playing/Progress','POST /Sessions/Playing/Stopped','POST /UserPlayedItems/{id}','DELETE /UserPlayedItems/{id}','DELETE /Videos/ActiveEncodings']);check(ev.nonReadRoutes.every(r=>allowed.has(r)),'Unexpected client write');check(Object.keys(access).every(k=>['local.getItem.auth','local.setItem.auth','local.removeItem.auth'].includes(k)),'Unexpected persistent API access');check(!ev.externalAttempts && !issues.length,'Unexpected destination or diagnostic');});
  writeFileSync(join(dir,'measurement.json'),JSON.stringify(ev,null,2)+'\n',{mode:0o600});
  if(Object.values(cases).some(v=>v.status!=='PASS') || ev.externalAttempts || issues.length)process.exitCode=1;
}
