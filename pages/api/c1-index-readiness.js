import {readIndexNoticeHealth} from '../../lib/c1IndexReconciliation';

// Public aggregate diagnostics only. No account, source bodies or authority.
export function createC1IndexReadinessHandler({read=readIndexNoticeHealth,clock=()=>new Date(),
 commit=process.env.VERCEL_GIT_COMMIT_SHA||'local'}={}){
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'Method not allowed'});}
  let health;try{health=await read({now:clock()});}catch{}
  const codes=new Set(['TIMEOUT','NETWORK','NOT_CONFIGURED','HTTP_403','HTTP_429','HTTP_500','HTTP_502','HTTP_503',
   'COVERAGE','ARCHIVE_FORMAT','SOURCE_FORMAT','PUBLIC_COLLECTION','STORAGE_READ','EVIDENCE_PUBLICATION']);
  const at=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
  const status=['healthy','degraded','stale','unknown','unavailable'].includes(health?.status)?health.status:'unavailable';
  return res.status(200).json({contract:'c1-index-notice-health-v1',commit:/^[a-f0-9]{7,40}$/.test(commit)?commit:'local',
   status,lastSuccessAt:at(health?.lastSuccessAt),lastAttemptAt:at(health?.lastAttemptAt),
   failureSource:['SP_PRESS','WIRE_ARCHIVE','WIRE_RELEASE'].includes(health?.failureSource)?health.failureSource:null,
   failureCode:typeof health?.failureCode==='string'&&(codes.has(health.failureCode)||/^HTTP_[1-5][0-9]{2}$/.test(health.failureCode))?health.failureCode:null,
   executable:false});
 };
}
export default createC1IndexReadinessHandler();
