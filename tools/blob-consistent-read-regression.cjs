const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const entry=require.resolve('@vercel/blob');
const metadata=JSON.parse(fs.readFileSync(path.resolve(path.dirname(entry),'../package.json'),'utf8'));
assert.equal(metadata.version,'3.0.1','Install the reviewed Blob SDK release with current origin-read and conditional-write support');
const {get}=require('@vercel/blob');
const vm=require('node:vm');
(async()=>{
 const previousFetch=globalThis.fetch,requests=[];let accountReads=0;
 globalThis.fetch=async(input,init={})=>{
  const url=new URL(input);requests.push({url,init});
  if(url.origin!=='https://fixture.private.blob.vercel-storage.com')throw Error('Unexpected non-fixture Blob request');
  let body,etag;
  if(url.pathname==='/old.json'){body={revision:7,holdings:[{symbol:'FIXTURE',shares:34}],records:[{date:'2026-09-08'}]};etag='W/"stored-version-7"';}
  else if(url.pathname==='/account.json'){
   accountReads++;
   body=accountReads===1?{revision:7}:{revision:7,holdings:[{symbol:'FIXTURE',shares:34}],records:[{date:'2026-09-08'}]};
   etag=accountReads===1?'"fixture-version-7"':'"stored-version-7"';
  }else throw Error('Unexpected fixture Blob path');
  return new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json',etag}});
 };
 try{
  const result=await get('https://fixture.private.blob.vercel-storage.com/account.json',{access:'private',useCache:false,token:'vercel_blob_rw_fixture_synthetic'});
  assert.equal(result.statusCode,200);assert.equal(result.blob.etag,'"fixture-version-7"');
  assert.equal(JSON.parse(await new Response(result.stream).text()).revision,7);
  assert(requests[0].url.searchParams.get('cache')==='0','Private origin read bypasses caches');
  // Exercise the production adapter against compression-dependent tags.
  // The old default read receives a weak validator and cannot save. The
  // adapter must explicitly request identity and preserve the exact tag.
  const body={revision:7,holdings:[{symbol:'FIXTURE',shares:34}],records:[{date:'2026-09-08'}]};
  const strong='"stored-version-7"';let writes=0;
  const source=fs.readFileSync('pages/api/c1-account.js','utf8');
  const adapter=source.slice(source.indexOf('const storage={'),source.indexOf('export function createC1AccountHandler'));
  const fixtureToken='vercel_blob_rw_fixture_synthetic';
  const box={Response,JSON,get:(pathname,options)=>get('https://fixture.private.blob.vercel-storage.com/'+pathname,{...options,token:fixtureToken}),
   put:async(pathname,serialized,options)=>{
    assert.equal(options.access,'private');assert.equal(options.allowOverwrite,true);
    if(options.ifMatch!==strong)throw new Error('Precondition failed');
    writes++;assert.deepEqual(JSON.parse(serialized).holdings,body.holdings);assert.deepEqual(JSON.parse(serialized).records,body.records);
   }};
  vm.createContext(box);vm.runInContext(adapter+'\nglobalThis.store=storage;',box);
  const old=await get('https://fixture.private.blob.vercel-storage.com/old.json',{access:'private',useCache:false,token:fixtureToken});
  assert.ok(old.blob.etag.startsWith('W/'));await new Response(old.stream).text();
  await assert.rejects(box.store.write('account.json',body,old.blob.etag),/Precondition failed/);
  const saved=await box.store.read('account.json');assert.equal(saved.etag,strong);assert.deepEqual(saved.record,body);
  await box.store.write('account.json',{...saved.record,revision:8,holdingRankReviews:[{verified:true}]},saved.etag);
  assert.equal(writes,1);
  await assert.rejects(box.store.write('account.json',body,'"stale-version"'),/Precondition failed/);
  assert.equal(writes,1,'Stale versions must still reject');
  assert.equal(requests.length,3,'Only fixture reads reached the SDK boundary');
  assert(requests.every(request=>request.url.searchParams.get('cache')==='0'));
  assert(requests.every(request=>new Headers(request.init.headers).get('authorization')==='Bearer '+fixtureToken));
  console.log('PASS: Blob SDK '+metadata.version+' sends the private origin-read parameter and uses identity encoding for account reads, preserves strong save tags and rejects weak/stale versions.');
 }finally{globalThis.fetch=previousFetch;}
})().catch(error=>{console.error(error);process.exitCode=1;});
