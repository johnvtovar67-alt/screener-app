import {rejectUnauthorizedC1Owner} from '../../lib/c1OwnerAccess';
import {readIndexNoticeHealth} from '../../lib/c1IndexReconciliation';
import {readC1ManualIndexReviewStatus,proposeC1ManualIndexReview,decideC1ManualIndexReview} from '../../lib/c1ManualIndexMembership';

export function createC1IndexManualReviewHandler({status=readC1ManualIndexReviewStatus,propose=proposeC1ManualIndexReview,
 decide=decideC1ManualIndexReview,health=readIndexNoticeHealth,clock=()=>new Date(),environment=process.env.VERCEL_ENV||'development',
 commit=process.env.VERCEL_GIT_COMMIT_SHA||'local'}={}){
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed'});}
  const auth=String(req.headers.authorization||''),key=auth.startsWith('Bearer ')?auth.slice(7):'';
  if(!/^[A-Za-z0-9_-]{32,128}$/.test(key))return res.status(401).json({error:'Your portfolio sync key is required.'});
  if(rejectUnauthorizedC1Owner(res,{key,environment,surface:'index-membership'}))return;
  try{
   if(req.method==='GET'){
    const [review,indexHealth]=await Promise.all([status(),health({now:clock()}).catch(()=>({status:'unavailable'}))]);
    return res.status(200).json({contract:'c1-owner-index-membership-review-v1',commit:/^[a-f0-9]{7,40}$/.test(commit)?commit:'local',
     review,indexFailure:{status:indexHealth?.status||'unknown',code:indexHealth?.failureCode||null,source:indexHealth?.failureSource||null,
      lastAttemptAt:indexHealth?.lastAttemptAt||null,lastSuccessAt:indexHealth?.lastSuccessAt||null},executable:false});
   }
   const body=req.body&&typeof req.body==='object'?req.body:{};
   if(body.operation==='propose'){
    const proposalRecord=await propose({snapshot:body.snapshot,changes:body.changes,evidence:body.evidence,completenessAttested:body.completenessAttested});
    return res.status(201).json({ok:true,proposal:proposalRecord,executable:false});
   }
   if(body.operation==='approve'||body.operation==='reject'){
    if(typeof body.proposalId!=='string'||!/^[a-f0-9]{64}$/.test(body.proposalId))return res.status(400).json({error:'A verified proposal ID is required.'});
    const decision=await decide({proposalId:body.proposalId,decision:body.operation});
    return res.status(200).json({ok:true,decision,executable:false});
   }
   return res.status(400).json({error:'Use propose, approve, or reject.'});
  }catch(error){
   const message=String(error?.message||'Index membership verification failed').replace(/[\\r\\n]/g,' ').slice(0,500);
   const status=/changed|conflict|stale|newer FMP|current market session/.test(message)?409:422;
   return res.status(status).json({error:message,executable:false});
  }
 };
}
export default createC1IndexManualReviewHandler();

