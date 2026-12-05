// Expand the original, signed P02 pixels only for this benchmark. No media service.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';
import { posters } from '../../apps/workshop/fixtures/art-manifest.ts';

const table = Array.from({length:256}, (_,n) => {
  for (let i=0;i<8;i++) n=(n>>>1)^((n&1)?0xedb88320:0); return n>>>0;
});
function chunk(type: string, data: Buffer) {
  const b=Buffer.alloc(data.length+12); b.writeUInt32BE(data.length); b.write(type,4,4,'ascii'); data.copy(b,8);
  let crc=0xffffffff; for(const v of b.subarray(4,-4))crc=(crc>>>8)^table[(crc^v)&255];
  b.writeUInt32BE((crc^0xffffffff)>>>0,b.length-4); return b;
}
export function* prints(root: string) {
  for(const [id,source] of Object.entries(posters).sort(([a],[b])=>a<b?-1:1)) {
    const bytes=readFileSync(join(root,'apps/workshop/fixtures/art',id+'.png'));
    if(createHash('sha256').update(bytes).digest('hex')!==source.sha256)throw Error(`P02 print changed: ${id}`);
    const hdr=Buffer.from(bytes.subarray(16,29));
    if(hdr.readUInt32BE(0)!==source.width || hdr.readUInt32BE(4)!==source.height || hdr.readUInt8(8)!==8 || hdr.readUInt8(9)!==2)throw Error('Unexpected P02 PNG header');
    const segments: Buffer[]=[]; for(let i=8;i<bytes.length;) {const n=bytes.readUInt32BE(i);if(bytes.toString('ascii',i+4,i+8)==='IDAT')segments.push(bytes.subarray(i+8,i+8+n)); i+=n+12;}
    const raw=inflateSync(Buffer.concat(segments)), width=source.width*4,height=source.height*4, stride=3*width+1, srcStride=3*source.width+1;
    if(raw.length!==srcStride*source.height)throw Error('Unexpected PNG length');
    const scan=Buffer.alloc(stride*height);
    for(let y=0;y<source.height;y++) {
      if(raw[y*srcStride]!==0)throw Error('Expected P02 unfiltered RGB rows');
      const dst=y*4*stride;
      for(let x=0;x<source.width;x++){
        const a=y*srcStride+1+3*x, b=dst+1+12*x;
        for(let k=0;k<4;k++){scan[b+3*k]=raw[a];scan[b+3*k+1]=raw[a+1];scan[b+3*k+2]=raw[a+2];}
      }
      for(let j=1;j<4;j++)scan.copy(scan,dst+j*stride,dst,dst+stride);
    }
    hdr.writeUInt32BE(width,0);hdr.writeUInt32BE(height,4);
    yield {id,width,height,bytes:Buffer.concat([bytes.subarray(0,8),chunk('IHDR',hdr),chunk('IDAT',deflateSync(scan,{level:9})),chunk('IEND',Buffer.alloc(0))])};
  }
}
