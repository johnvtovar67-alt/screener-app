import {observeC1MarketScreen} from './c1MarketScreenObservation';
import { get, put } from '@vercel/blob';
import { gzipSync, gunzipSync } from 'node:zlib';
import { acceptC1DatedInput, acceptC1WeeklySourceSupplement, c1DatedBookView, createC1IndexJSONReader } from './c1DatedBook';
import {collectC1LiveInput} from './c1LiveInputProvider';
import {collectC1WeeklyNativeSource} from './c1WeeklyNativeSourceProvider';
import {archiveC1WeeklySourceObservation,readC1WeeklySourceObservations} from './c1IndexObservationStore';
import {c1WeeklySourceReadiness} from './c1WeeklySourceReadiness';
import {certifyC1WeeklySupplement} from './c1WeeklySource';
import {c1R6ScheduledF} from './c1WeeklyPolicy';
import {latestCompletedMarketSessionDay,marketSessionDistance} from './marketSession';
import {verifyC1FormationMembership} from './c1IndexReconciliation';
import {createHash,randomUUID} from 'node:crypto';
import {registerC1PublicHistory} from './c1R6PublicHistory';
import {c1R6FirstSourcePath,c1R6FirstSourceWindow,acceptC1R6FirstSource,verifyC1R6FirstSource,C1_R6_FIRST_SOURCE_DATE,C1_R6_FIRST_APPROVED_AT} from './c1R6FirstSource';

export function c1DatedBookPath(universe, environment = process.env.VERCEL_ENV, commit = process.env.VERCEL_GIT_COMMIT_SHA) {
  if (!['nasdaq', 'sp500'].includes(universe)) throw new Error('Explicit index universe required');
  if (environment === 'production') {
    if (universe !== 'sp500') throw new Error('The production index source is S&P 500');
    return 'research/c1-dated-index-production-v1/sp500.json.gz';
  }
  if (!/^[a-f0-9]{7,40}$/.test(commit || '')) throw new Error('Preview commit identity required');
  return `research/c1-dated-index-preview-${commit}/${universe}.json.gz`;
}
// This is the accepted September 10 input from PR #149. A release copies this
// exact observed book; it never invents a new observation or resets its clock.
export const C1_ACCEPTED_INDEX_SEED = Object.freeze({
  path: 'research/c1-dated-index-preview-4243623887da521168904284b0ab26040011ec90/sp500.json.gz',
  sessionDate: '2026-09-10',
  sourceHash: '9e39c40cd5c9a70025a4e68e72c6f5069cc47de463dcb93db669b35eede25592',
});
const storage = {
  async read(path) {
    const response = await get(path, { access: 'private', useCache: false });
    if (!response) return null;
    if (response.statusCode !== 200 || !response.blob?.etag) throw new Error('Dated model storage identity unavailable');
    return { etag: response.blob.etag, record: JSON.parse(gunzipSync(Buffer.from(await new Response(response.stream).arrayBuffer())).toString()) };
  },
  async write(path, record, etag) {
    return put(path, gzipSync(JSON.stringify(record)), { access: 'private', addRandomSuffix: false,
      allowOverwrite: Boolean(etag), ...(etag ? { ifMatch: etag } : {}), contentType: 'application/gzip', cacheControlMaxAge: 0 });
  }
};
export async function prepareStoredC1DatedBook({ now = new Date(), store = storage,
  path = c1DatedBookPath('sp500') } = {}) {
  const existing = await store.read(path);
  if (existing) {
    if (existing.record.universe !== 'sp500') throw new Error('Stored index universe mismatch');
    const view=c1DatedBookView(existing.record, [], now);
    observeC1MarketScreen(existing.record,view,now);
    return view;
  }
  const seed = await store.read(C1_ACCEPTED_INDEX_SEED.path);
  if (!seed || seed.record.universe !== 'sp500' || seed.record.captures?.length !== 1 ||
      seed.record.captures[0].sessionDate !== C1_ACCEPTED_INDEX_SEED.sessionDate ||
      seed.record.captures[0].hash !== C1_ACCEPTED_INDEX_SEED.sourceHash)
    throw new Error('The accepted index seed is missing or changed; no new baseline permitted');
  const view = c1DatedBookView(seed.record, [], now);
  try { await store.write(path, seed.record); }
  catch (error) {
    const winner = await store.read(path);
    if (!winner || winner.record.recordHash !== seed.record.recordHash) throw error;
    return c1DatedBookView(winner.record, [], now);
  }
  return view;
}
export async function connectStoredC1DatedInput(input, { holdings = [], now = new Date(), store = storage,
  path = c1DatedBookPath(input.universe), observations = [] } = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const saved = await store.read(path), next = acceptC1DatedInput(saved?.record || null, input, now, { observations });
    // Reject invalid account input before writing. The account itself is never stored.
    const view = c1DatedBookView(next, holdings, now);
    if (next === saved?.record) return view;
    try { await store.write(path, next, saved?.etag); return view; }
    catch (error) {
      if (attempt) throw error;
      // SDK create-conflicts can be generic BlobError instances. Establish a
      // competing saved record by reading it; never infer permission to overwrite.
      const winner = await store.read(path);
      if (!winner) throw error;
      const accepted = acceptC1DatedInput(winner.record, input, now, { observations });
      if (accepted === winner.record) return c1DatedBookView(accepted, holdings, now);
    }
  }
  throw new Error('Dated model write conflict');
}

// One private, immutable copy of the public-market index only. No account,
// derived decisions or mutable parsed records. Each read must reach origin,
// including on warm instances. The producer and its CAS reads are separate.
const MAX_INDEX_GZIP_BYTES = 32 * 1024 * 1024, MAX_INDEX_JSON_BYTES = 256 * 1024 * 1024;
let indexCopy;
async function readPageIndex(path, now) {
  const prior = indexCopy?.path === path ? indexCopy : null;
  const options = { access: 'private', useCache: false, headers: { 'accept-encoding': 'identity' } };
  try {
    let response = await get(path, prior?.etag ? { ...options, ifNoneMatch: prior.etag } : options);
    if (response?.statusCode === 304) {
      if (prior?.etag && response.blob?.pathname === path && response.blob.etag === prior.etag)
        return prior.read(now);
      // An incomplete validator never authorizes reuse.
      response = await get(path, options);
    }
    if (!response) {
      if (indexCopy === prior) indexCopy = undefined;
      return null;
    }
    const etag = response.blob?.etag;
    if (response.statusCode !== 200 || !etag || response.blob.pathname !== path)
      throw new Error('Dated model storage identity unavailable');
    const bytes = Buffer.from(await new Response(response.stream).arrayBuffer());
    // Some stores return the whole body even for matching validators. A
    // success response must prove byte equality, regardless of its ETag.
    const digest = createHash('sha256').update(bytes).digest('hex');
    // Another request may have finished verifying this version while the
    // body was in flight. It cannot supply this request's origin check.
    const verified = indexCopy?.path === path && indexCopy.digest === digest ? indexCopy : prior;
    let read = verified?.read;
    if (digest !== verified?.digest) {
      const json = gunzipSync(bytes);
      const index = createC1IndexJSONReader(json.toString());
      read = index.read;
      const sessions = index.record.model?.sessions;
      if (bytes.length > MAX_INDEX_GZIP_BYTES || json.length > MAX_INDEX_JSON_BYTES || !Array.isArray(sessions)
          || sessions.some(row => row.accountHoldingSignals || row.legacyHoldingSignals || row.accountHoldingRanks)) {
        indexCopy = undefined;
        return read(now);
      }
      registerC1PublicHistory(index.record);
    }
    const strong = typeof etag === 'string' && /^(?:"[\x21\x23-\x7e]+"|[a-zA-Z0-9._-]+)$/.test(etag);
    indexCopy = { path, etag: strong ? etag : null, digest, read };
    return read(now);
  } catch (error) {
    if (indexCopy === prior) indexCopy = undefined;
    throw error;
  }
}
async function readFirstSelection(store, path, universe, now) {
  if(universe==='sp500'&&now.toISOString()>=C1_R6_FIRST_APPROVED_AT)try{return await store.read(c1R6FirstSourcePath(path));}
  catch(error){if(error?.name==='SyntaxError'||String(error?.code||'').startsWith('Z_'))throw error;}
}

// Fast read for both existing page APIs. Collection remains a separate bounded
// operation; ordinary page analysis never starts 500 provider requests.
export async function readStoredC1DatedBook(universe, { now = new Date(), store = storage, frozenIndex = false,
  path = c1DatedBookPath(universe) } = {}) {
  const hosted = frozenIndex === true && store === storage && universe === 'sp500' && ['production', 'preview'].includes(process.env.VERCEL_ENV)
    && path === c1DatedBookPath(universe);
  const [saved, sidecar] = hosted
    ? await Promise.all([readPageIndex(path, now), readFirstSelection(store, path, universe, now)])
    : [await store.read(path)];
  if (!saved) throw new Error('The '+universe+' index input has not been prepared');
  if (saved.record.universe !== universe) throw new Error('Stored index universe mismatch');
  const first = hosted ? sidecar : await readFirstSelection(store, path, universe, now);
  return { record: saved.record, view: hosted ? saved.view : c1DatedBookView(saved.record, [], now), path,
    ...(first?{firstSelectionSource:verifyC1R6FirstSource(first.record,saved.record)}:{}) };
}

// Invoked only by the existing bounded producer, including its already-current
// branch. Page/API reads never call this collector. A lease and exact ETag save
// prevent two producers from duplicating the same unfinished native scan.
export async function enrichStoredC1WeeklySource({now=new Date(),store=storage,path=c1DatedBookPath('sp500'),
 collect=collectC1LiveInput,collectNative=collectC1WeeklyNativeSource,archive=archiveC1WeeklySourceObservation,
 readWeekly=store===storage?readC1WeeklySourceObservations:null,
 budgetMs=240000,clock=()=>Date.now(),verifyMembership=store===storage?verifyC1FormationMembership:null}={}){
 const started=clock(),date=latestCompletedMarketSessionDay(now);
 if(now.toISOString()<'2026-11-30'||budgetMs<2000)return {status:'pending'};
 if(!c1R6ScheduledF(date)&&!(date===C1_R6_FIRST_SOURCE_DATE&&c1R6FirstSourceWindow(new Date(clock()))))return {status:'offcycle'};
 let saved=await store.read(path);if(!saved||saved.record.captures.at(-1).sessionDate!==date)return {status:'base-input-pending'};
 const currentCertificate=record=>[...(record.weeklySourceCertificates||[])].reverse().find(row=>row.sourceDate===date)||(record.weeklySourceProgress?.sourceDate===date?record.weeklySourceProgress:null);
 let cert=currentCertificate(saved.record);
 const report=result=>({...result,sourceReadiness:c1WeeklySourceReadiness(saved.record,date)});
 let sourceStage='archive-read';
 const failure=error=>{const known={'Full archived compiler/provider source receipt required':'ARCHIVED_RECEIPT_MISSING','Weekly source archive integrity failed':'ARCHIVE_INTEGRITY','Weekly source archive deadline exceeded':'ARCHIVE_DEADLINE','Original archived F raw or compiled source does not match; weekly evidence remains UNKNOWN':'SOURCE_IDENTITY_MISMATCH','Original F source capture unavailable':'CAPTURE_MISSING'};
  const message=typeof error?.message==='string'?error.message:'',code=Object.hasOwn(known,message)?known[message]:(['AbortError','TypeError','SyntaxError'].includes(error?.name)?error.name:'COLLECTION_UNAVAILABLE');
  try{console.info('C1_WEEKLY_SOURCE_COLLECTION',JSON.stringify({sourceDate:date,stage:sourceStage,code}));}catch{}};
 if(cert?.nativeAcquisitionComplete)return report({status:'complete',sourceDate:date});
 const leasePath=path.replace(/\.json\.gz$/,'')+'/weekly-native-lease.json.gz',leaseId=randomUUID(),leaseBefore=await store.read(leasePath);
 if(leaseBefore&&leaseBefore.record.expiresAt>clock())return report({status:'producer-pending',sourceDate:date});
 let leaseETag;
 try{const result=await store.write(leasePath,{contract:'c1-r6-source-producer-lease-v1',leaseId,sourceDate:date,expiresAt:clock()+budgetMs+10000},leaseBefore?.etag);leaseETag=result?.etag;}catch{return report({status:'producer-pending',sourceDate:date});}
 try{
  const firstPath=c1R6FirstSourcePath(path),firstSaved=c1R6FirstSourceWindow(new Date(clock()))?await store.read(firstPath):null;
  const first=async initial=>{
   let input=initial,latest=firstSaved;
   if(latest){verifyC1R6FirstSource(latest.record,saved.record);input=latest.record.input;}
   const commitFirst=async supplement=>{
    for(let attempt=0;attempt<2;attempt++){
     const currentBook=await store.read(path);latest=await store.read(firstPath);
     const next=acceptC1R6FirstSource(latest?.record,{book:currentBook.record,input,supplement,now:new Date(clock())});
     if(next===latest?.record)return;
     try{await store.write(firstPath,next,latest?.etag);latest={record:next};return;}
     catch(error){if(attempt)throw error;}
    }
   };
   if(!latest?.record.complete)await commitFirst(latest?.record.supplement||input.weeklySupplement);
   const available=budgetMs-(clock()-started)-2000;
   if(available>1500&&!latest.record.complete){sourceStage='native';await collectNative({supplement:latest.record.supplement,now:new Date(clock()),budgetMs:available,clock,checkpoint:commitFirst});}
   return {...report({status:latest.record.complete?'complete':'pending',sourceDate:date,remaining:latest.record.supplement.nativeScan.remaining}),
    sourceReadiness:c1WeeklySourceReadiness(saved.record,date,latest.record)};
  };
  if(firstSaved)return await first(firstSaved.record.input);
  let input,freshCollection=false;
  if(cert){const capture=saved.record.captures.find(row=>row.sessionDate===date);input={universe:'sp500',sourceSessionDate:date,
   observedAt:capture.observedAt,session:saved.record.model.sessions.find(row=>row.date===date),weeklySupplement:cert.supplement};}
  else{
   if(readWeekly){
    const capture=saved.record.captures.find(row=>row.sessionDate===date);
    const qualifies=row=>{
     if(row.originalCaptureSHA256!==capture.hash)return false;
     const candidate={universe:'sp500',sourceSessionDate:date,observedAt:capture.observedAt,session:saved.record.model.sessions.find(row=>row.date===date),weeklySupplement:row.supplement};
     try{certifyC1WeeklySupplement({book:saved.record,input:candidate,supplement:row.supplement,now:new Date(clock())});input=candidate;return true;}
     catch(error){if(error.message==='Original archived F raw or compiled source does not match; weekly evidence remains UNKNOWN')return false;throw error;}
    };
    try{const rows=await readWeekly(date,{now:new Date(clock()),bookPath:path,deadlineMs:started+budgetMs-2000,clock,qualifies});if(!input)for(const row of rows){if(clock()+2000>=started+budgetMs)break;if(qualifies(row))break;}}
    catch(error){failure(error);if(error.message==='Weekly source archive integrity failed')throw error;}
   }
   // Initial enrichment must reproduce the exact original raw and compiled F
   // identities. A revised vintage is an explicit UNKNOWN attempt, not a rewrite.
   if(!input){if(clock()-started+2000>=budgetMs)return report({status:'pending',sourceDate:date});
    sourceStage='collect';input=await collect({universe:'sp500',now,budgetMs:budgetMs-(clock()-started)-2000});freshCollection=true;}
   if(!input.weeklySupplement)return report({status:'pending',sourceDate:date});
  }
  // A separate, explicitly approved first source is not an old-source recovery.
  // Try the unchanged legacy proof first; only its exact observed vintage
  // mismatch can enter this one-date/one-time sidecar admission.
  if(!cert&&freshCollection&&c1R6FirstSourceWindow(new Date(clock()))){
   try{certifyC1WeeklySupplement({book:saved.record,input,supplement:input.weeklySupplement,now:new Date(clock())});}
   catch(error){if(error.message!=='Original archived F raw or compiled source does not match; weekly evidence remains UNKNOWN')throw error;return await first(input);}
  }
  // A new weekly source must reconcile to the previously accepted membership
  // before it can be certified. Never rewrite a previously sealed selection.
  if(!cert&&verifyMembership){
   sourceStage='membership';
   const baseline=saved.record.model.sessions.filter(row=>row.date<date).at(-1);
   if(!baseline||marketSessionDistance(baseline.date,date)!==1||!Array.isArray(input.weeklySupplement.intendedMembers))
    throw new Error('Prior accepted index membership unavailable');
   await verifyMembership({baseline,members:input.weeklySupplement.intendedMembers,date,now:new Date(clock())});
  }
  const commit=async supplement=>{
   const resumeStage=sourceStage;
   for(let attempt=0;attempt<2;attempt++){
    saved=await store.read(path);const capture=saved.record.captures.find(row=>row.sessionDate===date);
    if(!capture)throw new Error('Original F source capture unavailable');
    sourceStage='archive-write';await archive({supplement,originalCaptureSHA256:capture.hash},{now:new Date(clock()),bookPath:path});
    sourceStage='certify';
    const next=acceptC1WeeklySourceSupplement(saved.record,{...input,weeklySupplement:supplement},new Date(clock()));
    if(next===saved.record){sourceStage=resumeStage;return;}
    try{sourceStage='save';await store.write(path,next,saved.etag);saved={record:next};sourceStage=resumeStage;return;}catch(error){if(attempt)throw error;}
   }
  };
  await commit(input.weeklySupplement);
  cert=currentCertificate(saved.record);
  if(!cert)return report({status:'source-identity-unknown',sourceDate:date});
  const available=budgetMs-(clock()-started)-2000;
  if(available>1500&&!cert.nativeAcquisitionComplete){sourceStage='native';await collectNative({supplement:cert.supplement,now,budgetMs:available,clock,checkpoint:commit});}
  cert=currentCertificate(saved.record);
  return report({status:cert?.nativeAcquisitionComplete?'complete':'pending',sourceDate:date,remaining:cert?.supplement.nativeScan.remaining??null});
 }catch(error){
  // Acquisition cannot withdraw the independently accepted base/daily risk view.
  // A later normal producer resumes the stored source-bound scan without replaying
  // an account write or changing the existing cron cadence.
  failure(error);return report({status:'pending',sourceDate:date,reason:'weekly-native-source-acquisition-pending'});
 }finally{
  try{const current=await store.read(leasePath);if(current?.record.leaseId===leaseId)await store.write(leasePath,{...current.record,expiresAt:0},current.etag||leaseETag);}catch{}
 }
}
