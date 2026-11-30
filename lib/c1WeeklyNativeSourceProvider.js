// Existing producer only. A partial batch is evidence of acquisition progress,
// never completed-F policy authority. The daily accepted input is independent.
import {createHash} from 'node:crypto';
import {fetchFmpResponse,readFmpJsonResponse,fmpApiKey} from './fmpTransport';
import {verifyC1WeeklySupplement,c1WeeklyWithNativeEvidence} from './c1WeeklySource';
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export async function collectC1WeeklyNativeSource({supplement,now=new Date(),fetcher=fetch,apiKey=fmpApiKey({allowLegacy:true}),
 budgetMs=200000,clock=()=>Date.now(),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),checkpoint=async()=>{}}={}){
 verifyC1WeeklySupplement(supplement);
 if(!apiKey)throw new Error('Market data provider is not configured');
 const evidence={...supplement.nativeEvidence},deadline=clock()+Math.max(0,budgetMs),date=supplement.sourceDate;
 let nextStart=clock(),slot=Promise.resolve(),stopped=false,sinceCheckpoint=0,chain=Promise.resolve();
 // Ordered starts retain the existing 300ms transport budget; concurrency is
 // bounded at three. Only exact same-F endpoint responses become terminal facts.
 const pending=supplement.nativeScan.requiredSymbols.filter(symbol=>!supplement.nativeScan.completedSymbols.includes(symbol));
 let cursor=0;
 const persist=()=>{chain=chain.then(()=>checkpoint(c1WeeklyWithNativeEvidence(supplement,evidence)));return chain;};
 async function work(){while(!stopped&&cursor<pending.length){
  const symbol=pending[cursor++],previous=slot;let release;slot=new Promise(resolve=>{release=resolve;});
  await previous;
  try{
   const delay=Math.max(0,nextStart-clock());if(clock()+delay+1500>=deadline||stopped){stopped=true;break;}
   if(delay)await wait(delay);
   nextStart=clock()+300;
  }finally{release();}
  const providerSymbol=({'BRK.B':'BRK-B','BF.B':'BF-B'}[symbol]||symbol);
  const query=new URLSearchParams({symbol:providerSymbol,from:date,to:date,apikey:apiKey});
  try{
   const response=await fetchFmpResponse('https://financialmodelingprep.com/stable/historical-price-eod/non-split-adjusted?'+query,
    {cache:'no-store',signal:AbortSignal.timeout(Math.max(1,Math.min(15000,deadline-clock())))},{fetcher});
   if(!response.ok){stopped=true;break;}
   const body=await readFmpJsonResponse(response),rows=Array.isArray(body)?body:body?.historical;
   if(!Array.isArray(rows)){stopped=true;break;}
   // An empty/invalid dated row is a completed UNKNOWN response. A timeout or
   // unfinished batch is PENDING and is retried only by the next normal producer.
   evidence[symbol]={contract:'c1-fmp-native-F-eod-v1',provider:'FMP',endpoint:'historical-price-eod/non-split-adjusted',symbol,
    sourceDate:date,requestedFrom:date,requestedThrough:date,acquiredAt:new Date(clock()).toISOString(),rows,
    rowsSHA256:digest(rows),responseSHA256:digest(body)};
   if(++sinceCheckpoint>=25){sinceCheckpoint=0;await persist();}
  }catch{stopped=true;}
 }}
 await Promise.all([work(),work(),work()]);
 await persist();
 return c1WeeklyWithNativeEvidence(supplement,evidence);
}
