// Production-shaped rehearsal only: differing Pages API function configs keep
// account CPU separate from public quote/screen CPU. One worker owns EVERY
// account request and its original mutable fixture/store; never one per request.
const {Worker,isMainThread,parentPort,threadId}=require('node:worker_threads');
if(!isMainThread){
 const api=require('./c1-r6-refresh-workload.cjs').createR6RefreshWorkload({heldQuoteCount:6});
 let requestCount=0;
 const snapshot=()=>({threadId,initializations:1,requestCount,writes:api.fixture.writes,
  F:api.fixture.account.weeklyState?.FSeals.map(s=>s.fingerprint)||[],
  D:api.fixture.account.weeklyState?.DSeals.map(s=>s.fingerprint)||[]});
 parentPort.on('message',async({id,operation,args})=>{
  try{
   let result;
   if(operation==='request'){requestCount++;result=await api.request(...args);}
   else if(operation==='control'){
    const body=args[0];
    if(Object.hasOwn(body,'weeklySourcePending'))api.fixture.setSourcePending(body.weeklySourcePending);
    if(Object.hasOwn(body,'eventEvidenceUnavailable'))api.fixture.setEventEvidence(body.eventEvidenceUnavailable?[]:null);
    if(body.now)api.fixture.now=new Date(body.now);
    if(body.advanceMs)api.fixture.now=new Date(api.fixture.now.getTime()+body.advanceMs);
    if(body.prices)for(const[symbol,price]of Object.entries(body.prices))api.fixture.setQuote(symbol,price);
    result={clock:api.fixture.now.toISOString()};
   }else if(operation==='snapshot')result=snapshot();
   else throw Error('Unknown account-function rehearsal operation');
   parentPort.postMessage({id,result,proof:snapshot()});
  }catch(error){parentPort.postMessage({id,error:error.stack||String(error)});}
 });
 parentPort.postMessage({ready:true,threadId});
}else{
 exports.createAccountFunctionWorker=async()=>{
  const worker=new Worker(__filename),pending=new Map(),proofs=[];let serial=0,closing=false;
  let readyResolve,readyReject;const ready=new Promise((resolve,reject)=>{readyResolve=resolve;readyReject=reject;});
  const fail=error=>{readyReject(error);for(const p of pending.values())p.reject(error);pending.clear();};
  worker.on('error',fail);worker.on('exit',code=>{if(!closing)fail(Error('Account-function worker exited '+code));});
  worker.on('message',message=>{
   if(message.ready){readyResolve();return;}
   const p=pending.get(message.id);if(!p)return;pending.delete(message.id);
   if(message.error)p.reject(Error(message.error));else{proofs.push({operation:p.operation,...message.proof});p.resolve(message.result);}
  });
  await ready;
  const call=(operation,args=[])=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject,operation});worker.postMessage({id,operation,args});});
  return {proofs,request:(...args)=>call('request',args),control:body=>call('control',[body]),snapshot:()=>call('snapshot'),async close(){closing=true;await worker.terminate();}};
 };
}
