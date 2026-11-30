import {observeC1MarketScreen} from './c1MarketScreenObservation';
import { get, put } from '@vercel/blob';
import { gzipSync, gunzipSync } from 'node:zlib';
import { acceptC1DatedInput, acceptC1WeeklySourceSupplement, c1DatedBookView } from './c1DatedBook';
import {collectC1LiveInput} from './c1LiveInputProvider';
import {collectC1WeeklyNativeSource} from './c1WeeklyNativeSourceProvider';
import {archiveC1WeeklySourceObservation} from './c1IndexObservationStore';
import {c1R6ScheduledF} from './c1WeeklyPolicy';
import {latestCompletedMarketSessionDay} from './marketSession';
import {randomUUID} from 'node:crypto';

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

// Fast read for both existing page APIs. Collection remains a separate bounded
// operation; ordinary page analysis never starts 500 provider requests.
export async function readStoredC1DatedBook(universe, { now = new Date(), store = storage,
  path = c1DatedBookPath(universe) } = {}) {
  const saved = await store.read(path);
  if (!saved) throw new Error('The '+universe+' index input has not been prepared');
  if (saved.record.universe !== universe) throw new Error('Stored index universe mismatch');
  return { record: saved.record, view: c1DatedBookView(saved.record, [], now), path };
}

// Invoked only by the existing bounded producer, including its already-current
// branch. Page/API reads never call this collector. A lease and exact ETag save
// prevent two producers from duplicating the same unfinished native scan.
export async function enrichStoredC1WeeklySource({now=new Date(),store=storage,path=c1DatedBookPath('sp500'),
 collect=collectC1LiveInput,collectNative=collectC1WeeklyNativeSource,archive=archiveC1WeeklySourceObservation,
 budgetMs=240000,clock=()=>Date.now()}={}){
 const started=clock(),date=latestCompletedMarketSessionDay(now);
 if(now.toISOString()<'2026-11-30'||budgetMs<2000)return {status:'pending'};
 if(!c1R6ScheduledF(date))return {status:'offcycle'};
 let saved=await store.read(path);if(!saved||saved.record.captures.at(-1).sessionDate!==date)return {status:'base-input-pending'};
 const currentCertificate=record=>[...(record.weeklySourceCertificates||[])].reverse().find(row=>row.sourceDate===date)||(record.weeklySourceProgress?.sourceDate===date?record.weeklySourceProgress:null);
 let cert=currentCertificate(saved.record);
 if(cert?.nativeAcquisitionComplete)return {status:'complete',sourceDate:date};
 const leasePath=path.replace(/\.json\.gz$/,'')+'/weekly-native-lease.json.gz',leaseId=randomUUID(),leaseBefore=await store.read(leasePath);
 if(leaseBefore&&leaseBefore.record.expiresAt>clock())return {status:'producer-pending',sourceDate:date};
 let leaseETag;
 try{const result=await store.write(leasePath,{contract:'c1-r6-source-producer-lease-v1',leaseId,sourceDate:date,expiresAt:clock()+budgetMs+10000},leaseBefore?.etag);leaseETag=result?.etag;}catch{return {status:'producer-pending',sourceDate:date};}
 try{
  let input;
  if(cert){const capture=saved.record.captures.find(row=>row.sessionDate===date);input={universe:'sp500',sourceSessionDate:date,
   observedAt:capture.observedAt,session:saved.record.model.sessions.find(row=>row.date===date),weeklySupplement:cert.supplement};}
  else{
   // Initial enrichment must reproduce the exact original raw and compiled F
   // identities. A revised vintage is an explicit UNKNOWN attempt, not a rewrite.
   if(clock()-started+2000>=budgetMs)return {status:'pending',sourceDate:date};
   input=await collect({universe:'sp500',now,budgetMs:budgetMs-(clock()-started)-2000});
   if(!input.weeklySupplement)return {status:'pending',sourceDate:date};
  }
  const commit=async supplement=>{
   for(let attempt=0;attempt<2;attempt++){
    saved=await store.read(path);const capture=saved.record.captures.find(row=>row.sessionDate===date);
    if(!capture)throw new Error('Original F source capture unavailable');
    await archive({supplement,originalCaptureSHA256:capture.hash},{now:new Date(clock()),bookPath:path});
    const next=acceptC1WeeklySourceSupplement(saved.record,{...input,weeklySupplement:supplement},new Date(clock()));
    if(next===saved.record)return;
    try{await store.write(path,next,saved.etag);saved={record:next};return;}catch(error){if(attempt)throw error;}
   }
  };
  await commit(input.weeklySupplement);
  cert=currentCertificate(saved.record);
  if(!cert)return {status:'source-identity-unknown',sourceDate:date};
  const available=budgetMs-(clock()-started)-2000;
  if(available>1500)await collectNative({supplement:cert.supplement,now,budgetMs:available,clock,checkpoint:commit});
  cert=currentCertificate(saved.record);
  return {status:cert?.nativeAcquisitionComplete?'complete':'pending',sourceDate:date,remaining:cert?.supplement.nativeScan.remaining??null};
 }catch{
  // Acquisition cannot withdraw the independently accepted base/daily risk view.
  // A later normal producer resumes the stored source-bound scan without replaying
  // an account write or changing the existing cron cadence.
  return {status:'pending',sourceDate:date,reason:'weekly-native-source-acquisition-pending'};
 }finally{
  try{const current=await store.read(leasePath);if(current?.record.leaseId===leaseId)await store.write(leasePath,{...current.record,expiresAt:0},current.etag||leaseETag);}catch{}
 }
}
