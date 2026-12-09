import { createHash } from 'node:crypto';
import { get, put, list } from '@vercel/blob';
import { gzipSync, gunzipSync } from 'node:zlib';
import { C1_LIVE_INPUT_CONTRACT } from './c1LiveInput';
import { c1DatedBookPath } from './c1DatedBookStore';
import { latestCompletedMarketSessionDay } from './marketSession';
import {verifyC1WeeklySupplement} from './c1WeeklySource';

const clone = value => JSON.parse(JSON.stringify(value));
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const storage = {
  async write(path, record) {
    await put(path, gzipSync(JSON.stringify(record)), { access: 'private',
      addRandomSuffix: false, allowOverwrite: false, contentType: 'application/gzip', cacheControlMaxAge: 0 });
  },
  async list(prefix, latestOnly = false) {
    const result = await list({ prefix, limit: 100 });
    if (result.hasMore) throw new Error('Index observation recovery limit exceeded');
    if (latestOnly) return [...result.blobs].sort((a,b) => new Date(b.uploadedAt) - new Date(a.uploadedAt)).slice(0,1).map(blob => blob.pathname);
    return result.blobs.map(blob => blob.pathname);
  },
  async read(path) {
    const response = await get(path, { access: 'private', useCache: false });
    if (!response) return null;
    if (response.statusCode !== 200) throw new Error('Index observation archive unavailable');
    return JSON.parse(gunzipSync(Buffer.from(await new Response(response.stream).arrayBuffer())).toString());
  }
};

// Supplemental acquisition is append-only market evidence created now. It is
// not backdated as a new historical observation and never changes an old hash.
export async function archiveC1WeeklySourceObservation({supplement,originalCaptureSHA256}, {now=new Date(),store=storage,bookPath=c1DatedBookPath('sp500')}={}){
 verifyC1WeeklySupplement(supplement);
 if(!/^[a-f0-9]{64}$/.test(originalCaptureSHA256||''))throw new Error('Original source capture identity required');
 const payload={contract:'c1-r6-source-observation-v1',sourceDate:supplement.sourceDate,originalCaptureSHA256,
  acquiredAt:now.toISOString(),historicalIssuanceClaimed:false,supplement:clone(supplement)};
 const id=hash(payload),path=bookPath.replace(/\.json\.gz$/,'')+'/weekly-source/'+supplement.sourceDate+'/'+id+'.json.gz';
 try{await store.write(path,payload);}catch(error){const prior=await store.read(path);if(!prior||JSON.stringify(prior)!==JSON.stringify(payload))throw error;}
 return {contract:payload.contract,sourceDate:payload.sourceDate,observationSHA256:id,historicalIssuanceClaimed:false};
}

// Recover only a genuinely acquired new-format capsule. Old two-bar archives
// cannot supply eleven-month formation or native source evidence.
export async function readC1WeeklySourceObservations(day,{now=new Date(),store=storage,bookPath=c1DatedBookPath('sp500'),deadlineMs=Infinity,clock=()=>Date.now(),qualifies}={}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>latestCompletedMarketSessionDay(now))throw new Error('Invalid weekly source archive date');
 const prefix=bookPath.replace(/\.json\.gz$/,'')+'/weekly-source/'+day+'/',rows=[];
 const bounded=async action=>{let timer;try{
  if(clock()>=deadlineMs)throw new Error('Weekly source archive deadline exceeded');
  return await Promise.race([action(),new Promise((_,reject)=>{if(Number.isFinite(deadlineMs))timer=setTimeout(()=>reject(new Error('Weekly source archive deadline exceeded')),Math.max(0,deadlineMs-clock()));})]);
 }finally{clearTimeout(timer);}};
 const paths=await bounded(()=>store.list(prefix));if(paths.length>100)throw new Error('Index observation recovery limit exceeded');
 for(const path of paths){
  const row=await bounded(()=>store.read(path));
  if(row?.contract!=='c1-r6-source-observation-v1'||row.sourceDate!==day||row.supplement?.sourceDate!==day||
   !/^[a-f0-9]{64}$/.test(row.originalCaptureSHA256||'')||row.historicalIssuanceClaimed!==false||
   !Number.isFinite(Date.parse(row.acquiredAt))||Date.parse(row.acquiredAt)>now.getTime()||latestCompletedMarketSessionDay(new Date(row.acquiredAt))<day||path!==prefix+hash(row)+'.json.gz')throw new Error('Weekly source archive integrity failed');
  try{verifyC1WeeklySupplement(row.supplement);}catch{throw new Error('Weekly source archive integrity failed');}
  if(clock()>=deadlineMs)throw new Error('Weekly source archive deadline exceeded');
  if(qualifies){if(qualifies(row))return [row];}else rows.push(row);
 }
 return rows.sort((a,b)=>a.acquiredAt.localeCompare(b.acquiredAt)||hash(a).localeCompare(hash(b)));
}

// An observation is evidence, not an accepted model session. Preserve it before
// attempting the guarded transition, including when that transition rejects it.
// Recovery validates this immutable evidence before the usual guarded transition.
// It never reconstructs old membership or resets a book.
export async function archiveC1IndexObservation(input, { now = new Date(), store = storage,
  bookPath = c1DatedBookPath(input?.universe) } = {}) {
  if (input?.contract !== C1_LIVE_INPUT_CONTRACT || input.sourceSessionDate !== latestCompletedMarketSessionDay(now) ||
      input.session?.date !== input.sourceSessionDate || input.session?.decisionAt !== input.observedAt ||
      !Number.isFinite(Date.parse(input.observedAt)) || Date.parse(input.observedAt) > now.getTime() ||
      input.sourceReceipt?.membershipCheckedTwice !== true)
    throw new Error('Current provider observation required for archive');
  // The collector supplies market-only fields. Account/request fields are never
  // copied into this separate private archive.
  const fields = ['contract', 'universe', 'sourceSessionDate', 'observedAt', 'metadata', 'session',
    'memberCount', 'shortHistorySymbols', 'limitations', 'priorSessionPrices', 'sourceReceipt', 'priceEvidence', 'weeklySupplement','weeklyPublicFacts'];
  const payload = clone(Object.fromEntries(fields.filter(key => input[key] !== undefined).map(key => [key, input[key]])));
  const observationHash = hash(payload);
  const record = { contract: 'c1-index-observation-v1', observationHash, observedAt: input.observedAt,
    sourceSessionDate: input.sourceSessionDate, acceptedModelInput: false, executable: false, payload };
  const path = bookPath.replace(/\.json\.gz$/, '') + '/observations/' + input.sourceSessionDate + '/' + observationHash + '.json.gz';
  try { await store.write(path, record); }
  catch {
    // Only an exact immutable duplicate resolves a create conflict. Never
    // overwrite a different record or interpret a permission error as success.
    let saved;
    try { saved = await store.read(path); } catch { throw new Error('Index observation archive unavailable'); }
    if (!saved || JSON.stringify(saved) !== JSON.stringify(record)) throw new Error('Index observation archive unavailable');
  }
  return { contract: 'c1-index-observation-receipt-v1', observationHash,
    sourceSessionDate: input.sourceSessionDate, observedAt: input.observedAt, acceptedModelInput: false };
}

// Read only observations captured while this was the latest completed session.
// Hash, pathname and envelope must agree; callers cannot submit archive claims.
export async function readC1IndexObservations(day, { now = new Date(), store = storage, latestOnly = false,
  bookPath = c1DatedBookPath('sp500') } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > latestCompletedMarketSessionDay(now))
    throw new Error('Invalid index observation recovery date');
  const prefix = bookPath.replace(/\.json\.gz$/, '') + '/observations/' + day + '/';
  const paths = await store.list(prefix, latestOnly), records = [];
  for (const path of paths) {
    const r = await store.read(path), p = r?.payload;
    if (!r || r.contract !== 'c1-index-observation-v1' || r.acceptedModelInput !== false || r.executable !== false ||
        !p || p.contract !== C1_LIVE_INPUT_CONTRACT || p.universe !== 'sp500' ||
        r.observationHash !== hash(p) || path !== prefix + r.observationHash + '.json.gz' ||
        r.sourceSessionDate !== day || p.sourceSessionDate !== day || p.session?.date !== day ||
        r.observedAt !== p.observedAt || p.session.decisionAt !== p.observedAt ||
        !Number.isFinite(Date.parse(p.observedAt)) || Date.parse(p.observedAt) > now.getTime() ||
        latestCompletedMarketSessionDay(new Date(p.observedAt)) !== day ||
        p.sourceReceipt?.membershipCheckedTwice !== true)
      throw new Error('Index observation archive integrity failed');
    records.push(r);
  }
  return records.sort((a,b) => a.observedAt.localeCompare(b.observedAt) || a.observationHash.localeCompare(b.observationHash));
}
