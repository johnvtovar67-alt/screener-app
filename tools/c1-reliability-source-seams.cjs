// Exact, declared October30 reliability seams before immutable older oracles.
// Current behavior is exercised separately by the operational/client/journey/
// refresh-frame/provider regressions and the real Home/App browser rehearsal.
// Neither baseline hashes nor the earlier financial assertions are changed.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const seams=require('./fixtures/c1-reliability-source-seams.json');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
function restore(file,source){
 source=require('./c1-r6-missed-buy-second-chance-inverse.cjs').restore(file,source);
 if(file==='pages/api/cron/full-market-discovery.js'){
  const diagnosticImport='import { collectC1FmpMembershipDiagnostic } from "../../../lib/c1FmpMembershipDiagnostic";\n';
  if(source.split(diagnosticImport).length!==2)throw Error('Expected one FMP membership diagnostic import');
  source=source.replace(diagnosticImport,'');
  const memoryStart=source.indexOf('function memorySnapshot() {');
  const memoryEnd=source.indexOf('\n\nfunction authorized(req)',memoryStart);
  if(memoryStart<0||memoryEnd<0||source.indexOf('function memorySnapshot() {',memoryStart+1)>=0)
    throw Error('Expected one isolated memory sampling helper');
  source=source.slice(0,memoryStart)+source.slice(memoryEnd+2);
  const probeStart=source.indexOf('    const memoryBefore = memorySnapshot();');
  const discoveryStart=source.indexOf('    const snapshot = await refreshFullMarketDiscovery();',probeStart);
  if(probeStart<0||discoveryStart<0||source.indexOf('    const memoryBefore = memorySnapshot();',probeStart+1)>=0)
    throw Error('Expected one isolated membership probe block');
  source=source.slice(0,probeStart)+source.slice(discoveryStart);
  for(const line of ['    const memoryAfterDiscovery = memorySnapshot();\n','    const memoryAfterFundamentals = memorySnapshot();\n']){
    if(source.split(line).length!==2)throw Error('Expected one exact memory sample '+line.trim());
    source=source.replace(line,'');
  }
  const memoryLogStart=source.indexOf('    console.info("[c1-full-market-discovery-memory]", JSON.stringify({');
  const memoryLogEnd=source.indexOf('    res.setHeader("Cache-Control", "no-store");',memoryLogStart);
  if(memoryLogStart<0||memoryLogEnd<0)throw Error('Expected one exact memory telemetry block');
  source=source.slice(0,memoryLogStart)+source.slice(memoryLogEnd);
  const revised='export const config = { maxDuration: 240 };';
  if(source.split(revised).length!==2)throw Error('Expected one scheduled bulk refresh duration');
  return source.replace(revised,'export const config = { maxDuration: 60 };');
 }
 source=require('./c1-r6-live-seams.cjs').restore(file,source);
 source=require('./c1-opening-sale-source-seams.cjs').restore(file,source);
 source=require('./c1-index-diagnostic-source-seams.cjs').restore(file,source);
 source=require('./c1-stop-verification-source-seams.cjs').restore(file,source);
 const record=seams[file];if(!record)return source;
 if(blob(source)===record.baselineBlob)return source;
 assert.equal(blob(source),record.authorizedBlob,'Complete declared reliability source: '+file);
 for(const {before,after}of [...record.chunks].reverse()){
  assert.equal(source.split(after).length,2,'One exact reliability seam: '+file);
  source=source.replace(after,before);
 }
 assert.equal(blob(source),record.baselineBlob,'Complete pre-program Git blob: '+file);return source;
}
module.exports={restore};
