// One-shot setup for the private synthetic lab only. Never accepts a server URL or existing login.
import { readFileSync, writeFileSync, existsSync, realpathSync, readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { api, requireLab, requireListener, names, titles, controlLogin } from './lab-guard.mjs';
process.umask(0o077);
const dir=requireLab(); requireListener(dir);
const fixture=JSON.parse(readFileSync(join(dir,'fixtures.json'),'utf8'));
if (fixture.length!==4 || fixture.some((f,i)=>f.title!==titles[i] || Math.abs(Number(f.format.duration)-360)>1)) throw Error('Unexpected fixture manifest.');
const info=await api('/System/Info/Public');
if (!info?.Id || !/^12\.4(?:\.0)?$/.test(info.Version) || info.StartupWizardCompleted!==false || existsSync(join(dir,'accounts.json'))) throw Error('Setup requires a fresh, qualified installation.');
const state={serverId:info.Id,serverName:'Jelly Town P01 '+randomBytes(5).toString('hex'),passwords:Object.fromEntries(Object.keys(names).map(k=>[k,randomBytes(24).toString('base64url')]))};
writeFileSync(join(dir,'accounts.json'),JSON.stringify(state),{mode:0o600,flag:'wx'});
const post=(route,body,token)=>api(route,{method:'POST',body,token});
await api('/Startup/User'); await post('/Startup/Configuration',{ServerName:state.serverName,UICulture:'en-US',MetadataCountryCode:'US',PreferredMetadataLanguage:'en'});
await post('/Startup/User',{Name:names.admin,Password:state.passwords.admin}); await post('/Startup/RemoteAccess',{EnableRemoteAccess:false});
for (const group of ['Shared','Restricted','Empty']) {
  const q=new URLSearchParams({name:'P01 '+group+' Library',collectionType:'movies',paths:join(dir,'media',group),refreshLibrary:'false'});
  await post('/Library/VirtualFolders?'+q,{LibraryOptions:{EnableInternetProviders:false,EnableRealtimeMonitor:false,EnableChapterImageExtraction:false,EnableTrickplayImageExtraction:false,EnableLUFSScan:false,SaveLocalMetadata:false,TypeOptions:[{Type:'Movie',MetadataFetchers:[],ImageFetchers:[]}]}});
}
await post('/Startup/Complete');
const token=await controlLogin(state,'admin');
try {
  const folders=await api('/Library/VirtualFolders',{token});
  for (const role of ['a','b','empty']) {
    const u=await post('/Users/New',{Name:names[role],Password:state.passwords[role]},token);
    const allowed=(role==='a'?['Shared','Restricted']:role==='b'?['Shared']:['Empty']).map(n=>folders.find(f=>f.Name==='P01 '+n+' Library')?.ItemId);
    if (allowed.includes(undefined) || u.Policy.IsAdministrator) throw Error('Unexpected user or library.');
    await post(`/Users/${u.Id}/Policy`,{...u.Policy,EnableAllFolders:false,EnabledFolders:allowed,EnableVideoPlaybackTranscoding:true,EnableAudioPlaybackTranscoding:true},token);
  }
  // Optional fresh-lab sequence: finish every restricted account before scanning any film.
  if (process.argv[2] === '--publish-staged') {
    for (const group of ['Shared', 'Restricted', 'Empty']) {
      const dest = join(dir, 'media', group), source = join(dir, 'staged-media', group);
      const expected = group === 'Shared' ? titles.slice(0, 3) : group === 'Restricted' ? titles.slice(3) : [];
      if (realpathSync(dest) !== dest || realpathSync(source) !== source || readdirSync(dest).length ||
          readdirSync(source).length !== expected.length || expected.some(t => realpathSync(join(source, t)) !== join(source, t))) {
        throw Error('Unexpected staged lab contents.');
      }
      for (const title of expected) renameSync(join(source, title), join(dest, title));
    }
  }
  await post('/Library/Refresh',undefined,token);
  let verified=false;
  for (let i=0;i<90;i++) {
    const page=await api('/Items?Recursive=true&IncludeItemTypes=Movie&Fields=MediaSources',{token});
    if (page?.Items?.length===titles.length && titles.every(t=>page.Items.some(row=>row.Name===t && row.RunTimeTicks>3_500_000_000))) {verified=true;break;}
    await sleep(1000);
  }
  if (!verified) throw Error('The scan did not produce the four expected clips.');
  const c=await api('/System/Configuration',{token});
  console.log(JSON.stringify({prepared:true,version:info.Version,resumePolicy:{minSeconds:c.MinResumeDurationSeconds,minPct:c.MinResumePct,maxPct:c.MaxResumePct}}));
} finally { await post('/Sessions/Logout',undefined,token); }
