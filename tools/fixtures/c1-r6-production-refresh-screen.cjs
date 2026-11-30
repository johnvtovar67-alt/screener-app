// Actual released screen/provider/serializer; bounded invented production shape.
// Original published fixture bytes stay intact. Only discovery/provider inputs
// and a raw result-byte observer are added to its existing transport boundary.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{createRequire}=require('node:module');
function createR6ProductionRefreshScreen(fixture){
 const file=path.join(process.cwd(),'tools/fixtures/c1-normal-refresh-screen.cjs');let source=fs.readFileSync(file,'utf8');
 const before="  else if(['earnings-calendar','mergers-acquisitions-latest','news/stock','economic-calendar'].includes(endpoint))body=[];";
 const after=`  else if(endpoint==='mergers-acquisitions-latest'){
   await new Promise(resolve=>setTimeout(resolve,1250));
   const data=Array.from({length:4641},(_,i)=>({symbol:'ACQ'+i,targetedSymbol:'TARGET'+i,transactionDate:'2026-11-27'}));
   const page=Number(url.searchParams.get('page')||0),limit=Number(url.searchParams.get('limit')||1000);
   body=data.slice(page*limit,(page+1)*limit);if(limit===1000&&page===1)body[0]=data[999];
  }
  else if(['earnings-calendar','news/stock','economic-calendar'].includes(endpoint))body=[];`;
 const pairs=[[before,after],['candidates:symbols.map(symbol=>','candidates:[...symbols,...Array.from({length:134},(_,i)=>\'BROAD\'+i)].map(symbol=>'],['sourceUniverseSize:symbols.length,eligibleUniverseSize:symbols.length','sourceUniverseSize:symbols.length+134,eligibleUniverseSize:symbols.length+134']];
 pairs.push([' return{calls,logs,writes,state,quote,'," return{calls,logs,writes,state,quote,async quoteRequest(query){let status=200,body;await load(path.join(root,'pages/api/c1-stop-quote.js')).default({method:'GET',query},{setHeader(){},status(n){status=n;return this;},json(x){body=x;return this;}});return {status,body};},"]);
 for(const [old,next]of pairs){assert.equal(source.split(old).length,2,'Exact invented screen provider seam');source=source.replace(old,next);}
 const snapshotNeedle="return {...load(path.join(root,'lib/v11ProductionPolicy.js')).buildV11ProductionSnapshot(session,fixture.now),";
 assert.equal(source.split(snapshotNeedle).length,2,'Exact hosted snapshot identity fixture seam');
 source=source.replace(snapshotNeedle,snapshotNeedle+"snapshotId:'c1-dated-sp500:'+fixture.book.recordHash,");
 const module={exports:{}};vm.runInThisContext('(function(require,module){'+source+'\n})',{filename:file})(createRequire(file),module);
 const screen=module.exports.createNormalRefreshScreen(fixture),request=screen.request.bind(screen);screen.wire=[];
 screen.request=async(...args)=>{const result=await request(...args);screen.wire.push({bytes:Buffer.byteLength(JSON.stringify(result.body)),rows:result.body.stocks?.length,returned:result.body.meta?.returned,
  quoteCoverageAdequate:result.body.meta?.quoteCoverageAdequate,coveragePct:result.body.meta?.coveragePct,scan:result.body.meta?.c1UniverseScan});return result;};
 return screen;
}
module.exports={createR6ProductionRefreshScreen};
