// Invented live-source/handler carrier. Original financial/source fixtures stay
// byte-exact; all compilation, selection, money and API functions are real.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto'),Module=require('node:module');
const baseline=require('../c1-r6-source-certificate-regression.cjs'),loader=baseline.loader,clone=x=>JSON.parse(JSON.stringify(x)),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function createFirstSourceFixture(){
 const source=loader.load('lib/c1WeeklySource.js'),firstAPI=loader.load('lib/c1R6FirstSource.js'),F=firstAPI.C1_R6_FIRST_SOURCE_DATE,bookAPI=loader.load('lib/c1DatedBook.js'),compile=loader.load('lib/c1LiveInput.js').compileC1LiveInput;
 const originalHistories=clone(baseline.histories);for(const bars of Object.values(originalHistories)){const last=bars.at(-1);bars.push({...last,date:F,...Object.fromEntries(['open','high','low','close'].map(k=>[k,last[k]*1.001]))});}
 const originalObservedAt='2026-11-30T21:30:00.000Z',originalInput=compile({universe:'sp500',members:baseline.members,histories:originalHistories,observedAt:originalObservedAt,fromDate:originalHistories.SPY[0].date,includeWeeklyPublicFacts:true});
 originalInput.sourceReceipt={...baseline.input.sourceReceipt,throughDate:F,priceResponsesSha256:hash(originalHistories)};originalInput.priorSessionPrices={date:baseline.date,closes:Object.fromEntries(baseline.input.session.prices.map(row=>[row.symbol,row.close]))};
 const legacy=bookAPI.acceptC1DatedInput(baseline.legacy,originalInput,new Date(originalObservedAt)),originalNative=Object.fromEntries(baseline.members.map(m=>{const b=originalHistories[m.symbol].at(-1),rows=[{symbol:m.symbol,date:F,adjOpen:b.open,adjHigh:b.high,adjLow:b.low,adjClose:b.close,volume:b.volume}];return[m.symbol,{...baseline.nativeEvidence[m.symbol],sourceDate:F,requestedFrom:F,requestedThrough:F,acquiredAt:'2026-11-30T21:31:00.000Z',rows,rowsSHA256:hash(rows),responseSHA256:hash(rows)}];}));
 const originalSupplement=source.buildC1WeeklySourceSupplement({input:originalInput,members:baseline.members,histories:originalHistories,dates:originalHistories.SPY.map(row=>row.date),sourceReceipt:originalInput.sourceReceipt,nativeEvidence:originalNative}),book=bookAPI.acceptC1DatedInput(legacy,{...originalInput,weeklySupplement:originalSupplement},new Date('2026-11-30T21:32:00.000Z'));
 const original={...baseline,input:originalInput,legacy,book,date:F,observedAt:originalObservedAt,histories:originalHistories,nativeEvidence:originalNative};
 const histories=clone(original.histories),dates=histories.SPY.map(row=>row.date),bars=histories.T450;
 for(let i=0;i<bars.length-1;i++){const scale=.55+.45*i/(bars.length-1);for(const k of ['open','high','low','close'])bars[i][k]*=scale;}
 const observedAt='2026-11-30T21:35:00.000Z',input=loader.load('lib/c1LiveInput.js').compileC1LiveInput({universe:'sp500',members:original.members,histories,observedAt,fromDate:dates[0],includeWeeklyPublicFacts:true});
 input.sourceReceipt={...original.input.sourceReceipt,priceResponsesSha256:hash(histories)};
 const nativeEvidence=clone(original.nativeEvidence);for(const e of Object.values(nativeEvidence))e.acquiredAt='2026-11-30T21:35:30.000Z';
 const pending=source.buildC1WeeklySourceSupplement({input,members:original.members,histories,dates,sourceReceipt:input.sourceReceipt}),complete=source.c1WeeklyWithNativeEvidence(pending,nativeEvidence);
 input.weeklySupplement=pending;
 let now=new Date('2026-11-30T21:36:00.000Z'),serial=1;const bookPath='fixture/original-sp500.json.gz',firstPath=firstAPI.c1R6FirstSourcePath(bookPath),data=new Map([[bookPath,{record:clone(original.legacy),etag:'v1'}]]),writes=[];
 const store={async read(p){return data.has(p)?clone(data.get(p)):null;},async write(p,r,etag){const old=data.get(p);assert.equal(etag,old?.etag,'Actual source store uses the exact conditional version');const next={record:clone(r),etag:'v'+(++serial)};data.set(p,next);writes.push(p);return {etag:next.etag};}};
 const never=()=>{throw Error('No external I/O in first-source fixture');},names=['enrichStoredC1WeeklySource','readStoredC1DatedBook'],imports={...loader.load('lib/c1DatedBook.js'),...source,...firstAPI,...loader.load('lib/c1WeeklySourceReadiness.js'),...loader.load('lib/c1WeeklyPolicy.js'),...loader.load('lib/marketSession.js'),randomUUID:crypto.randomUUID,observeC1MarketScreen:never,collectC1LiveInput:never,collectC1WeeklyNativeSource:never,archiveC1WeeklySourceObservation:never,readC1WeeklySourceObservations:never,get:never,put:never};
 const box={...imports,Date,process,console,Buffer,Response,setTimeout,clearTimeout};vm.createContext(box);
 vm.runInContext(fs.readFileSync('lib/c1DatedBookStore.js','utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'')+';globalThis.api={'+names.join(',')+'};',box,{filename:'lib/c1DatedBookStore.js'});
 const selection={value:null,book:null};let collects=0,nativeCalls=0;
 async function produce(extra={}){return box.api.enrichStoredC1WeeklySource({now,clock:()=>now.getTime(),store,path:bookPath,collect:async()=>{collects++;return clone(input);},collectNative:async({checkpoint})=>{nativeCalls++;await checkpoint(complete);},archive:never,readWeekly:null,...extra});}
 const file=path.resolve('tools/fixtures/c1-r6-live-workflow-api.cjs'),base=fs.readFileSync(file,'utf8');let helper=base;
 const operations=[
  ["let now=new Date('2026-11-30T15:00:00.000Z')","let now=new Date('2026-12-01T15:00:00.000Z')"],
  ['get book(){return pending?source.legacy:source.book;}','get book(){return selection.book||source.legacy;}'],
  ["const source=require('../c1-r6-source-certificate-regression.cjs')",'const source=module.firstOriginal'],
  ["'2026-11-30T14:30:00.000Z'","'2026-12-01T14:30:00.000Z'"],
  ['readBook:async()=>({record:fixture.book})','readBook:async()=>({record:fixture.book,firstSelectionSource:selection.value})'],
  ['const fixture={root,loader,','const fixture={root,loader,setStored(value){stored=clone(value);etag=\'"competing-winner"\';},get rawStored(){return stored;},'],
  ['write:async(_path,next,expected)=>{assert.equal(expected,etag);','write:async(_path,next,expected)=>{if(fixture.beforeNextWrite){const run=fixture.beforeNextWrite;delete fixture.beforeNextWrite;await run();}assert.equal(expected,etag);']
 ];
 for(const [from,to]of operations){assert.equal(helper.split(from).length,2);helper=helper.replace(from,to);}let inverse=helper;for(const [from,to]of [...operations].reverse())inverse=inverse.replace(to,from);assert.equal(inverse,base,'Only declared reversible fixture transports');
 helper=helper.replaceAll("'2026-11-30'","'2026-12-01'");
 helper=helper.replace('function createR6WorkflowApi(){','function createR6WorkflowApi(){const selection=module.firstSelection;');
 const mod=new Module(file,module);mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));mod.firstSelection=selection;mod.firstOriginal=original;mod._compile(helper,file);
 return {original,loader,input,pending,complete,store,data,writes,bookPath,firstPath,selection,source,firstAPI,produce,get now(){return now;},set now(value){now=new Date(value);},get collects(){return collects;},get nativeCalls(){return nativeCalls;},createApi:mod.exports.createR6WorkflowApi,read:()=>box.api.readStoredC1DatedBook('sp500',{now,store,path:bookPath}),clone,hash};
}
module.exports={createFirstSourceFixture};
