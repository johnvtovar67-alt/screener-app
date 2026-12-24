// Exact test-only inverse. Remove the complete authorized Performance page
// delta before older immutable source oracles reconstruct historical pages.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
const afterHash='4527f7d62dc0cd41d8a3a148c3feaef29fa781e7';
const beforeHash='c58b7f3125d27745f76f95d0dfa40748e0f46248';
function restore(file,source){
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
module.exports={restore,blob,afterHash,beforeHash};
