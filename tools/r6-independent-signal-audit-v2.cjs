// Historical signal-level diagnostic, NOT an R6 portfolio replay.
// Read only the previously archived S&P market dataset. No account access or writes.
const {list,get}=require('@vercel/blob'),{gunzipSync}=require('node:zlib');
const P='research/pit-sp500-compiled-checkpoint-v1.json';
const finite=x=>typeof x==='number'&&Number.isFinite(x),positive=x=>finite(x)&&x>0;
const mean=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:null;
const round=x=>finite(x)?Math.round(x*10000)/10000:null;
async function read(path,gzip=false){
 const b=(await list({prefix:path,limit:10})).blobs.find(x=>x.pathname===path);
 if(!b)throw Error('ARCHIVE_OBJECT_MISSING');
 const res=await get(b.url,{access:'private',useCache:false});
 if(!res)throw Error('ARCHIVE_READ_UNAVAILABLE');
 const bytes=Buffer.from(await new Response(res.stream).arrayBuffer());
 return JSON.parse(gzip?gunzipSync(bytes).toString('utf8'):bytes.toString('utf8'));
}
const bands=['ALL','BURST_GE_10','DECLINE_LE_MINUS_5','NEITHER'];
const variants=['BASE','NO_BURST','NO_DECLINE','NO_BURST_OR_DECLINE'];
const sample={};
function aggregate(period,kind,key,values){
 const k=[period,kind,key].join('|'),a=sample[k]??={weeks:0,n:0,total:0,hits:0,stop:0,missing:0,slotTotal:0,slots:0,benchmarkTotal:0};
 a.weeks++;a.missing+=values.missing||0;
 for(const r of values.rows){a.n++;a.total+=r.ret;a.hits+=r.ret>0?1:0;a.stop+=r.stop?1:0;}
 if(finite(values.portfolio)){a.slotTotal+=values.portfolio;a.slots+=values.rows.length;a.benchmarkTotal+=values.benchmark;}
}
function select(pool,variant){
 const sectors=new Set(),out=[];
 for(const r of pool){if(!r.sector||sectors.has(r.sector))continue;
  if((variant==='NO_BURST'||variant==='NO_BURST_OR_DECLINE')&&r.ret5>=10)continue;
  if((variant==='NO_DECLINE'||variant==='NO_BURST_OR_DECLINE')&&r.ret5<=-5)continue;
  out.push(r);sectors.add(r.sector);if(out.length===3)break;
 }return out;
}
(async()=>{
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='r6-independent-signal-audit-v2-20261215')return;
 const manifest=await read(P),dates=manifest.sessionDates;
 if(manifest.complete!==true||!Array.isArray(dates)||dates.length<1008||!Array.isArray(manifest.chunks))throw Error('COMPLETE_ARCHIVE_REQUIRED');
 console.log('R6_AUDIT_META',JSON.stringify({sessions:dates.length,from:dates[0],through:dates.at(-1),chunks:manifest.chunks.length,metadataKeys:Object.keys(manifest.datasetMetadata||{}),pointInTime:manifest.datasetMetadata?.pointInTime,universeMembershipPointInTime:manifest.datasetMetadata?.universeMembershipPointInTime}));
 const blueprint=await read('research/pit-sp500-universe-v1.json'), privateBlueprint=blueprint.privateBlueprint;
 if(blueprint.pointInTimeMembershipConstructed!==true||!Array.isArray(privateBlueprint?.initialSymbols)||!Array.isArray(privateBlueprint?.changes)||blueprint.fromDate>dates[0]||blueprint.throughDate<dates.at(-1))throw Error('DATED_MEMBERSHIP_REQUIRED');
 const canon=x=>String(x||'').trim().replace('-','.').toUpperCase();
 const members=new Set(privateBlueprint.initialSymbols.map(canon));
 const changes=[...privateBlueprint.changes].sort((a,b)=>a.date.localeCompare(b.date));
 let changeIndex=0,missingMembership=0,lowSignalCount=0,earlyFormation=0,coverageMismatch=0;
 const rejects={price:0,momentum:0,relative:0,liquidity:0,volatility:0,formation:0,sector:0},bump=k=>rejects[k]++;
 const dateIndex=new Map(dates.map((d,i)=>[d,i]));
 const dayMap=new Map(),lastClose=new Map(),pending=[];
 let seen=0,eligibleWeeks=0,missingWeeks=0,coverageSum=0,zeroPool=0;
 const phaseAnchor=dateIndex.get('2022-12-30');if(!Number.isSafeInteger(phaseAnchor))throw Error('PHASE_ANCHOR_MISSING');
 for(const chunk of manifest.chunks){
  if(chunk.start!==seen||!chunk.pathname.startsWith('research/pit-sp500-compiled-v1/'))throw Error('CHUNK_CHAIN_INVALID');
  const data=await read(chunk.pathname,true);
  if(data.sessions.length!==chunk.end-chunk.start)throw Error('CHUNK_LENGTH_MISMATCH');
  for(const f of data.sessions){
   const i=seen++;if(f.date!==dates[i])throw Error('SESSION_ORDER_INVALID');
   while(changeIndex<changes.length&&changes[changeIndex].date<=f.date){const c=changes[changeIndex++];if(c.removedSymbol)members.delete(canon(c.removedSymbol));if(c.addedSymbol)members.add(canon(c.addedSymbol));}
   if(members.size<400||members.size>600)throw Error('DATED_MEMBERSHIP_COUNT_INVALID');
   const prices=new Map((f.prices||[]).map(p=>[canon(p.symbol),p]));
   if(i===250||i===500||i===1000){const signal=(f.positionSignals||[])[0]||(f.signals||[])[0],bar=(f.prices||[])[0];console.log('R6_AUDIT_SCHEMA',JSON.stringify({date:f.date,archivedMembership:f.universeSymbols?.length??null,reconstructedMembership:members.size,positions:f.positionSignals?.length??0,signals:f.signals?.length??0,prices:prices.size,signalFields:Object.keys(signal||{}),factorFields:Object.keys(signal?.researchFactors||{}),timingFields:Object.keys(signal?.entryTiming||{}),priceFields:Object.keys(bar||{})}));}
   dayMap.set(i,prices);if(i>280)dayMap.delete(i-281);
   for(const x of pending){
    const p=prices.get(x.symbol);
    if(i===x.start)x.open=positive(p?.open)?p.open:null;
    if(i>=x.start&&i<=x.end){if(!positive(p?.low)||!positive(p?.close))x.missing=true;else{x.min=Math.min(x.min,p.low);x.close=p.close;}}
   }
   if(i>=phaseAnchor&&((i-phaseAnchor)%5===0)&&i+5<dates.length&&i>=250){
    const date=f.date,period=date<'2025-01-01'?'2023_2024':'2025_2026';
    const universe=new Set(members);
    if(!f.universeSymbols?.length)missingMembership++;
    else if(f.universeSymbols.length!==universe.size||f.universeSymbols.some(s=>!universe.has(canon(s))))coverageMismatch++;
    const by=new Map([...(f.positionSignals||[]),...(f.signals||[])].map(s=>[canon(s.symbol),s]));
    if(by.size<20){missingWeeks++;lowSignalCount++;continue;}
    const coverage=[...universe].filter(s=>by.has(s)).length/universe.size;coverageSum+=coverage;
    const d=new Date(date+'T12:00:00Z');d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-11);
    const from=d.toISOString().slice(0,10),stop=date.slice(0,7)+'-01';
    const formationStart=dates.findIndex(z=>z>=from),formationEnd=dates.findIndex(z=>z>=stop);
    if(formationStart<1||formationEnd-formationStart<200){missingWeeks++;earlyFormation++;continue;}
    const pool=[];
    for(const symbol of universe){
     const s=by.get(symbol),rf=s?.researchFactors,t=s?.entryTiming,p=prices.get(symbol),p5=dayMap.get(i-5)?.get(symbol);
     if(!s||symbol==='MSTR'||!positive(p?.close)||!positive(p5?.close)||p.close<5){bump('price');continue;}
     if(!finite(rf?.momentumPercentile)||(!finite(rf?.return120Ex20)&&!finite(rf?.return60Ex5))){bump('momentum');continue;}
     if(!finite(t?.alpha60VsSpy)||!finite(t?.alpha60VsQqq)||t.alpha60VsSpy<=0||t.alpha60VsQqq<=0||t.available!==true||t.relativeStrengthVerified!==true){bump('relative');continue;}
     if(t.liquidityPass!==true||!finite(t.averageDollarVolume20)||t.averageDollarVolume20<300e6){bump('liquidity');continue;}
     if(!finite(rf.volatility60Pct)||rf.volatility60Pct<0||rf.volatility60Pct>100){bump('volatility');continue;}
     let valid=true,first=null,last=null,distinct=false;
     for(let k=formationStart-1;k<formationEnd;k++){const bar=dayMap.get(k)?.get(symbol);if(!positive(bar?.close)||bar.adjusted!==true){valid=false;break;}if(first===null)first=bar.close;else if(first!==bar.close)distinct=true;last=bar.close;}
     if(!valid||!distinct||!positive(last)){bump('formation');continue;}
     const sector=s.sector||s.primaryTheme;if(!sector||sector==='Other'){bump('sector');continue;}
     pool.push({symbol,sector,mom:rf.momentumPercentile,ret5:100*(p.close/p5.close-1)});
    }
    pool.sort((a,b)=>b.mom-a.mom||(a.symbol<b.symbol?-1:a.symbol>b.symbol?1:0));
    eligibleWeeks++;if(!pool.length)zeroPool++;
    const groups=Object.fromEntries(variants.map(v=>[v,select(pool,v)])),top=pool.slice(0,6),all=new Set([...top.map(x=>x.symbol),...Object.values(groups).flat().map(x=>x.symbol),'SPY']);
    const cohort={period,date,groups,top,start:i+1,end:i+5,outcomes:new Map()};
    for(const symbol of all)pending.push({cohort,symbol,start:i+1,end:i+5,open:null,min:Infinity,close:null,missing:false});
   }
   const done=pending.filter(x=>x.end===i);
   for(const x of done){
    if(!x.missing&&positive(x.open)&&positive(x.close)&&positive(x.min))x.cohort.outcomes.set(x.symbol,{ret:100*(x.close/x.open-1),stop:x.min/x.open<=.90});
    else x.cohort.outcomes.set(x.symbol,null);
   }
   for(const c of new Set(done.map(x=>x.cohort))){
    for(const band of bands){const a=c.top.filter(x=>band==='ALL'||band==='BURST_GE_10'&&x.ret5>=10||band==='DECLINE_LE_MINUS_5'&&x.ret5<=-5||band==='NEITHER'&&x.ret5<10&&x.ret5>-5);
     const rows=a.map(x=>c.outcomes.get(x.symbol)).filter(Boolean);if(a.length)aggregate(c.period,'TOP6',band,{rows,missing:a.length-rows.length});
    }
    const bm=c.outcomes.get('SPY');
    // Only compare portfolios when every variant and benchmark has a complete outcome.
    const allComplete=bm&&Object.values(c.groups).flat().every(x=>c.outcomes.get(x.symbol));
    if(allComplete&&c.groups.BASE.length>0)for(const v of variants){const rows=c.groups[v].map(x=>c.outcomes.get(x.symbol));aggregate(c.period,'RESET3',v,{rows,portfolio:rows.reduce((a,b)=>a+b.ret-.048,0)/3,benchmark:bm.ret});}
   }
   for(let j=pending.length-1;j>=0;j--)if(pending[j].end===i)pending.splice(j,1);
  }
 }
 if(seen!==dates.length)throw Error('INCOMPLETE_CHAIN');
 console.log('R6_AUDIT_COVERAGE',JSON.stringify({sessions:seen,eligibleWeeks,missingWeeks,zeroPool,meanSignalCoverage:round(coverageSum/eligibleWeeks),missingMembership,coverageMismatch,lowSignalCount,earlyFormation,rejects}));
 for(const [key,v] of Object.entries(sample).sort())console.log('R6_AUDIT_RESULT',JSON.stringify({key,weeks:v.weeks,n:v.n,meanForwardPct:round(v.n?v.total/v.n:null),winPct:round(v.n?100*v.hits/v.n:null),stop10TouchPct:round(v.n?100*v.stop/v.n:null),missing:v.missing,meanWeeklyNetReset3Pct:key.includes('RESET3')?round(v.slotTotal/v.weeks):null,meanInvestedSlots:key.includes('RESET3')?round(v.slots/v.weeks):null,meanSpyPct:key.includes('RESET3')?round(v.benchmarkTotal/v.weeks):null}));
 console.log('R6_AUDIT_SCOPE signal diagnostic only; adjusted OHLC, archived compact H60 alphas, formation coverage proxy, no native execution, event checks, retained ownership, cooldown, profit exits or exact portfolio replay. Fixed 5-session horizon; both windows historically used, neither independent untouched holdout. No trading authorization.');
})().catch(e=>{console.log('R6_AUDIT_UNAVAILABLE',/^[A-Z_]+$/.test(e.message)?e.message:'READ_OR_COMPUTE_FAILED');});
