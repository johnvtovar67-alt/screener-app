import {createHash, timingSafeEqual} from 'node:crypto';
import {get,put,list} from '@vercel/blob';
import {gzipSync,gunzipSync} from 'node:zlib';
import {rejectUnauthorizedC1Owner} from './c1OwnerAccess.js';
import {decodeC1WeeklyAccount} from './c1WeeklyAccountBoundary.js';
import {latestCompletedMarketSessionDay} from './marketSession.js';
import {forwardEvidence} from './r6ForwardEvidence.js';
import {capture,adjustedBars,buildReport,calendar,digest,pool} from './r6ForwardTrack.js';

const base = 'r6-forward-v1/production/';
const hash = s => createHash('sha256').update(s).digest();
const valid = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const same = (x,y) => timingSafeEqual(hash(x),hash(y));
const pathFor = id => 'c1-accounts-v1/production/'+id+'.json';
function owner(env) {
  // Reuse the existing pinned account identity only. No account enumeration,
  // credentials in paths, repair application, or reads of other accounts.
  let id = env.C1_OWNER_ACCOUNT_SHA256;
  if (!id && env.C1_OWNER_APPROVED_ACCOUNT_REPAIR_V1) {
    const pin = JSON.parse(env.C1_OWNER_APPROVED_ACCOUNT_REPAIR_V1);
    if (pin?.contract === 'c1-owner-approved-account-repair-v1' &&
        pin.authorizationId === 'c1-owner-approved-repair-20261125') id = pin.targetAccountHash;
  }
  if (!valid(id)) throw Error('Owner pin unavailable');
  return id;
}
function root(id) { return base + hash('report/'+id).toString('hex') + '/'; }
const storage = {
  async read(path) {
    const blob = await get(path,{access:'private',useCache:false,headers:{'accept-encoding':'identity'},abortSignal:AbortSignal.timeout(9000)});
    if (!blob) return null;
    if (blob.statusCode!==200 || !blob.blob?.etag) throw Error('Private storage unavailable');
    const bytes = Buffer.from(await new Response(blob.stream).arrayBuffer());
    return {data:JSON.parse(path.endsWith('.gz')?gunzipSync(bytes).toString():bytes.toString()),etag:blob.blob.etag};
  },
  async write(path,data,etag) {
    if (!path.startsWith(base) || path.includes('..')) throw Error('Outside forward store');
    return put(path,gzipSync(JSON.stringify(data)),{access:'private',addRandomSuffix:false,
      allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{}),contentType:'application/gzip',
      cacheControlMaxAge:0,abortSignal:AbortSignal.timeout(6000)});
  },
  async paths(prefix) {
    let cursor;
    const paths = [];
    do {
      const page = await list({prefix,cursor,limit:1000,abortSignal:AbortSignal.timeout(9000)});
      paths.push(...page.blobs.map(b=>b.pathname));
      cursor = page.hasMore?page.cursor:undefined;
      if (page.hasMore && !cursor) throw Error('Truncated archive');
    } while(cursor);
    return paths.sort();
  }
};
const sealed = data => ({data,checksum:digest(data)});
function verified(record) {
  if (!record?.data || record.checksum!==digest(record.data)) throw Error('Bad forward receipt');
  return record.data;
}
async function immutable(store,path,value) {
  const record = sealed(value);
  try { await store.write(path,record); }
  catch {
    if (digest(verified((await store.read(path))?.data))!==record.checksum) throw Error('Receipt conflict');
  }
}
export async function captureIssuedView({path,view,observedAt}, {env=process.env,store=storage}={}) {
  if (env.VERCEL_ENV !== 'production') return;
  const id = owner(env);
  if (!same(path,pathFor(id))) return;
  const prefix = root(id)+'inbox/';
  let snapshot;
  try { snapshot = capture(view,observedAt); }
  catch { snapshot = {failed:true,observedAt}; }
  const name = observedAt.replace(/[^0-9]/g,'')+'-'+digest(snapshot)+'.gz';
  try { await immutable(store,prefix+name,snapshot); }
  catch { await immutable(store,prefix+name,snapshot); }
  if (snapshot.failed) throw Error('Incomplete response evidence');
}

async function loadHead(store,folder) {
  const current = await store.read(folder+'latest.gz');
  if (!current) return null;
  const pointer = verified(current.data);
  if (!valid(pointer.receipt)) throw Error('Invalid pointer');
  const record = verified((await store.read(folder+'reports/'+pointer.receipt+'.gz'))?.data);
  if (digest(record)!==pointer.receipt || record.report?.contract!=='r6-forward-report-v1' ||
      record.folder!==folder) throw Error('Report identity mismatch');
  return {...record,etag:current.etag,receipt:pointer.receipt};
}
export async function collectForward({store=storage,env=process.env,now=new Date().toISOString(),getBars}={}) {
  if (env.VERCEL_ENV!=='production') throw Error('Production required');
  const id = owner(env), folder = root(id), head = await loadHead(store,folder);
  const priorNames = new Set(head?.processed);
  const prefix = folder+'inbox/';
  const names = (await store.paths(prefix)).map(path=>path.slice(prefix.length));
  const available = new Set(names);
  if ([...priorNames].some(name=>!available.has(name))) throw Error('Missing captured record');
  const failures = [], captures = [];
  await pool(names.filter(n=>!priorNames.has(n)),async name=>{
    try {
      if (!/^\d{17}-[a-f0-9]{64}\.gz$/.test(name)) throw Error('Unexpected record');
      const item = verified((await store.read(prefix+name))?.data);
      if (item.failed || !name.endsWith('-'+digest(item)+'.gz')) throw Error('Unverified record');
      if (item.observedAt > now) return;
      captures.push(item);
      priorNames.add(name);
    } catch { failures.push('CAPTURE_UNAVAILABLE'); }
  });
  let saved = [];
  try {
    const raw = (await store.read(pathFor(id)))?.data;
    if (raw?.contract!=='c1-private-account-r6-reader-v1') throw Error('R6 account unavailable');
    const account = decodeC1WeeklyAccount(raw);
    if (!Array.isArray(account?.records)) throw Error('Invalid ledger');
    saved = forwardEvidence({account});
  } catch { failures.push('ACCOUNT_UNAVAILABLE'); }
  const report = await buildReport({previous:head?.report,captures,saved,now,failures,
    getBars:getBars || ((s,f,t)=>adjustedBars(s,f,t,env.FMP_API_KEY))});
  const record = {folder, prior:head?.receipt||null, revision:env.VERCEL_GIT_COMMIT_SHA||null,
    processed:[...priorNames].sort(),report};
  const receipt = digest(record);
  await immutable(store,folder+'reports/'+receipt+'.gz',record);
  // Compare-and-swap only the pointer. Concurrent losing runs cannot replace
  // a newer head. Unprocessed immutable observations remain for the next run.
  await store.write(folder+'latest.gz',sealed({receipt}),head?.etag);
  const check = await loadHead(store,folder);
  if (check?.receipt!==receipt) throw Error('Concurrent run');
  return report;
}

export function makeForwardCron({env=process.env,run=collectForward}={}) {
  return async (req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    if (req.method!=='GET') return res.status(405).json({error:'Method not allowed'});
    if (env.VERCEL_ENV!=='production'||!env.CRON_SECRET||!same(String(req.headers.authorization||''),'Bearer '+env.CRON_SECRET))
      return res.status(401).json({error:'Unauthorized'});
    try {
      const report = await run({env});
      const degraded = !!(report.problems.length || report.gaps.length || report.issues.length || report.missingSessions.length);
      const coverage = report.trackingSince>report.asOf?'pending-first-close':
        degraded || report.unobservedSessions.length?'gaps':'observed-sessions';
      const outcome = {saved:true,asOf:report.asOf,status:degraded?'incomplete':'collected',coverage,
        missingReviews:report.unobservedSessions.length>0,
        savedLedgerRead:!report.problems.includes('ACCOUNT_UNAVAILABLE'),
        benchmarkCloses:!report.problems.includes('MISSING_BENCHMARK'),
        historicalEvidence:report.recovered.length>0,forwardEvidence:report.events.length>0,
        historyPriced:report.recovered.some(e=>e.retrospective?.status==='measured'),
        historyPriceGaps:!!report.historicalGaps.length};
      console.info('R6_FORWARD_JOB',JSON.stringify(outcome));
      return res.status(degraded?503:200).json(outcome);
    } catch {
      console.error('R6_FORWARD_JOB_FAILED');
      return res.status(503).json({saved:false});
    }
  };
}

export function makeForwardReader({env=process.env,store=storage,clock=()=>new Date()}={}) {
  return async (req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    if (req.method!=='GET') return res.status(405).json({error:'Method not allowed'});
    const key = /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(String(req.headers.authorization||''))?.[1];
    if (!key || env.VERCEL_ENV!=='production') return res.status(401).json({error:'Unauthorized'});
    if (rejectUnauthorizedC1Owner(res,{key,environment:env.VERCEL_ENV,surface:'account'})) return;
    try {
      const id = owner(env);
      if (!same(hash(key).toString('hex'),id)) return res.status(403).json({error:'Unauthorized'});
      const folder = root(id), head = await loadHead(store,folder);
      if (!head) return res.status(404).json({error:'Awaiting first collection'});
      const {report} = head;
      const names = new Set((await store.paths(folder+'inbox/')).map(p=>p.slice((folder+'inbox/').length)));
      if (head.processed.some(n=>!names.has(n))) throw Error('Missing records');
      const last = latestCompletedMarketSessionDay(clock());
      const awaiting = calendar(report.trackingSince,last).filter(d=>d>report.asOf);
      return res.status(200).json({...report,pending:names.size>head.processed.length||!!awaiting.length,
        missingSessions:[...report.missingSessions,...awaiting]});
    } catch { return res.status(503).json({error:'Forward report unavailable'}); }
  };
}
