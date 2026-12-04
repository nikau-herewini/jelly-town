// Generate only original test signals; refuse to overwrite an existing fixture set.
import { mkdirSync, writeFileSync, linkSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { requireLab, titles } from './lab-guard.mjs';
const root = requireLab(), staged = process.argv[4] === '--stage';
const media = join(root, staged ? 'staged-media' : 'media');
const [ffmpeg, ffprobe] = process.argv.slice(2);
if (!ffmpeg || !ffprobe) throw Error('Usage: node tools/p01/fixtures.mjs FFMPEG FFPROBE');
process.umask(0o077);
if (staged) {
  mkdirSync(join(root, 'media'), { recursive: true });
  for (const group of ['Shared', 'Restricted', 'Empty']) mkdirSync(join(root, 'media', group));
}
mkdirSync(media,{recursive:true});
for (const name of ['Shared','Restricted','Empty']) mkdirSync(join(media,name));
const folder = i => join(media,i===3?'Restricted':'Shared',titles[i]);
const movie = i => join(folder(i),titles[i]+(i===1?'.mkv':'.mp4'));
for (let i=0;i<titles.length;i++) {
  mkdirSync(folder(i));
  writeFileSync(join(folder(i),'movie.nfo'),`<movie><title>${titles[i]}</title><year>2026</year><genre>Experiment</genre><plot>Synthetic P01 fixture ${i+1}</plot></movie>\n`,{flag:'wx'});
}
function gen(args) { execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-n',...args],{stdio:['ignore','ignore','inherit']}); }
for (let i=0;i<2;i++) {
  const lavfi = s => ['-f','lavfi','-i',s];
  gen([...lavfi('testsrc2=size=320x180:rate=24:duration=360'), ...lavfi('sine=frequency=440:sample_rate=48000:duration=360'), ...(i?lavfi('sine=frequency=880:sample_rate=48000:duration=360'):[]),
    '-map','0:v','-map','1:a',...(i?['-map','2:a']:[]),'-vf',"drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf:text='%{pts\\:hms}':x=12:y=12:fontsize=18:fontcolor=white:box=1:boxcolor=black",
    '-threads','2','-c:v',i?'mpeg2video':'libx264','-pix_fmt','yuv420p','-g','48','-b:v',i?'760k':'300k',...(i?[]:['-profile:v','baseline','-preset','veryfast','-movflags','+faststart']),'-c:a','aac','-b:a','64k','-metadata:s:a:0','language=eng',...(i?['-metadata:s:a:1','language=fra']:[]),movie(i)]);
}
for (const i of [2,3]) linkSync(movie(0),movie(i));
for (const i of [0,1,3]) gen(['-f','lavfi','-i',`color=c=${['teal','purple','','orange'][i]}:s=120x180`,'-vf','drawbox=x=12:y=18:w=96:h=144:color=white:t=3','-frames:v','1','-threads','1',join(folder(i),'poster.png')]);
const time=n=>new Date(n*1000).toISOString().slice(11,23).replace('.',',');
writeFileSync(join(folder(1),titles[1]+'.eng.srt'),Array.from({length:72},(_,i)=>`${i+1}\n${time(i*5)} --> ${time(i*5+4.9)}\nP01 cue ${i}\n\n`).join(''),{flag:'wx'});
const fixture = titles.map((title,i)=>({title,bytes:statSync(movie(i)).size,sha256:createHash('sha256').update(readFileSync(movie(i))).digest('hex'), ...JSON.parse(execFileSync(ffprobe,['-v','error','-show_entries','stream=codec_name,codec_type,width,height:format=duration','-of','json',movie(i)],{encoding:'utf8'}))}));
writeFileSync(join(root,'fixtures.json'),JSON.stringify(fixture,null,2),{flag:'wx'});
console.log('Generated four 360-second fixture movies, three posters and one timed subtitle track.');
