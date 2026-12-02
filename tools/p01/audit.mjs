// Playwright instrumentation only. Do not retain HTTP bodies, identity fields or URL strings in evidence.
export function storageProbe() {
  const calls={}; let inspecting=false;
  const bump=k=>{if(!inspecting){calls[k]=(calls[k]??0)+1;void window.p01Access(k);}};
  const wrap=(proto,m,k)=>{if(!proto || typeof proto[m]!=='function') return;const fn=proto[m];proto[m]=function(...args){bump(typeof k==='function'?k(this,args):k);return fn.apply(this,args);};};
  for(const m of ['getItem','setItem','removeItem','clear'])wrap(Storage.prototype,m,(s,a)=>(s===localStorage?'local':'session')+'.'+m+'.'+(String(a[0]).startsWith('jelly-town.auth.')?'auth':'other'));
  for(const [name,proto,methods] of [['idb',globalThis.IDBFactory?.prototype,['open','deleteDatabase','databases']],['cache',globalThis.CacheStorage?.prototype,['open','delete','match','keys','has']],['sw',globalThis.ServiceWorkerContainer?.prototype,['register','getRegistrations']],['opfs',globalThis.StorageManager?.prototype,['getDirectory']]])for(const m of methods)wrap(proto,m,name+'.'+m);
  const cookie=Object.getOwnPropertyDescriptor(Document.prototype,'cookie');if(cookie?.set)Object.defineProperty(document,'cookie',{get(){bump('cookie.read');return cookie.get.call(this);},set(v){bump('cookie.write');return cookie.set.call(this,v);}});
  window.p01Audit=async()=>{inspecting=true;try {
    const keys=Object.keys(localStorage);const auth=keys.find(k=>k.startsWith('jelly-town.auth.'));const fields=auth?Object.keys(JSON.parse(localStorage.getItem(auth))).sort():[];
    const count=async(fn)=>{try{return await fn();}catch{return null;}};
    return {calls:{...calls},local:keys.length,authFields:fields,session:sessionStorage.length,
      idb:await count(async()=>(await indexedDB.databases()).length),cache:await count(async()=>(await caches.keys()).length),sw:await count(async()=>(await navigator.serviceWorker.getRegistrations()).length),opfs:await count(async()=>{let n=0;for await(const _ of (await navigator.storage.getDirectory()).keys())n++;return n;})};
  }finally{inspecting=false;}};
}
export function networkProbe(page,origin) {
  const cleanup=[],requests=[],reports=[],pages=[],art=[],segments=[],sources=[],sessions=[],problem=[],pending=new Set();
  const diag=msg=>{if(/[?&](?:api_?key|access_?token)=[^\s&]+|Token="[^"\s]+"/i.test(msg))problem.push('credential-bearing diagnostic');};
  page.on('console',m=>{diag(m.text());diag(m.location().url??'');});page.on('pageerror',e=>{diag(e.message);problem.push('uncaught page error');});
  page.on('request',r=>{const u=new URL(r.url());if(!['http:','https:'].includes(u.protocol))return;const path=u.pathname;
    if(u.origin!==origin){problem.push('unexpected origin');return;}
    // Retain only known route classes in summaries. Actual item/source/session IDs stay in RAM for matching.
    requests.push({method:r.method(),route:path.startsWith('/web/')?'asset':path.replace(/(?:[a-f\d]{8}-[a-f\d-]{27}|[a-f\d]{32,})/gi,'{id}').replace(/\/\d+\.(ts|mp4|m4s)/,'/segment.$1'),time:performance.now()});
    const tokenQuery=[...u.searchParams.keys()].some(k=>['api_key','apikey','access_token'].includes(k.toLowerCase()));
    if(tokenQuery && (r.isNavigationRequest() || !/^\/Videos\/[^/]+\/stream(?:\.mp4)?$/i.test(path)))problem.push('unexpected credentialed URL');
    const id=/^\/Items\/([^/]+)\/Images\//i.exec(path)?.[1];if(id)art.push(id);
  });
  page.on('response',r=>{
    const job=(async()=>{const req=r.request(),u=new URL(r.url()),p=u.pathname,ms=performance.now();if(u.origin!==origin)return;
      if(p==='/Videos/ActiveEncodings' && req.method()==='DELETE')cleanup.push({play:u.searchParams.get('playSessionId'),status:r.status()});
      if(/^\/Users\/AuthenticateByName$/i.test(p) && r.ok()) {const result=await r.json();sessions.push(result.SessionInfo?.DeviceId);}
      if(/^\/Items$/i.test(p) && r.ok()){const res=await r.json(); pages.push({start:Number(u.searchParams.get('startIndex')),limit:Number(u.searchParams.get('limit')),items:(res.Items??[]).map(i=>({id:i.Id,title:i.Name,year:i.ProductionYear,genres:i.Genres??[],tag:!!i.ImageTags?.Primary,hash:i.ImageBlurHashes?.Primary?.[i.ImageTags?.Primary]??null}))});}
      if(/\/PlaybackInfo$/i.test(p)&&r.ok()){const d=await r.json();sources.push({item:p.split('/')[2],play:d.PlaySessionId,ids:d.MediaSources?.map(s=>s.Id)??[],ms});}
      if(/^\/Sessions\/Playing(?:\/Progress|\/Stopped)?$/i.test(p)&&req.method()==='POST'){const b=req.postDataJSON();reports.push({kind:p.endsWith('/Stopped')?'stop':p.endsWith('/Progress')?'progress':'start',item:b.ItemId,source:b.MediaSourceId,session:b.PlaySessionId,ticks:b.PositionTicks,paused:b.IsPaused,method:b.PlayMethod,status:r.status(),ms});}
      if(/^\/videos\/.+\.(?:m3u8|ts|m4s|mp4)$/i.test(p)) {segments.push({kind:p.endsWith('.m3u8')?'playlist':'segment',segment:p,auth:!!req.headers().authorization || [...u.searchParams.keys()].some(k=>['api_key','apikey'].includes(k.toLowerCase())),status:r.status(),ms});}
    })().catch(()=>{if(!page.isClosed())problem.push('unreadable observation');});pending.add(job);job.finally(()=>pending.delete(job));
  });
  return {cleanup,requests,reports,pages,art,segments,sources,sessions,problem,drain:()=>Promise.all([...pending])};
}
