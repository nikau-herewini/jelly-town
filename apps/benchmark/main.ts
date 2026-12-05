import { SIZES, type BenchRenderer, type RouteDriver, type Size } from './contracts.ts';
import { makeCatalogue, directoryRows } from './model-catalogue.ts';
import { newReport, id, ms, paint, sampleHeap, stage } from './report.ts';
import { screenReel } from './presentation.ts';

const requested = Number(new URL(location.href).searchParams.get('size') ?? '100');
const size: Size = SIZES.find(n => n === requested) ?? SIZES[0];
const report = window.p04Report = newReport(size);
let driver: RouteDriver | undefined, renderer: BenchRenderer | undefined;
let idleBaseline: { callbacks: number; draws: number } | undefined;
const button = (name: string) => id<HTMLButtonElement>(name);
function fail(error: unknown) {
  const message = error instanceof Error ? error.message : 'Unexpected diagnostic failure';
  const safe = message.replace(/(?:https?|file|blob):\S+/gi, '[resource]').slice(0, 480);
  if (error instanceof Error && 'failure' in error) report.failureCheckpoint = error.failure;
  report.errors.push(`${report.stage}: ${safe}`); stage(report, 'error');
  document.body.classList.remove('measuring'); driver?.stopIdle(); button('receipt').disabled = false;
  id('error').hidden = false; id('error').textContent = `Measurement stopped. ${safe}`;
}
window.addEventListener('error', e => fail(e.error ?? Error('Runtime error')));
window.addEventListener('unhandledrejection', e => fail(e.reason));
window.addEventListener('pagehide', () => { driver?.stopIdle(); renderer?.dispose(); }, { once: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ['loading-street','running','presenting'].includes(report.stage)) report.foregroundInterruptions++;
});
async function init() {
  const catalogue = makeCatalogue(size), search = id<HTMLInputElement>('search'), movies = id<HTMLOListElement>('movies');
  const details = id<HTMLDialogElement>('details'); let offset = 0, generation = 0, sourceRow: HTMLButtonElement | null = null;
  const sizeInput = id<HTMLSelectElement>('size'); sizeInput.value = String(size);
  sizeInput.onchange = () => { const u = new URL(location.href); u.searchParams.set('size', sizeInput.value); location.assign(u); };
  function selectFilm(itemId: string, row: HTMLButtonElement) {
    const start = performance.now(), movie = catalogue.byId.get(itemId);
    if (!movie) throw Error('W1: row did not resolve in the directory');
    sourceRow = row; id('card-id').textContent = movie.input.itemId; id('film-title').textContent = movie.input.title ?? 'Untitled';
    id('card-billing').textContent = [movie.input.year,...movie.input.genres].filter(Boolean).join(' / ');
    id('card-summary').textContent = movie.overview; details.showModal(); id('film-title').focus(); report.lastPanelId = itemId;
    void paint().then(() => { if (details.open && report.lastPanelId === itemId) report.panelMs = ms(performance.now() - start); });
  }
  button('card-back').onclick = () => details.close();
  details.onclose = () => (sourceRow?.isConnected ? sourceRow : search).focus();
  function list(timed: boolean) {
    const ticket = ++generation, start = performance.now(), query = search.value.trim();
    const batch = directoryRows(catalogue, query, offset);
    if (batch.length > 24) throw Error('W1: directory exceeded the row budget');
    const fragment = document.createDocumentFragment();
    for (const movie of batch) {
      const li = document.createElement('li'), row = document.createElement('button');
      const label = document.createElement('b'), meta = document.createElement('small');
      label.textContent = movie.input.title ?? 'Untitled'; meta.textContent = `${movie.input.itemId} / ${movie.input.genres[0] ?? 'Unclassified'} / ${movie.input.year ?? 'n.d.'}`;
      row.dataset.itemId = movie.input.itemId; row.onclick = () => selectFilm(movie.input.itemId,row);
      row.append(label,meta); li.append(row); fragment.append(li);
    }
    movies.replaceChildren(fragment); report.maxRows = Math.max(report.maxRows, movies.childElementCount);
    id('list-status').textContent = batch.length ? `Entries ${offset+1} to ${offset+batch.length} · ${size.toLocaleString('en-US')} films on file` : 'No matching entries';
    button('prev').disabled = !offset; button('next').disabled = batch.length < 24 || !directoryRows(catalogue,query,offset+24).length;
    if (timed) void paint().then(() => {
      if (ticket !== generation) return;
      const value = ms(performance.now()-start);
      if (query) report.searchMs = value; // Clearing a search must not overwrite the actual query latency.
      if (report.queryMeasurements.length < 80) report.queryMeasurements.push({query:query?'title-or-id':'all', keyClass:!query?'none':/^movie-\d{5}$/.test(query)?'id':'title', chars:query.length,rows:batch.length,ms:value});
    });
  }
  search.oninput = () => { offset=0; list(true); };
  button('prev').onclick = () => { offset=Math.max(0,offset-24); list(false); };
  button('next').onclick = () => { offset+=24; list(false); };
  list(false); button('street-open').disabled = false;
  button('street-open').onclick = () => { if (report.stage === 'browse') void open().catch(fail); };
  async function open() {
    const start = performance.now(); stage(report,'loading-street'); button('street-open').disabled=true;
    id('street').hidden=false; id('register').hidden=true;
    const { buildIndex } = await import('./model.ts');
    const index=await buildIndex(catalogue); report.planMs=ms(performance.now()-start);
    report.extent={parcels:index.plan.parcels.length,occupiedCells:Object.keys(index.plan.regions).length, farCell:index.farCell,
      homeId:index.stops.home.itemId,midId:index.stops.mid.itemId,farId:index.stops.far.itemId};
    if (index.byKey.size !== size || index.plan.parcels.length !== size) throw Error('W1: incomplete projected plan');
    const since=performance.now(), [{createBenchRenderer},{createRouteDriver}] = await Promise.all([import('./renderer.ts'),import('./route.ts')]);
    report.rendererImportMs=ms(performance.now()-since); const mounting=performance.now();
    renderer=createBenchRenderer(id<HTMLCanvasElement>('canvas')); report.device=renderer.device;
    window.addEventListener('p04-station', event => {
      const { name, stats } = (event as CustomEvent<{name:string;stats:ReturnType<BenchRenderer['stats']>}>).detail;
      id('extent').textContent=`${size.toLocaleString('en-US')} on file / ${stats.resident.entries} at ${name === 'return' ? 'home' : name} stop`;
    });
    driver=createRouteDriver(index,renderer); await driver.home(); report.home=renderer.stats(); await paint();
    report.firstMountMs=ms(performance.now()-mounting); report.streetMs=ms(performance.now()); report.streetFromOptInMs=ms(performance.now()-start);
    sampleHeap(report,'first street');
    id('message').textContent='Arrival · fixed Eco candidate · ready to measure'; button('run-route').disabled=false; stage(report,'street');
  }
  button('run-route').onclick = () => { if (report.stage==='street') void run().catch(fail); };
  async function run() {
    stage(report,'running'); button('run-route').disabled=true; document.body.classList.add('measuring');
    id('message').textContent='Measuring · warm-up, three timed routes and two additional returns';
    await driver!.run(result => {
      report.circuits.push(result); sampleHeap(report,result.label);
      id('message').textContent=`Completed ${result.label} · ${result.all.n} intervals · ${result.all.p95Ms.toFixed(1)} ms p95`;
    });
    if(report.foregroundInterruptions)throw Error('W3: window hidden during measurement');
    document.body.classList.remove('measuring'); idleBaseline={callbacks:driver!.idleCallbacks(),draws:renderer!.stats().work.draws};
    driver!.startIdle();
    const started=performance.now();
    while(driver!.idleCallbacks()-idleBaseline.callbacks<3 || renderer!.stats().work.draws-idleBaseline.draws<3){
      if(performance.now()-started>10000)throw Error('W4: no active optional draw loop'); await new Promise(done=>setTimeout(done,30));
    }
    stage(report,'ran'); button('presentation').disabled=false; button('receipt').disabled=false;
    id('message').textContent='Five measured returns complete. Screen the local reel to check media priority.';
  }
  button('presentation').onclick = () => {
    if (report.stage!=='ran') return;
    stage(report,'presenting'); button('presentation').disabled=true;
    void screenReel(driver!,renderer!,idleBaseline!).then(result=>{
      report.presentation=result; if(report.foregroundInterruptions)throw Error('W4: window hidden during measurement');
      sampleHeap(report,'after reel'); stage(report,'complete'); id('message').textContent='Survey complete · receipt ready · no hardware claim from an unqualified run';
    }).catch(fail);
  };
  button('receipt').onclick=()=>{
    const blob=new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}), url=URL.createObjectURL(blob), link=document.createElement('a');
    link.href=url; link.download=`p04-${size}-device-sample.json`; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  await paint(); report.browseMs=ms(performance.now()); sampleHeap(report,'first register'); stage(report,'browse');
}
void init().catch(fail);
