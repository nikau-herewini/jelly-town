import type { Parcel, Point, StreetPlan } from '../../src/generation/streets/types.ts';
const NS='http://www.w3.org/2000/svg';
export const districtInk:Record<string,string>={Crime:'#bba276',Romance:'#b98e80',Action:'#8b9d95',Horror:'#a698b1','Science Fiction':'#76a9a9',Mixed:'#a5a58b'};
function el<K extends keyof SVGElementTagNameMap>(tag:K,attrs:Record<string,string|number>){const node=document.createElementNS(NS,tag);for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));return node;}
const points=(coords:Point[])=>coords.map(([x,,z])=>`${x},${z}`).join(' ');
// Survey route on the published graph. This overlay is independent of the CPU clearance oracle.
export function trace(plan:StreetPlan,lot:Parcel|undefined){
  if(!lot||!plan.arrival)return {coords:[] as Point[],metres:0};
  const nodes=new Map(plan.nodes.map(n=>[n.id,n.at]));const next=new Map<string,string[]>();
  for(const {a,b} of plan.edges){if(!next.has(a))next.set(a,[]);if(!next.has(b))next.set(b,[]);next.get(a)!.push(b);next.get(b)!.push(a);}
  // A reproducible BFS example route, not a shortest-distance or navigation claim.
  const queue=[plan.arrival],seen=new Map<string,string|null>([[plan.arrival,null]]);
  for(let i=0;i<queue.length&&!seen.has(lot.terminal);i++)for(const k of next.get(queue[i])||[])if(!seen.has(k)){seen.set(k,queue[i]);queue.push(k);}
  if(!seen.has(lot.terminal))return {coords:[] as Point[],metres:0};
  const coords:Point[]=[];let n:string|null=lot.terminal,cm=0;while(n!==null){const p=nodes.get(n)!;if(coords.length){const q=coords.at(-1)!;cm+=Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);}coords.push(p);n=seen.get(n)??null;}
  return {coords:coords.reverse(),metres:cm/100};
}
export function paintMap(svg:SVGSVGElement,plan:StreetPlan,lot:Parcel|undefined,eye:Point|null,whole:boolean,choose:(key:string)=>void){
  svg.replaceChildren();const title=el('title',{});title.textContent='Street plan: signed centimetres, north up. Dots are cinema thresholds.';svg.append(title);
  const vertices=plan.surfaces.flatMap(s=>s.corners);const minX=Math.min(...vertices.map(p=>p[0]),...(vertices.length?[]:[0]))-700,maxX=Math.max(...vertices.map(p=>p[0]),...(vertices.length?[]:[0]))+700,
    minZ=Math.min(...vertices.map(p=>p[2]),...plan.parcels.map(p=>p.bounds[1]),...(vertices.length?[]:[0]))-400,maxZ=Math.max(...vertices.map(p=>p[2]),...plan.parcels.map(p=>p.bounds[3]),...(vertices.length?[]:[0]))+400;
  const lens=eye&&!whole, min=lens?eye[0]-5000:minX, w=lens?10000:Math.max(100,wSafe(maxX-minX));
  const z=lens?eye[2]-3400:minZ,h=lens?6800:Math.max(2000,maxZ-minZ);
  svg.setAttribute('viewBox',`${min} ${z} ${w} ${h}`);svg.setAttribute('xmlns',NS);svg.setAttribute('width','900');svg.setAttribute('height','360');
  svg.append(el('rect',{x:min,y:z,width:w,height:h,fill:'#e4e8d6'}));
  const surfaces=document.createDocumentFragment(),plots=document.createDocumentFragment(),doors=document.createDocumentFragment();
  const fills={road:'#b1b5ac',pavement:'#f8f1da',crossing:'#f1deab',apron:'#dfd9c8'};
  for(const s of plan.surfaces)surfaces.append(el('polygon',{points:points(s.corners),fill:fills[s.kind],stroke:fills[s.kind],'stroke-width':1}));
  svg.append(surfaces);
  for(const p of plan.parcels){const [x0,z0,x1,z1]=p.bounds;const selected=p.key===lot?.key;
    const rect=el('rect',{x:x0,y:z0,width:x1-x0,height:z1-z0,rx:20,fill:districtInk[p.group]??districtInk.Mixed,stroke:selected?'#622c25':'#4a625a','stroke-width':selected?28:8,'data-plot':p.id});
    const tooltip=el('title',{});tooltip.textContent=`${p.group} · ${p.id}`;rect.append(tooltip);rect.addEventListener('click',()=>choose(p.key));plots.append(rect);
    doors.append(el('circle',{cx:p.door[0],cy:p.door[2],r:selected?57:30,fill:selected?'#963d2e':'#314b42','data-door':p.key}));
  }svg.append(plots);
  const route=trace(plan,lot);if(route.coords.length)svg.append(el('polyline',{points:points(route.coords),fill:'none',stroke:'#9e503c','stroke-width':28,'stroke-linejoin':'round','stroke-linecap':'round'}));
  svg.append(doors);const arrival=plan.nodes.find(n=>n.id===plan.arrival);if(arrival){const [x,,z]=arrival.at;svg.append(el('circle',{cx:x,cy:z,r:58,fill:'#ebc174',stroke:'#243b32','stroke-width':15}));}
  if(eye)svg.append(el('circle',{cx:eye[0],cy:eye[2],r:86,fill:'none',stroke:'#2b4c67','stroke-width':20}));
  return route.metres;
}
function wSafe(n:number){return Number.isFinite(n)?n:1000;}
export function mapAnchors(svg:SVGSVGElement){return [...svg.querySelectorAll<SVGCircleElement>('circle[data-door]')].map(p=>({key:p.dataset.door!,at:[Number(p.getAttribute('cx')),Number(p.getAttribute('cy'))]}));}
