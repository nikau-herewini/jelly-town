// Exercise the actual media element, not just stream metadata. All inputs are known synthetic signals.
import { join } from 'node:path';
export async function resumeAndTracks({h,title,method,openItem,dir,check,wait,knownStop,test,stats,
  capture=(video,name)=>video.screenshot({path:join(dir,name)})}) {
  const {pg}=h,vid=pg.locator('video'),tid=k=>pg.getByTestId(k);
  const resumed=await test('app-resume-'+method,async()=>{
    const ix=h.log.reports.length;
    await openItem(h,title);await tid('resume').click();
    await pg.waitForFunction(()=>{const v=document.querySelector('video');return v && !v.paused && v.getVideoPlaybackQuality().totalVideoFrames>=4 && !v.seeking && v.currentTime>1;},null,{timeout:15_000});
    const t=await vid.evaluate(v=>{v.pause();return v.currentTime;});stats.appResumeSeconds=t;
    await capture(vid,'resume-'+method+'.png');
    await wait(()=>h.log.reports.slice(ix).some(r=>r.kind==='progress' && r.paused && Math.abs(r.ticks/1e7-t)<=1 && r.status===204),'No accepted absolute progress for resumed session');
    check(Math.abs(t-knownStop)<=5,'Application did not resume on the absolute movie timeline');
    await vid.evaluate(v=>v.play());return {positionSeconds:t};
  });
  if(method==='Transcode' && resumed) {
    await test('audio-selection',async()=>{
      const v=pg.locator('video');
      // Count positive zero crossings in decoded PCM from the actual video element. Do not change its clock/output graph.
      const tone=()=>v.evaluate(async el=>{
        const stream=el.captureStream(), track=stream.getAudioTracks()[0];if(!track)throw Error('No audio track');
        const reader=new MediaStreamTrackProcessor({track}).readable.getReader();let n=0,cross=0,prev=0,rate=0;
        const timer=setTimeout(()=>void reader.cancel(),3500);
        try {while(n<16384){const {value,done}=await reader.read();if(done)break;const a=new Float32Array(value.numberOfFrames);rate=value.sampleRate;value.copyTo(a,{format:'f32-planar',planeIndex:0});value.close();for(const sample of a){if(prev<0 && sample>=0)cross++;prev=sample;}n+=a.length;}return n>=16384?Math.round(cross*rate/n):0;}
        finally{clearTimeout(timer);await reader.cancel();for(const t of stream.getTracks())t.stop();}
      });
      const before=await tone();stats.defaultAudioHz=before;check(Math.abs(before-440)<20,'Wrong decoded default tone');
      const choices=await tid('audio-track').locator('option').evaluateAll(opts=>opts.map(o=>o.value).filter(Boolean));check(choices.length>=2,'Second synthetic track was not offered');
      const from=await v.evaluate(el=>el.currentTime),starts=h.log.reports.filter(r=>r.kind==='start').length;await tid('audio-track').selectOption(choices[1]);
      await wait(()=>h.log.reports.filter(r=>r.kind==='start').length>starts,'Audio change did not start a replacement session');const after=await tone();stats.selectedAudioHz=after;const to=await v.evaluate(el=>el.currentTime);
      check(Math.abs(after-880)<20,'Wrong decoded selected tone');check(Math.abs(from-to)<5,'Audio change unexpectedly restarted the movie');return {beforeHz:before,afterHz:after,fromSeconds:from,toSeconds:to};
    });
    await test('subtitle-selection',async()=>{
      check(await vid.evaluate(v=>![...v.textTracks].some(t=>t.mode==='showing'&&t.activeCues?.length)),'Subtitles appeared while Off');
      const options=await tid('subtitle-track').locator('option').evaluateAll(opts=>opts.map(o=>o.value).filter(Boolean));check(options.length>0,'Subtitle choice was not offered');
      await tid('subtitle-track').selectOption(options[0]);
      await pg.waitForFunction(()=>{const v=document.querySelector('video');return [...v.textTracks].some(t=>t.mode==='showing'&&[...(t.activeCues??[])].some(c=>c.text==='P01 cue '+Math.floor(v.currentTime/5)));},null,{timeout:12_000});
      const observed=await vid.evaluate(v=>({seconds:v.currentTime,cue:[...v.textTracks].flatMap(t=>[...(t.activeCues??[])]).map(c=>c.text).find(s=>/^P01 cue \d+$/.test(s))}));
      await capture(vid,'selected-subtitle.png');
      const starts=h.log.reports.filter(r=>r.kind==='start').length;await tid('subtitle-track').selectOption('');await wait(()=>h.log.reports.filter(r=>r.kind==='start').length>starts,'Disabling subtitle did not resume playback');
      await wait(async()=>vid.evaluate(v=>![...v.textTracks].some(t=>t.mode==='showing'&&t.activeCues?.length)),'Subtitle Off did not clear cues');return observed;
    });
  }
  if(await tid('stop').isVisible())await tid('stop').click();
}
