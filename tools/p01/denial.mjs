import { api, names, titles } from './lab-guard.mjs';
// A standard setup-account policy change on the known synthetic B, reverted even if playback fails.
export async function deniedPlayback({admin,app,login,check,openItem}) {
  const users=await api('/Users',{token:admin});const b=users.find(u=>u.Name===names.b);
  check(!!b && !b.Policy.IsAdministrator && b.Policy.EnableMediaPlayback && !b.Policy.EnableAllFolders,'Unexpected test policy');
  let h;try{
    await api(`/Users/${b.Id}/Policy`,{method:'POST',token:admin,body:{...b.Policy,EnableMediaPlayback:false,EnableVideoPlaybackTranscoding:false,EnablePlaybackRemuxing:false,EnableAudioPlaybackTranscoding:false}});
    h=await app();await login(h,'b');await openItem(h,titles[1]);
    const failures=[];h.pg.on('response',r=>{if(!r.ok()) failures.push(r.status());});
    const negotiation=h.pg.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/PlaybackInfo'));
    const click=h.pg.getByTestId('play').or(h.pg.getByTestId('resume'));await click.click();const notice=h.pg.getByTestId('playback-error').or(h.pg.getByText('Playback was denied for this item.',{exact:true})).first();await notice.waitFor({timeout:8000});
    const frames=await h.pg.locator('video').evaluate(v=>v.getVideoPlaybackQuality().totalVideoFrames);await h.log.drain();check(frames===0 && h.log.reports.every(r=>r.kind!=='start'),'Denied item played or reported a start');
    const response=await negotiation;const code=response.ok()?(await response.json()).ErrorCode:null;
    check(response.status()===403 || ['NotAllowed','NoCompatibleStream'].includes(code),'No confirmed policy or compatibility denial');
    return {decodedFrames:frames,httpFailures:failures,playbackInfoStatus:response.status(),serverError:code,visiblePlaybackError:true};
  }finally{if(h)await h.c.close();await api(`/Users/${b.Id}/Policy`,{method:'POST',token:admin,body:b.Policy});}
}
