// Real production modules, default bindings and cron handler. All storage and
// provider traffic is confined to an in-memory synthetic fixture.
const assert=require('node:assert/strict'),Module=require('node:module'),z=require('node:zlib'),crypto=require('node:crypto');
require('tsx/cjs');
const original=Module._load,db=new Map(),writes=[];
Module._load=function(request,...args){
 if(request==='@vercel/blob')return {
  async get(path){const row=db.get(path);return row?{statusCode:200,blob:{pathname:path,etag:row.etag},stream:new Response(row.bytes).body}:null;},
  async list(){return {blobs:[],hasMore:false};},
  async put(path,bytes){const data=Buffer.from(bytes);const etag='v'+(writes.length+1);db.set(path,{bytes:data,etag});writes.push(path);return {etag};}
 };
 return original.call(this,request,...args);
};
global.fetch=async()=>{throw Error('Synthetic provider outage');};
process.env.CRON_SECRET='synthetic-only';process.env.VERCEL_ENV='production';
delete process.env.FMP_API_KEY;delete process.env.FMP_KEY;
const {compileC1LiveInput}=require('../lib/c1LiveInput.js');
const {c1WeeklySourceCalendar}=require('../lib/c1WeeklySource.js');
const {acceptC1DatedInput}=require('../lib/c1DatedBook.js');
const {c1DatedBookPath}=require('../lib/c1DatedBookStore.js');
const {c1R6ScheduledF}=require('../lib/c1WeeklyPolicy.js');
const {nextC1PolicySession}=require('../lib/c1AccountStockCooldown.js');
const NativeDate=Date;
let at=NativeDate.parse('2026-12-28T22:00:00Z');
global.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[at]));}static now(){return at;}};
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function response(){return {code:200,body:null,setHeader(){},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};}
(async()=>{
 const date='2026-12-28',observedAt=new Date().toISOString(),from='2025-05-26';
 assert(c1R6ScheduledF(date));assert.equal(nextC1PolicySession(date),'2026-12-29');
 assert(c1R6ScheduledF('2027-01-05'));assert.equal(nextC1PolicySession('2027-01-05'),'2027-01-06');
 const dates=c1WeeklySourceCalendar(from,date);
 const members=Array.from({length:500},(_,i)=>({symbol:'T'+i,name:'Synthetic '+i,sector:'Sector'+i%12}));
 const histories=Object.fromEntries([...members.map(m=>m.symbol),'SPY','QQQ'].map((symbol,i)=>[symbol,dates.map((date,j)=>{
  const close=100+j*(.05+i*.0001);return {date,open:close-.01,low:close-.1,high:close+.1,close,volume:1e7,adjusted:true};})]));
 const input=compileC1LiveInput({universe:'sp500',members,histories,observedAt,fromDate:from});
 input.sourceReceipt={provider:'FMP',membershipEndpoint:'sp500-constituent',membershipSha256:hash(members),membershipCheckedTwice:true,
  priceEndpoint:'historical-price-eod/dividend-adjusted',fromDate:from,throughDate:date,priceResponsesSha256:hash(histories),compilerSource:'historicalSignalEvaluator.compilePointInTimeSignals'};
 const book=acceptC1DatedInput(null,input,new Date());
 const path=c1DatedBookPath('sp500');db.set(path,{bytes:z.gzipSync(JSON.stringify(book)),etag:'fixture-original'});
 const originalHash=book.recordHash,cron=require('../pages/api/cron/c1-index.js').default;
 const res=response();await cron({method:'GET',headers:{authorization:'Bearer synthetic-only'}},res);
 assert.equal(res.code,200);assert.equal(res.body.sourceSessionDate,date);assert.equal(res.body.executable,false);
 assert.equal(JSON.parse(z.gunzipSync(db.get(path).bytes)).recordHash,originalHash);
 assert.equal(writes.filter(p=>p===path).length,0,'Daily book remains unchanged');
 // Real provider outage is tolerated only for observational diagnostics. No live account or broker is connected.
 console.log('PASS synthetic production cron successful daily preparation, provider outage isolation, immutable book, Dec 28/29 and Jan 5/6 cadence');
})().catch(e=>{console.error(e);process.exitCode=1;});
