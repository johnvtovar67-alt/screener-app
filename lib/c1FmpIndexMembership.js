// Reconcile current membership with effective-dated FMP changes and the
// previously accepted universe. No announcement archive or trading rules here.
import {INDEX_NOTICE_SEED} from '../data/c1-index-announcements';
import {easternMarketClock,marketExecutionState} from './marketSession';

export const c1IndexSymbol=s=>({'BRK-B':'BRK.B','BF-B':'BF.B'}[s]||s);
export const c1IndexSector=s=>({'Healthcare':'Health Care','Technology':'Information Technology',
 'Consumer Cyclical':'Consumer Discretionary','Consumer Defensive':'Consumer Staples',
 'Financial Services':'Financials','Basic Materials':'Materials','Communication':'Communication Services'}[s]||s);
const symbol=s=>typeof s==='string'&&/^[A-Z][A-Z0-9.-]{0,15}$/.test(s)?s:null;
const day=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&
 Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const fail=()=>{throw Error('Index membership changed without matching verified effective-date evidence');};

export function normalizeFmpIndexChanges(rows,{from,to}={}){
 if(!Array.isArray(rows)||!rows.length)fail();
 const events=[],seen=new Set();
 for(const row of rows){
  if(!day(row?.date))fail();
  if((from&&row.date<=from)||(to&&row.date>to))continue;
  const added=symbol(row.addedTicker)&&c1IndexSymbol(row.addedTicker),
   removed=symbol(row.removedTicker)&&c1IndexSymbol(row.removedTicker),type=row.changeType;
  if(!['addition','removal','replacement'].includes(type)||
   (type==='addition'&&(!added||removed))||(type==='removal'&&(!removed||added))||
   (type==='replacement'&&(!added||!removed))||added===removed)fail();
  const key=[row.date,added,removed,type].join('|');
  if(seen.has(key))continue;seen.add(key);
  if(added)events.push({date:row.date,symbol:added,action:'add'});
  if(removed)events.push({date:row.date,symbol:removed,action:'remove'});
 }
 return events.sort((a,b)=>a.date.localeCompare(b.date)||a.symbol.localeCompare(b.symbol)||a.action.localeCompare(b.action));
}

export function c1RequiredIndexProfiles(baselines,members){
 const symbols=new Set();
 for(const baseline of baselines.filter(Boolean)){
  const prior=new Set(baseline.universeSymbols||[]);
  const sectors=new Map([...(baseline.positionSignals||[]),...(baseline.signals||[])].map(r=>[c1IndexSymbol(r.symbol),c1IndexSector(r.sector)]));
  for(const r of members){
   const s=c1IndexSymbol(r.symbol);
   if(!prior.has(s)||(sectors.has(s)&&sectors.get(s)!==c1IndexSector(r.sector)))symbols.add(s);
  }
 }
 return [...symbols].sort();
}

export function reconcileFmpIndexMembership({baseline,members,events,date,profiles=[],sealedBaseline,now=new Date(),formation=false}){
 if(!day(date)||!day(baseline?.date)||baseline.date>date||!Array.isArray(baseline.universeSymbols)||
  !Array.isArray(members)||!Array.isArray(events))fail();
 const prior=new Set(baseline.universeSymbols.map(c1IndexSymbol)),
  current=new Map(members.map(r=>[c1IndexSymbol(r.symbol),c1IndexSector(r.sector)]));
 if(prior.size!==baseline.universeSymbols.length||current.size!==members.length||
  [...prior,...current.keys()].some(s=>!symbol(s)))fail();
 const oldSectors=new Map([...(baseline.positionSignals||[]),...(baseline.signals||[])]
  .map(r=>[c1IndexSymbol(r.symbol),c1IndexSector(r.sector)]));
 const relevant=events.filter(e=>e.date>baseline.date&&e.date<=date)
  .sort((a,b)=>a.date.localeCompare(b.date)||a.symbol.localeCompare(b.symbol));
 const state=new Set(prior),removedInWindow=new Set(),evidence=[],seen=new Map();
 for(const e of relevant){
  if(!day(e.date)||!symbol(e.symbol)||!['add','remove'].includes(e.action))fail();
  const key=e.date+':'+e.symbol;
  if(seen.has(key)){if(seen.get(key)!==e.action)fail();continue;}seen.set(key,e.action);
  if(e.action==='add'){
   if(state.has(e.symbol)||removedInWindow.has(e.symbol))fail();state.add(e.symbol);
  }else{
   if(!state.has(e.symbol))fail();state.delete(e.symbol);removedInWindow.add(e.symbol);
  }
  evidence.push({symbol:e.symbol,effective:e.date,action:e.action,source:e.source||'FMP historical S&P 500',...(e.sourceUrl?{url:e.sourceUrl}:{})});
 }
 if(state.size!==current.size||[...state].some(s=>!current.has(s)))fail();
 const added=[...current.keys()].filter(s=>!prior.has(s)).sort(),removed=[...prior].filter(s=>!current.has(s)).sort();
 const reclassified=[...current].filter(([s,v])=>prior.has(s)&&oldSectors.has(s)&&oldSectors.get(s)!==v).map(([s])=>s).sort();
 const official=INDEX_NOTICE_SEED.filter(n=>n.effective>baseline.date&&n.effective<=date);
 const covered=new Set();
 for(const notice of official)for(const c of notice.changes){
  const key=notice.effective+':'+c.symbol;
  if(c.action==='sector'){if(current.get(c.symbol)!==c1IndexSector(c.sector))fail();}
  else if(seen.get(key)!==c.action)fail();
  const later=relevant.some(e=>e.symbol===c.symbol&&e.date>notice.effective);
  if(!later&&(c.action==='add'||c.action==='sector')&&current.get(c.symbol)!==c1IndexSector(c.sector))fail();
  covered.add(key);evidence.push({symbol:c.symbol,url:notice.url,effective:notice.effective,announced:notice.announced});
 }
 // FMP supplies a calendar date, not an open/close timestamp. An unconfirmed
 // same-day change is usable only during the regular session, or after its close
 // for formation. Pre-market changes need an independently reviewed notice.
 const stateNow=marketExecutionState(now);
 for(const e of relevant)if(!covered.has(e.date+':'+e.symbol)&&e.date===stateNow.clock?.key&&
  !(stateNow.isOpen||(formation&&stateNow.phase==='after-hours')))fail();
 const profileMap=new Map(profiles.map(r=>[r.symbol,r]));
 for(const s of [...added,...reclassified]){
  const p=profileMap.get(s);
  if(!p||c1IndexSector(p.sector)!==current.get(s))fail();
  evidence.push({symbol:s,source:'FMP security profile',observedAt:p.observedAt});
 }
 const result={added,removed,reclassified,sectors:Object.fromEntries([...current].filter(([s])=>added.includes(s)||reclassified.includes(s))),
  actions:removed.map(symbol=>({type:'universe-removal',symbol})),evidence};
 if(sealedBaseline&&sealedBaseline.date<baseline.date){
  const sealed=reconcileFmpIndexMembership({baseline:sealedBaseline,members,events,date,profiles,now,formation});
  for(const k of ['added','removed','reclassified'])result[k]=[...new Set([...result[k],...sealed[k]])].sort();
  result.reclassified=result.reclassified.filter(s=>!result.added.includes(s));
  result.sectors={...result.sectors,...sealed.sectors};result.actions=result.removed.map(symbol=>({type:'universe-removal',symbol}));
  result.evidence=[...new Map([...result.evidence,...sealed.evidence].map(r=>[JSON.stringify(r),r])).values()];
 }
 return result;
}
