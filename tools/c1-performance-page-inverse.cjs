// Exact test-only inverses for reporting. Remove only reviewed deltas before
// older immutable source oracles reconstruct the original handler and page.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
const afterHash='4527f7d62dc0cd41d8a3a148c3feaef29fa781e7';
const beforeHash='c58b7f3125d27745f76f95d0dfa40748e0f46248';
const forwardCapture=`   }catch{}
   // Send the winning response first. Only then persist the uncompressed R6
   // observation, keeping this invocation alive without retrying account work.
   const sent=json(value);
   if(environment==='production'&&store===storage&&res.statusCode>=200&&res.statusCode<300&&
      operation!=='read-trade-session'&&(view?.weeklyPolicy||view?.decision?.weeklyPolicy)?.contract==='c1-r6-feasible-weekly-retain-six-v1'){
    const observedAt=new Date().toISOString();
    return import('../../lib/r6ForwardStore.js').then(m=>m.captureIssuedView({path,view,observedAt}))
     .then(()=>sent,()=>{try{console.error('R6_FORWARD_CAPTURE_FAILED');}catch{}return sent;});
   }
   return sent;`;
// Preserve the older immutable page oracle. Only the exact reviewed page can
// lose these five additions (status, save hook, callback, state and import).
function restoreSaleReview(source){
 source=require('./c1-r6-temporary-qqq-inverse.cjs').restore('pages/index.js',source);
 if(blob(source)!=='25cc0797557285c49dfdda3edcc7b93695533dff')return source;
 const rows=source.split('\n');
 for(const [line,count] of [[1256,4],[581,1],[474,4],[426,22],[5,1]])rows.splice(line-1,count);
 const original=rows.join('\n');
 assert.equal(blob(original),afterHash,'Exact pre-review page');
 return original;
}
function restore(file,source){
 source=require('./c1-r6-temporary-qqq-inverse.cjs').restore(file,source);
 if(file==='pages/index.js')source=restoreSaleReview(source);
 // Reconstruct the older receipt wording for archived recorder comparisons.
 if(file==='components/C1IntradayActivity.js'&&blob(source)==='c6f7f4ab3e7be986b4529f4b350c9f70baa2a9e9'){
  const seam="policy==='R6'&&receipt.side!=='sell'&&<> Reload when";
  assert.equal(source.split(seam).length,2);
  source=source.replace(seam,"policy==='R6'&&<> Reload when");
  assert.equal(blob(source),'6356498269d9a5849aa98d09befcbe4b44c25864','Exact pre-review receipt');
  return source;
 }
 if(file==='pages/api/c1-account.js'&&blob(source)==='e8400665c8f0a2ce57e11af9a5e55e7fece3b9ca'){
  const retain='   const view=value;\n';
  assert.equal(source.split(retain).length,2,'One original view retention');
  assert.equal(source.split(forwardCapture).length,2,'One exact post-send observer');
  source=source.replace(retain,'').replace(forwardCapture,'   }catch{}return json(value);');
  assert.equal(blob(source),'e5455992981f0489a9b69e8126aa1ab194f255d2','Exact pre-observer account handler');
  return source;
 }
 if(file!=='pages/index.js'||blob(source)!==afterHash)return source;
 for(const [after,before] of [
  ["import dynamic from 'next/dynamic';\n",''],
  ["const C1PerformanceTab=dynamic(()=>import('../components/C1PerformanceTab'),{ssr:false,loading:()=> <section className=\"card\" aria-label=\"R6 investment performance\"><p role=\"status\">Opening Performance…</p></section>});\n",''],
  ['{tab!=="performance"&&<button disabled={busy} onClick={handleReload}>{busy?"Reloading...":"Reload"}</button>}', '<button disabled={busy} onClick={handleReload}>{busy?"Reloading...":"Reload"}</button>'],
  ['["opportunities","portfolio","themes","single","performance"]','["opportunities","portfolio","themes","single"]'],
  ['    {tab==="performance"&&<C1PerformanceTab accountKey={syncKey}/>}\n',''],
  ['setTab(nextTab);if(nextTab==="performance")return;','setTab(nextTab);'],
 ]){
  assert.equal(source.split(after).length,2,'One exact Performance UI inverse seam');
  source=source.replace(after,before);
 }
 assert.equal(blob(source),beforeHash,'Exact prior production Home page is reconstructed');
 return source;
}
module.exports={restore,restoreSaleReview,blob,afterHash,beforeHash};
